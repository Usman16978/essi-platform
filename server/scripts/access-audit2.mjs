import { chromium } from 'playwright';

const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
const context = browser.contexts()[0];
const page = await context.newPage();

const targets = [
  ['Inventory', 'https://sellercentral.amazon.com/inventory'],
  ['Manage inventory', 'https://sellercentral.amazon.com/inventory/manage'],
  ['Orders list', 'https://sellercentral.amazon.com/orders-v3/mfn'],
  ['User permissions', 'https://sellercentral.amazon.com/global-permissions'],
];

for (const [label, url] of targets) {
  try {
    await page.goto(url, { waitUntil: 'load', timeout: 45000 });
    await page.waitForTimeout(3000);
    const body = (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
    const flags = [
      /access required|don't have the right permissions|does not have permissions/i.test(body) ? 'NO_PERMISSION' : '',
      /page you requested was not found/i.test(body) ? 'NOT_FOUND' : '',
    ].filter(Boolean).join(',') || 'OK';
    console.log(`${label}: ${flags} | ${page.url().replace('https://sellercentral.amazon.com', '')}`);
    console.log('   ', body.slice(0, 160));
  } catch (error) {
    console.log(`${label}: ERROR ${error.message.split('\n')[0]}`);
  }
}

await page.close().catch(() => {});
await browser.close().catch(() => {});
