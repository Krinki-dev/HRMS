'use strict';

const { lifecycleService } = require('./employees.lifecycle.service');
const { sendSuccess, sendError, ERROR_CODES } = require('../../shared/utils/response');

const wrap = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (error) {
    const clientErrors = {
      NOT_FOUND: [404, 'Employee not found.'],
      EXIT_NOT_FOUND: [404, 'Active exit process not found.'],
      EXIT_CHECKLIST_ITEM_NOT_FOUND: [404, 'Exit checklist item not found.'],
      EMPLOYEE_NOT_ON_PROBATION: [409, 'Employee is not currently on probation.'],
      EMPLOYEE_NOT_ELIGIBLE_FOR_TRANSFER: [409, 'Employee is not eligible for transfer.'],
      EMPLOYEE_NOT_ELIGIBLE_FOR_EXIT: [409, 'Employee is not eligible for exit.'],
      ACTIVE_EXIT_ALREADY_EXISTS: [409, 'An active exit process already exists.'],
      FNF_SETTLEMENT_REQUIRED: [409, 'Create and verify the Full & Final settlement before completing this checklist item.'],
      FNF_SETTLEMENT_ALREADY_EXISTS: [409, 'A Full & Final settlement already exists for this exit.'],
      INVALID_FNF_AMOUNT: [400, 'FnF amounts must be non-negative whole numbers.'],
      NO_TRANSFER_CHANGES: [400, 'At least one organizational field must change.'],
      EMPLOYEE_CANNOT_REPORT_TO_SELF: [400, 'An employee cannot report to themselves.'],
      INVALID_MANAGER: [400, 'Manager must be an active employee in this company.'],
      FUTURE_EFFECTIVE_DATE_NOT_SUPPORTED: [400, 'Future-dated transfers require the scheduled-change workflow and are not supported here.'],
      CONFIRMATION_DATE_IN_FUTURE: [400, 'Confirmation date cannot be in the future.'],
      INVALID_TRANSFER_TYPE: [400, 'Transfer type must be transfer, promotion, or both.'],
      INVALID_SEPARATION_TYPE: [400, 'Invalid separation type.'],
      INVALID_NOTICE_SERVED: [400, 'Notice served must be full, short, or waived.'],
      INVALID_NOTICE_PERIOD_DAYS: [400, 'Notice period must be a whole number from 0 to 365.'],
      INVALID_EFFECTIVE_DATE: [400, 'A valid effective date is required.'],
      INVALID_LAST_WORKING_DATE: [400, 'A valid last working date is required.'],
      INVALID_CONFIRMATION_DATE: [400, 'A valid confirmation date is required.'],
      INVALID_EXIT_INTERVIEW_DATE: [400, 'A valid exit interview date is required.'],
      INVALID_DEPARTMENT: [400, 'Department must be active and belong to this company.'],
      INVALID_BRANCH: [400, 'Branch must be active and belong to this company.'],
      INVALID_DESIGNATION: [400, 'Designation must be active and belong to this company.'],
      SALARY_REVISION_REQUIRES_PROMOTION: [400, 'A salary revision can only be submitted with a promotion.'],
      SALARY_REVISION_MUST_START_MONTH: [400, 'Promotion salary revisions must start on the first day of a month.'],
      INVALID_SALARY_STRUCTURE: [400, 'Select an active salary structure belonging to this company.'],
      PAYROLL_RUN_EXISTS_FOR_REVISION_MONTH: [409, 'A payroll run already exists for this or a later month. Review payroll history before changing salary.'],
      CURRENT_SALARY_NOT_FOUND: [409, 'Set the employee current salary before recording a promotion revision.'],
      INVALID_CURRENT_SALARY_OWNERSHIP: [409, 'The employee current salary references an invalid company salary structure. Correct the salary history before recording a promotion revision.'],
      INVALID_SALARY_REVISION_AMOUNT: [400, 'Salary amounts must be non-negative whole rupee values; CTC, basic, gross and net must be greater than zero.'],
    };
    const mapped = clientErrors[error.message];
    if (mapped) return sendError(res, mapped[0] === 404 ? ERROR_CODES.NOT_FOUND : ERROR_CODES.VALIDATION, mapped[1], mapped[0]);
    console.error('[EmployeeLifecycle]', error.message, error.stack);
    return sendError(res, ERROR_CODES.SERVER, 'Employee lifecycle operation failed.', 500);
  }
};

const actor = (req) => ({ userId: req.user?.id, ip: req.ip });

module.exports = {
  confirmProbation: wrap(async (req, res) => {
    const result = await lifecycleService.confirmProbation(req.db, req.user.companyId, req.params.id, {
      ...actor(req), confirmationDate: req.body?.confirmationDate,
    });
    sendSuccess(res, result, 'Employee confirmed.');
  }),
  transfer: wrap(async (req, res) => {
    const result = await lifecycleService.transferEmployee(req.db, req.user.companyId, req.params.id, req.body || {}, actor(req));
    sendSuccess(res, result, 'Employee transfer recorded.');
  }),
  listTransfers: wrap(async (req, res) => {
    sendSuccess(res, await lifecycleService.listTransfers(req.db, req.user.companyId, req.params.id));
  }),
  initiateExit: wrap(async (req, res) => {
    const result = await lifecycleService.initiateExit(req.db, req.user.companyId, req.params.id, req.body || {}, actor(req));
    sendSuccess(res, result, 'Employee exit initiated.', 201);
  }),
  recordFnFSettlement: wrap(async (req, res) => {
    const result = await lifecycleService.recordFnFSettlement(
      req.db, req.user.companyId, req.params.id, req.params.exitId, req.body || {}, actor(req)
    );
    sendSuccess(res, result, 'Full & Final settlement recorded.', 201);
  }),
  getExit: wrap(async (req, res) => {
    sendSuccess(res, await lifecycleService.getExit(req.db, req.user.companyId, req.params.id));
  }),
  updateExitChecklistItem: wrap(async (req, res) => {
    const result = await lifecycleService.updateExitChecklistItem(
      req.db, req.user.companyId, req.params.id, req.params.exitId, req.params.itemId, req.body || {}, actor(req)
    );
    sendSuccess(res, result, result.exitCompleted ? 'Exit completed; employee access disabled.' : 'Exit checklist updated.');
  }),
};
