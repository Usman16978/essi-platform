import { ensureChromeWindow, killStaleProfileChrome, hasProfileLock, isDebugEndpointAlive } from '../src/modules/amazon/browser/chrome-process.js';
console.log('alive before:', await isDebugEndpointAlive(), '| profile lock:', await hasProfileLock());
const ok = await ensureChromeWindow('https://advertising.amazon.com/bi/brand/16449270/requests');
console.log('opened:', ok, '| alive after:', await isDebugEndpointAlive());
