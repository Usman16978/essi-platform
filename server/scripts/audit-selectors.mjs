/**
 * Read-only selector audit for the Creator Connections messages drawer.
 * Opens the drawer, reads the rows, opens the first conversation and inspects
 * the thread/composer. Nothing is typed, sent or ordered.
 */
import { chromium } from 'playwright';
import fs from 'node:fs/promises';

const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
const context = browser.contexts()[0];
const page = context.pages().find((p) => p.url().includes('advertising.amazon.com')) ?? context.pages()[0];

const report = {};

// 1. Drawer button
const drawerButton = page.getByRole('button', { name: /message/i }).first();
report.drawerButton = (await page.getByRole('button', { name: /message/i }).count()) > 0;
await drawerButton.click({ timeout: 15000 }).catch(() => {});
await page.waitForTimeout(3500);

// 2. Rows inside the scroll container
report.rows = await page.evaluate(() => {
  const container = document.querySelector('[data-testid="CHANNEL-SCROLL-CONTAINER"]');
  if (!container) return { found: false, count: 0, sample: [] };

  const rows = Array.from(container.querySelectorAll(':scope > div'));
  const parsed = rows.map((row) => {
    const avatar = row.querySelector('img[data-testid="creator-avatar-icon"]');
    const time = row.querySelectorAll('p')[1]?.textContent?.trim() ?? '';
    const unread = Boolean(row.querySelector('span[aria-label="Unread message"]'));
    return { name: avatar?.getAttribute('alt') ?? '', time, unread };
  });

  return { found: true, count: rows.length, sample: parsed.slice(0, 6) };
});

console.log('drawer button:', report.drawerButton);
console.log('rows found:', report.rows.found, '| count:', report.rows.count);
report.rows.sample.forEach((r) => console.log(`  • ${r.name} | ${r.time} | unread=${r.unread}`));

// 3. Open the first conversation (read-only)
const clicked = await page
  .locator('[data-testid="CHANNEL-SCROLL-CONTAINER"] > div')
  .first()
  .click({ timeout: 10000 })
  .then(() => true)
  .catch(() => false);
await page.waitForTimeout(4000);
console.log('conversation opened:', clicked);

// 4. Inspect the thread view
report.thread = await page.evaluate(() => {
  const text = (document.body.innerText || '').replace(/\s+/g, ' ');

  const candidates = {
    textareas: document.querySelectorAll('textarea').length,
    contenteditable: document.querySelectorAll('[contenteditable="true"]').length,
    submitButtons: Array.from(document.querySelectorAll('button')).filter((b) =>
      /send|reply/i.test(b.textContent || ''),
    ).length,
    messageBubbles: document.querySelectorAll('[data-testid*="message"]').length,
    backButtons: Array.from(document.querySelectorAll('button')).filter((b) =>
      /back|close/i.test(b.getAttribute('aria-label') || ''),
    ).length,
  };

  const testIds = [...new Set(Array.from(document.querySelectorAll('[data-testid]')).map((n) => n.getAttribute('data-testid')))].slice(0, 30);

  return { candidates, testIds, snippet: text.slice(0, 400) };
});

console.log('\nthread candidates:', report.thread.candidates);
console.log('thread testids:', report.thread.testIds.join(', ').slice(0, 300));
console.log('thread text:', report.thread.snippet);

await fs.mkdir('server/data/browser-debug', { recursive: true }).catch(() => {});
await page.screenshot({ path: 'server/data/browser-debug/thread-view.png' }).catch(() => {});
await fs.writeFile('server/data/browser-debug/thread-report.json', JSON.stringify(report, null, 2), 'utf8').catch(() => {});

// Detach without closing the user's window.
process.exit(0);
