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

  const expires = Math.floor(Number(cookie.expires ?? cookie.expirationDate ?? -1));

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
  if (parsed?.name && parsed?.domain) return [parsed];
  if (Array.isArray(parsed?.cookies)) return parsed.cookies;
  if (Array.isArray(parsed?.data)) return parsed.data;
  throw new Error('Unrecognised cookie data. Paste a storageState object or a cookie array.');
}

/**
 * Accepts the shapes people actually paste. Cookie-Editor occasionally copies
 * without the outer square brackets, and a paste can contain surrounding text.
 */
export function parseCookieText(text) {
  let raw = String(text ?? '').replace(/^\uFEFF/, '').trim();
  if (!raw) throw new Error('The cookie box is empty.');

  const tryParse = (value) => {
    try {
      return JSON.parse(value);
    } catch {
      return undefined;
    }
  };

  // Exact JSON first.
  let parsed = tryParse(raw);

  // Missing "[" at the start (very common): "{...},{...}]".
  if (parsed === undefined && raw.startsWith('{')) {
    parsed = tryParse(`[${raw}`);
    if (parsed === undefined) parsed = tryParse(`[${raw}]`);
  }

  // Missing "]" at the end: "[{...},{...}".
  if (parsed === undefined && raw.startsWith('[')) {
    parsed = tryParse(`${raw}]`);
  }

  // A storageState object pasted without its wrapper arrays.
  if (parsed === undefined && /"cookies"\s*:/.test(raw)) {
    parsed = tryParse(`{${raw}}`);
  }

  // Last resort: pull each balanced {...} block out of the text and keep the
  // ones that look like cookies. This survives extra prose or a broken comma.
  if (parsed === undefined) {
    const blocks = extractJsonObjects(raw);
    const cookies = blocks
      .map((block) => tryParse(block))
      .filter((item) => item && typeof item === 'object' && item.name && item.domain);
    if (cookies.length) parsed = cookies;
  }

  if (parsed === undefined) {
    throw new Error(
      'That cookie data could not be read as JSON. In Cookie-Editor press Export → JSON and paste the whole text, starting with [ and ending with ].',
    );
  }

  return parsed;
}

/** Scans a string and returns every balanced top-level {...} block. */
function extractJsonObjects(text) {
  const blocks = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];

    if (inString) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
      continue;
    }

    if (char === '"') {
      inString = true;
      continue;
    }
    if (char === '{') {
      if (depth === 0) start = index;
      depth += 1;
      continue;
    }
    if (char === '}') {
      depth -= 1;
      if (depth === 0 && start !== -1) {
        blocks.push(text.slice(start, index + 1));
        start = -1;
      }
    }
  }

  return blocks;
}

/** Parses a JSON string (or object) into a validated storageState. */
export function parseSessionInput(input, marketplace = 'US') {
  const parsed = typeof input === 'string' ? parseCookieText(input) : input;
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
  const nowSeconds = Math.floor(Date.now() / 1000);
  const expiries = cookies
    .map((cookie) => cookie.expires)
    .filter((value) => typeof value === 'number' && value > 0)
    .sort((a, b) => a - b);

  // Show the last moment the jar can still work, not the earliest short-lived
  // cookie (which made a healthy session look expired).
  const stillValid = expiries.filter((value) => value > nowSeconds);

  return {
    cookies: cookies.length,
    domains,
    expiresAt: stillValid.length ? new Date(stillValid[stillValid.length - 1] * 1000) : null,
  };
}
