const express = require('express');
const multer  = require('multer');
const path    = require('path');
const router  = express.Router();

const ctrl    = require('./employees.controller');
const extCtrl = require('./employees.extended.controller');
const reqCtrl = require('./employees.update-request');
const exitCtrl = require('./employees.exit.controller');
const lifecycleCtrl = require('./employees.lifecycle.controller');
const auth    = require('../../shared/middleware/auth');
const requireCompanyContext = require('../../shared/middleware/requireCompanyContext');
const requireSetupComplete = require('../../shared/middleware/requireSetupComplete');
const { checkPermission, checkSensitivePermission, checkSensitivePayloadPermission, checkModuleEnabled } = require('../../shared/middleware/permission');
const { sendError }       = require('../../shared/utils/response');
const { EMPLOYEE_WORKBOOK_SCHEMA } = require('./employee-workbook.schema');
const { parseEmployeeWorkbook } = require('./employeeWorkbookXlsx');
const { scanBuffer } = require('../../shared/utils/clamavScanner');

// Employee photos are held in memory only until validation, malware scanning,
 // and private object-store persistence complete. Never stage them in webroot/disk.
const photoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only JPEG, PNG, WebP, or GIF images are allowed.'));
    }
  },
});

const documentUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const allowed = {
      'application/pdf': ['.pdf'],
      'image/jpeg': ['.jpg', '.jpeg'],
      'image/png': ['.png'],
    };
    if (allowed[file.mimetype]?.includes(ext)) cb(null, true);
    else cb(new Error('Only PDF, JPEG, or PNG employee documents are allowed.'));
  },
});

const workbookUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (path.extname(file.originalname).toLowerCase() !== '.xlsx') return cb(new Error('Only .xlsx workbooks are accepted.'));
    cb(null, true);
  },
});

router.use(auth);
router.use(requireCompanyContext);
router.use(checkModuleEnabled('employees'));

async function validateAndScanEmployeeDocument(req, res, next) {
  const file = req.file;
  if (!file?.buffer) {
    return sendError(res, 'VALIDATION', 'An employee document file is required.', 400);
  }

  const signatures = {
    'application/pdf': file.buffer.subarray(0, 5).toString() === '%PDF-',
    'image/jpeg': file.buffer[0] === 0xff && file.buffer[1] === 0xd8 && file.buffer[2] === 0xff,
    'image/png': file.buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
  };
  if (!signatures[file.mimetype]) {
    return sendError(res, 'VALIDATION', 'Uploaded document content does not match its declared file type.', 400);
  }

  try {
    await scanBuffer(file.buffer);
    return next();
  } catch (error) {
    if (error.message === 'MALWARE_DETECTED') {
      return sendError(res, 'VALIDATION', 'Uploaded document failed malware scanning.', 400);
    }
    return sendError(res, 'ERR_UPLOAD_SCAN', 'Document upload is unavailable because malware scanning could not be completed.', 503);
  }
}

async function validateAndScanEmployeeWorkbook(req, res, next) {
  if (!req.file?.buffer) {
    return sendError(res, 'VALIDATION', 'An employee workbook file is required.', 400);
  }
  try {
    await scanBuffer(req.file.buffer);
    return next();
  } catch (error) {
    if (error.message === 'MALWARE_DETECTED') {
      return sendError(res, 'VALIDATION', 'Uploaded workbook failed malware scanning.', 400);
    }
    return sendError(res, 'ERR_UPLOAD_SCAN', 'Workbook preview is unavailable because malware scanning could not be completed.', 503);
  }
}

function requireSensitiveWorkbookPermission(req, res, next) {
  try {
    const parsed = parseEmployeeWorkbook(req.file?.buffer, EMPLOYEE_WORKBOOK_SCHEMA);
    const hasFamilyDisabilityData = (parsed.sheets.Family || []).some((row) =>
      row.disabilityStatus !== undefined && row.disabilityStatus !== null && String(row.disabilityStatus).trim() !== ''
    );
    if (!hasFamilyDisabilityData) return next();
    return checkSensitivePermission('employees', 'edit_sensitive')(req, res, next);
  } catch (error) {
    return sendError(res, 'VALIDATION', error.message || 'Invalid employee workbook.', 400);
  }
}


function requireWorkbookImportApprover(req, res, next) {
  if (!['update-only', 'upsert'].includes(String(req.body?.mode || 'create-only'))) return next();
  return checkPermission('employees', 'edit')(req, res, next);
}

function rejectAadhaarDocumentType(req, res, next) {
  const documentType = String(req.body?.documentType || '').toLowerCase();
  const documentName = String(req.body?.documentName || '').toLowerCase();
  const fileName = String(req.file?.originalname || '').toLowerCase();
  if (/(aadhaar|aadhar)/i.test(documentType) || /(aadhaar|aadhar)/i.test(documentName) || /(aadhaar|aadhar)/i.test(fileName)) {
    return sendError(res, 'VALIDATION', 'Aadhaar card uploads are not accepted through HR employee document APIs. Use the candidate-led identity process or an alternative identity document.', 400);
  }
  return next();
}

function rejectAadhaarNumberInput(req, res, next) {
  const containsAadhaar = (value) => {
    if (!value || typeof value !== 'object') return false;
    const blockedFields = new Set(['aadhaar', 'aadhar', 'aadhaarraw', 'aadharraw', 'aadhaarnumber', 'aadharnumber', 'aadhaar_number', 'aadhar_number', 'aadhaarhash', 'aadharhash', 'kycid', 'kycphoto', 'centralkycid']);
    if (Object.keys(value).some((field) => blockedFields.has(field.toLowerCase()))) return true;
    return Object.values(value).some(containsAadhaar);
  };
  if (containsAadhaar(req.body)) {
    return sendError(res, 'VALIDATION', 'Aadhaar numbers and client-supplied KYC references are not accepted in HR employee APIs. Use the candidate/employee-led verification process or an alternative identity document.', 400);
  }
  return next();
}


// Every dynamic employee route must resolve its parent inside the authenticated company.
// Static collection endpoints are excluded so they remain available without an employee ID.
const requireCompanyEmployee = require('./employeeOwnership.middleware');
const STATIC_EMPLOYEE_PATHS = new Set([
  'drafts', 'update-requests', 'bulk-import', 'export.csv', 'deleted', 'meta',
]);
router.use('/:id', (req, res, next) => {
  if (STATIC_EMPLOYEE_PATHS.has(req.params.id)) return next();
  return requireCompanyEmployee(req, res, next);
});

let extLoaded = true;
try {
  require('./employees.extended.controller');
} catch {
  extLoaded = false;
}
const ext = (fn) => (req, res, next) => {
  if (!extLoaded || typeof extCtrl?.[fn] !== 'function') {
    return sendError(
      res,
      'ERR_NOT_IMPLEMENTED',
      `Extended employee feature '${fn}' not available.`,
      501
    );
  }
  return extCtrl[fn](req, res, next);
};

router.get('/drafts', checkPermission('employees', 'create'), ext('listDrafts'));
router.post(
  '/drafts',
  requireSetupComplete,
  checkPermission('employees', 'create'),
  ext('createDraft')
);
router.get('/drafts/:draftId', checkPermission('employees', 'create'), ext('getDraft'));
router.put(
  '/drafts/:draftId/step/:step',
  requireSetupComplete,
  checkPermission('employees', 'create'),
  ext('saveDraftStep')
);
router.post(
  '/drafts/:draftId/complete',
  requireSetupComplete,
  checkPermission('employees', 'create'),
  ext('completeDraft')
);

router.get('/update-requests', checkPermission('employees', 'edit'), reqCtrl.listPending);
router.post(
  '/update-requests/:requestId/approve',
  requireSetupComplete,
  checkPermission('employees', 'edit'),
  reqCtrl.approve
);
router.post(
  '/update-requests/:requestId/reject',
  requireSetupComplete,
  checkPermission('employees', 'edit'),
  reqCtrl.reject
);

router.post(
  '/bulk-import',
  requireSetupComplete,
  checkPermission('employees', 'create'),
  rejectAadhaarNumberInput,
  checkSensitivePayloadPermission('employees', 'edit_sensitive', ['panNumber', 'uanNumber', 'esiIpNumber', 'disabilityStatus']),
  ctrl.bulkImport
);
router.get('/bulk-import/template.xlsx', checkPermission('employees', 'view'), ctrl.downloadWorkbookTemplate);
router.post('/bulk-import/xlsx/preview', requireSetupComplete, checkPermission('employees', 'create'),
  (req, res, next) => workbookUpload.single('file')(req, res, (err) => {
    if (err) return sendError(res, 'VALIDATION', err.message || 'Workbook upload failed.', 400);
    next();
  }),
  validateAndScanEmployeeWorkbook,
  ctrl.previewWorkbookImport
);
router.post('/bulk-import/xlsx/commit', requireSetupComplete, checkPermission('employees', 'create'),
  (req, res, next) => workbookUpload.single('file')(req, res, (err) => {
    if (err) return sendError(res, 'VALIDATION', err.message || 'Workbook upload failed.', 400);
    next();
  }),
  validateAndScanEmployeeWorkbook,
  requireWorkbookImportApprover,
  requireSensitiveWorkbookPermission,
  ctrl.commitWorkbookImport
);
router.get('/export.xlsx', checkPermission('employees', 'export'), checkSensitivePermission('employees', 'view_sensitive'), ctrl.downloadExportWorkbook);

router.get('/bulk-import/template', checkPermission('employees', 'view'), ctrl.downloadTemplate);
router.get('/export.csv', checkPermission('employees', 'export'), checkSensitivePermission('employees', 'view_sensitive'), ctrl.downloadExportCsv);

router.get('/deleted', checkPermission('employees', 'view'), ctrl.listDeleted);

router.get('/meta/departments',  checkPermission('employees', 'view'), ctrl.getDepartments);
router.get('/meta/designations', checkPermission('employees', 'view'), ctrl.getDesignations);
router.get('/meta/branches',     checkPermission('employees', 'view'), ctrl.getBranches);
router.get('/meta/managers',     checkPermission('employees', 'view'), ctrl.getManagers);

router.get('/', checkPermission('employees', 'view'), ctrl.list);
router.post(
  '/',
  requireSetupComplete,
  checkPermission('employees', 'create'),
  rejectAadhaarNumberInput,
  checkSensitivePayloadPermission('employees', 'edit_sensitive', ['panNumber', 'uanNumber', 'esiIpNumber', 'disabilityStatus']),
  ctrl.create
);

const requirePayrollRevisionAccess = (req, res, next) => {
  if (!req.body?.salaryRevision) return next();
  return checkModuleEnabled('payroll')(req, res, () => checkPermission('payroll', 'edit')(req, res, next));
};

router.post('/:id/confirm-probation', requireSetupComplete, checkPermission('employees', 'edit'), lifecycleCtrl.confirmProbation);
router.get('/:id/transfers', checkPermission('employees', 'view'), lifecycleCtrl.listTransfers);
router.post('/:id/transfer', requireSetupComplete, checkPermission('employees', 'edit'), requirePayrollRevisionAccess, lifecycleCtrl.transfer);

router.get('/:id/exit', checkPermission('employees', 'view'), checkModuleEnabled('payroll'), checkPermission('payroll', 'view'), exitCtrl.get);
router.post('/:id/exit', requireSetupComplete, checkPermission('employees', 'edit'), exitCtrl.initiate);
router.patch('/:id/exit/checklist/:itemId', requireSetupComplete, checkPermission('employees', 'edit'), exitCtrl.updateChecklist);
router.get('/:id/exit/fnf/preview', checkModuleEnabled('payroll'), checkPermission('payroll', 'view'), exitCtrl.fnfPreview);
router.post('/:id/exit/fnf/finalize', requireSetupComplete, checkModuleEnabled('payroll'), checkPermission('payroll', 'create'), exitCtrl.finalizeFnF);
router.post('/:id/exit/fnf/approve', requireSetupComplete, checkModuleEnabled('payroll'), checkPermission('payroll', 'edit'), exitCtrl.approveFnF);
router.post('/:id/exit/fnf/payment', requireSetupComplete, checkModuleEnabled('payroll'), checkPermission('payroll', 'create'), exitCtrl.recordFnFPayment);

router.post('/:id/verification-link', checkPermission('employees', 'edit'), ctrl.createVerificationLink);
router.post('/:id/verification-link/revoke', checkPermission('employees', 'edit'), ctrl.revokeVerificationLink);
router.get('/me', ctrl.getSelf);
router.get('/:id',    checkPermission('employees', 'view'),   ctrl.getOne);
router.put(
  '/:id',
  requireSetupComplete,
  checkPermission('employees', 'edit'),
  rejectAadhaarNumberInput,
  checkSensitivePayloadPermission('employees', 'edit_sensitive', ['panNumber', 'uanNumber', 'esiIpNumber', 'disabilityStatus']),
  ctrl.update
);
router.delete(
  '/:id',
  requireSetupComplete,
  checkPermission('employees', 'delete'),
  ctrl.softDelete
);
router.get('/:id/unmask', checkPermission('employees', 'view'), checkSensitivePermission('employees', 'view_sensitive'), ctrl.unmask);

router.post(
  '/:id/restore',
  requireSetupComplete,
  checkPermission('employees', 'edit'),
  ctrl.restore
);

router.get('/:id/photo/consent', ctrl.getPhotoConsent);
router.post('/:id/photo/consent', ctrl.grantPhotoConsent);
router.delete('/:id/photo/consent', ctrl.withdrawPhotoConsent);
router.get('/:id/photo', checkPermission('employees', 'view'), ctrl.getPhoto);

router.put(
  '/:id/photo',
  requireSetupComplete,
  checkPermission('employees', 'edit'),
  (req, res, next) =>
    photoUpload.single('photo')(req, res, (err) => {
      if (err) return sendError(res, 'VALIDATION', err.message || 'File upload failed.', 400);
      next();
    }),
  ctrl.uploadPhoto
);

router.post('/:id/update-request', rejectAadhaarNumberInput, reqCtrl.submit);

router.get('/:id/bank', checkSensitivePermission('employees', 'view_sensitive'), ctrl.getBankAccounts);
router.post(
  '/:id/bank',
  requireSetupComplete,
  checkPermission('employees', 'edit'),
  checkSensitivePermission('employees', 'edit_sensitive'),
  checkSensitivePayloadPermission('employees', 'edit_sensitive', ['accountNumber']),
  ctrl.addBankAccount
);
router.put(
  '/:id/bank/:bid',
  requireSetupComplete,
  checkPermission('employees', 'edit'),
  checkSensitivePermission('employees', 'edit_sensitive'),
  checkSensitivePayloadPermission('employees', 'edit_sensitive', ['accountNumber']),
  ctrl.updateBankAccount
);
router.delete(
  '/:id/bank/:bid',
  requireSetupComplete,
  checkPermission('employees', 'edit'),
  checkSensitivePermission('employees', 'edit_sensitive'),
  ctrl.deleteBankAccount
);

router.get('/:id/documents', checkSensitivePermission('employees', 'view_sensitive'), ctrl.getDocuments);
router.get('/:id/candidate-onboarding-documents', checkSensitivePermission('employees', 'view_sensitive'), ctrl.getCandidateOnboardingDocuments);
router.post(
  '/:id/documents/upload',
  requireSetupComplete,
  checkPermission('employees', 'edit'),
  checkSensitivePermission('employees', 'edit_sensitive'),
  (req, res, next) =>
    documentUpload.single('document')(req, res, (err) => {
      if (err) return sendError(res, 'VALIDATION', err.message || 'Document upload failed.', 400);
      next();
    }),
  validateAndScanEmployeeDocument,
  rejectAadhaarDocumentType,
  ctrl.uploadDocument
);
router.post(
  '/:id/documents/:did/verify',
  requireSetupComplete,
  checkPermission('employees', 'edit'),
  checkSensitivePermission('employees', 'verify_documents'),
  ctrl.verifyDocument
);
router.get(
  '/:id/documents/:did/download',
  checkPermission('employees', 'view'),
  checkSensitivePermission('employees', 'view_sensitive'),
  ctrl.downloadDocument
);
router.post(
  '/:id/documents',
  requireSetupComplete,
  checkPermission('employees', 'edit'),
  checkSensitivePermission('employees', 'edit_sensitive'),
  rejectAadhaarDocumentType,
  ctrl.addDocument
);
router.delete(
  '/:id/documents/:did',
  requireSetupComplete,
  checkPermission('employees', 'edit'),
  checkSensitivePermission('employees', 'edit_sensitive'),
  ctrl.deleteDocument
);

router.post(
  '/:id/create-login',
  requireSetupComplete,
  checkPermission('employees', 'edit'),
  ctrl.createLogin
);
router.put(
  '/:id/toggle-login',
  requireSetupComplete,
  checkPermission('employees', 'edit'),
  ctrl.toggleLogin
);

router.get('/:id/addresses', checkPermission('employees', 'view'), ext('getAddresses'));
router.get('/:id/addresses/:type', checkPermission('employees', 'view'), ext('getAddresses'));
router.put(
  '/:id/addresses/:type',
  requireSetupComplete,
  checkPermission('employees', 'edit'),
  ext('upsertAddress')
);
router.post(
  '/:id/addresses/copy-local',
  requireSetupComplete,
  checkPermission('employees', 'edit'),
  ext('copyLocalAddress')
);

router.get('/:id/education', checkPermission('employees', 'view'), ext('listEducation'));
router.post(
  '/:id/education/bulk',
  requireSetupComplete,
  checkPermission('employees', 'edit'),
  ext('bulkReplaceEducation')
);
router.post(
  '/:id/education',
  requireSetupComplete,
  checkPermission('employees', 'edit'),
  ext('createEducation')
);
router.put(
  '/:id/education/:eid',
  requireSetupComplete,
  checkPermission('employees', 'edit'),
  ext('updateEducation')
);
router.delete(
  '/:id/education/:eid',
  requireSetupComplete,
  checkPermission('employees', 'edit'),
  ext('deleteEducation')
);

router.get('/:id/family/nominee-check', checkPermission('employees', 'view'), ext('checkNomineeTotal'));
router.get('/:id/family', checkPermission('employees', 'view'), ext('listFamily'));
router.post(
  '/:id/family/bulk',
  requireSetupComplete,
  checkPermission('employees', 'edit'),
  ext('bulkReplaceFamily')
);
router.post(
  '/:id/family',
  requireSetupComplete,
  checkPermission('employees', 'edit'),
  ext('createFamilyMember')
);
router.put(
  '/:id/family/:mid',
  requireSetupComplete,
  checkPermission('employees', 'edit'),
  ext('updateFamilyMember')
);
router.delete(
  '/:id/family/:mid',
  requireSetupComplete,
  checkPermission('employees', 'edit'),
  ext('deleteFamilyMember')
);

router.get('/:id/prev-employment', checkPermission('employees', 'view'), ext('listPrevEmployment'));
router.post(
  '/:id/prev-employment/bulk',
  requireSetupComplete,
  checkPermission('employees', 'edit'),
  ext('bulkReplacePrevEmployment')
);
router.post(
  '/:id/prev-employment',
  requireSetupComplete,
  checkPermission('employees', 'edit'),
  ext('createPrevEmployment')
);
router.put(
  '/:id/prev-employment/:pid',
  requireSetupComplete,
  checkPermission('employees', 'edit'),
  ext('updatePrevEmployment')
);
router.delete(
  '/:id/prev-employment/:pid',
  requireSetupComplete,
  checkPermission('employees', 'edit'),
  ext('deletePrevEmployment')
);

module.exports = router;

