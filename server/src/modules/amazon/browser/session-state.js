/**
 * Normalises whatever the seller exports from their browser into a Playwright
 * storageState object.
 *
 * Accepted inputs:
 *  - a Playwright storageState file        { cookies: [...], origins: [...] }
 *  - a cookie-export array from an extension (Cookie-Editor, EditThisCookie, ...)
 *  - an object with a `data` array
 */

import { SELLER_CENTRAL_HOSTS } from './selectors.js';

function normaliseSameSite(value) {
  const raw = String(value ?? '').toLowerCase();
  if (raw === 'no_restriction' || raw === 'none') return 'None';
  if (raw === 'strict') return 'Strict';
  return 'Lax';
}

export function normaliseCookie(cookie) {
  if (!cookie?.name || !cookie?.domain) return null;

  const expires = Number(cookie.expires ?? cookie.expirationDate ?? -1);

  return {
    name: cookie.name,
    value: cookie.value ?? '',
    domain: cookie.domain,
    path: cookie.path ?? '/',
    expires: Number.isFinite(expires) ? expires : -1,
    httpOnly: Boolean(cookie.httpOnly),
    secure: cookie.secure === undefined ? true : Boolean(cookie.secure),
    sameSite: normaliseSameSite(cookie.sameSite),
  };
}

export function extractCookies(parsed) {
  if (Array.isArray(parsed)) return parsed;
  if (Array.isArray(parsed?.cookies)) return parsed.cookies;
  if (Array.isArray(parsed?.data)) return parsed.data;
  throw new Error('Unrecognised cookie data. Paste a storageState object or a cookie array.');
}

/** Parses a JSON string (or object) into a validated storageState. */
export function parseSessionInput(input, marketplace = 'US') {
  const parsed = typeof input === 'string' ? JSON.parse(input) : input;
  const cookies = extractCookies(parsed).map(normaliseCookie).filter(Boolean);

  if (!cookies.length) {
    throw new Error('No usable cookies were found. Each cookie needs a name and a domain.');
  }

  const host = SELLER_CENTRAL_HOSTS[String(marketplace).toUpperCase()] ?? SELLER_CENTRAL_HOSTS.US;
  const relevant = cookies.filter((cookie) => {
    const domain = cookie.domain.replace(/^\./, '');
    return host.endsWith(domain) || domain.endsWith(host) || domain.includes('amazon');
  });

  return {
    cookies: relevant.length ? relevant : cookies,
    origins: Array.isArray(parsed?.origins) ? parsed.origins : [],
  };
}

/** Summary for the UI: never returns cookie values. */
export function summariseState(state) {
  const cookies = state?.cookies ?? [];
  const domains = [...new Set(cookies.map((cookie) => cookie.domain))];
  const expiries = cookies
    .map((cookie) => cookie.expires)
    .filter((value) => typeof value === 'number' && value > 0)
    .sort((a, b) => a - b);

  return {
    cookies: cookies.length,
    domains,
    expiresAt: expiries.length ? new Date(expiries[0] * 1000) : null,
  };
}
