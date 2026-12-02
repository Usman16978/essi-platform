import { chromium } from 'playwright';
const BASE='http://localhost:4000/api'; let cookie='';
async function call(m,p,b){const r=await fetch(BASE+p,{method:m,headers:{'Content-Type':'application/json',...(cookie?{cookie}:{}),Origin:'http://localhost:5173'},body:b===undefined?undefined:JSON.stringify(b),signal:AbortSignal.timeout(60000)});for(const e of r.headers.getSetCookie?.()??[]){const x=e.split(';')[0];if(x.startsWith('acc_session='))cookie=x;}const t=await r.text();return{status:r.status,body:t?JSON.parse(t):null};}
await call('POST','/auth/login',{email:'owner@accautomation.dev',password:'ACCAutomation!2026'});
const o = await call('POST','/amazon/session/browser/open',{marketplace:'US'});
console.log('open:', o.status, '| url:', (o.body?.data?.url ?? o.body?.error?.message ?? '').slice(0,90));
await new Promise(r=>setTimeout(r,8000));
const b = await chromium.connectOverCDP('http://127.0.0.1:9333');
const pages = b.contexts()[0].pages();
console.log('tabs:', pages.length);
for (const p of pages) {
  const body=(await p.locator('body').innerText().catch(()=>'' )).replace(/\s+/g,' ').slice(0,80);
  console.log('-', p.url().slice(0,80), '|', body.slice(0,60));
}
process.exit(0);
