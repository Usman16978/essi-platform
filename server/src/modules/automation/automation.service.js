import { config } from '../../config/env.js';
import { Message } from '../../db/models/index.js';
import { ACTIVITY_ACTIONS } from '../../domain/constants.js';
import { recordActivity } from '../activity/activity.service.js';
import { clearSupersededDrafts, prepareDraft } from '../messages/message.service.js';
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

export async function runAutomationPass({ trigger = 'scheduled', skipSync = false } = {}) {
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
    if (!skipSync && config.amazon.messageSyncEnabled && config.amazon.adapter !== 'mock') {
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

    // Only the *newest* inbound message of each conversation is a candidate.
    // Older bubbles are context, not separate replies.
    const recentInbound = await Message.find({ direction: 'inbound' })
      .sort({ occurredAt: -1, createdAt: -1 })
      .limit(BATCH_LIMIT * 12)
      .select('_id body draft status conversation occurredAt createdAt')
      .lean();

    const newestByConversation = new Map();
    for (const message of recentInbound) {
      const key = String(message.conversation);
      const current = newestByConversation.get(key);
      if (!current || message.occurredAt > current.occurredAt) {
        newestByConversation.set(key, message);
      }
    }

    const SKIP_STATUSES = ['sent', 'approved', 'rejected'];
    const candidates = [...newestByConversation.values()]
      .filter((message) => !SKIP_STATUSES.includes(message.status))
      .slice(0, BATCH_LIMIT);

    let drafted = 0;
    let manualReview = 0;
    const failures = [];

    for (const candidate of candidates) {
      // This conversation already has its reply draft - keep it, but make sure
      // older bubbles in the same thread are not still showing a second draft.
      if (candidate.draft?.body?.trim()) {
        await clearSupersededDrafts(candidate.conversation, candidate._id);
        continue;
      }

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
