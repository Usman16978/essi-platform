import { importChromeProfile, sourceUserDataDir } from '../src/modules/amazon/browser/chrome-profile-import.js';
console.log('source:', sourceUserDataDir());
try {
  const r = await importChromeProfile();
  console.log('copied:', r.copied, 'missing:', r.missing.join(', ') || 'none');
} catch (e) { console.log('FAILED:', e.message); }
