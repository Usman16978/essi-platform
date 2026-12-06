import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { config } from '../../../config/env.js';
import { logger } from '../../../config/logger.js';

/**
 * Launches the machine's real Chrome with a persistent profile and a debugging
 * port, so the sign-in window survives an API restart and keeps its cookies.
 *
 * Using a detached process (instead of Playwright's child browser) means a
 * nodemon restart never closes the window the seller is working in.
 */

const DEBUG_PORT = Number(process.env.CHROME_DEBUG_PORT ?? 9333);

const CANDIDATES = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe') : null,
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
];

export function debugEndpoint() {
  return `http://127.0.0.1:${DEBUG_PORT}`;
}

export async function findChromeExecutable() {
  for (const candidate of CANDIDATES) {
    if (!candidate) continue;
    try {
      await fs.access(candidate);
      return candidate;
    } catch {
      // try the next path
    }
  }
  return null;
}

export function chromeProfileDir() {
  // Optional: reuse the user's own Chrome profile so an existing Amazon login is
  // already there (Chrome must not be running while the bot uses it).
  const custom = process.env.CHROME_USER_DATA_DIR;
  if (custom) return custom;

  // Keep the profile OUT of OneDrive. OneDrive continuously syncs and locks the
  // LevelDB/SQLite files Chrome uses for cookies; that corruption is a classic
  // cause of a login that "randomly" disappears.
  if (process.platform === 'win32' && process.env.LOCALAPPDATA) {
    return path.join(process.env.LOCALAPPDATA, 'ACC-Automation', 'chrome-profile');
  }

  return path.join(os.homedir(), '.acc-automation', 'chrome-profile');
}

export async function isDebugEndpointAlive() {
  try {
    const response = await fetch(`${debugEndpoint()}/json/version`, { signal: AbortSignal.timeout(1_500) });
    return response.ok;
  } catch {
    return false;
  }
}

export async function spawnChromeWindow(url) {
  const executable = await findChromeExecutable();
  if (!executable) return null;

  await fs.mkdir(chromeProfileDir(), { recursive: true });

  const args = [
    `--remote-debugging-port=${DEBUG_PORT}`,
    `--user-data-dir=${chromeProfileDir()}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--start-maximized',
    '--excludeSwitches=enable-automation',
    // Look and behave like a normal desktop Chrome: no automation banner, no
    // crash-restore tab (that was the about:blank/accounts.google.com flash),
    // no first-run search-engine prompt.
    '--disable-blink-features=AutomationControlled',
    '--disable-session-crashed-bubble',
    '--hide-crash-restore-bubble',
    '--disable-search-engine-choice-screen',
    '--no-service-autorun',
    url,
  ];

  if (process.env.CHROME_PROFILE_NAME) {
    args.splice(2, 0, `--profile-directory=${process.env.CHROME_PROFILE_NAME}`);
  }

  const isWindows = process.platform === 'win32';

  const child = isWindows
    ? spawn('cmd.exe', ['/c', 'start', '', executable, ...args], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      })
    : spawn(executable, args, { detached: true, stdio: 'ignore' });

  child.unref();
  logger.info('Chrome window launched for sign-in', { executable, port: DEBUG_PORT });

  return { executable, pid: child.pid };
}

/**
 * Kills leftover Chrome processes that hold our dedicated profile but never
 * exposed the debug port (crashed earlier runs). Only our own profile is
 * touched - the user's normal Chrome is never closed.
 */
export async function killStaleProfileChrome() {
  const profile = chromeProfileDir();

  try {
    if (process.platform === 'win32') {
      const script =
        "Get-CimInstance Win32_Process -Filter \"Name='chrome.exe'\" | " +
        `Where-Object { $_.CommandLine -like '*${profile.replace(/\\/g, '\\\\')}*' } | ` +
        'ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }';
      execFileSync('powershell.exe', ['-NoProfile', '-Command', script], { stdio: 'ignore', timeout: 15000 });
    } else {
      execFileSync('pkill', ['-f', profile], { stdio: 'ignore', timeout: 15000 });
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Opens the sign-in window at most once.
 *
 * Several code paths (status polling, sync, manual clicks) can ask for the
 * browser at the same time; without this lock each of them spawned a new
 * Chrome window. The promise is shared and cleared once the port is up.
 */
let pendingSpawn = null;

export async function ensureChromeWindow(url) {
  if (await isDebugEndpointAlive()) return true;

  if (!pendingSpawn) {
    pendingSpawn = (async () => {
      // A previous run may have left Chrome holding the profile without the
      // debug port; clear those before launching again.
      if (await hasProfileLock()) await killStaleProfileChrome();

      let spawned = await spawnChromeWindow(url);
      if (spawned && (await waitForDebugEndpoint(25_000))) return true;

      await killStaleProfileChrome();
      spawned = await spawnChromeWindow(url);
      if (spawned && (await waitForDebugEndpoint(20_000))) return true;

      return false;
    })().finally(() => {
      pendingSpawn = null;
    });
  }

  return pendingSpawn;
}

/**
 * One-time move away from the profile that lived inside OneDrive.
 *
 * The old directory is left alone, but a bot Chrome still running it is closed
 * so the next launch uses the new, non-synced profile. Only Chrome processes
 * whose command line contains our own legacy path are touched.
 */
export async function retireLegacyProfileChrome() {
  const legacy = path.join(config.repoRoot, 'data', 'chrome-profile');
  if (path.resolve(legacy) === path.resolve(chromeProfileDir())) return false;
  if (!(await isDebugEndpointAlive())) return false;

  try {
    const escaped = legacy.replace(/\\/g, '\\\\');
    const countScript =
      "Get-CimInstance Win32_Process -Filter \"Name='chrome.exe'\" | " +
      `Where-Object { $_.CommandLine -like '*${escaped}*' } | Measure-Object | Select-Object -ExpandProperty Count`;

    if (process.platform === 'win32') {
      const count = Number(
        String(
          execFileSync('powershell.exe', ['-NoProfile', '-Command', countScript], {
            encoding: 'utf8',
            timeout: 15000,
          }),
        ).trim(),
      );
      if (!count) return false;

      const script =
        "Get-CimInstance Win32_Process -Filter \"Name='chrome.exe'\" | " +
        `Where-Object { $_.CommandLine -like '*${escaped}*' } | ` +
        'ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }';
      execFileSync('powershell.exe', ['-NoProfile', '-Command', script], { stdio: 'ignore', timeout: 15000 });
    } else {
      const matches = execFileSync('pgrep', ['-f', legacy], { encoding: 'utf8', timeout: 15000 }).trim();
      if (!matches) return false;
      execFileSync('pkill', ['-f', legacy], { stdio: 'ignore', timeout: 15000 });
    }

    // Let Windows release the debug port before the next launch.
    for (let wait = 0; wait < 20; wait += 1) {
      if (!(await isDebugEndpointAlive())) break;
      await new Promise((resolve) => setTimeout(resolve, 300));
    }

    logger.info('Closed the old OneDrive-hosted bot Chrome; the next launch uses AppData');
    return true;
  } catch {
    return false;
  }
}

/** True when any Chrome process is using our dedicated profile directory. */
export async function hasProfileLock() {
  const profile = chromeProfileDir();

  try {
    if (process.platform !== 'win32') return false;

    const out = execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        `(Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -like '*${profile.replace(/\\/g, '\\\\')}*' } | Measure-Object).Count`,
      ],
      { encoding: 'utf8', timeout: 15000 },
    );

    return Number(String(out).trim()) > 0;
  } catch {
    return false;
  }
}

export async function waitForDebugEndpoint(timeoutMs = 30_000) {  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await isDebugEndpointAlive()) return true;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return false;
}
