import { Router } from 'express';
import { databaseState } from '../config/db.js';
import { config } from '../config/env.js';
import { requireAuth } from '../middleware/requireAuth.js';

/** Route table for /api. Feature modules are mounted here as stages land. */
import authRoutes from '../modules/auth/auth.routes.js';
import overviewRoutes from '../modules/overview/overview.routes.js';
import creatorRoutes from '../modules/creators/creator.routes.js';
import templateRoutes from '../modules/templates/template.routes.js';
import messageRoutes from '../modules/messages/message.routes.js';
import conversationRoutes from '../modules/messages/conversation.routes.js';
import sampleRoutes from '../modules/samples/sample.routes.js';
import orderRoutes from '../modules/orders/order.routes.js';
import amazonRoutes from '../modules/amazon/amazon.routes.js';
import automationRoutes from '../modules/automation/automation.routes.js';

const router = Router();

router.get('/health', (_req, res) => {
  res.json({
    data: {
      status: 'ok',
      environment: config.env,
      database: databaseState(),
      adapter: config.amazon.adapter,
      automationEnabled: config.amazon.automationEnabled,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    },
  });
});

router.use('/auth', authRoutes);
router.use('/overview', requireAuth, overviewRoutes);
router.use('/creators', creatorRoutes);
router.use('/templates', templateRoutes);
router.use('/messages', messageRoutes);
router.use('/conversations', conversationRoutes);
router.use('/samples', sampleRoutes);
router.use('/sample-orders', orderRoutes);
router.use('/amazon', amazonRoutes);
router.use('/automation', automationRoutes);

export default router;
