import { chromium } from 'playwright';
import fs from 'node:fs/promises';

const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
const context = browser.contexts()[0];
const page = await context.newPage();

await page.goto('https://sellercentral.amazon.com/messaging/inbox-v3', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(7000);

console.log('url:', page.url());

const info = await page.evaluate(() => {
  const text = (document.body.innerText || '').replace(/\s+/g, ' ');

  const testIds = [...new Set(Array.from(document.querySelectorAll('[data-testid]')).map((n) => n.getAttribute('data-testid')))];

  const rows = Array.from(
    document.querySelectorAll('[data-testid*="row"], [data-testid*="thread"], [role="row"], li[class*="row"]'),
  )
    .slice(0, 12)
    .map((n) => ({
      testid: n.getAttribute('data-testid') ?? '',
      text: (n.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 140),
    }));

  return { text: text.slice(0, 2000), testIds: testIds.slice(0, 60), rows };
});

console.log('\nBODY:', info.text.slice(0, 1200));
console.log('\nTEST IDS:', info.testIds.join(', '));
console.log('\nROWS:');
info.rows.forEach((r) => console.log(' -', r.testid, '|', r.text));

await fs.mkdir('data/browser-debug', { recursive: true });
await page.screenshot({ path: 'data/browser-debug/messaging.png', fullPage: false }).catch(() => {});
await fs.writeFile('data/browser-debug/messaging.html', await page.content(), 'utf8').catch(() => {});

await page.close().catch(() => {});
await browser.close().catch(() => {});
