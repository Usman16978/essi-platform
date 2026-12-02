import { chromium } from 'playwright';
const BASE='http://localhost:4000/api'; let cookie='';
async function call(m,p,b){const r=await fetch(BASE+p,{method:m,headers:{'Content-Type':'application/json',...(cookie?{cookie}:{}),Origin:'http://localhost:5173'},body:b===undefined?undefined:JSON.stringify(b)});for(const e of r.headers.getSetCookie?.()??[]){const x=e.split(';')[0];if(x.startsWith('acc_session='))cookie=x;}const t=await r.text();return{status:r.status,body:t?JSON.parse(t):null};}
await call('POST','/auth/login',{email:'owner@accautomation.dev',password:'ACCAutomation!2026'});
await call('PUT','/amazon/settings',{creatorConnectionsUrl:'https://advertising.amazon.com/bi/brand/16449270/requests?keyword=&sortBy=startDate&sortOrder=descending&type=&status=',brandName:'Bubble Sponge'});
const o=await call('POST','/amazon/session/browser/open',{marketplace:'US'});
console.log('open:', o.status, '| signedIn:', o.body?.data?.signedIn);
await new Promise(r=>setTimeout(r,9000));
const b=await chromium.connectOverCDP('http://127.0.0.1:9333');
const page=b.contexts()[0].pages().find(p=>p.url().includes('advertising.amazon.com'))??b.contexts()[0].pages()[0];
const body=(await page.locator('body').innerText().catch(()=>'' )).replace(/\s+/g,' ');
console.log('url:', page.url().slice(0,80));
console.log('sign-in:', /sign in with the email|amazon sign-in/i.test(page.url()+' '+body.slice(0,200)));
console.log('campaigns:', /Campaign name|Affiliate\+ campaigns/i.test(body));
console.log('body:', body.slice(0,180));
process.exit(0);
