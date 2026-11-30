import { Router } from 'express';
import { requireAuth } from '../../middleware/requireAuth.js';
import { validate } from '../../middleware/validate.js';
import { authLimiter } from '../../middleware/rateLimits.js';
import { login, loginSchema, logout, me, registerSchema, signup } from './auth.controller.js';

const router = Router();

router.post('/login', authLimiter, validate(loginSchema), login);
router.post('/register', authLimiter, validate(registerSchema), signup);
router.post('/logout', logout);
router.get('/me', requireAuth, me);

export default router;
