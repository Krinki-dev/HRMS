const express = require('express');
const router  = express.Router();
const ctrl    = require('./leave.controller');
const auth    = require('../../shared/middleware/auth');
const requireCompanyContext = require('../../shared/middleware/requireCompanyContext');
const requireSetupComplete = require('../../shared/middleware/requireSetupComplete');
const requireTrustedHRDataAccess = require('../../shared/middleware/requireTrustedHRDataAccess');
const requireAttendancePolicyAdminRole = require('../../shared/middleware/requireAttendancePolicyAdminRole');
const { checkPermission, checkModuleEnabled }  = require('../../shared/middleware/permission');

router.use(auth);
router.use(requireCompanyContext);
router.use(checkModuleEnabled('leave'));

router.get('/dashboard',                  ctrl.dashboard);
router.get('/calendar',                   checkPermission('leave', 'view'), ctrl.calendar);
router.get('/',                           checkPermission('leave', 'view'), ctrl.list);
router.get('/my',                         ctrl.myApplications);
router.get('/balances',                   ctrl.getBalances);
router.get('/balances/all',               requireTrustedHRDataAccess, checkPermission('leave', 'view'),   ctrl.getAllBalances);
router.get('/types',                      ctrl.getLeaveTypes);
router.get('/accrual-log',                requireTrustedHRDataAccess, checkPermission('leave', 'view'),   ctrl.accrualLog);
router.get('/reports',                    requireTrustedHRDataAccess, checkPermission('leave', 'view'),   ctrl.report);
router.get('/approvals/pending',          checkPermission('leave', 'approve'), ctrl.getPendingApprovals);

router.post(
  '/apply',
  requireSetupComplete,
  ctrl.apply
);
router.post(
  '/calculate-days',
  requireSetupComplete,
  ctrl.calculateDays
);
router.put(
  '/:id/cancel',
  requireSetupComplete,
  ctrl.cancelLeave
);
router.put(
  '/:id/approve',
  requireSetupComplete,
  checkPermission('leave', 'approve'),
  ctrl.approveLeave
);
router.put(
  '/:id/reject',
  requireSetupComplete,
  checkPermission('leave', 'approve'),
  ctrl.rejectLeave
);

router.put(
  '/:id/correct',
  requireSetupComplete,
  checkPermission('leave', 'edit'),
  ctrl.correctLeave
);

router.post(
  '/types',
  requireSetupComplete,
  requireAttendancePolicyAdminRole,
  checkPermission('leave', 'create'),
  ctrl.createLeaveType
);
router.put(
  '/types/:id',
  requireSetupComplete,
  requireAttendancePolicyAdminRole,
  checkPermission('leave', 'edit'),
  ctrl.updateLeaveType
);
router.delete(
  '/types/:id',
  requireSetupComplete,
  requireAttendancePolicyAdminRole,
  checkPermission('leave', 'delete'),
  ctrl.deleteLeaveType
);

router.post(
  '/accrue',
  requireSetupComplete,
  checkPermission('leave', 'create'),
  ctrl.manualAccrue
);
router.post(
  '/encash',
  requireSetupComplete,
  checkPermission('leave', 'create'),
  ctrl.encashLeave
);

module.exports = router;

