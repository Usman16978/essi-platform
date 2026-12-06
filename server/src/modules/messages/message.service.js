import {
  Conversation,
  Creator,
  Message,
  ReplyTemplate,
} from '../../db/models/index.js';
import { ApiError } from '../../utils/ApiError.js';
import { containsPattern } from '../../utils/text.js';
import { paginationMeta, parsePagination } from '../../utils/pagination.js';
import { ACTIVITY_ACTIONS, PENDING_REPLY_STATUSES } from '../../domain/constants.js';
import { classifyConversation } from '../automation/classifier.js';
import { aiConfigured, draftWithAI } from '../automation/ai.js';
import { config } from '../../config/env.js';
import { getAmazonAdapter } from '../amazon/adapter.factory.js';
import { recordActivity } from '../activity/activity.service.js';

const EDITABLE_STATUSES = ['new', 'processing', 'draft_ready', 'awaiting_approval', 'failed', 'rejected'];
const APPROVABLE_STATUSES = ['draft_ready', 'awaiting_approval'];
const REJECTABLE_STATUSES = ['new', 'processing', 'draft_ready', 'awaiting_approval', 'failed'];

const FALLBACK_REPLY =
  'Thanks for your message!\nA team member will follow up with you shortly.';

const CLASSIFICATION_FIELDS = ['intent', 'matchedRule', 'confidence', 'requiresManualReview', 'reason'];

/**
 * A reply answers the whole conversation, not a single bubble. Facts such as
 * the ASIN and the shipping address are usually spread over several messages,
 * so the thread is loaded once and classified as a unit.
 */
async function loadThread(conversationId) {
  return Message.find({ conversation: conversationId })
    .sort({ occurredAt: 1, createdAt: 1 })
    .limit(80)
    .lean();
}

function pickClassification(thread) {
  // Always re-read the whole thread: a classification stored earlier may have
  // come from a single bubble (for example the one holding only the address),
  // which asked for an ASIN that another bubble already provided.
  return classifyConversation(thread);
}

/**
 * Keeps exactly one reply per conversation: older inbound bubbles are marked as
 * read (status "handled") so the inbox does not show a "Draft ready" badge on
 * every message a creator ever sent.
 */
export async function clearSupersededDrafts(conversationId, keepId) {
  await Message.updateMany(
    {
      conversation: conversationId,
      direction: 'inbound',
      _id: { $ne: keepId },
      status: { $in: ['new', 'processing', 'draft_ready', 'awaiting_approval'] },
    },
    { $set: { status: 'handled' }, $unset: { draft: 1 } },
  );
}

function applyClassification(message, classification) {
  message.classification = Object.fromEntries(
    CLASSIFICATION_FIELDS.filter((field) => classification[field] !== undefined).map((field) => [
      field,
      classification[field],
    ]),
  );
}

async function pickTemplate(category) {
  if (!category) return null;
  const template = await ReplyTemplate.findOne({ category, isActive: true }).sort({ usageCount: -1 });
  if (template) return template;
  if (category !== 'manual_review') {
    return ReplyTemplate.findOne({ category: 'manual_review', isActive: true });
  }
  return null;
}

export async function listMessages(query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const filter = { direction: query.direction === 'outbound' ? 'outbound' : 'inbound' };

  if (query.status) {
    filter.status = { $in: String(query.status).split(',').filter(Boolean) };
  }

  if (query.creator) filter.creator = query.creator;
  if (query.marketplace) filter.marketplace = query.marketplace;

  if (query.search) filter.body = containsPattern(String(query.search));
  if (query.needsReview === 'true') filter['classification.requiresManualReview'] = true;

  const [items, total, pendingCount] = await Promise.all([
    Message.find(filter)
      .sort({ occurredAt: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .select('creator status body occurredAt draft classification marketplace sentAt')
      .populate('creator', 'name handle marketplace status')
      .lean(),
    Message.countDocuments(filter),
    Message.countDocuments({ direction: 'inbound', status: { $in: PENDING_REPLY_STATUSES } }),
  ]);

  return {
    items,
    pendingCount,
    pagination: paginationMeta(total, page, limit),
  };
}

export async function getMessageDetail(id) {
  const message = await Message.findById(id)
    .populate('creator', 'name handle email marketplace status')
    .lean();
  if (!message) throw ApiError.notFound('Message not found.');

  const [conversation, templates] = await Promise.all([
    Conversation.findOne({ creator: message.creator?._id }).lean(),
    ReplyTemplate.find({ isActive: true }).sort({ name: 1 }).select('name content category stage').lean(),
  ]);

  const nearby = await Message.find({ conversation: message.conversation, direction: 'inbound' })
    .sort({ occurredAt: 1 })
    .limit(200)
    .select('body status occurredAt draft')
    .lean();

  return { message, conversation, conversationMessages: nearby, templates };
}

export async function getConversation(creatorId) {
  const creator = await Creator.findById(creatorId).lean();
  if (!creator) throw ApiError.notFound('Creator not found.');

  const conversation = await Conversation.findOne({ creator: creator._id }).lean();
  if (!conversation) {
    return { creator, conversation: null, messages: [], templates: [] };
  }

  const [messages, templates] = await Promise.all([
    Message.find({ conversation: conversation._id })
      .sort({ occurredAt: 1, createdAt: 1 })
      .limit(500)
      .lean(),
    ReplyTemplate.find({ isActive: true }).sort({ name: 1 }).select('name content category stage').lean(),
  ]);

  if (conversation.unreadCount > 0) {
    await Conversation.updateOne({ _id: conversation._id }, { $set: { unreadCount: 0 } });
    conversation.unreadCount = 0;
  }

  return { creator, conversation, messages, templates };
}

export async function prepareDraft(id, payload, req) {
  const message = await Message.findById(id);
  if (!message) throw ApiError.notFound('Message not found.');
  if (message.direction !== 'inbound') {
    throw ApiError.conflict('Only inbound messages can receive a reply draft.', { code: 'NOT_INBOUND' });
  }
  if (!EDITABLE_STATUSES.includes(message.status)) {
    throw ApiError.conflict(`A reply cannot be drafted while the message is "${message.status}".`, {
      code: 'INVALID_STATUS',
    });
  }

  const thread = await loadThread(message.conversation);
  const classification = pickClassification(thread);
  applyClassification(message, classification);

  let template = null;
  if (payload.templateId) {
    template = await ReplyTemplate.findById(payload.templateId);
    if (!template) throw ApiError.notFound('The selected template no longer exists.');
    if (!template.isActive) {
      throw ApiError.conflict('This template is disabled. Enable it before using it.', {
        code: 'TEMPLATE_INACTIVE',
      });
    }
  }

  const manualBody = payload.body?.trim();
  if (!manualBody && !template) {
    template = await pickTemplate(classification.templateCategory);
  }

  // Small-model draft when configured; rules/templates remain the fallback.
  let aiResult = null;
  if (!manualBody && aiConfigured()) {
    const [activeTemplates, creator] = await Promise.all([
      ReplyTemplate.find({ isActive: true }).select('category content').lean(),
      Creator.findById(message.creator).select('name').lean(),
    ]);

    aiResult = await draftWithAI({
      creatorName: creator?.name,
      threadMessages: thread.slice(-30),
      templates: activeTemplates,
      brand: config.amazon.brandName,
      stage: classification.intent,
      facts: classification.extracted,
    });
  }

  const draftBody = manualBody || aiResult?.draft || template?.content || FALLBACK_REPLY;
  const now = new Date();

  message.draft = {
    body: draftBody,
    templateId: template?._id ?? message.draft?.templateId,
    source: manualBody ? 'manual' : aiResult ? 'ai' : 'template',
    intent: classification.intent,
    requiresManualReview: manualBody ? false : aiResult ? false : Boolean(classification.requiresManualReview),
    reviewReason: manualBody ? undefined : classification.reason,
    createdBy: message.draft?.createdBy ?? req?.user?._id,
    editedBy: manualBody ? req?.user?._id : message.draft?.editedBy,
    createdAt: message.draft?.createdAt ?? now,
    updatedAt: now,
  };
  message.status = payload.submitForApproval ? 'awaiting_approval' : 'draft_ready';
  message.processedAt = message.processedAt ?? now;

  await message.save();
  await clearSupersededDrafts(message.conversation, message._id);

  if (template) {
    await ReplyTemplate.updateOne({ _id: template._id }, { $inc: { usageCount: 1 } });
  }

  await recordActivity({
    action: message.draft?.source === 'manual' ? ACTIVITY_ACTIONS.MESSAGE_EDITED : ACTIVITY_ACTIONS.MESSAGE_DRAFTED,
    entity: { type: 'message', id: message._id },
    summary: `Reply draft prepared for ${(await Creator.findById(message.creator).select('name'))?.name ?? 'creator'}`,
    metadata: { template: template?.name, requiresManualReview: message.draft.requiresManualReview },
    req,
  });

  return message.toJSON();
}

export async function approveMessage(id, payload, req) {
  const message = await Message.findById(id);
  if (!message) throw ApiError.notFound('Message not found.');
  if (message.direction !== 'inbound') throw ApiError.conflict('Only inbound messages can be approved.');

  if (message.status === 'approved') return message.toJSON();

  if (!APPROVABLE_STATUSES.includes(message.status)) {
    throw ApiError.conflict(`A reply cannot be approved while the message is "${message.status}".`, {
      code: 'INVALID_STATUS',
    });
  }
  if (!message.draft?.body?.trim()) {
    throw ApiError.conflict('Prepare a reply draft before approving it.', { code: 'NO_DRAFT' });
  }

  message.status = 'approved';
  message.approval = {
    approvedBy: req.user?._id,
    approvedAt: new Date(),
    note: payload.note,
  };
  await message.save();

  await recordActivity({
    action: ACTIVITY_ACTIONS.MESSAGE_APPROVED,
    entity: { type: 'message', id: message._id },
    summary: 'Reply approved - awaiting delivery',
    metadata: { note: payload.note },
    req,
  });

  return message.toJSON();
}

export async function rejectMessage(id, payload, req) {
  const message = await Message.findById(id);
  if (!message) throw ApiError.notFound('Message not found.');
  if (message.direction !== 'inbound') throw ApiError.conflict('Only inbound messages can be rejected.');
  if (!REJECTABLE_STATUSES.includes(message.status)) {
    throw ApiError.conflict(`A reply cannot be rejected while the message is "${message.status}".`, {
      code: 'INVALID_STATUS',
    });
  }

  message.status = 'rejected';
  message.rejection = {
    rejectedBy: req.user?._id,
    rejectedAt: new Date(),
    reason: payload.reason,
  };
  await message.save();

  await recordActivity({
    action: ACTIVITY_ACTIONS.MESSAGE_REJECTED,
    entity: { type: 'message', id: message._id },
    summary: 'Reply rejected',
    metadata: { reason: payload.reason },
    severity: 'warning',
    req,
  });

  return message.toJSON();
}

export async function sendApprovedMessage(id, req) {
  const message = await Message.findById(id).populate('creator', 'name handle marketplace');
  if (!message) throw ApiError.notFound('Message not found.');
  if (message.direction !== 'inbound') throw ApiError.conflict('Only inbound messages can be replied to.');

  if (message.status === 'sent') {
    throw ApiError.conflict('This reply has already been sent.', { code: 'ALREADY_SENT' });
  }
  if (message.status !== 'approved' && message.status !== 'failed') {
    throw ApiError.conflict('Approve the reply before sending it.', { code: 'NOT_APPROVED' });
  }
  if (!message.draft?.body?.trim()) {
    throw ApiError.conflict('There is no reply body to send.', { code: 'NO_DRAFT' });
  }

  const adapter = getAmazonAdapter();
  const conversation = await Conversation.findById(message.conversation).lean();

  try {
    const result = await adapter.sendMessage({
      body: message.draft.body,
      creatorId: message.creator?._id,
      creatorName: message.creator?.name,
      messageId: message._id,
      marketplace: message.marketplace,
      threadId: conversation?._id ? String(conversation._id) : undefined,
      threadUrl: conversation?.threadUrl,
    });

    const now = result.deliveredAt ?? new Date();

    const outbound = await Message.create({
      conversation: message.conversation,
      creator: message.creator?._id ?? message.creator,
      direction: 'outbound',
      body: message.draft.body,
      marketplace: message.marketplace,
      externalId: result.externalId,
      dedupeKey: `outbound:${message._id}`,
      status: 'sent',
      occurredAt: now,
      sentAt: now,
      inReplyTo: message._id,
      adapter: adapter.mode,
      classification: { intent: 'reply', matchedRule: 'seller_approved', confidence: 1 },
    });

    message.status = 'sent';
    message.sentAt = now;
    message.sendError = undefined;
    await message.save();

    await Promise.all([
      Conversation.updateOne(
        { _id: message.conversation },
        {
          $set: {
            lastMessageAt: now,
            lastMessagePreview: message.draft.body.slice(0, 160),
            unreadCount: 0,
          },
          $inc: { messageCount: 1 },
        },
      ),
      Creator.updateOne(
        { _id: message.creator?._id ?? message.creator },
        { $inc: { 'metrics.messagesOut': 1 }, $set: { lastActivityAt: now } },
      ),
    ]);

    await recordActivity({
      action: ACTIVITY_ACTIONS.MESSAGE_SENT,
      entity: { type: 'message', id: message._id },
      summary: `Reply sent to ${message.creator?.name ?? 'creator'} through the ${adapter.mode} adapter`,
      metadata: { externalId: result.externalId, simulated: adapter.isMock },
      req,
    });

    return { message: message.toJSON(), outbound: outbound.toJSON(), simulated: adapter.isMock };
  } catch (error) {
    message.status = 'failed';
    message.sendError = {
      code: error.code ?? 'ADAPTER_ERROR',
      message: error.message,
      at: new Date(),
    };
    await message.save();

    await recordActivity({
      action: ACTIVITY_ACTIONS.MESSAGE_SEND_FAILED,
      entity: { type: 'message', id: message._id },
      summary: `Reply delivery failed: ${error.message}`,
      severity: 'warning',
      metadata: { code: error.code },
      req,
    });

    throw new ApiError(502, `The reply was not delivered: ${error.message}`, {
      code: 'SEND_FAILED',
    });
  }
}
