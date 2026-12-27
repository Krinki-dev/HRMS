'use strict';

const svc = require('./employees.exit.service');
const { sendSuccess, sendError, ERROR_CODES } = require('../../shared/utils/response');

const messages = {
  NOT_FOUND: ['Employee not found.', 404],
  EXIT_NOT_FOUND: ['No exit process found.', 404],
  CHECKLIST_ITEM_NOT_FOUND: ['Exit checklist item not found.', 404],
  INVALID_SEPARATION_TYPE: ['Unsupported separation type.', 400],
  INVALID_LAST_WORKING_DATE: ['A valid last working date is required.', 400],
  LAST_WORKING_DATE_BEFORE_JOINING: ['Last working date cannot be before the employee joining date.', 400],
  INVALID_NOTICE_PERIOD: ['Notice period must be a whole number between 0 and 3650 days.', 400],
  EMPLOYEE_ALREADY_EXITED: ['This employee is already exited.', 409],
  EXIT_ALREADY_OPEN: ['An open exit process already exists for this employee.', 409],
  EXIT_ALREADY_COMPLETED: ['The exit process is already completed.', 409],
  INVALID_AMOUNT: ['Settlement amounts must be non-negative whole rupee amounts within the supported limit.', 400],
  RECOVERIES_EXCEED_EARNINGS: ['Total recoveries cannot exceed total earnings.', 400],
  INVALID_SALARY_DAYS: ['Salary days must be a whole number between 0 and 366.', 400],
  EXIT_CHECKLIST_INCOMPLETE: ['Complete every exit clearance item before finalizing Full & Final.', 409],
  SETTLEMENT_ALREADY_PROCESSED: ['A Full & Final draft already exists for this exit.', 409],
  SETTLEMENT_NOT_FOUND: ['Create the Full & Final draft before approval or payment.', 404],
  SETTLEMENT_NOT_DRAFT: ['Only a draft settlement can be approved.', 409],
  SETTLEMENT_NOT_APPROVED: ['Approve the settlement before recording payment.', 409],
  SEPARATION_OF_DUTIES_REQUIRED: ['The settlement creator, approver and payment recorder must be different authorised users.', 403],
  INVALID_PAYMENT_REFERENCE: ['A payment reference of up to 120 characters is required.', 400],
  INVALID_PAYMENT_DATE: ['Enter a valid payment date no later than tomorrow.', 400],
  ASSET_RECOVERY_SNAPSHOT_CONFLICT: ['An approved asset recovery changed during Full & Final finalization. Refresh and try again.', 409],
};

const wrap = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (error) {
    const known = messages[error.message];
    if (known) return sendError(res, error.message === 'NOT_FOUND' || error.message === 'EXIT_NOT_FOUND' || error.message === 'CHECKLIST_ITEM_NOT_FOUND' ? ERROR_CODES.NOT_FOUND : ERROR_CODES.VALIDATION, known[0], known[1]);
    console.error('[EmployeeExit]', error.message, error.stack);
    return sendError(res, ERROR_CODES.SERVER, 'Employee exit operation failed. Check server logs.', 500);
  }
};

module.exports = {
  get: wrap(async (req, res) => sendSuccess(res, await svc.getExit(req.db, req.user.companyId, req.params.id))),
  initiate: wrap(async (req, res) => sendSuccess(res, await svc.initiateExit(req.db, req.user.companyId, req.params.id, req.body || {}, req.user.id), 'Exit process initiated.', 201)),
  updateChecklist: wrap(async (req, res) => sendSuccess(res, await svc.updateChecklistItem(req.db, req.user.companyId, req.params.id, req.params.itemId, req.body || {}, req.user.id), 'Exit checklist updated.')),
  fnfPreview: wrap(async (req, res) => sendSuccess(res, await svc.calculateFnF(req.db, req.user.companyId, req.params.id))),
  finalizeFnF: wrap(async (req, res) => sendSuccess(res, await svc.processSettlement(req.db, req.user.companyId, req.params.id, req.body || {}, req.user.id), 'Full & Final draft created. Approval and payment confirmation are still required.')),
  approveFnF: wrap(async (req, res) => sendSuccess(res, await svc.approveSettlement(req.db, req.user.companyId, req.params.id, req.user.id), 'Full & Final settlement approved.')),
  recordFnFPayment: wrap(async (req, res) => sendSuccess(res, await svc.recordSettlementPayment(req.db, req.user.companyId, req.params.id, req.body || {}, req.user.id), 'Payment recorded and exit closed.')),
};
