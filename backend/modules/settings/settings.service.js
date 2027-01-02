const { getIndianHolidayCandidates } = require('./indianHolidayCalendar');
const { isTrustedSystemRole, normalizeRoleName } = require('../../shared/utils/isTrustedSystemRole');

function shiftMinutes(value) {
  if (typeof value !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    throw new Error('INVALID_SHIFT_TIME');
  }
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}

function shiftDuration(startTime, endTime) {
  let minutes = shiftMinutes(endTime) - shiftMinutes(startTime);
  if (minutes <= 0) minutes += 24 * 60;
  return minutes / 60;
}

async function countCompanyEmployeesByField(db, companyId, field, ids) {
  if (!ids.length) return new Map();
  const rows = await db.employees.groupBy({
    by: [field],
    where: { company_id: companyId, deleted_at: null, [field]: { in: ids } },
    _count: { _all: true },
  });
  return new Map(rows.map((row) => [row[field], row._count._all]));
}

async function countCompanyActiveShiftAssignments(db, companyId, shiftIds) {
  if (!shiftIds.length) return new Map();
  const employees = await db.employees.findMany({
    where: { company_id: companyId, deleted_at: null },
    select: { id: true },
  });
  const employeeIds = employees.map((employee) => employee.id);
  if (!employeeIds.length) return new Map();
  const rows = await db.employee_shifts.groupBy({
    by: ['shift_id'],
    where: {
      company_id: companyId,
      shift_id: { in: shiftIds },
      employee_id: { in: employeeIds },
      effective_to: null,
      deleted_at: null,
    },
    _count: { _all: true },
  });
  return new Map(rows.map((row) => [row.shift_id, row._count._all]));
}

function validateWeekOffs(weekOffs) {
  if (!Array.isArray(weekOffs) || weekOffs.some(day => !Number.isInteger(day) || day < 0 || day > 6)) {
    throw new Error('INVALID_WEEK_OFFS');
  }
}



const HOLIDAY_TYPES = new Set(['national', 'state', 'optional', 'company']);

function parseHolidayYear(value, fallback = new Date().getUTCFullYear()) {
  if (value === undefined || value === null || value === '') return fallback;
  const year = typeof value === 'number' ? value : (typeof value === 'string' && /^\d{4}$/.test(value) ? Number(value) : NaN);
  if (!Number.isInteger(year) || year < 1900 || year > 2200) throw new Error('INVALID_HOLIDAY_YEAR');
  return year;
}

function parseHolidayDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error('INVALID_HOLIDAY_DATE');
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new Error('INVALID_HOLIDAY_DATE');
  }
  return date;
}

function normalizeHolidayType(value, fallback = 'national') {
  const type = value === undefined || value === null || value === '' ? fallback : value;
  if (typeof type !== 'string' || !HOLIDAY_TYPES.has(type)) throw new Error('INVALID_HOLIDAY_TYPE');
  return type;
}

async function normalizeHolidayBranches(db, companyId, branchIds) {
  const ids = branchIds === undefined || branchIds === null ? [] : branchIds;
  if (!Array.isArray(ids) || ids.some((id) => typeof id !== 'string' || !id.trim()) || new Set(ids).size !== ids.length) {
    throw new Error('INVALID_HOLIDAY_BRANCHES');
  }
  if (!ids.length) return [];
  const rows = await db.branches.findMany({
    where: { company_id: companyId, id: { in: ids }, deleted_at: null, is_active: true },
    select: { id: true },
  });
  if (rows.length !== ids.length) throw new Error('INVALID_HOLIDAY_BRANCHES');
  return rows.map((row) => row.id);
}

function holidayAuditSnapshot(holiday) {
  if (!holiday) return null;
  let applicableBranches = [];
  try { applicableBranches = JSON.parse(holiday.applicable_branches || '[]'); } catch (_) { /* legacy malformed value is represented as empty */ }
  return {
    id: holiday.id,
    name: holiday.name,
    date: holiday.date instanceof Date ? holiday.date.toISOString().slice(0, 10) : holiday.date,
    year: holiday.year,
    type: holiday.type,
    applicableBranches,
    recurringYearly: holiday.recurring_yearly,
    deletedAt: holiday.deleted_at || null,
  };
}

async function writeHolidayAudit(tx, companyId, actor, action, recordId, oldHoliday, newHoliday) {
  if (!actor?.userId) throw new Error('HOLIDAY_AUDIT_ACTOR_REQUIRED');
  await tx.audit_logs.create({
    data: {
      company_id: companyId,
      user_id: actor.userId,
      module: 'attendance',
      action,
      record_id: recordId,
      record_type: 'holiday',
      old_values: oldHoliday ? JSON.stringify(holidayAuditSnapshot(oldHoliday)) : null,
      new_values: newHoliday ? JSON.stringify(holidayAuditSnapshot(newHoliday)) : null,
      ip_address: actor.ipAddress || null,
    },
  });
}


function shiftPolicySnapshot(shift) {
  if (!shift) return null;
  return {
    id: shift.id, name: shift.name, start_time: shift.start_time, end_time: shift.end_time,
    total_hours: shift.total_hours, late_grace_mins: shift.late_grace_mins,
    early_leave_mins: shift.early_leave_mins, week_offs: shift.week_offs,
    is_active: shift.is_active, deleted_at: shift.deleted_at || null,
  };
}
async function writeShiftPolicyAudit(tx, companyId, actor, action, shift, oldShift, newShift) {
  if (!actor?.userId) throw new Error('SHIFT_POLICY_AUDIT_ACTOR_REQUIRED');
  await tx.audit_logs.create({ data: {
    company_id: companyId, user_id: actor.userId, module: 'attendance', action,
    record_id: shift.id, record_type: 'shift_policy',
    old_values: oldShift ? JSON.stringify(shiftPolicySnapshot(oldShift)) : null,
    new_values: newShift ? JSON.stringify(shiftPolicySnapshot(newShift)) : null,
    ip_address: actor.ipAddress || null,
  }});
}

const SHIFT_POLICY_ADMIN_ROLES = new Set(['super_admin', 'hr_admin']);
const SHIFT_ASSIGNMENT_MANAGER_ROLES = new Set(['manager', 'supervisor', 'plant_manager']);

async function resolveShiftAssignmentScope(tx, companyId, actor = {}) {
  if (actor.isPlatformAdmin === true || isTrustedSystemRole(actor.operationalUser, SHIFT_POLICY_ADMIN_ROLES)) return null;

  const roleName = normalizeRoleName(actor.operationalUser?.role?.name);
  if (!SHIFT_ASSIGNMENT_MANAGER_ROLES.has(roleName) || !actor.employeeId) {
    throw new Error('SHIFT_ASSIGNMENT_FORBIDDEN');
  }

  const managerRows = await tx.$queryRaw`
    SELECT id, branch_id, department_id
    FROM employees
    WHERE id = ${actor.employeeId}
      AND company_id = ${companyId}
      AND status = 'active'
      AND deleted_at IS NULL
    FOR SHARE
  `;
  const manager = managerRows[0];
  if (!manager?.branch_id || (roleName !== 'plant_manager' && !manager.department_id)) {
    throw new Error('SHIFT_ASSIGNMENT_FORBIDDEN');
  }

  const scopedRows = await tx.$queryRaw`
    WITH RECURSIVE shift_assignment_scope AS (
      SELECT id, branch_id, department_id, ARRAY[id::text] AS path, 0 AS depth
      FROM employees
      WHERE id = ${actor.employeeId}
        AND company_id = ${companyId}
        AND status = 'active'
        AND deleted_at IS NULL
      UNION ALL
      SELECT e.id, e.branch_id, e.department_id, scope.path || e.id::text, scope.depth + 1
      FROM employees e
      INNER JOIN shift_assignment_scope scope ON e.reporting_to = scope.id
      WHERE e.company_id = ${companyId}
        AND e.status = 'active'
        AND e.deleted_at IS NULL
        AND NOT (e.id::text = ANY(scope.path))
        AND scope.depth < 32
    )
    SELECT scoped.id
    FROM shift_assignment_scope scoped
    WHERE scoped.depth > 0
      AND scoped.branch_id = ${manager.branch_id}
      AND (${roleName === 'plant_manager'}::boolean OR scoped.department_id = ${manager.department_id})
  `;
  return new Set(scopedRows.map((row) => row.id));
}

const settingsService = {

  getCompany: async (db, companyId) => {
    const company = await db.companies.findFirst({
      where: { id: companyId, deleted_at: null },
    });
    if (!company) throw new Error('NOT_FOUND');
    return company;
  },

  updateCompany: async (db, companyId, data) => {
    return db.companies.update({
      where: { id: companyId },
      data: {
        name:                 data.name                || undefined,
        legal_name:           data.legalName           ?? undefined,
        gstin:                data.gstin               ?? undefined,
        pan:                  data.pan                 ?? undefined,
        cin:                  data.cin                 ?? undefined,
        address:              data.address             ?? undefined,
        city:                 data.city                ?? undefined,
        state:                data.state               ?? undefined,
        pincode:              data.pincode             ?? undefined,
        phone:                data.phone               ?? undefined,
        email:                data.email               ?? undefined,
        website:              data.website             ?? undefined,
        epf_number:           data.epfNumber           ?? undefined,
        esic_number:          data.esicNumber          ?? undefined,
        pt_number:            data.ptNumber            ?? undefined,
        lwf_number:           data.lwfNumber           ?? undefined,
        financial_year_start: data.financialYearStart  ? parseInt(data.financialYearStart) : undefined,
        working_days_month:   data.workingDaysMonth    ? parseInt(data.workingDaysMonth)   : undefined,
        overtime_threshold:   data.overtimeThreshold   ? parseInt(data.overtimeThreshold)  : undefined,
        payslip_password_type: data.payslipPasswordType ?? undefined,
      },
    });
  },

  listHolidays: async (db, companyId, year) => {
    const y = parseHolidayYear(year);
    return db.holidays.findMany({
      where: { company_id: companyId, year: y, deleted_at: null },
      orderBy: { date: 'asc' },
    });
  },

  addHoliday: async (db, companyId, data, actor) => {
    const name = typeof data.name === 'string' ? data.name.trim() : '';
    if (!name || name.length > 120) throw new Error('NAME_REQUIRED');
    const date = parseHolidayDate(data.date);
    const year = date.getUTCFullYear();
    const type = normalizeHolidayType(data.type);

    return db.$transaction(async (tx) => {
      const applicableBranches = await normalizeHolidayBranches(tx, companyId, data.applicableBranches);
      const exists = await tx.holidays.findFirst({
        where: { company_id: companyId, date, deleted_at: null },
      });
      if (exists) throw new Error('DUPLICATE_DATE');

      const holiday = await tx.holidays.create({
        data: {
          company_id: companyId,
          name,
          date,
          year,
          type,
          applicable_branches: JSON.stringify(applicableBranches),
          recurring_yearly: data.recurringYearly === true,
        },
      });
      await writeHolidayAudit(tx, companyId, actor, 'holiday.create', holiday.id, null, holiday);
      return holiday;
    }, { isolationLevel: 'Serializable' });
  },

  loadNationalHolidays: async (db, companyId, year, actor) => {
    const y = parseHolidayYear(year);
    const { holidays, deferred } = getIndianHolidayCandidates(y);

    const result = await db.$transaction(async (tx) => {
      const lockKey = `holiday-calendar:${companyId}:${y}`;
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey})::bigint)`;

      let added = 0;
      for (const candidate of holidays) {
        const date = parseHolidayDate(candidate.date);
        const exists = await tx.holidays.findFirst({
          where: { company_id: companyId, date, deleted_at: null },
        });
        if (exists) continue;

        const holiday = await tx.holidays.create({
          data: {
            company_id: companyId,
            name: candidate.name,
            date,
            year: y,
            type: normalizeHolidayType(candidate.type),
            applicable_branches: '[]',
            recurring_yearly: candidate.recurringYearly === true,
          },
        });
        await writeHolidayAudit(tx, companyId, actor, 'holiday.calendar_candidate_loaded', holiday.id, null, holiday);
        added++;
      }
      return added;
    }, { isolationLevel: 'Serializable' });

    return { year: y, added: result, total: holidays.length, deferred };
  },

  updateHoliday: async (db, companyId, id, data, actor) => {
    return db.$transaction(async (tx) => {
      const holiday = await tx.holidays.findFirst({ where: { id, company_id: companyId, deleted_at: null } });
      if (!holiday) throw new Error('NOT_FOUND');

      const nextDate = data.date === undefined ? holiday.date : parseHolidayDate(data.date);
      const nextYear = nextDate.getUTCFullYear();
      const nextName = data.name === undefined ? holiday.name : (typeof data.name === 'string' ? data.name.trim() : '');
      if (!nextName || nextName.length > 120) throw new Error('NAME_REQUIRED');
      const nextType = normalizeHolidayType(data.type, holiday.type);
      const nextBranches = data.applicableBranches === undefined
        ? JSON.parse(holiday.applicable_branches || '[]')
        : await normalizeHolidayBranches(tx, companyId, data.applicableBranches);

      if (nextDate.getTime() !== holiday.date.getTime()) {
        const duplicate = await tx.holidays.findFirst({
          where: { company_id: companyId, date: nextDate, deleted_at: null, id: { not: id } },
        });
        if (duplicate) throw new Error('DUPLICATE_DATE');
      }

      const updated = await tx.holidays.updateMany({
        where: { id: holiday.id, company_id: companyId, deleted_at: null },
        data: {
          name: nextName,
          date: nextDate,
          year: nextYear,
          type: nextType,
          applicable_branches: JSON.stringify(nextBranches),
          recurring_yearly: data.recurringYearly ?? holiday.recurring_yearly,
        },
      });
      if (updated.count !== 1) throw new Error('NOT_FOUND');
      const saved = await tx.holidays.findFirst({ where: { id: holiday.id, company_id: companyId, deleted_at: null } });
      await writeHolidayAudit(tx, companyId, actor, 'holiday.update', holiday.id, holiday, saved);
      return saved;
    }, { isolationLevel: 'Serializable' });
  },

  deleteHoliday: async (db, companyId, id, actor) => {
    return db.$transaction(async (tx) => {
      const holiday = await tx.holidays.findFirst({ where: { id, company_id: companyId, deleted_at: null } });
      if (!holiday) throw new Error('NOT_FOUND');
      const deletedAt = new Date();
      const deleted = await tx.holidays.updateMany({
        where: { id, company_id: companyId, deleted_at: null },
        data: { deleted_at: deletedAt },
      });
      if (deleted.count !== 1) throw new Error('NOT_FOUND');
      await writeHolidayAudit(tx, companyId, actor, 'holiday.delete', holiday.id, holiday, { ...holiday, deleted_at: deletedAt });
      return { deleted: true };
    }, { isolationLevel: 'Serializable' });
  },

  listShifts: async (db, companyId) => {
    const shifts = await db.shifts.findMany({
      where: { company_id: companyId, deleted_at: null },
      orderBy: { name: 'asc' },
    });
    const counts = await countCompanyActiveShiftAssignments(db, companyId, shifts.map((shift) => shift.id));
    return shifts.map((shift) => ({
      ...shift,
      week_offs: JSON.parse(shift.week_offs || '[0,6]'),
      employeeCount: counts.get(shift.id) || 0,
    }));
  },

  createShift: async (db, companyId, data, actor) => {
    if (!data.name || !data.startTime || !data.endTime) throw new Error('MISSING_FIELDS');
    if (!actor?.userId) throw new Error('SHIFT_POLICY_AUDIT_ACTOR_REQUIRED');
    const totalHours = shiftDuration(data.startTime, data.endTime);
    const weekOffs = data.weekOffs ?? [0, 6];
    validateWeekOffs(weekOffs);
    return db.$transaction(async (tx) => {
      const shift = await tx.shifts.create({ data: {
        company_id: companyId, name: data.name, start_time: data.startTime, end_time: data.endTime,
        total_hours: totalHours, late_grace_mins: data.lateGraceMins ?? 15,
        early_leave_mins: data.earlyLeaveMins ?? 15, week_offs: JSON.stringify(weekOffs), is_active: true,
      }});
      await writeShiftPolicyAudit(tx, companyId, actor, 'shift_policy.create', shift, null, shift);
      return shift;
    }, { isolationLevel: 'Serializable' });
  },

  updateShift: async (db, companyId, id, data, actor) => {
    return db.$transaction(async (tx) => {
      if (!actor?.userId) throw new Error('SHIFT_POLICY_AUDIT_ACTOR_REQUIRED');
      const locked = await tx.$queryRaw`SELECT id FROM shifts WHERE id = ${id} AND company_id = ${companyId} AND deleted_at IS NULL FOR UPDATE`;
      if (!locked.length) throw new Error('NOT_FOUND');
      const shift = await tx.shifts.findFirst({ where: { id, company_id: companyId, deleted_at: null } });
      if (!shift) throw new Error('NOT_FOUND');
      const assignmentHistory = await tx.employee_shifts.count({ where: { company_id: companyId, shift_id: id, deleted_at: null } });
      if (assignmentHistory > 0) throw new Error('SHIFT_POLICY_VERSION_REQUIRED');
      const startTime = data.startTime ?? shift.start_time;
      const endTime = data.endTime ?? shift.end_time;
      const totalHours = shiftDuration(startTime, endTime);
      if (data.weekOffs !== undefined) validateWeekOffs(data.weekOffs);
      const updated = await tx.shifts.updateMany({
        where: { id, company_id: companyId, deleted_at: null },
        data: {
          name: data.name || shift.name, start_time: startTime, end_time: endTime, total_hours: totalHours,
          late_grace_mins: data.lateGraceMins ?? shift.late_grace_mins,
          early_leave_mins: data.earlyLeaveMins ?? shift.early_leave_mins,
          week_offs: data.weekOffs ? JSON.stringify(data.weekOffs) : shift.week_offs,
          is_active: data.isActive ?? shift.is_active,
        },
      });
      if (updated.count !== 1) throw new Error('NOT_FOUND');
      const saved = await tx.shifts.findFirst({ where: { id: shift.id, company_id: companyId, deleted_at: null } });
      await writeShiftPolicyAudit(tx, companyId, actor, 'shift_policy.update', shift, shift, saved);
      return saved;
    }, { isolationLevel: 'Serializable' });
  },

  deleteShift: async (db, companyId, id, actor) => {
    return db.$transaction(async (tx) => {
      if (!actor?.userId) throw new Error('SHIFT_POLICY_AUDIT_ACTOR_REQUIRED');
      const lockedShift = await tx.$queryRaw`SELECT id FROM shifts WHERE id = ${id} AND company_id = ${companyId} AND deleted_at IS NULL FOR UPDATE`;
      if (!lockedShift.length) throw new Error('NOT_FOUND');
      const shift = await tx.shifts.findFirst({ where: { id, company_id: companyId, deleted_at: null } });
      if (!shift) throw new Error('NOT_FOUND');
      const counts = await countCompanyActiveShiftAssignments(tx, companyId, [id]);
      if ((counts.get(id) || 0) > 0) throw new Error('SHIFT_IN_USE');
      const deletedAt = new Date();
      const deleted = await tx.shifts.updateMany({
        where: { id, company_id: companyId, deleted_at: null },
        data: { deleted_at: deletedAt, is_active: false },
      });
      if (deleted.count !== 1) throw new Error('NOT_FOUND');
      await writeShiftPolicyAudit(tx, companyId, actor, 'shift_policy.delete', shift, shift, { ...shift, deleted_at: deletedAt, is_active: false });
      return { deleted: true };
    }, { isolationLevel: 'Serializable' });
  },

  listAssignableShiftEmployees: async (db, companyId, query = {}, actor = {}) => db.$transaction(async (tx) => {
    const allowedIds = await resolveShiftAssignmentScope(tx, companyId, actor);
    const search = typeof query.search === 'string' ? query.search.trim() : '';
    const requestedLimit = Number.parseInt(query.limit, 10);
    const take = Number.isInteger(requestedLimit) ? Math.min(Math.max(requestedLimit, 1), 100) : 100;
    const where = {
      company_id: companyId,
      status: 'active',
      deleted_at: null,
      ...(allowedIds ? { id: { in: [...allowedIds] } } : {}),
      ...(search ? {
        OR: [
          { first_name: { contains: search, mode: 'insensitive' } },
          { last_name: { contains: search, mode: 'insensitive' } },
          { employee_code: { contains: search, mode: 'insensitive' } },
        ],
      } : {}),
    };
    const employees = await tx.employees.findMany({
      where,
      take,
      orderBy: [{ first_name: 'asc' }, { last_name: 'asc' }],
      select: {
        id: true,
        first_name: true,
        last_name: true,
        employee_code: true,
        employment_type: true,
        department: { select: { name: true } },
      },
    });
    const employeeIds = employees.map((employee) => employee.id);
    if (!employeeIds.length) return [];
    const today = new Date();
    const assignments = await tx.employee_shifts.findMany({
      where: {
        company_id: companyId,
        employee_id: { in: employeeIds },
        deleted_at: null,
        effective_from: { lte: today },
        OR: [{ effective_to: null }, { effective_to: { gte: today } }],
        shift: { company_id: companyId, deleted_at: null, is_active: true },
      },
      include: { shift: { select: { name: true } } },
      orderBy: { effective_from: 'desc' },
    });
    const currentShiftByEmployee = new Map();
    for (const assignment of assignments) {
      if (!currentShiftByEmployee.has(assignment.employee_id)) {
        currentShiftByEmployee.set(assignment.employee_id, assignment.shift?.name || null);
      }
    }
    return employees.map((employee) => ({
      id: employee.id,
      fullName: [employee.first_name, employee.last_name].filter(Boolean).join(' ').trim(),
      employeeCode: employee.employee_code,
      department: employee.department ? { name: employee.department.name } : null,
      currentShift: currentShiftByEmployee.get(employee.id) || null,
      employmentType: employee.employment_type,
    }));
  }),

  assignShift: async (db, companyId, shiftId, { employeeIds, effectiveFrom }, actor = {}) => {
    const uniqueEmployeeIds = [...new Set((Array.isArray(employeeIds) ? employeeIds : []).filter(Boolean))];
    if (!uniqueEmployeeIds.length) throw new Error('EMPLOYEES_REQUIRED');

    if (typeof effectiveFrom !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(effectiveFrom)) throw new Error('INVALID_EFFECTIVE_DATE');
    const from = new Date(`${effectiveFrom}T00:00:00.000Z`);
    if (Number.isNaN(from.getTime()) || from.toISOString().slice(0, 10) !== effectiveFrom) throw new Error('INVALID_EFFECTIVE_DATE');
    return db.$transaction(async (tx) => {
      const lockedShift = await tx.$queryRaw`
        SELECT id FROM shifts
        WHERE id = ${shiftId} AND company_id = ${companyId} AND deleted_at IS NULL AND is_active = TRUE
        FOR SHARE
      `;
      if (!lockedShift.length) throw new Error('NOT_FOUND');

      // Lock parent Employees in deterministic order so a concurrent soft-delete
      // cannot race the child assignment insert or close another tenant's link.
      for (const employeeId of [...uniqueEmployeeIds].sort()) {
        const lockedEmployee = await tx.$queryRaw`
          SELECT id FROM employees
          WHERE id = ${employeeId} AND company_id = ${companyId}
            AND status = 'active' AND deleted_at IS NULL
          FOR SHARE
        `;
        if (!lockedEmployee.length) throw new Error('NOT_FOUND');
      }

      const shift = await tx.shifts.findFirst({
        where: { id: shiftId, company_id: companyId, deleted_at: null, is_active: true },
      });
      if (!shift) throw new Error('NOT_FOUND');

      const allowedEmployeeIds = await resolveShiftAssignmentScope(tx, companyId, actor);
      if (allowedEmployeeIds && uniqueEmployeeIds.some((employeeId) => !allowedEmployeeIds.has(employeeId))) {
        throw new Error('SHIFT_ASSIGNMENT_FORBIDDEN');
      }

      const employees = await tx.employees.findMany({
        where: {
          id: { in: uniqueEmployeeIds },
          company_id: companyId,
          status: 'active',
          deleted_at: null,
        },
        select: { id: true },
      });
      if (employees.length !== uniqueEmployeeIds.length) throw new Error('NOT_FOUND');

      const activeAssignments = await tx.employee_shifts.findMany({
        where: { company_id: companyId, employee_id: { in: uniqueEmployeeIds }, effective_to: null, deleted_at: null },
        include: { shift: { select: { id: true, company_id: true } } },
      });
      if (activeAssignments.some((assignment) => assignment.shift?.company_id !== companyId)) {
        throw new Error('SHIFT_ASSIGNMENT_CONFLICT');
      }
      if (activeAssignments.some((assignment) => from <= new Date(assignment.effective_from))) {
        throw new Error('INVALID_EFFECTIVE_DATE');
      }
      if (!actor.userId) throw new Error('SHIFT_ASSIGNMENT_AUDIT_ACTOR_REQUIRED');

      for (const employee of employees) {
        const previous = activeAssignments.find((assignment) => assignment.employee_id === employee.id) || null;
        await tx.employee_shifts.updateMany({
          where: { company_id: companyId, employee_id: employee.id, effective_to: null, deleted_at: null },
          data:  { effective_to: from },
        });
        const created = await tx.employee_shifts.create({
          data: { company_id: companyId, employee_id: employee.id, shift_id: shiftId, effective_from: from },
        });
        await tx.audit_logs.create({
          data: {
            company_id: companyId,
            user_id: actor.userId,
            module: 'attendance',
            action: 'shift_assign',
            record_type: 'employee_shift',
            record_id: created.id || employee.id,
            old_values: JSON.stringify({
              shift_id: previous?.shift?.id || null,
              effective_from: previous?.effective_from || null,
            }),
            new_values: JSON.stringify({
              employee_id: employee.id,
              shift_id: shiftId,
              effective_from: from.toISOString(),
              effective_date: effectiveFrom,
              actor_employee_id: actor.employeeId || null,
              actor_role: normalizeRoleName(actor.operationalUser?.role?.name) || 'platform_admin',
            }),
          },
        });
      }

      return { assigned: employees.length };
    }, { isolationLevel: 'Serializable' });
  },

  listDepartments: async (db, companyId) => {
    const departments = await db.departments.findMany({
      where: { company_id: companyId, is_active: true, deleted_at: null },
      orderBy: { name: 'asc' },
    });
    const departmentIds = departments.map((department) => department.id);
    const employeeCounts = departmentIds.length
      ? await db.employees.groupBy({
          by: ['department_id'],
          where: { company_id: companyId, deleted_at: null, department_id: { in: departmentIds } },
          _count: { _all: true },
        })
      : [];
    const countByDepartment = new Map(employeeCounts.map((row) => [row.department_id, row._count._all]));
    return departments.map((department) => ({
      ...department,
      _count: { employees: countByDepartment.get(department.id) || 0 },
    }));
  },

  createDepartment: async (db, companyId, data) => {
    if (!data.name?.trim()) throw new Error('NAME_REQUIRED');
    const exists = await db.departments.findFirst({
      where: { company_id: companyId, name: data.name.trim(), deleted_at: null },
    });
    if (exists) throw new Error('DUPLICATE');
    return db.departments.create({
      data: { company_id: companyId, name: data.name.trim(), is_active: true },
    });
  },

  updateDepartment: async (db, companyId, id, data) => {
    const updated = await db.departments.updateMany({
      where: { id, company_id: companyId, deleted_at: null },
      data: {
        ...(data.name ? { name: data.name } : {}),
        ...(data.isActive !== undefined ? { is_active: data.isActive } : {}),
      },
    });
    if (updated.count !== 1) throw new Error('NOT_FOUND');
    return db.departments.findFirst({ where: { id, company_id: companyId, deleted_at: null } });
  },

  deleteDepartment: async (db, companyId, id) => {
    return db.$transaction(async (tx) => {
      const department = await tx.departments.findFirst({
        where: { id, company_id: companyId, deleted_at: null },
      });
      if (!department) throw new Error('NOT_FOUND');
      const employeeCount = await tx.employees.count({
        where: { department_id: department.id, company_id: companyId, deleted_at: null },
      });
      if (employeeCount > 0) throw new Error('HAS_EMPLOYEES');
      const requisitionCount = await tx.job_requisitions.count({
        where: {
          department_id: department.id,
          company_id: companyId,
          deleted_at: null,
          status: { in: ['pending_approval', 'approved', 'posted'] },
        },
      });
      if (requisitionCount > 0) throw new Error('HAS_REQUISITIONS');
      const deleted = await tx.departments.updateMany({
        where: { id: department.id, company_id: companyId, deleted_at: null },
        data: { deleted_at: new Date(), is_active: false },
      });
      if (deleted.count !== 1) throw new Error('NOT_FOUND');
      return { deleted: true };
    }, { isolationLevel: 'Serializable' });
  },

  listDesignations: async (db, companyId) => {
    const designations = await db.designations.findMany({
      where: { company_id: companyId, is_active: true, deleted_at: null },
      orderBy: [{ level: 'asc' }, { name: 'asc' }],
    });
    const counts = await countCompanyEmployeesByField(db, companyId, 'designation_id', designations.map((row) => row.id));
    return designations.map((designation) => ({
      ...designation,
      _count: { employees: counts.get(designation.id) || 0 },
    }));
  },

  createDesignation: async (db, companyId, data) => {
    if (!data.name?.trim()) throw new Error('NAME_REQUIRED');
    const exists = await db.designations.findFirst({
      where: { company_id: companyId, name: data.name.trim(), deleted_at: null },
    });
    if (exists) throw new Error('DUPLICATE');
    return db.designations.create({
      data: { company_id: companyId, name: data.name.trim(), level: data.level ? parseInt(data.level) : null, is_active: true },
    });
  },

  updateDesignation: async (db, companyId, id, data) => {
    const updated = await db.designations.updateMany({
      where: { id, company_id: companyId, deleted_at: null },
      data: {
        ...(data.name ? { name: data.name } : {}),
        ...(data.level != null ? { level: parseInt(data.level) } : {}),
        ...(data.isActive !== undefined ? { is_active: data.isActive } : {}),
      },
    });
    if (updated.count !== 1) throw new Error('NOT_FOUND');
    return db.designations.findFirst({ where: { id, company_id: companyId, deleted_at: null } });
  },

  deleteDesignation: async (db, companyId, id) => {
    return db.$transaction(async (tx) => {
      const designation = await tx.designations.findFirst({
        where: { id, company_id: companyId, deleted_at: null },
      });
      if (!designation) throw new Error('NOT_FOUND');
      const employeeCount = await tx.employees.count({
        where: { designation_id: designation.id, company_id: companyId, deleted_at: null },
      });
      if (employeeCount > 0) throw new Error('HAS_EMPLOYEES');
      const requisitionCount = await tx.job_requisitions.count({
        where: {
          designation_id: designation.id,
          company_id: companyId,
          deleted_at: null,
          status: { in: ['pending_approval', 'approved', 'posted'] },
        },
      });
      if (requisitionCount > 0) throw new Error('HAS_REQUISITIONS');
      const deleted = await tx.designations.updateMany({
        where: { id: designation.id, company_id: companyId, deleted_at: null },
        data: { deleted_at: new Date(), is_active: false },
      });
      if (deleted.count !== 1) throw new Error('NOT_FOUND');
      return { deleted: true };
    }, { isolationLevel: 'Serializable' });
  },

  listBranches: async (db, companyId) => {
    const branches = await db.branches.findMany({
      where: { company_id: companyId, is_active: true, deleted_at: null },
      orderBy: { name: 'asc' },
    });
    const counts = await countCompanyEmployeesByField(db, companyId, 'branch_id', branches.map((row) => row.id));
    return branches.map((branch) => ({
      ...branch,
      _count: { employees: counts.get(branch.id) || 0 },
    }));
  },

  createBranch: async (db, companyId, data) => {
    if (!data.name?.trim()) throw new Error('NAME_REQUIRED');
    return db.branches.create({
      data: {
        company_id: companyId,
        name:       data.name.trim(),
        address:    data.address  || null,
        city:       data.city     || null,
        state:      data.state    || null,
        pincode:    data.pincode  || null,
        phone:      data.phone    || null,
        is_active:  true,
      },
    });
  },

  updateBranch: async (db, companyId, id, data) => {
    const updated = await db.branches.updateMany({
      where: { id, company_id: companyId, deleted_at: null },
      data: {
        ...(data.name ? { name: data.name } : {}),
        ...(data.address !== undefined ? { address: data.address } : {}),
        ...(data.city !== undefined ? { city: data.city } : {}),
        ...(data.state !== undefined ? { state: data.state } : {}),
        ...(data.pincode !== undefined ? { pincode: data.pincode } : {}),
        ...(data.phone !== undefined ? { phone: data.phone } : {}),
        ...(data.isActive !== undefined ? { is_active: data.isActive } : {}),
      },
    });
    if (updated.count !== 1) throw new Error('NOT_FOUND');
    return db.branches.findFirst({ where: { id, company_id: companyId, deleted_at: null } });
  },

  deleteBranch: async (db, companyId, id) => {
    return db.$transaction(async (tx) => {
      const branch = await tx.branches.findFirst({
        where: { id, company_id: companyId, deleted_at: null },
      });
      if (!branch) throw new Error('NOT_FOUND');
      const employeeCount = await tx.employees.count({
        where: { branch_id: branch.id, company_id: companyId, deleted_at: null },
      });
      if (employeeCount > 0) throw new Error('HAS_EMPLOYEES');
      const requisitionCount = await tx.job_requisitions.count({
        where: {
          branch_id: branch.id,
          company_id: companyId,
          deleted_at: null,
          status: { in: ['pending_approval', 'approved', 'posted'] },
        },
      });
      if (requisitionCount > 0) throw new Error('HAS_REQUISITIONS');
      const deleted = await tx.branches.updateMany({
        where: { id: branch.id, company_id: companyId, deleted_at: null },
        data: { deleted_at: new Date(), is_active: false },
      });
      if (deleted.count !== 1) throw new Error('NOT_FOUND');
      return { deleted: true };
    }, { isolationLevel: 'Serializable' });
  },
};

module.exports = settingsService;

