import { config } from '../../config/env.js';
import { Creator, SampleOrder, SampleRequest } from '../../db/models/index.js';
import { ApiError } from '../../utils/ApiError.js';
import { hasCompleteAddress } from '../../utils/address.js';
import { containsPattern } from '../../utils/text.js';
import { paginationMeta, parsePagination } from '../../utils/pagination.js';
import { ACTIVITY_ACTIONS, FULFILLED_ORDER_STATUSES } from '../../domain/constants.js';
import { recordActivity } from '../activity/activity.service.js';
import { getAmazonAdapter } from '../amazon/adapter.factory.js';

const EXECUTABLE_STATUSES = ['approved', 'failed'];

export async function listOrders(query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const filter = {};

  if (query.status) filter.status = { $in: String(query.status).split(',').filter(Boolean) };
  if (query.creator) filter.creator = query.creator;

  if (query.search) {
    const pattern = containsPattern(String(query.search));
    filter.$or = [{ orderReference: pattern }, { asin: pattern }, { productName: pattern }];
  }

  const [items, total, orderedCount] = await Promise.all([
    SampleOrder.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .select('creator asin sku productName status orderReference createdAt executedAt isMock adapterMode error attempts quantity')
      .populate('creator', 'name handle marketplace')
      .lean(),
    SampleOrder.countDocuments(filter),
    SampleOrder.countDocuments({ status: { $in: FULFILLED_ORDER_STATUSES } }),
  ]);

  return { items, orderedCount, pagination: paginationMeta(total, page, limit) };
}

export async function getOrder(id) {
  const order = await SampleOrder.findById(id)
    .populate('creator', 'name handle email marketplace')
    .lean();
  if (!order) throw ApiError.notFound('Sample order not found.');

  const sample = await SampleRequest.findById(order.sampleRequest).lean();
  return { order, sample };
}

/**
 * Creates the pending order for an approved sample request. One order per
 * request is enforced by a unique index, and the operation is idempotent.
 */
export async function prepareSampleOrder(sample, req) {
  const existing = await SampleOrder.findOne({ sampleRequest: sample._id });
  if (existing) return existing;

  const order = await SampleOrder.create({
    sampleRequest: sample._id,
    creator: sample.creator,
    asin: sample.asin,
    sku: sample.sku,
    productName: sample.productName,
    quantity: sample.quantity ?? 1,
    marketplace: sample.marketplace,
    shippingAddress: sample.shippingAddress,
    status: 'awaiting_approval',
    idempotencyKey: `sample:${sample._id}`,
    isMock: config.amazon.adapter === 'mock',
    adapterMode: config.amazon.adapter === 'mock' ? 'mock' : config.amazon.adapter,
    timeline: [
      {
        status: 'awaiting_approval',
        at: new Date(),
        note: 'Prepared from an approved sample request.',
        actor: req?.user?._id,
      },
    ],
  });

  sample.order = order._id;
  sample.status = 'order_pending';
  await sample.save();

  await recordActivity({
    action: ACTIVITY_ACTIONS.ORDER_PREPARED,
    entity: { type: 'sample_order', id: order._id },
    summary: `Sample order prepared for ${sample.asin}`,
    metadata: { sampleRequest: String(sample._id) },
    req,
  });

  return order;
}

export async function approveOrder(id, payload, req) {
  const order = await SampleOrder.findById(id);
  if (!order) throw ApiError.notFound('Sample order not found.');

  if (order.status === 'approved') return order.toJSON();
  if (order.status !== 'awaiting_approval') {
    throw ApiError.conflict(`This order cannot be approved while it is "${order.status}".`, {
      code: 'INVALID_STATUS',
    });
  }
  if (!hasCompleteAddress(order.shippingAddress)) {
    throw ApiError.conflict('The shipping address is incomplete.', { code: 'ADDRESS_INCOMPLETE' });
  }

  order.status = 'approved';
  order.approvedBy = req.user?._id;
  order.approvedAt = new Date();
  order.timeline.push({
    status: 'approved',
    at: new Date(),
    note: payload.note ?? 'Order approved by seller.',
    actor: req.user?._id,
  });
  await order.save();

  await recordActivity({
    action: ACTIVITY_ACTIONS.ORDER_APPROVED,
    entity: { type: 'sample_order', id: order._id },
    summary: `Sample order approved for ${order.asin}`,
    req,
  });

  return order.toJSON();
}

export async function executeOrder(id, req) {
  const order = await SampleOrder.findById(id).populate('creator', 'name');
  if (!order) throw ApiError.notFound('Sample order not found.');

  if (FULFILLED_ORDER_STATUSES.includes(order.status)) {
    throw ApiError.conflict('This order has already been submitted.', { code: 'ALREADY_EXECUTED' });
  }
  if (!EXECUTABLE_STATUSES.includes(order.status)) {
    throw ApiError.conflict('Approve this order before submitting it.', { code: 'NOT_APPROVED' });
  }

  const sample = await SampleRequest.findById(order.sampleRequest);
  if (!sample) throw ApiError.notFound('Linked sample request not found.');
  if (!hasCompleteAddress(order.shippingAddress)) {
    throw ApiError.conflict('The shipping address is incomplete.', { code: 'ADDRESS_INCOMPLETE' });
  }

  const adapter = getAmazonAdapter();
  const now = new Date();

  if (!(adapter.capabilities ?? []).includes('sample_orders')) {
    throw ApiError.conflict(
      'Live sample ordering is not enabled for the current adapter. Place the order in Seller Central and record its reference instead.',
      { code: 'ORDERING_UNAVAILABLE' },
    );
  }

  try {
    const result = await adapter.placeSampleOrder({
      asin: order.asin,
      sku: order.sku,
      quantity: order.quantity,
      marketplace: order.marketplace,
      shippingAddress: order.shippingAddress,
      idempotencyKey: order.idempotencyKey,
    });

    order.status = 'ordered';
    order.orderReference = result.orderReference;
    order.externalOrderId = result.externalOrderId;
    order.executedBy = req.user?._id;
    order.executedAt = now;
    order.attempts += 1;
    order.lastAttemptAt = now;
    order.isMock = adapter.isMock;
    order.adapterMode = adapter.mode;
    order.error = undefined;
    order.timeline.push({
      status: 'ordered',
      at: now,
      note: result.detail ?? 'Order submitted through the Amazon adapter.',
      actor: req.user?._id,
    });
    await order.save();

    sample.status = 'ordered';
    sample.isOpen = false;
    await sample.save();

    await Creator.updateOne(
      { _id: order.creator?._id ?? order.creator },
      {
        $inc: { 'metrics.samplesOrdered': 1 },
        $set: { lastActivityAt: now, status: 'sampled' },
      },
    );

    await recordActivity({
      action: ACTIVITY_ACTIONS.ORDER_EXECUTED,
      entity: { type: 'sample_order', id: order._id },
      summary: `Sample order ${result.orderReference} submitted for ${order.asin}`,
      metadata: { simulated: adapter.isMock, reference: result.orderReference },
      req,
    });

    return { order: order.toJSON(), simulated: adapter.isMock };
  } catch (error) {
    order.status = 'failed';
    order.attempts += 1;
    order.lastAttemptAt = now;
    order.error = {
      code: error.code ?? 'ADAPTER_ERROR',
      message: error.message,
      at: now,
    };
    order.timeline.push({ status: 'failed', at: now, note: error.message, actor: req.user?._id });
    await order.save();

    sample.status = 'failed';
    await sample.save();

    await recordActivity({
      action: ACTIVITY_ACTIONS.ORDER_FAILED,
      entity: { type: 'sample_order', id: order._id },
      summary: `Sample order failed: ${error.message}`,
      severity: 'critical',
      metadata: { code: error.code },
      req,
    });

    throw new ApiError(502, `The order was not accepted: ${error.message}`, { code: 'ORDER_FAILED' });
  }
}

/**
 * Records a sample order that the seller placed by hand in Seller Central.
 * This is the safe default while live ordering is disabled: the platform still
 * tracks the order, its reference and the creator's status.
 */
export async function recordManualOrder(id, payload, req) {
  const order = await SampleOrder.findById(id);
  if (!order) throw ApiError.notFound('Sample order not found.');

  if (FULFILLED_ORDER_STATUSES.includes(order.status)) {
    throw ApiError.conflict('This order already has a reference.', { code: 'ALREADY_EXECUTED' });
  }
  if (!['awaiting_approval', 'approved', 'failed'].includes(order.status)) {
    throw ApiError.conflict(`An order in "${order.status}" cannot be recorded as placed.`, {
      code: 'INVALID_STATUS',
    });
  }

  const sample = await SampleRequest.findById(order.sampleRequest);
  if (!sample) throw ApiError.notFound('Linked sample request not found.');

  const now = new Date();
  order.status = 'ordered';
  order.orderReference = payload.orderReference;
  order.externalOrderId = payload.externalOrderId;
  order.executedBy = req.user?._id;
  order.executedAt = now;
  order.isMock = false;
  order.adapterMode = 'manual';
  order.error = undefined;
  order.timeline.push({
    status: 'ordered',
    at: now,
    note: payload.note ?? 'Placed manually in Seller Central and recorded here.',
    actor: req.user?._id,
  });
  await order.save();

  sample.status = 'ordered';
  sample.isOpen = false;
  await sample.save();

  await Creator.updateOne(
    { _id: order.creator },
    { $inc: { 'metrics.samplesOrdered': 1 }, $set: { lastActivityAt: now, status: 'sampled' } },
  );

  await recordActivity({
    action: ACTIVITY_ACTIONS.ORDER_EXECUTED,
    entity: { type: 'sample_order', id: order._id },
    summary: `Sample order ${payload.orderReference} recorded manually for ${order.asin}`,
    metadata: { manual: true, reference: payload.orderReference },
    req,
  });

  return order.toJSON();
}

const MANUAL_TRANSITIONS = {  ordered: ['shipped', 'completed', 'cancelled'],
  shipped: ['completed'],
  awaiting_approval: ['cancelled'],
  approved: ['cancelled'],
};

export async function changeOrderStatus(id, payload, req) {
  const order = await SampleOrder.findById(id);
  if (!order) throw ApiError.notFound('Sample order not found.');

  const allowed = MANUAL_TRANSITIONS[order.status] ?? [];
  if (!allowed.includes(payload.status)) {
    throw ApiError.conflict(`An order in "${order.status}" cannot move to "${payload.status}".`, {
      code: 'INVALID_TRANSITION',
    });
  }

  order.status = payload.status;
  order.timeline.push({
    status: payload.status,
    at: new Date(),
    note: payload.note ?? 'Status updated by seller.',
    actor: req.user?._id,
  });
  await order.save();

  if (['shipped', 'completed', 'cancelled'].includes(payload.status)) {
    await SampleRequest.updateOne(
      { _id: order.sampleRequest },
      { $set: { status: payload.status === 'cancelled' ? 'failed' : payload.status, isOpen: false } },
    );
  }

  await recordActivity({
    action: ACTIVITY_ACTIONS.SAMPLE_STATUS_CHANGED,
    entity: { type: 'sample_order', id: order._id },
    summary: `Order ${order.orderReference ?? order.id} marked ${payload.status}`,
    req,
  });

  return order.toJSON();
}
