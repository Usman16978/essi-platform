import { Router } from 'express';
import { requireAuth } from '../../middleware/requireAuth.js';
import { conversation } from '../messages/message.controller.js';

const router = Router();

router.use(requireAuth);
router.get('/:creatorId', conversation);

export default router;
