'use strict';

const { isTrustedSystemRole } = require('../utils/isTrustedSystemRole');

// Company-wide employee records are not a self-service or general manager
// capability. Until a route has an explicit employee/team-scoped query, only
// trusted HR system roles may access it. The role must come from the active
// Operational DB; JWT/display-name claims alone are not sufficient.
const HR_DATA_ROLES = new Set(['super_admin', 'admin', 'hr_admin', 'hr_manager']);

module.exports = function requireTrustedHRDataAccess(req, res, next) {
  if (req.user?.is_platform_admin === true) return next();
  if (!isTrustedSystemRole(req.operationalUser, HR_DATA_ROLES)) {
    return res.status(403).json({
      success: false,
      code: 'FORBIDDEN',
      message: 'This company-wide employee data is restricted to authorized HR roles.',
    });
  }
  return next();
};
