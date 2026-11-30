import { chromium } from 'playwright';

const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
const context = browser.contexts()[0];
const page = await context.newPage();

const url =
  'https://advertising.amazon.com/bi/brand/5036364/requests?keyword=&sortBy=startDate&sortOrder=descending&type=&status=';

await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch((e) => console.log('nav:', e.message));
await page.waitForTimeout(6000);

const body = (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
console.log('final url:', page.url());
console.log('title:', await page.title());
console.log('signed in:', !/sign in|create account|sign-in/i.test(page.url()));
console.log('body:', body.slice(0, 700));

const hasCampaigns = /Affiliate\+ campaigns|Campaign name/i.test(body);
console.log('campaigns visible:', hasCampaigns);

await page.close().catch(() => {});
await browser.close().catch(() => {});
