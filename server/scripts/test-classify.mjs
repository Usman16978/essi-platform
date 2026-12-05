import { classifyMessage } from '../src/modules/automation/classifier.js';

const brooke =
  "Want your product in high-performing content?! Hi! I'm Brooke, an Amazon Influencer and product creator with a strong history of creating viral product content on TikTok, including multiple videos reaching 500K+ views and one reaching 11M+. I also cross post to youtube as well. www.youtube.com/@Brookefinds I'd love to showcase your product! In exchange for a sample, I'll create and post a high-quality, shoppable Amazon video featuring your product in real-life use within 7-10 days of receiving it. I think your product would be a great fit for my content, and I'd love the opportunity to work together and build a long-term partnership! Amazon Storefront: https://a.co/d/0183XF83 TikTok: @dadtipsandradriffs 23601 Old 44 Dr. Millville Ca 96062 brookedowns@yahoo.com 530-510-1993 ASIN: B0DPDY97RL";

const result = classifyMessage(brooke);
console.log({
  rule: result.matchedRule,
  template: result.templateCategory,
  asins: result.extracted.asins,
  address: result.extracted.hasAddress,
  manual: result.requiresManualReview,
});
