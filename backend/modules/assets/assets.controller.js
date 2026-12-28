const svc = require('./assets.service');
const { sendSuccess, sendError, ERROR_CODES } = require('../../shared/utils/response');

const employeeDataActor = (req) => ({ employeeId: req.user.employeeId, operationalUser: req.operationalUser, isPlatformAdmin: req.user.is_platform_admin === true });

const h = (fn) => async (req, res) => {
  try { await fn(req, res); }
  catch (e) {
    if (e.message === 'NOT_FOUND')        return sendError(res, ERROR_CODES.NOT_FOUND,   'Asset not found.', 404);
    if (e.message === 'ALREADY_ALLOCATED') return sendError(res, ERROR_CODES.VALIDATION,  'Asset is already allocated to someone.');
    if (e.message === 'NOT_ALLOCATED')     return sendError(res, ERROR_CODES.VALIDATION,  'This asset has no active allocation.');
    if (e.message === 'ASSET_STATE_CHANGED') return sendError(res, ERROR_CODES.VALIDATION, 'Asset state changed during return. Refresh and try again.', 409);
    if (e.message === 'ASSET_ALLOCATED')   return sendError(res, ERROR_CODES.VALIDATION,  'Cannot delete an allocated asset. Return it first.');
    if (e.message === 'ASSET_STATUS_TRANSITION_REQUIRED') return sendError(res, ERROR_CODES.VALIDATION, 'Asset status must be changed through the allocation or return workflow.', 409);
    if (e.message === 'ASSET_NOT_AVAILABLE') return sendError(res, ERROR_CODES.VALIDATION, 'Only available assets can be allocated.', 409);
    if (e.message === 'INVALID_RETURN_CONDITION') return sendError(res, ERROR_CODES.VALIDATION, 'Return condition must be good, fair, damaged, or lost.', 400);
    if (e.message === 'INVALID_FNF_DEDUCTION_AMOUNT') return sendError(res, ERROR_CODES.VALIDATION, 'FnF recovery must be a whole rupee amount between 1 and 1,000,000,000.', 400);
    if (e.message === 'FNF_RECOVERY_NOT_PENDING') return sendError(res, ERROR_CODES.VALIDATION, 'This asset recovery is not awaiting Finance review.', 409);
    if (e.message === 'FNF_RECOVERY_SEPARATION_OF_DUTIES') return sendError(res, ERROR_CODES.FORBIDDEN, 'The person who requested the recovery cannot approve or reject it.', 403);
    if (e.message === 'FNF_DRAFT_ALREADY_CREATED') return sendError(res, ERROR_CODES.VALIDATION, 'The Full & Final draft already exists; the recovery cannot be changed now.', 409);
    if (e.message === 'INVALID_FNF_RECOVERY_DECISION') return sendError(res, ERROR_CODES.VALIDATION, 'Invalid Finance review decision.', 400);
    console.error(e);
    sendError(res, ERROR_CODES.SERVER, 'Internal server error.', 500);
  }
};

module.exports = {
  dashboard:   h(async (req, res) => sendSuccess(res, await svc.dashboard(req.db, req.user.companyId))),
  list:        h(async (req, res) => sendSuccess(res, await svc.list(req.db, req.user.companyId, req.query, employeeDataActor(req)))),
  create:      h(async (req, res) => sendSuccess(res, await svc.create(req.db, req.user.companyId, req.body), 'Asset created.', 201)),
  get:         h(async (req, res) => sendSuccess(res, await svc.get(req.db, req.user.companyId, req.params.id, employeeDataActor(req)))),
  update:      h(async (req, res) => sendSuccess(res, await svc.update(req.db, req.user.companyId, req.params.id, req.body))),
  remove:      h(async (req, res) => sendSuccess(res, await svc.remove(req.db, req.user.companyId, req.params.id), 'Deleted.')),
  allocate:    h(async (req, res) => sendSuccess(res, await svc.allocate(req.db, req.user.companyId, req.params.id, { ...req.body, allocatedBy: req.user.id }), 'Asset allocated.')),
  returnAsset: h(async (req, res) => sendSuccess(res, await svc.returnAsset(req.db, req.user.companyId, req.params.id, { ...req.body, actorId: req.user.id }), 'Asset returned.')),
  listPendingFnFRecoveries: h(async (req, res) => sendSuccess(res, await svc.listPendingFnFRecoveries(req.db, req.user.companyId))),
  approveFnFRecovery: h(async (req, res) => sendSuccess(res, await svc.approveFnFRecovery(req.db, req.user.companyId, req.params.id, req.params.allocationId, req.user.id), 'Asset recovery approved for Full & Final.')),
  rejectFnFRecovery: h(async (req, res) => sendSuccess(res, await svc.rejectFnFRecovery(req.db, req.user.companyId, req.params.id, req.params.allocationId, req.user.id, req.body?.reviewNote), 'Asset recovery rejected.')),
  byEmployee:  h(async (req, res) => sendSuccess(res, await svc.byEmployee(req.db, req.user.companyId, req.params.empId, employeeDataActor(req)))),
};

