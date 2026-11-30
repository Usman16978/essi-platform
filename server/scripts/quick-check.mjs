import { chromium } from 'playwright';
const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
const page = browser.contexts()[0].pages().find(p => p.url().includes('advertising.amazon.com')) ?? browser.contexts()[0].pages()[0];
const body = (await page.locator('body').innerText().catch(()=> '')).replace(/\s+/g,' ');
console.log('url:', page.url().slice(0,80));
console.log('campaigns:', /Campaign name|Affiliate\+ campaigns/i.test(body));
console.log('sign-in:', /sign in with the email/i.test(body));
process.exit(0);
