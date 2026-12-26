const svc = require('./performance.service');
const { sendSuccess, sendError, ERROR_CODES } = require('../../shared/utils/response');
const { isTrustedSystemRole } = require('../../shared/utils/isTrustedSystemRole');
const HR_SYSTEM_ROLES = new Set(['super_admin', 'admin', 'hr_admin']);
const isTrustedHR = (req) => isTrustedSystemRole(req.operationalUser, HR_SYSTEM_ROLES);

const h = (fn) => async (req, res) => {
  try { await fn(req, res); }
  catch (e) {
    if (e.message === 'NOT_FOUND')              return sendError(res, ERROR_CODES.NOT_FOUND, 'Not found.', 404);
    if (e.message === 'CYCLE_NOT_FOUND')        return sendError(res, ERROR_CODES.NOT_FOUND, 'Appraisal cycle not found.', 404);
    if (e.message === 'WEIGHTAGE_EXCEEDED')     return sendError(res, ERROR_CODES.VALIDATION, 'Total weightage cannot exceed 100%.');
    if (e.message === 'CANNOT_EDIT_APPROVED')   return sendError(res, ERROR_CODES.VALIDATION, 'Approved goals cannot be edited.');
    if (e.message === 'CANNOT_DELETE_APPROVED') return sendError(res, ERROR_CODES.VALIDATION, 'Approved goals cannot be deleted.');
    if (e.message === 'NO_ACTIVE_CYCLE')        return sendError(res, ERROR_CODES.VALIDATION, 'No active appraisal cycle found.');
    if (e.message === 'APPRAISALS_INCOMPLETE')    return sendError(res, ERROR_CODES.VALIDATION, 'Both self and manager appraisals must be submitted before finalization.', 409);
    if (e.message === 'ALREADY_FINALIZED')        return sendError(res, ERROR_CODES.CONFLICT, 'This appraisal has already been finalized.', 409);
    if (e.message === 'INVALID_OVERALL_RATING')   return sendError(res, ERROR_CODES.VALIDATION, 'Final rating must be within the cycle rating scale.', 400);
    if (e.message === 'INVALID_FINALIZATION_SOURCE') return sendError(res, ERROR_CODES.VALIDATION, 'Finalize from a self or manager appraisal record.', 400);
    console.error(e);
    sendError(res, ERROR_CODES.SERVER, 'Internal server error.', 500);
  }
};

const empId = (req) => req.user.employeeId;

module.exports = {
  dashboard:             h(async (req, res) => sendSuccess(res, await svc.dashboard(req.db, req.user.companyId, req.user.employeeId, isTrustedHR(req)))),

  listCycles:            h(async (req, res) => sendSuccess(res, await svc.listCycles(req.db, req.user.companyId))),
  createCycle:           h(async (req, res) => sendSuccess(res, await svc.createCycle(req.db, req.user.companyId, req.body), 'Cycle created.', 201)),
  updateCycle:           h(async (req, res) => sendSuccess(res, await svc.updateCycle(req.db, req.user.companyId, req.params.id, req.body))),
  activateCycle:         h(async (req, res) => sendSuccess(res, await svc.activateCycle(req.db, req.user.companyId, req.params.id), 'Cycle activated.')),
  closeCycle:            h(async (req, res) => sendSuccess(res, await svc.closeCycle(req.db, req.user.companyId, req.params.id), 'Cycle closed.')),

  listMyGoals:           h(async (req, res) => sendSuccess(res, await svc.listMyGoals(req.db, req.user.companyId, empId(req), req.query.cycleId))),
  listTeamGoals:         h(async (req, res) => sendSuccess(res, await svc.listTeamGoals(req.db, req.user.companyId, req.query.cycleId, req.user.employeeId, isTrustedHR(req)))),
  createGoal:            h(async (req, res) => sendSuccess(res, await svc.createGoal(req.db, req.user.companyId, empId(req), req.body), 'Goal created.', 201)),
  updateGoal:            h(async (req, res) => sendSuccess(res, await svc.updateGoal(req.db, req.user.companyId, empId(req), req.params.id, req.body))),
  approveGoal:           h(async (req, res) => sendSuccess(res, await svc.approveGoal(req.db, req.user.companyId, req.user.id, req.user.employeeId, isTrustedHR(req), req.params.id), 'Goal approved.')),
  deleteGoal:            h(async (req, res) => sendSuccess(res, await svc.deleteGoal(req.db, req.user.companyId, empId(req), req.params.id), 'Goal deleted.')),

  getMyAppraisal:        h(async (req, res) => sendSuccess(res, await svc.getMyAppraisal(req.db, req.user.companyId, empId(req), req.query.cycleId))),
  getTeamAppraisals:     h(async (req, res) => sendSuccess(res, await svc.getTeamAppraisals(req.db, req.user.companyId, req.query.cycleId, req.user.employeeId, isTrustedHR(req)))),
  submitSelfAppraisal:   h(async (req, res) => sendSuccess(res, await svc.submitSelfAppraisal(req.db, req.user.companyId, empId(req), req.body), 'Self appraisal submitted.')),
  submitManagerAppraisal:h(async (req, res) => sendSuccess(res, await svc.submitManagerAppraisal(req.db, req.user.companyId, req.user.id, req.user.employeeId, isTrustedHR(req), req.body), 'Manager appraisal submitted.')),
  finalizeAppraisal:     h(async (req, res) => sendSuccess(res, await svc.finalizeAppraisal(req.db, req.user.companyId, req.params.id, req.user.id, req.user.employeeId, isTrustedHR(req), req.body), 'Appraisal finalized.')),
};

