import { AmazonConnection } from '../../db/models/index.js';
import { logger } from '../../config/logger.js';
import { syncConnectionIfActive } from '../amazon/amazon.service.js';
import {
  ensureLiveSession,
  getLivePageSnapshot,
  isCaptchaText,
} from '../amazon/browser/interactive.js';
import { runAutomationPass } from './automation.service.js';

/**
 * Background inbox sync, controlled from the dashboard (not from env).
 *
 * The first run reads the newest conversations. Every later run is a monitor
 * pass: the adapter only opens threads Amazon marks unread, so messages that
 * were already imported are not read again.
 */

const MIN_INTERVAL_MINUTES = 1;
const MAX_INTERVAL_MINUTES = 1_440;
const FIRST_SYNC_DELAY_MS = 5_000;

let timer = null;
let running = false;

const state = {
  enabled: false,
  intervalMinutes: null,
  nextRunAt: null,
  lastRunAt: null,
  lastResult: null,
};

function clearTimer() {
  if (timer) clearTimeout(timer);
  timer = null;
}

const SIGNED_OUT_URL = /\/ap\/signin|amazon\.com\/signin|signin\?|validatecaptcha|\/errors\//i;
const SIGNED_OUT_BODY =
  /sign in with the email|enter your password|create your amazon account|enter the characters you see below/i;

/**
 * A scheduled pass must never navigate a window the seller is using, and must
 * never touch a browser that is not signed in. Otherwise the sign-in page is
 * refreshed every interval and the window appears to be "doing something".
 */
function isBrowserUsable(snapshot) {
  if (!snapshot?.url) return false;
  if (SIGNED_OUT_URL.test(snapshot.url)) return false;
  if (SIGNED_OUT_BODY.test(snapshot.body ?? '')) return false;
  if (isCaptchaText(snapshot.body ?? '')) return false;
  return true;
}

export function getSyncScheduleState() {
  return { ...state };
}

export async function reloadSyncSchedule() {
  clearTimer();

  const connection = await AmazonConnection.findOne({ isActive: true }).lean();
  const enabled = Boolean(connection?.autoSync);
  const minutes = Math.min(
    MAX_INTERVAL_MINUTES,
    Math.max(MIN_INTERVAL_MINUTES, Number(connection?.syncIntervalMinutes) || 5),
  );

  state.enabled = enabled;
  state.intervalMinutes = enabled ? minutes : null;
  state.nextRunAt = null;

  if (!enabled) {
    logger.info('Auto sync disabled');
    return getSyncScheduleState();
  }

  // Start almost immediately when auto-sync is switched on (or after a restart),
  // then follow the interval. The first pass is a full read only when the account
  // has never synced; later passes are unread-only monitor passes.
  const firstDelay = FIRST_SYNC_DELAY_MS;
  const market = connection?.marketplace ?? 'US';

  const schedule = (delayMs) => {
    state.nextRunAt = new Date(Date.now() + delayMs);

    timer = setTimeout(async () => {
      timer = null;

      if (running) {
        schedule(30_000);
        return;
      }

      running = true;
      try {
        const snapshot =
          (await getLivePageSnapshot().catch(() => null)) ??
          (await ensureLiveSession(market).catch(() => null));

        if (!isBrowserUsable(snapshot)) {
          // Signed out / CAPTCHA / window closed: do nothing at all. The seller
          // signs in manually, then the next pass resumes on its own.
          if (state.lastResult?.skipped !== 'signed-out') {
            logger.info('Auto sync paused - the bot browser is not signed in');
          }
          state.lastRunAt = new Date();
          state.lastResult = { skipped: 'signed-out' };
          return;
        }

        const result = await syncConnectionIfActive();
        await runAutomationPass({ trigger: 'scheduled', skipSync: true });

        state.lastRunAt = new Date();
        state.lastResult = result
          ? { threads: result.threads, imported: result.imported, duplicates: result.duplicates }
          : null;

        logger.info('Auto sync finished', state.lastResult ?? {});
      } catch (error) {
        logger.warn('Auto sync failed', { error: error.message });
      } finally {
        running = false;
        if (state.enabled) schedule(minutes * 60_000);
      }
    }, delayMs);

    // Never keep the process alive just for the timer.
    timer.unref?.();
  };

  schedule(firstDelay);
  logger.info('Auto sync enabled', {
    everyMinutes: minutes,
    firstRunInMs: firstDelay,
  });

  return getSyncScheduleState();
}

export function stopSyncScheduler() {
  state.enabled = false;
  state.nextRunAt = null;
  clearTimer();
}
