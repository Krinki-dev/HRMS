'use strict';

const { isTrustedSystemRole } = require('../../shared/utils/isTrustedSystemRole');

const ATTENDANCE_POLICY_ADMINS = new Set(['super_admin', 'hr_admin']);

module.exports = function requireAttendancePolicyAdminRole(req, res, next) {
  if (req.user?.is_platform_admin === true) return next();
  if (!isTrustedSystemRole(req.operationalUser, ATTENDANCE_POLICY_ADMINS)) {
    return res.status(403).json({
      success: false,
      code: 'FORBIDDEN',
      message: 'Only Super Admin or HR Admin may change Attendance, shift, holiday or Leave policy.',
    });
  }
  return next();
};
