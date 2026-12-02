import { chromium } from 'playwright';
import fs from 'node:fs/promises';

const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
const context = browser.contexts()[0];
const page = context.pages().find((p) => p.url().includes('advertising.amazon.com')) ?? context.pages()[0];

const info = await page.evaluate(() => {
  const textarea = document.querySelector('textarea');
  if (!textarea) return { error: 'no textarea' };

  // Walk up until the container is big enough to hold the thread.
  let panel = textarea;
  for (let i = 0; i < 8; i += 1) {
    if (!panel.parentElement) break;
    panel = panel.parentElement;
    if ((panel.innerText || '').length > 400) break;
  }

  const blocks = Array.from(panel.querySelectorAll('div, p'))
    .map((n) => (n.innerText || '').replace(/\s+/g, ' ').trim())
    .filter((t) => t.length > 25 && t.length < 400);

  const uniq = [...new Set(blocks)].slice(0, 20);

  return {
    panelTag: panel.tagName,
    panelClass: (panel.getAttribute('class') || '').slice(0, 80),
    panelText: (panel.innerText || '').replace(/\s+/g, ' ').slice(0, 600),
    blocks: uniq,
    textareaPlaceholder: textarea.getAttribute('placeholder'),
    textareaClass: (textarea.getAttribute('class') || '').slice(0, 80),
    html: panel.outerHTML.slice(0, 3500),
  };
});

console.log('panel:', info.panelTag, info.panelClass);
console.log('textarea placeholder:', info.textareaPlaceholder);
console.log('panel text:', info.panelText);
console.log('\nblocks:');
(info.blocks ?? []).forEach((b) => console.log('  •', b.slice(0, 160)));
console.log('\n--- html ---\n', (info.html ?? '').slice(0, 2000));

await fs.writeFile('server/data/browser-debug/thread-panel.html', info.html ?? '', 'utf8').catch(() => {});
process.exit(0);
