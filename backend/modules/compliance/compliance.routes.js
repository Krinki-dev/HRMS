const router = require('express').Router();
const auth   = require('../../shared/middleware/auth');
const requireCompanyContext = require('../../shared/middleware/requireCompanyContext');
const perm   = require('../../shared/middleware/permission');
const ctrl   = require('./compliance.controller');

router.use(auth);
router.use(requireCompanyContext);
router.use(perm.checkModuleEnabled('compliance'));

const can = (action) => perm.checkPermission('compliance', action);

router.get('/dashboard',                    can('view'),   ctrl.dashboard);
router.get('/calendar',                     can('view'),   ctrl.calendar);

router.get ('/pf',                          can('view'), perm.checkSensitivePermission('employees', 'view_sensitive'), ctrl.pfSummary);
router.post('/pf/ecr',                      can('create'), perm.checkSensitivePermission('employees', 'view_sensitive'), ctrl.generateECR);
router.get ('/pf/missing-uan',              can('view'),   ctrl.missingUAN);
router.put ('/pf/uan',                      can('edit'), perm.checkSensitivePermission('employees', 'edit_sensitive'), ctrl.updateUAN);

router.get ('/esi',                         can('view'), perm.checkSensitivePermission('employees', 'view_sensitive'), ctrl.esiSummary);
router.post('/esi/challan',                 can('create'), perm.checkSensitivePermission('employees', 'view_sensitive'), ctrl.generateESIChallan);

router.get ('/pt',                          can('view'), perm.checkSensitivePermission('employees', 'view_sensitive'), ctrl.ptSummary);
router.get ('/pt/slabs',                    can('view'),   ctrl.ptSlabs);
router.post('/pt/challan',                  can('create'), perm.checkSensitivePermission('employees', 'view_sensitive'), ctrl.generatePTChallan);

router.get ('/tds',                         can('view'), perm.checkSensitivePermission('employees', 'view_sensitive'), ctrl.tdsSummary);
router.get ('/tds/declaration',             auth,          ctrl.getMyDeclaration);     
router.post('/tds/declaration',             auth,          ctrl.saveDeclaration);
router.post('/tds/form16',                  can('create'), perm.checkSensitivePermission('employees', 'export_sensitive'), ctrl.generateForm16);

router.get ('/lwf',                         can('view'), perm.checkSensitivePermission('employees', 'view_sensitive'), ctrl.lwfSummary);
router.get ('/lwf/rules',                   can('view'),   ctrl.lwfRules);
router.post('/lwf/return',                  can('create'), perm.checkSensitivePermission('employees', 'view_sensitive'), ctrl.generateLWFReturn);

router.get ('/filings',                     can('view'),   ctrl.listFilings);
router.put ('/filings/:id/mark-filed',      can('edit'),   ctrl.markFiled);
router.post('/filings/ensure',              can('create'), ctrl.ensureFilings); 

module.exports = router;

