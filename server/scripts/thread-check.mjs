import { chromium } from 'playwright';
const b=await chromium.connectOverCDP('http://127.0.0.1:9333');
const page=b.contexts()[0].pages().find(p=>p.url().includes('advertising.amazon.com'))??b.contexts()[0].pages()[0];
const count=async(sel)=>page.locator(sel).count().catch(()=>0);
console.log('drawer open:', await count('[data-testid="CHANNEL-SCROLL-CONTAINER"]'));
if(!(await count('[data-testid="CHANNEL-SCROLL-CONTAINER"]'))){
  await page.getByRole('button',{name:/message/i}).first().click({timeout:15000}).catch(e=>console.log('btn:',e.message));
  await page.waitForTimeout(4000);
}
console.log('rows:', await page.locator('[data-testid="CHANNEL-SCROLL-CONTAINER"] > div').count());
await page.locator('[data-testid="CHANNEL-SCROLL-CONTAINER"] > div').first().click({timeout:10000}).catch(e=>console.log('row click:',e.message));
await page.waitForTimeout(6000);
const body=(await page.locator('body').innerText().catch(()=>'')).replace(/\s+/g,' ');
console.log('after click -> url:', page.url().slice(0,70));
console.log('textarea:', await count('textarea'));
console.log('send-like buttons:', await page.locator('button:has-text("Send")').count().catch(()=>0));
console.log('error banner:', /something went wrong/i.test(body));
console.log('text:', body.slice(0,220));
await page.screenshot({path:'server/data/browser-debug/thread-after-click.png'}).catch(()=>{});
process.exit(0);
