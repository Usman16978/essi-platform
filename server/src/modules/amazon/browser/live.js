import { logger } from '../../../config/logger.js';
import { debugEndpoint, ensureChromeWindow, isDebugEndpointAlive } from './chrome-process.js';
import { loadPlaywright } from './session.js';
import { creatorConnectionsUrl, sellerCentralUrl } from './selectors.js';
import { getInboxRuntimeConfig } from './runtime-config.js';
import { config } from '../../../config/env.js';

/**
 * Runs a task against the *live* Chrome window (the one the seller signed in to)
 * over the DevTools protocol.
 *
 * The Amazon Ads console does not accept a replayed cookie jar in a fresh
 * context, so its pages must be driven in the browser that holds the session.
 * The window is never closed here - only the temporary tab is.
 */
export async function withLivePage(marketplace, task) {
  const market = String(marketplace ?? config.amazon.marketplace).toUpperCase();
  const { chromium } = await loadPlaywright();

  // Never spawn from here: only the explicit "Open browser" action may create a
  // window. Background checks must reuse the window that is already open.
  if (!(await isDebugEndpointAlive())) {
    throw new Error(
      'No sign-in browser is open. Press "Open browser" in Settings → Amazon account first.',
    );
  }

  const browser = await chromium.connectOverCDP(debugEndpoint());
  const context = browser.contexts()[0] ?? (await browser.newContext({ viewport: null, locale: 'en-US' }));

  const pickPage = () => {
    const pages = context.pages().filter((p) => !p.isClosed());
    return pages.find((p) => p.url().includes('advertising.amazon.com')) ?? pages[0];
  };

  let page = pickPage() ?? (await context.newPage());

  try {
    return await task(page, context);
  } catch (error) {
    if (!/closed/i.test(error.message)) throw error;

    // The seller closed the tab mid-run: open a fresh one and retry once.
    page = await context.newPage();
    return task(page, context);
  }
}

/** True when a live Chrome window is reachable. */
export async function hasLiveBrowser() {
  return isDebugEndpointAlive();
}

export function defaultInboxUrl(marketplace) {
  return (
    getInboxRuntimeConfig().creatorConnectionsUrl ||
    config.browser.creatorConnectionsUrl ||
    creatorConnectionsUrl(marketplace ?? config.amazon.marketplace)
  );
}

export { logger };
