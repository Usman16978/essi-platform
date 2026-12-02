import { chromium } from 'playwright';
const b = await chromium.connectOverCDP('http://127.0.0.1:9333');
const ctx = b.contexts()[0];
for (const p of ctx.pages()) {
  const body = (await p.locator('body').innerText().catch(()=>'')).replace(/\s+/g,' ');
  console.log('-', p.url().slice(0,70), '| signed-out:', /sign in with the email|amazon sign-in/i.test(body.slice(0,200)), '| campaigns:', /Campaign name|Affiliate\+/i.test(body));
}
process.exit(0);
