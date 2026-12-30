const express = require('express');
const router  = express.Router();
const auth    = require('../../shared/middleware/auth');
const requireCompanyContext = require('../../shared/middleware/requireCompanyContext');
const { checkPermission, checkSensitivePermission, checkModuleEnabled } = require('../../shared/middleware/permission');
const ctrl    = require('./reports.controller');

router.use(auth);
router.use(requireCompanyContext);
router.use(checkModuleEnabled('reports'));

router.get(
  '/attendance/monthly',
  checkPermission('reports', 'view'),
  ctrl.getMonthlyAttendanceSummary
);

router.get(
  '/payroll/summary',
  checkPermission('reports', 'view'),
  checkSensitivePermission('employees', 'view_sensitive'),
  ctrl.getPayrollSummary
);

module.exports = router;

