const svc = require('./payroll.service');
const { sendSuccess, sendError, ERROR_CODES } = require('../../shared/utils/response');

const wrap = (fn) => async (req, res) => {
  try { await fn(req, res); }
  catch (e) {
    if (e.message === 'NOT_FOUND')              return sendError(res, ERROR_CODES.NOT_FOUND,   'Not found.', 404);
    if (e.message === 'ALREADY_EXISTS')         return sendError(res, ERROR_CODES.VALIDATION,  'Payroll run already exists for this month.');
    if (e.message === 'ALREADY_LOCKED')         return sendError(res, ERROR_CODES.VALIDATION,  'Payroll run is locked.');
    if (e.message === 'RUN_ALREADY_PROCESSING') return sendError(res, ERROR_CODES.VALIDATION, 'Payroll run is already being processed. Retry shortly.', 409);
    if (e.message === 'RUN_NOT_PROCESSABLE') return sendError(res, ERROR_CODES.VALIDATION, 'Payroll run is not in a processable state.', 409);
    if (e.message === 'NOT_PROCESSED')          return sendError(res, ERROR_CODES.VALIDATION,  'Run must be processed before locking.');
    if (e.message === 'NOT_LOCKED')             return sendError(res, ERROR_CODES.VALIDATION,  'Run must be locked before publishing.');
    if (e.message === 'RUN_NOT_PUBLISHED') return sendError(res, ERROR_CODES.CONFLICT, 'Only a published payroll run can retry email delivery.', 409);
    if (e.message === 'PAYROLL_PUBLICATION_RETRY_EXHAUSTED' || e.code === 'P2034') return sendError(res, ERROR_CODES.CONFLICT, 'Payroll publication changed concurrently. Retry shortly.', 409);
    if (e.message === 'RUN_LOCKED')             return sendError(res, ERROR_CODES.VALIDATION,  'Cannot edit a locked payroll run.');
    if (e.message === 'INVALID_BONUS_AMOUNT') return sendError(res, ERROR_CODES.VALIDATION, 'Bonus amount must be a positive whole paise value.', 400);
    if (e.message === 'CANNOT_DELETE_LOCKED')   return sendError(res, ERROR_CODES.VALIDATION,  'Cannot delete a locked run.');
    if (e.message === 'NAME_REQUIRED')          return sendError(res, ERROR_CODES.VALIDATION,  'Name is required.');
    if (e.message === 'INVALID_SALARY_COMPONENTS') return sendError(res, ERROR_CODES.VALIDATION, 'Salary components must use supported unique earning or deduction codes and valid values.', 400);
    if (e.message === 'EMPLOYEE_NOT_FOUND')     return sendError(res, ERROR_CODES.NOT_FOUND,   'Employee not found.', 404);
    if (e.message === 'SALARY_STRUCTURE_NOT_FOUND') return sendError(res, ERROR_CODES.NOT_FOUND, 'Salary structure not found for this company.', 404);
    if (e.message === 'STRUCTURE_IN_USE') return sendError(res, ERROR_CODES.VALIDATION, 'This salary structure is referenced by salary history. Create a new structure instead of editing or deleting it.', 409);
    if (e.message === 'INVALID_SALARY_INPUT') return sendError(res, ERROR_CODES.VALIDATION, 'Salary amounts and CTC must be valid non-negative whole paise values.', 400);
    if (e.message === 'INVALID_EFFECTIVE_DATE') return sendError(res, ERROR_CODES.VALIDATION, 'New salary effective date must not be earlier than the current salary effective date.', 400);
    if (e.message === 'INVALID_PAYSLIP_INPUT') return sendError(res, ERROR_CODES.VALIDATION, 'Payslip amounts and LOP days must be valid non-negative values within the working-day limit.', 400);
    if (e.message === 'NO_SALARY') return sendError(res, ERROR_CODES.NOT_FOUND, 'No effective salary record was found for this payroll period.', 404);
    console.error('[Payroll]', e.message, e.stack?.split('\n')[1]);
    sendError(res, ERROR_CODES.SERVER, 'Server error.', 500);
  }
};

module.exports = {
  dashboard:    wrap(async (req, res) => sendSuccess(res, await svc.getDashboard(req.db, req.user.companyId))),

  listRuns:     wrap(async (req, res) => {
    const result = await svc.listRuns(req.db, req.user.companyId, req.query);
    res.json({ success: true, ...result });
  }),

  createRun:    wrap(async (req, res) => {
    const { month, year } = req.body;
    if (!month || !year) return sendError(res, ERROR_CODES.VALIDATION, 'Month and year required.');
    if (month < 1 || month > 12) return sendError(res, ERROR_CODES.VALIDATION, 'Invalid month.');
    sendSuccess(res, await svc.createRun(req.db, req.user.companyId, parseInt(month), parseInt(year)), 'Payroll run created.', 201);
  }),

  getRun:       wrap(async (req, res) => sendSuccess(res, await svc.getRun(req.db, req.params.runId, req.user.companyId))),

  processRun:   wrap(async (req, res) => {
    const result = await svc.processRun(req.db, req.params.runId, req.user.companyId, req.user.id);
    sendSuccess(res, result, `Payroll processed for ${result.payslipCount} employees.`);
  }),

  lockRun:      wrap(async (req, res) => sendSuccess(res, await svc.lockRun(req.db, req.params.runId, req.user.companyId, req.user.id), 'Payroll run locked.')),

  publishRun:   wrap(async (req, res) => {
    const result = await svc.publishRun(req.db, req.params.runId, req.user.companyId);
    if (result.alreadyPublished) {
      return sendSuccess(res, result, 'Payroll run is already published. Use Retry Email Delivery to retry outstanding messages.');
    }
    const delivery = result.delivery || {};
    sendSuccess(res, result, `Payroll published. Email delivery: ${delivery.sent || 0} sent, ${delivery.alreadySent || 0} already sent, ${delivery.failed || 0} failed, ${delivery.skipped || 0} skipped, ${delivery.inProgress || 0} in progress.`);
  }),
  retryPublicationDeliveries: wrap(async (req, res) => {
    const result = await svc.retryPublicationDeliveries(req.db, req.params.runId, req.user.companyId);
    const delivery = result.delivery || {};
    sendSuccess(res, result, `Delivery retry completed. ${delivery.sent || 0} sent, ${delivery.alreadySent || 0} already sent, ${delivery.failed || 0} failed, ${delivery.skipped || 0} skipped, ${delivery.inProgress || 0} in progress.`);
  }),

  deleteRun:    wrap(async (req, res) => { await svc.deleteRun(req.db, req.params.runId, req.user.companyId); sendSuccess(res, null, 'Deleted.'); }),

  listPayslips: wrap(async (req, res) => {
    const result = await svc.listPayslips(req.db, req.params.runId, req.user.companyId, req.query);
    res.json({ success: true, ...result });
  }),

  getPayslip:   wrap(async (req, res) => sendSuccess(res, await svc.getPayslip(req.db, req.params.runId, req.params.empId, req.user.companyId))),

  updatePayslip: wrap(async (req, res) => sendSuccess(res, await svc.updatePayslip(req.db, req.params.runId, req.params.empId, req.body, req.user.companyId), 'Payslip updated.')),

  addBonus:     wrap(async (req, res) => {
    if (!req.body.employee_id || !req.body.amount) return sendError(res, ERROR_CODES.VALIDATION, 'employee_id and amount required.');
    sendSuccess(res, await svc.addBonus(req.db, req.params.runId, req.user.companyId, { ...req.body, created_by: req.user.id }), 'Bonus added.', 201);
  }),

  removeBonus:  wrap(async (req, res) => { await svc.removeBonus(req.db, req.params.id, req.params.runId, req.user.companyId); sendSuccess(res, null, 'Removed.'); }),

  listSalaryStructures:  wrap(async (req, res) => sendSuccess(res, await svc.listSalaryStructures(req.db, req.user.companyId))),
  createSalaryStructure: wrap(async (req, res) => sendSuccess(res, await svc.createSalaryStructure(req.db, req.user.companyId, req.body), 'Structure created.', 201)),
  updateSalaryStructure: wrap(async (req, res) => sendSuccess(res, await svc.updateSalaryStructure(req.db, req.params.id, req.user.companyId, req.body), 'Updated.')),
  deleteSalaryStructure: wrap(async (req, res) => { await svc.deleteSalaryStructure(req.db, req.params.id, req.user.companyId); sendSuccess(res, null, 'Deleted.'); }),

  getEmployeeSalary: wrap(async (req, res) => sendSuccess(res, await svc.getEmployeeSalary(req.db, req.params.empId, req.user.companyId))),
  setEmployeeSalary: wrap(async (req, res) => {
    const employeeId = req.body.employee_id || req.body.employeeId;
    const salaryStructureId = req.body.salary_structure_id || req.body.salaryStructureId;
    const ctcAnnual = req.body.ctc_annual ?? req.body.ctcAnnual;
    if (!employeeId || !salaryStructureId || ctcAnnual == null)
      return sendError(res, ERROR_CODES.VALIDATION, 'Employee, salary structure, and annual CTC are required.', 400);
    sendSuccess(res, await svc.setEmployeeSalary(req.db, req.user.companyId, req.body), 'Salary set.', 201);
  }),

  monthlyReport:      wrap(async (req, res) => sendSuccess(res, await svc.monthlyReport(req.db, req.user.companyId, req.query.month, req.query.year))),
  bankTransferReport: wrap(async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Pragma', 'no-cache');
    sendSuccess(res, await svc.bankTransferReport(req.db, req.user.companyId, req.query.month, req.query.year));
  }),

  pfStatement:  wrap(async (req, res) => {
    if (!req.query.month || !req.query.year) return sendError(res, ERROR_CODES.VALIDATION, 'month and year required.');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Pragma', 'no-cache');
    sendSuccess(res, await svc.pfStatement(req.db, req.user.companyId, req.query.month, req.query.year));
  }),

  esiStatement: wrap(async (req, res) => {
    if (!req.query.month || !req.query.year) return sendError(res, ERROR_CODES.VALIDATION, 'month and year required.');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Pragma', 'no-cache');
    sendSuccess(res, await svc.esiStatement(req.db, req.user.companyId, req.query.month, req.query.year));
  }),
};

