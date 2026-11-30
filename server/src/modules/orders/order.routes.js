import { Router } from 'express';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireRole } from '../../middleware/requireRole.js';
import { validate } from '../../middleware/validate.js';
import { approve, approveSchema, detail, execute, list, record, recordSchema, statusSchema, updateStatus } from './order.controller.js';

const router = Router();

router.use(requireAuth);

router.get('/', list);
router.get('/:id', detail);
router.post('/:id/approve', requireRole('manager'), validate(approveSchema), approve);
router.post('/:id/execute', requireRole('manager'), execute);
router.post('/:id/record', requireRole('manager'), validate(recordSchema), record);
router.post('/:id/status', requireRole('manager'), validate(statusSchema), updateStatus);

export default router;
