import { chromium } from 'playwright';

const ENDPOINT = 'http://127.0.0.1:9333';

const browser = await chromium.connectOverCDP(ENDPOINT);
const context = browser.contexts()[0];

const pages = context.pages();
console.log('open tabs:');
for (const p of pages) console.log(' -', p.url());

const page = pages.find((p) => p.url().includes('sellercentral')) ?? pages[0];
console.log('\nusing tab:', page.url());

const bodyStart = (await page.locator('body').innerText().catch(() => '')).slice(0, 300);
console.log('body start:', bodyStart.replace(/\s+/g, ' '));

const links = await page
  .evaluate(() =>
    Array.from(document.querySelectorAll('a[href]'))
      .map((a) => ({ href: a.href, text: (a.textContent || '').trim().slice(0, 60) }))
      .filter((l) => /creator|brand|advert|campaign/i.test(l.href + ' ' + l.text)),
  )
  .catch((error) => {
    console.log('evaluate failed:', error.message);
    return [];
  });

const unique = [...new Map(links.map((l) => [l.href, l])).values()];
console.log('\ncandidate links:', unique.length);
for (const l of unique.slice(0, 40)) console.log(` ${l.text || '(no text)'} -> ${l.href}`);

const searchBox = page.getByRole('searchbox').first();
const hasSearch = await searchBox.count().catch(() => 0);
console.log('\nsearch box present:', hasSearch > 0);

await page.screenshot({ path: 'data/browser-debug/live-nav.png', fullPage: false }).catch(() => {});

await browser.close().catch(() => {});
console.log('\ndone');
