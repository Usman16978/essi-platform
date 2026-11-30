import { chromium } from 'playwright';
import fs from 'node:fs/promises';

const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
const context = browser.contexts()[0];
const page = context.pages().find((p) => p.url().includes('advertising.amazon.com')) ?? context.pages()[0];

const html = await page.evaluate(() => {
  // Find the drawer by its heading, then walk up to the panel.
  const heading = Array.from(document.querySelectorAll('*')).find(
    (n) => n.children.length === 0 && (n.textContent || '').trim() === 'Messages',
  );
  let node = heading;
  for (let i = 0; i < 6 && node; i += 1) node = node.parentElement;
  return node ? node.outerHTML.slice(0, 6000) : 'not found';
});

console.log(html);
await fs.writeFile('server/data/browser-debug/drawer-snippet.html', html, 'utf8').catch(() => {});
await browser.close().catch(() => {});
