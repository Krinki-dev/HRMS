'use strict';

// Shift and holiday administration is an HR-admin capability. JWTs may carry
// canonical role slugs or seeded display labels; normalize before allowlisting.
// Use this guard for operational HR-setting mutations, not company profile or
// database-configuration endpoints.
const ADMIN_ROLES = new Set([
  'company_admin',
  'hr_admin',
  'hr_manager',
  'super_admin',
  'admin',
]);

function normalizeRole(role) {
  return typeof role === 'string'
    ? role.trim().toLowerCase().replace(/[\s-]+/g, '_')
    : '';
}

module.exports = function requireSettingsAdminRole(req, res, next) {
  if (req.user?.is_platform_admin === true) return next();

  // The display name is not an authority boundary: only a protected system-role
  // record loaded from the active Operational DB may use this special capability.
  const roleRecord = req.operationalUser?.role;
  const role = normalizeRole(roleRecord?.name);
  if (roleRecord?.is_system !== true || !ADMIN_ROLES.has(role)) {
    return res.status(403).json({
      success: false,
      code: 'FORBIDDEN',
      message: 'Only HR administrators can manage this setting.',
    });
  }
  return next();
};
