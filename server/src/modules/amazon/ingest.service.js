import { Conversation, Creator, Message } from '../../db/models/index.js';
import { ACTIVITY_ACTIONS } from '../../domain/constants.js';
import { recordActivity } from '../activity/activity.service.js';
import { logger } from '../../config/logger.js';

/**
 * Turns whatever the Amazon adapter read from Creator Connections into rows the
 * dashboard can work with.
 *
 * Everything is idempotent: creators key off (marketplace, externalId),
 * conversations key off the creator, and messages key off a dedupeKey built from
 * the adapter's external id. Re-running a sync therefore never duplicates a
 * thread or a message.
 */

function groupByThread(messages) {
  const threads = new Map();
  for (const message of messages) {
    const key = message.threadId ?? message.threadUrl ?? message.creatorHandle ?? message.creatorName;
    if (!key) continue;
    if (!threads.has(key)) threads.set(key, []);
    threads.get(key).push(message);
  }
  return threads;
}

async function upsertCreator(messages, marketplace) {
  const first = messages[0];
  const externalId = first.creatorHandle ?? first.creatorName;

  const creator = await Creator.findOneAndUpdate(
    { marketplace, externalId },
    {
      $setOnInsert: {
        name: first.creatorName || 'Creator',
        marketplace,
        externalId,
        status: 'new',
        firstContactAt: first.occurredAt ?? new Date(),
      },
      $set: { lastActivityAt: new Date() },
    },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  );

  return creator;
}

async function upsertConversation({ creator, messages, marketplace, threadUrl }) {
  const inbound = messages.filter((m) => m.direction !== 'outbound');
  const latest = messages[messages.length - 1];
  const lastInbound = inbound[inbound.length - 1];

  const conversation = await Conversation.findOneAndUpdate(
    { creator: creator._id },
    {
      $setOnInsert: {
        creator: creator._id,
        marketplace,
        stage: 'new',
        status: 'open',
      },
      $set: {
        threadUrl,
        lastMessageAt: latest?.occurredAt ?? new Date(),
        lastMessagePreview: (latest?.body ?? '').slice(0, 300),
        ...(lastInbound ? { lastInboundAt: lastInbound.occurredAt } : {}),
      },
    },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  );

  return conversation;
}

async function upsertMessages({ conversation, creator, messages, marketplace, adapterMode }) {
  let inserted = 0;
  let skipped = 0;

  for (const message of messages) {
    const direction = message.direction === 'outbound' ? 'outbound' : 'inbound';
    const dedupeKey = `ext:${message.externalId ?? `${message.threadId}:${message.body?.slice(0, 80)}`}`;

    const exists = await Message.exists({ dedupeKey });
    if (exists) {
      skipped += 1;
      continue;
    }

    await Message.create({
      conversation: conversation._id,
      creator: creator._id,
      direction,
      body: message.body,
      subject: message.subject,
      marketplace,
      externalId: message.externalId,
      dedupeKey,
      status: direction === 'outbound' ? 'sent' : 'new',
      occurredAt: message.occurredAt ?? new Date(),
      sentAt: direction === 'outbound' ? message.occurredAt ?? new Date() : undefined,
      adapter: adapterMode,
    });

    inserted += 1;
  }

  if (inserted > 0) {
    const unread = messages.filter((m) => m.direction !== 'outbound' && m.unread).length;
    const inbound = messages.filter((m) => m.direction !== 'outbound').length;

    await Conversation.updateOne(
      { _id: conversation._id },
      { $inc: { unreadCount: unread, messageCount: inserted } },
    );

    if (inbound > 0) {
      await Creator.updateOne(
        { _id: creator._id },
        { $inc: { 'metrics.messagesIn': inbound } },
      );
    }
  }

  return { inserted, skipped };
}

/**
 * @param {object} params
 * @param {Array<object>} params.messages flat list from the adapter
 * @param {string} params.marketplace
 * @param {string} params.adapterMode
 */
export async function ingestAdapterMessages({ messages = [], marketplace = 'US', adapterMode = 'browser' }) {
  if (!messages.length) return { threads: 0, inserted: 0, skipped: 0 };

  const threads = groupByThread(messages);
  let inserted = 0;
  let skipped = 0;

  for (const [threadKey, threadMessages] of threads) {
    const ordered = [...threadMessages].sort(
      (a, b) => new Date(a.occurredAt ?? 0).getTime() - new Date(b.occurredAt ?? 0).getTime(),
    );

    try {
      const creator = await upsertCreator(ordered, marketplace);
      const conversation = await upsertConversation({
        creator,
        messages: ordered,
        marketplace,
        threadUrl: ordered[0].threadUrl ?? threadKey,
      });

      const counts = await upsertMessages({
        conversation,
        creator,
        messages: ordered,
        marketplace,
        adapterMode,
      });

      inserted += counts.inserted;
      skipped += counts.skipped;
    } catch (error) {
      logger.warn('A Creator Connections thread could not be ingested', {
        thread: threadKey,
        error: error.message,
      });
    }
  }

  if (inserted > 0) {
    await recordActivity({
      action: ACTIVITY_ACTIONS.MESSAGE_RECEIVED,
      entity: { type: 'creator_connections' },
      summary: `Imported ${inserted} message(s) from Creator Connections across ${threads.size} thread(s)`,
      metadata: { marketplace, adapterMode, inserted, skipped },
      actor: { type: 'system', name: 'creator connections sync' },
    });
  }

  return { threads: threads.size, inserted, skipped };
}
