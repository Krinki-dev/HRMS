const express = require('express');
const router  = express.Router();
const ctrl    = require('./attendance.controller');
const shiftSwapController = require('./shiftSwap.controller');
const requireSetupComplete = require('../../shared/middleware/requireSetupComplete');
const requireAttendancePolicyAdminRole = require('../../shared/middleware/requireAttendancePolicyAdminRole');
const auth    = require('../../shared/middleware/auth');
const requireCompanyContext = require('../../shared/middleware/requireCompanyContext');
const { checkPermission, checkModuleEnabled } = require('../../shared/middleware/permission');

router.use(auth);
router.use(requireCompanyContext);
router.use(checkModuleEnabled('attendance'));

router.get  ('/dashboard',              checkPermission('attendance','view'),   ctrl.dashboard);
router.get  ('/',                       checkPermission('attendance','view'),   ctrl.list);

router.get  ('/today',                                                          ctrl.getToday);
router.post ('/checkin',                                                        ctrl.checkIn);
router.post ('/checkout',                                                       ctrl.checkOut);

router.get  ('/unmarked',               checkPermission('attendance','view'),   ctrl.getUnmarked);
router.post ('/bulk-mark',              checkPermission('attendance','create'), ctrl.bulkMark);
router.put  ('/:id',                    checkPermission('attendance','edit'),   ctrl.updateRecord);

router.get  ('/regularize/pending',     checkPermission('attendance','approve'), ctrl.getPendingRegularizations);
router.post ('/regularize',                                                     ctrl.submitRegularization);
router.put  ('/regularize/:id/approve', checkPermission('attendance','approve'), ctrl.approveRegularization);
router.put  ('/regularize/:id/reject',  checkPermission('attendance','approve'), ctrl.rejectRegularization);

router.get  ('/overtime/pending',       checkPermission('attendance','approve'), ctrl.getPendingOvertime);
router.put  ('/overtime/:id/approve',   checkPermission('attendance','approve'), ctrl.approveOvertime);

router.get('/shift-swaps/eligible', shiftSwapController.eligible);
router.get('/shift-swaps', checkPermission('attendance','view'), shiftSwapController.list);
router.post('/shift-swaps', requireSetupComplete, checkPermission('attendance','create'), shiftSwapController.create);
router.post('/shift-swaps/:id/accept', requireSetupComplete, shiftSwapController.accept);
router.post('/shift-swaps/:id/decline', requireSetupComplete, shiftSwapController.rejectPeer);
router.post('/shift-swaps/:id/approve', requireSetupComplete, checkPermission('attendance','approve'), shiftSwapController.approve);
router.post('/shift-swaps/:id/reject', requireSetupComplete, checkPermission('attendance','approve'), shiftSwapController.rejectManager);

router.get  ('/shifts',                 checkPermission('attendance','view'),   ctrl.getShifts);
router.post ('/shifts',                 requireSetupComplete, requireAttendancePolicyAdminRole, checkPermission('attendance','create'), ctrl.createShift);
router.put  ('/shifts/:id',             requireSetupComplete, requireAttendancePolicyAdminRole, checkPermission('attendance','edit'),   ctrl.updateShift);
router.delete('/shifts/:id',            requireSetupComplete, requireAttendancePolicyAdminRole, checkPermission('attendance','delete'), ctrl.deleteShift);

router.get  ('/holidays',               checkPermission('attendance','view'),   ctrl.getHolidays);
router.post ('/holidays',               requireSetupComplete, requireAttendancePolicyAdminRole, checkPermission('attendance','create'), ctrl.addHoliday);
router.delete('/holidays/:id',          requireSetupComplete, requireAttendancePolicyAdminRole, checkPermission('attendance','delete'), ctrl.deleteHoliday);
router.post ('/holidays/load-national', requireSetupComplete, requireAttendancePolicyAdminRole, checkPermission('attendance','create'), ctrl.loadNationalHolidays);

router.get  ('/reports/monthly',        checkPermission('attendance','view'),   ctrl.monthlyReport);

module.exports = router;

