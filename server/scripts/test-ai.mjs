import { aiConfigured, draftWithAI } from '../src/modules/automation/ai.js';
console.log('configured:', aiConfigured());
const out = await draftWithAI({
  creatorName: 'MilaVilla',
  threadMessages: [
    { direction: 'inbound', body: "Hi! I'm Mila from MilaVilla. I'd love a sample. Shipping: Milagros Edesa 3901 W 49th St, Apt 104, Edina, MN 55424. Storefront: https://amazon.com/shop/influencer-f6feed92" },
  ],
  templates: [],
  brand: 'Bubble Sponge',
  stage: 'sample_request',
});
console.log('result:', out);
