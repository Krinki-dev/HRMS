'use strict';

const { sendError, ERROR_CODES } = require('../utils/response');
const authService = require('../../modules/auth/auth.service');

/**
 * Platform authority is resolved from the Central membership record for the
 * authenticated user and tenant. A tenant role or stale JWT claim is never
 * sufficient to grant platform-admin access.
 *
 * Mount after shared/middleware/auth.
 */
async function requirePlatformAdmin(req, res, next) {
  if (!req.user?.id) {
    return sendError(res, ERROR_CODES.UNAUTHORIZED, 'Authentication required.', 401);
  }

  const tenantId = req.user.centralTenantId || req.tenant?.id;
  if (!tenantId) {
    return sendError(res, ERROR_CODES.FORBIDDEN, 'A verified Central tenant identity is required.', 403);
  }

  try {
    const allowed = await authService.isPlatformAdmin(
      req.user.id,
      tenantId,
      req.user.centralPrincipalId || null
    );
    if (!allowed) {
      return sendError(res, ERROR_CODES.FORBIDDEN, 'Platform administrator access required.', 403);
    }
    req.user.is_platform_admin = true;
    return next();
  } catch (error) {
    return sendError(res, ERROR_CODES.FORBIDDEN, 'Platform administrator identity could not be verified.', 403);
  }
}

module.exports = requirePlatformAdmin;
