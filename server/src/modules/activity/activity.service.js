import { ActivityLog } from '../../db/models/index.js';
import { logger } from '../../config/logger.js';

/**
 * Central audit trail writer. Never throws into the caller: a failed audit write
 * must not break the seller-facing action, but it is logged loudly.
 */
export async function recordActivity({
  action,
  entity,
  summary,
  metadata,
  severity = 'info',
  req,
  actor,
} = {}) {
  const resolvedActor =
    actor ??
    (req?.user
      ? {
          type: 'user',
          userId: req.user.id ?? req.user._id,
          name: req.user.name,
          ip: req.ip,
          userAgent: req.get?.('user-agent')?.slice(0, 400),
        }
      : { type: 'system', name: 'system' });

  try {
    const entry = await ActivityLog.create({
      actor: resolvedActor,
      action,
      entity: entity ?? {},
      summary,
      severity,
      metadata,
    });
    logger.debug(`activity: ${action}`, { entity: entity?.type, id: entity?.id?.toString?.() });
    return entry;
  } catch (error) {
    logger.error('Failed to write activity log', { action, error });
    return null;
  }
}
