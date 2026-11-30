import { readSessionState, hasSessionState } from '../src/modules/amazon/browser/session.js';
import { chromium } from 'playwright';

const BASE = 'http://localhost:4000/api';
let cookie = '';
async function call(method, path, body) {
  const response = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}), Origin: 'http://localhost:5173' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  for (const entry of response.headers.getSetCookie?.() ?? []) {
    const pair = entry.split(';')[0];
    if (pair.startsWith('acc_session=')) cookie = pair;
  }
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

// 1. What is stored right now?
if (await hasSessionState('US')) {
  const state = await readSessionState('US');
  const domains = {};
  for (const c of state.cookies ?? []) domains[c.domain] = (domains[c.domain] ?? 0) + 1;
  console.log('stored cookie domains:', domains);
} else {
  console.log('no stored session');
}

// 2. Open the Creator Connections URL with that session.
await call('POST', '/auth/login', { email: 'owner@accautomation.dev', password: 'ACCAutomation!2026' });
const opened = await call('POST', '/amazon/session/browser/open', { marketplace: 'US' });
console.log('browser open:', opened.status, 'signedIn:', opened.body?.data?.signedIn);

await new Promise((resolve) => setTimeout(resolve, 9000));

const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
const context = browser.contexts()[0];
const page = context.pages().find((p) => p.url().includes('advertising.amazon.com')) ?? context.pages()[0];

const body = (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
console.log('\nurl:', page.url());
console.log('title:', await page.title());
console.log('body:', body.slice(0, 400));
console.log('campaigns:', /Affiliate\+ campaigns|Campaign name|Create campaign/i.test(body));
console.log('sign-in page:', /sign in|amazon sign-in/i.test(page.url() + ' ' + body.slice(0, 200)));

await page.screenshot({ path: 'data/browser-debug/cc-check.png', fullPage: false }).catch(() => {});
await browser.close().catch(() => {});
