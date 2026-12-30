const router = require('express').Router();
const auth   = require('../../shared/middleware/auth');
const requireCompanyContext = require('../../shared/middleware/requireCompanyContext');
const perm   = require('../../shared/middleware/permission');
const bcrypt = require('bcryptjs');
const requireSetupComplete = require('../../shared/middleware/requireSetupComplete');
const requireSettingsAdminRole = require('../../shared/middleware/requireSettingsAdminRole');
const requireAttendancePolicyAdminRole = require('../../shared/middleware/requireAttendancePolicyAdminRole');
const ctrl   = require('./settings.controller');
const { centralPrisma } = require('../../shared/utils/centralPrisma');
const { resolveCentralTenantId } = require('../../shared/utils/tenantResolver');
const { withPlatformAdminRLS } = require('../../shared/utils/rlsContext');
const {
  getDeletionReadiness,
  permanentlyDeleteTenant,
} = require('../platform/tenantDeletion.service');

router.use(auth);
router.use(requireCompanyContext);
const can = (a) => perm.checkPermission('settings', a);
const canAttendance = (a) => perm.checkPermission('attendance', a);
const attendanceModuleEnabled = perm.checkModuleEnabled('attendance');

router.get('/company',          can('view'),   ctrl.getCompany);
router.put('/company',          can('edit'),   ctrl.updateCompany);

router.get('/db-config',        can('view'),   ctrl.getDbConfig);
router.put('/db-config',        can('edit'),   ctrl.updateDbConfig);
router.post('/db-config/test',  can('edit'),   ctrl.testDbConnection);

// Shift and holiday setup is an Attendance capability. Keep the Settings
// compatibility endpoints on the same module entitlement, action permission,
// setup-complete and HR-admin policy as the canonical Attendance endpoints.
router.get('/holidays', attendanceModuleEnabled, canAttendance('view'), ctrl.listHolidays);
router.post(
  '/holidays',
  attendanceModuleEnabled,
  requireSetupComplete,
  requireAttendancePolicyAdminRole,
  canAttendance('create'),
  ctrl.addHoliday
);
router.post(
  '/holidays/load-national',
  attendanceModuleEnabled,
  requireSetupComplete,
  requireAttendancePolicyAdminRole,
  canAttendance('create'),
  ctrl.loadNationalHolidays
);
router.put(
  '/holidays/:id',
  attendanceModuleEnabled,
  requireSetupComplete,
  requireAttendancePolicyAdminRole,
  canAttendance('edit'),
  ctrl.updateHoliday
);
router.delete(
  '/holidays/:id',
  attendanceModuleEnabled,
  requireSetupComplete,
  requireAttendancePolicyAdminRole,
  canAttendance('delete'),
  ctrl.deleteHoliday
);

router.get('/shifts', attendanceModuleEnabled, canAttendance('view'), ctrl.listShifts);
router.get('/shifts/assignable-employees', attendanceModuleEnabled, canAttendance('approve'), ctrl.listAssignableShiftEmployees);
router.post(
  '/shifts',
  attendanceModuleEnabled,
  requireSetupComplete,
  requireAttendancePolicyAdminRole,
  canAttendance('create'),
  ctrl.createShift
);
router.put(
  '/shifts/:id',
  attendanceModuleEnabled,
  requireSetupComplete,
  requireAttendancePolicyAdminRole,
  canAttendance('edit'),
  ctrl.updateShift
);
router.delete(
  '/shifts/:id',
  attendanceModuleEnabled,
  requireSetupComplete,
  requireAttendancePolicyAdminRole,
  canAttendance('delete'),
  ctrl.deleteShift
);
router.post(
  '/shifts/:id/assign',
  attendanceModuleEnabled,
  requireSetupComplete,
  canAttendance('approve'),
  ctrl.assignShift
);

router.get('/departments',      can('view'), ctrl.listDepartments);  
router.post(
  '/departments',
  requireSetupComplete,
  requireSettingsAdminRole,
  can('create'),
  ctrl.createDepartment
);
router.put(
  '/departments/:id',
  requireSetupComplete,
  requireSettingsAdminRole,
  can('edit'),
  ctrl.updateDepartment
);
router.delete(
  '/departments/:id',
  requireSetupComplete,
  requireSettingsAdminRole,
  can('delete'),
  ctrl.deleteDepartment
);

router.get('/designations',     can('view'), ctrl.listDesignations);  
router.post(
  '/designations',
  requireSetupComplete,
  requireSettingsAdminRole,
  can('create'),
  ctrl.createDesignation
);
router.put(
  '/designations/:id',
  requireSetupComplete,
  requireSettingsAdminRole,
  can('edit'),
  ctrl.updateDesignation
);
router.delete(
  '/designations/:id',
  requireSetupComplete,
  requireSettingsAdminRole,
  can('delete'),
  ctrl.deleteDesignation
);

router.get('/branches',         can('view'), ctrl.listBranches);  
router.post(
  '/branches',
  requireSetupComplete,
  requireSettingsAdminRole,
  can('create'),
  ctrl.createBranch
);
router.put(
  '/branches/:id',
  requireSetupComplete,
  requireSettingsAdminRole,
  can('edit'),
  ctrl.updateBranch
);
router.delete(
  '/branches/:id',
  requireSetupComplete,
  requireSettingsAdminRole,
  can('delete'),
  ctrl.deleteBranch
);

router.get(
  '/account/deletion-readiness',
  requireSettingsAdminRole,
  can('view'),
  async (req, res) => {
    try {
      const tenantId = await resolveCentralTenantId(req);
      if (!tenantId) {
        return res.status(400).json({
          success: false,
          code: 'TENANT_REQUIRED',
          message: 'Tenant ID could not be resolved',
        });
      }
      const data = await withPlatformAdminRLS(centralPrisma, (tx) => getDeletionReadiness(tx, tenantId));
      return res.json({ success: true, data });
    } catch (err) {
      if (err.status) {
        return res.status(err.status).json({ success: false, code: err.code, message: err.message });
      }
      return res.status(500).json({ success: false, code: 'SERVER', message: 'Failed to load deletion readiness' });
    }
  }
);

router.post(
  '/account/delete-permanent',
  requireSetupComplete,
  requireSettingsAdminRole,
  can('delete'),
  async (req, res) => {
    try {
      const tenantId = await resolveCentralTenantId(req);
      if (!tenantId) {
        return res.status(400).json({ success: false, code: 'TENANT_REQUIRED', message: 'Tenant ID could not be resolved' });
      }

      const { currentPassword, confirmExternalDelete = false, backupConfig = null, reason = '' } = req.body || {};
      if (!currentPassword) {
        return res.status(400).json({ success: false, code: 'PASSWORD_REQUIRED', message: 'Current password is required' });
      }

      const user = await req.db.users.findUnique({ where: { id: req.user.id } });
      if (!user || !user.password_hash) {
        return res.status(403).json({ success: false, code: 'FORBIDDEN', message: 'User not allowed' });
      }

      const ok = await bcrypt.compare(currentPassword, user.password_hash);
      if (!ok) {
        return res.status(403).json({ success: false, code: 'INVALID_PASSWORD', message: 'Current password is incorrect' });
      }

      const result = await withPlatformAdminRLS(centralPrisma, (tx) => permanentlyDeleteTenant({
        centralDb: tx,
        tenantId,
        actorEmail: req.user?.email,
        reason,
        confirmExternalDelete,
        backupConfig,
      }));

      return res.json({
        success: true,
        data: {
          backupProvider: result.backupProvider,
          backupUrl: result.backupUrl,
        },
        message: 'Account and tenant data permanently deleted',
      });
    } catch (err) {
      if (err.status) {
        return res.status(err.status).json({ success: false, code: err.code, message: err.message });
      }
      return res.status(500).json({ success: false, code: 'SERVER', message: 'Permanent deletion failed' });
    }
  }
);

module.exports = router;

