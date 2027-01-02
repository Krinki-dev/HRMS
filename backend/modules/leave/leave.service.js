/**
 * @file leave.service.js
 * @description Leave management and accrual logic with enriched Mac-style logging.
 */
const logger = require('../../shared/utils/logger');
const { THEME } = require('../../shared/utils/uiConstants');

const todayIST = () => {
  const now = new Date();
  now.setMinutes(now.getMinutes() + 330);
  return now.toISOString().slice(0, 10);
};


const LEAVE_POLICY_FIELDS = ['name','code','is_paid','accrual_type','accrual_days','accrual_from','prorate_first_month','max_balance','carry_forward','max_carry_forward','encashable','min_days_per_app','max_days_per_app','advance_notice_days','allow_past_date','gap_between_apps_days','half_day_allowed','document_required','document_after_days','gender_specific','min_service_months','is_active'];
function leavePolicyEffectiveDate(value) {
  const defaultDate = new Date(`${todayIST()}T00:00:00.000Z`);
  defaultDate.setUTCDate(defaultDate.getUTCDate() + 1);
  const date = value || defaultDate.toISOString().slice(0, 10);
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('INVALID_POLICY_EFFECTIVE_DATE');
  const parsed = new Date(`${date}T00:00:00.000Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) throw new Error('INVALID_POLICY_EFFECTIVE_DATE');
  return parsed;
}
function buildLeavePolicySnapshot(base, data = {}) {
  const snapshot = {};
  for (const field of LEAVE_POLICY_FIELDS) snapshot[field] = base[field] ?? null;
  const map = {
    name:'name', is_paid:'isPaid', accrual_type:'accrualType', accrual_days:'accrualDays',
    accrual_from:'accrualFrom', prorate_first_month:'prorateFirstMonth', max_balance:'maxBalance',
    carry_forward:'carryForward', max_carry_forward:'maxCarryForward', encashable:'encashable',
    min_days_per_app:'minDaysPerApp', max_days_per_app:'maxDaysPerApp', advance_notice_days:'advanceNoticeDays',
    allow_past_date:'allowPastDate', gap_between_apps_days:'gapBetweenAppsDays', half_day_allowed:'halfDayAllowed',
    document_required:'documentRequired', document_after_days:'documentAfterDays', gender_specific:'genderSpecific',
    min_service_months:'minServiceMonths', is_active:'isActive',
  };
  for (const [field, input] of Object.entries(map)) if (data[input] !== undefined) snapshot[field] = data[input];
  if (data.code !== undefined) snapshot.code = String(data.code).trim().toUpperCase();
  for (const field of ['accrual_days','min_days_per_app','max_days_per_app','max_balance','max_carry_forward']) if (snapshot[field] !== null && snapshot[field] !== undefined) snapshot[field] = Number(snapshot[field]);
  for (const field of ['advance_notice_days','document_after_days','min_service_months','gap_between_apps_days']) if (snapshot[field] !== null && snapshot[field] !== undefined) snapshot[field] = Number.parseInt(snapshot[field], 10);
  return snapshot;
}
async function findLeavePolicyVersion(tx, leaveTypeId, date) {
  return tx.leave_policy_versions.findFirst({
    where: { leave_type_id: leaveTypeId, effective_from: { lte: date }, OR: [{ effective_to: null }, { effective_to: { gte: date } }] },
    orderBy: { effective_from: 'desc' },
  });
}

async function lockCompanyEmployee(tx, companyId, employeeId) {
  if (!companyId || !employeeId || typeof tx.$queryRaw !== 'function') throw new Error('NOT_FOUND');
  const rows = await tx.$queryRaw`
    SELECT id FROM employees
    WHERE id = ${employeeId} AND company_id = ${companyId} AND deleted_at IS NULL
    FOR SHARE
  `;
  if (!rows.length) throw new Error('NOT_FOUND');
}

async function lockCompanyLeaveType(tx, companyId, leaveTypeId, requireActive = false) {
  if (!companyId || !leaveTypeId || typeof tx.$queryRaw !== 'function') throw new Error('INVALID_LEAVE_TYPE');
  const rows = requireActive
    ? await tx.$queryRaw`
        SELECT id FROM leave_types
        WHERE id = ${leaveTypeId} AND company_id = ${companyId}
          AND deleted_at IS NULL AND is_active = TRUE
        FOR SHARE
      `
    : await tx.$queryRaw`
        SELECT id FROM leave_types
        WHERE id = ${leaveTypeId} AND company_id = ${companyId} AND deleted_at IS NULL
        FOR SHARE
      `;
  if (!rows.length) throw new Error('INVALID_LEAVE_TYPE');
}

async function requireCompanyEmployee(db, companyId, employeeId) {
  if (!employeeId) throw new Error('NOT_FOUND');
  const employee = await db.employees.findFirst({
    where: { id: employeeId, company_id: companyId, deleted_at: null },
    select: { id: true, reporting_to: true, branch_id: true },
  });
  if (!employee) throw new Error('NOT_FOUND');
  return employee;
}

async function lockEmployeeLeaveMutex(tx, companyId, employeeId) {
  await tx.employee_leave_locks.upsert({
    where: { employee_id: employeeId },
    update: { lock_version: { increment: 0 } },
    create: { employee_id: employeeId, company_id: companyId, lock_version: 0 },
  });
  const rows = await tx.$queryRaw`
    SELECT employee_id FROM employee_leave_locks
    WHERE employee_id = ${employeeId} AND company_id = ${companyId}
    FOR UPDATE
  `;
  if (!rows.length) throw new Error('LEAVE_LOCK_OWNERSHIP_MISMATCH');
}


async function getWorkingDates(db, companyId, employeeId, fromDate, toDate) {
  const employee = await requireCompanyEmployee(db, companyId, employeeId);
  const start = new Date(fromDate);
  const end = new Date(toDate);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) return [];

  const shiftAssignments = await db.employee_shifts.findMany({
    where: {
      company_id: companyId,
      employee_id: employeeId,
      deleted_at: null,
      effective_from: { lte: end },
      OR: [{ effective_to: null }, { effective_to: { gte: start } }],
      shift: { company_id: companyId, deleted_at: null, is_active: true },
    },
    include: { shift: { select: { week_offs: true } } },
    orderBy: { effective_from: 'desc' },
  });
  const shiftOverrides = db.employee_shift_overrides?.findMany
    ? await db.employee_shift_overrides.findMany({
        where: { company_id: companyId, employee_id: employeeId, shift_date: { gte: start, lte: end }, shift: { company_id: companyId, deleted_at: null, is_active: true } },
        include: { shift: { select: { week_offs: true } } },
      })
    : [];
  const holidays = await db.holidays.findMany({
    where: { company_id: companyId, deleted_at: null, date: { gte: start, lte: end } },
    select: { date: true, applicable_branches: true },
  });
  const holidayDates = new Set(holidays
    .filter((holiday) => {
      let branches = [];
      try { branches = JSON.parse(holiday.applicable_branches || '[]'); } catch {}
      return !Array.isArray(branches) || branches.length === 0 || branches.includes(employee.branch_id);
    })
    .map((holiday) => holiday.date.toISOString().slice(0, 10)));
  const parseWeekOffs = (raw) => {
    try {
      const parsed = Array.isArray(raw) ? raw : JSON.parse(raw || '[0,6]');
      if (!Array.isArray(parsed)) return [0, 6];
      const names = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
      return parsed.map((day) => typeof day === 'string' ? names.indexOf(day.toLowerCase()) : Number(day))
        .filter((day) => Number.isInteger(day) && day >= 0 && day <= 6);
    } catch { return [0, 6]; }
  };
  const dates = [];
  const current = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate()));
  const endKey = end.toISOString().slice(0, 10);
  while (current.toISOString().slice(0, 10) <= endKey) {
    const dateKey = current.toISOString().slice(0, 10);
    const assignment = shiftAssignments.find((row) => {
      const fromKey = new Date(row.effective_from).toISOString().slice(0, 10);
      const toKey = row.effective_to ? new Date(row.effective_to).toISOString().slice(0, 10) : null;
      return fromKey <= dateKey && (!toKey || toKey >= dateKey);
    });
    const override = shiftOverrides.find((row) => row.shift_date.toISOString().slice(0, 10) === dateKey);
    const weekOffs = override ? parseWeekOffs(override.shift?.week_offs) : (assignment ? parseWeekOffs(assignment.shift?.week_offs) : [0, 6]);
    if (!weekOffs.includes(current.getUTCDay()) && !holidayDates.has(dateKey)) dates.push(new Date(current));
    current.setUTCDate(current.getUTCDate() + 1);
  }
  return dates;
}

const sanitizeEmployeeDepartment = (employee, companyId) => {
  if (!employee || !employee.department) return employee;
  const { company_id: departmentCompanyId, ...publicDepartment } = employee.department;
  return {
    ...employee,
    department: departmentCompanyId === companyId ? publicDepartment : null,
  };
};


function leavePolicySnapshot(leaveType) {
  if (!leaveType) return null;
  const fields = [
    'id', 'name', 'code', 'is_paid', 'accrual_type', 'accrual_days', 'accrual_from', 'prorate_first_month', 'max_balance',
    'carry_forward', 'max_carry_forward', 'encashable', 'min_days_per_app',
    'max_days_per_app', 'advance_notice_days', 'allow_past_date', 'gap_between_apps_days', 'half_day_allowed',
    'document_required', 'document_after_days', 'gender_specific', 'min_service_months',
    'is_active', 'deleted_at', 'effective_from', 'version_number', 'policy_snapshot',
  ];
  return Object.fromEntries(fields.map((field) => [field, leaveType[field] ?? null]));
}
async function writeLeavePolicyAudit(tx, companyId, actor, action, leaveTypeId, oldType, newType) {
  if (!actor?.userId) throw new Error('LEAVE_POLICY_AUDIT_ACTOR_REQUIRED');
  await tx.audit_logs.create({ data: {
    company_id: companyId, user_id: actor.userId, module: 'leave', action,
    record_id: leaveTypeId, record_type: 'leave_type_policy',
    old_values: oldType ? JSON.stringify(leavePolicySnapshot(oldType)) : null,
    new_values: newType ? JSON.stringify(leavePolicySnapshot(newType)) : null,
    ip_address: actor.ipAddress || null,
  }});
}

const leaveService = {

  dashboard: async (db, employeeId, companyId, isHR = false, teamEmployeeIds = []) => {
    const today = new Date(todayIST());
    const year  = today.getFullYear();
    logger.debug(`${THEME.ICONS.INFO} Fetching leave dashboard for employee ${employeeId}`);

    const employee = employeeId ? await requireCompanyEmployee(db, companyId, employeeId) : null;
    const teamEmployeeScope = isHR
      ? { company_id: companyId }
      : { company_id: companyId, id: { in: Array.isArray(teamEmployeeIds) ? teamEmployeeIds : [] } };
    const approvalEmployeeScope = isHR
      ? { company_id: companyId, ...(employee?.id ? { id: { not: employee.id } } : {}) }
      : teamEmployeeScope;

    const [balances, myPending, myUpcoming, pendingCount, pendingApprovalItems, teamOnLeave] = await Promise.all([
      
      employee ? db.leave_balances.findMany({
        where: { company_id: companyId, employee_id: employee.id, year, leave_type: { company_id: companyId, deleted_at: null } },
        include: { leave_type: { select: { id: true, name: true, code: true, is_paid: true } } },
      }) : Promise.resolve([]),
      
      employee ? db.leave_applications.findMany({
        where: { company_id: companyId, employee_id: employee.id, status: 'pending', employee: { company_id: companyId }, leave_type: { company_id: companyId, deleted_at: null } },
        include: { leave_type: { select: { name: true, code: true } } },
        orderBy: { from_date: 'asc' },
      }) : Promise.resolve([]),
      
      employee ? db.leave_applications.findMany({
        where: { company_id: companyId, employee_id: employee.id, status: 'approved', from_date: { gte: today }, employee: { company_id: companyId }, leave_type: { company_id: companyId, deleted_at: null } },
        include: { leave_type: { select: { name: true, code: true } } },
        take: 5, orderBy: { from_date: 'asc' },
      }) : Promise.resolve([]),
      
      db.leave_applications.count({
        where: {
          company_id: companyId,
          status: 'pending',
          employee: approvalEmployeeScope,
          leave_type: { company_id: companyId, deleted_at: null },
        },
      }),
      db.leave_applications.findMany({
        where: {
          company_id: companyId,
          status: 'pending',
          employee: approvalEmployeeScope,
          leave_type: { company_id: companyId, deleted_at: null },
        },
        orderBy: { created_at: 'asc' },
        take: 5,
        include: {
          employee: { select: { id: true, first_name: true, last_name: true, employee_code: true } },
          leave_type: { select: { name: true, code: true, is_paid: true } },
        },
      }),
      
      db.leave_applications.findMany({
        where: {
          company_id: companyId,
          status:    'approved',
          from_date: { lte: today },
          to_date:   { gte: today },
          employee: teamEmployeeScope,
          leave_type: { company_id: companyId, deleted_at: null },
        },
        include: {
          employee:   { select: { id: true, first_name: true, last_name: true, photo_url: true } },
          leave_type: { select: { name: true } },
        },
        take: 20,
      }),
    ]);

    return {
      balances:         balances.map(leaveService._fmtBalance),
      myPending,
      myUpcoming,
      pendingApprovals: pendingCount,
      pendingApprovalItems,
      teamOnLeave: teamOnLeave.map(l => ({
        id:        l.id,
        employee:  { id: l.employee.id, fullName: `${l.employee.first_name} ${l.employee.last_name}`, photoUrl: l.employee.photo_url ? `/employees/${l.employee.id}/photo` : null },
        leaveType: l.leave_type.name,
        fromDate:  l.from_date,
        toDate:    l.to_date,
        days:      l.days,
      })),
    };
  },

  calendar: async (db, companyId, month, year, scopedEmployeeIds = null) => {
    const m     = parseInt(month) || new Date().getMonth() + 1;
    const y     = parseInt(year)  || new Date().getFullYear();
    const start = new Date(`${y}-${String(m).padStart(2,'0')}-01`);
    const end   = new Date(start);
    logger.debug(`${THEME.ICONS.INFO} Loading leave calendar for ${m}/${y}`);
    end.setMonth(end.getMonth() + 1);

    const [leaves, holidays] = await Promise.all([
      db.leave_applications.findMany({
        where: {
          company_id: companyId,
          status:   'approved',
          employee: {
            company_id: companyId,
            ...(Array.isArray(scopedEmployeeIds) ? { id: { in: scopedEmployeeIds } } : {}),
          },
          leave_type: { company_id: companyId, deleted_at: null },
          OR: [
            { from_date: { gte: start, lt: end } },
            { to_date:   { gte: start, lt: end } },
            { AND: [{ from_date: { lt: start } }, { to_date: { gte: end } }] },
          ],
        },
        include: {
          employee:   { select: { id: true, first_name: true, last_name: true } },
          leave_type: { select: { name: true } },
        },
      }),
      db.holidays.findMany({
        where: { company_id: companyId, deleted_at: null, date: { gte: start, lt: end } },
      }),
    ]);

    return { leaves, holidays, month: m, year: y };
  },

  list: async (db, companyId, query = {}, scopedEmployeeIds = null) => {
    const { status, employeeId, from, to, limit = 30, cursor } = query;
    logger.debug(`${THEME.ICONS.PROCESS} Listing leave applications for company: ${companyId}`);

    const where = {
      company_id: companyId,
      employee: {
        company_id: companyId,
        ...(Array.isArray(scopedEmployeeIds) ? { id: { in: scopedEmployeeIds } } : {}),
      },
      leave_type: { company_id: companyId, deleted_at: null },
    };
    if (status)     where.status      = status;
    if (employeeId) where.employee_id = employeeId;
    if (from && to) where.from_date   = { gte: new Date(from), lte: new Date(to) };

    const applications = await db.leave_applications.findMany({
      where,
      take:    Math.min(Math.max(parseInt(limit, 10) || 30, 1), 100),
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      orderBy: { created_at: 'desc' },
      include: {
        employee:   { select: { id: true, first_name: true, last_name: true, employee_code: true } },
        leave_type: { select: { id: true, name: true, code: true } },
      },
    });
    return Array.isArray(scopedEmployeeIds)
      ? applications.map(({ reason: _reason, ...application }) => application)
      : applications;
  },

  myApplications: async (db, employeeId, companyId, query = {}) => {
    await requireCompanyEmployee(db, companyId, employeeId);
    const { status, year } = query;
    const where = { company_id: companyId, employee_id: employeeId, employee: { company_id: companyId }, leave_type: { company_id: companyId, deleted_at: null } };
    if (status) where.status = status;
    if (year) {
      where.from_date = {
        gte: new Date(`${year}-01-01`),
        lte: new Date(`${year}-12-31`),
      };
    }
    return db.leave_applications.findMany({
      where,
      orderBy: { created_at: 'desc' },
      include: { leave_type: { select: { name: true, code: true, is_paid: true } } },
    });
  },

  calculateDays: async (db, companyId, employeeId, { fromDate, toDate, halfDay }) => {
    await requireCompanyEmployee(db, companyId, employeeId);
    if (halfDay) return { days: 0.5, workingDays: 0.5 };
    logger.debug(`${THEME.ICONS.PROCESS} Calculating leave days: ${fromDate} to ${toDate}`);
    const dates = await getWorkingDates(db, companyId, employeeId, fromDate, toDate);
    return { days: dates.length, workingDays: dates.length };
  },

  apply: async (db, employeeId, companyId, data) => {
    const { leaveTypeId, fromDate, toDate, halfDay, halfDaySession, reason } = data;
    const from = new Date(fromDate);
    const to = new Date(toDate || fromDate);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from > to) throw new Error('INVALID_DATES');

    try {
      return await db.$transaction(async (tx) => {
        await lockCompanyEmployee(tx, companyId, employeeId);
        // Serialize all employee leave reservations and state transitions on
        // one company-bound mutex row. Increment only after validation succeeds.
        await lockEmployeeLeaveMutex(tx, companyId, employeeId);

        logger.info(`${THEME.ICONS.WAIT} Applying for leave: Employee ${employeeId}, Type ${leaveTypeId}`);

        await lockCompanyLeaveType(tx, companyId, leaveTypeId, true);
        const leaveTypeRow = await tx.leave_types.findFirst({
          where: { id: leaveTypeId, company_id: companyId, deleted_at: null, is_active: true },
        });
        if (!leaveTypeRow) throw new Error('INVALID_LEAVE_TYPE');
        const policyVersion = await findLeavePolicyVersion(tx, leaveTypeId, new Date(`${from.toISOString().slice(0, 10)}T00:00:00.000Z`));
        if (!policyVersion) throw new Error('LEAVE_POLICY_VERSION_MISSING');
        const leaveType = { ...leaveTypeRow, ...policyVersion.policy_snapshot };
        if (leaveType.is_active === false) throw new Error('INVALID_LEAVE_TYPE');

        const employee = await tx.employees.findFirst({
          where: { id: employeeId, company_id: companyId, deleted_at: null },
          select: { id: true, gender: true },
        });
        if (!employee) throw new Error('NOT_FOUND');

        const fromKey = from.toISOString().slice(0, 10);
        const todayKey = todayIST();
        if (!leaveType.allow_past_date && fromKey < todayKey) throw new Error('PAST_DATE_NOT_ALLOWED');
        const noticeDays = Math.max(0, Number(leaveType.advance_notice_days) || 0);
        if (noticeDays > 0 && fromKey >= todayKey) {
          const earliest = new Date(`${todayKey}T00:00:00.000Z`);
          earliest.setUTCDate(earliest.getUTCDate() + noticeDays);
          if (fromKey < earliest.toISOString().slice(0, 10)) throw new Error('ADVANCE_NOTICE_REQUIRED');
        }

        if (halfDay && !leaveType.half_day_allowed) throw new Error('HALF_DAY_NOT_ALLOWED');
        const minDays = Number(leaveType.min_days_per_app) || 0;
        const maxDays = leaveType.max_days_per_app == null ? null : Number(leaveType.max_days_per_app);
        const genderRule = String(leaveType.gender_specific || 'all').toLowerCase();
        const employeeGender = String(employee.gender || '').toLowerCase();
        if (!['all', 'male', 'female'].includes(genderRule)) throw new Error('INVALID_LEAVE_POLICY');
        if (genderRule !== 'all' && genderRule !== employeeGender) throw new Error('GENDER_NOT_ELIGIBLE');

        const { days } = await leaveService.calculateDays(tx, companyId, employeeId, {
          fromDate, toDate: toDate || fromDate, halfDay,
        });
        if (days <= 0) throw new Error('NO_WORKING_DAYS');
        if (days < minDays) throw new Error('MINIMUM_DAYS_NOT_MET');
        if (maxDays != null && days > maxDays) throw new Error('MAXIMUM_DAYS_EXCEEDED');

        const documentPolicy = String(leaveType.document_required || 'never').toLowerCase();
        if (!['never', 'always', 'after_days'].includes(documentPolicy)) throw new Error('INVALID_LEAVE_POLICY');
        if (documentPolicy === 'after_days' && leaveType.document_after_days == null) throw new Error('INVALID_LEAVE_POLICY');
        const documentRequired = documentPolicy === 'always'
          || (documentPolicy === 'after_days' && days > Number(leaveType.document_after_days));
        const documentUrl = typeof data.documentUrl === 'string' ? data.documentUrl.trim() : '';
        if (documentRequired && !documentUrl) throw new Error('DOCUMENT_REQUIRED');

        const overlap = await tx.leave_applications.findFirst({
          where: {
            company_id: companyId,
            employee_id: employeeId,
            employee: { company_id: companyId },
            leave_type: { company_id: companyId, deleted_at: null },
            status: { notIn: ['rejected', 'cancelled'] },
            AND: [
              { from_date: { lte: to } },
              { to_date: { gte: from } },
            ],
          },
        });
        if (overlap) throw new Error('OVERLAPPING_LEAVE');

        if (leaveType.code !== 'LWP') {
          const balance = await tx.leave_balances.findFirst({
            where: {
              company_id: companyId,
              employee_id: employeeId,
              leave_type_id: leaveTypeId,
              year: from.getFullYear(),
              employee: { company_id: companyId },
            },
          });
          const available = balance
            ? (balance.opening + balance.accrued - balance.used - balance.pending)
            : 0;
          if (available < days) throw new Error('INSUFFICIENT_BALANCE');
        }

        const mutexClaim = await tx.employee_leave_locks.updateMany({
          where: { employee_id: employeeId, company_id: companyId },
          data: { lock_version: { increment: 1 } },
        });
        if (mutexClaim.count !== 1) throw new Error('LEAVE_LOCK_OWNERSHIP_MISMATCH');

        const application = await tx.leave_applications.create({
          data: {
            company_id: companyId,
            employee_id: employeeId,
            leave_type_id: leaveTypeId,
            policy_version_id: policyVersion.id,
            from_date: from,
            to_date: to,
            days,
            half_day: halfDay || false,
            half_day_session: halfDaySession || null,
            reason: reason || null,
            document_url: documentUrl || null,
            status: 'pending',
          },
        });
        await leaveService._updateBalance(tx, employeeId, leaveTypeId, from.getFullYear(), companyId, {
          pendingDelta: days,
        });
        return application;
      }, { isolationLevel: 'ReadCommitted' });
    } catch (error) {
      const details = `${error?.code || ''} ${error?.meta?.code || ''} ${error?.meta?.database_error || ''} ${error?.message || ''}`;
      if (details.includes('23P01') || details.includes('leave_applications_employee_active_dates_excl')) {
        throw new Error('OVERLAPPING_LEAVE');
      }
      throw error;
    }
  },

  getPendingApprovals: async (db, companyId, isHR = false, managerId = null, scopedEmployeeIds = []) => {
    const where = {
      company_id: companyId,
      status:   'pending',
      employee: { company_id: companyId, ...(managerId ? { id: { not: managerId } } : {}) },
      leave_type: { company_id: companyId, deleted_at: null },
    };

    if (!isHR) {
      if (!managerId || !Array.isArray(scopedEmployeeIds) || scopedEmployeeIds.length === 0) return [];
      where.employee = { company_id: companyId, id: { in: scopedEmployeeIds } };
    }

    const applications = await db.leave_applications.findMany({
      where,
      orderBy: { created_at: 'asc' },
      include: {
        employee: {
          select: {
            id: true, first_name: true, last_name: true,
            photo_url: true, employee_code: true,
            department: { select: { name: true, company_id: true } },
          },
        },
        leave_type: { select: { name: true, code: true, is_paid: true } },
      },
    });
    return applications.map((application) => ({
      ...application,
      employee: sanitizeEmployeeDepartment(application.employee, companyId) ? {
        ...sanitizeEmployeeDepartment(application.employee, companyId),
        photo_url: application.employee.photo_url ? `/employees/${application.employee.id}/photo` : null,
      } : null,
    }));
  },

  approveLeave: async (db, applicationId, companyId, approverId, approverEmployeeId = null, isHR = false, scopedEmployeeIds = []) => {
    return db.$transaction(async (tx) => {
      logger.info(`${THEME.ICONS.SUCCESS} Approving leave: ${applicationId} by ${approverId}`);
      const ownership = isHR
        ? { company_id: companyId, ...(approverEmployeeId ? { id: { not: approverEmployeeId } } : {}) }
        : { company_id: companyId, id: { in: Array.isArray(scopedEmployeeIds) ? scopedEmployeeIds : [] } };
      const initialApp = await tx.leave_applications.findFirst({
        where: { id: applicationId, company_id: companyId, employee: ownership, leave_type: { company_id: companyId, deleted_at: null } },
      });
      if (!initialApp) throw new Error('NOT_FOUND');
      await lockCompanyEmployee(tx, companyId, initialApp.employee_id);
      await lockEmployeeLeaveMutex(tx, companyId, initialApp.employee_id);
      await lockCompanyLeaveType(tx, companyId, initialApp.leave_type_id);
      const app = await tx.leave_applications.findFirst({
        where: { id: applicationId, company_id: companyId, employee: ownership, leave_type: { company_id: companyId, deleted_at: null } },
      });
      if (!app) throw new Error('NOT_FOUND');
      if (app.status !== 'pending') throw new Error('ALREADY_DECIDED');

      const claimed = await tx.leave_applications.updateMany({
        where: { id: applicationId, company_id: companyId, status: 'pending', employee: ownership, leave_type: { company_id: companyId, deleted_at: null } },
        data: { status: 'approved', approved_by: approverId, approved_at: new Date() },
      });
      if (claimed.count !== 1) throw new Error('ALREADY_DECIDED');

      const year = new Date(app.from_date).getFullYear();
      await leaveService._updateBalance(tx, app.employee_id, app.leave_type_id, year, companyId, {
        pendingDelta: -app.days,
        usedDelta: app.days,
      });
      await leaveService._markAttendanceOnLeave(
        tx, companyId, app.employee_id, app.id, app.from_date, app.to_date, app.half_day
      );
      return { approved: true };
    }, { isolationLevel: 'ReadCommitted' });
  },

  rejectLeave: async (db, applicationId, companyId, approverId, reason, approverEmployeeId = null, isHR = false, scopedEmployeeIds = []) => {
    if (!reason?.trim()) throw new Error('REASON_REQUIRED');
    return db.$transaction(async (tx) => {
      logger.warn(`${THEME.ICONS.ERROR} Rejecting leave: ${applicationId}`);
      const ownership = {
        company_id: companyId,
        ...(!isHR ? { reporting_to: approverEmployeeId || '__no_employee__' } : {}),
      };
      const initialApp = await tx.leave_applications.findFirst({
        where: { id: applicationId, company_id: companyId, employee: ownership, leave_type: { company_id: companyId, deleted_at: null } },
      });
      if (!initialApp) throw new Error('NOT_FOUND');
      await lockCompanyEmployee(tx, companyId, initialApp.employee_id);
      await lockEmployeeLeaveMutex(tx, companyId, initialApp.employee_id);
      await lockCompanyLeaveType(tx, companyId, initialApp.leave_type_id);
      const app = await tx.leave_applications.findFirst({
        where: { id: applicationId, company_id: companyId, employee: ownership, leave_type: { company_id: companyId, deleted_at: null } },
      });
      if (!app) throw new Error('NOT_FOUND');
      if (app.status !== 'pending') throw new Error('ALREADY_DECIDED');

      const claimed = await tx.leave_applications.updateMany({
        where: { id: applicationId, company_id: companyId, status: 'pending', employee: ownership, leave_type: { company_id: companyId, deleted_at: null } },
        data: { status: 'rejected', approved_by: approverId, rejection_reason: reason },
      });
      if (claimed.count !== 1) throw new Error('ALREADY_DECIDED');

      const year = new Date(app.from_date).getFullYear();
      await leaveService._updateBalance(tx, app.employee_id, app.leave_type_id, year, companyId, {
        pendingDelta: -app.days,
      });
      return { rejected: true };
    }, { isolationLevel: 'ReadCommitted' });
  },

  cancelLeave: async (db, applicationId, employeeId, companyId) => {
    return db.$transaction(async (tx) => {
      await lockCompanyEmployee(tx, companyId, employeeId);
      await lockEmployeeLeaveMutex(tx, companyId, employeeId);
      const app = await tx.leave_applications.findFirst({
        where: { id: applicationId, company_id: companyId, employee_id: employeeId, employee: { company_id: companyId }, leave_type: { company_id: companyId, deleted_at: null } },
      });
      if (!app) throw new Error('NOT_FOUND');
      await lockCompanyLeaveType(tx, companyId, app.leave_type_id);
      if (!['pending', 'approved'].includes(app.status)) throw new Error('CANNOT_CANCEL');

      const today = new Date(todayIST());
      if (new Date(app.from_date) < today && app.status === 'approved') throw new Error('PAST_LEAVE');

      const claimed = await tx.leave_applications.updateMany({
        where: {
          company_id: companyId,
          id: applicationId,
          employee_id: employeeId,
          status: app.status,
          employee: { company_id: companyId },
          leave_type: { company_id: companyId, deleted_at: null },
        },
        data: { status: 'cancelled', cancelled_at: new Date() },
      });
      if (claimed.count !== 1) throw new Error('ALREADY_DECIDED');

      const year = new Date(app.from_date).getFullYear();
      await leaveService._updateBalance(tx, employeeId, app.leave_type_id, year, companyId, {
        pendingDelta: app.status === 'pending' ? -app.days : 0,
        usedDelta: app.status === 'approved' ? -app.days : 0,
      });
      if (app.status === 'approved') {
        await leaveService._restoreAttendanceFromLeave(tx, companyId, employeeId, app.id);
      }
      return { cancelled: true };
    }, { isolationLevel: 'ReadCommitted' });
  },

  correctLeave: async (db, applicationId, companyId, actorId, actorEmployeeId = null, isHR = false, data = {}) => {
    const correctionReason = typeof data.correctionReason === 'string' ? data.correctionReason.trim() : '';
    if (!correctionReason) throw new Error('CORRECTION_REASON_REQUIRED');
    if (typeof actorId !== 'string' || !actorId.trim()) throw new Error('INVALID_CORRECTION_ACTOR');
    const targetStatus = data.status;
    if (!['pending', 'approved', 'rejected', 'cancelled'].includes(targetStatus)) {
      throw new Error('INVALID_CORRECTION_STATUS');
    }

    return db.$transaction(async (tx) => {
      const ownership = {
        company_id: companyId,
        ...(!isHR ? { reporting_to: actorEmployeeId || '__no_employee__' } : {}),
      };
      const application = await tx.leave_applications.findFirst({
        where: {
          company_id: companyId,
          id: applicationId,
          employee: ownership,
          leave_type: { company_id: companyId, deleted_at: null },
        },
      });
      if (!application) throw new Error('NOT_FOUND');
      await lockCompanyEmployee(tx, companyId, application.employee_id);
      await lockEmployeeLeaveMutex(tx, companyId, application.employee_id);
      await lockCompanyLeaveType(tx, companyId, application.leave_type_id);
      const currentApplication = await tx.leave_applications.findFirst({
        where: { id: applicationId, company_id: companyId, employee: ownership, leave_type: { company_id: companyId, deleted_at: null } },
      });
      if (!currentApplication) throw new Error('NOT_FOUND');
      if (targetStatus === currentApplication.status) throw new Error('NO_CHANGE');
      application.status = currentApplication.status;
      application.days = currentApplication.days;
      application.from_date = currentApplication.from_date;
      application.to_date = currentApplication.to_date;
      application.half_day = currentApplication.half_day;
      application.rejection_reason = currentApplication.rejection_reason;

      let updateData;
      if (application.status === 'pending' && targetStatus === 'approved') {
        updateData = { status: 'approved', approved_by: actorId, approved_at: new Date() };
      } else if (application.status === 'pending' && targetStatus === 'rejected') {
        updateData = { status: 'rejected', approved_by: actorId, rejection_reason: correctionReason };
      } else if (application.status === 'pending' && targetStatus === 'cancelled') {
        updateData = { status: 'cancelled', cancelled_at: new Date() };
      } else if (application.status === 'approved' && targetStatus === 'cancelled') {
        if (new Date(application.from_date) < new Date(todayIST())) throw new Error('PAST_LEAVE');
        updateData = { status: 'cancelled', cancelled_at: new Date() };
      } else {
        throw new Error('INVALID_CORRECTION_TRANSITION');
      }

      const claimed = await tx.leave_applications.updateMany({
        where: {
          company_id: companyId,
          id: applicationId,
          status: application.status,
          employee: ownership,
          leave_type: { company_id: companyId, deleted_at: null },
        },
        data: updateData,
      });
      if (claimed.count !== 1) throw new Error('ALREADY_DECIDED');

      const year = new Date(application.from_date).getFullYear();
      if (application.status === 'pending') {
        await leaveService._updateBalance(
          tx, application.employee_id, application.leave_type_id, year, companyId,
          targetStatus === 'approved'
            ? { pendingDelta: -application.days, usedDelta: application.days }
            : { pendingDelta: -application.days },
        );
        if (targetStatus === 'approved') {
          await leaveService._markAttendanceOnLeave(
            tx, companyId, application.employee_id, application.id,
            application.from_date, application.to_date, application.half_day,
          );
        }
      } else if (application.status === 'approved' && targetStatus === 'cancelled') {
        await leaveService._updateBalance(tx, application.employee_id, application.leave_type_id, year, companyId, {
          usedDelta: -application.days,
        });
        await leaveService._restoreAttendanceFromLeave(tx, companyId, application.employee_id, application.id);
      }

      const updatedApplication = await tx.leave_applications.findFirst({
        where: { id: applicationId, company_id: companyId, employee: ownership, leave_type: { company_id: companyId, deleted_at: null } },
      });
      if (!updatedApplication) throw new Error('NOT_FOUND');

      await tx.audit_logs.create({
        data: {
          company_id: companyId,
          user_id: actorId,
          module: 'leave',
          action: 'correction',
          record_type: 'leave_applications',
          record_id: applicationId,
          old_values: JSON.stringify({
            status: application.status,
            days: application.days,
            from_date: application.from_date,
            to_date: application.to_date,
            rejection_reason: application.rejection_reason,
          }),
          new_values: JSON.stringify({
            status: updatedApplication.status,
            days: updatedApplication.days,
            correctionReason,
          }),
        },
      });

      return updatedApplication;
    }, { isolationLevel: 'ReadCommitted' });
  },

  getBalances: async (db, employeeId, companyId, year) => {
    await requireCompanyEmployee(db, companyId, employeeId);
    const y = parseInt(year) || new Date().getFullYear();
    const balances = await db.leave_balances.findMany({
      where: { company_id: companyId, employee_id: employeeId, year: y, employee: { company_id: companyId }, leave_type: { company_id: companyId, deleted_at: null } },
      include: { leave_type: { select: { id: true, name: true, code: true, is_paid: true, encashable: true } } },
    });
    return balances.map(leaveService._fmtBalance);
  },

  getAllBalances: async (db, companyId, year) => {
    const y = parseInt(year) || new Date().getFullYear();
    return db.leave_balances.findMany({
      where: { company_id: companyId, year: y, employee: { company_id: companyId, deleted_at: null }, leave_type: { company_id: companyId, deleted_at: null } },
      include: {
        employee: { select: { id: true, first_name: true, last_name: true, employee_code: true } },
        leave_type: { select: { id: true, name: true, code: true, is_paid: true } },
      },
      orderBy: [{ employee_id: 'asc' }, { leave_type_id: 'asc' }],
    });
  },

  getLeaveTypes: async (db, companyId) => {
    const types = await db.leave_types.findMany({
      where: { company_id: companyId, deleted_at: null, is_active: true },
      orderBy: { name: 'asc' },
    });
    const today = new Date(`${todayIST()}T00:00:00.000Z`);
    const effectiveTypes = await Promise.all(types.map(async (type) => {
      const version = await findLeavePolicyVersion(db, type.id, today);
      return version ? { ...type, ...version.policy_snapshot, policy_version_id: version.id, policy_version_number: version.version_number, policy_effective_from: version.effective_from } : type;
    }));
    return effectiveTypes.filter((type) => type.is_active !== false);
  },

  createLeaveType: async (db, companyId, data, actor) => {
    return db.$transaction(async (tx) => {
      if (!actor?.userId) throw new Error('LEAVE_POLICY_AUDIT_ACTOR_REQUIRED');
      const lt = await tx.leave_types.create({
        data: {
          company_id:          companyId,
          name:                data.name,
          code:                data.code?.toUpperCase(),
          is_paid:             data.isPaid !== false,
          accrual_type:        data.accrualType        || 'yearly',
          accrual_days:        parseFloat(data.accrualDays) || 0,
          max_balance:         data.maxBalance          ? parseFloat(data.maxBalance) : null,
          carry_forward:       data.carryForward        || false,
          max_carry_forward:   data.maxCarryForward      ? parseFloat(data.maxCarryForward) : null,
          encashable:          data.encashable           || false,
          min_days_per_app:    data.minDaysPerApp        ? parseFloat(data.minDaysPerApp) : 0.5,
          max_days_per_app:    data.maxDaysPerApp        ? parseFloat(data.maxDaysPerApp) : null,
          advance_notice_days: data.advanceNoticeDays    || 0,
          allow_past_date:     data.allowPastDate        || false,
          half_day_allowed:    data.halfDayAllowed !== false,
          document_required:   data.documentRequired     || 'never',
          document_after_days: data.documentAfterDays    || null,
          gender_specific:     data.genderSpecific        || 'all',
          min_service_months:  data.minServiceMonths      || 0,
          is_active:           true,
        },
      });

      // Lock the selected parent rows until their balance rows are initialized.
      // A concurrent company reassignment must wait rather than creating a cross-company balance.
      const employees = await tx.$queryRaw`
        SELECT id FROM employees
        WHERE company_id = ${companyId} AND status = 'active' AND deleted_at IS NULL
        ORDER BY id
        FOR SHARE
      `;
      const year = new Date().getFullYear();
      if (employees.length > 0) {
        await tx.leave_balances.createMany({
          data: employees.map((employee) => ({
            company_id: companyId,
            employee_id: employee.id,
            leave_type_id: lt.id,
            year,
            opening: 0,
            accrued: 0,
            used: 0,
            pending: 0,
          })),
          skipDuplicates: true,
        });
      }
      const initialEffectiveFrom = leavePolicyEffectiveDate(todayIST());
      await tx.leave_policy_versions.create({ data: {
        leave_type_id: lt.id, version_number: 1, effective_from: initialEffectiveFrom,
        policy_snapshot: buildLeavePolicySnapshot(lt), created_by: actor.userId,
      }});
      await writeLeavePolicyAudit(tx, companyId, actor, 'leave_policy.create', lt.id, null, lt);
      return lt;
    });
  },

  updateLeaveType: async (db, id, companyId, data, actor) => {
    return db.$transaction(async (tx) => {
      if (!actor?.userId) throw new Error('LEAVE_POLICY_AUDIT_ACTOR_REQUIRED');
      const locked = await tx.$queryRaw`SELECT id FROM leave_types WHERE id = ${id} AND company_id = ${companyId} AND deleted_at IS NULL FOR UPDATE`;
      if (!locked.length) throw new Error('NOT_FOUND');
      const lt = await tx.leave_types.findFirst({ where: { id, company_id: companyId, deleted_at: null } });
      if (!lt) throw new Error('NOT_FOUND');
      const latest = await tx.leave_policy_versions.findFirst({ where: { leave_type_id: id }, orderBy: { version_number: 'desc' } });
      let defaultEffectiveFrom = null;
      if (latest) {
        defaultEffectiveFrom = new Date(latest.effective_from);
        defaultEffectiveFrom.setUTCDate(defaultEffectiveFrom.getUTCDate() + 1);
        defaultEffectiveFrom = defaultEffectiveFrom.toISOString().slice(0, 10);
      }
      const effectiveFrom = leavePolicyEffectiveDate(data.effectiveFrom || defaultEffectiveFrom);
      if (latest && effectiveFrom <= new Date(latest.effective_from)) throw new Error('POLICY_EFFECTIVE_DATE_MUST_ADVANCE');
      const previous = latest || null;
      const baseSnapshot = previous?.policy_snapshot || buildLeavePolicySnapshot(lt);
      const nextSnapshot = buildLeavePolicySnapshot(baseSnapshot, data);
      if (previous) {
        const dayBefore = new Date(effectiveFrom.getTime() - 86400000);
        await tx.leave_policy_versions.updateMany({ where: { id: previous.id, effective_to: null }, data: { effective_to: dayBefore } });
      }
      const version = await tx.leave_policy_versions.create({ data: {
        leave_type_id: id, version_number: (latest?.version_number || 0) + 1,
        effective_from: effectiveFrom, policy_snapshot: nextSnapshot, created_by: actor.userId,
      }});
      const todayKey = todayIST();
      const effectiveKey = effectiveFrom.toISOString().slice(0, 10);
      let updatedType = lt;
      if (effectiveKey <= todayKey) {
        const updateData = {};
        for (const field of LEAVE_POLICY_FIELDS) if (nextSnapshot[field] !== undefined) updateData[field] = nextSnapshot[field];
        const updated = await tx.leave_types.updateMany({ where: { id, company_id: companyId, deleted_at: null }, data: updateData });
        if (updated.count !== 1) throw new Error('NOT_FOUND');
        updatedType = await tx.leave_types.findFirst({ where: { id, company_id: companyId, deleted_at: null } });
      }
      await writeLeavePolicyAudit(tx, companyId, actor, 'leave_policy.version_create', id, lt, {
        ...updatedType, effective_from: effectiveFrom, version_number: version.version_number, policy_snapshot: nextSnapshot,
      });
      return { ...updatedType, policyVersion: version };
    });
  },

  deleteLeaveType: async (db, id, companyId, actor) => {
    return db.$transaction(async (tx) => {
      if (!actor?.userId) throw new Error('LEAVE_POLICY_AUDIT_ACTOR_REQUIRED');
      const locked = await tx.$queryRaw`
        SELECT id FROM leave_types
        WHERE id = ${id} AND company_id = ${companyId} AND deleted_at IS NULL
        FOR UPDATE
      `;
      if (!locked.length) throw new Error('NOT_FOUND');
      const oldType = await tx.leave_types.findFirst({ where: { id, company_id: companyId, deleted_at: null } });
      if (!oldType) throw new Error('NOT_FOUND');
      const deletedAt = new Date();
      const updated = await tx.leave_types.updateMany({
        where: { id, company_id: companyId, deleted_at: null },
        data: { deleted_at: deletedAt, is_active: false },
      });
      if (updated.count !== 1) throw new Error('NOT_FOUND');
      const deletedType = { ...oldType, deleted_at: deletedAt, is_active: false };
      await writeLeavePolicyAudit(tx, companyId, actor, 'leave_policy.delete', id, oldType, deletedType);
      return tx.leave_types.findFirst({ where: { id, company_id: companyId } });
    });
  },

  manualAccrue: async (db, companyId, userId = null) => {
    return db.$transaction(async (tx) => {
      const leaveTypes = await tx.leave_types.findMany({
        where: { company_id: companyId, deleted_at: null, is_active: true },
        orderBy: { id: 'asc' },
      });
      const employees = await tx.employees.findMany({
        where: { company_id: companyId, status: 'active', deleted_at: null },
        select: { id: true, date_of_joining: true },
        orderBy: { id: 'asc' },
      });
      const [year, month] = todayIST().split('-').map(Number);
      let accrued = 0;
      let skipped = 0;

      for (const lt of leaveTypes) {
        const currentPolicyVersion = await findLeavePolicyVersion(tx, lt.id, new Date(`${todayIST()}T00:00:00.000Z`));
        const effectivePolicy = currentPolicyVersion?.policy_snapshot || lt;
        if (effectivePolicy.is_active === false || effectivePolicy.accrual_type === 'one_time') continue;
        const periodKey = effectivePolicy.accrual_type === 'monthly'
          ? `${year}-${String(month).padStart(2, '0')}`
          : String(year);
        const ledgerRecordId = `${lt.id}:${periodKey}`;
        const lockKey = `leave-manual-accrual:${companyId}:${ledgerRecordId}`;

        // Serialize the company/type/period claim across all API instances.
        await tx.$queryRaw`SELECT 1::int AS locked FROM (SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))) AS leave_accrual_lock`;
        const alreadyAccrued = await tx.audit_logs.findFirst({
          where: {
            company_id: companyId,
            module: 'leave',
            action: 'manual_accrue',
            record_type: 'leave_type_period',
            record_id: ledgerRecordId,
          },
          select: { id: true },
        });
        if (alreadyAccrued) {
          skipped++;
          continue;
        }

        // Backward compatibility: the previous writer recorded one company/year
        // event without type or period. Do not repeat a legacy accrual in the
        // same month (monthly types) or year (yearly types) after this upgrade.
        const periodStart = effectivePolicy.accrual_type === 'monthly'
          ? new Date(Date.UTC(year, month - 1, 1) - 330 * 60000)
          : new Date(Date.UTC(year, 0, 1) - 330 * 60000);
        const periodEnd = effectivePolicy.accrual_type === 'monthly'
          ? new Date(Date.UTC(year, month, 1) - 330 * 60000)
          : new Date(Date.UTC(year + 1, 0, 1) - 330 * 60000);
        const legacyAccrual = await tx.audit_logs.findFirst({
          where: {
            company_id: companyId,
            module: 'leave',
            action: 'manual_accrue',
            record_type: 'leave_balances',
            record_id: String(year),
            created_at: { gte: periodStart, lt: periodEnd },
          },
          select: { id: true },
        });
        if (legacyAccrual) {
          skipped++;
          continue;
        }

        let accruedForType = 0;
        for (const emp of employees) {
          const monthsEmployed = emp.date_of_joining
            ? Math.floor((new Date() - new Date(emp.date_of_joining)) / (1000 * 60 * 60 * 24 * 30))
            : 0;
          if (monthsEmployed < (effectivePolicy.min_service_months || 0)) continue;

          // Hold both company-owned parent rows through the balance mutation.
          const employeeLock = await tx.$queryRaw`SELECT id FROM employees WHERE id = ${emp.id} AND company_id = ${companyId} AND status = 'active' AND deleted_at IS NULL FOR SHARE`;
          if (!employeeLock.length) continue;
          const leaveTypeLock = await tx.$queryRaw`SELECT id FROM leave_types WHERE id = ${lt.id} AND company_id = ${companyId} AND deleted_at IS NULL AND is_active = TRUE FOR SHARE`;
          if (!leaveTypeLock.length) continue;

          await tx.leave_balances.upsert({
            where: { company_id: companyId, employee_id_leave_type_id_year: { employee_id: emp.id, leave_type_id: lt.id, year } },
            update: { accrued: { increment: effectivePolicy.accrual_days } },
            create: {
              company_id: companyId,
              employee_id: emp.id,
              leave_type_id: lt.id,
              year,
              opening: 0,
              accrued: effectivePolicy.accrual_days,
              used: 0,
              pending: 0,
            },
          });
          accrued++;
          accruedForType++;
        }

        // The ledger claim is in the same transaction as balance changes. If
        // it cannot be written, the accrual transaction must roll back.
        await tx.audit_logs.create({
          data: {
            company_id: companyId,
            user_id: userId,
            module: 'leave',
            action: 'manual_accrue',
            record_type: 'leave_type_period',
            record_id: ledgerRecordId,
            new_values: JSON.stringify({
              year, month, periodKey, leaveTypeId: lt.id,
              processed: employees.length, accrued: accruedForType,
            }),
          },
        });
      }

      return { processed: employees.length, accrued, skipped, auditLogFailed: false, year, month };
    });
  },

  accrualLog: async (db, companyId, query = {}) => {
    const limit = Math.min(Math.max(parseInt(query.limit) || 50, 1), 100);
    return db.audit_logs.findMany({
      where: { company_id: companyId, module: 'leave', action: 'manual_accrue' },
      orderBy: { created_at: 'desc' },
      take: limit,
    });
  },

  encashLeave: async () => {
    // The database has no approved company leave-encashment valuation policy.
    // Do not accept a client-supplied per-day rate or invent a payroll formula.
    throw new Error('ENCASHMENT_POLICY_REQUIRED');
  },

  report: async (db, companyId, query, scopedEmployeeIds = null) => {
    const { month, year, employeeId, leaveTypeId, status } = query;
    if (Array.isArray(scopedEmployeeIds) && scopedEmployeeIds.length === 0) return [];
    const where = {
      employee: {
        company_id: companyId,
        ...(Array.isArray(scopedEmployeeIds) ? { id: { in: scopedEmployeeIds } } : {}),
      },
      leave_type: { company_id: companyId, deleted_at: null },
    };
    if (status)      where.status        = status;
    if (employeeId)  where.employee_id   = employeeId;
    if (leaveTypeId) where.leave_type_id = leaveTypeId;
    if (month && year) {
      where.from_date = {
        gte: new Date(`${year}-${String(month).padStart(2,'0')}-01`),
        lt:  new Date(parseInt(year), parseInt(month), 1),
      };
    }
    const applications = await db.leave_applications.findMany({
      where,
      orderBy: { from_date: 'desc' },
      include: {
        employee:   { select: { id: true, first_name: true, last_name: true, employee_code: true, department: { select: { name: true, company_id: true } } } },
        leave_type: { select: { name: true, code: true, is_paid: true } },
      },
    });
    return applications.map((application) => {
      const safeApplication = Array.isArray(scopedEmployeeIds)
        ? (({ reason: _reason, ...safe }) => safe)(application)
        : application;
      return {
        ...safeApplication,
        employee: sanitizeEmployeeDepartment(application.employee, companyId) ? {
          ...sanitizeEmployeeDepartment(application.employee, companyId),
          photo_url: application.employee.photo_url ? `/employees/${application.employee.id}/photo` : null,
        } : null,
      };
    });
  },

  _updateBalance: async (db, employeeId, leaveTypeId, year, companyId, { pendingDelta = 0, usedDelta = 0, accruedDelta = 0 }) => {
    await requireCompanyEmployee(db, companyId, employeeId);
    const leaveType = await db.leave_types.findFirst({
      where: { id: leaveTypeId, company_id: companyId, deleted_at: null },
      select: { id: true },
    });
    if (!leaveType) throw new Error('INVALID_LEAVE_TYPE');
    if (typeof db.$queryRaw === 'function') {
      await db.$queryRaw`
        SELECT id FROM leave_balances
        WHERE company_id = ${companyId} AND employee_id = ${employeeId} AND leave_type_id = ${leaveTypeId} AND year = ${year}
        FOR UPDATE
      `;
    }
    await db.leave_balances.upsert({
      where: { company_id: companyId, employee_id_leave_type_id_year: { employee_id: employeeId, leave_type_id: leaveTypeId, year } },
      update: {
        ...(pendingDelta  ? { pending: { increment: pendingDelta  } } : {}),
        ...(usedDelta     ? { used:    { increment: usedDelta     } } : {}),
        ...(accruedDelta  ? { accrued: { increment: accruedDelta  } } : {}),
      },
      create: {
        company_id: companyId,
        employee_id:   employeeId,
        leave_type_id: leaveTypeId,
        year,
        opening: 0,
        accrued: Math.max(0, accruedDelta),
        used:    Math.max(0, usedDelta),
        pending: Math.max(0, pendingDelta),
      },
    });
  },

  _markAttendanceOnLeave: async (db, companyId, employeeId, applicationId, fromDate, toDate, halfDay = false) => {
    const dates = await getWorkingDates(db, companyId, employeeId, fromDate, toDate);
    const leaveAttendanceStatus = halfDay ? 'half_day' : 'on_leave';
    for (const date of dates) {
      const existing = await db.attendance.findFirst({
        where: {
          employee_id: employeeId,
          date,
          employee: { company_id: companyId, deleted_at: null },
        },
      });
      if (existing?.leave_application_id && existing.leave_application_id !== applicationId) {
        throw new Error('ATTENDANCE_ALREADY_LINKED_TO_LEAVE');
      }
      if (existing) {
        const updated = await db.attendance.updateMany({
          where: {
            id: existing.id,
            employee_id: employeeId,
            employee: { company_id: companyId, deleted_at: null },
          },
          data: {
            status: leaveAttendanceStatus,
            leave_application_id: applicationId,
            pre_leave_status: existing.leave_application_id === applicationId
              ? existing.pre_leave_status
              : existing.status,
          },
        });
        if (updated.count !== 1) throw new Error('ATTENDANCE_NOT_FOUND_FOR_COMPANY');
      } else {
        await db.attendance.create({
          data: {
            employee_id: employeeId,
            date,
            status: leaveAttendanceStatus,
            leave_application_id: applicationId,
            pre_leave_status: null,
          },
        });
      }
    }
    return { marked: dates.length, applicationId };
  },

  _restoreAttendanceFromLeave: async (db, companyId, employeeId, applicationId) => {
    const records = await db.attendance.findMany({
      where: {
        employee_id: employeeId,
        leave_application_id: applicationId,
        employee: { company_id: companyId, deleted_at: null },
      },
      select: { id: true, pre_leave_status: true },
    });
    for (const record of records) {
      if (record.pre_leave_status) {
        const restored = await db.attendance.updateMany({
          where: {
            id: record.id,
            employee_id: employeeId,
            leave_application_id: applicationId,
            employee: { company_id: companyId, deleted_at: null },
          },
          data: {
            status: record.pre_leave_status,
            leave_application_id: null,
            pre_leave_status: null,
          },
        });
        if (restored.count !== 1) throw new Error('ATTENDANCE_NOT_FOUND_FOR_COMPANY');
      } else {
        const deleted = await db.attendance.deleteMany({
          where: {
            id: record.id,
            employee_id: employeeId,
            leave_application_id: applicationId,
            employee: { company_id: companyId, deleted_at: null },
          },
        });
        if (deleted.count !== 1) throw new Error('ATTENDANCE_NOT_FOUND_FOR_COMPANY');
      }
    }
    return { restored: records.length };
  },

  _fmtBalance: (b) => ({
    id:        b.id,
    leaveType: b.leave_type,
    year:      b.year,
    opening:   b.opening,
    accrued:   b.accrued,
    used:      b.used,
    pending:   b.pending,
    available: Math.max(0, b.opening + b.accrued - b.used - b.pending),
  }),
};

module.exports = leaveService;

