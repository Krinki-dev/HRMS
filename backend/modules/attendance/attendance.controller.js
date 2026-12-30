const svc = require('./attendance.service');
const eventNotifier = require('../notifications/event-notifier.service');
const { sendSuccess, sendError, ERROR_CODES } = require('../../shared/utils/response');
const { resolveEmployeeDataScope, MANAGER_ROLES } = require('../../shared/utils/employeeDataScope');

const resolveAttendanceScope = async (req) => {
  const scope = await resolveEmployeeDataScope(req.db, req.user.companyId, {
    employeeId: req.user.employeeId,
    operationalUser: req.operationalUser,
    isPlatformAdmin: req.user.is_platform_admin === true,
  });
  return {
    employeeIds: scope.isHR ? null : scope.employeeIds,
    approvalEmployeeIds: scope.isHR
      ? null
      : (MANAGER_ROLES.has(scope.roleName)
        ? scope.employeeIds.filter((id) => id !== req.user.employeeId)
        : []),
  };
};

function handleShiftError(res, error) {
  if (error.message === 'NOT_FOUND') return sendError(res, ERROR_CODES.NOT_FOUND, 'Shift not found.', 404);
  if (error.message === 'SHIFT_IN_USE') return sendError(res, ERROR_CODES.VALIDATION, 'Shift has active employee assignments and cannot be deleted.', 409);
  if (['MISSING_FIELDS', 'INVALID_SHIFT_TIME', 'INVALID_WEEK_OFFS', 'INVALID_EFFECTIVE_DATE'].includes(error.message)) {
    return sendError(res, ERROR_CODES.VALIDATION, 'Check the shift name, 24-hour times, week-off days and effective date.', 400);
  }
  return sendError(res, ERROR_CODES.SERVER, 'Shift operation failed.', 500);
}

const ctrl = {
  dashboard: async (req, res) => {
    try { sendSuccess(res, await svc.dashboard(req.db, req.user.companyId, req.query.date, {
        employeeId: req.user.employeeId,
        operationalUser: req.operationalUser,
        isPlatformAdmin: req.user.is_platform_admin === true,
      })); }
    catch (e) { sendError(res, ERROR_CODES.SERVER, 'Failed to load dashboard.', 500); }
  },

  list: async (req, res) => {
    try {
      const scope = await resolveAttendanceScope(req);
      sendSuccess(res, await svc.list(req.db, req.user.companyId, req.query, scope.employeeIds));
    }
    catch (e) {
      if (e.message === 'INVALID_DATE_RANGE') return sendError(res, ERROR_CODES.VALIDATION, 'Provide a valid from/to date range.', 400);
      sendError(res, ERROR_CODES.SERVER, 'Failed to fetch records.', 500);
    }
  },

  getToday: async (req, res) => {
    try { sendSuccess(res, await svc.getToday(req.db, req.user.employeeId, req.user.companyId)); }
    catch (e) {
      if (e.message === 'NOT_FOUND') return sendError(res, ERROR_CODES.NOT_FOUND, 'Employee not found.', 404);
      sendError(res, ERROR_CODES.SERVER, 'Failed.', 500);
    }
  },

  checkIn: async (req, res) => {
    try {
      const data = await svc.checkIn(req.db, req.user.companyId, req.user.employeeId);
      sendSuccess(res, data, data.message, 201);
    } catch (e) {
      if (e.message === 'ALREADY_CHECKED_IN') return sendError(res, ERROR_CODES.DUPLICATE, 'Already checked in today.');
      if (e.message === 'NOT_FOUND') return sendError(res, ERROR_CODES.NOT_FOUND, 'Employee not found.', 404);
      sendError(res, ERROR_CODES.SERVER, 'Check-in failed.', 500);
    }
  },

  checkOut: async (req, res) => {
    try {
      const data = await svc.checkOut(req.db, req.user.companyId, req.user.employeeId);
      sendSuccess(res, data, data.message);
    } catch (e) {
      if (e.message === 'NOT_CHECKED_IN')    return sendError(res, ERROR_CODES.NOT_FOUND, 'Not checked in today.');
      if (e.message === 'ALREADY_CHECKED_OUT') return sendError(res, ERROR_CODES.DUPLICATE, 'Already checked out today.');
      if (e.message === 'NOT_FOUND') return sendError(res, ERROR_CODES.NOT_FOUND, 'Employee not found.', 404);
      sendError(res, ERROR_CODES.SERVER, 'Check-out failed.', 500);
    }
  },

  getUnmarked: async (req, res) => {
    try {
      const scope = await resolveAttendanceScope(req);
      sendSuccess(res, await svc.getUnmarked(req.db, req.user.companyId, req.query.date, scope.employeeIds));
    }
    catch (e) { sendError(res, ERROR_CODES.SERVER, 'Failed.', 500); }
  },

  bulkMark: async (req, res) => {
    try {
      const { date, records } = req.body;
      if (!date || !records?.length) return sendError(res, ERROR_CODES.VALIDATION, 'Date and records are required.');
      const scope = await resolveAttendanceScope(req);
      if (Array.isArray(scope.employeeIds) && records.some((record) => !scope.employeeIds.includes(record.employeeId))) {
        return sendError(res, ERROR_CODES.FORBIDDEN, 'You can only mark attendance for employees in your permitted scope.', 403);
      }
      const result = await svc.bulkMark(req.db, req.user.companyId, req.user.id, { date, records }, scope.employeeIds);
      sendSuccess(
        res,
        result,
        result.auditLogFailed
          ? `${result.saved} attendance records saved, but the audit log could not be written.`
          : `${result.saved} attendance records saved.`
      );
    } catch (e) {
      if (e.message === 'FUTURE_DATE') return sendError(res, ERROR_CODES.VALIDATION, 'Cannot mark attendance for future dates.');
      if (e.message === 'INVALID_DATE') return sendError(res, ERROR_CODES.VALIDATION, 'A valid attendance date is required.', 400);
      if (e.message === 'INVALID_STATUS') return sendError(res, ERROR_CODES.VALIDATION, 'Attendance status is invalid.', 400);
      if (e.message === 'INVALID_TIME_RANGE') return sendError(res, ERROR_CODES.VALIDATION, 'Check-out must be later than check-in; both times must be supplied together.', 400);
      sendError(res, ERROR_CODES.SERVER, 'Bulk mark failed.', 500);
    }
  },

  updateRecord: async (req, res) => {
    try {
      const scope = await resolveAttendanceScope(req);
      sendSuccess(res, await svc.updateRecord(req.db, req.params.id, req.user.companyId, req.user.id, req.body, scope.employeeIds));
    }
    catch (e) {
      if (e.message === 'NOT_FOUND') return sendError(res, ERROR_CODES.NOT_FOUND, 'Record not found.', 404);
      if (e.message === 'INVALID_STATUS') return sendError(res, ERROR_CODES.VALIDATION, 'Attendance status is invalid.', 400);
      if (e.message === 'INVALID_TIME_RANGE') return sendError(res, ERROR_CODES.VALIDATION, 'Check-out must be later than check-in; both times must be supplied together.', 400);
      if (e.message === 'CORRECTION_REASON_REQUIRED') return sendError(res, ERROR_CODES.VALIDATION, 'A correction reason is required.', 400);
      sendError(res, ERROR_CODES.SERVER, 'Update failed.', 500);
    }
  },

  submitRegularization: async (req, res) => {
    try {
      const { date, reason } = req.body;
      if (!date || !reason) return sendError(res, ERROR_CODES.VALIDATION, 'Date and reason are required.');
      const data = await svc.submitRegularization(req.db, req.user.employeeId, req.user.companyId, req.body);
      sendSuccess(res, data, 'Regularization request submitted.', 201);
    } catch (e) {
      if (e.message === 'REASON_TOO_SHORT')   return sendError(res, ERROR_CODES.VALIDATION, 'Reason must be at least 10 characters.', 400);
      if (e.message === 'INVALID_DATE') return sendError(res, ERROR_CODES.VALIDATION, 'A valid past attendance date is required.', 400);
      if (e.message === 'INVALID_TIME_RANGE') return sendError(res, ERROR_CODES.VALIDATION, 'Check-out must be later than check-in; both times must be supplied together.', 400);
      if (e.message === 'DUPLICATE_REQUEST')  return sendError(res, ERROR_CODES.DUPLICATE, 'A pending request already exists for this date.');
      sendError(res, ERROR_CODES.SERVER, 'Failed.', 500);
    }
  },

  getPendingRegularizations: async (req, res) => {
    try {
      const scope = await resolveAttendanceScope(req);
      sendSuccess(res, await svc.getPendingRegularizations(req.db, req.user.companyId, scope.approvalEmployeeIds));
    }
    catch (e) { sendError(res, ERROR_CODES.SERVER, 'Failed.', 500); }
  },

  approveRegularization: async (req, res) => {
    try {
      const scope = await resolveAttendanceScope(req);
      await svc.approveRegularization(req.db, req.params.id, req.user.companyId, req.user.id, scope.approvalEmployeeIds);
      eventNotifier.notifyRegularizationDecision({
        db: req.db,
        tenantId: req.user.centralTenantId,
        companyId: req.user.companyId,
        requestId: req.params.id,
        decision: 'approved',
      }).catch(() => {});
      sendSuccess(res, null, 'Regularization approved.');
    } catch (e) {
      if (e.message === 'NOT_FOUND') return sendError(res, ERROR_CODES.NOT_FOUND, 'Request not found.', 404);
      if (e.message === 'ALREADY_DECIDED') return sendError(res, ERROR_CODES.DUPLICATE, 'This request has already been decided.');
      sendError(res, ERROR_CODES.SERVER, 'Failed.', 500);
    }
  },

  rejectRegularization: async (req, res) => {
    try {
      const scope = await resolveAttendanceScope(req);
      await svc.rejectRegularization(req.db, req.params.id, req.user.companyId, req.user.id, req.body.reason, scope.approvalEmployeeIds);
      eventNotifier.notifyRegularizationDecision({
        db: req.db,
        tenantId: req.user.centralTenantId,
        companyId: req.user.companyId,
        requestId: req.params.id,
        decision: 'rejected',
        reason: req.body.reason,
      }).catch(() => {});
      sendSuccess(res, null, 'Regularization rejected.');
    } catch (e) {
      if (e.message === 'REASON_REQUIRED') return sendError(res, ERROR_CODES.VALIDATION, 'Rejection reason is required.');
      if (e.message === 'NOT_FOUND') return sendError(res, ERROR_CODES.NOT_FOUND, 'Request not found.', 404);
      if (e.message === 'ALREADY_DECIDED') return sendError(res, ERROR_CODES.DUPLICATE, 'This request has already been decided.');
      sendError(res, ERROR_CODES.SERVER, 'Failed.', 500);
    }
  },

  getPendingOvertime: async (req, res) => {
    try {
      const scope = await resolveAttendanceScope(req);
      sendSuccess(res, await svc.getPendingOvertime(req.db, req.user.companyId, scope.approvalEmployeeIds));
    }
    catch (e) { sendError(res, ERROR_CODES.SERVER, 'Failed.', 500); }
  },

  approveOvertime: async (req, res) => {
    try {
      const { type } = req.body;
      if (!['pay', 'comp_off'].includes(type)) return sendError(res, ERROR_CODES.VALIDATION, 'Type must be pay or comp_off.');
      const scope = await resolveAttendanceScope(req);
      await svc.approveOvertime(req.db, req.params.id, req.user.companyId, { type }, scope.approvalEmployeeIds);
      sendSuccess(res, null, `Overtime approved as ${type === 'pay' ? 'payment' : 'comp off'}.`);
    } catch (e) {
      if (e.message === 'NOT_FOUND') return sendError(res, ERROR_CODES.NOT_FOUND, 'Overtime record not found.', 404);
      if (e.message === 'ALREADY_DECIDED') return sendError(res, ERROR_CODES.DUPLICATE, 'Overtime has already been approved.');
      if (e.message === 'INVALID_OVERTIME_TYPE') return sendError(res, ERROR_CODES.VALIDATION, 'Overtime type must be pay or comp_off.', 400);
      if (e.message === 'COMP_OFF_LEAVE_TYPE_NOT_CONFIGURED') return sendError(res, ERROR_CODES.VALIDATION, 'Create an active CO leave type before approving comp-off.', 400);
      if (e.message === 'INVALID_OVERTIME_HOURS') return sendError(res, ERROR_CODES.VALIDATION, 'Approved overtime hours must be greater than zero.', 400);
      if (e.message === 'OT_RATE_NOT_CONFIGURED') return sendError(res, ERROR_CODES.VALIDATION, 'Configure a paid overtime multiplier in the employee salary structure before approving paid overtime.', 400);
      sendError(res, ERROR_CODES.SERVER, 'Failed.', 500);
    }
  },

  getShifts: async (req, res) => {
    try { sendSuccess(res, await svc.getShifts(req.db, req.user.companyId)); }
    catch (e) { sendError(res, ERROR_CODES.SERVER, 'Failed.', 500); }
  },

  createShift: async (req, res) => {
    try {
      const { name, startTime, endTime } = req.body;
      if (!name || !startTime || !endTime) return sendError(res, ERROR_CODES.VALIDATION, 'Name, start time, and end time are required.');
      sendSuccess(res, await svc.createShift(req.db, req.user.companyId, req.body, { userId: req.user.id, ipAddress: req.ip }), 'Shift created.', 201);
    } catch (e) { return handleShiftError(res, e); }
  },

  updateShift: async (req, res) => {
    try { sendSuccess(res, await svc.updateShift(req.db, req.params.id, req.user.companyId, req.body, { userId: req.user.id, ipAddress: req.ip })); }
    catch (e) { return handleShiftError(res, e); }
  },

  deleteShift: async (req, res) => {
    try { sendSuccess(res, await svc.deleteShift(req.db, req.params.id, req.user.companyId, { userId: req.user.id, ipAddress: req.ip }), 'Shift deleted.'); }
    catch (e) { return handleShiftError(res, e); }
  },

  getHolidays: async (req, res) => {
    try { sendSuccess(res, await svc.getHolidays(req.db, req.user.companyId, req.query.year)); }
    catch (e) { sendError(res, ERROR_CODES.SERVER, 'Failed.', 500); }
  },

  addHoliday: async (req, res) => {
    try {
      const { date, name } = req.body;
      if (!date || !name) return sendError(res, ERROR_CODES.VALIDATION, 'Date and name are required.');
      sendSuccess(res, await svc.addHoliday(req.db, req.user.companyId, req.body), 'Holiday added.', 201);
    } catch (e) { sendError(res, ERROR_CODES.SERVER, 'Failed.', 500); }
  },

  deleteHoliday: async (req, res) => {
    try { sendSuccess(res, await svc.deleteHoliday(req.db, req.params.id, req.user.companyId), 'Holiday removed.'); }
    catch (e) {
      if (e.message === 'NOT_FOUND') return sendError(res, ERROR_CODES.NOT_FOUND, 'Holiday not found.', 404);
      sendError(res, ERROR_CODES.SERVER, 'Failed.', 500);
    }
  },

  loadNationalHolidays: async (req, res) => {
    try { sendSuccess(res, await svc.loadNationalHolidays(req.db, req.user.companyId, req.body.year)); }
    catch (e) { sendError(res, ERROR_CODES.SERVER, 'Failed.', 500); }
  },

  monthlyReport: async (req, res) => {
    try {
      const { month, year } = req.query;
      if (!month || !year) return sendError(res, ERROR_CODES.VALIDATION, 'Month and year are required.');
      const scope = await resolveAttendanceScope(req);
      sendSuccess(res, await svc.monthlyReport(req.db, req.user.companyId, month, year, scope.employeeIds));
    } catch (e) { sendError(res, ERROR_CODES.SERVER, 'Failed.', 500); }
  },
};

module.exports = ctrl;

