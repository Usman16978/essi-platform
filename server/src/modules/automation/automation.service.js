import { config } from '../../config/env.js';
import { Message } from '../../db/models/index.js';
import { ACTIVITY_ACTIONS } from '../../domain/constants.js';
import { recordActivity } from '../activity/activity.service.js';
import { prepareDraft } from '../messages/message.service.js';
import { syncConnectionIfActive } from '../amazon/amazon.service.js';

/**
 * Background triage.
 *
 * A pass looks at inbound messages that nobody has picked up yet, runs the
 * rule-based classifier and prepares a draft. It never approves and never
 * sends: both remain explicit seller actions, which is why this module has no
 * dependency on the send path at all.
 */

const BATCH_LIMIT = 10;
const CANDIDATE_STATUSES = ['new', 'processing'];

const state = {
  running: false,
  lastRunAt: null,
  lastTrigger: null,
  lastResult: null,
  nextRunAt: null,
};

export function getAutomationState() {
  return {
    enabled: config.amazon.automationEnabled,
    pollCron: config.amazon.messagePollCron,
    autoSend: false,
    batchLimit: BATCH_LIMIT,
    running: state.running,
    lastRunAt: state.lastRunAt,
    lastTrigger: state.lastTrigger,
    lastResult: state.lastResult,
    nextRunAt: state.nextRunAt,
  };
}

export function setNextRunAt(date) {
  state.nextRunAt = date ?? null;
}

export async function runAutomationPass({ trigger = 'scheduled' } = {}) {
  if (state.running) {
    return { skipped: true, reason: 'An automation pass is already running.' };
  }

  state.running = true;
  const startedAt = new Date();

  try {
    // Pull new Creator Connections messages first, so a pass can draft for the
    // conversation that literally just arrived. Sync failures never stop the
    // drafting half of the pass.
    let sync = null;
    if (config.amazon.messageSyncEnabled && config.amazon.adapter !== 'mock') {
      try {
        sync = await syncConnectionIfActive();
      } catch (error) {
        await recordActivity({
          action: ACTIVITY_ACTIONS.AUTOMATION_ERROR,
          entity: { type: 'automation' },
          summary: `Inbox sync failed: ${error.message}`,
          severity: 'warning',
          metadata: { code: error.code, trigger },
          actor: { type: 'system', name: 'automation scheduler' },
        });
      }
    }

    const pending = await Message.find({
      direction: 'inbound',
      status: { $in: CANDIDATE_STATUSES },
    })
      .sort({ occurredAt: -1 })
      .limit(BATCH_LIMIT * 4)
      .select('_id body draft status conversation occurredAt')
      .lean();

    // Only the newest message per conversation gets a draft - otherwise one
    // creator with several messages would receive several different replies.
    const seenConversations = new Set();
    const candidates = pending
      .filter((message) => {
        const key = String(message.conversation);
        if (seenConversations.has(key)) return false;
        seenConversations.add(key);
        return true;
      })
      .slice(0, BATCH_LIMIT);

    let drafted = 0;
    let manualReview = 0;
    const failures = [];

    for (const candidate of candidates) {
      // A draft already exists (for example a seller edit) - never overwrite it.
      if (candidate.draft?.body?.trim()) continue;

      try {
        const message = await prepareDraft(candidate._id.toString(), { submitForApproval: false }, {});
        drafted += 1;
        if (message.draft?.requiresManualReview) manualReview += 1;
      } catch (error) {
        failures.push({
          messageId: candidate._id.toString(),
          code: error.code ?? 'DRAFT_FAILED',
          message: error.message,
        });
      }
    }

    const finishedAt = new Date();
    const result = {
      scanned: candidates.length,
      drafted,
      manualReview,
      failed: failures.length,
      failures: failures.slice(0, 5),
      sync: sync ? { threads: sync.threads, imported: sync.imported, duplicates: sync.duplicates } : null,
      startedAt,
      finishedAt,
      durationMs: finishedAt.getTime() - startedAt.getTime(),
    };

    state.lastRunAt = finishedAt;
    state.lastTrigger = trigger;
    state.lastResult = result;

    await recordActivity({
      action: ACTIVITY_ACTIONS.AUTOMATION_RUN,
      entity: { type: 'automation' },
      summary:
        `Triage pass (${trigger}): ${drafted} draft(s) prepared` +
        (manualReview ? `, ${manualReview} flagged for manual review` : '') +
        (failures.length ? `, ${failures.length} failed` : '') +
        '. Nothing was sent.',
      severity: failures.length ? 'warning' : 'info',
      metadata: {
        trigger,
        scanned: result.scanned,
        drafted,
        manualReview,
        failed: failures.length,
        autoSend: false,
      },
      actor: { type: 'system', name: trigger === 'scheduled' ? 'automation scheduler' : 'manual trigger' },
    });

    return { trigger, ...result };
  } catch (error) {
    await recordActivity({
      action: ACTIVITY_ACTIONS.AUTOMATION_ERROR,
      entity: { type: 'automation' },
      summary: `Automation pass failed: ${error.message}`,
      severity: 'critical',
      metadata: { trigger },
      actor: { type: 'system', name: 'automation scheduler' },
    });
    throw error;
  } finally {
    state.running = false;
  }
}
