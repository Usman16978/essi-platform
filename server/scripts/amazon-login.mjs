/**
 * One-time Seller Central sign-in for the browser adapter.
 *
 *   npm run amazon:login
 *
 * Opens a real browser window on the Creator Connections page. Sign in with the
 * dedicated sub-user (not the main account) and clear any MFA prompt. Then press
 * Enter here and the session cookies are encrypted and stored on this machine.
 *
 * The password and MFA code are never written to disk or sent anywhere - only
 * the resulting session state is saved.
 */
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { config } from '../src/config/env.js';
import { creatorConnectionsUrl } from '../src/modules/amazon/browser/selectors.js';
import {
  clearSessionState,
  launchChromium,
  writeSessionState,
} from '../src/modules/amazon/browser/session.js';

async function main() {
  const marketplace = config.amazon.marketplace;
  const target = config.browser.creatorConnectionsUrl ?? creatorConnectionsUrl(marketplace);

  if (process.argv.includes('--reset')) {
    const removed = await clearSessionState(marketplace);
    console.log(removed ? `Cleared the stored ${marketplace} session.` : 'No stored session to clear.');
  }

  const { browser, channel } = await launchChromium({ headless: false });

  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: 'en-US',
  });
  const page = await context.newPage();

  console.log('');
  console.log(`Marketplace : ${marketplace}`);
  console.log(`Browser     : ${channel}`);
  console.log(`Opening     : ${target}`);
  console.log('');
  console.log('Sign in with the SUB-USER account, complete the MFA prompt, and wait until');
  console.log('Creator Connections actually loads. Then come back here and press Enter.');
  console.log('');

  await page.goto(target, { waitUntil: 'domcontentloaded' }).catch(() => {});

  const rl = readline.createInterface({ input, output });
  await rl.question('Press Enter once the Creator Connections page is visible... ');
  rl.close();

  const url = page.url();
  if (url.includes('signin') || url.includes('/ap/')) {
    console.error('');
    console.error('The page is still on the Amazon sign-in screen, so no session was saved.');
    console.error('Run the command again and finish the sign-in before pressing Enter.');
    await browser.close();
    process.exitCode = 1;
    return;
  }

  const state = await context.storageState();
  const file = await writeSessionState(marketplace, state);

  console.log('');
  console.log(`Session stored (encrypted) at: ${file}`);
  console.log('Cookies recorded:', state.cookies?.length ?? 0);
  console.log('Start the API with AMAZON_ADAPTER=browser to use it.');
  console.log('');

  await browser.close();
}

main().catch(async (error) => {
  console.error('Sign-in helper failed:', error.message);
  process.exitCode = 1;
});
