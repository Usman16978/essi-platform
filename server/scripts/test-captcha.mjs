import { isCaptchaText } from '../src/modules/amazon/browser/interactive.js';
const samples = [
  ['Enter the characters you see below', true],
  ['Type the characters you see in this image', true],
  ['Creator Connections requests list', false],
  ['Sign in with the email you use for Amazon Ads', false],
];
for (const [text, expected] of samples) {
  const got = isCaptchaText(text);
  console.log(got === expected ? 'OK ' : 'BAD', JSON.stringify(text.slice(0, 40)), '->', got);
}
