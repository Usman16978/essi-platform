/**
 * One-off repair for inboxes that were imported before conversation-level
 * drafting existed:
 *
 *   node scripts/repair-thread-drafts.mjs
 *
 * For every conversation it keeps the newest inbound message, regenerates its
 * draft from the whole thread, and marks the older bubbles as read so the
 * dashboard shows one reply per creator instead of one per message.
 */
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { Conversation, Message } from '../src/db/models/index.js';
import { prepareDraft } from '../src/modules/messages/message.service.js';

await connectDatabase();

const conversations = await Conversation.find({}).select('_id creator').lean();
let repaired = 0;
let skipped = 0;

for (const conversation of conversations) {
  const inbound = await Message.find({ conversation: conversation._id, direction: 'inbound' })
    .sort({ occurredAt: -1, createdAt: -1 })
    .lean();

  if (!inbound.length) {
    skipped += 1;
    continue;
  }

  const newest = inbound[0];

  // Never touch a reply that was already delivered or explicitly approved.
  if (['sent', 'approved'].includes(newest.status)) {
    skipped += 1;
    continue;
  }

  try {
    const message = await prepareDraft(newest._id.toString(), { submitForApproval: false }, {});
    repaired += 1;
    console.log(
      `repaired ${String(conversation._id)} | ${message.classification?.matchedRule} | ${message.draft?.source}`,
    );
  } catch (error) {
    skipped += 1;
    console.warn(`skipped ${String(conversation._id)}: ${error.message}`);
  }
}

console.log(`\nDone. repaired=${repaired} skipped=${skipped}`);
await disconnectDatabase();
