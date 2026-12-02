import { chromium } from 'playwright';

const BASE = 'http://localhost:4000/api';
const CC_URL =
  'https://advertising.amazon.com/bi/brand/16449270/requests?keyword=&sortBy=startDate&sortOrder=descending&type=&status=';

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
await call('PUT', '/amazon/settings', { creatorConnectionsUrl: CC_URL, brandName: 'Bubble Sponge' });

const opened = await call('POST', '/amazon/session/browser/open', { marketplace: 'US' });
console.log('open:', opened.status, 'signedIn:', opened.body?.data?.signedIn);

await new Promise((r) => setTimeout(r, 9000));

const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
const context = browser.contexts()[0];
const page = context.pages().find((p) => p.url().includes('advertising.amazon.com')) ?? context.pages()[0];

const body = (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
console.log('url:', page.url().slice(0, 110));
console.log('title:', await page.title());
console.log('SIGN-IN:', /sign in with the email|amazon sign-in/i.test(page.url() + ' ' + body.slice(0, 200)));
console.log('CAMPAIGNS:', /Campaign name|Affiliate\+ campaigns/i.test(body));
console.log('ERRORS:', /Something went wrong/i.test(body) ? 'something went wrong banner' : 'none');

await page.screenshot({ path: 'server/data/browser-debug/cc-live.png' }).catch(() => {});
process.exit(0);
