import { ApiError } from '../utils/ApiError.js';

const ROLE_RANK = { viewer: 1, manager: 2, owner: 3 };

/**
 * Guards a route by minimum role. `viewer` is read-only, `manager` can action
 * messages and samples, `owner` can additionally manage connections/settings.
 */
export const requireRole = (minimumRole) => (req, _res, next) => {
  const rank = ROLE_RANK[req.user?.role] ?? 0;
  const required = ROLE_RANK[minimumRole] ?? Number.POSITIVE_INFINITY;

  if (rank < required) {
    return next(
      ApiError.forbidden(`This action requires the ${minimumRole} role or higher.`, {
        code: 'INSUFFICIENT_ROLE',
      }),
    );
  }

  return next();
};
