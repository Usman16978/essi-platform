import { config } from '../../../config/env.js';
import { logger } from '../../../config/logger.js';
import { ApiError } from '../../../utils/ApiError.js';
import { creatorConnectionsUrl, resolveFirst, sellerCentralUrl, SIGN_IN_MARKERS } from './selectors.js';
import { getInboxRuntimeConfig } from './runtime-config.js';
import { loadPlaywright, launchChromium, readSessionState, writeSessionState } from './session.js';
import {
  debugEndpoint,
  ensureChromeWindow,
  isDebugEndpointAlive,
} from './chrome-process.js';

/**
 * Interactive sign-in session driven from the dashboard.
 *
 * Chrome runs as a detached process with a persistent profile, and we attach over
 * the DevTools protocol. That means:
 *  - an API restart (nodemon) never closes the window the seller is using;
 *  - the profile keeps the login, so a second visit rarely needs a new OTP;
 *  - "Save session" validates against the same browser, not a fresh context.
 */

let session = null;

const SIGN_IN_URL = /signin|\/ap\/|ap-signin/i;

function isSignInUrl(url) {
  return SIGN_IN_URL.test(String(url ?? ''));
}

/**
 * True when the page is an authenticated Seller Central screen: no sign-in form,
 * no "Sign in" link, and at least one signed-in marker.
 */
async function isLoggedInPage(page) {
  if (isSignInUrl(page.url())) return false;

  const passwordField = await page.locator('input[type="password"]').count().catch(() => 0);
  if (passwordField > 0) return false;

  const signInLink = await page
    .getByRole('link', { name: /^\s*sign\s*in\s*$/i })
    .count()
    .catch(() => 0);
  if (signInLink > 0) return false;

  const body = (await page.locator('body').innerText().catch(() => '')).slice(0, 5_000);

  // A visible sign-in prompt is the only hard "not signed in" signal. Anything
  // else on a Seller Central or Ads console page means the cookies worked.
  if (/sign in to your account|enter your password|create your amazon account/i.test(body)) return false;

  const notFound = /page you requested was not found/i.test(body);
  if (notFound) return false;

  const markers = await page
    .locator('a[href*="seller-forums"], a[href*="forums"], #account-switcher, [data-testid="account-switcher"]')
    .count()
    .catch(() => 0);

  if (markers > 0) return true;

  return /seller central|manage your|account health|seller forums|business reports|creator connections|brand content|affiliate\+ campaigns|amazon ads/i.test(
    body,
  );
}

/** Reports whether Creator Connections is reachable for this seller account. */
async function probeCreatorConnections(page, marketplace) {
  try {
    await page.goto(config.browser.creatorConnectionsUrl ?? creatorConnectionsUrl(marketplace), {
      waitUntil: 'domcontentloaded',
      timeout: 30_000,
    });
    await new Promise((resolve) => setTimeout(resolve, 2_500));

    if (isSignInUrl(page.url())) return 'signin';

    const body = (await page.locator('body').innerText().catch(() => '')).slice(0, 4_000);
    if (/page you requested was not found|we couldn'?t find that page/i.test(body)) return 'not_found';

    return 'ok';
  } catch {
    return 'unknown';
  }
}

function statusPayload() {
  return {
    running: Boolean(session),
    marketplace: session?.marketplace ?? null,
    url: session?.page?.url() ?? null,
    signedIn: session ? !isSignInUrl(session.page.url()) : false,
    startedAt: session?.startedAt ?? null,
    persistent: session?.persistent ?? false,
  };
}

export function getInteractiveStatus() {
  return statusPayload();
}

async function attachOverCdp() {
  const { chromium } = await loadPlaywright();
  return chromium.connectOverCDP(debugEndpoint());
}

export async function startInteractiveSession(marketplace = config.amazon.marketplace) {
  const market = String(marketplace ?? config.amazon.marketplace).toUpperCase();
  if (session) return getInteractiveStatus();

  const runtime = getInboxRuntimeConfig();
  const target =
    runtime.creatorConnectionsUrl || config.browser.creatorConnectionsUrl || sellerCentralUrl('/', market);
  let browser = null;
  let persistent = false;

  if (await isDebugEndpointAlive()) {
    browser = await attachOverCdp();
    persistent = true;
  } else {
    const ready = await ensureChromeWindow(target);

    if (ready) {
      browser = await attachOverCdp();
      persistent = true;
    }
  }

  if (!browser) {
    throw ApiError.conflict(
      'The sign-in window could not start. Wait a few seconds and press "Open browser" again - the bot only reuses its own Chrome profile, your normal Chrome stays untouched.',
      { code: 'CHROME_NOT_STARTED' },
    );
  }

  const context = browser.contexts()[0] ?? (await browser.newContext({ viewport: null, locale: 'en-US' }));
  const existing = context.pages().find((page) => page.url().includes('sellercentral'));
  const page = existing ?? context.pages()[0] ?? (await context.newPage());

  if (!page.url() || page.url() === 'about:blank') {
    await page.goto(target, { waitUntil: 'domcontentloaded' }).catch(() => {});
  }

  // The profile keeps the login exactly like a normal Chrome. Stored cookies are
  // only hydrated when the window is actually on a sign-in page - injecting them
  // into an already-signed-in window used to replace a fresh rolling session
  // with an older one and signed the seller out.
  const onSignInPage = async () => {
    if (isSignInUrl(page.url())) return true;
    const marker = await resolveFirst(page, SIGN_IN_MARKERS, { timeout: 600 }).catch(() => null);
    return Boolean(marker);
  };

  if (await onSignInPage()) {
    const stored = await readSessionState(market).catch(() => null);
    if (stored?.cookies?.length) {
      try {
        await context.addCookies(stored.cookies);
        await page.goto(target, { waitUntil: 'domcontentloaded' }).catch(() => {});
        logger.info('Hydrated the sign-in window from the stored session', {
          marketplace: market,
          cookies: stored.cookies.length,
        });
      } catch (error) {
        logger.warn('Stored cookies could not be applied to the sign-in window', { error: error.message });
      }
    }
  }

  session = { browser, context, page, marketplace: market, startedAt: new Date(), persistent };

  // Keep the page looking like a normal browser session and never let an
  // Amazon hiccup lose the stored cookies: state is flushed every minute.
  await context
    .addInitScript(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
      Object.defineProperty(navigator, 'languages', { get: () => ['en-US', 'en'] });
    })
    .catch(() => {});

  const persistTimer = setInterval(async () => {
    try {
      const state = await context.storageState();
      await writeSessionState(market, state);
    } catch {
      // Session may be mid-navigation; the next tick will retry.
    }
  }, 300_000);
  persistTimer.unref?.();
  session.persistTimer = persistTimer;

  // Only a Playwright-owned browser emits 'disconnected'; a CDP browser may stay
  // alive after the API restarts, which is exactly what we want.
  browser.on('disconnected', () => {
    session = null;
  });

  logger.info('Interactive Seller Central session opened', { marketplace: market, persistent });
  return getInteractiveStatus();
}

export async function saveInteractiveSession(marketplace) {
  if (!session) {
    throw ApiError.conflict('Open the browser and sign in first.', { code: 'BROWSER_NOT_OPEN' });
  }

  const market = String(marketplace ?? session.marketplace).toUpperCase();

  // Validate on the seller's own browser: open a probe tab, load Seller Central
  // home, and accept any authenticated screen (Creator Connections is not
  // available to every account, so it cannot be the acceptance test).
  const probe = await session.context.newPage();
  const runtime = getInboxRuntimeConfig();
  const probeUrl =
    runtime.creatorConnectionsUrl || config.browser.creatorConnectionsUrl || sellerCentralUrl('/', market);

  try {
    await probe.goto(probeUrl, { waitUntil: 'domcontentloaded', timeout: 30_000 }).catch(() => {});
    await new Promise((resolve) => setTimeout(resolve, 2_500));

    const signInForm = await resolveFirst(probe, SIGN_IN_MARKERS, { timeout: 1_000 });
    const loggedIn = !signInForm && (await isLoggedInPage(probe));

    if (!loggedIn) {
      throw ApiError.conflict(
        'This browser is not signed in to Seller Central yet. Sign in with the sub-user in the window, then press "Save session" again.',
        { code: 'NOT_SIGNED_IN' },
      );
    }

    const state = await session.context.storageState();
    if (!state.cookies?.length) {
      throw ApiError.conflict('No cookies were captured. Make sure Seller Central finished loading.', {
        code: 'NO_COOKIES',
      });
    }

    const creatorConnections = await probeCreatorConnections(probe, market);

    await writeSessionState(market, state);
    logger.info('Interactive Seller Central session saved', {
      marketplace: market,
      cookies: state.cookies.length,
      creatorConnections,
    });

    return {
      ...statusPayload(),
      saved: true,
      cookies: state.cookies.length,
      creatorConnections,
    };
  } finally {
    await probe.close().catch(() => {});
  }
}

/**
 * Applies imported cookies to the open window - but never over a working
 * session. Overwriting live cookies with an older export is what silently
 * invalidated the Amazon Ads login before.
 */
export async function applyCookiesToInteractive(cookies) {
  if (!session || !cookies?.length) return false;

  try {
    const url = session.page.url();
    const body = (await session.page.locator('body').innerText().catch(() => '')).slice(0, 400);
    const alreadySignedIn =
      /advertising\.amazon\.com|sellercentral\.amazon\.com/.test(url) &&
      !/sign in with the email|amazon sign-in|access required/i.test(body);

    if (alreadySignedIn) {
      logger.info('Live window is already signed in; imported cookies were not applied');
      return false;
    }

    await session.context.addCookies(cookies);
    await session.page.reload({ waitUntil: 'domcontentloaded' }).catch(() => {});
    return true;
  } catch (error) {
    logger.warn('Cookies could not be applied to the open browser window', { error: error.message });
    return false;
  }
}

export async function closeInteractiveSession() {
  if (!session) return { closed: false };

  if (session.persistTimer) clearInterval(session.persistTimer);

  // Detach only. Closing over CDP would shut the whole Chrome window and drop
  // the Amazon Ads session cookie, so the window is left exactly as it is.
  session = null;
  return { closed: true, detached: true };
}

/**
 * Validates a cookie export by loading Seller Central home in a throwaway
 * browser. Used by the "paste cookies" path.
 */
export async function verifyState(state, marketplace) {
  const { chromium } = await loadPlaywright();

  const launchOptions = {
    headless: true,
    args: ['--excludeSwitches=enable-automation', '--no-sandbox'],
  };
  if (config.browser.channel) launchOptions.channel = config.browser.channel;

  let browser;
  try {
    browser = await chromium.launch(launchOptions);
    const context = await browser.newContext({
      storageState: state,
      locale: 'en-US',
      userAgent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    });
    const page = await context.newPage();

    const runtime = getInboxRuntimeConfig();
    const probeUrl =
      runtime.creatorConnectionsUrl || config.browser.creatorConnectionsUrl || sellerCentralUrl('/', marketplace);

    await page
      .goto(probeUrl, { waitUntil: 'domcontentloaded', timeout: 30_000 })
      .catch(() => {});
    await new Promise((resolve) => setTimeout(resolve, 2_500));

    const loggedIn = await isLoggedInPage(page);
    if (!loggedIn) {
      return {
        ok: false,
        reason:
          'Amazon did not accept these cookies. Export them again while Seller Central is open and signed in, or use the browser sign-in option.',
      };
    }
    const creatorConnections = await probeCreatorConnections(page, marketplace);
    return { ok: true, creatorConnections };
  } finally {
    await browser?.close().catch(() => {});
  }
}
