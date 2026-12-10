'use strict';

const { sendError, ERROR_CODES } = require('../utils/response');

/**
 * Authorize a platform-owner operation using the Central identity lookup
 * performed by auth middleware. Never infer platform authority from a
 * tenant-scoped JWT role such as "super_admin".
 *
 * Mount after shared/middleware/auth.
 */
function requirePlatformAdmin(req, res, next) {
  if (!req.user) {
    return sendError(res, ERROR_CODES.UNAUTHORIZED, 'Authentication required.', 401);
  }
  if (req.user.is_platform_admin !== true) {
    return sendError(res, ERROR_CODES.FORBIDDEN, 'Platform administrator access required.', 403);
  }
  return next();
}

module.exports = requirePlatformAdmin;
