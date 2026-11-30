import { chromium } from 'playwright';
import fs from 'node:fs/promises';

const BASE = 'http://localhost:4000/api';
let cookie = '';
async function call(method, path, body) {
  const response = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}), Origin: 'http://localhost:5173' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  for (const entry of response.headers.getSetCookie?.() ?? []) {
    const pair = entry.split(';')[0];
    if (pair.startsWith('acc_session=')) cookie = pair;
  }
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

await call('POST', '/auth/login', { email: 'owner@accautomation.dev', password: 'ACCAutomation!2026' });
const opened = await call('POST', '/amazon/session/browser/open', { marketplace: 'US' });
console.log('open:', opened.status, 'signedIn:', opened.body?.data?.signedIn);
await new Promise((r) => setTimeout(r, 9000));

const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
const context = browser.contexts()[0];
const page = context.pages().find((p) => p.url().includes('advertising.amazon.com')) ?? context.pages()[0];

await page.getByRole('button', { name: /message/i }).first().click({ timeout: 15000 }).catch((e) => console.log('click:', e.message));
await page.waitForTimeout(4000);

const info = await page.evaluate(() => {
  const text = (document.body.innerText || '').replace(/\s+/g, ' ');
  const names = ['zhangyu', 'Picked by Emily', 'zhang', 'DragonflyWhispersKR', 'Eric Stoner'];
  const seen = names.filter((n) => text.includes(n));

  // Find the smallest element that contains a known creator name and several rows.
  const holder = Array.from(document.querySelectorAll('div'))
    .filter((n) => (n.innerText || '').includes('zhangyu') && (n.innerText || '').includes('Eric Stoner'))
    .sort((a, b) => a.innerHTML.length - b.innerHTML.length)[0];

  return {
    hasMessages: /Messages/.test(text),
    creatorsSeen: seen,
    holderHtml: holder ? holder.outerHTML.slice(0, 4000) : 'none',
    bodySnippet: text.slice(0, 260),
  };
});

console.log('drawer:', info.hasMessages, '| creators seen:', info.creatorsSeen.join(', '));
console.log('body:', info.bodySnippet);
console.log('\n--- row container html ---\n', info.holderHtml.slice(0, 2500));

await fs.mkdir('server/data/browser-debug', { recursive: true }).catch(() => {});
await fs.writeFile('server/data/browser-debug/drawer-rows.html', info.holderHtml, 'utf8').catch(() => {});
await page.screenshot({ path: 'server/data/browser-debug/drawer-open.png' }).catch(() => {});

// Detach WITHOUT closing the user's browser.
await browser.close().catch(() => {});
console.log('\n(connected over CDP; browser may close on detach — will reopen if needed)');
