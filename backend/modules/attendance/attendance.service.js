/**
 * @file attendance.service.js
 * @description Attendance tracking and regularization logic with enriched Mac-style logging.
 */
const logger = require('../../shared/utils/logger');
const { THEME } = require('../../shared/utils/uiConstants');
const settingsService = require('../settings/settings.service');
const { resolveEmployeeDataScope } = require('../../shared/utils/employeeDataScope');

const WEEKDAY_INDEX = { sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6 };
const normalizeShiftPayload = (data = {}) => ({
  ...data,
  lateGraceMins: data.lateGraceMins ?? data.lateGraceMinutes,
  earlyLeaveMins: data.earlyLeaveMins ?? data.earlyGraceMinutes,
  weekOffs: Array.isArray(data.weekOffs)
    ? data.weekOffs.map((day) => typeof day === 'number' ? day : WEEKDAY_INDEX[String(day).toLowerCase()])
    : data.weekOffs,
});

const todayIST = () => {
  const now = new Date();
  now.setMinutes(now.getMinutes() + 330);
  return now.toISOString().slice(0, 10); 
};

const calcWorkingHours = (checkIn, checkOut) => {
  if (!checkIn || !checkOut) return 0;
  return Math.round((new Date(checkOut) - new Date(checkIn)) / 1000 / 60) / 60;
};

const lockCompanyEmployee = async (tx, companyId, employeeId) => {
  if (!companyId || !employeeId || typeof tx.$queryRaw !== 'function') throw new Error('NOT_FOUND');
  const rows = await tx.$queryRaw`
    SELECT id FROM employees
    WHERE id = ${employeeId} AND company_id = ${companyId} AND deleted_at IS NULL
    FOR SHARE
  `;
  if (!rows.length) throw new Error('NOT_FOUND');
};

const getEffectiveShift = async (db, employeeId, companyId, date) => {
  // Approved one-day swap overrides take precedence over the standing roster.
  if (db.employee_shift_overrides?.findFirst) {
    const override = await db.employee_shift_overrides.findFirst({
      where: {
        company_id: companyId,
        employee_id: employeeId,
        shift_date: date,
        shift: { company_id: companyId, deleted_at: null, is_active: true },
      },
      include: { shift: true },
    });
    if (override?.shift) return override.shift;
  }
  if (!db.employee_shifts?.findFirst) return null;
  const assignment = await db.employee_shifts.findFirst({
    where: {
      company_id: companyId,
      employee_id: employeeId,
      deleted_at: null,
      effective_from: { lte: date },
      OR: [{ effective_to: null }, { effective_to: { gte: date } }],
      shift: { company_id: companyId, deleted_at: null, is_active: true },
    },
    include: { shift: true },
    orderBy: { effective_from: 'desc' },
  });
  return assignment?.shift || null;
};

const istMinutes = (date) => {
  const ist = new Date(new Date(date).getTime() + 330 * 60000);
  return ist.getUTCHours() * 60 + ist.getUTCMinutes();
};

const attendanceTimingFlags = (checkIn, checkOut, shift) => {
  if (!shift) return { late_arrival: false, early_departure: false };
  let lateArrival = false;
  let earlyDeparture = false;
  if (checkIn && shift.start_time) {
    const [hour, minute] = shift.start_time.split(':').map(Number);
    lateArrival = istMinutes(checkIn) > hour * 60 + minute + (shift.late_grace_mins ?? 15);
  }
  if (checkOut && shift.end_time) {
    const [hour, minute] = shift.end_time.split(':').map(Number);
    earlyDeparture = istMinutes(checkOut) < hour * 60 + minute - (shift.early_leave_mins ?? 15);
  }
  return { late_arrival: lateArrival, early_departure: earlyDeparture };
};

const ALLOWED_ATTENDANCE_STATUSES = new Set(['present', 'absent', 'half_day', 'on_leave', 'week_off', 'holiday']);

const validTimePair = (checkIn, checkOut) => {
  if (!checkIn && !checkOut) return true;
  if (!checkIn && checkOut) return false;
  const start = new Date(checkIn).getTime();
  if (!Number.isFinite(start)) return false;
  if (!checkOut) return true;
  const end = new Date(checkOut).getTime();
  return Number.isFinite(end) && end > start;
};

const formatMinutes = (totalMinutes) => {
  const h = Math.floor(totalMinutes / 60);
  const m = Math.round(totalMinutes % 60);
  return `${h}h ${m}m`;
};

const findCompanyRegularizationRequest = async (db, requestId, companyId, status = 'pending') => {
  // Keep both the child ownership key and parent binding in the lookup so
  // ownership remains explicit even if an employee is reassigned concurrently.
  const rows = await db.$queryRaw`
    SELECT rr.id, rr.company_id, rr.employee_id, rr.date, rr.requested_checkin, rr.requested_checkout
    FROM regularization_requests AS rr
    INNER JOIN employees AS e
      ON e.company_id = rr.company_id AND e.id = rr.employee_id
    WHERE rr.id = ${requestId}
      AND rr.company_id = ${companyId}
      AND rr.status = ${status}
      AND e.deleted_at IS NULL
    LIMIT 1
  `;
  return rows[0] || null;
};

const sanitizeEmployeeOrgReferences = (employee, companyId) => {
  if (!employee) return employee;
  const safe = { ...employee };
  for (const relationName of ['department', 'designation']) {
    const relation = safe[relationName];
    if (!relation) continue;
    if (relation.company_id !== companyId) {
      safe[relationName] = null;
      continue;
    }
    const { company_id: _companyId, ...publicFields } = relation;
    safe[relationName] = publicFields;
  }
  return safe;
};

const attendanceService = {

  dashboard: async (db, companyId, date, actor = {}) => {
    const targetDate = date || todayIST();
    const scope = await resolveEmployeeDataScope(db, companyId, actor);
    const employeeScope = scope.isHR ? {} : { id: { in: scope.employeeIds } };
    const attendanceEmployeeScope = scope.isHR
      ? { company_id: companyId }
      : { company_id: companyId, id: { in: scope.employeeIds } };
    logger.debug(`${THEME.ICONS.INFO} Fetching attendance dashboard for ${targetDate}`);

    const notMarkedWhere = {
      company_id: companyId,
      ...employeeScope,
      status: 'active',
      deleted_at: null,
      attendance: { none: { date: new Date(targetDate) } },
    };
    const [totalActive, todayRecords, notMarked, notMarkedCount] = await Promise.all([
      db.employees.count({
        where: { company_id: companyId, ...employeeScope, status: 'active', deleted_at: null },
      }),
      db.attendance.findMany({
        where: {
          date:     new Date(targetDate),
          employee: attendanceEmployeeScope,
        },
        include: {
          employee: {
            select: {
              id: true, first_name: true, last_name: true,
              employee_code: true, department: { select: { name: true, company_id: true } },
            },
          },
        },
        orderBy: { check_in: 'asc' },
      }),
      db.employees.findMany({
        where: notMarkedWhere,
        select: {
          id: true, first_name: true, last_name: true,
          employee_code: true, department: { select: { name: true, company_id: true } },
        },
        take: 100,
      }),
      db.employees.count({ where: notMarkedWhere }),
    ]);

    const present   = todayRecords.filter(r => r.status === 'present').length;
    const onLeave   = todayRecords.filter(r => r.status === 'on_leave').length;
    const absent    = todayRecords.filter(r => r.status === 'absent').length;
    const halfDay   = todayRecords.filter(r => r.status === 'half_day').length;
    const lateCount = todayRecords.filter(r => r.late_arrival).length;

    return {
      date:      targetDate,
      summary:   { totalActive, present, absent, onLeave, halfDay, notMarked: notMarkedCount, lateCount },
      records:   todayRecords.map((record) => attendanceService._fmt({
        ...record,
        employee: sanitizeEmployeeOrgReferences(record.employee, companyId),
      })),
      notMarked: notMarked.map((employee) => sanitizeEmployeeOrgReferences(employee, companyId)),
    };
  },

  list: async (db, companyId, query = {}, scopedEmployeeIds = null) => {
    const { date, from, to, employeeId, month, year, status, limit = 50, cursor } = query;
    if (Array.isArray(scopedEmployeeIds) && scopedEmployeeIds.length === 0) return [];
    logger.debug(`${THEME.ICONS.PROCESS} Listing attendance records for company: ${companyId}`);

    const where = { employee: { company_id: companyId, ...(Array.isArray(scopedEmployeeIds) ? { id: { in: scopedEmployeeIds } } : {}) } };
    if (from !== undefined || to !== undefined) {
      const isValidDate = (value) => typeof value === 'string'
        && /^\d{4}-\d{2}-\d{2}$/.test(value)
        && Number.isFinite(new Date(value).getTime())
        && new Date(value).toISOString().slice(0, 10) === value;
      if (!isValidDate(from) || !isValidDate(to) || from > to || date || (month && year)) {
        throw new Error('INVALID_DATE_RANGE');
      }
      const endExclusive = new Date(`${to}T00:00:00.000Z`);
      endExclusive.setUTCDate(endExclusive.getUTCDate() + 1);
      where.date = { gte: new Date(`${from}T00:00:00.000Z`), lt: endExclusive };
    } else if (date) {
      where.date = new Date(date);
    }
    if (employeeId) where.employee_id = employeeId;
    if (status)     where.status      = status;
    if (month && year) {
      const start = new Date(`${year}-${String(month).padStart(2,'0')}-01`);
      const end   = new Date(start);
      end.setMonth(end.getMonth() + 1);
      where.date = { gte: start, lt: end };
    }

    const records = await db.attendance.findMany({
      where,
      take:    Math.min(Math.max(parseInt(limit, 10) || 50, 1), 100),
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      orderBy: [{ date: 'desc' }, { check_in: 'asc' }],
      include: {
        employee: {
          select: { id: true, first_name: true, last_name: true, employee_code: true },
        },
      },
    });

    return records.map(attendanceService._fmt);
  },

  getToday: async (db, employeeId, companyId) => {
    const today  = todayIST();
    logger.debug(`${THEME.ICONS.INFO} Getting today's record for employee: ${employeeId}`);
    const employee = await db.employees.findFirst({ where: { id: employeeId, company_id: companyId, deleted_at: null }, select: { id: true } });
    if (!employee) throw new Error('NOT_FOUND');
    const record = await db.attendance.findFirst({
      where: { employee_id: employee.id, date: new Date(today), employee: { company_id: companyId } },
    });
    return record ? attendanceService._fmt(record) : null;
  },

  checkIn: async (db, companyId, employeeId) => db.$transaction(async (tx) => {
    await lockCompanyEmployee(tx, companyId, employeeId);
    const employee = await tx.employees.findFirst({
      where: { id: employeeId, company_id: companyId, deleted_at: null },
      select: { id: true },
    });
    if (!employee) throw new Error('NOT_FOUND');

    const today = todayIST();
    const now = new Date();
    logger.info(`${THEME.ICONS.WAIT} Check-in attempt: ${employeeId} at ${now.toISOString()}`);

    const existing = await tx.attendance.findFirst({
      where: { employee_id: employee.id, date: new Date(today), employee: { company_id: companyId } },
    });
    if (existing?.check_in) throw new Error('ALREADY_CHECKED_IN');

    let isLate = false;
    const shiftDate = new Date(today);
    const effectiveShift = await getEffectiveShift(tx, employeeId, companyId, shiftDate);
    const empShift = effectiveShift ? { shift: effectiveShift } : null;

    if (empShift?.shift?.start_time) {
      const [sh, sm] = empShift.shift.start_time.split(':').map(Number);
      const grace = empShift.shift.late_grace_mins ?? 15;
      const istNow = new Date(now.getTime() + 330 * 60000);
      const nowMin = istNow.getHours() * 60 + istNow.getMinutes();
      isLate = nowMin > (sh * 60 + sm + grace);
    }

    const attendanceData = {
      check_in: now,
      status: 'present',
      late_arrival: isLate,
      location_lat: null,
      location_lng: null,
      ip_address: null,
    };
    if (existing) {
      const updated = await tx.attendance.updateMany({
        where: { id: existing.id, check_in: null },
        data: attendanceData,
      });
      if (updated.count !== 1) throw new Error('ALREADY_CHECKED_IN');
    } else {
      try {
        await tx.attendance.create({
          data: { employee_id: employeeId, date: new Date(today), ...attendanceData },
        });
      } catch (error) {
        if (error.code === 'P2002') throw new Error('ALREADY_CHECKED_IN');
        throw error;
      }
    }

    logger.info(`${THEME.ICONS.SUCCESS} Check-in confirmed: ${employeeId}`);
    return {
      checkInTime: now.toISOString(),
      isLate,
      message: isLate ? 'Checked in (late arrival)' : 'Checked in successfully',
    };
  }),

  checkOut: async (db, companyId, employeeId) => db.$transaction(async (tx) => {
    await lockCompanyEmployee(tx, companyId, employeeId);
    const employee = await tx.employees.findFirst({
      where: { id: employeeId, company_id: companyId, deleted_at: null },
      select: { id: true },
    });
    if (!employee) throw new Error('NOT_FOUND');

    const today = todayIST();
    const now = new Date();
    logger.info(`${THEME.ICONS.WAIT} Check-out attempt: ${employeeId}`);

    const record = await tx.attendance.findFirst({
      where: { employee_id: employee.id, date: new Date(today), employee: { company_id: companyId } },
    });
    if (!record?.check_in) throw new Error('NOT_CHECKED_IN');
    if (record.check_out) throw new Error('ALREADY_CHECKED_OUT');

    const workingHours = calcWorkingHours(record.check_in, now);
    let overtimeHours = 0;
    let isEarlyDeparture = false;
    const shiftDate = new Date(today);
    const effectiveShift = await getEffectiveShift(tx, employeeId, companyId, shiftDate);
    const empShift = effectiveShift ? { shift: effectiveShift } : null;

    if (empShift?.shift) {
      overtimeHours = Math.max(0, workingHours - (empShift.shift.total_hours || 8));
      if (empShift.shift.end_time) {
        const [eh, em] = empShift.shift.end_time.split(':').map(Number);
        const grace = empShift.shift.early_leave_mins ?? 15;
        const istNow = new Date(now.getTime() + 330 * 60000);
        isEarlyDeparture = (istNow.getHours() * 60 + istNow.getMinutes()) < (eh * 60 + em - grace);
      }
    }

    const updated = await tx.attendance.updateMany({
      where: { id: record.id, check_out: null },
      data: {
        check_out: now,
        working_hours: workingHours,
        overtime_hours: overtimeHours,
        early_departure: isEarlyDeparture,
        ot_status: overtimeHours > 0 ? 'pending' : null,
      },
    });
    if (updated.count !== 1) throw new Error('ALREADY_CHECKED_OUT');

    logger.info(`${THEME.ICONS.SUCCESS} Check-out confirmed: ${employeeId} (Hrs: ${workingHours.toFixed(2)})`);
    const workingMinutes = workingHours * 60;
    return {
      checkOutTime: now.toISOString(),
      workingHours: workingHours.toFixed(2),
      workingTime: formatMinutes(workingMinutes),
      overtimeHours: overtimeHours.toFixed(2),
      message: `Checked out. Total: ${formatMinutes(workingMinutes)}`,
    };
  }),

  getUnmarked: async (db, companyId, date, scopedEmployeeIds = null) => {
    const targetDate = date || todayIST();
    if (Array.isArray(scopedEmployeeIds) && scopedEmployeeIds.length === 0) return [];
    const employees = await db.employees.findMany({
      where: {
        company_id: companyId,
        ...(Array.isArray(scopedEmployeeIds) ? { id: { in: scopedEmployeeIds } } : {}),
        status:     'active',
        deleted_at: null,
        attendance: { none: { date: new Date(targetDate) } },
      },
      select: {
        id: true, first_name: true, last_name: true, employee_code: true,
        department:  { select: { name: true, company_id: true } },
        designation: { select: { name: true, company_id: true } },
      },
      orderBy: [{ first_name: 'asc' }],
    });
    return employees.map((employee) => sanitizeEmployeeOrgReferences(employee, companyId));
  },

  bulkMark: async (db, companyId, userId, { date, records }, scopedEmployeeIds = null) => {
    if (Array.isArray(scopedEmployeeIds) && records.some((record) => !scopedEmployeeIds.includes(record.employeeId))) throw new Error('OUT_OF_SCOPE');
    const targetDate = new Date(date);
    const today      = new Date(todayIST());
    if (!Number.isFinite(targetDate.getTime())) throw new Error('INVALID_DATE');
    if (targetDate > today) throw new Error('FUTURE_DATE');

    const results = { saved: 0, errors: [], auditLogFailed: false };

    for (const rec of records) {
      try {
        if (!ALLOWED_ATTENDANCE_STATUSES.has(rec.status || 'present')) throw new Error('INVALID_STATUS');
        if (!validTimePair(rec.checkIn, rec.checkOut)) throw new Error('INVALID_TIME_RANGE');
        await db.$transaction(async (tx) => {
          await lockCompanyEmployee(tx, companyId, rec.employeeId);
          const employee = await tx.employees.findFirst({
          where: { id: rec.employeeId, company_id: companyId, deleted_at: null },
          select: { id: true },
        });
        if (!employee) throw new Error('NOT_FOUND');
        const attendanceKey = { employee_id: rec.employeeId, date: targetDate };
        const existingAttendance = await tx.attendance.findUnique({ where: { employee_id_date: attendanceKey } });
        const checkIn = rec.checkIn !== undefined
          ? (rec.checkIn ? new Date(rec.checkIn) : null)
          : (existingAttendance?.check_in || null);
        const checkOut = rec.checkOut !== undefined
          ? (rec.checkOut ? new Date(rec.checkOut) : null)
          : (existingAttendance?.check_out || null);
        if (!validTimePair(checkIn, checkOut)) throw new Error('INVALID_TIME_RANGE');
        const workingHours = checkIn && checkOut ? calcWorkingHours(checkIn, checkOut) : 0;
        const shift = await getEffectiveShift(tx, employee.id, companyId, targetDate);
        const overtimeHours = shift && workingHours > 0
          ? Math.max(0, workingHours - (Number(shift.total_hours) || 8))
          : 0;
        const timingFlags = attendanceTimingFlags(checkIn, checkOut, shift);

        await tx.attendance.upsert({
          where: { employee_id_date: { employee_id: rec.employeeId, date: targetDate } },
          update: {
            check_in: checkIn,
            check_out: checkOut,
            status: rec.status || 'present',
            working_hours: workingHours,
            overtime_hours: overtimeHours,
            ot_status: overtimeHours > 0 ? 'pending' : null,
            ot_type: null,
            late_arrival: timingFlags.late_arrival,
            early_departure: timingFlags.early_departure,
          },
          create: {
            employee_id: rec.employeeId,
            date: targetDate,
            check_in: checkIn,
            check_out: checkOut,
            status: rec.status || 'present',
            working_hours: workingHours,
            overtime_hours: overtimeHours,
            ot_status: overtimeHours > 0 ? 'pending' : null,
            ot_type: null,
            late_arrival: timingFlags.late_arrival,
            early_departure: timingFlags.early_departure,
          },
        });
        });
        results.saved++;
      } catch (err) {
        results.errors.push({ employeeId: rec.employeeId, error: err.message });
      }
    }

    try {
      await db.audit_logs.create({
        data: {
          company_id:  companyId,
          user_id:     userId,
          module:      'attendance',
          action:      'bulk_mark',
          record_type: 'attendance',
          record_id:   String(date),
          new_values:  JSON.stringify({ date, count: results.saved }),
        },
      });
    } catch (err) {
      results.auditLogFailed = true;
      logger.error('[Attendance/bulkMark] Audit log write failed', {
        error: err.message,
        companyId,
        userId,
        date: String(date),
        saved: results.saved,
      });
    }

    return results;
  },

  updateRecord: async (db, id, companyId, userId, data = {}, scopedEmployeeIds = null) => {
    const correctionReason = typeof data.correctionReason === 'string' ? data.correctionReason.trim() : '';
    if (!correctionReason) throw new Error('CORRECTION_REASON_REQUIRED');
    if (typeof userId !== 'string' || !userId.trim()) throw new Error('INVALID_CORRECTION_ACTOR');

    return db.$transaction(async (tx) => {
      const record = await tx.attendance.findFirst({
        where: { id, employee: { company_id: companyId, deleted_at: null, ...(Array.isArray(scopedEmployeeIds) ? { id: { in: scopedEmployeeIds } } : {}) } },
      });
      if (!record) throw new Error('NOT_FOUND');
      await lockCompanyEmployee(tx, companyId, record.employee_id);

      const nextCheckIn = data.checkIn !== undefined
        ? (data.checkIn ? new Date(data.checkIn) : null)
        : record.check_in;
      const nextCheckOut = data.checkOut !== undefined
        ? (data.checkOut ? new Date(data.checkOut) : null)
        : record.check_out;
      if (!validTimePair(nextCheckIn, nextCheckOut)) throw new Error('INVALID_TIME_RANGE');
      if (data.status && !ALLOWED_ATTENDANCE_STATUSES.has(data.status)) throw new Error('INVALID_STATUS');

      const timesChanged = data.checkIn !== undefined || data.checkOut !== undefined;
      const workingHours = timesChanged
        ? (nextCheckIn && nextCheckOut ? calcWorkingHours(nextCheckIn, nextCheckOut) : 0)
        : record.working_hours;
      const shift = timesChanged ? await getEffectiveShift(tx, record.employee_id, companyId, record.date) : null;
      const overtimeHours = timesChanged && shift && workingHours > 0
        ? Math.max(0, workingHours - (Number(shift.total_hours) || 8))
        : timesChanged ? 0 : record.overtime_hours;
      const timingFlags = timesChanged
        ? attendanceTimingFlags(nextCheckIn, nextCheckOut, shift)
        : { late_arrival: record.late_arrival, early_departure: record.early_departure };

      const updateData = {
        check_in: nextCheckIn,
        check_out: nextCheckOut,
        status: data.status || record.status,
        working_hours: workingHours,
        overtime_hours: overtimeHours,
        ...(timesChanged ? { ot_status: overtimeHours > 0 ? 'pending' : null, ot_type: null } : {}),
        late_arrival: timingFlags.late_arrival,
        early_departure: timingFlags.early_departure,
        regularized: data.regularized ?? record.regularized,
      };
      const updated = await tx.attendance.updateMany({
        where: { id, employee: { company_id: companyId, deleted_at: null, ...(Array.isArray(scopedEmployeeIds) ? { id: { in: scopedEmployeeIds } } : {}) } },
        data: updateData,
      });
      if (updated.count !== 1) throw new Error('NOT_FOUND');

      const updatedRecord = await tx.attendance.findFirst({
        where: { id, employee: { company_id: companyId, deleted_at: null, ...(Array.isArray(scopedEmployeeIds) ? { id: { in: scopedEmployeeIds } } : {}) } },
      });
      if (!updatedRecord) throw new Error('NOT_FOUND');

      await tx.audit_logs.create({
        data: {
          company_id: companyId,
          user_id: userId,
          module: 'attendance',
          action: 'correction',
          record_type: 'attendance',
          record_id: String(id),
          old_values: JSON.stringify({
            status: record.status,
            check_in: record.check_in,
            check_out: record.check_out,
            working_hours: record.working_hours,
            overtime_hours: record.overtime_hours,
            late_arrival: record.late_arrival,
            early_departure: record.early_departure,
            regularized: record.regularized,
          }),
          new_values: JSON.stringify({
            status: updatedRecord.status,
            check_in: updatedRecord.check_in,
            check_out: updatedRecord.check_out,
            working_hours: updatedRecord.working_hours,
            overtime_hours: updatedRecord.overtime_hours,
            late_arrival: updatedRecord.late_arrival,
            early_departure: updatedRecord.early_departure,
            regularized: updatedRecord.regularized,
            correctionReason,
          }),
        },
      });

      return updatedRecord;
    });
  },

  submitRegularization: async (db, employeeId, companyId, data) => {
    const { date, requestedCheckIn, requestedCheckOut, reason } = data;
    if (!reason || reason.trim().length < 10) throw new Error('REASON_TOO_SHORT');
    if (!date || !Number.isFinite(new Date(date).getTime()) || new Date(date) > new Date(todayIST())) throw new Error('INVALID_DATE');
    if (!validTimePair(requestedCheckIn, requestedCheckOut)) throw new Error('INVALID_TIME_RANGE');

    try {
      return await db.$transaction(async (tx) => {
        await lockCompanyEmployee(tx, companyId, employeeId);
        const employee = await tx.employees.findFirst({
          where: { id: employeeId, company_id: companyId, deleted_at: null },
          select: { id: true },
        });
        if (!employee) throw new Error('NOT_FOUND');

        const targetDate = new Date(date);
        const existing = await tx.regularization_requests.findFirst({
          where: { company_id: companyId, employee_id: employee.id, date: targetDate, status: 'pending' },
          select: { id: true },
        });
        if (existing) throw new Error('DUPLICATE_REQUEST');

        return tx.regularization_requests.create({
          data: {
            company_id: companyId,
            employee_id: employee.id,
            date: targetDate,
            requested_checkin: requestedCheckIn ? new Date(requestedCheckIn) : null,
            requested_checkout: requestedCheckOut ? new Date(requestedCheckOut) : null,
            reason: reason.trim(),
            status: 'pending',
          },
        });
      }, { isolationLevel: 'Serializable' });
    } catch (error) {
      if (error.code === 'P2002' || error.code === 'P2034') throw new Error('DUPLICATE_REQUEST');
      throw error;
    }
  },

  getPendingRegularizations: async (db, companyId, scopedEmployeeIds = null) => {
    if (Array.isArray(scopedEmployeeIds) && scopedEmployeeIds.length === 0) return [];
    // Company ownership is stored on the request and reinforced by a composite employee FK.
    return db.$queryRaw`
      SELECT
        rr.id,
        rr.employee_id,
        rr.date,
        rr.requested_checkin,
        rr.requested_checkout,
        rr.reason,
        rr.document_url,
        rr.status,
        rr.approved_by,
        rr.approved_at,
        rr.rejection_reason,
        rr.created_at,
        rr.updated_at,
        jsonb_build_object(
          'id', e.id,
          'first_name', e.first_name,
          'last_name', e.last_name,
          'employee_code', e.employee_code
        ) AS employee
      FROM regularization_requests AS rr
      INNER JOIN employees AS e
        ON e.company_id = rr.company_id AND e.id = rr.employee_id
      WHERE rr.company_id = ${companyId}
        AND e.deleted_at IS NULL
        AND (${scopedEmployeeIds === null} OR e.id = ANY(string_to_array(${Array.isArray(scopedEmployeeIds) ? scopedEmployeeIds.join(',') : ''}, ',')::text[]))
        AND rr.status = 'pending'
      ORDER BY rr.created_at ASC
    `;
  },

  approveRegularization: async (db, requestId, companyId, approverId, scopedEmployeeIds = null) => db.$transaction(async (tx) => {
    const req = await findCompanyRegularizationRequest(tx, requestId, companyId);
    if (!req || (Array.isArray(scopedEmployeeIds) && !scopedEmployeeIds.includes(req.employee_id))) throw new Error('NOT_FOUND');
    await lockCompanyEmployee(tx, companyId, req.employee_id);

    const claimed = await tx.regularization_requests.updateMany({
      // Keep the employee binding observed and company-validated above in the
      // compare-and-set itself; a concurrent reassignment must not be approved.
      where: { id: requestId, company_id: companyId, employee_id: Array.isArray(scopedEmployeeIds) ? { equals: req.employee_id, in: scopedEmployeeIds } : req.employee_id, status: 'pending' },
      data: { status: 'approved', approved_by: approverId, approved_at: new Date() },
    });
    if (claimed.count !== 1) throw new Error('ALREADY_DECIDED');

    const workingHours = req.requested_checkin && req.requested_checkout
      ? calcWorkingHours(req.requested_checkin, req.requested_checkout) : 0;
    const shift = await getEffectiveShift(tx, req.employee_id, companyId, req.date);
    const overtimeHours = shift && workingHours > 0
      ? Math.max(0, workingHours - (Number(shift.total_hours) || 8))
      : 0;
    const timingFlags = attendanceTimingFlags(req.requested_checkin, req.requested_checkout, shift);

    await tx.attendance.upsert({
      where: { employee_id_date: { employee_id: req.employee_id, date: req.date } },
      update: {
        check_in: req.requested_checkin,
        check_out: req.requested_checkout,
        status: 'present',
        working_hours: workingHours,
        overtime_hours: overtimeHours,
        ot_status: overtimeHours > 0 ? 'pending' : null,
        ot_type: null,
        late_arrival: timingFlags.late_arrival,
        early_departure: timingFlags.early_departure,
        regularized: true,
      },
      create: {
        employee_id: req.employee_id,
        date: req.date,
        check_in: req.requested_checkin,
        check_out: req.requested_checkout,
        status: 'present',
        working_hours: workingHours,
        overtime_hours: overtimeHours,
        ot_status: overtimeHours > 0 ? 'pending' : null,
        ot_type: null,
        late_arrival: timingFlags.late_arrival,
        early_departure: timingFlags.early_departure,
        regularized: true,
      },
    });
  }),

  rejectRegularization: async (db, requestId, companyId, approverId, reason, scopedEmployeeIds = null) => db.$transaction(async (tx) => {
    if (!reason || !String(reason).trim()) throw new Error('REASON_REQUIRED');
    const request = await findCompanyRegularizationRequest(tx, requestId, companyId);
    if (!request || (Array.isArray(scopedEmployeeIds) && !scopedEmployeeIds.includes(request.employee_id))) throw new Error('NOT_FOUND');
    await lockCompanyEmployee(tx, companyId, request.employee_id);

    // Compare-and-set prevents two approvers from deciding the same pending request.
    const updated = await tx.regularization_requests.updateMany({
      where: { id: request.id, company_id: companyId, employee_id: Array.isArray(scopedEmployeeIds) ? { equals: request.employee_id, in: scopedEmployeeIds } : request.employee_id, status: 'pending' },
      data: { status: 'rejected', approved_by: approverId, rejection_reason: String(reason).trim() },
    });
    if (updated.count !== 1) throw new Error('ALREADY_DECIDED');
    return { rejected: true };
  }),

  getPendingOvertime: async (db, companyId, scopedEmployeeIds = null) => {
    if (Array.isArray(scopedEmployeeIds) && scopedEmployeeIds.length === 0) return [];
    return db.attendance.findMany({
      where: {
        employee: { company_id: companyId, deleted_at: null, ...(Array.isArray(scopedEmployeeIds) ? { id: { in: scopedEmployeeIds } } : {}) },
        overtime_hours: { gt: 0 },
        ot_status:     'pending',
      },
      include: {
        employee: { select: { id: true, first_name: true, last_name: true } },
      },
      orderBy: { date: 'desc' },
    });
  },

  approveOvertime: async (db, id, companyId, { type }, scopedEmployeeIds = null) => db.$transaction(async (tx) => {
    if (!['pay', 'comp_off'].includes(type)) throw new Error('INVALID_OVERTIME_TYPE');
    const record = await tx.attendance.findFirst({
      where: { id, employee: { company_id: companyId, deleted_at: null, ...(Array.isArray(scopedEmployeeIds) ? { id: { in: scopedEmployeeIds } } : {}) }, ot_status: 'pending' },
    });
    if (!record) throw new Error('NOT_FOUND');
    await lockCompanyEmployee(tx, companyId, record.employee_id);

    const claimed = await tx.attendance.updateMany({
      where: { id, ot_status: 'pending', employee: { company_id: companyId, deleted_at: null, ...(Array.isArray(scopedEmployeeIds) ? { id: { in: scopedEmployeeIds } } : {}) } },
      data: { ot_status: 'approved', ot_type: type },
    });
    if (claimed.count !== 1) throw new Error('ALREADY_DECIDED');

    if (type === 'comp_off') {
      const compOffType = await tx.leave_types.findFirst({
        where: { company_id: companyId, code: 'CO', deleted_at: null },
      });
      if (!compOffType) throw new Error('COMP_OFF_LEAVE_TYPE_NOT_CONFIGURED');
      const lockedCompOffType = await tx.$queryRaw`
        SELECT id FROM leave_types
        WHERE id = ${compOffType.id} AND company_id = ${companyId} AND deleted_at IS NULL
        FOR SHARE
      `;
      if (!lockedCompOffType.length) throw new Error('COMP_OFF_LEAVE_TYPE_NOT_CONFIGURED');

      const shiftAssignment = tx.employee_shifts?.findFirst
        ? await tx.employee_shifts.findFirst({
            where: {
              company_id: companyId,
              employee_id: record.employee_id,
              deleted_at: null,
              effective_from: { lte: record.date },
              OR: [{ effective_to: null }, { effective_to: { gte: record.date } }],
              shift: { company_id: companyId, deleted_at: null },
            },
            include: { shift: { select: { total_hours: true } } },
            orderBy: { effective_from: 'desc' },
          })
        : null;
      const scheduledHours = Number(shiftAssignment?.shift?.total_hours) > 0
        ? Number(shiftAssignment.shift.total_hours)
        : 8;
      const compOffDays = Math.round((Number(record.overtime_hours || 0) / scheduledHours) * 100) / 100;
      if (compOffDays <= 0) throw new Error('INVALID_OVERTIME_HOURS');

      const year = new Date(record.date).getFullYear();
      await tx.leave_balances.upsert({
        where: {
          company_id: companyId,
          employee_id_leave_type_id_year: {
            employee_id: record.employee_id, leave_type_id: compOffType.id, year,
          },
        },
        update: { accrued: { increment: compOffDays } },
        create: {
          company_id: companyId,
          employee_id: record.employee_id,
          leave_type_id: compOffType.id,
          year,
          opening: 0,
          accrued: compOffDays,
        },
      });
    } else {
      const salaryRows = await tx.employee_salaries.findMany({
        where: {
          company_id: companyId,
          employee_id: record.employee_id,
          effective_from: { lte: record.date },
          OR: [{ effective_to: null }, { effective_to: { gt: record.date } }],
        },
        include: { salary_structure: { select: { company_id: true, deleted_at: true, components: true } } },
        orderBy: { effective_from: 'desc' },
      });
      if (salaryRows.some((row) => row.salary_structure?.company_id !== companyId || row.salary_structure?.deleted_at !== null)) {
        throw new Error('INVALID_EMPLOYEE_SALARY_OWNERSHIP');
      }
      if (salaryRows.length > 1) throw new Error('AMBIGUOUS_EMPLOYEE_SALARY');
      const salary = salaryRows[0] || null;
      let components = [];
      try {
        components = typeof salary?.salary_structure?.components === 'string'
          ? JSON.parse(salary.salary_structure.components)
          : salary?.salary_structure?.components || [];
      } catch { components = []; }
      const overtimeRule = Array.isArray(components) ? components.find((item) => item?.code === 'overtime') : null;
      if (!Number.isFinite(Number(overtimeRule?.value)) || Number(overtimeRule.value) <= 0) {
        throw new Error('OT_RATE_NOT_CONFIGURED');
      }
    }
  }),

  getShifts: async (db, companyId) => settingsService.listShifts(db, companyId),

  createShift: async (db, companyId, data, actor) => settingsService.createShift(db, companyId, normalizeShiftPayload(data), actor),

  updateShift: async (db, id, companyId, data, actor) => settingsService.updateShift(db, companyId, id, normalizeShiftPayload(data), actor),

  deleteShift: async (db, id, companyId, actor) => settingsService.deleteShift(db, companyId, id, actor),

  getHolidays: async (db, companyId, year) => {
    const y = parseInt(year) || new Date().getFullYear();
    return db.holidays.findMany({
      where: {
        company_id: companyId,
        deleted_at: null,
        date: { gte: new Date(`${y}-01-01`), lte: new Date(`${y}-12-31`) },
      },
      orderBy: { date: 'asc' },
    });
  },

  addHoliday: async (db, companyId, data) => {
    const holidayDate = new Date(data.date);
    const branchIds = Array.isArray(data.branchIds)
      ? data.branchIds
      : (data.branchId ? [data.branchId] : []);

    return db.holidays.create({
      data: {
        company_id:          companyId,
        date:                holidayDate,
        year:                holidayDate.getFullYear(),
        name:                data.name,
        type:                data.type || 'national',
        recurring_yearly:    data.isRecurring || false,
        applicable_branches: JSON.stringify(branchIds),
      },
    });
  },

  deleteHoliday: async (db, id, companyId) => {
    const deleted = await db.holidays.updateMany({
      where: { id, company_id: companyId, deleted_at: null },
      data: { deleted_at: new Date() },
    });
    if (deleted.count !== 1) throw new Error('NOT_FOUND');
    return { deleted: true };
  },

  loadNationalHolidays: async (db, companyId, year) =>
    settingsService.loadNationalHolidays(db, companyId, year),

  monthlyReport: async (db, companyId, month, year, scopedEmployeeIds = null) => {
    const m     = parseInt(month);
    const y     = parseInt(year);
    const start = new Date(`${y}-${String(m).padStart(2,'0')}-01`);
    const end   = new Date(start);
    end.setMonth(end.getMonth() + 1);

    if (Array.isArray(scopedEmployeeIds) && scopedEmployeeIds.length === 0) return { month: m, year: y, employees: [] };
    const records = await db.attendance.findMany({
      where: {
        date: { gte: start, lt: end },
        employee: { company_id: companyId, ...(Array.isArray(scopedEmployeeIds) ? { id: { in: scopedEmployeeIds } } : {}) },
      },
      include: {
        employee: {
          select: {
            id: true, first_name: true, last_name: true,
            employee_code: true, department: { select: { name: true, company_id: true } },
          },
        },
      },
      orderBy: [{ employee_id: 'asc' }, { date: 'asc' }],
    });

    const byEmployee = {};
    for (const r of records) {
      r.employee = sanitizeEmployeeOrgReferences(r.employee, companyId);
      const id = r.employee_id;
      if (!byEmployee[id]) {
        byEmployee[id] = {
          employee: r.employee,
          present: 0, absent: 0, onLeave: 0,
          halfDay: 0, weekOff: 0, holiday: 0,
          totalHours: 0, overtimeHours: 0, lateDays: 0,
        };
      }
      const s = r.status;
      if (s === 'present')  byEmployee[id].present++;
      else if (s === 'absent')   byEmployee[id].absent++;
      else if (s === 'on_leave') byEmployee[id].onLeave++;
      else if (s === 'half_day') byEmployee[id].halfDay++;
      else if (s === 'week_off') byEmployee[id].weekOff++;
      else if (s === 'holiday')  byEmployee[id].holiday++;
      byEmployee[id].totalHours    += r.working_hours   || 0;
      byEmployee[id].overtimeHours += r.overtime_hours  || 0;
      if (r.late_arrival) byEmployee[id].lateDays++;
    }

    return { month: m, year: y, employees: Object.values(byEmployee) };
  },

  _attendanceTimingFlags: attendanceTimingFlags,

  _fmt: (r) => ({
    id:              r.id,
    employeeId:      r.employee_id,
    employee:        r.employee
      ? { id: r.employee.id, fullName: `${r.employee.first_name} ${r.employee.last_name}`,
          code: r.employee.employee_code, department: r.employee.department?.name || null }
      : null,
    date:            r.date,
    checkIn:         r.check_in,
    checkOut:        r.check_out,
    status:          r.status,
    workingHours:    r.working_hours,
    overtimeHours:   r.overtime_hours,
    isLateArrival:   r.late_arrival,
    isEarlyDeparture: r.early_departure,
    isRegularized:   r.regularized,
    otStatus:        r.ot_status,
    otType:          r.ot_type,
  }),
};

module.exports = attendanceService;

