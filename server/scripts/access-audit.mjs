/**
 * Read-only access audit against the live signed-in Seller Central session.
 * Navigation only: no messages, no orders, no clicks that change state.
 */
import { chromium } from 'playwright';

const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
const context = browser.contexts()[0];
const page = await context.newPage();

const BASE = 'https://sellercentral.amazon.com';

const targets = [
  ['Home', `${BASE}/`],
  ['Messages inbox', `${BASE}/messaging/inbox-v3`],
  ['Creator Connections', `${BASE}/creatorconnections`],
  ['Creator Connections (brands)', `${BASE}/brands/creator-connections`],
  ['Inventory', `${BASE}/inventory`],
  ['Orders', `${BASE}/orders-v3`],
  ['Manage brands', `${BASE}/manage-your-brands`],
];

const rows = [];

for (const [label, url] of targets) {
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForTimeout(3000);

    const body = (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');

    const flags = [];
    if (/access required|don't have the right permissions/i.test(body)) flags.push('ACCESS_REQUIRED');
    if (/page you requested was not found/i.test(body)) flags.push('NOT_FOUND');
    if (/creator connections/i.test(body)) flags.push('CC_TEXT');
    if (/sign in to your account|enter your password/i.test(body)) flags.push('SIGNED_OUT');

    const account = body.match(/(Rikkel Corp|Estello Brands|[A-Z][A-Za-z0-9&.\- ]{2,30})\s+United States/)?.[1] ?? '';

    rows.push({
      label,
      finalUrl: page.url().replace(BASE, ''),
      flags: flags.join(',') || 'OK',
      account,
      snippet: body.slice(0, 90),
    });
  } catch (error) {
    rows.push({ label, finalUrl: url, flags: 'ERROR', account: '', snippet: error.message.split('\n')[0] });
  }
}

console.table(rows);

// Look for a Creator Connections entry in the navigation of the home page.
await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' }).catch(() => {});
await page.waitForTimeout(2500);

const ccLinks = await page
  .evaluate(() =>
    [...new Set(
      Array.from(document.querySelectorAll('a[href]'))
        .filter((a) => /creator/i.test(a.href) || /creator connections/i.test(a.textContent || ''))
        .map((a) => `${(a.textContent || '').trim().slice(0, 40)} -> ${a.href}`),
    )],
  )
  .catch(() => []);

console.log('\nCreator Connections links in navigation:', ccLinks.length);
ccLinks.forEach((l) => console.log(' ', l));

await page.close().catch(() => {});
await browser.close().catch(() => {});
