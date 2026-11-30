import { readSessionState, hasSessionState } from '../src/modules/amazon/browser/session.js';
const ok = await hasSessionState('US');
console.log('session file exists:', ok);
if (ok) {
  const state = await readSessionState('US');
  const domains = {};
  for (const c of state.cookies ?? []) domains[c.domain] = (domains[c.domain] ?? 0) + 1;
  console.log('cookie domains:', domains);
  const names = (state.cookies ?? []).map((c) => c.name);
  console.log('has at-main:', names.includes('at-main'), '| session-token:', names.includes('session-token'), '| x-main:', names.includes('x-main'));
}
