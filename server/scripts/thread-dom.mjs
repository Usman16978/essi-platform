import { chromium } from 'playwright';
const b=await chromium.connectOverCDP('http://127.0.0.1:9333');
const page=b.contexts()[0].pages().find(p=>p.url().includes('advertising.amazon.com'))??b.contexts()[0].pages()[0];
const info=await page.evaluate(()=>{
  const ta=document.querySelector('textarea');
  if(!ta) return {error:'no textarea'};
  let panel=ta;
  for(let i=0;i<10 && panel.parentElement;i++){panel=panel.parentElement; if((panel.innerText||'').length>500) break;}
  const tid=[...new Set(Array.from(panel.querySelectorAll('[data-testid]')).map(n=>n.getAttribute('data-testid')))];
  const classes={};
  Array.from(panel.querySelectorAll('div')).forEach(n=>{const t=(n.innerText||'').replace(/\s+/g,' ').trim(); if(t.length>15&&t.length<300){const c=(n.getAttribute('class')||'').split(' ').slice(-1)[0]; if(c) classes[c]=(classes[c]||0)+1;}});
  const texts=[...new Set(Array.from(panel.querySelectorAll('div,p')).map(n=>(n.innerText||'').replace(/\s+/g,' ').trim()).filter(t=>t.length>15&&t.length<250))].slice(0,10);
  return {tid, classes, texts, panelClass:(panel.getAttribute('class')||'').slice(0,60)};
});
console.log('testids:', (info.tid||[]).join(', ').slice(0,300));
console.log('classes:', JSON.stringify(info.classes).slice(0,300));
console.log('texts:'); (info.texts||[]).forEach(t=>console.log('  ?',t.slice(0,120)));
process.exit(0);
