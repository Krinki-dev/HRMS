const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const minio = require('../../shared/utils/minio');
const clamavScanner = require('../../shared/utils/clamavScanner');
const { validateEmployeeDocumentBuffer, validateEmployeeDocumentObjectKey, validateEmployeePhotoBuffer, stripEmployeePhotoMetadata } = require('./employeeDocumentValidation');
const svc  = require('./employees.service');
const emailSvc = require('../../shared/utils/emailService');
const eventNotifier = require('../notifications/event-notifier.service');
const logger = require('../../shared/utils/logger');
const { sendSuccess, sendError, ERROR_CODES } = require('../../shared/utils/response');
const { escapeCsvCell: escapeCsv } = require('../../shared/utils/csvSafety');
const { EMPLOYEE_WORKBOOK_SCHEMA } = require('./employee-workbook.schema');
const { buildEmployeeWorkbook, parseEmployeeWorkbook } = require('./employeeWorkbookXlsx');
const { validateWorkbookData, IMPORT_MODES } = require('../../shared/import-export/workbookSchema');
const candidateVerification = require('../recruitment/candidateVerification.service');
const { resolveCompanyId, resolveCentralTenantId } = require('../../shared/utils/tenantResolver');
const { resolveEmployeeDataScope, HR_DATA_ROLES, MANAGER_ROLES } = require('../../shared/utils/employeeDataScope');
const { isTrustedSystemRole } = require('../../shared/utils/isTrustedSystemRole');

const WORKBOOK_APPROVAL_TTL_MS = 15 * 60 * 1000;
function createWorkbookApprovalToken({ companyId, userId, fileDigest, mode }) {
  const secret = process.env.JWT_ACCESS_SECRET;
  if (!secret) throw new Error('WORKBOOK_APPROVAL_SIGNING_UNAVAILABLE');
  const nonce = crypto.randomBytes(18).toString('hex');
  const payload = Buffer.from(JSON.stringify({ companyId, userId, fileDigest, mode, nonce, expiresAt: Date.now() + WORKBOOK_APPROVAL_TTL_MS })).toString('base64url');
  const signature = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return payload + '.' + signature;
}
function verifyWorkbookApprovalToken(token) {
  const secret = process.env.JWT_ACCESS_SECRET;
  if (!secret || typeof token !== 'string') throw new Error('WORKBOOK_APPROVAL_REQUIRED');
  const parts = token.split('.');
  if (parts.length !== 2) throw new Error('WORKBOOK_APPROVAL_REQUIRED');
  const expected = crypto.createHmac('sha256', secret).update(parts[0]).digest();
  let supplied;
  try { supplied = Buffer.from(parts[1], 'base64url'); } catch { throw new Error('WORKBOOK_APPROVAL_REQUIRED'); }
  if (supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected)) throw new Error('WORKBOOK_APPROVAL_REQUIRED');
  let payload;
  try { payload = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')); } catch { throw new Error('WORKBOOK_APPROVAL_REQUIRED'); }
  if (!payload.expiresAt || payload.expiresAt < Date.now()) throw new Error('WORKBOOK_APPROVAL_EXPIRED');
  return payload;
}


const wrap = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (e) {
    if (e.message === 'NOT_FOUND')
      return sendError(res, ERROR_CODES.NOT_FOUND,  'Employee not found.', 404);
    if (e.message === 'INVALID_DOCUMENT_STORAGE_OWNERSHIP')
      return sendError(res, ERROR_CODES.VALIDATION, 'Document storage reference is invalid for this company.', 400);
    if (e.message === 'INVALID_PHOTO_STORAGE_OWNERSHIP')
      return sendError(res, ERROR_CODES.VALIDATION, 'Photo storage reference is invalid for this company.', 400);
    if (e.message === 'EMPLOYEE_PHOTO_CONSENT_REQUIRED')
      return sendError(res, ERROR_CODES.FORBIDDEN, 'The employee must grant photo consent before a photo can be uploaded.', 403);
    if (e.message === 'PHOTO_WITHDRAWAL_CLEANUP_FAILED')
      return sendError(res, ERROR_CODES.SERVER, 'Consent was withdrawn and the photo was removed from the profile, but storage cleanup needs administrator attention.', 503);
    if (e.message === 'PHOTO_CONSENT_AUDIT_FAILED' || e.message === 'PHOTO_CONSENT_AUDIT_ACTOR_REQUIRED')
      return sendError(res, ERROR_CODES.SERVER, 'Photo consent or update could not be safely recorded. Please retry.', 503);
    if (e.message === 'MALWARE_DETECTED')
      return sendError(res, ERROR_CODES.VALIDATION, 'The uploaded document failed malware scanning.', 422);
    if (['MALWARE_SCANNER_NOT_CONFIGURED', 'MALWARE_SCANNER_TIMEOUT', 'MALWARE_SCANNER_INVALID_RESPONSE', 'MALWARE_SCANNER_UNAVAILABLE'].includes(e.message))
      return sendError(res, ERROR_CODES.SERVER, 'Secure document scanning is temporarily unavailable. Try again later.', 503);
    if (e.message === 'NOT_FOUND_OR_NOT_DELETED')
      return sendError(res, ERROR_CODES.NOT_FOUND,  'Employee not found in deleted records.', 404);
    if (e.message === 'EMPLOYEE_EXIT_COMPLETED')
      return sendError(res, ERROR_CODES.CONFLICT, 'An employee with an existing exit process cannot be restored. Resolve the exit process first.', 409);
    if (e.message === 'INVALID_EMPLOYMENT_STATUS_TRANSITION' || e.message === 'EMPLOYMENT_TERMINATED')
      return sendError(res, ERROR_CODES.VALIDATION, 'Login and employment status cannot be reactivated after a terminal employment state.', 409);
    if (e.message === 'INVALID_EMPLOYMENT_DATE')
      return sendError(res, ERROR_CODES.VALIDATION, 'Enter valid employment dates: date of birth must be before joining, and leaving/probation/confirmation dates cannot precede joining.', 400);
    if (e.message === 'INVALID_REFERENCE')
      return sendError(res, ERROR_CODES.VALIDATION, 'Department, designation, branch, or reporting manager must belong to this company.', 400);
    if (e.message === 'DUPLICATE_CODE')
      return sendError(res, ERROR_CODES.VALIDATION, 'Employee code already exists. Leave blank for auto-generation.', 400);
    if (e.message === 'INVALID_BANK_ACCOUNT')
      return sendError(res, ERROR_CODES.VALIDATION, 'Enter a bank name, account number, and valid 11-character Indian IFSC code.', 400);
    if (e.message === 'INVALID_ACCESS_AUDIT_ACTOR')
      return sendError(res, ERROR_CODES.FORBIDDEN, 'An authenticated actor is required to access sensitive employee data.', 403);
    if (e.message === 'DOCUMENT_ACCESS_AUDIT_FAILED')
      return sendError(res, ERROR_CODES.SERVER, 'Sensitive data access could not be audited; the request was blocked.', 503);
    if (e.message === 'NO_EMAIL')
      return sendError(res, ERROR_CODES.VALIDATION, 'No email found for this employee. Add an email first.', 400);
    if (e.message === 'EMAIL_EXISTS')
      return sendError(res, ERROR_CODES.DUPLICATE,  'This email is already used by another login account.', 409);
    if (e.message === 'LOGIN_EXISTS')
      return sendError(res, ERROR_CODES.DUPLICATE,  'This employee already has a login account.', 409);
    if (e.message === 'NO_ROLE')
      return sendError(res, ERROR_CODES.SERVER,     'No role configured. Ask admin to create an Employee role.', 500);
    if (e.message === 'NO_LOGIN')
      return sendError(res, ERROR_CODES.NOT_FOUND,  'No login account found for this employee.', 404);
    console.error('[Employees]', e.message, '\n', e.stack);
    sendError(res, ERROR_CODES.SERVER,
      process.env.NODE_ENV === 'development'
        ? `Server error: ${e.message}`
        : 'Something went wrong. Check server logs.',
      500);
  }
};

const actor = (req) => ({ userId: req.user?.id, ip: req.ip });

module.exports = {

  list: wrap(async (req, res) => {
    const result = await svc.list(req.db, req.user.companyId, req.query);
    res.json({ success: true, ...result });
  }),

  getOne: wrap(async (req, res) => {
    sendSuccess(res, await svc.getOne(req.db, req.user.companyId, req.params.id));
  }),

  getSelf: wrap(async (req, res) => {
    if (!req.user?.employeeId) return sendError(res, ERROR_CODES.NOT_FOUND, 'No employee profile is linked to this account.', 404);
    res.setHeader('Cache-Control', 'private, no-store');
    sendSuccess(res, await svc.getOne(req.db, req.user.companyId, req.user.employeeId));
  }),

  createVerificationLink: wrap(async (req, res) => {
    const configuredFrontendUrl = process.env.FRONTEND_URL || process.env.APP_URL;
    let baseUrl;
    try {
      const parsedUrl = new URL(configuredFrontendUrl);
      if (!['http:', 'https:'].includes(parsedUrl.protocol) || parsedUrl.username || parsedUrl.password) throw new Error('INVALID_FRONTEND_URL');
      if (process.env.NODE_ENV === 'production' && parsedUrl.protocol !== 'https:') throw new Error('HTTPS_REQUIRED');
      baseUrl = parsedUrl.origin;
    } catch {
      return sendError(res, ERROR_CODES.SERVER, 'A valid HTTPS frontend URL must be configured for employee links.', 500);
    }
    res.set('Cache-Control', 'no-store');
    res.set('Referrer-Policy', 'no-referrer');
    const result = await candidateVerification.issueEmployeeVerificationLink({
      db: req.db,
      companyId: resolveCompanyId(req),
      centralTenantId: resolveCentralTenantId(req),
      employeeId: req.params.id,
      issuedBy: req.user.id,
      baseUrl,
    });
    sendSuccess(res, result, 'Employee verification link created. Share it directly with the employee.', 201);
  }),

  revokeVerificationLink: wrap(async (req, res) => {
    const revoked = await candidateVerification.revokeEmployeeVerificationLink({
      db: req.db,
      companyId: resolveCompanyId(req),
      centralTenantId: resolveCentralTenantId(req),
      employeeId: req.params.id,
    });
    sendSuccess(res, { revoked }, 'Unused employee verification link revoked.');
  }),

  create: wrap(async (req, res) => {
    const { firstName, lastName } = req.body;
    if (!firstName?.trim()) return sendError(res, ERROR_CODES.VALIDATION, 'First name is required.', 400);
    if (!lastName?.trim())  return sendError(res, ERROR_CODES.VALIDATION, 'Last name is required.', 400);
    const created = await svc.create(req.db, req.user.companyId, req.body, actor(req));
    eventNotifier.notifyEmployeeCreated({
      db: req.db,
      tenantId: req.user.centralTenantId,
      companyId: req.user.companyId,
      employee: created,
      actorLabel: req.user?.email,
    }).catch((err) => logger.warn('[Employees/Create] Notification failed', { error: err.message }));
    sendSuccess(res, created, 'Employee created.', 201);
  }),

  update: wrap(async (req, res) => {
    const updated = await svc.update(req.db, req.user.companyId, req.params.id, req.body, actor(req));
    eventNotifier.notifyEmployeeUpdated({
      db: req.db,
      tenantId: req.user.centralTenantId,
      companyId: req.user.companyId,
      employee: updated,
      actorLabel: req.user?.email,
    }).catch((err) => logger.warn('[Employees/Update] Notification failed', { error: err.message }));
    sendSuccess(res, updated, 'Employee updated.');
  }),

  softDelete: wrap(async (req, res) => {
    await svc.softDelete(req.db, req.user.companyId, req.params.id, actor(req));
    sendSuccess(res, null, 'Employee removed.');
  }),

  restore: wrap(async (req, res) => {
    await svc.restore(req.db, req.user.companyId, req.params.id, actor(req));
    sendSuccess(res, null, 'Employee restored.');
  }),

  listDeleted: wrap(async (req, res) => {
    sendSuccess(res, await svc.listDeleted(req.db, req.user.companyId, req.query));
  }),

  unmask: wrap(async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Pragma', 'no-cache');
    sendSuccess(res, await svc.unmask(req.db, req.user.companyId, req.params.id, actor(req)));
  }),

  getPhotoConsent: wrap(async (req, res) => {
    if (!req.user?.employeeId || req.user.employeeId !== req.params.id) {
      return sendError(res, ERROR_CODES.FORBIDDEN, 'Only the employee may view their own photo-consent status.', 403);
    }
    const result = await svc.getPhotoConsent(req.db, req.user.companyId, req.params.id);
    res.setHeader('Cache-Control', 'private, no-store');
    sendSuccess(res, result);
  }),

  grantPhotoConsent: wrap(async (req, res) => {
    if (!req.user?.employeeId || req.user.employeeId !== req.params.id) {
      return sendError(res, ERROR_CODES.FORBIDDEN, 'Only the employee may grant consent for their own photo.', 403);
    }
    const result = await svc.recordPhotoConsent(req.db, req.user.companyId, req.params.id, {
      ...actor(req),
      userAgent: req.get('user-agent'),
      noticeVersion: req.body?.noticeVersion,
    });
    sendSuccess(res, result, 'Employee photo consent recorded.');
  }),

  withdrawPhotoConsent: wrap(async (req, res) => {
    if (!req.user?.employeeId || req.user.employeeId !== req.params.id) {
      return sendError(res, ERROR_CODES.FORBIDDEN, 'Only the employee may withdraw consent for their own photo.', 403);
    }
    const result = await svc.withdrawPhotoConsent(req.db, req.user.companyId, req.params.id, actor(req));
    sendSuccess(res, result, 'Photo consent withdrawn and photo removal requested.');
  }),

  getPhoto: wrap(async (req, res) => {
    const source = await svc.getPhotoSource(req.db, req.user.companyId, req.params.id);
    const photoPath = source.storage === 'object' ? source.objectName : source.filePath;
    const buffer = source.storage === 'object'
      ? await minio.getObjectBuffer(source.objectName, 5 * 1024 * 1024)
      : await fs.promises.readFile(source.filePath);
    const mimeTypeByExtension = {
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.webp': 'image/webp',
      '.gif': 'image/gif',
    };
    const mimeType = mimeTypeByExtension[path.extname(photoPath).toLowerCase()];
    if (!mimeType || !validateEmployeePhotoBuffer(buffer, mimeType)) {
      return sendError(res, ERROR_CODES.NOT_FOUND, 'Employee photo not found.', 404);
    }
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', 'inline');
    res.send(buffer);
  }),

  uploadPhoto: wrap(async (req, res) => {
    if (!req.file?.buffer) return sendError(res, ERROR_CODES.VALIDATION, 'No file uploaded.', 400);

    let buffer = req.file.buffer;
    if (!validateEmployeePhotoBuffer(buffer, req.file.mimetype)) {
      return sendError(res, ERROR_CODES.VALIDATION, 'The file content does not match an allowed JPEG, PNG, WebP, or GIF image.', 400);
    }

    try {
      buffer = stripEmployeePhotoMetadata(buffer, req.file.mimetype);
    } catch (error) {
      return sendError(res, ERROR_CODES.VALIDATION, 'The uploaded image is malformed or could not be safely sanitized.', 400);
    }

    try {
      await clamavScanner.scanBuffer(buffer);
    } catch (error) {
      if (error.message === 'MALWARE_DETECTED') throw error;
      const scannerError = new Error('MALWARE_SCANNER_UNAVAILABLE');
      scannerError.cause = error;
      throw scannerError;
    }

    const extensionByMime = {
      'image/jpeg': '.jpg',
      'image/png': '.png',
      'image/webp': '.webp',
      'image/gif': '.gif',
    };
    const objectName = await minio.uploadFile(
      req.user.companyId,
      'employee-photos',
      buffer,
      `photo${extensionByMime[req.file.mimetype]}`,
      req.file.mimetype
    );

    try {
      const result = await svc.updatePhoto(req.db, req.user.companyId, req.params.id, objectName, actor(req));
      sendSuccess(res, result, 'Photo updated.');
    } catch (error) {
      await minio.deleteFile(objectName).catch((cleanupError) => {
        logger.warn('[Employees/Photo] Failed to clean up unreferenced upload', {
          companyId: req.user.companyId,
          employeeId: req.params.id,
          error: cleanupError.message,
        });
      });
      if (error.message === 'EMPLOYEE_PHOTO_CONSENT_REQUIRED') {
        return sendError(res, ERROR_CODES.FORBIDDEN, 'The employee must grant photo consent before a photo can be uploaded.', 403);
      }
      throw error;
    }
  }),

  getBankAccounts: wrap(async (req, res) => {
    sendSuccess(res, await svc.getBankAccounts(req.db, req.user.companyId, req.params.id, actor(req)));
  }),
  addBankAccount: wrap(async (req, res) => {
    if (!req.body.bankName || !req.body.accountNumber || !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(String(req.body.ifscCode || '').toUpperCase()))
      return sendError(res, ERROR_CODES.VALIDATION, 'Bank name, account number, and a valid 11-character Indian IFSC code are required.', 400);
    sendSuccess(res, await svc.addBankAccount(req.db, req.user.companyId, req.params.id, req.body), 'Bank account added.');
  }),
  updateBankAccount: wrap(async (req, res) => {
    sendSuccess(res, await svc.updateBankAccount(req.db, req.user.companyId, req.params.id, req.params.bid, req.body), 'Updated.');
  }),
  deleteBankAccount: wrap(async (req, res) => {
    await svc.deleteBankAccount(req.db, req.user.companyId, req.params.id, req.params.bid);
    sendSuccess(res, null, 'Bank account removed.');
  }),

  getDocuments: wrap(async (req, res) => {
    sendSuccess(res, await svc.getDocuments(req.db, req.user.companyId, req.params.id, actor(req)));
  }),
  getCandidateOnboardingDocuments: wrap(async (req, res) => {
    sendSuccess(res, await svc.getCandidateOnboardingDocuments(req.db, req.user.companyId, req.params.id, { userId: req.user.id, ip: req.ip }));
  }),
  addDocument: wrap(async (req, res) => {
    if (!req.body.documentType || !req.body.documentName)
      return sendError(res, ERROR_CODES.VALIDATION, 'Document type and name are required.', 400);
    sendSuccess(res, await svc.addDocument(req.db, req.user.companyId, req.params.id, req.body), 'Document added.');
  }),
  uploadDocument: wrap(async (req, res) => {
    if (!req.file) return sendError(res, ERROR_CODES.VALIDATION, 'Select a PDF, JPEG, or PNG document.', 400);
    if (!req.body.documentType || !req.body.documentName?.trim()) {
      return sendError(res, ERROR_CODES.VALIDATION, 'Document type and name are required.', 400);
    }
    if (!validateEmployeeDocumentBuffer(req.file.buffer, req.file.mimetype)) {
      return sendError(res, ERROR_CODES.VALIDATION, 'The file content does not match an allowed PDF, JPEG, or PNG document.', 400);
    }
    try {
      await clamavScanner.scanBuffer(req.file.buffer);
    } catch (error) {
      if (error.message === 'MALWARE_DETECTED') throw error;
      const scannerError = new Error('MALWARE_SCANNER_UNAVAILABLE');
      scannerError.cause = error;
      throw scannerError;
    }
    const objectName = await minio.uploadFile(
      req.user.companyId,
      'employee-documents',
      req.file.buffer,
      req.file.originalname,
      req.file.mimetype
    );
    try {
      const document = await svc.addDocument(req.db, req.user.companyId, req.params.id, {
        documentType: req.body.documentType,
        documentName: req.body.documentName.trim(),
        documentNumber: req.body.documentNumber || null,
        fileName: req.file.originalname,
        fileUrl: objectName,
        expiryDate: req.body.expiryDate || null,
      });
      sendSuccess(res, document, 'Document uploaded.', 201);
    } catch (error) {
      await minio.deleteFile(objectName).catch(() => {});
      throw error;
    }
  }),

  verifyDocument: wrap(async (req, res) => {
    const result = await svc.verifyDocument(
      req.db, req.user.companyId, req.params.id, req.params.did, actor(req), req.ip
    );
    sendSuccess(res, result, 'Document verified.');
  }),

  downloadDocument: wrap(async (req, res) => {
    const document = await svc.getDocumentFile(req.db, req.user.companyId, req.params.id, req.params.did, actor(req));
    if (!document.file_url) return sendError(res, ERROR_CODES.NOT_FOUND, 'No file is attached to this document.', 404);
    if (!document.file_url || /^https?:\/\//i.test(document.file_url)) {
      return sendError(res, ERROR_CODES.NOT_FOUND, 'No private file is attached to this document.', 404);
    }
    if (!validateEmployeeDocumentObjectKey(req.user.companyId, document.file_url)) {
      logger.warn('[Employees/DocumentDownload] Rejected object key outside authenticated company prefix', {
        documentId: document.id,
        companyId: req.user.companyId,
      });
      return sendError(res, ERROR_CODES.NOT_FOUND, 'Document file is unavailable.', 404);
    }
    const fileName = path.basename(document.file_name || document.file_url).replace(/["\\\\\r\n]/g, '_');
    const ext = path.extname(fileName).toLowerCase();
    const contentType = ext === '.pdf' ? 'application/pdf'
      : ['.jpg', '.jpeg'].includes(ext) ? 'image/jpeg'
      : ext === '.png' ? 'image/png' : 'application/octet-stream';
    let stream;
    try {
      stream = await new Promise((resolve, reject) => {
        minio.minioClient.getObject(minio.BUCKET_NAME, document.file_url, (error, objectStream) => {
          if (error) reject(error);
          else resolve(objectStream);
        });
      });
    } catch (error) {
      logger.warn('[Employees/DocumentDownload] Object unavailable', { documentId: document.id, error: error.message });
      return sendError(res, ERROR_CODES.NOT_FOUND, 'Document file is unavailable.', 404);
    }
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    stream.on('error', (error) => {
      logger.error('[Employees/DocumentDownload] Stream failed', { documentId: document.id, error: error.message });
      if (!res.headersSent) res.status(500).end();
      else res.destroy(error);
    });
    return stream.pipe(res);
  }),

  deleteDocument: wrap(async (req, res) => {
    await svc.deleteDocument(req.db, req.user.companyId, req.params.id, req.params.did);
    sendSuccess(res, null, 'Document removed.');
  }),

  createLogin: wrap(async (req, res) => {
    const loginResult = await svc.createLogin(req.db, req.user.companyId, req.params.id, req.body, actor(req));

    const loginUrl = process.env.FRONTEND_URL
      || (req.tenant?.subdomain
        ? `https://${req.tenant.subdomain}.syntern.in/login`
        : 'http://localhost:5173/login');

    try {
      await emailSvc.sendWelcome(req.db, req.user.companyId, {
        name:         loginResult.email,
        email:        loginResult.email,
        tempPassword: loginResult.tempPassword,
        loginUrl,
      });
    } catch (err) {
      logger.error('[Employees/CreateLogin] Welcome email failed', { error: err.message, email: loginResult.email });
    }

    eventNotifier.notifyEmployeeLoginProvisioned({
      db: req.db,
      tenantId: req.user.centralTenantId,
      companyId: req.user.companyId,
      employeeId: req.params.id,
      loginEmail: loginResult.email,
      actorLabel: req.user?.email,
    }).catch((err) => logger.warn('[Employees/CreateLogin] Notification failed', { error: err.message }));

    sendSuccess(res, loginResult, 'Login created and welcome email triggered.');
  }),
  toggleLogin: wrap(async (req, res) => {
    const result = await svc.toggleLogin(req.db, req.user.companyId, req.params.id);
    eventNotifier.notifyEmployeeLoginToggled({
      db: req.db,
      tenantId: req.user.centralTenantId,
      companyId: req.user.companyId,
      employeeId: req.params.id,
      isActive: result.isActive,
      actorLabel: req.user?.email,
    }).catch((err) => logger.warn('[Employees/ToggleLogin] Notification failed', { error: err.message }));
    sendSuccess(res, result, 'Login status updated.');
  }),

  bulkImport: wrap(async (req, res) => {
    const { rows } = req.body;

    if (!rows)               return sendError(res, ERROR_CODES.VALIDATION, 'Missing "rows" array in request body.', 400);
    if (!Array.isArray(rows)) return sendError(res, ERROR_CODES.VALIDATION, '"rows" must be an array.', 400);
    if (rows.length === 0)    return sendError(res, ERROR_CODES.VALIDATION, 'No rows provided.', 400);

    const MAX_ROWS = 1000;
    if (rows.length > MAX_ROWS)
      return sendError(res, ERROR_CODES.VALIDATION, `Too many rows. Maximum ${MAX_ROWS}, got ${rows.length}.`, 400);

    const errors = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (!row.firstName?.toString().trim()) errors.push(`Row ${i + 1}: firstName is required`);
      if (!row.lastName?.toString().trim())  errors.push(`Row ${i + 1}: lastName is required`);
      if (errors.length >= 5) break;
    }
    if (errors.length > 0)
      return sendError(res, ERROR_CODES.VALIDATION, `Validation errors: ${errors.join('; ')}`, 400);

    const result = await svc.bulkImport(req.db, req.user.companyId, rows, actor(req));
    sendSuccess(res, result, `Imported ${result.success} employees successfully.`, 201);
  }),


  previewWorkbookImport: wrap(async (req, res) => {
    if (!req.file?.buffer) return sendError(res, ERROR_CODES.VALIDATION, 'Select an .xlsx workbook to preview.', 400);
    const mode = String(req.body?.mode || 'create-only');
    if (!IMPORT_MODES.includes(mode)) return sendError(res, ERROR_CODES.VALIDATION, 'Unsupported import mode.', 400);
    try {
      const parsed = parseEmployeeWorkbook(req.file.buffer, EMPLOYEE_WORKBOOK_SCHEMA);
      const validation = validateWorkbookData(EMPLOYEE_WORKBOOK_SCHEMA, parsed.sheets, { mode });
      const fileDigest = crypto.createHash('sha256').update(req.file.buffer).digest('hex');
      const writableSheets = new Set(['Employees', 'ContactDetails', 'Addresses', 'Family', 'Education', 'PreviousEmployment']);
      const unsupportedRows = Object.entries(parsed.sheets).filter(([name, rows]) => !writableSheets.has(name) && rows.length > 0);
      const employeeCount = parsed.sheets.Employees?.length || 0;
      const limitExceeded = validation.rowCount > 5000 || employeeCount > 1000;
      const dbPreview = mode === 'create-only' ? { existingCount: 0, missingCount: employeeCount, errors: [] }
        : await svc.previewWorkbookChanges(req.db, req.user.companyId, parsed.sheets, mode);
      const errors = validation.errors.concat(dbPreview.errors || []);
      const valid = validation.valid && errors.length === 0;
      const commitSupported = valid && employeeCount > 0 && unsupportedRows.length === 0 && !limitExceeded;
      const previewToken = commitSupported
        ? createWorkbookApprovalToken({ companyId: req.user.companyId, userId: req.user.id, fileDigest, mode }) : null;
      let commitReason = null;
      if (!commitSupported) {
        if (limitExceeded) commitReason = 'A workbook commit is limited to 1,000 employees and 5,000 total data rows.';
        else if (unsupportedRows.length) commitReason = 'Clear read-only worksheets before committing: ' + unsupportedRows.map(([name]) => name).join(', ') + '.';
        else if (errors.length) commitReason = 'Resolve the validation and employee matching errors before committing.';
        else commitReason = 'Add at least one employee row before committing.';
      } else commitReason = 'A different user with Employees Edit permission must approve and commit this workbook.';
      sendSuccess(res, {
        valid, mode, rowCount: validation.rowCount,
        sheetCounts: Object.fromEntries(Object.entries(parsed.sheets).map(([name, rows]) => [name, rows.length])),
        errorCount: errors.length, errors: errors.slice(0, 500), fileDigest, commitSupported, previewToken,
        existingEmployees: dbPreview.existingCount, newEmployees: dbPreview.missingCount,
        approvalRequired: mode !== 'create-only', commitReason,
      }, valid ? (mode === 'create-only' ? 'Workbook structure is valid. Create-only import is ready.'
        : 'Workbook structure and employee matching are valid. A separate approver is required to commit changes.')
        : 'Workbook contains validation or employee matching errors. No records have been changed.');
    } catch (error) {
      return sendError(res, ERROR_CODES.VALIDATION, error.message || 'Invalid XLSX workbook.', 400);
    }
  }),


  commitWorkbookImport: wrap(async (req, res) => {
    if (!req.file?.buffer) return sendError(res, ERROR_CODES.VALIDATION, 'Select the same .xlsx workbook that passed preview.', 400);
    const suppliedDigest = String(req.body?.fileDigest || '').trim().toLowerCase();
    const actualDigest = crypto.createHash('sha256').update(req.file.buffer).digest('hex');
    if (!/^[a-f0-9]{64}$/.test(suppliedDigest) || suppliedDigest !== actualDigest) return sendError(res, ERROR_CODES.CONFLICT, 'The workbook changed after preview. Generate a new preview before committing.', 409);
    const mode = String(req.body?.mode || 'create-only');
    if (!IMPORT_MODES.includes(mode)) return sendError(res, ERROR_CODES.VALIDATION, 'Unsupported import mode.', 400);
    try {
      const parsed = parseEmployeeWorkbook(req.file.buffer, EMPLOYEE_WORKBOOK_SCHEMA);
      const validation = validateWorkbookData(EMPLOYEE_WORKBOOK_SCHEMA, parsed.sheets, { mode });
      if (!validation.valid) return sendError(res, ERROR_CODES.VALIDATION, 'Workbook validation failed. No employee data was changed.', 400, validation.errors.slice(0, 500));
      const writableSheets = new Set(['Employees', 'ContactDetails', 'Addresses', 'Family', 'Education', 'PreviousEmployment']);
      const unsupportedRows = Object.entries(parsed.sheets).filter(([name, rows]) => !writableSheets.has(name) && rows.length > 0);
      if (unsupportedRows.length) return sendError(res, ERROR_CODES.VALIDATION, 'Read-only worksheets must remain empty: ' + unsupportedRows.map(([name]) => name).join(', ') + '.', 400);
      if (validation.rowCount > 5000 || (parsed.sheets.Employees || []).length > 1000) return sendError(res, ERROR_CODES.VALIDATION, 'A workbook commit is limited to 1,000 employees and 5,000 total data rows.', 400);
      const approval = verifyWorkbookApprovalToken(req.body?.previewToken);
      if (approval.companyId !== req.user.companyId || approval.fileDigest !== actualDigest || approval.mode !== mode) return sendError(res, ERROR_CODES.CONFLICT, 'The approval token does not match this company, workbook or import mode. Preview again.', 409);
      if (!approval.userId || approval.userId === req.user.id) return sendError(res, ERROR_CODES.FORBIDDEN, 'A different authorized user must approve and commit this workbook.', 403);
      const approvedActor = {
        ...actor(req), approverUserId: req.user.id, importerUserId: approval.userId,
        fileDigest: actualDigest, approvalNonce: approval.nonce,
      };
      const result = mode === 'create-only'
        ? await svc.bulkCreateWorkbookEmployees(req.db, req.user.companyId, parsed.sheets, approvedActor)
        : await svc.applyWorkbookChanges(req.db, req.user.companyId, parsed.sheets, mode, approvedActor);
      sendSuccess(res, { ...result, fileDigest: actualDigest, mode }, 'Workbook import committed: ' + (result.created || 0) + ' created, ' + (result.updated || 0) + ' updated.', mode === 'create-only' ? 201 : 200);
    } catch (error) {
      const message = error.message || 'Workbook import failed.';
      if (message.startsWith('WORKBOOK_') || ['DUPLICATE_CODE', 'INVALID_REFERENCE', 'INVALID_EMPLOYMENT_DATE', 'INVALID_WORKBOOK_ROWS', 'INVALID_EMPLOYMENT_STATUS_TRANSITION', 'WORKBOOK_JOINING_DATE_IMMUTABLE', 'WORKBOOK_APPROVAL_REPLAYED'].includes(message)) return sendError(res, ERROR_CODES.VALIDATION, message, 400);
      if (message === 'WORKBOOK_APPROVAL_REQUIRED' || message === 'WORKBOOK_APPROVAL_EXPIRED') return sendError(res, ERROR_CODES.FORBIDDEN, message === 'WORKBOOK_APPROVAL_EXPIRED' ? 'Workbook approval expired. Generate a fresh preview.' : 'A valid second-person approval is required.', 403);
      if (message === 'WORKBOOK_APPROVAL_SIGNING_UNAVAILABLE') return sendError(res, ERROR_CODES.SERVER, 'Secure workbook approval is unavailable. Configure the access-token signing secret.', 503);
      throw error;
    }
  }),

  downloadWorkbookTemplate: (req, res) => {
    const workbook = buildEmployeeWorkbook(EMPLOYEE_WORKBOOK_SCHEMA);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="employees_import_template.xlsx"');
    res.setHeader('Content-Length', workbook.length);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(workbook);
  },

  downloadTemplate: (req, res) => {
    const headers = [
      'employeeCode', 'firstName', 'lastName', 'middleName',
      'phone', 'personalEmail', 'workEmail',
      'dateOfJoining', 'employmentType', 'status',
      'dateOfBirth', 'gender', 'maritalStatus', 'bloodGroup',
      'fatherName', 'motherName', 'spouseName',
      'emergencyContactName', 'emergencyContactPhone', 'emergencyContactRel',
      'departmentName', 'designationName', 'branchName',
      'probationEndDate',
    ];
    const example = [
      '', 'Ravi', 'Sharma', 'Kumar',
      '9876543210', 'ravi@gmail.com', 'ravi@company.com',
      '2024-01-15', 'full_time', 'active',
      '1990-05-15', 'male', 'married', 'B+',
      'Ram Sharma', 'Sita Sharma', 'Priya Sharma',
      'Anil Sharma', '9999888877', 'Father',
      'Engineering', 'Software Engineer', 'Head Office',
      '',
    ].join(',');
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="employee_import_template.csv"');
    res.send(headers.join(',') + '\n' + example);
  },

  downloadExportWorkbook: wrap(async (req, res) => {
    const { search, status, type } = req.query;
    const operationalUser = req.user.is_platform_admin === true ? null : await req.db.users.findFirst({
      where: { id: req.user.id, company_id: req.user.companyId, deleted_at: null },
      select: { id: true, role: { select: { name: true, is_system: true, deleted_at: true } } },
    });
    const trustedScopeRole = isTrustedSystemRole(operationalUser, HR_DATA_ROLES)
      || isTrustedSystemRole(operationalUser, MANAGER_ROLES);
    const scopedOperationalUser = trustedScopeRole ? operationalUser
      : { ...operationalUser, role: { ...operationalUser?.role, name: 'employee' } };
    const exportScope = await resolveEmployeeDataScope(req.db, req.user.companyId, {
      isPlatformAdmin: req.user.is_platform_admin === true,
      employeeId: req.user.employeeId,
      operationalUser: scopedOperationalUser,
    });
    const employees = await svc.exportWorkbookData(req.db, req.user.companyId, {
      search, status, type, employeeIds: exportScope.isHR ? undefined : exportScope.employeeIds,
    });
    const date = (value) => value ? new Date(value).toISOString().slice(0, 10) : '';
    const sheets = {
      Employees: employees.map((employee) => ({
        employeeCode: employee.employee_code,
        firstName: employee.first_name,
        lastName: employee.last_name,
        middleName: employee.middle_name || '',
        fatherName: employee.father_name || '',
        motherName: employee.mother_name || '',
        spouseName: employee.spouse_name || '',
        dateOfBirth: date(employee.date_of_birth),
        dateOfJoining: date(employee.date_of_joining),
        probationEndDate: date(employee.probation_end_date),
        gender: employee.gender || '',
        maritalStatus: employee.marital_status || '',
        bloodGroup: employee.blood_group || '',
        employmentType: employee.employment_type || 'full_time',
        departmentName: employee.department?.company_id === employee.company_id ? employee.department.name : '',
        designationName: employee.designation?.company_id === employee.company_id ? employee.designation.name : '',
        branchName: employee.branch?.company_id === employee.company_id ? employee.branch.name : '',
        managerEmployeeCode: employee.manager?.company_id === employee.company_id ? employee.manager.employee_code : '',
      })),
      ContactDetails: employees.map((employee) => ({
        employeeCode: employee.employee_code,
        phone: employee.phone || '',
        personalEmail: employee.personal_email || '',
        workEmail: employee.work_email || '',
        emergencyContactName: employee.emergency_contact_name || '',
        emergencyContactPhone: employee.emergency_contact_phone || '',
        emergencyContactRel: employee.emergency_contact_rel || '',
      })),
      Addresses: employees.flatMap((employee) => (employee.addresses || []).map((row) => ({
        employeeCode: employee.employee_code, recordId: row.id, addressType: row.address_type,
        houseNo: row.house_no || '', street: row.street || '', villageCity: row.village_city || '',
        district: row.district || '', state: row.state || '', country: row.country || '', pincode: row.pincode || '',
      }))),
      Family: employees.flatMap((employee) => (employee.family_members || []).map((row) => ({
        employeeCode: employee.employee_code, recordId: row.id, name: row.name, relationship: row.relationship,
        dateOfBirth: date(row.date_of_birth), age: row.age ?? '', gender: row.gender || '',
        isDependent: row.is_dependent, isNominee: row.is_nominee, nomineePercentage: row.nominee_percentage,
        nomineeFor: row.nominee_for || '', isMinor: row.is_minor, guardianName: row.guardian_name || '',
        guardianRelation: row.guardian_relation || '', disabilityStatus: row.disability_status,
      }))),
      Education: employees.flatMap((employee) => (employee.education || []).map((row) => ({
        employeeCode: employee.employee_code, recordId: row.id, eduLevel: row.edu_level, courseType: row.course_type || '',
        streamSubject: row.stream_subject || '', courseName: row.course_name || '',
        institutionName: row.institution_name || '', boardUniversity: row.board_university || '',
        passingYear: row.passing_year ?? '', percentage: row.percentage ?? '', grade: row.grade || '',
        rollNumber: row.roll_number || '', isCurrent: row.is_current,
      }))),
      PreviousEmployment: employees.flatMap((employee) => (employee.prev_employment || []).map((row) => ({
        employeeCode: employee.employee_code, recordId: row.id, isFresher: row.is_fresher,
        organizationName: row.organization_name || '', designation: row.designation || '',
        department: row.department || '', joiningDate: date(row.joining_date), leavingDate: date(row.leaving_date),
        lastCtc: row.last_ctc == null ? '' : Number(row.last_ctc) / 100,
        reasonForLeaving: row.reason_for_leaving || '', referenceName: row.reference_name || '',
        referencePhone: row.reference_phone || '',
      }))),
    };
    const workbook = buildEmployeeWorkbook(EMPLOYEE_WORKBOOK_SCHEMA, sheets, { includeInstructions: true });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="employees_export.xlsx"');
    res.setHeader('Content-Length', workbook.length);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(workbook);
  }),

  downloadExportCsv: wrap(async (req, res) => {
    const { search, status, type } = req.query;
    const employees = await svc.exportList(req.db, req.user.companyId, { search, status, type });
    const headers = [
      'employeeCode', 'firstName', 'lastName', 'middleName',
      'phone', 'personalEmail', 'workEmail',
      'dateOfJoining', 'employmentType', 'status',
      'dateOfBirth', 'gender', 'maritalStatus', 'bloodGroup',
      'departmentName', 'designationName', 'branchName',
      'managerName', 'reportingTo',
    ];

    const rows = employees.map((employee) => {
      const managerName = employee.manager ? `${employee.manager.firstName || ''} ${employee.manager.lastName || ''}`.trim() : '';
      const row = {
        employeeCode:   employee.employeeCode,
        firstName:      employee.firstName,
        lastName:       employee.lastName,
        middleName:     employee.middleName,
        phone:          employee.phone,
        personalEmail:  employee.personalEmail,
        workEmail:      employee.workEmail,
        dateOfJoining:  employee.dateOfJoining,
        employmentType: employee.employmentType,
        status:         employee.status,
        dateOfBirth:    employee.dateOfBirth,
        gender:         employee.gender,
        maritalStatus:  employee.maritalStatus,
        bloodGroup:     employee.bloodGroup,
        departmentName: employee.department?.name || '',
        designationName:employee.designation?.name || '',
        branchName:     employee.branch?.name || '',
        managerName,
        reportingTo:    employee.reportingTo || '',
      };
      return headers.map((field) => escapeCsv(row[field])).join(',');
    });

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="employees.csv"');
    res.send([headers.join(','), ...rows].join('\n'));
  }),

  getDepartments:  wrap(async (req, res) => sendSuccess(res, await svc.getDepartments(req.db, req.user.companyId))),
  getDesignations: wrap(async (req, res) => sendSuccess(res, await svc.getDesignations(req.db, req.user.companyId))),
  getBranches:     wrap(async (req, res) => sendSuccess(res, await svc.getBranches(req.db, req.user.companyId))),
  getManagers:     wrap(async (req, res) => sendSuccess(res, await svc.getManagers(req.db, req.user.companyId))),
};

