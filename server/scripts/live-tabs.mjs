import { chromium } from 'playwright';
const b = await chromium.connectOverCDP('http://127.0.0.1:9333');
const ctx = b.contexts()[0];
for (const p of ctx.pages()) {
  const body = (await p.locator('body').innerText().catch(()=>'')).replace(/\s+/g,' ').slice(0,120);
  console.log('-', p.url().slice(0,90), '|', body.slice(0,90));
}
process.exit(0);
