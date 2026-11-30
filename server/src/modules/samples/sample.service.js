import {
  Conversation,
  Creator,
  Message,
  Product,
  SampleOrder,
  SampleRequest,
} from '../../db/models/index.js';
import { ApiError } from '../../utils/ApiError.js';
import { containsPattern } from '../../utils/text.js';
import { paginationMeta, parsePagination } from '../../utils/pagination.js';
import { ACTIVITY_ACTIONS, OPEN_SAMPLE_STATUSES } from '../../domain/constants.js';
import { hasCompleteAddress } from '../../utils/address.js';
import { recordActivity } from '../activity/activity.service.js';
import { prepareSampleOrder } from '../orders/order.service.js';

const APPROVABLE_SAMPLE_STATUSES = ['requested', 'awaiting_inventory_check', 'in_stock', 'awaiting_approval'];
const REJECTABLE_SAMPLE_STATUSES = [...APPROVABLE_SAMPLE_STATUSES, 'approved', 'order_pending'];

export async function listSamples(query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const filter = {};

  if (query.status) filter.status = { $in: String(query.status).split(',').filter(Boolean) };
  if (query.marketplace) filter.marketplace = query.marketplace;
  if (query.creator) filter.creator = query.creator;
  if (query.open === 'true') filter.isOpen = true;

  if (query.search) {
    const pattern = containsPattern(String(query.search));
    filter.$or = [{ productName: pattern }, { asin: pattern }, { sku: pattern }];
  }

  const [items, total, openCount] = await Promise.all([
    SampleRequest.find(filter)
      .sort({ requestedAt: -1 })
      .skip(skip)
      .limit(limit)
      .select('creator asin sku productName marketplace quantity shippingAddress status inventory requestedAt order')
      .populate('creator', 'name handle marketplace')
      .lean(),
    SampleRequest.countDocuments(filter),
    SampleRequest.countDocuments({ isOpen: true, status: { $in: OPEN_SAMPLE_STATUSES } }),
  ]);

  return { items, openCount, pagination: paginationMeta(total, page, limit) };
}

export async function getSample(id) {
  const sample = await SampleRequest.findById(id)
    .populate('creator', 'name handle email marketplace')
    .populate('conversation')
    .populate('message', 'body status occurredAt')
    .lean();
  if (!sample) throw ApiError.notFound('Sample request not found.');

  const [order, product] = await Promise.all([
    sample.order ? SampleOrder.findById(sample.order).lean() : null,
    Product.findOne({ asin: sample.asin, marketplace: sample.marketplace }).lean(),
  ]);

  return { sample, order, product };
}

async function resolveInventory(asin, marketplace) {
  const product = await Product.findOne({ asin, marketplace }).lean();

  if (!product) {
    return {
      product: null,
      inventory: { available: undefined, quantity: undefined, source: 'mock', checkedAt: new Date() },
      status: 'awaiting_inventory_check',
    };
  }

  const available = (product.inventory?.available ?? 0) > 0;

  return {
    product,
    inventory: {
      available,
      quantity: product.inventory?.available ?? 0,
      source: product.inventory?.source ?? 'mock',
      checkedAt: new Date(),
    },
    status: available ? 'in_stock' : 'out_of_stock',
  };
}

export async function createSample(payload, req) {
  const creator = await Creator.findById(payload.creatorId);
  if (!creator) throw ApiError.notFound('Creator not found.');

  const asin = String(payload.asin).trim().toUpperCase();
  const { product, inventory, status } = await resolveInventory(asin, creator.marketplace);

  const conversation = payload.conversationId
    ? { _id: payload.conversationId }
    : await Conversation.findOne({ creator: creator._id }).select('_id').lean();

  const existingOpen = await SampleRequest.findOne({ creator: creator._id, asin, isOpen: true }).lean();
  if (existingOpen) {
    throw ApiError.conflict('An open sample request already exists for this creator and ASIN.', {
      code: 'DUPLICATE_SAMPLE_REQUEST',
    });
  }

  const sample = await SampleRequest.create({
    creator: creator._id,
    conversation: conversation?._id,
    message: payload.messageId,
    asin,
    sku: payload.sku ?? product?.sku,
    productName: payload.productName ?? product?.name,
    marketplace: creator.marketplace,
    quantity: payload.quantity ?? 1,
    shippingAddress: payload.shippingAddress,
    status,
    isOpen: true,
    inventory,
    source: payload.source ?? 'manual',
    notes: payload.notes,
    requestedAt: new Date(),
  });

  await Creator.updateOne(
    { _id: creator._id },
    { $inc: { 'metrics.samplesRequested': 1 }, $set: { lastActivityAt: new Date() } },
  );

  await recordActivity({
    action: ACTIVITY_ACTIONS.SAMPLE_CREATED,
    entity: { type: 'sample', id: sample._id },
    summary: `Sample requested by ${creator.name} for ${asin}`,
    metadata: { available: inventory.available, quantity: inventory.quantity },
    req,
  });

  return sample.toJSON();
}

export async function checkInventory(id, req) {
  const sample = await SampleRequest.findById(id);
  if (!sample) throw ApiError.notFound('Sample request not found.');
  if (!sample.isOpen) {
    throw ApiError.conflict('This sample request is already closed.', { code: 'SAMPLE_CLOSED' });
  }

  const { product, inventory, status } = await resolveInventory(sample.asin, sample.marketplace);

  sample.inventory = inventory;
  sample.status = status;
  if (product) {
    sample.sku = sample.sku ?? product.sku;
    sample.productName = sample.productName ?? product.name;
  }
  await sample.save();

  await recordActivity({
    action: ACTIVITY_ACTIONS.SAMPLE_INVENTORY_CHECKED,
    entity: { type: 'sample', id: sample._id },
    summary: `Inventory checked for ${sample.asin}: ${status.replaceAll('_', ' ')}`,
    metadata: { available: inventory.available, quantity: inventory.quantity },
    req,
  });

  return sample.toJSON();
}

export async function approveSample(id, payload, req) {
  const sample = await SampleRequest.findById(id);
  if (!sample) throw ApiError.notFound('Sample request not found.');

  if (sample.status === 'rejected') {
    throw ApiError.conflict('This sample request was rejected.', { code: 'SAMPLE_REJECTED' });
  }
  if (sample.order) {
    throw ApiError.conflict('An order has already been prepared for this request.', { code: 'ORDER_EXISTS' });
  }

  if (!APPROVABLE_SAMPLE_STATUSES.includes(sample.status)) {
    throw ApiError.conflict(`This request cannot be approved while it is "${sample.status}".`, {
      code: sample.status === 'out_of_stock' ? 'OUT_OF_STOCK' : 'INVALID_STATUS',
    });
  }
  if (sample.inventory?.available === false) {
    throw ApiError.conflict('This product is out of stock. Restock it or reject the request.', {
      code: 'OUT_OF_STOCK',
    });
  }
  if (!hasCompleteAddress(sample.shippingAddress)) {
    throw ApiError.conflict('A complete shipping address is required before approving.', {
      code: 'ADDRESS_INCOMPLETE',
    });
  }

  sample.status = 'approved';
  sample.approval = { approvedBy: req.user?._id, approvedAt: new Date(), note: payload.note };
  await sample.save();

  const order = await prepareSampleOrder(sample, req);

  await recordActivity({
    action: ACTIVITY_ACTIONS.SAMPLE_APPROVED,
    entity: { type: 'sample', id: sample._id },
    summary: `Sample approved for ${sample.asin}`,
    metadata: { orderId: String(order._id) },
    req,
  });

  return { sample: sample.toJSON(), order: order.toJSON ? order.toJSON() : order };
}

export async function rejectSample(id, payload, req) {
  const sample = await SampleRequest.findById(id);
  if (!sample) throw ApiError.notFound('Sample request not found.');
  if (!REJECTABLE_SAMPLE_STATUSES.includes(sample.status)) {
    throw ApiError.conflict(`This request cannot be rejected while it is "${sample.status}".`, {
      code: 'INVALID_STATUS',
    });
  }

  sample.status = 'rejected';
  sample.isOpen = false;
  sample.rejection = { rejectedBy: req.user?._id, rejectedAt: new Date(), reason: payload.reason };
  await sample.save();

  await recordActivity({
    action: ACTIVITY_ACTIONS.SAMPLE_REJECTED,
    entity: { type: 'sample', id: sample._id },
    summary: `Sample rejected for ${sample.asin}`,
    metadata: { reason: payload.reason },
    severity: 'warning',
    req,
  });

  return sample.toJSON();
}

/** Marks the originating message as handled once a sample is decided. */
export async function linkSampleToMessage(sampleId) {
  const sample = await SampleRequest.findById(sampleId).select('message').lean();
  if (!sample?.message) return;
  await Message.updateOne(
    { _id: sample.message, status: { $in: ['new', 'processing', 'draft_ready', 'awaiting_approval'] } },
    { $set: { processedAt: new Date() } },
  );
}
