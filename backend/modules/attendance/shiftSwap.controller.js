'use strict';
const service = require('./shiftSwap.service');
const { sendSuccess, sendError, ERROR_CODES } = require('../../shared/utils/response');

function actorFrom(req) {
  return {
    userId: req.user?.id,
    employeeId: req.user?.employeeId,
    operationalUser: req.operationalUser,
  };
}
function handle(res, error) {
  const messages = {
    INVALID_SHIFT_DATE: ['A valid YYYY-MM-DD shift date is required.', 400],
    PAST_SHIFT_DATE: ['Shift swaps cannot be requested for a past date.', 400],
    EMPLOYEE_LOGIN_REQUIRED: ['An employee-linked login is required to request a shift swap.', 403],
    INVALID_SWAP_TARGET: ['Choose another employee for the shift swap.', 400],
    NOT_FOUND: ['Shift swap request or employee not found, or this action is not allowed.', 404],
    SWAP_SCOPE_MISMATCH: ['Both employees must belong to the same branch and department.', 403],
    SHIFT_ASSIGNMENT_REQUIRED: ['Both employees must have an active shift assignment for this date.', 409],
    SAME_SHIFT: ['Both employees already have the same shift.', 409],
    SWAP_ALREADY_EXISTS: ['An active or completed swap already exists for these employees and this date.', 409],
    SWAP_STATE_CONFLICT: ['The request has already changed; refresh and try again.', 409],
    SHIFT_SWAP_APPROVAL_FORBIDDEN: ['Only the authorized reporting manager within the same company, branch and department may approve this swap.', 403],
    SHIFT_CHANGED_SINCE_REQUEST: ['An employee shift assignment changed after this request was created. Submit a new request.', 409],
  };
  if (error.code === 'P2002' || error.code === 'P2034') return sendError(res, ERROR_CODES.DUPLICATE, 'This shift swap has already been processed or conflicts with another approved swap.', 409);
  const mapped = messages[error.message];
  if (mapped) return sendError(res, mapped[0] === 'An employee-linked login is required to request a shift swap.' || mapped[0].startsWith('Only the authorized') || mapped[0].startsWith('Both employees must belong') ? ERROR_CODES.FORBIDDEN : ERROR_CODES.VALIDATION, mapped[0], mapped[1]);
  console.error('[ShiftSwap]', error.message);
  return sendError(res, ERROR_CODES.SERVER, 'Unable to process shift swap.', 500);
}

module.exports = {
  eligible: async (req, res) => {
    try { return sendSuccess(res, await service.eligible(req.db, req.user.companyId, actorFrom(req), req.query.shiftDate)); }
    catch (e) { return handle(res, e); }
  },
  list: async (req, res) => {
    try { return sendSuccess(res, await service.list(req.db, req.user.companyId, actorFrom(req))); }
    catch (e) { return handle(res, e); }
  },
  create: async (req, res) => {
    try { return sendSuccess(res, await service.create(req.db, req.user.companyId, actorFrom(req), req.body || {}), 'Shift swap request sent to the selected employee.', 201); }
    catch (e) { return handle(res, e); }
  },
  accept: async (req, res) => {
    try { return sendSuccess(res, await service.respond(req.db, req.user.companyId, actorFrom(req), req.params.id, 'accept'), 'Shift swap accepted and sent for manager approval.'); }
    catch (e) { return handle(res, e); }
  },
  rejectPeer: async (req, res) => {
    try { return sendSuccess(res, await service.respond(req.db, req.user.companyId, actorFrom(req), req.params.id, 'reject', req.body?.reason), 'Shift swap declined.'); }
    catch (e) { return handle(res, e); }
  },
  approve: async (req, res) => {
    try { return sendSuccess(res, await service.decide(req.db, req.user.companyId, actorFrom(req), req.params.id, 'approve'), 'Shift swap approved and applied for the selected date.'); }
    catch (e) { return handle(res, e); }
  },
  rejectManager: async (req, res) => {
    try { return sendSuccess(res, await service.decide(req.db, req.user.companyId, actorFrom(req), req.params.id, 'reject', req.body?.reason), 'Shift swap rejected.'); }
    catch (e) { return handle(res, e); }
  },
};
