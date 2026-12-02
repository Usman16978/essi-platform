import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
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
  return path.join(config.repoRoot, 'data', 'chrome-profile');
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
      const spawned = await spawnChromeWindow(url);
      if (!spawned) return false;
      return waitForDebugEndpoint(25_000);
    })().finally(() => {
      pendingSpawn = null;
    });
  }

  return pendingSpawn;
}

export async function waitForDebugEndpoint(timeoutMs = 30_000) {  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await isDebugEndpointAlive()) return true;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return false;
}
