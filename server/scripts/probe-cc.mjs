import { chromium } from 'playwright';

const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
const context = browser.contexts()[0];
const page = await context.newPage();

const candidates = [
  'https://sellercentral.amazon.com/creatorconnections',
  'https://sellercentral.amazon.com/creatorconnections/home',
  'https://sellercentral.amazon.com/creator-connections',
  'https://sellercentral.amazon.com/brands/creator-connections',
  'https://sellercentral.amazon.com/creator-connections/home',
  'https://advertising.amazon.com/cm/creator-connections',
  'https://advertising.amazon.com/creator-connections',
];

for (const url of candidates) {
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForTimeout(3500);
    const body = (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
    const flags = [
      /page you requested was not found/i.test(body) ? 'NOT_FOUND' : '',
      /access required|don't have the right permissions/i.test(body) ? 'NO_PERMISSION' : '',
      /creator connections/i.test(body) ? 'HAS_CC_TEXT' : '',
    ].filter(Boolean).join(',');
    console.log(`${url}\n  -> ${page.url()}\n  -> ${flags || 'ok'} | ${body.slice(0, 160)}`);
  } catch (error) {
    console.log(`${url}\n  -> error: ${error.message.split('\n')[0]}`);
  }
}

await page.close().catch(() => {});
await browser.close().catch(() => {});
