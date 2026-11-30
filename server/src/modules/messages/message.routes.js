import { Router } from 'express';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireRole } from '../../middleware/requireRole.js';
import { validate } from '../../middleware/validate.js';
import {
  approve,
  approveSchema,
  detail,
  draft,
  draftSchema,
  list,
  reject,
  rejectSchema,
  send,
} from './message.controller.js';

const router = Router();

router.use(requireAuth);

router.get('/', list);
router.get('/:id', detail);
router.post('/:id/draft', requireRole('manager'), validate(draftSchema), draft);
router.post('/:id/approve', requireRole('manager'), validate(approveSchema), approve);
router.post('/:id/reject', requireRole('manager'), validate(rejectSchema), reject);
router.post('/:id/send', requireRole('manager'), send);

export default router;
