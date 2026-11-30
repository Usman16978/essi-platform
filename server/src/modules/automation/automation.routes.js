import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireRole } from '../../middleware/requireRole.js';
import { integrationLimiter } from '../../middleware/rateLimits.js';
import { getAutomationState, runAutomationPass } from './automation.service.js';
import { getSchedulerState } from './scheduler.js';

const router = Router();

router.use(requireAuth);

router.get(
  '/status',
  asyncHandler(async (_req, res) => {
    res.json({ data: { ...getAutomationState(), scheduler: getSchedulerState() } });
  }),
);

router.post(
  '/run',
  requireRole('manager'),
  integrationLimiter,
  asyncHandler(async (req, res) => {
    const result = await runAutomationPass({ trigger: 'manual' });
    res.json({ data: result });
  }),
);

export default router;
