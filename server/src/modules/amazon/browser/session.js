import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../../../config/env.js';
import { logger } from '../../../config/logger.js';
import { decryptSecret, encryptSecret } from '../../../utils/crypto.js';

/**
 * Headless browser session used by the Seller Central adapter.
 *
 * The seller signs in once (`npm run amazon:login`), the resulting storage state
 * (cookies + localStorage) is encrypted with the same AES-256-GCM vault as the
 * rest of the credentials, and every later run hydrates a fresh context from it.
 * Passwords and MFA codes are never stored.
 */

let playwrightModule = null;

export async function loadPlaywright() {
  if (playwrightModule) return playwrightModule;

  try {
    playwrightModule = await import('playwright');
  } catch (primaryError) {
    try {
      playwrightModule = await import('playwright-core');
    } catch {
      const error = new Error(
        'Playwright is not installed. Run "npm install" in the repository root, then "npx playwright install chromium".',
      );
      error.code = 'BROWSER_DEPENDENCY_MISSING';
      throw error;
    }
  }

  return playwrightModule;
}

function stateFile(marketplace) {
  return path.join(config.browser.stateDir, `${String(marketplace).toUpperCase()}.session.enc.json`);
}

export async function hasSessionState(marketplace) {
  try {
    await fs.access(stateFile(marketplace));
    return true;
  } catch {
    return false;
  }
}

export async function readSessionState(marketplace) {
  try {
    const raw = await fs.readFile(stateFile(marketplace), 'utf8');
    try {
      return decryptSecret(JSON.parse(raw));
    } catch (error) {
      // The file was written with a different CREDENTIAL_ENCRYPTION_KEY (for
      // example after rotating secrets). Treat it as "no session" instead of
      // breaking the settings page.
      logger.warn('Stored session cannot be decrypted with the current key; ignoring it', {
        error: error.message,
      });
      await fs.unlink(stateFile(marketplace)).catch(() => {});
      return null;
    }
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw new Error(`Stored Seller Central session could not be read: ${error.message}`);
  }
}

export async function writeSessionState(marketplace, storageState) {
  await fs.mkdir(config.browser.stateDir, { recursive: true });
  const blob = encryptSecret(storageState);
  await fs.writeFile(stateFile(marketplace), JSON.stringify(blob, null, 2), 'utf8');
  return stateFile(marketplace);
}

export async function clearSessionState(marketplace) {
  try {
    await fs.unlink(stateFile(marketplace));
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

/* ------------------------------------------------------------------ runtime */

const runtime = {
  browser: null,
  contexts: new Map(),
  queue: Promise.resolve(),
};

/**
 * Serialises page work. Two automation passes must never drive the same browser
 * at the same time, otherwise a reply could be typed into the wrong thread.
 */
export function runExclusive(task) {
  const run = runtime.queue.then(task, task);
  runtime.queue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

/**
 * Launches Chrome (the installed browser) by default, falling back to
 * Playwright's bundled Chromium when Chrome is not present on the machine.
 * Returns `{ browser, channel }`.
 */
export async function launchChromium({ headless = config.browser.headless, extraArgs = [] } = {}) {
  const { chromium } = await loadPlaywright();
  const baseArgs = ['--excludeSwitches=enable-automation', '--no-sandbox', ...extraArgs];
  const preferred = config.browser.channel || 'chrome';

  const attempt = async (channel) => {
    const options = { headless, args: baseArgs };
    if (config.browser.slowMoMs) options.slowMo = config.browser.slowMoMs;
    if (channel) options.channel = channel;
    return chromium.launch(options);
  };

  try {
    const browser = await attempt(preferred);
    logger.info(`Browser adapter using ${preferred}`);
    return { browser, channel: preferred };
  } catch (error) {
    if (!preferred) throw error;
    logger.warn(`${preferred} was not available, falling back to bundled Chromium`, { error: error.message });
    const browser = await attempt(undefined);
    logger.info('Browser adapter using bundled Chromium');
    return { browser, channel: 'chromium' };
  }
}

async function launchBrowser() {
  const { browser } = await launchChromium();
  runtime.browser = browser;
  runtime.browser.on('disconnected', () => {
    runtime.browser = null;
    runtime.contexts.clear();
  });

  return runtime.browser;
}

async function getContext(marketplace) {
  const key = String(marketplace).toUpperCase();
  const existing = runtime.contexts.get(key);
  if (existing) return existing;

  const browser = runtime.browser ?? (await launchBrowser());
  const storageState = (await readSessionState(key)) ?? undefined;

  const context = await browser.newContext({
    storageState,
    viewport: { width: 1440, height: 900 },
    locale: 'en-US',
    timezoneId: 'UTC',
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  });

  context.setDefaultTimeout(config.browser.timeoutMs);
  context.setDefaultNavigationTimeout(config.browser.timeoutMs);

  // Hide the automation marker so Amazon sees a normal Chrome session.
  await context
    .addInitScript(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
    })
    .catch(() => {});

  runtime.contexts.set(key, context);
  return context;
}

/**
 * Runs `task(page)` inside an authenticated context and persists the refreshed
 * cookies afterwards so Amazon's rolling session cookies are not lost.
 */
export async function withPage(marketplace, task) {
  return runExclusive(async () => {
    const context = await getContext(marketplace);
    const page = await context.newPage();

    try {
      return await task(page, context);
    } finally {
      try {
        const state = await context.storageState();
        await writeSessionState(marketplace, state);
      } catch (error) {
        logger.warn('Could not persist the Seller Central session state', { error: error.message });
      }
      await page.close().catch(() => {});
    }
  });
}

export async function closeBrowser() {
  if (runtime.browser) {
    await runtime.browser.close().catch(() => {});
  }
  runtime.browser = null;
  runtime.contexts.clear();
}

/**
 * Saves a screenshot and the page HTML so a failed selector can be fixed from
 * real evidence instead of guessing.
 */
export async function captureDebugArtifacts(page, label) {
  try {
    await fs.mkdir(config.browser.debugDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const safeLabel = String(label).replace(/[^a-z0-9_-]+/gi, '-').slice(0, 60);
    const base = path.join(config.browser.debugDir, `${stamp}-${safeLabel}`);

    await page.screenshot({ path: `${base}.png`, fullPage: true }).catch(() => {});
    const html = await page.content().catch(() => '');
    await fs.writeFile(`${base}.html`, html, 'utf8').catch(() => {});

    logger.warn('Captured browser debug artifacts', { files: [`${base}.png`, `${base}.html`] });
    return { screenshot: `${base}.png`, html: `${base}.html` };
  } catch (error) {
    logger.warn('Debug capture failed', { error: error.message });
    return null;
  }
}
