const router = require('express').Router();
const auth   = require('../../shared/middleware/auth');
const requireCompanyContext = require('../../shared/middleware/requireCompanyContext');
const perm   = require('../../shared/middleware/permission');
const ctrl   = require('./assets.controller');

router.use(auth);
router.use(requireCompanyContext);
router.use(perm.checkModuleEnabled('assets'));
const can = (a) => perm.checkPermission('assets', a);

router.get ('/assets',                    can('view'),   ctrl.list);
router.post('/assets',                    can('create'), ctrl.create);
router.get ('/assets/:id',                can('view'),   ctrl.get);
router.put ('/assets/:id',                can('edit'),   ctrl.update);
router.delete('/assets/:id',              can('delete'), ctrl.remove);
router.post('/assets/:id/allocate',       can('edit'),   ctrl.allocate);
router.put ('/assets/:id/return',         can('edit'),   ctrl.returnAsset);
router.get ('/assets/fnf-recovery/pending', perm.checkModuleEnabled('payroll'), perm.checkPermission('payroll', 'approve_asset_recovery'), ctrl.listPendingFnFRecoveries);
router.post('/assets/:id/allocations/:allocationId/fnf-recovery/approve', perm.checkModuleEnabled('payroll'), perm.checkPermission('payroll', 'approve_asset_recovery'), ctrl.approveFnFRecovery);
router.post('/assets/:id/allocations/:allocationId/fnf-recovery/reject', perm.checkModuleEnabled('payroll'), perm.checkPermission('payroll', 'approve_asset_recovery'), ctrl.rejectFnFRecovery);
router.get ('/assets/employee/:empId',    can('view'),   ctrl.byEmployee);
router.get ('/dashboard',                 can('view'),   ctrl.dashboard);

module.exports = router;

