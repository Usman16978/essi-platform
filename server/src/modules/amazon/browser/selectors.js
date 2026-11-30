/**
 * Seller Central / Creator Connections browser targets and resilient selectors.
 *
 * Amazon does not publish a stable DOM contract for Creator Connections, so every
 * element lookup is expressed as an ordered list of candidates (data attributes,
 * ARIA roles, then text). `resolveFirst()` walks the list and returns the first
 * element that is actually present, which keeps the adapter working across the
 * small UI revisions Amazon ships every few weeks.
 *
 * When every candidate misses, the adapter captures a screenshot + HTML dump so
 * the selector list can be updated from real evidence instead of guesswork.
 */

const EU_HOST = 'sellercentral-europe.amazon.com';

/** Marketplace -> Seller Central host. */
export const SELLER_CENTRAL_HOSTS = {
  US: 'sellercentral.amazon.com',
  CA: 'sellercentral.amazon.ca',
  MX: 'sellercentral.amazon.com.mx',
  BR: 'sellercentral.amazon.com.br',
  UK: EU_HOST,
  DE: EU_HOST,
  FR: EU_HOST,
  IT: EU_HOST,
  ES: EU_HOST,
  NL: EU_HOST,
  SE: EU_HOST,
  PL: EU_HOST,
  BE: EU_HOST,
  AE: 'sellercentral.amazon.ae',
  SA: 'sellercentral.amazon.sa',
  IN: 'sellercentral.amazon.in',
  AU: 'sellercentral.amazon.com.au',
  JP: 'sellercentral.amazon.co.jp',
  SG: 'sellercentral.amazon.sg',
  TR: 'sellercentral.amazon.com.tr',
};

export function sellerCentralHost(marketplace = 'US') {
  return SELLER_CENTRAL_HOSTS[String(marketplace).toUpperCase()] ?? SELLER_CENTRAL_HOSTS.US;
}

/** Default Creator Connections entry point for a marketplace. */
export function creatorConnectionsUrl(marketplace = 'US') {
  return `https://${sellerCentralHost(marketplace)}/creatorconnections`;
}

export function sellerCentralUrl(pathname = '/', marketplace = 'US') {
  return `https://${sellerCentralHost(marketplace)}${pathname.startsWith('/') ? pathname : `/${pathname}`}`;
}

/**
 * Ordered candidates for the sign-in check. Any hit means the stored session is
 * no longer valid and the seller has to refresh it with `npm run amazon:login`.
 */
export const SIGN_IN_MARKERS = [
  'input[name="password"]',
  'input#ap_password',
  '#auth-signin-form',
  'form[action*="signin"]',
  'input[name="email"]',
];

/** Thread rows inside the Creator Connections message list. */
export const THREAD_ROW_SELECTORS = [
  '[data-testid="message-thread-row"]',
  '[data-test="message-thread-row"]',
  '[data-testid*="thread-row"]',
  'li[data-thread-id]',
  'div[role="listitem"][data-thread-id]',
  'a[href*="creatorconnections"][href*="message"]',
  'a[href*="messaging"][href*="conversation"]',
  '[role="row"][aria-label]',
];

/** Elements inside an opened thread that carry the message body. */
export const THREAD_MESSAGE_SELECTORS = [
  '[data-testid="message-bubble"]',
  '[data-test="message-bubble"]',
  '[data-testid*="message-bubble"]',
  'div[class*="messageBubble"]',
  'div[class*="message-bubble"]',
  'div[role="article"]',
];

/** The reply composer inside an opened thread. */
export const COMPOSER_SELECTORS = [
  'textarea[data-testid*="reply"]',
  'textarea[placeholder*="message" i]',
  'textarea[aria-label*="message" i]',
  'div[contenteditable="true"][role="textbox"]',
  'textarea',
];

/** The send button next to the composer. */
export const SEND_BUTTON_SELECTORS = [
  'button[data-testid*="send"]',
  'button[aria-label*="send" i]',
  'button[type="submit"]:has-text("Send")',
  'button:has-text("Send")',
  'button:has-text("Reply")',
];

/** Inventory search helpers on Seller Central. */
export const INVENTORY_ROW_SELECTORS = [
  '[data-testid="inventory-row"]',
  'tr[data-asin]',
  'tr[class*="inventory"]',
  'kat-table-row',
];

export const ASIN_INPUT_SELECTORS = [
  'input[placeholder*="ASIN" i]',
  'input[name*="asin" i]',
  'input[aria-label*="search" i]',
  'input[type="search"]',
];

/**
 * Returns the first locator whose element exists, or null.
 * @param {import('playwright').Page} page
 * @param {string[]} candidates
 * @param {{timeout?: number}} [options]
 */
export async function resolveFirst(page, candidates, { timeout = 2_500 } = {}) {
  for (const selector of candidates) {
    const locator = page.locator(selector).first();
    try {
      if (await locator.count()) {
        await locator.waitFor({ state: 'attached', timeout });
        return { locator, selector };
      }
    } catch {
      // Selector is unsupported by this Chromium build or the element never
      // attached - try the next candidate.
    }
  }
  return null;
}
