import { Router } from 'express';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireRole } from '../../middleware/requireRole.js';
import { validate } from '../../middleware/validate.js';
import { create, createSchema, detail, list, update, updateSchema } from './creator.controller.js';

const router = Router();

router.use(requireAuth);

router.get('/', list);
router.post('/', requireRole('manager'), validate(createSchema), create);
router.get('/:id', detail);
router.put('/:id', requireRole('manager'), validate(updateSchema), update);

export default router;
