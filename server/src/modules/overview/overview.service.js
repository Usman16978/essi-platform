import { config } from '../../config/env.js';
import { getSyncScheduleState } from '../automation/sync-scheduler.js';
import {
  AWAITING_APPROVAL_STATUSES,
  FULFILLED_ORDER_STATUSES,
  OPEN_SAMPLE_STATUSES,
  PENDING_REPLY_STATUSES,
} from '../../domain/constants.js';
import {
  AmazonConnection,
  Creator,
  Message,
  SampleOrder,
  SampleRequest,
} from '../../db/models/index.js';

/**
 * Single aggregated read for the overview dashboard.
 * Counts are deliberately operational (work to do), not sales analytics.
 */
export async function getOverview() {
  const now = new Date();
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);

  const [
    totalCreators,
    newCreatorsToday,
    totalInbound,
    inboundToday,
    pendingReplies,
    awaitingApproval,
    pendingSamples,
    samplesOrdered,
    recentMessages,
    recentSamples,
    recentOrders,
    connection,
  ] = await Promise.all([
    Creator.countDocuments(),
    Creator.countDocuments({ createdAt: { $gte: startOfToday } }),
    Message.countDocuments({ direction: 'inbound' }),
    Message.countDocuments({ direction: 'inbound', occurredAt: { $gte: startOfToday } }),
    Message.countDocuments({ direction: 'inbound', status: { $in: PENDING_REPLY_STATUSES } }),
    Message.countDocuments({ direction: 'inbound', status: { $in: AWAITING_APPROVAL_STATUSES } }),
    SampleRequest.countDocuments({ isOpen: true, status: { $in: OPEN_SAMPLE_STATUSES } }),
    SampleOrder.countDocuments({ status: { $in: FULFILLED_ORDER_STATUSES } }),

    Message.find({ direction: 'inbound' })
      .sort({ occurredAt: -1, createdAt: -1 })
      .limit(7)
      .select('creator status body occurredAt draft classification marketplace')
      .populate('creator', 'name marketplace')
      .lean(),

    SampleRequest.find()
      .sort({ requestedAt: -1 })
      .limit(6)
      .select('creator asin productName status requestedAt inventory')
      .populate('creator', 'name')
      .lean(),

    SampleOrder.find()
      .sort({ createdAt: -1 })
      .limit(4)
      .select('creator asin productName status orderReference createdAt isMock')
      .populate('creator', 'name')
      .lean(),

    AmazonConnection.findOne({ isActive: true }).select('marketplace mode status lastSyncAt lastError').lean(),
  ]);

  const needsAttention = recentMessages
    .filter(
      (message) =>
        message.status === 'awaiting_approval' ||
        message.draft?.requiresManualReview ||
        message.classification?.requiresManualReview,
    )
    .slice(0, 4)
    .map((message) => ({
      id: message._id,
      creator: message.creator?.name ?? 'Unknown creator',
      preview: message.body.slice(0, 120),
      status: message.status,
      occurredAt: message.occurredAt,
      reviewReason: message.draft?.reviewReason ?? message.classification?.reason,
    }));

  const syncSchedule = getSyncScheduleState();

  return {
    stats: {
      totalCreators,
      newCreatorsToday,
      totalInbound,
      inboundToday,
      pendingReplies,
      awaitingApproval,
      pendingSamples,
      samplesOrdered,
    },
    recentMessages,
    recentSamples,
    recentOrders,
    needsAttention,
    connection: connection ?? null,
    automation: {
      adapterMode: config.amazon.adapter,
      enabled: config.amazon.automationEnabled,
      pollCron: config.amazon.messagePollCron,
      isMock: config.amazon.adapter === 'mock',
      autoSync: syncSchedule.enabled,
      syncIntervalMinutes: syncSchedule.intervalMinutes,
      nextSyncAt: syncSchedule.nextRunAt,
    },
    generatedAt: now,
  };
}
