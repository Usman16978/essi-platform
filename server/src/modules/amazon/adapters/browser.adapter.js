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

  async healthCheck() {    const started = Date.now();
    const marketplace = this.marketplace;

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
  async fetchMessages({ limit = MESSAGE_LIMIT } = {}) {
    const marketplace = this.marketplace;

    if (!(await hasSessionState(marketplace))) {
      throw new ApiError(401, 'Seller Central is not connected yet. Open the browser from the Amazon page and sign in once.', {
        code: 'SESSION_EXPIRED',
      });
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
