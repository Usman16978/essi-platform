import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';
import { User } from '../db/models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

/**
 * Verifies the session JWT (httpOnly cookie or Bearer token) and loads the
 * acting user. Disabled users lose access immediately.
 */
export const requireAuth = asyncHandler(async (req, _res, next) => {
  const cookieToken = req.cookies?.[config.auth.cookieName];
  const header = req.headers.authorization ?? '';
  const bearerToken = header.startsWith('Bearer ') ? header.slice(7) : null;
  const token = cookieToken || bearerToken;

  if (!token) {
    throw ApiError.unauthorized('Please sign in to continue.', { code: 'NO_SESSION' });
  }

  let payload;
  try {
    payload = jwt.verify(token, config.auth.jwtSecret, { issuer: 'acc-automation-platform' });
  } catch (error) {
    const expired = error.name === 'TokenExpiredError';
    throw ApiError.unauthorized(
      expired ? 'Your session has expired. Please sign in again.' : 'Your session is not valid.',
      { code: expired ? 'SESSION_EXPIRED' : 'INVALID_SESSION' },
    );
  }

  const user = await User.findById(payload.sub).select('name email role status lastLoginAt createdAt');

  // Self-healing: if the database was reset (in-memory dev DB), the token's id
  // no longer exists but the same email should keep the session alive.
  const resolved =
    user ?? (payload.email ? await User.findOne({ email: payload.email }).select('name email role status lastLoginAt createdAt') : null);

  if (!resolved || resolved.status !== 'active') {
    throw ApiError.unauthorized('This account is no longer active.', { code: 'ACCOUNT_INACTIVE' });
  }

  req.user = resolved;
  req.auth = { token, payload };
  next();
});
