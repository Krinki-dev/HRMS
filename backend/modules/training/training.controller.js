const svc = require('./training.service');
const { sendSuccess, sendError, ERROR_CODES } = require('../../shared/utils/response');
const { resolveCompanyId } = require('../../shared/utils/tenantResolver');
const { isTrustedSystemRole } = require('../../shared/utils/isTrustedSystemRole');
const HR_SYSTEM_ROLES = new Set(['super_admin', 'admin', 'hr_admin']);
const isTrustedHR = (req) => isTrustedSystemRole(req.operationalUser, HR_SYSTEM_ROLES);

const h = (fn) => async (req, res) => {
  try { await fn(req, res); }
  catch (e) {
    if (e.message === 'NOT_FOUND') return sendError(res, ERROR_CODES.NOT_FOUND, 'Training not found.', 404);
    if (e.message === 'TRAINING_CAPACITY_EXCEEDED') return sendError(res, ERROR_CODES.CONFLICT, 'Training capacity has been reached.', 409);
    if (e.message === 'ATTENDANCE_RECORDS_REQUIRED' || e.message === 'INVALID_ATTENDANCE_RECORD' || e.message === 'DUPLICATE_ATTENDANCE_RECORD' || e.message === 'INVALID_MAX_PARTICIPANTS' || e.message === 'INVALID_NOMINATION_LIST') {
      return sendError(res, ERROR_CODES.VALIDATION, 'Training attendance, nomination or capacity data is invalid.', 400);
    }
    if (e.message === 'NOT_NOMINATED' || e.message === 'ATTENDANCE_REQUIRED') return sendError(res, ERROR_CODES.FORBIDDEN, 'Only nominated employees with recorded attendance can submit feedback or attendance.', 403);
    console.error(e);
    sendError(res, ERROR_CODES.SERVER, 'Internal server error.', 500);
  }
};

module.exports = {
  list:             h(async (req, res) => { const tenantId = await resolveCompanyId(req); return sendSuccess(res, await svc.list(req.db, tenantId, req.query, req.user.employeeId, isTrustedHR(req))); }),
  create:           h(async (req, res) => { const tenantId = await resolveCompanyId(req); return sendSuccess(res, await svc.create(req.db, tenantId, req.body), 'Training created.', 201); }),
  get:              h(async (req, res) => { const tenantId = await resolveCompanyId(req); return sendSuccess(res, await svc.get(req.db, tenantId, req.params.id, req.user.employeeId, isTrustedHR(req))); }),
  update:           h(async (req, res) => { const tenantId = await resolveCompanyId(req); return sendSuccess(res, await svc.update(req.db, tenantId, req.params.id, req.body)); }),
  remove:           h(async (req, res) => { const tenantId = await resolveCompanyId(req); return sendSuccess(res, await svc.remove(req.db, tenantId, req.params.id), 'Deleted.'); }),
  listNominations:  h(async (req, res) => { const tenantId = await resolveCompanyId(req); return sendSuccess(res, await svc.listNominations(req.db, tenantId, req.params.id, req.user.employeeId, isTrustedHR(req))); }),
  nominate:         h(async (req, res) => { const tenantId = await resolveCompanyId(req); return sendSuccess(res, await svc.nominate(req.db, tenantId, req.params.id, { ...req.body, nominatedBy: req.user.id, managerEmployeeId: req.user.employeeId, isHR: isTrustedHR(req) }), 'Nominated.'); }),
  removeNomination: h(async (req, res) => { const tenantId = await resolveCompanyId(req); return sendSuccess(res, await svc.removeNomination(req.db, tenantId, req.params.id, req.params.empId, req.user.employeeId, isTrustedHR(req)), 'Removed.'); }),
  markAttendance:   h(async (req, res) => { const tenantId = await resolveCompanyId(req); return sendSuccess(res, await svc.markAttendance(req.db, tenantId, req.params.id, req.body.records, req.user.employeeId, isTrustedHR(req)), 'Attendance marked.'); }),
  submitFeedback:   h(async (req, res) => { const tenantId = await resolveCompanyId(req); return sendSuccess(res, await svc.submitFeedback(req.db, tenantId, req.params.id, req.user.employeeId, req.body), 'Feedback submitted.'); }),
  myTrainings:      h(async (req, res) => { const tenantId = await resolveCompanyId(req); return sendSuccess(res, await svc.myTrainings(req.db, tenantId, req.user.employeeId)); }),
};

