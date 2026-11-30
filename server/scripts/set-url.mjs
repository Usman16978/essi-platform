const BASE='http://localhost:4000/api'; let cookie='';
async function call(m,p,b){const r=await fetch(BASE+p,{method:m,headers:{'Content-Type':'application/json',...(cookie?{cookie}:{}),Origin:'http://localhost:5173'},body:b===undefined?undefined:JSON.stringify(b)});for(const e of r.headers.getSetCookie?.()??[]){const x=e.split(';')[0];if(x.startsWith('acc_session='))cookie=x;}const t=await r.text();return{status:r.status,body:t?JSON.parse(t):null};}
await call('POST','/auth/login',{email:'owner@accautomation.dev',password:'ACCAutomation!2026'});
const r=await call('PUT','/amazon/settings',{creatorConnectionsUrl:'https://advertising.amazon.com/bi/brand/16449270/requests?keyword=&sortBy=startDate&sortOrder=descending&type=&status=',brandName:'Bubble Sponge'});
console.log(r.status, JSON.stringify(r.body?.data ?? r.body?.error));
