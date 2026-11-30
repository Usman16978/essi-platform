import { Router } from 'express';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireRole } from '../../middleware/requireRole.js';
import { validate } from '../../middleware/validate.js';
import { create, createSchema, list, remove, update, updateSchema } from './template.controller.js';

const router = Router();

router.use(requireAuth);

router.get('/', list);
router.post('/', requireRole('manager'), validate(createSchema), create);
router.put('/:id', requireRole('manager'), validate(updateSchema), update);
router.delete('/:id', requireRole('owner'), remove);

export default router;
