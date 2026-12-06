import jwt from 'jsonwebtoken';
import { config } from '../../config/env.js';
import { User } from '../../db/models/index.js';
import { ApiError } from '../../utils/ApiError.js';
import { normalizeEmail } from '../../utils/text.js';
import { ACTIVITY_ACTIONS } from '../../domain/constants.js';
import { recordActivity } from '../activity/activity.service.js';

export async function authenticate({ email, password, req }) {
  const user = await User.findOne({ email: normalizeEmail(email) }).select('+passwordHash');

  if (!user || !(await user.verifyPassword(password))) {
    await recordActivity({
      action: ACTIVITY_ACTIONS.AUTH_FAILED,
      summary: 'Failed sign-in attempt',
      severity: 'warning',
      metadata: { email: normalizeEmail(email), ip: req?.ip },
      actor: { type: 'system', name: 'auth', ip: req?.ip, userAgent: req?.get?.('user-agent')?.slice(0, 400) },
    });
    throw ApiError.unauthorized('Email or password is incorrect.', { code: 'INVALID_CREDENTIALS' });
  }

  if (user.status !== 'active') {
    throw ApiError.forbidden('This account has been disabled. Contact the account owner.', {
      code: 'ACCOUNT_DISABLED',
    });
  }

  user.lastLoginAt = new Date();
  await user.save({ validateBeforeSave: false });

  await recordActivity({
    action: ACTIVITY_ACTIONS.AUTH_LOGIN,
    entity: { type: 'user', id: user._id },
    summary: `${user.name} signed in`,
    req,
    actor: { type: 'user', userId: user._id, name: user.name, ip: req?.ip, userAgent: req?.get?.('user-agent')?.slice(0, 400) },
  });

  return { user: user.toJSON(), token: issueSession(user) };
}

/**
 * Self-service signup. Each dashboard account is independent: signing up here
 * only creates the platform login, never touches Amazon. The Amazon account is
 * linked later from Settings.
 */
export async function register({ name, email, password, req }) {
  if (!config.auth.allowSignup) {
    throw ApiError.forbidden('Self-service signup is disabled on this deployment.', {
      code: 'SIGNUP_DISABLED',
    });
  }

  const normalized = normalizeEmail(email);
  const existing = await User.findOne({ email: normalized }).lean();
  if (existing) {
    throw ApiError.conflict('An account with this email already exists. Sign in instead.', {
      code: 'EMAIL_TAKEN',
    });
  }

  const passwordHash = await User.hashPassword(password);

  const user = await User.create({
    name: String(name).trim(),
    email: normalized,
    passwordHash,
    role: 'owner',
    status: 'active',
  });

  user.lastLoginAt = new Date();
  await user.save({ validateBeforeSave: false });

  await recordActivity({
    action: ACTIVITY_ACTIONS.AUTH_LOGIN,
    entity: { type: 'user', id: user._id },
    summary: `${user.name} created an account`,
    metadata: { signup: true },
    req,
    actor: { type: 'user', userId: user._id, name: user.name, ip: req?.ip },
  });

  return { user: user.toJSON(), token: issueSession(user) };
}

export function issueSession(user) {
  return jwt.sign(
    { sub: String(user._id), role: user.role, name: user.name, email: user.email },
    config.auth.jwtSecret,
    {
      expiresIn: config.auth.jwtExpiresIn,
      issuer: 'acc-automation-platform',
    },
  );
}

export function setSessionCookie(res, token) {
  res.cookie(config.auth.cookieName, token, {
    httpOnly: true,
    // Cross-site deployments (Vercel frontend + API on another domain) need
    // SameSite=None, which browsers only accept together with Secure.
    sameSite: config.auth.secureCookie ? 'none' : 'lax',
    secure: config.auth.secureCookie,
    path: '/',
    maxAge: config.auth.cookieMaxAgeMs,
  });
}

export function clearSessionCookie(res) {
  res.clearCookie(config.auth.cookieName, {
    httpOnly: true,
    sameSite: config.auth.secureCookie ? 'none' : 'lax',
    secure: config.auth.secureCookie,
    path: '/',
  });
}
