/**
 * Seller Central session helper (cookie import instead of interactive login).
 *
 *   npm run amazon:session:import -- --file cookies.json
 *   npm run amazon:session:show
 *   npm run amazon:session:clear
 *
 * `--file` accepts either:
 *   - a Playwright storageState file  ({ "cookies": [...], "origins": [...] })
 *   - a cookie-export array from a browser extension (Cookie-Editor, EditThisCookie, ...)
 *
 * The imported cookies are encrypted with CREDENTIAL_ENCRYPTION_KEY and stored in
 * data/browser-state/<MARKETPLACE>.session.enc.json, exactly like `amazon:login`.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../src/config/env.js';
import { SELLER_CENTRAL_HOSTS } from '../src/modules/amazon/browser/selectors.js';
import { clearSessionState, hasSessionState, readSessionState, writeSessionState } from '../src/modules/amazon/browser/session.js';

const args = process.argv.slice(2);
const command = args[0] ?? 'show';
const flag = (name) => {
  const index = args.indexOf(`--${name}`);
  return index === -1 ? undefined : args[index + 1];
};

const marketplace = (flag('marketplace') ?? config.amazon.marketplace ?? 'US').toUpperCase();

function normaliseSameSite(value) {
  const raw = String(value ?? '').toLowerCase();
  if (raw === 'no_restriction' || raw === 'none') return 'None';
  if (raw === 'strict') return 'Strict';
  return 'Lax';
}

function normaliseCookie(cookie) {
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

function extractCookies(parsed) {
  if (Array.isArray(parsed)) return parsed;
  if (Array.isArray(parsed?.cookies)) return parsed.cookies;
  if (Array.isArray(parsed?.data)) return parsed.data;
  throw new Error('Unrecognised cookie file. Expected a storageState object or an array of cookies.');
}

async function importFrom(file) {
  const absolute = path.resolve(file);
  const raw = await fs.readFile(absolute, 'utf8');
  const parsed = JSON.parse(raw);

  const cookies = extractCookies(parsed).map(normaliseCookie).filter(Boolean);
  if (!cookies.length) throw new Error('No usable cookies were found in that file.');

  const host = SELLER_CENTRAL_HOSTS[marketplace];
  const relevant = cookies.filter((cookie) => {
    const domain = cookie.domain.replace(/^\./, '');
    return host.endsWith(domain) || domain.endsWith(host) || domain.includes('amazon');
  });

  const state = {
    cookies: relevant.length ? relevant : cookies,
    origins: Array.isArray(parsed?.origins) ? parsed.origins : [],
  };

  const written = await writeSessionState(marketplace, state);
  console.log(`Imported ${state.cookies.length} cookie(s) for ${marketplace}.`);
  console.log(`Stored (encrypted): ${written}`);
  console.log('Remember: revoke the session when the test is finished (npm run amazon:session:clear).');
}

async function show() {
  if (!(await hasSessionState(marketplace))) {
    console.log(`No stored session for ${marketplace}.`);
    return;
  }

  const state = await readSessionState(marketplace);
  const cookieDomains = [...new Set((state.cookies ?? []).map((cookie) => cookie.domain))];
  const expires = (state.cookies ?? [])
    .map((cookie) => cookie.expires)
    .filter((value) => typeof value === 'number' && value > 0)
    .sort((a, b) => a - b);

  console.log(`Marketplace : ${marketplace}`);
  console.log(`Cookies     : ${state.cookies?.length ?? 0}`);
  console.log(`Domains     : ${cookieDomains.join(', ') || '—'}`);
  console.log(
    `Earliest expiry: ${expires.length ? new Date(expires[0] * 1000).toISOString() : 'session cookies only'}`,
  );
}

async function clear() {
  const removed = await clearSessionState(marketplace);
  console.log(removed ? `Session for ${marketplace} cleared.` : `No stored session for ${marketplace}.`);
}

try {
  if (command === 'import') {
    const file = flag('file');
    if (!file) {
      console.error('Usage: npm run amazon:session:import -- --file <cookies.json> [--marketplace US]');
      process.exit(1);
    }
    await importFrom(file);
  } else if (command === 'clear') {
    await clear();
  } else {
    await show();
  }
} catch (error) {
  console.error('Session helper failed:', error.message);
  process.exitCode = 1;
}
