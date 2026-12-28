const svc = require('./expenses.service');
const clamavScanner = require('../../shared/utils/clamavScanner');
const { validateExpenseReceiptBuffer } = require('./expenseReceiptValidation');
const eventNotifier = require('../notifications/event-notifier.service');
const { sendSuccess, sendError, ERROR_CODES } = require('../../shared/utils/response');

const h = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (e) {
    if (e.message === 'NOT_FOUND')               return sendError(res, ERROR_CODES.NOT_FOUND,  'Claim not found.', 404);
    if (e.message === 'ITEM_NOT_FOUND')           return sendError(res, ERROR_CODES.NOT_FOUND,  'Expense item not found for this claim.', 404);
    if (e.message === 'CLAIM_NOT_PENDING')        return sendError(res, ERROR_CODES.VALIDATION, 'Only pending claims can be approved or rejected.', 409);
    if (e.message === 'INVALID_APPROVED_AMOUNT')   return sendError(res, ERROR_CODES.VALIDATION, 'Approved amount must be a non-negative whole number.', 400);
    if (e.message === 'APPROVED_AMOUNT_EXCEEDS_REQUESTED') return sendError(res, ERROR_CODES.VALIDATION, 'Approved amount cannot exceed the amount requested for that expense item.', 400);
    if (e.message === 'NO_ITEMS')                return sendError(res, ERROR_CODES.VALIDATION, 'At least one expense item is required.');
    if (e.message === 'POLICY_MAX_AMOUNT_EXCEEDED') return sendError(res, ERROR_CODES.VALIDATION, 'An expense item exceeds the active category policy limit.', 400);
    if (e.message === 'POLICY_RECEIPT_REQUIRED') return sendError(res, ERROR_CODES.VALIDATION, 'A receipt is required for this expense amount under the active policy.', 400);
    if (e.message === 'CANNOT_DELETE')           return sendError(res, ERROR_CODES.VALIDATION, 'Only pending claims can be deleted.');
    if (e.message === 'FILE_STORAGE_NOT_CONFIGURED')
      return sendError(res, ERROR_CODES.SERVER, 'File storage is not configured. Contact your admin.', 503);
    if (e.message === 'INVALID_RECEIPT_REFERENCE')
      return sendError(res, ERROR_CODES.VALIDATION, 'Receipt must be uploaded to this company before it can be attached to a claim.', 400);
    if (e.message === 'MALWARE_DETECTED')
      return sendError(res, ERROR_CODES.VALIDATION, 'The receipt failed malware scanning.', 422);
    if (e.message === 'MALWARE_SCANNER_UNAVAILABLE')
      return sendError(res, ERROR_CODES.SERVER, 'Secure receipt scanning is temporarily unavailable. Try again later.', 503);
    console.error('[Expenses]', e.message);
    sendError(res, ERROR_CODES.SERVER, 'Internal server error.', 500);
  }
};

const empId = (req) => req.user.employeeId;
const employeeDataActor = (req) => ({ employeeId: empId(req), operationalUser: req.operationalUser, isPlatformAdmin: req.user.is_platform_admin === true });

module.exports = {
  listClaims:       h(async (req, res) => sendSuccess(res, await svc.listClaims(req.db, empId(req), req.user.companyId, { ...req.query, mine: req.query.mine === 'true' }, employeeDataActor(req)))),
  createClaim:      h(async (req, res) => sendSuccess(res, await svc.createClaim(req.db, empId(req), req.user.companyId, req.body), 'Claim submitted.', 201)),
  pendingApprovals: h(async (req, res) => sendSuccess(res, await svc.pendingApprovals(req.db, req.user.companyId, employeeDataActor(req)))),
  getClaim:         h(async (req, res) => sendSuccess(res, await svc.getClaim(req.db, req.params.id, empId(req), req.user.companyId, employeeDataActor(req)))),
  getReceipt:       h(async (req, res) => sendSuccess(res, await svc.getReceiptUrl(req.db, req.user.companyId, req.params.id, req.params.itemId, employeeDataActor(req)))),
  approveClaim:     h(async (req, res) => {
    const claim = await svc.approveClaim(req.db, req.user.companyId, req.params.id, req.user.id, req.body);
    eventNotifier.notifyExpenseDecision({
      db: req.db,
      tenantId: req.user.centralTenantId,
      companyId: req.user.companyId,
      claim,
      decision: 'approved',
    }).catch(() => {});
    sendSuccess(res, claim, 'Claim approved.');
  }),
  rejectClaim:      h(async (req, res) => {
    const claim = await svc.rejectClaim(req.db, req.user.companyId, req.params.id, req.user.id, req.body);
    eventNotifier.notifyExpenseDecision({
      db: req.db,
      tenantId: req.user.centralTenantId,
      companyId: req.user.companyId,
      claim,
      decision: 'rejected',
      reason: req.body?.reason || '',
    }).catch(() => {});
    sendSuccess(res, claim, 'Claim rejected.');
  }),
  deleteClaim:      h(async (req, res) => sendSuccess(res, await svc.deleteClaim(req.db, empId(req), req.user.companyId, req.params.id), 'Claim deleted.')),
  listPolicies:     h(async (req, res) => sendSuccess(res, await svc.listPolicies(req.db, req.user.companyId))),
  createPolicy:     h(async (req, res) => sendSuccess(res, await svc.createPolicy(req.db, req.user.companyId, req.body), 'Policy created.', 201)),
  updatePolicy:     h(async (req, res) => sendSuccess(res, await svc.updatePolicy(req.db, req.user.companyId, req.params.id, req.body))),
  uploadReceipt:    h(async (req, res) => {
    if (!req.file) return sendError(res, ERROR_CODES.VALIDATION, 'Select a PDF, JPEG, or PNG receipt.', 400);
    if (!validateExpenseReceiptBuffer(req.file.buffer, req.file.mimetype)) {
      return sendError(res, ERROR_CODES.VALIDATION, 'Receipt content does not match an allowed PDF, JPEG, or PNG file.', 400);
    }
    try {
      await clamavScanner.scanBuffer(req.file.buffer);
    } catch (error) {
      if (error.message === 'MALWARE_DETECTED') throw error;
      const scannerError = new Error('MALWARE_SCANNER_UNAVAILABLE');
      scannerError.cause = error;
      throw scannerError;
    }
    sendSuccess(res, await svc.uploadReceipt(req.db, req.user.companyId, req.file), 'Receipt uploaded.', 201);
  }),
};

