import { chromium } from 'playwright';
import fs from 'node:fs/promises';

const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
const context = browser.contexts()[0];
const page = context.pages().find((p) => p.url().includes('messaging')) ?? context.pages()[0];

console.log('url:', page.url());

const report = await page.evaluate(() => {
  const out = {};

  const grab = (selector) => {
    const nodes = Array.from(document.querySelectorAll(selector));
    return {
      count: nodes.length,
      samples: nodes.slice(0, 3).map((n) => (n.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 160)),
    };
  };

  out.rows = grab('[data-testid*="message"], [data-testid*="thread"], tr[class*="row"], [role="row"]');
  out.links = Array.from(document.querySelectorAll('a[href*="messaging"]'))
    .slice(0, 5)
    .map((a) => a.href);

  const main = document.querySelector('main') || document.body;
  out.htmlSample = main.innerHTML.slice(0, 4000);
  out.text = (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 1200);

  return out;
});

console.log('rows:', report.rows.count);
report.rows.samples.forEach((s) => console.log('  row:', s));
console.log('links:', report.links);

await fs.mkdir('data/browser-debug', { recursive: true });
await fs.writeFile('data/browser-debug/inbox.html', report.htmlSample, 'utf8');
await page.screenshot({ path: 'data/browser-debug/inbox.png', fullPage: false }).catch(() => {});

console.log('\n--- html sample ---\n');
console.log(report.htmlSample.slice(0, 3000));

await browser.close().catch(() => {});
