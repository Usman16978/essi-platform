import crypto from 'node:crypto';
import { config } from '../../../config/env.js';
import { logger } from '../../../config/logger.js';
import { ApiError } from '../../../utils/ApiError.js';
import { AmazonAdapter } from './base.adapter.js';
import {
  ASIN_INPUT_SELECTORS,
  COMPOSER_SELECTORS,
  INVENTORY_ROW_SELECTORS,
  SEND_BUTTON_SELECTORS,
  SIGN_IN_MARKERS,
  THREAD_MESSAGE_SELECTORS,
  THREAD_ROW_SELECTORS,
  creatorConnectionsUrl,
  resolveFirst,
  sellerCentralUrl,
} from '../browser/selectors.js';
import { captureDebugArtifacts, hasSessionState, withPage } from '../browser/session.js';
import { withLivePage, hasLiveBrowser } from '../browser/live.js';
import { getLivePageSnapshot, isCaptchaText } from '../browser/interactive.js';
import { getInboxRuntimeConfig } from '../browser/runtime-config.js';

/**
 * Seller Central browser adapter (Creator Connections + sample ordering).
 *
 * Rules this class obeys on purpose:
 *  - it never types into a composer without an approved reply already in hand;
 *  - it never bypasses a CAPTCHA or MFA challenge - a challenge marks the
 *    connection degraded and hands the action back to the seller;
 *  - it never places an order unless AMAZON_LIVE_ORDERS=true;
 *  - every failure captures a screenshot + HTML so selectors can be fixed from
 *    evidence rather than guesses.
 */

const MESSAGE_LIMIT = 40;

/** Short-lived cache for the live-window sign-in probe (status is polled often). */
let lastProbe = { at: 0, value: null };

/** Resolved Creator Connections URL per marketplace (discovered once per process). */
const creatorConnectionsCache = new Map();

function humanPause(min = 250, max = 900) {
  const ms = Math.round(min + Math.random() * (max - min));
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseOccurredAt(text, fallback = new Date()) {
  if (!text) return fallback;
  const cleaned = String(text).replace(/\s+/g, ' ').trim();
  const parsed = Date.parse(cleaned);
  if (!Number.isNaN(parsed)) return new Date(parsed);
  // "Nov 12" / "12 Nov" without a year: assume the current year.
  const withYear = Date.parse(`${cleaned} ${new Date().getFullYear()}`);
  return Number.isNaN(withYear) ? fallback : new Date(withYear);
}

function fingerprint(...parts) {
  return crypto.createHash('sha1').update(parts.filter(Boolean).join('|')).digest('hex').slice(0, 24);
}

/** Turns a drawer timestamp ("9 hours ago", "11/26/2026", "10:11 AM") into ms. */
function timeScore(text) {
  const raw = String(text || '').toLowerCase().trim();
  const now = Date.now();
  let match;

  if ((match = raw.match(/(\d+)\s*(?:sec|second)s?\s*ago/))) return now - Number(match[1]) * 1_000;
  if ((match = raw.match(/(\d+)\s*(?:min|minute)s?\s*ago/))) return now - Number(match[1]) * 60_000;
  if ((match = raw.match(/(\d+)\s*(?:hour|hr)s?\s*ago/))) return now - Number(match[1]) * 3_600_000;
  if ((match = raw.match(/(\d+)\s*day(?:s)?\s*ago/))) return now - Number(match[1]) * 86_400_000;
  if (/yesterday/.test(raw)) return now - 86_400_000;

  if ((match = raw.match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/))) {
    const month = Number(match[1]) - 1;
    const day = Number(match[2]);
    const year = Number(match[3]) < 100 ? 2000 + Number(match[3]) : Number(match[3]);
    return new Date(year, month, day).getTime();
  }

  if ((match = raw.match(/(\d{1,2}):(\d{2})\s*(am|pm)?/))) {
    const date = new Date();
    let hours = Number(match[1]);
    if (match[3] === 'pm' && hours < 12) hours += 12;
    if (match[3] === 'am' && hours === 12) hours = 0;
    date.setHours(hours, Number(match[2]), 0, 0);
    return date.getTime();
  }

  return 0;
}

export class BrowserAmazonAdapter extends AmazonAdapter {
  get mode() {
    return 'browser';
  }

  get isMock() {
    return false;
  }

  get capabilities() {
    const base = ['creator_messages', 'catalog_lookup', 'inventory_lookup'];
    return config.amazon.liveOrders ? [...base, 'sample_orders'] : base;
  }

  /** True only when the seller explicitly enabled live order placement. */
  get supportsLiveOrders() {
    return Boolean(config.amazon.liveOrders);
  }

  get marketplace() {
    return config.browser.marketplace;
  }

  /** True when the configured inbox lives on the Amazon Ads console. */
  get isAdsConsole() {
    const url =
      getInboxRuntimeConfig().creatorConnectionsUrl || config.browser.creatorConnectionsUrl || '';
    return /advertising\.amazon\.com/i.test(url);
  }

  /** Throws when the stored session is missing or has been signed out. */
  async assertSignedIn(page) {
    if (page.url().includes('signin') || page.url().includes('/ap/')) {
      throw new ApiError(401, 'The Seller Central session has expired. Open Settings → Amazon account and sign in again.', {
        code: 'SESSION_EXPIRED',
      });
    }

    const signIn = await resolveFirst(page, SIGN_IN_MARKERS, { timeout: 800 });
    if (signIn) {
      throw new ApiError(401, 'The Seller Central session has expired. Open Settings → Amazon account and sign in again.', {
        code: 'SESSION_EXPIRED',
      });
    }

    const signInLink = await page
      .getByRole('link', { name: /^\s*sign\s*in\s*$/i })
      .count()
      .catch(() => 0);

    const bodyText = (await page.locator('body').innerText().catch(() => '')).slice(0, 4_000);
    const notFound = /page you requested was not found|we couldn'?t find that page/i.test(bodyText);

    if (signInLink > 0 || notFound) {
      throw new ApiError(401, 'The Seller Central session has expired. Open the browser from the Amazon page and sign in again.', {
        code: 'SESSION_EXPIRED',
      });
    }
  }

  /**
   * Opens the configured brand when the account has several brands in Creator
   * Connections ("Select a brand to continue"). No-op for single-brand accounts.
   */
  async selectBrand(page) {
    const runtime = getInboxRuntimeConfig();
    const brand = runtime.brandName || config.amazon.brandName;
    if (!brand) return false;

    const card = page.getByText(brand, { exact: false }).first();
    if (!(await card.count().catch(() => 0))) return false;

    await card.click().catch(() => {});
    await humanPause(700, 1_400);
    return true;
  }

  /**
   * Finds the Creator Connections URL for this account.
   *
   * The path differs between seller accounts and marketplaces (and a brand that
   * is not enrolled simply has no entry), so the URL is discovered from Seller
   * Central's own navigation instead of being hardcoded.
   */
  async resolveInboxUrl(page, marketplace) {
    if (config.browser.creatorConnectionsUrl) return config.browser.creatorConnectionsUrl;

    const runtime = getInboxRuntimeConfig();
    if (runtime.creatorConnectionsUrl) return runtime.creatorConnectionsUrl;

    const cached = creatorConnectionsCache.get(marketplace);
    if (cached) return cached;

    await page.goto(sellerCentralUrl('/', marketplace), { waitUntil: 'domcontentloaded' });
    await new Promise((resolve) => setTimeout(resolve, 2_000));

    const hrefs = await page
      .locator('a[href]')
      .evaluateAll((nodes) => nodes.map((node) => node.href).filter(Boolean))
      .catch(() => []);

    const match = hrefs.find((href) => /creator[-_]?connections/i.test(href));
    const resolved = match ?? creatorConnectionsUrl(marketplace);
    creatorConnectionsCache.set(marketplace, resolved);
    return resolved;
  }

  async healthCheck() {
    const started = Date.now();
    const marketplace = this.marketplace;

    if (this.isAdsConsole) {
      const alive = await hasLiveBrowser();
      if (!alive) {
        return {
          ok: false,
          latencyMs: Date.now() - started,
          detail: 'No sign-in browser is open. Press "Open browser" in Settings → Amazon account.',
        };
      }

      // The debug port being alive does not mean the Amazon session is: the
      // window may be on the sign-in page or on a CAPTCHA.
      let pageUrl = null;
      let pageBody = '';

      const snap = await getLivePageSnapshot().catch(() => null);
      if (snap?.url && snap.url !== 'about:blank') {
        pageUrl = snap.url;
        pageBody = snap.body ?? '';
      }

      if (!pageUrl) {
        // Avoid a new CDP connection on every poll: a just-created connection is
        // kept and reused by hydrateLiveWindow/sync.
        if (!lastProbe.value || Date.now() - lastProbe.at > 15_000) {
          const view = await withLivePage(marketplace, async (page) => ({
            url: page.url(),
            body: (await page.locator('body').innerText().catch(() => '')).slice(0, 3_000),
          })).catch(() => null);
          pageUrl = view?.url ?? null;
          pageBody = view?.body ?? '';
          lastProbe = { at: Date.now(), value: { pageUrl, pageBody } };
        } else {
          pageUrl = lastProbe.value.pageUrl;
          pageBody = lastProbe.value.pageBody ?? '';
        }
      }

      if (isCaptchaText(pageBody) || /validatecaptcha|\/errors\//i.test(pageUrl ?? '')) {
        return {
          ok: false,
          latencyMs: Date.now() - started,
          detail:
            'Amazon asked for a CAPTCHA after the cookies were applied. Solve it once in the browser window, then press "Save session".',
        };
      }

      if (pageUrl && /\/ap\/signin|amazon\.com\/signin|signin\?/i.test(pageUrl)) {
        return {
          ok: false,
          latencyMs: Date.now() - started,
          detail:
            'The sign-in window is showing the Amazon sign-in page. Sign in there once, then press "Save session".',
        };
      }

      return {
        ok: true,
        latencyMs: Date.now() - started,
        detail: 'Sign-in browser is open; Creator Connections is read from that window.',
      };
    }

    if (!(await hasSessionState(marketplace))) {
      return {
        ok: false,
        latencyMs: Date.now() - started,
        detail:
          'Seller Central is not connected yet. Open Settings → Amazon account and sign in once.',
      };
    }

    try {
      return await withPage(marketplace, async (page) => {
        const inboxUrl = await this.resolveInboxUrl(page, marketplace);
        await page.goto(inboxUrl, { waitUntil: 'domcontentloaded' });
        await humanPause();
        await this.assertSignedIn(page);
        await this.selectBrand(page);

        const body = (await page.locator('body').innerText().catch(() => '')).slice(0, 2_000);
        if (/page you requested was not found/i.test(body)) {
          return {
            ok: false,
            latencyMs: Date.now() - started,
            detail:
              'This seller account has no Creator Connections access. Use the account (or brand) that is enrolled in Creator Connections.',
          };
        }

        return {
          ok: true,
          latencyMs: Date.now() - started,
          detail: `Creator Connections reachable on ${marketplace}${config.amazon.brandName ? ` for ${config.amazon.brandName}` : ''}.`,
        };
      });
    } catch (error) {
      return {
        ok: false,
        latencyMs: Date.now() - started,
        detail: error.message,
      };
    }
  }

  /**
   * Reads the Creator Connections inbox and returns a flat list of messages.
   * The caller (ingest service) groups them by `threadId`.
   */
  /* ------------------------------------------------ Amazon Ads console flow */

  async assertAdsSignedIn(page) {
    const title = await page.title().catch(() => '');
    const body = (await page.locator('body').innerText().catch(() => '')).slice(0, 800);

    if (
      /amazon sign-in/i.test(title) ||
      /sign in with the email you use for amazon ads/i.test(body) ||
      page.url().includes('/ap/signin')
    ) {
      throw new ApiError(
        401,
        'The Amazon Ads session expired. Open Settings → Amazon account and sign in again.',
        { code: 'SESSION_EXPIRED' },
      );
    }
  }

  async openAdsDrawer(page) {
    const container = page.locator('[data-testid="CHANNEL-SCROLL-CONTAINER"]');

    for (let attempt = 0; attempt < 3; attempt += 1) {
      if (await container.count()) return true;

      const back = page.locator('[data-testid="storm-ui-icon-arrow-left"]').first();
      if (await back.count().catch(() => 0)) {
        await back.click({ timeout: 5000 }).catch(() => {});
        await page.waitForTimeout(1400);
      }

      const button = page.getByRole('button', { name: /message/i }).first();
      if (!(await button.count().catch(() => 0))) {
        await page.waitForTimeout(1500);
        continue;
      }

      await button.click({ timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(2600);
    }

    return (await container.count()) > 0;
  }

  /**
   * Reads a whole thread: the message pane has its own scrollbar, so the list is
   * scrolled to the top before reading (older bubbles hold the address/links).
   */
  async readThreadMessages(page) {
    // textContent, not innerText: a clipped/scrolled bubble still exposes its
    // whole text, so the address and links are never cut off.
    const collect = () =>
      page
        .evaluate(() =>
          Array.from(document.querySelectorAll('[data-testid="CHAT-MESSAGE"]')).map((node) => node.textContent || ''),
        )
        .catch(() => []);

    // Wait until the thread actually rendered.
    for (let wait = 0; wait < 10; wait += 1) {
      if ((await page.locator('[data-testid="CHAT-MESSAGE"]').count().catch(() => 0)) > 0) break;
      await page.waitForTimeout(500);
    }

    // Human-like scroll to the top of the message pane with the mouse wheel.
    const box = await page
      .locator('[data-testid="CHAT-MESSAGE"]')
      .first()
      .boundingBox()
      .catch(() => null);

    if (box) {
      await page.mouse.move(box.x + box.width / 2, Math.max(box.y + 20, box.y));
      for (let i = 0; i < 6; i += 1) {
        await page.mouse.wheel(0, -600);
        await page.waitForTimeout(250);
      }
    }

    return collect();
  }

  /** Reads the Ads-console Messages drawer (read-only). */
  async readAdsMessages(page, limit, { monitor = false } = {}) {
    const inboxUrl =
      getInboxRuntimeConfig().creatorConnectionsUrl || config.browser.creatorConnectionsUrl;

    const base = String(inboxUrl).split('?')[0];
    if (!page.url().startsWith(base)) {
      await page.goto(inboxUrl, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(3000);
    }
    await this.assertAdsSignedIn(page);

    if (!(await this.openAdsDrawer(page))) {
      await captureDebugArtifacts(page, 'ads-drawer-missing');
      throw new ApiError(502, 'The Messages drawer did not open on the Ads console.', {
        code: 'SELECTOR_MISMATCH',
      });
    }

    const rows = page.locator('[data-testid="CHANNEL-SCROLL-CONTAINER"] > div');
    const total = await rows.count();

    // Read the list once, keeping each row's position.
    const list = [];
    for (let index = 0; index < total; index += 1) {
      const meta = await rows
        .nth(index)
        .evaluate((node) => {
          const img = node.querySelector('img[data-testid="creator-avatar-icon"]');
          const paragraphs = node.querySelectorAll('p');
          return {
            name: img?.getAttribute('alt') ?? paragraphs[0]?.textContent?.trim() ?? '',
            time: paragraphs[1]?.textContent?.trim() ?? '',
            preview: paragraphs[2]?.textContent?.trim() ?? '',
            unread: Boolean(node.querySelector('span[aria-label="Unread message"]')),
          };
        })
        .catch(() => null);

      if (meta?.name) list.push({ ...meta, index });
    }

    // First sync reads the newest conversations. Every later sync is a monitor
    // pass: only threads Amazon marks unread are opened, so already-imported
    // messages are never read again.
    const candidates = monitor ? list.filter((row) => row.unread) : list;

    if (monitor && !candidates.length) {
      logger.info('Monitor sync: no unread conversations');
      return [];
    }

    // Newest first, and each creator only once per sync - the same person can
    // appear several times in the drawer, which used to re-open the same thread.
    const seenNames = new Set();
    const targets = [...candidates]
      .sort((a, b) => timeScore(b.time) - timeScore(a.time))
      .filter((row) => {
        const key = row.name.trim().toLowerCase();
        if (seenNames.has(key)) return false;
        seenNames.add(key);
        return true;
      })
      .slice(0, Math.min(limit, 3));

    logger.info('Creator Connections threads to read', {
      mode: monitor ? 'monitor' : 'initial',
      rows: list.length,
      unread: list.filter((row) => row.unread).length,
      targets: targets.map((row) => row.name),
    });

    const messages = [];
    const brand = (getInboxRuntimeConfig().brandName || config.amazon.brandName || '').trim();
    const escape = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    for (const target of targets) {
      const prefix = new RegExp(`^${escape(target.name)}\\s+\\d{1,2}:\\d{2}\\s*(?:AM|PM)?\\s*`, 'i');

      try {
        // Human-ish pacing between conversations.
        await page.waitForTimeout(2500 + Math.round(Math.random() * 2500));

        const row = rows.nth(target.index);
        if (!(await row.count().catch(() => 0))) continue;

        await row.click({ timeout: 8000 });

        // Stay inside the conversation for a moment, like a person reading it.
        await page.waitForTimeout(1500 + Math.round(Math.random() * 1200));

        const header = (await page.locator('[data-testid="chat-breadcrumb-header"]').first().innerText().catch(() => '')) ||
          (await page.locator('body').innerText().catch(() => '')).slice(0, 400);

        if (target.name && !header.toLowerCase().includes(target.name.toLowerCase())) {
          logger.warn('Opened a different conversation than expected; skipping', { expected: target.name });
          const back = page.locator('[data-testid="storm-ui-icon-arrow-left"]').first();
          if (await back.count().catch(() => 0)) {
            await back.click({ timeout: 5000 }).catch(() => {});
            await page.waitForTimeout(1200);
          }
          continue;
        }

        const bodyText = (await page.locator('body').innerText().catch(() => '')).slice(0, 900);
        if (/something went wrong/i.test(bodyText)) {
          logger.warn('Ads console returned an error for a conversation; cooling down', {
            creator: target.name,
          });
          await page.reload({ waitUntil: 'domcontentloaded' }).catch(() => {});
          await page.waitForTimeout(12_000);
          await this.openAdsDrawer(page);
          continue;
        }

        await this.assertAdsSignedIn(page);

        const bubbles = await this.readThreadMessages(page);

        const seen = new Set();
        const threadTime = parseOccurredAt(target.time);
        let position = 0;

        // Bubbles are read top to bottom (oldest to newest). Amazon only shows a
        // date, not a clock time, so every bubble in one thread would otherwise
        // share the exact same timestamp and lose its order. A one-second step
        // keeps the reading order stable without changing the visible date.
        for (const raw of bubbles) {
          let text = String(raw).replace(/\s+/g, ' ').trim();
          text = text.replace(prefix, '').trim();
          if (!text || text.length < 2 || seen.has(text)) continue;
          seen.add(text);

          const outbound = brand ? new RegExp(`^${escape(brand)}\\b`, 'i').test(text) : false;

          messages.push({
            threadId: fingerprint('ads-thread', target.name),
            threadUrl: inboxUrl,
            creatorName: target.name,
            creatorHandle: fingerprint('ads-handle', target.name),
            externalId: fingerprint('ads-msg', target.name, text.slice(0, 160)),
            body: text,
            direction: outbound ? 'outbound' : 'inbound',
            occurredAt: new Date(threadTime.getTime() + position * 1000),
            unread: target.unread,
          });

          position += 1;
        }
      } catch (error) {
        if (error.code === 'SESSION_EXPIRED') {
          // Keep whatever was already read instead of discarding a whole sync.
          if (messages.length) {
            logger.warn('Session expired mid-sync; returning the messages read so far', {
              collected: messages.length,
            });
            break;
          }
          throw error;
        }
        logger.warn('A Creator Connections conversation could not be read', {
          creator: target.name,
          error: error.message,
        });
      } finally {
        const back = page.locator('[data-testid="storm-ui-icon-arrow-left"]').first();
        if (await back.count().catch(() => 0)) {
          await back.click({ timeout: 5_000 }).catch(() => {});
          await page.waitForTimeout(1500);
        }
      }
    }

    return messages;
  }

  async fetchMessages({ limit = MESSAGE_LIMIT, since } = {}) {
    const marketplace = this.marketplace;

    if (!(await hasSessionState(marketplace))) {
      throw new ApiError(401, 'Amazon is not connected yet. Open Settings → Amazon account and sign in once.', {
        code: 'SESSION_EXPIRED',
      });
    }

    if (this.isAdsConsole) {
      return withLivePage(marketplace, (page) =>
        this.readAdsMessages(page, limit, { monitor: Boolean(since) }),
      );
    }

    return withPage(marketplace, async (page) => {
      const inboxUrl = await this.resolveInboxUrl(page, marketplace);
      await page.goto(inboxUrl, { waitUntil: 'domcontentloaded' });
      await humanPause(500, 1_200);
      await this.assertSignedIn(page);
      await this.selectBrand(page);

      const bodyText = (await page.locator('body').innerText().catch(() => '')).slice(0, 2_000);
      if (/page you requested was not found/i.test(bodyText)) {
        throw new ApiError(
          409,
          'Creator Connections is not available for this seller account. Sign in with the account that has Creator Connections (or the brand enrolled in it) and sync again.',
          { code: 'CC_UNAVAILABLE' },
        );
      }

      const rows = await this.readThreadRows(page);
      if (!rows.length) {
        await captureDebugArtifacts(page, 'inbox-no-rows');
        throw new ApiError(
          502,
          'No conversation rows matched the inbox selectors. Debug artifacts were saved for review.',
          { code: 'SELECTOR_MISMATCH' },
        );
      }

      const messages = [];
      for (const row of rows.slice(0, limit)) {
        try {
          const threadMessages = await this.readThread(page, row);
          messages.push(...threadMessages);
        } catch (error) {
          logger.warn('Skipping a thread that could not be read', {
            thread: row.href ?? row.name,
            error: error.message,
          });
        }
        await humanPause(400, 1_100);
      }

      logger.info('Creator Connections inbox scanned', { threads: rows.length, messages: messages.length });
      return messages;
    });
  }

  async readThreadRows(page) {
    const found = await resolveFirst(page, THREAD_ROW_SELECTORS, { timeout: 6_000 });
    if (!found) return [];

    const handles = await page.locator(found.selector).all();
    const rows = [];

    for (const handle of handles) {
      try {
        const text = ((await handle.innerText({ timeout: 1_500 })) ?? '').replace(/\s+/g, ' ').trim();
        if (!text) continue;

        const href = await handle.getAttribute('href', { timeout: 500 }).catch(() => null);
        const aria = await handle.getAttribute('aria-label', { timeout: 500 }).catch(() => null);
        const lines = text.split(' ').filter(Boolean);

        rows.push({
          name: (aria ?? lines.slice(0, 4).join(' ')).slice(0, 120),
          text,
          href: href ? new URL(href, page.url()).toString() : page.url(),
          unread: /unread|new message/i.test(aria ?? '') || /unread/i.test(text),
        });
      } catch {
        // Row disappeared mid-read (list refresh) - ignore it.
      }
    }

    return rows;
  }

  async readThread(page, row) {
    const before = page.url();
    await page.goto(row.href, { waitUntil: 'domcontentloaded' });
    await humanPause(600, 1_400);
    await this.assertSignedIn(page);

    const bubbles = await resolveFirst(page, THREAD_MESSAGE_SELECTORS, { timeout: 5_000 });
    if (!bubbles) {
      await captureDebugArtifacts(page, 'thread-no-bubbles');
      await page.goto(before, { waitUntil: 'domcontentloaded' }).catch(() => {});
      return [];
    }

    const nodes = await page.locator(bubbles.selector).all();
    const threadId = fingerprint('thread', row.href);
    const messages = [];

    for (const node of nodes) {
      const body = ((await node.innerText().catch(() => '')) ?? '').replace(/\n{2,}/g, '\n').trim();
      if (!body) continue;

      const className = (await node.getAttribute('class', { timeout: 400 }).catch(() => '')) ?? '';
      const alignment = await node
        .evaluate((element) => {
          const style = window.getComputedStyle(element);
          return style.alignSelf || style.marginLeft;
        })
        .catch(() => '');

      const outbound = /outbound|seller|sent/i.test(className) || /right/.test(String(alignment));

      messages.push({
        threadId,
        threadUrl: row.href,
        creatorName: row.name || 'Creator',
        creatorHandle: fingerprint('handle', row.name || row.href),
        externalId: fingerprint('message', threadId, body.slice(0, 200)),
        body,
        direction: outbound ? 'outbound' : 'inbound',
        occurredAt: parseOccurredAt(body.match(/\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2}(?:,\s*\d{4})?/i)?.[0]),
        unread: Boolean(row.unread),
      });
    }

    return messages;
  }

  async sendMessage({ threadId, threadUrl, body, creatorName }) {
    const marketplace = this.marketplace;
    if (!body || !body.trim()) throw ApiError.badRequest('A reply body is required.');

    if (config.amazon.readOnly) {
      throw new ApiError(
        409,
        'The Amazon connection is in read-only mode. Set AMAZON_READ_ONLY=false after sign-off to deliver replies.',
        { code: 'READ_ONLY' },
      );
    }

    if (this.isAdsConsole) return this.sendAdsMessage({ creatorName, body });

    return withPage(marketplace, async (page) => {
      const target = threadUrl ?? config.browser.creatorConnectionsUrl ?? creatorConnectionsUrl(marketplace);

      await page.goto(target, { waitUntil: 'domcontentloaded' });
      await humanPause(600, 1_400);
      await this.assertSignedIn(page);

      if (!threadUrl) {
        throw new ApiError(409, 'Open the conversation once so its thread URL is stored, then retry.', {
          code: 'THREAD_UNKNOWN',
        });
      }

      const composer = await resolveFirst(page, COMPOSER_SELECTORS, { timeout: 8_000 });
      if (!composer) {
        await captureDebugArtifacts(page, 'reply-no-composer');
        throw new ApiError(502, 'The reply composer was not found on the page.', {
          code: 'SELECTOR_MISMATCH',
        });
      }

      await composer.locator.click();
      await humanPause(200, 500);
      await composer.locator.type(body, { delay: 15 });
      await humanPause(400, 900);

      const sendButton = await resolveFirst(page, SEND_BUTTON_SELECTORS, { timeout: 4_000 });
      if (!sendButton) {
        await captureDebugArtifacts(page, 'reply-no-send-button');
        throw new ApiError(502, 'The send button was not found.', { code: 'SELECTOR_MISMATCH' });
      }

      await sendButton.locator.click();
      await humanPause(1_200, 2_000);

      // Verify that the message actually appears in the thread.
      const html = await page.content().catch(() => '');
      const appearance = html.includes(body.replace(/&/g, '&amp;').slice(0, 40)) || html.includes(body.slice(0, 40));

      if (!appearance) {
        await captureDebugArtifacts(page, 'reply-unverified');
        throw new ApiError(
          502,
          'The reply was typed but could not be verified in the thread. Check the conversation before retrying.',
          { code: 'SEND_UNVERIFIED' },
        );
      }

      return {
        externalId: fingerprint('out', threadId ?? threadUrl, body, Date.now()),
        deliveredAt: new Date(),
        detail: `Delivered to ${creatorName ?? 'creator'} through Creator Connections.`,
      };
    });
  }

  async lookupProduct({ asin }) {
    if (!asin) throw ApiError.badRequest('An ASIN is required.');

    return withPage(this.marketplace, async (page) => {
      const search = await this.openInventorySearch(page, asin);
      return search.product;
    });
  }

  async getInventory({ asin }) {
    if (!asin) throw ApiError.badRequest('An ASIN is required.');

    return withPage(this.marketplace, async (page) => {
      const result = await this.openInventorySearch(page, asin);
      return {
        available: result.quantity > 0,
        quantity: result.quantity,
        source: 'seller_central',
        asin: String(asin).toUpperCase(),
      };
    });
  }

  /** Searches Manage Inventory for an ASIN and reads the available quantity. */
  async openInventorySearch(page, asin) {
    await page.goto(sellerCentralUrl('/inventory', this.marketplace), { waitUntil: 'domcontentloaded' });
    await humanPause(500, 1_200);
    await this.assertSignedIn(page);

    const input = await resolveFirst(page, ASIN_INPUT_SELECTORS, { timeout: 6_000 });
    if (!input) {
      await captureDebugArtifacts(page, 'inventory-no-search');
      throw new ApiError(502, 'The inventory search box was not found.', { code: 'SELECTOR_MISMATCH' });
    }

    await input.locator.fill(String(asin).toUpperCase());
    await input.locator.press('Enter');
    await humanPause(1_500, 2_500);

    const row = page.locator(INVENTORY_ROW_SELECTORS.join(', ')).first();
    if (!(await row.count().catch(() => 0))) {
      return {
        product: null,
        quantity: 0,
      };
    }

    const text = ((await row.innerText().catch(() => '')) ?? '').replace(/\s+/g, ' ').trim();
    const quantityMatch = text.match(/(?:available|fulfillable|in stock)[^\d]{0,12}(\d+)/i);
    const titleMatch = text.match(/^(.{10,140}?)(?:\s{2,}|SKU|ASIN)/);

    return {
      product: {
        asin: String(asin).toUpperCase(),
        name: titleMatch?.[1]?.trim() ?? text.slice(0, 120),
        source: 'seller_central',
      },
      quantity: quantityMatch ? Number(quantityMatch[1]) : 0,
    };
  }

  /**
   * Places a sample order only when the seller enabled live ordering. Otherwise
   * the caller is told to place it manually instead of silently pretending it
   * worked.
   */
  /** Sends an approved reply through the Ads-console Messages drawer. */
  async sendAdsMessage({ creatorName, body }) {
    if (!creatorName) {
      throw ApiError.badRequest('A creator name is required to open the conversation.');
    }

    return withLivePage(this.marketplace, async (page) => {
      const inboxUrl =
        getInboxRuntimeConfig().creatorConnectionsUrl || config.browser.creatorConnectionsUrl;

      await page.goto(inboxUrl, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(4000);
      await this.assertAdsSignedIn(page);

      if (!(await this.openAdsDrawer(page))) {
        await captureDebugArtifacts(page, 'ads-send-no-drawer');
        throw new ApiError(502, 'The Messages drawer did not open.', { code: 'SELECTOR_MISMATCH' });
      }

      const row = page
        .locator('[data-testid="CHANNEL-SCROLL-CONTAINER"] > div')
        .filter({ hasText: creatorName })
        .first();

      if (!(await row.count())) {
        throw ApiError.notFound(`No conversation with ${creatorName} was found in the drawer.`);
      }

      await row.click({ timeout: 8000 });
      await page.waitForTimeout(2500);

      const composer = page.locator('textarea').first();
      if (!(await composer.count())) {
        await captureDebugArtifacts(page, 'ads-send-no-composer');
        throw new ApiError(502, 'The reply box was not found.', { code: 'SELECTOR_MISMATCH' });
      }

      await composer.click();
      await composer.fill(body);
      await page.waitForTimeout(500);

      const send = page.getByRole('button', { name: /^\s*send\s*$/i }).first();
      if (!(await send.count())) {
        await captureDebugArtifacts(page, 'ads-send-no-button');
        throw new ApiError(502, 'The send button was not found.', { code: 'SELECTOR_MISMATCH' });
      }

      await send.click();
      await page.waitForTimeout(2500);

      const threadText = (await page.locator('[data-testid="CHAT-MESSAGE"]').allInnerTexts().catch(() => [])).join(' ');
      if (!threadText.includes(body.slice(0, 25))) {
        await captureDebugArtifacts(page, 'ads-send-unverified');
        throw new ApiError(502, 'The reply was typed but could not be verified in the conversation.', {
          code: 'SEND_UNVERIFIED',
        });
      }

      return {
        externalId: fingerprint('ads-out', creatorName, body, Date.now()),
        deliveredAt: new Date(),
        detail: `Delivered to ${creatorName} through Creator Connections messages.`,
      };
    });
  }

  async placeSampleOrder({ asin, quantity = 1, shippingAddress }) {
    if (!this.supportsLiveOrders) {
      throw new ApiError(
        409,
        'Live sample ordering is disabled. Set AMAZON_LIVE_ORDERS=true after the seller signs off, or place this order manually.',
        { code: 'LIVE_ORDERS_DISABLED' },
      );
    }

    if (!asin) throw ApiError.badRequest('An ASIN is required to place a sample order.');
    if (!shippingAddress?.line1 || !shippingAddress?.city || !shippingAddress?.postalCode) {
      throw ApiError.badRequest('A complete shipping address is required.');
    }

    return withPage(this.marketplace, async (page) => {
      await page.goto(sellerCentralUrl('/orders-v3/create', this.marketplace), {
        waitUntil: 'domcontentloaded',
      });
      await humanPause(700, 1_500);
      await this.assertSignedIn(page);

      const asinInput = await resolveFirst(page, ASIN_INPUT_SELECTORS, { timeout: 6_000 });
      if (!asinInput) {
        await captureDebugArtifacts(page, 'order-no-asin-input');
        throw new ApiError(502, 'The manual order form was not found.', { code: 'SELECTOR_MISMATCH' });
      }

      await asinInput.locator.fill(String(asin).toUpperCase());
      await asinInput.locator.press('Enter');
      await humanPause(2_000, 3_000);

      await captureDebugArtifacts(page, 'order-after-asin');

      throw new ApiError(
        501,
        'The manual order form is open but the remaining fields need a verified selector pass on the live account. Run the assisted flow and confirm the order manually.',
        { code: 'ORDER_FLOW_UNVERIFIED' },
      );
    });
  }
}
