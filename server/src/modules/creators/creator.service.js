import { Conversation, Creator, Message, SampleOrder, SampleRequest } from '../../db/models/index.js';
import { ApiError } from '../../utils/ApiError.js';
import { containsPattern, normalizeEmail } from '../../utils/text.js';
import { paginationMeta, parsePagination } from '../../utils/pagination.js';
import { ACTIVITY_ACTIONS } from '../../domain/constants.js';
import { recordActivity } from '../activity/activity.service.js';

export async function listCreators(query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const filter = {};

  if (query.status) filter.status = query.status;
  if (query.marketplace) filter.marketplace = query.marketplace;

  if (query.search) {
    const pattern = containsPattern(String(query.search));
    filter.$or = [{ name: pattern }, { handle: pattern }, { email: pattern }];
  }

  const sort = query.sort === 'name' ? { name: 1 } : { lastActivityAt: -1, createdAt: -1 };

  const [items, total] = await Promise.all([
    Creator.find(filter).sort(sort).skip(skip).limit(limit).lean(),
    Creator.countDocuments(filter),
  ]);

  const conversations = await Conversation.find({ creator: { $in: items.map((item) => item._id) } })
    .select('creator stage unreadCount lastMessageAt lastMessagePreview')
    .lean();

  const byCreator = new Map(conversations.map((conversation) => [String(conversation.creator), conversation]));

  return {
    items: items.map((item) => ({ ...item, conversation: byCreator.get(String(item._id)) ?? null })),
    pagination: paginationMeta(total, page, limit),
  };
}

export async function getCreator(id) {
  const creator = await Creator.findById(id).lean();
  if (!creator) throw ApiError.notFound('Creator not found.');

  const [conversation, messages, samples, orders] = await Promise.all([
    Conversation.findOne({ creator: creator._id }).lean(),
    messagesForCreator(creator._id),
    SampleRequest.find({ creator: creator._id }).sort({ requestedAt: -1 }).limit(20).lean(),
    SampleOrder.find({ creator: creator._id }).sort({ createdAt: -1 }).limit(20).lean(),
  ]);

  return { creator, conversation, messages, samples, orders };
}

async function messagesForCreator(creatorId) {
  return Message.find({ creator: creatorId })
    .sort({ occurredAt: 1, createdAt: 1 })
    .limit(200)
    .select('direction body status occurredAt draft classification sentAt sendError')
    .lean();
}

export async function createCreator(payload, req) {
  const email = payload.email ? normalizeEmail(payload.email) : undefined;

  if (payload.externalId) {
    const duplicate = await Creator.findOne({
      marketplace: payload.marketplace,
      externalId: payload.externalId,
    }).lean();
    if (duplicate) {
      throw ApiError.conflict('A creator with this Amazon identifier already exists.', {
        code: 'DUPLICATE_CREATOR',
      });
    }
  }

  if (email) {
    const duplicate = await Creator.findOne({ email }).lean();
    if (duplicate) {
      throw ApiError.conflict('A creator with this email address already exists.', {
        code: 'DUPLICATE_CREATOR',
      });
    }
  }

  if (payload.handle) {
    const duplicate = await Creator.findOne({
      marketplace: payload.marketplace,
      handle: payload.handle,
    }).lean();
    if (duplicate) {
      throw ApiError.conflict('A creator with this handle already exists in that marketplace.', {
        code: 'DUPLICATE_CREATOR',
      });
    }
  }

  const creator = await Creator.create({
    name: payload.name,
    externalId: payload.externalId,
    handle: payload.handle,
    email,
    marketplace: payload.marketplace ?? 'US',
    status: payload.status ?? 'new',
    tags: payload.tags ?? [],
    notes: payload.notes,
    profileUrl: payload.profileUrl,
    lastActivityAt: new Date(),
    firstContactAt: new Date(),
  });

  await recordActivity({
    action: ACTIVITY_ACTIONS.CREATOR_UPDATED,
    entity: { type: 'creator', id: creator._id },
    summary: `Creator ${creator.name} created manually`,
    req,
  });

  return creator.toJSON();
}

export async function updateCreator(id, payload, req) {
  const creator = await Creator.findById(id);
  if (!creator) throw ApiError.notFound('Creator not found.');

  const before = { name: creator.name, status: creator.status, notes: creator.notes };

  for (const field of ['name', 'handle', 'email', 'marketplace', 'status', 'tags', 'notes', 'profileUrl']) {
    if (payload[field] !== undefined) {
      creator[field] = field === 'email' && payload.email ? normalizeEmail(payload.email) : payload[field];
    }
  }

  if (payload.externalId !== undefined && payload.externalId) {
    creator.externalId = payload.externalId;
  }

  await creator.save();

  await recordActivity({
    action: ACTIVITY_ACTIONS.CREATOR_UPDATED,
    entity: { type: 'creator', id: creator._id },
    summary: `Creator ${creator.name} updated`,
    metadata: { before, after: { name: creator.name, status: creator.status, notes: creator.notes } },
    req,
  });

  return creator.toJSON();
}

/**
 * Removes a creator together with the conversation history. Being able to clear
 * old threads is a user decision; nothing is deleted automatically.
 */
export async function deleteCreator(id, req) {
  const creator = await Creator.findById(id);
  if (!creator) throw ApiError.notFound('Creator not found.');

  const conversation = await Conversation.findOne({ creator: creator._id }).lean();
  const messageCount = conversation ? await Message.countDocuments({ conversation: conversation._id }) : 0;

  if (conversation) {
    await Message.deleteMany({ conversation: conversation._id });
    await Conversation.deleteOne({ _id: conversation._id });
  }

  await SampleRequest.deleteMany({ creator: creator._id });
  await SampleOrder.deleteMany({ creator: creator._id });
  await Creator.deleteOne({ _id: creator._id });

  await recordActivity({
    action: ACTIVITY_ACTIONS.CREATOR_UPDATED,
    entity: { type: 'creator', id: creator._id },
    summary: `Creator ${creator.name} deleted with ${messageCount} message(s)`,
    severity: 'warning',
    metadata: { messageCount },
    req,
  });

  return { deleted: true, messages: messageCount };
}