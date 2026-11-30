/**
 * Opens the Ads console Creator Connections URL in the automation browser and
 * reports whether the signed-in session actually reaches it.
 */
const BASE = 'http://localhost:4000/api';
const CC_URL =
  'https://advertising.amazon.com/bi/brand/5036364/requests?keyword=&sortBy=startDate&sortOrder=descending&type=&status=';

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

await call('POST', '/auth/login', { email: 'owner@accautomation.dev', password: 'ACCAutomation!2026' });

const settings = await call('PUT', '/amazon/settings', { creatorConnectionsUrl: CC_URL, brandName: 'GUSTO' });
console.log('settings:', settings.status, JSON.stringify(settings.body?.data ?? settings.body?.error));

const opened = await call('POST', '/amazon/session/browser/open', { marketplace: 'US' });
console.log('browser:', opened.status, JSON.stringify(opened.body?.data ?? opened.body?.error));

await new Promise((resolve) => setTimeout(resolve, 8000));

const { chromium } = await import('playwright');
const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
const context = browser.contexts()[0];
const page = context.pages().find((p) => p.url().includes('advertising.amazon.com')) ?? context.pages()[0];

console.log('tab url:', page.url());
console.log('title:', await page.title());

const body = (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
console.log('body:', body.slice(0, 500));

console.log('has campaigns table:', /Affiliate\+ campaigns|Campaign name|Create campaign/i.test(body));
console.log('looks signed out:', /sign in|sign-in|create account/i.test(page.url() + ' ' + body.slice(0, 300)));

await page.screenshot({ path: 'data/browser-debug/ads-console.png', fullPage: false }).catch(() => {});
await browser.close().catch(() => {});
