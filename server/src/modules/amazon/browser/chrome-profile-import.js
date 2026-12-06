import fs from 'node:fs/promises';
import path from 'node:path';
import { logger } from '../../../config/logger.js';
import { chromeProfileDir } from './chrome-process.js';

/**
 * Copies the *signed-in state* out of the user's real Chrome profile into the
 * bot's own profile directory.
 *
 * Why copy instead of launching the real profile: Chrome locks its profile while
 * it is running, so the bot cannot attach to it. Copying the cookie database and
 * Local State (same Windows user, so the DPAPI keys still apply) gives the bot a
 * warm, already-trusted session without touching the user's browser at all.
 */
export function sourceUserDataDir() {
  const base =
    process.env.CHROME_USER_DATA_DIR ||
    path.join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'User Data');
  return base;
}

export function sourceProfileName() {
  return process.env.CHROME_SOURCE_PROFILE || 'Default';
}

const FILES = [
  ['Local State', 'Local State'],
  [path.join('{profile}', 'Preferences'), path.join('{profile}', 'Preferences')],
  [path.join('{profile}', 'Network', 'Cookies'), path.join('{profile}', 'Network', 'Cookies')],
  [path.join('{profile}', 'Network', 'Cookies-journal'), path.join('{profile}', 'Network', 'Cookies-journal')],
  [path.join('{profile}', 'Login Data'), path.join('{profile}', 'Login Data')],
];

export async function importChromeProfile() {
  const sourceRoot = sourceUserDataDir();
  const profile = sourceProfileName();
  const destRoot = chromeProfileDir();

  try {
    await fs.access(sourceRoot);
  } catch {
    throw new Error(`Chrome profile not found at ${sourceRoot}`);
  }

  let copied = 0;
  const missing = [];

  for (const [fromPattern, toPattern] of FILES) {
    const from = path.join(sourceRoot, fromPattern.replace('{profile}', profile));
    const to = path.join(destRoot, toPattern.replace('{profile}', profile));

    try {
      await fs.mkdir(path.dirname(to), { recursive: true });
      await fs.copyFile(from, to);
      copied += 1;
    } catch {
      missing.push(fromPattern);
    }
  }

  logger.info('Chrome profile copied into the bot profile', { copied, missing });

  if (!copied) {
    throw new Error('Could not read any Chrome files - is Chrome installed for this user?');
  }

  if (missing.some((file) => file.includes('Cookies'))) {
    throw new Error(
      'Chrome is holding its cookie file. Close Chrome for about 10 seconds, press "Copy my Chrome login" again, then reopen Chrome - nothing else is needed.',
    );
  }

  return { copied, missing, source: path.join(sourceRoot, profile), destination: destRoot };
}
