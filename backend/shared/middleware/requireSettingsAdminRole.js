'use strict';

// Keep legacy Attendance shift/holiday writes aligned with the canonical
// Settings administration boundary. Do not broaden this allowlist casually.
const ADMIN_ROLES = ['company_admin', 'hr_manager', 'super_admin'];

module.exports = function requireSettingsAdminRole(req, res, next) {
  if (!ADMIN_ROLES.includes(req.user?.role)) {
    return res.status(403).json({
      success: false,
      code: 'FORBIDDEN',
      message: 'Only HR administrators can manage this setting.',
    });
  }
  return next();
};
