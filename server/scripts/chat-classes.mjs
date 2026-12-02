import { chromium } from 'playwright';
const b=await chromium.connectOverCDP('http://127.0.0.1:9333');
const page=b.contexts()[0].pages().find(p=>p.url().includes('advertising.amazon.com'))??b.contexts()[0].pages()[0];
const rows=await page.evaluate(()=>Array.from(document.querySelectorAll('[data-testid="CHAT-MESSAGE"]')).slice(0,10).map(n=>{
  const parent=n.parentElement;
  return {
    cls:(n.getAttribute('class')||''),
    parentCls:(parent?.getAttribute('class')||''),
    gpCls:(parent?.parentElement?.getAttribute('class')||''),
    txt:(n.innerText||'').replace(/\s+/g,' ').trim().slice(0,40),
  };
}));
rows.forEach((r,i)=>console.log(`${i} | self=${r.cls.slice(0,40)} | parent=${r.parentCls.slice(0,50)} | gp=${r.gpCls.slice(0,40)} | ${r.txt}`));
process.exit(0);
