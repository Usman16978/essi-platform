import { chromium } from 'playwright';
import fs from 'node:fs/promises';

const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
const context = browser.contexts()[0];
const page = await context.newPage();

await page.goto('https://sellercentral.amazon.com/brands/creator-connections', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(6000);

console.log('url:', page.url());
console.log('title:', await page.title());
const body = (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
console.log('body:', body.slice(0, 1200));

const links = await page
  .evaluate(() =>
    [...new Set(Array.from(document.querySelectorAll('a[href]')).map((a) => a.href))].filter((h) =>
      /creator|campaign/i.test(h),
    ),
  )
  .catch(() => []);
console.log('links:', links.slice(0, 20));

await fs.mkdir('data/browser-debug', { recursive: true });
await page.screenshot({ path: 'data/browser-debug/brands-cc.png', fullPage: false }).catch(() => {});
await fs.writeFile('data/browser-debug/brands-cc.html', await page.content(), 'utf8').catch(() => {});

await page.close().catch(() => {});
await browser.close().catch(() => {});
