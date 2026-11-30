import { Router } from 'express';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireRole } from '../../middleware/requireRole.js';
import { validate } from '../../middleware/validate.js';
import {
  approve,
  approveSchema,
  create,
  createSchema,
  detail,
  list,
  recheckInventory,
  reject,
  rejectSchema,
} from './sample.controller.js';

const router = Router();

router.use(requireAuth);

router.get('/', list);
router.get('/:id', detail);
router.post('/', requireRole('manager'), validate(createSchema), create);
router.post('/:id/approve', requireRole('manager'), validate(approveSchema), approve);
router.post('/:id/reject', requireRole('manager'), validate(rejectSchema), reject);
router.post('/:id/check-inventory', requireRole('manager'), recheckInventory);

export default router;
