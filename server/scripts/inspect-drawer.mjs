import { chromium } from 'playwright';
import fs from 'node:fs/promises';

const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
const context = browser.contexts()[0];
const page = context.pages().find((p) => p.url().includes('advertising.amazon.com')) ?? context.pages()[0];

console.log('start url:', page.url().slice(0, 100));

// Open the Messages drawer (read-only).
const button = page.getByRole('button', { name: /message/i }).first();
console.log('messages buttons:', await page.getByRole('button', { name: /message/i }).count());
await button.click({ timeout: 15000 }).catch((e) => console.log('click failed:', e.message));
await page.waitForTimeout(4000);

const info = await page.evaluate(() => {
  const text = (document.body.innerText || '').replace(/\s+/g, ' ');
  const messagesHeading = /Messages/.test(text);
  const rows = Array.from(document.querySelectorAll('[role="button"], [role="listitem"], li, a'))
    .map((n) => (n.innerText || '').replace(/\s+/g, ' ').trim())
    .filter((t) => t.length > 2 && t.length < 120 && /\d{1,2}:\d{2}|ago|\d{1,2}\/\d{1,2}\/\d{4}/.test(t))
    .slice(0, 15);

  const testIds = [...new Set(Array.from(document.querySelectorAll('[data-testid]')).map((n) => n.getAttribute('data-testid')))].slice(0, 40);

  return { messagesHeading, rows, testIds, sample: text.slice(0, 400) };
});

console.log('drawer open:', info.messagesHeading);
console.log('rows with timestamps:', info.rows.length);
info.rows.forEach((r) => console.log('  •', r));
console.log('test ids:', info.testIds.join(', ').slice(0, 400));

await fs.mkdir('data/browser-debug', { recursive: true });
await page.screenshot({ path: 'data/browser-debug/messages-drawer.png', fullPage: false }).catch(() => {});
await fs.writeFile('data/browser-debug/messages-drawer.html', await page.content(), 'utf8').catch(() => {});

await browser.close().catch(() => {});
