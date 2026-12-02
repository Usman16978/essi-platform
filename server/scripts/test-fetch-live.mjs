import { BrowserAmazonAdapter } from '../src/modules/amazon/adapters/browser.adapter.js';
const adapter = new BrowserAmazonAdapter();
console.log('ads mode:', adapter.isAdsConsole);
const msgs = await adapter.fetchMessages({ limit: 2 });
console.log('fetched:', msgs.length);
msgs.slice(0, 8).forEach(m => console.log(`${m.direction} | ${m.creatorName} | ${m.body.slice(0, 70)}`));
process.exit(0);
