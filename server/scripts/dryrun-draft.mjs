/**
 * Human-like dry run: open the drawer, pick 1-2 random conversations, read them,
 * type a prepared draft into the reply box - and NEVER press Send.
 *
 * Screenshots are saved at every step for evidence.
 */
import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';

const SHOTS = 'data/browser-debug/dryrun';
const DRAFT =
  'Thanks for reaching out! Please share one product ASIN and your full shipping address, and I will get a sample sent out to you.';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (min, max) => min + Math.random() * (max - min);

async function shot(page, name) {
  await fs.mkdir(SHOTS, { recursive: true });
  const file = path.join(SHOTS, `${String(Date.now()).slice(-6)}-${name}.png`);
  await page.screenshot({ path: file, fullPage: false }).catch(() => {});
  return file;
}

/** Moves the real cursor in small steps, like a person. */
async function humanMove(page, x, y) {
  const steps = 18 + Math.round(Math.random() * 12);
  await page.mouse.move(x, y, { steps });
  await sleep(rand(120, 320));
}

async function humanClick(page, locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('element has no box');
  const x = box.x + box.width * rand(0.35, 0.65);
  const y = box.y + box.height * rand(0.35, 0.65);
  await humanMove(page, x - rand(30, 90), y - rand(20, 60));
  await humanMove(page, x, y);
  await page.mouse.down();
  await sleep(rand(60, 140));
  await page.mouse.up();
  await sleep(rand(400, 900));
}

const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
const context = browser.contexts()[0];
const page = context.pages().find((p) => p.url().includes('advertising.amazon.com')) ?? context.pages()[0];

const out = {};
out.start = page.url();
out.before = await shot(page, 'before');

// 1. Open the Messages drawer with a human click.
const button = page.getByRole('button', { name: /message/i }).first();
if (await button.count()) {
  await humanClick(page, button);
  await sleep(rand(1800, 2800));
}
out.drawer = await shot(page, 'drawer');

const rows = page.locator('[data-testid="CHANNEL-SCROLL-CONTAINER"] > div');
const total = await rows.count();
out.rows = total;

// 2. Pick one or two random rows from the newest handful.
const pool = Math.min(total, 6);
const picks = new Set();
const count = total > 1 && Math.random() < 0.5 ? 2 : 1;
while (picks.size < Math.min(count, pool)) picks.add(Math.floor(Math.random() * pool));

out.picked = [...picks];
out.opened = [];

for (const index of [...picks]) {
  const row = rows.nth(index);
  const meta = await row
    .evaluate((node) => {
      const img = node.querySelector('img[data-testid="creator-avatar-icon"]');
      const ps = node.querySelectorAll('p');
      return {
        name: img?.getAttribute('alt') ?? ps[0]?.textContent?.trim() ?? '',
        time: ps[1]?.textContent?.trim() ?? '',
        unread: Boolean(node.querySelector('span[aria-label="Unread message"]')),
      };
    })
    .catch(() => ({}));

  await humanClick(page, row);
  await sleep(rand(2200, 3200));
  const threadShot = await shot(page, `thread-${meta.name || index}`);

  const bodies = await page.locator('[data-testid="CHAT-MESSAGE"]').allInnerTexts().catch(() => []);
  const messages = bodies.map((t) => t.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(-4);

  // 3. Type the prepared draft into the reply box - no send, no Enter.
  const composer = page.locator('textarea').first();
  let typed = false;
  if (await composer.count()) {
    await humanClick(page, composer);
    await sleep(rand(300, 700));
    await page.keyboard.type(DRAFT, { delay: 35 });
    typed = true;
    await sleep(rand(700, 1200));
  }
  const typedShot = await shot(page, `draft-${meta.name || index}`);

  out.opened.push({ ...meta, threadShot, typedShot, typed, messages });

  // Back to the list for the next pick.
  const back = page.locator('[data-testid="storm-ui-icon-arrow-left"]').first();
  if (await back.count()) {
    await humanClick(page, back);
    await sleep(rand(1500, 2500));
  }
}

out.after = await shot(page, 'after');
out.sendClicked = false;

await fs.writeFile(path.join(SHOTS, 'report.json'), JSON.stringify(out, null, 2), 'utf8').catch(() => {});
console.log(JSON.stringify(out, null, 2));
process.exit(0);
