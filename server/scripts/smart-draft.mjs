/**
 * Smart dry run: read the conversation, decide what kind of reply it needs,
 * pick the matching knowledge-base template, and type it into the composer.
 * Never presses Send.
 */
import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';

const API = 'http://localhost:4000/api';
const SHOTS = 'data/browser-debug/smartdraft';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (a, b) => a + Math.random() * (b - a);

let cookie = '';
async function call(method, url, body) {
  const r = await fetch(API + url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}), Origin: 'http://localhost:5173' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });
  for (const e of r.headers.getSetCookie?.() ?? []) {
    const p = e.split(';')[0];
    if (p.startsWith('acc_session=')) cookie = p;
  }
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}

async function shot(page, name) {
  await fs.mkdir(SHOTS, { recursive: true });
  const file = path.join(SHOTS, `${String(Date.now()).slice(-6)}-${name.replace(/[^\w-]+/g, '_')}.png`);
  await page.screenshot({ path: file, fullPage: false }).catch(() => {});
  return file;
}

/** Scrolls the message pane to the very top with the mouse wheel. */
async function scrollThreadToTop(page) {
  const info = await page
    .evaluate(() => {
      const node = document.querySelector('[data-testid="CHAT-MESSAGE"]');
      if (!node) return null;

      let el = node.parentElement;
      while (el && el !== document.body) {
        const style = window.getComputedStyle(el);
        if (/(auto|scroll)/.test(style.overflowY) && el.scrollHeight > el.clientHeight + 20) {
          const rect = el.getBoundingClientRect();
          return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, scrollTop: el.scrollTop };
        }
        el = el.parentElement;
      }
      return null;
    })
    .catch(() => null);

  if (!info) return false;

  await page.mouse.move(info.x, info.y, { steps: 10 });
  for (let i = 0; i < 14; i += 1) {
    const top = await page
      .evaluate(() => {
        const node = document.querySelector('[data-testid="CHAT-MESSAGE"]');
        let el = node?.parentElement;
        while (el && el !== document.body) {
          const style = window.getComputedStyle(el);
          if (/(auto|scroll)/.test(style.overflowY) && el.scrollHeight > el.clientHeight + 20) {
            return el.scrollTop;
          }
          el = el.parentElement;
        }
        return 0;
      })
      .catch(() => 0);

    if (top === 0) return true;
    await page.mouse.wheel(0, -700);
    await sleep(rand(200, 380));
  }

  return true;
}

async function humanClick(page, locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('no box');
  const x = box.x + box.width * rand(0.35, 0.65);
  const y = box.y + box.height * rand(0.35, 0.65);
  await page.mouse.move(x - rand(40, 100), y - rand(30, 70), { steps: 14 + Math.round(Math.random() * 10) });
  await sleep(rand(120, 260));
  await page.mouse.move(x, y, { steps: 10 });
  await sleep(rand(80, 160));
  await page.mouse.down();
  await sleep(rand(60, 120));
  await page.mouse.up();
  await sleep(rand(400, 800));
}

/** Decides the reply from the WHOLE thread (address, links, ASIN, intent). */
function decideReply({ threadText, lastMessage }, templates) {
  const all = String(threadText || '');
  const last = String(lastMessage || '').toLowerCase();

  const pick = (category, fallback) => templates.find((t) => t.category === category)?.content ?? fallback;

  const hasAsin = /\bb0[a-z0-9]{8}\b/i.test(all);
  const hasAddress = /(shipping|address|zip|postal|\b[A-Z]{2}\s+\d{5}\b|street|avenue|\bave\b|road|\blane\b|court|\bcir\b)/i.test(all);
  const hasStore = /(amazon\.com\/shop|storefront|tiktok\.com|instagram\.com|youtube\.com|link\.amazon)/i.test(all);
  const isPromo = /[\u4e00-\u9fff]/.test(all) || /(marketing agency|promotion service|推广|seo service)/i.test(all);

  if (isPromo) {
    return {
      rule: 'agency / promotional pitch -> manual review, no sample talk',
      category: 'manual_review',
      body: pick(
        'manual_review',
        'Thanks for reaching out. Our team will review your message and get back to you if it fits our current campaigns.',
      ),
    };
  }

  if (hasAsin && hasAddress) {
    return {
      rule: 'ASIN + shipping address already provided -> confirm sample',
      category: 'sample_confirmation',
      body: pick('sample_confirmation', 'Sample sent! Looking forward.'),
    };
  }

  if (hasAsin && !hasAddress) {
    return {
      rule: 'ASIN provided, address missing -> ask only for the address',
      category: 'address_request',
      body: "Thanks! I have the ASIN — please send your full shipping address (street, city, state, ZIP) and I'll get the sample shipped out.",
    };
  }

  if (!hasAsin && hasAddress) {
    return {
      rule: 'address already provided -> ask only for the ASIN',
      category: 'address_request',
      body: "Thanks! I have your shipping details — please send the ASIN of the product you'd like a sample of and I'll get it shipped out to you.",
    };
  }

  if (hasStore || /sample|review|product|try/.test(last)) {
    return {
      rule: 'creator wants a sample -> ask for ASIN + address',
      category: 'address_request',
      body: pick(
        'address_request',
        'Thanks for reaching out! Please send one product ASIN and your full shipping address so I can send the sample.',
      ),
    };
  }

  return {
    rule: 'unclassified -> manual review template',
    category: 'manual_review',
    body: pick('manual_review', 'Thanks for your message! A team member will review this and get back to you shortly.'),
  };
}

await call('POST', '/auth/login', { email: 'owner@accautomation.dev', password: 'ACCAutomation!2026' });
const tpl = await call('GET', '/templates');
const templates = tpl?.data?.items ?? [];

const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
const context = browser.contexts()[0];
const page = context.pages().find((p) => p.url().includes('advertising.amazon.com')) ?? context.pages()[0];

const report = { templates: templates.length, opened: [] };

const button = page.getByRole('button', { name: /message/i }).first();

async function ensureList() {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if ((await page.locator('[data-testid="CHANNEL-SCROLL-CONTAINER"] > div').count()) > 2) return true;

    const back = page.locator('[data-testid="storm-ui-icon-arrow-left"]').first();
    if (await back.count().catch(() => 0)) {
      await humanClick(page, back);
      await sleep(rand(1200, 1800));
    }

    if (await button.count().catch(() => 0)) {
      await humanClick(page, button);
      await sleep(rand(2000, 2800));
    }
  }

  return (await page.locator('[data-testid="CHANNEL-SCROLL-CONTAINER"] > div').count()) > 2;
}

await ensureList();

const rows = page.locator('[data-testid="CHANNEL-SCROLL-CONTAINER"] > div');
const total = await rows.count();
const picks = new Set();

// Optional: target a specific creator by name (TARGET_CREATOR=Mila).
const target = (process.env.TARGET_CREATOR || '').trim().toLowerCase();
if (target) {
  const names = await rows
    .evaluateAll((nodes) =>
      nodes.map((n) => n.querySelector('img[data-testid="creator-avatar-icon"]')?.getAttribute('alt') || ''),
    )
    .catch(() => []);

  const index = names.findIndex((name) => String(name).toLowerCase().includes(target));
  if (index >= 0) picks.add(index);
}

if (!picks.size) picks.add(Math.floor(Math.random() * Math.min(total, 4)));
report.picked = [...picks];

for (const index of [...picks]) {
  const row = rows.nth(index);
  const meta = await row
    .evaluate((node) => {
      const img = node.querySelector('img[data-testid="creator-avatar-icon"]');
      const ps = node.querySelectorAll('p');
      return { name: img?.getAttribute('alt') ?? ps[0]?.textContent?.trim() ?? '', time: ps[1]?.textContent?.trim() ?? '' };
    })
    .catch(() => ({}));

  await humanClick(page, row);
  await sleep(rand(1500, 2200));

  // Make sure the thread actually opened before reading anything.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (await page.locator('textarea').count()) break;
    await row.click({ timeout: 5000, force: true }).catch(() => {});
    await sleep(rand(1500, 2400));
  }

  if (!(await page.locator('textarea').count())) {
    report.opened.push({ creator: meta.name, skipped: 'thread did not open' });
    continue;
  }

  // Scroll the message pane to the very top (mouse wheel), then read every
  // bubble via textContent so nothing is clipped.
  await scrollThreadToTop(page);
  await sleep(rand(400, 700));
  const topShot = await shot(page, 'thread-top-' + String(meta.name || index));

  const bodies = await page
    .evaluate(() =>
      Array.from(document.querySelectorAll('[data-testid="CHAT-MESSAGE"]')).map((n) => n.textContent || ''),
    )
    .catch(() => []);
  const escape = (v) => String(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const namePrefix = meta.name ? new RegExp(`^${escape(meta.name)}\\s+\\d{1,2}:\\d{2}\\s*(?:AM|PM)?\\s*`, 'i') : null;

  const cleaned = [
    ...new Set(
      bodies
        .map((t) => t.replace(/\s+/g, ' ').trim())
        .map((t) => (namePrefix ? t.replace(namePrefix, '') : t).trim())
        .filter(Boolean),
    ),
  ];

  const latest = cleaned.slice(-1)[0] ?? '';
  const decision = decideReply({ threadText: cleaned.join(' '), lastMessage: latest }, templates);

  const composer = page.locator('textarea').first();
  let typed = false;
  if (await composer.count()) {
    await humanClick(page, composer);
    // Clear anything already in the box so the draft is not duplicated.
    await page.keyboard.press('Control+A').catch(() => {});
    await page.keyboard.press('Backspace').catch(() => {});
    await sleep(rand(200, 400));
    await page.keyboard.type(decision.body, { delay: 28 });
    typed = true;
    await sleep(rand(600, 1000));
  }

  const proof = await shot(page, `draft-${meta.name || index}`);
  report.opened.push({
    creator: meta.name,
    lastMessageAt: meta.time,
    lastMessage: latest.slice(0, 200),
    threadMessages: cleaned,
    matchedRule: decision.rule,
    templateCategory: decision.category,
    draft: decision.body,
    typed,
    screenshot: proof,
  });

  const back = page.locator('[data-testid="storm-ui-icon-arrow-left"]').first();
  if (await back.count()) {
    await humanClick(page, back);
    await sleep(rand(1500, 2400));
  }
}

report.sendClicked = false;
await fs.writeFile(path.join(SHOTS, 'report.json'), JSON.stringify(report, null, 2), 'utf8').catch(() => {});
console.log(JSON.stringify(report, null, 2));
process.exit(0);
