import { chromium } from 'playwright';
const b=await chromium.connectOverCDP('http://127.0.0.1:9333');
const page=b.contexts()[0].pages().find(p=>p.url().includes('advertising.amazon.com'))??b.contexts()[0].pages()[0];
const rows=await page.evaluate(()=>{
  const nodes=Array.from(document.querySelectorAll('[data-testid="CHAT-MESSAGE"]'));
  return nodes.map(n=>{
    const body=n.querySelector('[data-testid="MESSAGE_BODY_WRAPPER"]');
    const hasAvatar=Boolean(n.querySelector('img[data-testid="creator-avatar-icon"]'));
    const cls=(n.getAttribute('class')||'').slice(0,80);
    return {hasAvatar, len:(body?.innerText||'').length, sample:(body?.innerText||'').replace(/\s+/g,' ').slice(0,60), cls};
  });
});
console.log('messages:', rows.length);
rows.forEach(r=>console.log(` avatar=${r.hasAvatar} len=${r.len} | ${r.sample}`));
process.exit(0);
