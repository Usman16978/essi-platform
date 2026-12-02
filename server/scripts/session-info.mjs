import { readSessionState, hasSessionState } from '../src/modules/amazon/browser/session.js';
console.log('exists:', await hasSessionState('US'));
if (await hasSessionState('US')) {
  const s = await readSessionState('US');
  const d = {};
  for (const c of s.cookies ?? []) d[c.domain] = (d[c.domain] ?? 0) + 1;
  console.log('domains:', d);
  console.log('expired:', (s.cookies ?? []).filter(c => c.expires > 0 && c.expires * 1000 < Date.now()).length, 'of', (s.cookies??[]).length);
}
