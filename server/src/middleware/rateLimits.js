import rateLimit from 'express-rate-limit';
import { config } from '../config/env.js';

const message = { error: { message: 'Too many requests. Please wait a moment and try again.', code: 'RATE_LIMITED' } };

/** Broad protection for the whole API surface. */
export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 1_000,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message,
  skip: () => config.isTest,
});

/** Tighter limit on credential endpoints to slow down guessing. */
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skipSuccessfulRequests: false,
  message,
  skip: () => config.isTest,
});

/** Limits expensive Amazon-backed operations. */
export const integrationLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message,
  skip: () => config.isTest,
});
