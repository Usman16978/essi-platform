import { z } from 'zod';
import jwt from 'jsonwebtoken';
import { config } from '../../config/env.js';
import { User } from '../../db/models/index.js';
import { ApiError } from '../../utils/ApiError.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { ACTIVITY_ACTIONS } from '../../domain/constants.js';
import { recordActivity } from '../activity/activity.service.js';
import { authenticate, clearSessionCookie, register, setSessionCookie } from './auth.service.js';

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
  password: z.string().min(1, 'Enter your password.').max(200),
});

export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Enter your name.').max(120),
  email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
  password: z.string().min(8, 'Use at least 8 characters.').max(200),
});

export const signup = asyncHandler(async (req, res) => {
  const { user, token } = await register({ ...req.body, req });

  setSessionCookie(res, token);
  res.status(201).json({ data: { user } });
});

export const login = asyncHandler(async (req, res) => {
  const { user, token } = await authenticate({ ...req.body, req });

  setSessionCookie(res, token);
  res.json({ data: { user } });
});

export const logout = asyncHandler(async (req, res) => {
  const token = req.cookies?.[config.auth.cookieName];

  if (token) {
    try {
      const payload = jwt.verify(token, config.auth.jwtSecret, { issuer: 'acc-automation-platform' });
      const user = await User.findById(payload.sub).select('name email');
      if (user) {
        await recordActivity({
          action: ACTIVITY_ACTIONS.AUTH_LOGOUT,
          entity: { type: 'user', id: user._id },
          summary: `${user.name} signed out`,
          req,
          actor: {
            type: 'user',
            userId: user._id,
            name: user.name,
            ip: req.ip,
            userAgent: req.get('user-agent')?.slice(0, 400),
          },
        });
      }
    } catch {
      // An expired or malformed token still gets its cookie cleared.
    }
  }

  clearSessionCookie(res);
  res.status(204).end();
});

export const me = asyncHandler(async (req, res) => {
  if (!req.user) {
    throw ApiError.unauthorized('Please sign in to continue.', { code: 'NO_SESSION' });
  }
  res.json({ data: { user: req.user.toJSON() } });
});
