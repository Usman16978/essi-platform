import { chromium } from 'playwright';

const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
const context = browser.contexts()[0];
const page = context.pages().find((p) => p.url().includes('advertising.amazon.com')) ?? context.pages()[0];

console.log('frames:', page.frames().length);
for (const frame of page.frames()) {
  const text = await frame.locator('body').innerText({ timeout: 2000 }).catch(() => '');
  const hasCreator = /zhangyu|Picked by Emily|DragonflyWhispersKR/i.test(text);
  const hasMessages = /Messages/.test(text);
  console.log(`- ${frame.url().slice(0, 90)} | messages=${hasMessages} creators=${hasCreator} | len=${text.length}`);
}

// Search the whole page including shadow roots for the drawer text.
const shadowInfo = await page.evaluate(() => {
  const found = [];
  const walk = (root) => {
    for (const el of root.querySelectorAll('*')) {
      if (el.shadowRoot) {
        const text = el.shadowRoot.textContent || '';
        if (/zhangyu|Messages/.test(text)) found.push(el.tagName + '#' + (el.id || '') + ' len=' + text.length);
        walk(el.shadowRoot);
      }
    }
  };
  walk(document);
  return found.slice(0, 10);
});
console.log('shadow roots with drawer text:', shadowInfo);

await browser.close().catch(() => {});
