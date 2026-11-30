import { chromium } from 'playwright';
import fs from 'node:fs/promises';

const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
const context = browser.contexts()[0];
const page = await context.newPage();

await page.goto('https://sellercentral.amazon.com/messaging/inbox-v3', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(6000);

console.log('url:', page.url());
console.log('title:', await page.title());

const info = await page.evaluate(() => {
  const body = (document.body.innerText || '').replace(/\s+/g, ' ');
  const candidates = [
    '[data-testid]',
    'a[href*="thread"]',
    'a[href*="conversation"]',
    'tr',
    'li',
    '[role="row"]',
    '[role="listitem"]',
  ];
  const counts = {};
  for (const selector of candidates) counts[selector] = document.querySelectorAll(selector).length;

  const testIds = [...new Set(Array.from(document.querySelectorAll('[data-testid]')).map((n) => n.getAttribute('data-testid')))].slice(0, 40);

  return { body: body.slice(0, 1500), counts, testIds };
});

console.log('\nbody:', info.body);
console.log('\ncounts:', info.counts);
console.log('\ntest ids:', info.testIds);

await fs.mkdir('data/browser-debug', { recursive: true });
await page.screenshot({ path: 'data/browser-debug/inbox-v3.png', fullPage: false }).catch(() => {});

await page.close().catch(() => {});
await browser.close().catch(() => {});
