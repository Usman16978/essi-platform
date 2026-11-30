import { chromium } from 'playwright';
import fs from 'node:fs/promises';

const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
const context = browser.contexts()[0];
const page = context.pages().find((p) => p.url().includes('advertising.amazon.com')) ?? context.pages()[0];

const result = await page.evaluate(() => {
  const out = { candidates: [], rows: [] };

  // Elements whose class hints at the messages drawer.
  const nodes = Array.from(document.querySelectorAll('[class]')).filter((n) =>
    /drawer|panel|message|chat|thread/i.test(n.getAttribute('class') || ''),
  );
  out.candidates = nodes.slice(0, 25).map((n) => ({
    tag: n.tagName,
    cls: (n.getAttribute('class') || '').slice(0, 90),
    text: (n.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 80),
    children: n.children.length,
  }));

  const biggest = nodes.sort((a, b) => b.innerHTML.length - a.innerHTML.length)[0];
  out.html = biggest ? biggest.outerHTML.slice(0, 5000) : 'none';

  return out;
});

console.log('candidates:', result.candidates.length);
result.candidates.slice(0, 12).forEach((c) => console.log(` ${c.tag}.${c.cls} | kids=${c.children} | ${c.text}`));
console.log('\n--- biggest container html ---\n');
console.log(result.html.slice(0, 2500));

await fs.mkdir('server/data/browser-debug', { recursive: true }).catch(() => {});
await fs.writeFile('server/data/browser-debug/drawer.html', result.html, 'utf8').catch(() => {});
await browser.close().catch(() => {});
