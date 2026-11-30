import { config } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Cookie sessions are already SameSite=Lax; this adds a second CSRF barrier by
 * rejecting state-changing requests that arrive from an unlisted browser origin.
 * Requests without an Origin header (CLI, server-to-server, tests) are allowed.
 */
export function sameOriginGuard(req, _res, next) {
  if (SAFE_METHODS.has(req.method)) return next();

  const origin = req.get('origin');
  if (origin && !config.clientOrigins.includes(origin)) {
    return next(
      ApiError.forbidden('This request was blocked because it came from an unexpected origin.', {
        code: 'ORIGIN_NOT_ALLOWED',
      }),
    );
  }

  return next();
}
