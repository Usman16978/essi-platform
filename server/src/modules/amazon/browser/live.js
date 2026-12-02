import { logger } from '../../../config/logger.js';
import { debugEndpoint, isDebugEndpointAlive, spawnChromeWindow, waitForDebugEndpoint } from './chrome-process.js';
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

  let browser = null;

  if (await isDebugEndpointAlive()) {
    browser = await chromium.connectOverCDP(debugEndpoint());
  } else {
    const target =
      getInboxRuntimeConfig().creatorConnectionsUrl ||
      config.browser.creatorConnectionsUrl ||
      sellerCentralUrl('/', market);

    const spawned = await spawnChromeWindow(target);
    if (spawned && (await waitForDebugEndpoint())) {
      browser = await chromium.connectOverCDP(debugEndpoint());
    } else {
      throw new Error(
        'The sign-in browser is not running. Open Settings → Amazon account → Open browser once.',
      );
    }
  }

  const context = browser.contexts()[0] ?? (await browser.newContext({ viewport: null, locale: 'en-US' }));
  const page = await context.newPage();

  try {
    return await task(page, context);
  } finally {
    await page.close().catch(() => {});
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
