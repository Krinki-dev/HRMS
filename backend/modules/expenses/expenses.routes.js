const router = require('express').Router();
const multer = require('multer');
const auth = require('../../shared/middleware/auth');
const requireCompanyContext = require('../../shared/middleware/requireCompanyContext');
const perm = require('../../shared/middleware/permission');
const ctrl = require('./expenses.controller');
const { sendError, ERROR_CODES } = require('../../shared/utils/response');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    cb(null, ['application/pdf', 'image/jpeg', 'image/png'].includes(file.mimetype));
  },
});

const uploadReceiptFile = (req, res, next) => {
  upload.single('file')(req, res, (error) => {
    if (!error) return next();
    if (error.code === 'LIMIT_FILE_SIZE') {
      return sendError(res, ERROR_CODES.VALIDATION, 'Receipt must be 5 MB or smaller.', 413);
    }
    return sendError(res, ERROR_CODES.VALIDATION, 'Only PDF, JPEG, or PNG receipts are allowed.', 400);
  });
};

router.use(auth);
router.use(requireCompanyContext);
router.use(perm.checkModuleEnabled('expenses'));
const can = (action) => perm.checkPermission('expenses', action);

router.get('/claims', can('view'), ctrl.listClaims);
router.post('/claims', can('create'), ctrl.createClaim);
router.get('/claims/pending', can('approve'), ctrl.pendingApprovals);
router.get('/claims/:id', can('view'), ctrl.getClaim);
router.get('/claims/:id/items/:itemId/receipt', can('view'), ctrl.getReceipt);
router.put('/claims/:id/approve', can('approve'), ctrl.approveClaim);
router.put('/claims/:id/reject', can('approve'), ctrl.rejectClaim);
router.delete('/claims/:id', can('delete'), ctrl.deleteClaim);

router.post('/upload', can('create'), uploadReceiptFile, ctrl.uploadReceipt);

router.get('/policies', can('view'), ctrl.listPolicies);
router.post('/policies', can('create'), ctrl.createPolicy);
router.put('/policies/:id', can('edit'), ctrl.updatePolicy);

module.exports = router;
