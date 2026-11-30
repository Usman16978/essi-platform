import { config } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { runAutomationPass, setNextRunAt } from './automation.service.js';

export function pollIntervalMinutes(cron = config.amazon.messagePollCron) {
  const match = /^\*\/(\d+)\s+\*\s+\*\s+\*\s+\*$/.exec(String(cron).trim());
  if (!match) return null;
  const minutes = Number(match[1]);
  return Number.isInteger(minutes) && minutes > 0 && minutes <= 1_440 ? minutes : null;
}

const FIRST_RUN_DELAY_MS = 10_000;
let timer = null;
let stopped = true;

/** Starts the background triage loop. Safe to call when automation is off. */
export function startAutomationScheduler() {
  if (!config.amazon.automationEnabled) {
    logger.info('Automation scheduler disabled (AUTOMATION_ENABLED=false).');
    return { started: false };
  }

  if (!stopped) return { started: true, alreadyRunning: true };

  const minutes = pollIntervalMinutes();
  if (minutes === null) {
    logger.warn(
      `MESSAGE_POLL_CRON "${config.amazon.messagePollCron}" is not a "*/N * * * *" expression - falling back to every 5 minutes.`,
    );
  }

  const intervalMs = (minutes ?? 5) * 60_000;
  stopped = false;

  const schedule = (delayMs) => {
    setNextRunAt(new Date(Date.now() + delayMs));
    timer = setTimeout(async () => {
      try {
        const result = await runAutomationPass({ trigger: 'scheduled' });
        if (!result.skipped) {
          logger.info('Automation pass complete', {
            drafted: result.drafted,
            manualReview: result.manualReview,
            failed: result.failed,
            durationMs: result.durationMs,
          });
        }
      } catch (error) {
        logger.error('Automation pass failed', { error });
      } finally {
        setNextRunAt(null);
        if (!stopped) schedule(intervalMs);
      }
    }, delayMs);

    // The scheduler must never keep the process alive on its own.
    if (typeof timer.unref === 'function') timer.unref();
  };

  schedule(FIRST_RUN_DELAY_MS);
  logger.info(
    `Automation scheduler started - first pass in ${FIRST_RUN_DELAY_MS / 1000}s, then every ${minutes ?? 5} minute(s). Auto-send is disabled.`,
  );
  return { started: true, intervalMinutes: minutes ?? 5 };
}

export function stopAutomationScheduler() {
  if (timer) clearTimeout(timer);
  timer = null;
  stopped = true;
  setNextRunAt(null);
}

export function getSchedulerState() {
  return {
    started: !stopped,
    intervalMinutes: pollIntervalMinutes() ?? 5,
  };
}
