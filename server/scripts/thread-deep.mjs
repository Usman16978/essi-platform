import { chromium } from 'playwright';
const b=await chromium.connectOverCDP('http://127.0.0.1:9333');
const page=b.contexts()[0].pages().find(p=>p.url().includes('advertising.amazon.com'))??b.contexts()[0].pages()[0];
const counts=async()=>({chat:await page.locator('[data-testid="CHAT-MESSAGE"]').count(), body:await page.locator('[data-testid="MESSAGE_BODY_WRAPPER"]').count(), ta:await page.locator('textarea').count(), back:await page.locator('[data-testid="storm-ui-icon-arrow-left"]').count()});
console.log('current:', JSON.stringify(await counts()));
const texts=await page.locator('[data-testid="MESSAGE_BODY_WRAPPER"]').allInnerTexts().catch(()=>[]);
console.log('bodies:', texts.length, texts.map(t=>t.replace(/\s+/g,' ').slice(0,50)));
// go back to list
const back=page.locator('[data-testid="storm-ui-icon-arrow-left"]').first();
if(await back.count()){ await back.click({timeout:8000}).catch(()=>{}); await page.waitForTimeout(2500); }
console.log('after back -> rows:', await page.locator('[data-testid="CHANNEL-SCROLL-CONTAINER"] > div').count());
// open "Picked by Emily"
const row=page.locator('[data-testid="CHANNEL-SCROLL-CONTAINER"] > div').filter({hasText:'Picked by Emily'}).first();
if(await row.count()){ await row.click({timeout:8000}).catch(()=>{}); await page.waitForTimeout(4000); }
console.log('emily:', JSON.stringify(await counts()));
const t2=await page.locator('[data-testid="MESSAGE_BODY_WRAPPER"]').allInnerTexts().catch(()=>[]);
console.log('emily bodies:', t2.length, t2.map(t=>t.replace(/\s+/g,' ').slice(0,60)));
process.exit(0);
