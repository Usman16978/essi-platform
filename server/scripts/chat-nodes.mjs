import { chromium } from 'playwright';
const b=await chromium.connectOverCDP('http://127.0.0.1:9333');
const page=b.contexts()[0].pages().find(p=>p.url().includes('advertising.amazon.com'))??b.contexts()[0].pages()[0];
const texts=await page.locator('[data-testid="CHAT-MESSAGE"]').allInnerTexts().catch(()=>[]);
console.log('chat nodes:', texts.length);
const info=await page.evaluate(()=>{
  return Array.from(document.querySelectorAll('[data-testid="CHAT-MESSAGE"]')).slice(0,6).map(n=>{
    const img=n.querySelector('img');
    const txt=(n.innerText||'').replace(/\s+/g,' ').trim().slice(0,70);
    return {avatar:Boolean(img), imgAlt: img?.getAttribute('alt')||'', txt, cls:(n.className||'').toString().slice(0,60)};
  });
});
info.forEach((r,i)=>console.log(`${i}: avatar=${r.avatar} alt=${r.imgAlt} | ${r.txt}`));
process.exit(0);
