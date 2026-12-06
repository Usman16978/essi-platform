import { parseSessionInput } from '../src/modules/amazon/browser/session-state.js';

const one = {
  domain: '.advertising.amazon.com', expirationDate: 1796540595, hostOnly: false, httpOnly: false,
  name: 'cwr_s', path: '/', sameSite: 'strict', secure: true, session: false, storeId: '0', value: 'abc', id: 1,
};
const two = { ...one, name: 'cwr_u', value: 'def', id: 2 };

const cases = {
  'missing opening bracket (user case)': `${JSON.stringify(one)},\n${JSON.stringify(two)}]`,
  'normal array': `[${JSON.stringify(one)},${JSON.stringify(two)}]`,
  'missing closing bracket': `[${JSON.stringify(one)},${JSON.stringify(two)}`,
  'single object': JSON.stringify(one),
  'storageState': JSON.stringify({ cookies: [one, two], origins: [] }),
  'wrapped in prose': `here you go:\n[${JSON.stringify(one)}]\nthanks`,
};

for (const [label, text] of Object.entries(cases)) {
  try {
    const state = parseSessionInput(text, 'US');
    console.log('OK  ', label, '->', state.cookies.length, 'cookie(s)');
  } catch (error) {
    console.log('FAIL', label, '->', error.message);
  }
}
