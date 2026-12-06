import { classifyConversation } from '../src/modules/automation/classifier.js';

const emily = {
  direction: 'inbound',
};
const thread = [
  "Hi! I'm Emily, and I love sharing my favorite products and everyday finds online. I enjoy discovering great products and creating honest, helpful videos to share with others.",
  "I came across your campaign amzn1.campaign.16OC4JZ4LX5Q3 for Bubble Sponge\u00ae - Disposable 2-in-1... B0DR2XHYRM and thought it would be a great fit for my content. I'd love the opportunity to try your product and share my experience!",
  "Would you be willing to send me a sample so I can try it out and create an honest video review? I'd really appreciate the opportunity to work with your brand!",
  "I came across your campaign amzn1.campaign.16OC4JZ4LX5Q3 for Bubble Sponge\u00ae Travel Sponge with... B0DPDY97RL and thought it would be a great fit for my content. I'd love the opportunity to try your product and share my experience!",
  "Thank you so much for your time and consideration! Emily | Picked by Emily \u2764\ufe0f",
  "Here is my store front https://www.amazon.com/shop/pickedbyemily \u2764\ufe0f",
  "My shipping information: Name: Emily Address: 309 Highland Park Lane City, State, ZIP: Wylie City, TX 75098",
].map((body) => ({ ...emily, body }));

console.log('emily ->', classifyConversation(thread));
console.log('address only ->', classifyConversation([{ direction: 'inbound', body: 'My shipping information: Name: Emily Address: 309 Highland Park Lane, Wylie, TX 75098' }]));
console.log('asin only ->', classifyConversation([{ direction: 'inbound', body: "I'd love a sample of B0DPDY97RL please!" }]));
console.log('tracking ->', classifyConversation([...thread, { direction: 'inbound', body: 'Any update on tracking for my sample?' }]));
