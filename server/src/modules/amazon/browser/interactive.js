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

/**
 * Attaches to the dedicated Chrome window if it is open. Used after an API
 * restart, when the in-memory session object is gone but the window (and its
 * login) is still there.
 */
async function attachLiveSession(marketplace) {
  if (session) return session;

  if (!(await isDebugEndpointAlive())) return null;

  const market = String(marketplace ?? config.amazon.marketplace).toUpperCase();
  const browser = await attachOverCdp();
  const context =
    browser.contexts()[0] ?? (await browser.newContext({ viewport: null, locale: 'en-US' }));

  const pages = context.pages().filter((page) => !page.isClosed());
  const page =
    pages.find((item) => item.url().includes('advertising.amazon.com')) ??
    pages.find((item) => item.url().includes('sellercentral')) ??
    pages[0] ??
    (await context.newPage());

  session = { browser, context, page, marketplace: market, startedAt: new Date(), persistent: true };

  browser.on('disconnected', () => {
    session = null;
  });

  startPersistTimer(session, market);
  return session;
}

function startPersistTimer(liveSession, market) {
  if (liveSession.persistTimer) return;

  const AUTH_COOKIE = /^(at-main|sess-at-main|x-main|session-token|session-id|sst-main)$/i;

  const persistTimer = setInterval(async () => {
    try {
      // Never overwrite the saved jar with a signed-out window. This is the
      // one thing that silently destroyed a working session before.
      if (!liveSession.page || (await isOnSignInPage(liveSession.page))) return;

      const state = await liveSession.context.storageState();
      const hasAuth = state.cookies?.some((cookie) => AUTH_COOKIE.test(cookie.name));
      if (hasAuth) await writeSessionState(market, state);
    } catch {
      // Session may be mid-navigation; the next tick will retry.
    }
  }, 300_000);
  persistTimer.unref?.();
  liveSession.persistTimer = persistTimer;
}

function liveTarget(market) {
  const runtime = getInboxRuntimeConfig();
  return (
    runtime.creatorConnectionsUrl ||
    config.browser.creatorConnectionsUrl ||
    sellerCentralUrl('/', market)
  );
}

async function isOnSignInPage(page) {
  if (isSignInUrl(page.url())) return true;
  const marker = await resolveFirst(page, SIGN_IN_MARKERS, { timeout: 800 }).catch(() => null);
  return Boolean(marker);
}

const CAPTCHA_MARKERS =
  /enter the characters you see below|type the characters you see|amazon captcha|robot check|verify you are a human|api-services-support@amazon\.com/i;

export function isCaptchaText(text) {
  return CAPTCHA_MARKERS.test(String(text ?? ''));
}

async function isOnCaptchaPage(page) {
  if (/validatecaptcha|\/errors\//i.test(page.url())) return true;
  const body = (await page.locator('body').innerText().catch(() => '')).slice(0, 3_000);
  return isCaptchaText(body);
}

/** URL + visible text of the live window, without opening a new connection. */
export async function getLivePageSnapshot() {
  if (!session?.page) return null;
  const url = session.page.url();
  const body = (await session.page.locator('body').innerText().catch(() => '')).slice(0, 3_000);
  return { url, body };
}

/**
 * Attaches to an already-open Chrome window (after an API restart) and returns
 * its current page snapshot. Never launches Chrome and never navigates.
 */
export async function ensureLiveSession(marketplace) {
  if (!session) {
    const live = await attachLiveSession(marketplace).catch(() => null);
    if (!live) return null;
  }
  return getLivePageSnapshot();
}

/**
 * Applies the saved cookie jar to the live window, but **only** when that
 * window is actually showing Amazon's sign-in page. Injecting into a
 * signed-in window is what replaced a fresh rolling session with an older one
 * and signed the seller out.
 *
 * @returns {{hydrated: boolean, reason: string}}
 */
const hydrateAttempts = new Map();

export async function hydrateLiveWindow(marketplace, cookieOverride) {
  const market = String(marketplace ?? config.amazon.marketplace).toUpperCase();

  // Automatic calls (sync, status) retry at most once a minute; an explicit
  // cookie import always runs.
  if (!cookieOverride?.length) {
    const last = hydrateAttempts.get(market) ?? 0;
    if (Date.now() - last < 60_000) return { hydrated: false, reason: 'throttled' };
    hydrateAttempts.set(market, Date.now());
  } else {
    hydrateAttempts.delete(market);
  }

  const stored = cookieOverride?.length
    ? { cookies: cookieOverride }
    : await readSessionState(market).catch(() => null);

  if (!stored?.cookies?.length) return { hydrated: false, reason: 'no-saved-session' };

  const live = await attachLiveSession(market).catch(() => null);
  if (!live) return { hydrated: false, reason: 'no-browser' };

  const { page, context } = live;

  await page.waitForLoadState('domcontentloaded').catch(() => {});

  // A freshly relaunched Chrome often sits on about:blank for a moment. If we
  // check then, it looks "already signed in" and the real redirect to the
  // sign-in page is missed. Always land on the target first.
  const currentUrl = page.url();
  const onAmazon = /amazon\.com|sellercentral/i.test(currentUrl);

  if (!onAmazon) {
    await page.goto(liveTarget(market), { waitUntil: 'domcontentloaded' }).catch(() => {});
    await new Promise((resolve) => setTimeout(resolve, 2_500));
  }

  // Amazon sometimes answers a cookie replay with a CAPTCHA instead of the
  // console. Re-injecting cannot solve that - the seller has to solve it once.
  if (await isOnCaptchaPage(page)) {
    return { hydrated: false, reason: 'captcha' };
  }

  if (!(await isOnSignInPage(page))) {
    return { hydrated: false, reason: 'already-signed-in' };
  }

  try {
    // Inject on a neutral page, then navigate. Adding cookies while Amazon is
    // already loaded looks like a session being swapped mid-request and is a
    // strong bot signal (the same reason Cookie-Editor imports get challenged).
    await page.goto('about:blank').catch(() => {});
    await context.addCookies(stored.cookies);
    await page.goto(liveTarget(market), { waitUntil: 'domcontentloaded' }).catch(() => {});
    await new Promise((resolve) => setTimeout(resolve, 3_500));

    if (await isOnCaptchaPage(page)) {
      return { hydrated: false, reason: 'captcha' };
    }

    if (await isOnSignInPage(page)) {
      return { hydrated: false, reason: 'cookies-expired' };
    }

    logger.info('Saved cookies signed the live window in', { marketplace: market });
    return { hydrated: true, reason: 'ok' };
  } catch (error) {
    logger.warn('Saved cookies could not be applied to the live window', { error: error.message });
    return { hydrated: false, reason: 'apply-failed' };
  }
}

export async function startInteractiveSession(marketplace = config.amazon.marketplace) {
  const market = String(marketplace ?? config.amazon.marketplace).toUpperCase();
  if (session) return getInteractiveStatus();

  const target = liveTarget(market);

  if (!(await isDebugEndpointAlive())) {
    const ready = await ensureChromeWindow(target);
    if (!ready) {
      throw ApiError.conflict(
        'The sign-in window could not start. Wait a few seconds and press "Open browser" again - the bot only reuses its own Chrome profile, your normal Chrome stays untouched.',
        { code: 'CHROME_NOT_STARTED' },
      );
    }
  }

  const live = await attachLiveSession(market);
  if (!live) {
    throw ApiError.conflict(
      'The sign-in window could not be attached. Wait a few seconds and press "Open browser" again.',
      { code: 'CHROME_NOT_STARTED' },
    );
  }

  const { context, page } = live;

  if (!page.url() || page.url() === 'about:blank') {
    await page.goto(target, { waitUntil: 'domcontentloaded' }).catch(() => {});
  }

  // The profile keeps the login exactly like a normal Chrome. Saved cookies are
  // only applied when the window is on the sign-in page.
  await hydrateLiveWindow(market).catch(() => null);

  // Keep the page looking like a normal browser session.
  await context
    .addInitScript(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
      Object.defineProperty(navigator, 'languages', { get: () => ['en-US', 'en'] });
    })
    .catch(() => {});

  logger.info('Interactive Seller Central session opened', { marketplace: market, persistent: true });
  return getInteractiveStatus();
}

export async function saveInteractiveSession(marketplace) {
  const market = String(marketplace ?? session?.marketplace ?? config.amazon.marketplace).toUpperCase();
  const live = session ?? (await attachLiveSession(market));

  if (!live) {
    throw ApiError.conflict(
      'Open the browser and sign in first - the bot Chrome window is not running.',
      { code: 'BROWSER_NOT_OPEN' },
    );
  }

  // Validate in the *existing* window instead of opening a probe tab. A second
  // tab flashing open (sometimes through accounts.google.com) confused the
  // seller and served no purpose.
  const page = live.page;
  await page.waitForLoadState('domcontentloaded').catch(() => {});

  if (await isOnCaptchaPage(page)) {
    throw ApiError.conflict(
      'Amazon is showing a CAPTCHA in the browser window. Solve it there once, then press "Save session" again.',
      { code: 'CAPTCHA_REQUIRED' },
    );
  }

  const signInForm = await resolveFirst(page, SIGN_IN_MARKERS, { timeout: 1_000 });
  let loggedIn = !signInForm && (await isLoggedInPage(page));

  if (!loggedIn) {
    await page.goto(liveTarget(market), { waitUntil: 'domcontentloaded', timeout: 30_000 }).catch(() => {});
    await new Promise((resolve) => setTimeout(resolve, 2_500));

    const stillSignIn = await resolveFirst(page, SIGN_IN_MARKERS, { timeout: 1_000 });
    loggedIn = !stillSignIn && (await isLoggedInPage(page));
  }

  if (!loggedIn) {
    throw ApiError.conflict(
      'This browser is not signed in to Seller Central yet. Sign in with the sub-user in the window, then press "Save session" again.',
      { code: 'NOT_SIGNED_IN' },
    );
  }

  const state = await live.context.storageState();
  if (!state.cookies?.length) {
    throw ApiError.conflict('No cookies were captured. Make sure Seller Central finished loading.', {
      code: 'NO_COOKIES',
    });
  }

  const creatorConnections = await probeCreatorConnections(page, market);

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
}

/**
 * Writes the live window's current cookies to disk after a successful sync.
 * This keeps the saved jar identical to the browser that is actually working,
 * so a later restart reopens signed in.
 */
export async function persistLiveSession(marketplace) {
  const market = String(marketplace ?? config.amazon.marketplace).toUpperCase();
  const live = await attachLiveSession(market).catch(() => null);
  if (!live) return false;

  try {
    if (await isOnSignInPage(live.page)) return false;

    const state = await live.context.storageState();
    const hasAuth = state.cookies?.some((cookie) =>
      /^(at-main|sess-at-main|x-main|session-token|session-id|sst-main)$/i.test(cookie.name),
    );
    if (!hasAuth) return false;

    await writeSessionState(market, state);
    return true;
  } catch {
    return false;
  }
}

/**
 * Applies imported cookies to the open window - but never over a working
 * session. Overwriting live cookies with an older export is what silently
 * invalidated the Amazon Ads login before.
 */
export async function applyCookiesToInteractive(cookies, marketplace) {
  if (!cookies?.length) return false;

  try {
    // Works after an API restart too: attach to the existing Chrome window
    // instead of requiring the in-memory session object.
    const result = await hydrateLiveWindow(marketplace, cookies);
    if (result.hydrated) return true;

    if (result.reason === 'already-signed-in') {
      logger.info('Live window is already signed in; imported cookies were not applied');
    }
    return false;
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
