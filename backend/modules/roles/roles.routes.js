const router = require('express').Router();
const auth   = require('../../shared/middleware/auth');
const requireCompanyContext = require('../../shared/middleware/requireCompanyContext');
const perm   = require('../../shared/middleware/permission');
const ctrl   = require('./roles.controller');
const requireSetupComplete = require('../../shared/middleware/requireSetupComplete');
const requireSettingsAdminRole = require('../../shared/middleware/requireSettingsAdminRole');

router.use(auth);
router.use(requireCompanyContext);
const can = (a) => perm.checkPermission('settings', a);

router.get   ('/',          can('view'),   ctrl.list);
router.post('/', requireSetupComplete, requireSettingsAdminRole, can('create'), ctrl.create);
router.put('/:id', requireSetupComplete, requireSettingsAdminRole, can('edit'), ctrl.update);
router.delete('/:id', requireSetupComplete, requireSettingsAdminRole, can('delete'), ctrl.remove);
router.put('/assign/:userId', requireSetupComplete, requireSettingsAdminRole, can('edit'), ctrl.assignRole);

module.exports = router;

