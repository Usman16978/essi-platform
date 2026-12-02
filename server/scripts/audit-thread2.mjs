import { chromium } from 'playwright';
import fs from 'node:fs/promises';

const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
const context = browser.contexts()[0];
const page = context.pages().find((p) => p.url().includes('advertising.amazon.com')) ?? context.pages()[0];

const state = async (label) => {
  const body = (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
  console.log(`[${label}] url=${page.url().slice(0, 70)} | messages=${/Messages/.test(body)} | textarea=${await page.locator('textarea').count()} | len=${body.length}`);
  return body;
};

await state('start');

// Ensure the drawer is open.
if (!(await page.locator('[data-testid="CHANNEL-SCROLL-CONTAINER"]').count())) {
  await page.getByRole('button', { name: /message/i }).first().click({ timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(3500);
}
console.log('rows:', await page.locator('[data-testid="CHANNEL-SCROLL-CONTAINER"] > div').count());

// Open the first conversation.
await page.locator('[data-testid="CHANNEL-SCROLL-CONTAINER"] > div').first().click({ timeout: 10000 }).catch((e) => console.log('click:', e.message));
await page.waitForTimeout(5000);
const body = await state('after open');

await page.screenshot({ path: 'server/data/browser-debug/thread-view2.png' }).catch(() => {});

const textarea = page.locator('textarea').first();
if (await textarea.count()) {
  console.log('placeholder:', await textarea.getAttribute('placeholder').catch(() => null));
  const html = await page.evaluate(() => {
    const ta = document.querySelector('textarea');
    let panel = ta;
    for (let i = 0; i < 8 && panel?.parentElement; i += 1) {
      panel = panel.parentElement;
      if ((panel.innerText || '').length > 300) break;
    }
    const blocks = [...new Set(
      Array.from(panel.querySelectorAll('div, p'))
        .map((n) => (n.innerText || '').replace(/\s+/g, ' ').trim())
        .filter((t) => t.length > 20 && t.length < 300),
    )].slice(0, 12);
    return { blocks, html: panel.outerHTML.slice(0, 3000) };
  });
  console.log('\nmessages near composer:');
  html.blocks.forEach((b) => console.log('  •', b.slice(0, 150)));
  await fs.writeFile('server/data/browser-debug/thread-panel2.html', html.html, 'utf8').catch(() => {});
} else {
  console.log('no textarea; body sample:', body.slice(0, 300));
}

process.exit(0);
