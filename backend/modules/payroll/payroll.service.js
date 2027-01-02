const logger = require('../../shared/utils/logger');
const emailService = require('../../shared/utils/emailService');
const { randomUUID } = require('node:crypto');
const { decrypt } = require('../../shared/utils/encryption');

function validateSalaryComponents(components) {
  const allowedCodes = new Set([
    'basic', 'hra', 'da', 'ta', 'overtime',
    'conveyance', 'medical', 'special', 'lta', 'pf', 'esi', 'pt', 'tds',
  ]);
  if (!Array.isArray(components)) throw new Error('INVALID_SALARY_COMPONENTS');
  const seen = new Set();
  for (const component of components) {
    if (!component || !allowedCodes.has(component.code) || seen.has(component.code)) {
      throw new Error('INVALID_SALARY_COMPONENTS');
    }
    seen.add(component.code);
    const value = Number(component.value);
    if (!Number.isFinite(value) || value < 0) throw new Error('INVALID_SALARY_COMPONENTS');
    if (['basic', 'hra'].includes(component.code) && value > 100) throw new Error('INVALID_SALARY_COMPONENTS');
    if (['da', 'ta'].includes(component.code) && !Number.isSafeInteger(value)) throw new Error('INVALID_SALARY_COMPONENTS');
    if (component.code === 'overtime' && value > 5) throw new Error('INVALID_SALARY_COMPONENTS');
    if (component.type != null && !['earning', 'deduction'].includes(component.type)) {
      throw new Error('INVALID_SALARY_COMPONENTS');
    }
    if (component.calculationType != null && !['percentage', 'fixed'].includes(component.calculationType)) {
      throw new Error('INVALID_SALARY_COMPONENTS');
    }
  }
  return components;
}

async function assertCompanyLeaveEncashments(tx, companyId, encashments) {
  if (!encashments.length) return;
  if (encashments.some((row) => row.company_id !== companyId)) throw new Error('INVALID_LEAVE_ENCASHMENT_OWNERSHIP');
  const employeeIds = [...new Set(encashments.map((row) => row.employee_id))].sort();
  const leaveTypeIds = [...new Set(encashments.map((row) => row.leave_type_id))].sort();

  // Keep parent rows stable through payroll processing even though composite
  // foreign keys now enforce same-company employee and leave-type ownership.
  for (const employeeId of employeeIds) {
    await tx.$queryRaw`SELECT id FROM employees
      WHERE id = ${employeeId} AND company_id = ${companyId} AND deleted_at IS NULL
      FOR SHARE`;
  }
  for (const leaveTypeId of leaveTypeIds) {
    await tx.$queryRaw`SELECT id FROM leave_types
      WHERE id = ${leaveTypeId} AND company_id = ${companyId} AND deleted_at IS NULL
      FOR SHARE`;
  }

  const [employees, leaveTypes] = await Promise.all([
    tx.employees.findMany({
      where: { id: { in: employeeIds }, company_id: companyId, deleted_at: null },
      select: { id: true },
    }),
    tx.leave_types.findMany({
      where: { id: { in: leaveTypeIds }, company_id: companyId, deleted_at: null },
      select: { id: true },
    }),
  ]);
  if (employees.length !== employeeIds.length || leaveTypes.length !== leaveTypeIds.length) {
    throw new Error('INVALID_LEAVE_ENCASHMENT_OWNERSHIP');
  }
}

async function assertCompanyPayrollBonuses(tx, companyId, bonuses) {
  if (!bonuses.length) return;
  if (bonuses.some((row) => row.company_id !== companyId)) throw new Error('INVALID_PAYROLL_BONUS_OWNERSHIP');
  const employeeIds = [...new Set(bonuses.map((row) => row.employee_id))].sort();

  // Keep employee ownership stable through the amount read and payroll writes;
  // composite FKs independently enforce the same-company employee and run.
  for (const employeeId of employeeIds) {
    await tx.$queryRaw`SELECT id FROM employees
      WHERE id = ${employeeId} AND company_id = ${companyId} AND deleted_at IS NULL
      FOR SHARE`;
  }

  const employees = await tx.employees.findMany({
    where: { id: { in: employeeIds }, company_id: companyId, deleted_at: null },
    select: { id: true },
  });
  if (employees.length !== employeeIds.length) throw new Error('INVALID_PAYROLL_BONUS_OWNERSHIP');
}

function sanitizeEmployeeOrgReferences(employee, companyId) {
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
}

const payrollService = {

  getDashboard: async (db, companyId) => {
    const now       = new Date();
    const thisMonth = now.getMonth() + 1;
    const thisYear  = now.getFullYear();
    const lastMonth = thisMonth === 1 ? 12 : thisMonth - 1;
    const lastYear  = thisMonth === 1 ? thisYear - 1 : thisYear;

    const [currentRun, lastRun, totalEmployees, pendingSalaries] = await Promise.all([
      db.payroll_runs.findFirst({
        where: { company_id: companyId, month: thisMonth, year: thisYear },
      }),
      db.payroll_runs.findFirst({
        where: { company_id: companyId, month: lastMonth, year: lastYear },
      }),
      db.employees.count({
        where: { company_id: companyId, status: 'active', deleted_at: null },
      }),
      
      db.employees.count({
        where: {
          company_id:  companyId,
          status:      'active',
          deleted_at:  null,
          salaries:    { none: {} },
        },
      }),
    ]);

    return {
      currentMonth: { month: thisMonth, year: thisYear, run: currentRun, status: currentRun?.status || 'not_started' },
      lastMonth:    { month: lastMonth,  year: lastYear,  run: lastRun,  totalNet: lastRun?.total_net || 0, totalGross: lastRun?.total_gross || 0 },
      totalEmployees,
      pendingSalaries,
    };
  },

  listRuns: async (db, companyId, query = {}) => {
    const limit = Math.min(parseInt(query.limit) || 12, 24);
    const where = { company_id: companyId };
    if (query.year) where.year = parseInt(query.year);

    const [runs, total] = await Promise.all([
      db.payroll_runs.findMany({
        where,
        orderBy: [{ year: 'desc' }, { month: 'desc' }],
        take: limit,
        ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      }),
      db.payroll_runs.count({ where }),
    ]);

    return { data: runs, cursor: runs.length > 0 ? runs[runs.length - 1].id : null, hasMore: runs.length === limit, total };
  },

  createRun: async (db, companyId, month, year) => {
    try {
      return await db.$transaction(async (tx) => {
        const existing = await tx.payroll_runs.findFirst({
          where: { company_id: companyId, month, year },
        });
        if (existing) throw new Error('ALREADY_EXISTS');
        return tx.payroll_runs.create({
          data: { company_id: companyId, month, year, status: 'draft' },
        });
      }, { isolationLevel: 'Serializable' });
    } catch (error) {
      if (error.code === 'P2002' || error.code === 'P2034') throw new Error('ALREADY_EXISTS');
      throw error;
    }
  },

  getRun: async (db, runId, companyId) => {
    const run = await db.payroll_runs.findFirst({
      where: { id: runId, company_id: companyId },
    });
    if (!run) throw new Error('NOT_FOUND');
    return run;
  },

  processRun: async (db, runId, companyId, processedBy) => {
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        return await db.$transaction(async (tx) => {
        const run = await tx.payroll_runs.findFirst({
          where: { id: runId, company_id: companyId },
        });
        if (!run) throw new Error('NOT_FOUND');
        if (['locked', 'published'].includes(run.status)) throw new Error('ALREADY_LOCKED');
        if (!['draft', 'processed'].includes(run.status)) throw new Error('RUN_NOT_PROCESSABLE');

        // Claim the exact observed state before any replacement writes. The claim,
        // payslip replacement, encashment linkage and totals all commit together.
        const claimed = await tx.payroll_runs.updateMany({
          where: { id: runId, company_id: companyId, status: run.status },
          data: { status: 'processing' },
        });
        if (claimed.count !== 1) throw new Error('RUN_ALREADY_PROCESSING');

        const previousPayslips = await tx.payslips.findMany({
          where: { company_id: companyId, payroll_run_id: runId, employee: { company_id: companyId } },
          select: { id: true },
        });
        if (previousPayslips.length > 0) {
          const previousEncashments = await tx.leave_encashments.findMany({
            where: { company_id: companyId, payslip_id: { in: previousPayslips.map((payslip) => payslip.id) }, status: 'paid' },
            // Ownership validation needs identifiers only. Do not load foreign
            // encashment amounts or notes before the company check.
            select: { id: true, company_id: true, employee_id: true, leave_type_id: true },
          });
          await assertCompanyLeaveEncashments(tx, companyId, previousEncashments);
          await tx.leave_encashments.updateMany({
            where: { company_id: companyId, id: { in: previousEncashments.map((row) => row.id) }, status: 'paid' },
            data: { status: 'approved', payslip_id: null },
          });
        }

        const { month, year } = run;
        const daysInMonth = new Date(year, month, 0).getDate();
        const startDate = new Date(year, month - 1, 1);
        const endDate = new Date(year, month - 1, daysInMonth, 23, 59, 59, 999);

        const employees = await tx.employees.findMany({
          where: {
            company_id: companyId,
            status: { in: ['active', 'probation', 'notice'] },
            deleted_at: null,
          },
          include: {
            salaries: {
              include: { salary_structure: { select: { company_id: true, deleted_at: true, components: true } } },
              where: {
                effective_from: { lte: endDate },
                OR: [{ effective_to: null }, { effective_to: { gt: startDate } }],
              },
              orderBy: { effective_from: 'desc' },
              take: 1,
            },
          },
        });

        const holidayRows = await tx.holidays.findMany({
          where: { company_id: companyId, deleted_at: null, date: { gte: startDate, lte: endDate } },
          select: { date: true, applicable_branches: true },
        });
        const companyEmpIds = employees.map((employee) => employee.id);
        const shiftAssignments = companyEmpIds.length > 0
          ? await tx.employee_shifts.findMany({
              where: {
                company_id: companyId,
                employee_id: { in: companyEmpIds },
                deleted_at: null,
                effective_from: { lte: endDate },
                OR: [{ effective_to: null }, { effective_to: { gt: startDate } }],
                shift: { company_id: companyId, deleted_at: null },
              },
              include: { shift: { select: { total_hours: true, week_offs: true } } },
              orderBy: { effective_from: 'desc' },
            })
          : [];
        const shiftByEmployeeDate = {};
        for (const assignment of shiftAssignments) {
          const from = new Date(assignment.effective_from).toISOString().slice(0, 10);
          const to = assignment.effective_to ? new Date(assignment.effective_to).toISOString().slice(0, 10) : null;
          if (!shiftByEmployeeDate[assignment.employee_id]) shiftByEmployeeDate[assignment.employee_id] = [];
          const configuredWeekOffs = payrollService._parseJSON(assignment.shift?.week_offs, [0, 6]);
          const weekOffs = Array.isArray(configuredWeekOffs)
            ? configuredWeekOffs.map(Number).filter((day) => Number.isInteger(day) && day >= 0 && day <= 6)
            : [0, 6];
          shiftByEmployeeDate[assignment.employee_id].push({
            from,
            to,
            totalHours: Number(assignment.shift?.total_hours) > 0 ? Number(assignment.shift.total_hours) : 8,
            weekOffs: weekOffs.length > 0 ? weekOffs : [0, 6],
          });
        }
        const workingDateKeysByEmployee = {};
        const eligibleWorkingDateKeysByEmployee = {};
        const joiningDateKeyByEmployee = {};
        const scheduledHoursByEmployee = {};
        for (const employee of employees) {
          const employeeShiftRows = shiftByEmployeeDate[employee.id] || [];
          const applicableHolidayKeys = new Set(holidayRows
            .filter((holiday) => {
              const branches = payrollService._parseJSON(holiday.applicable_branches, []);
              return !Array.isArray(branches) || branches.length === 0 || branches.includes(employee.branch_id);
            })
            .map((holiday) => new Date(holiday.date).toISOString().slice(0, 10)));
          const joiningDateKey = employee.date_of_joining
            ? new Date(employee.date_of_joining).toISOString().slice(0, 10)
            : null;
          joiningDateKeyByEmployee[employee.id] = joiningDateKey;
          const workingDates = [];
          let scheduledHoursTotal = 0;
          for (let day = 1; day <= daysInMonth; day++) {
            const date = new Date(Date.UTC(year, month - 1, day));
            const key = date.toISOString().slice(0, 10);
            if (applicableHolidayKeys.has(key)) continue;
            const assignment = employeeShiftRows.find((row) => row.from <= key && (!row.to || row.to >= key));
            const weekOffs = assignment?.weekOffs || [0, 6];
            if (weekOffs.includes(date.getUTCDay())) continue;
            workingDates.push(key);
            scheduledHoursTotal += assignment?.totalHours || 8;
          }
          workingDateKeysByEmployee[employee.id] = workingDates;
          eligibleWorkingDateKeysByEmployee[employee.id] = joiningDateKey
            ? workingDates.filter((key) => key >= joiningDateKey)
            : workingDates;
          scheduledHoursByEmployee[employee.id] = workingDates.length > 0 ? scheduledHoursTotal / workingDates.length : 8;
        }

        const attendanceRecs = await tx.attendance.findMany({
          where: {
            date: { gte: startDate, lte: endDate },
            employee: { company_id: companyId, deleted_at: null },
          },
          select: { employee_id: true, date: true, status: true, overtime_hours: true, ot_status: true, ot_type: true },
        });

        const attMap = {};
        for (const record of attendanceRecs) {
          if (!attMap[record.employee_id]) attMap[record.employee_id] = { present: 0, onLeave: 0, otHours: 0, byDate: {} };
          const employeeAttendance = attMap[record.employee_id];
          const dateKey = new Date(record.date).toISOString().slice(0, 10);
          const joiningDateKey = joiningDateKeyByEmployee[record.employee_id];
          if (joiningDateKey && dateKey < joiningDateKey) continue;
          employeeAttendance.byDate[dateKey] = record.status;
          if (record.status === 'present') employeeAttendance.present++;
          else if (record.status === 'half_day') employeeAttendance.present += 0.5;
          else if (record.status === 'on_leave') employeeAttendance.onLeave++;
          if (record.ot_status === 'approved' && record.ot_type === 'pay') employeeAttendance.otHours += record.overtime_hours || 0;
        }

        const leaveApplications = await tx.leave_applications.findMany({
          where: {
            company_id: companyId,
            employee_id: { in: employees.map((employee) => employee.id) },
            status: 'approved',
            from_date: { lte: endDate },
            to_date: { gte: startDate },
            leave_type: { company_id: companyId, deleted_at: null },
          },
          select: {
            employee_id: true,
            from_date: true,
            to_date: true,
            days: true,
            half_day: true,
            leave_type: { select: { is_paid: true } },
          },
        });

        const leaveByEmployeeDate = {};
        for (const application of leaveApplications) {
          const fromKey = new Date(application.from_date).toISOString().slice(0, 10);
          const toKey = new Date(application.to_date).toISOString().slice(0, 10);
          let remainingDays = Number(application.days) || 0;
          if (application.half_day) remainingDays = Math.min(remainingDays, 0.5);
          if (!leaveByEmployeeDate[application.employee_id]) leaveByEmployeeDate[application.employee_id] = {};
          const applicationWorkingDates = eligibleWorkingDateKeysByEmployee[application.employee_id] || [];
          for (const dateKey of applicationWorkingDates) {
            if (dateKey < fromKey || dateKey > toKey || remainingDays <= 0) continue;
            const leaveDays = Math.min(1, remainingDays);
            const previous = leaveByEmployeeDate[application.employee_id][dateKey];
            leaveByEmployeeDate[application.employee_id][dateKey] = {
              days: Math.max(previous?.days || 0, leaveDays),
              isPaid: previous ? previous.isPaid && application.leave_type.is_paid : application.leave_type.is_paid,
            };
            remainingDays -= leaveDays;
          }
        }

        const encashments = companyEmpIds.length > 0
          ? await tx.leave_encashments.findMany({
              where: {
                company_id:     companyId,
                employee_id:    { in: companyEmpIds },
                status:         'approved',
                add_to_payroll: true,
                payslip_id:     null,
              },
            })
          : [];
        await assertCompanyLeaveEncashments(tx, companyId, encashments);

        const encashMap = {};
        for (const e of encashments) {
          encashMap[e.employee_id] = (encashMap[e.employee_id] || 0) + e.total_amount;
        }

        const bonusOwnershipRows = await tx.payroll_bonuses.findMany({
          where: { payroll_run_id: runId },
          // Resolve ownership using identifiers only before loading payroll amounts.
          select: { id: true, company_id: true, employee_id: true },
        });
        await assertCompanyPayrollBonuses(tx, companyId, bonusOwnershipRows);
        const bonuses = bonusOwnershipRows.length
          ? await tx.payroll_bonuses.findMany({
              where: {
                id: { in: bonusOwnershipRows.map((bonus) => bonus.id) },
                payroll_run_id: runId,
                company_id: companyId,
                employee_id: { in: companyEmpIds },
              },
              select: { id: true, employee_id: true, amount: true },
            })
          : [];
        if (bonuses.length !== bonusOwnershipRows.length) throw new Error('INVALID_PAYROLL_BONUS_OWNERSHIP');
        const bonusMap = {};
        for (const b of bonuses) {
          bonusMap[b.employee_id] = (bonusMap[b.employee_id] || 0) + b.amount;
        }

        let totalGross = 0, totalDeductions = 0, totalNet = 0;
        const payslips = [];

        for (const emp of employees) {
          const salary = emp.salaries[0];
          if (!salary) continue;
          if (salary.salary_structure?.company_id !== companyId || salary.salary_structure?.deleted_at !== null) {
            throw new Error('INVALID_EMPLOYEE_SALARY_OWNERSHIP');
          }

          const att = attMap[emp.id] || { present: 0, onLeave: 0, otHours: 0, byDate: {} };
          const approvedLeave = leaveByEmployeeDate[emp.id] || {};
          const workingDateKeys = workingDateKeysByEmployee[emp.id] || [];
          const eligibleWorkingDateKeys = eligibleWorkingDateKeysByEmployee[emp.id] || workingDateKeys;
          const workingDays = workingDateKeys.length;
          const eligibleWorkingDays = eligibleWorkingDateKeys.length;
          let lopDays = 0;
          for (const dateKey of eligibleWorkingDateKeys) {
            const status = att.byDate[dateKey];
            const leave = approvedLeave[dateKey];
            const paidLeaveDays = leave?.isPaid ? leave.days : 0;
            const unpaidLeaveDays = leave && !leave.isPaid ? leave.days : 0;
            if (status === 'present') continue;
            if (status === 'absent') lopDays += Math.max(0, 1 - paidLeaveDays);
            else if (status === 'half_day') lopDays += Math.max(0, 0.5 - paidLeaveDays);
            else if (status === 'on_leave') lopDays += leave ? unpaidLeaveDays : 1;
            // Missing attendance is not proof of absence. Only explicit absent/on-leave
            // records or approved unpaid leave should reduce paid days.
          }
          lopDays = Math.min(eligibleWorkingDays, Math.max(0, lopDays));
          const paidDays = Math.max(0, eligibleWorkingDays - lopDays);
          // Monthly salary is prorated against the full month's scheduled days,
          // while paid days begin no earlier than the employee's joining date.
          const ratio    = workingDays > 0 ? paidDays / workingDays : 1;

          const basic   = Math.round(salary.basic * ratio);
          const hra     = Math.round(salary.hra   * ratio);
          const da      = Math.round((salary.da    || 0) * ratio);
          const ta      = Math.round((salary.ta    || 0) * ratio);
          const special = Math.round((salary.special_allowance || 0) * ratio);
          const gross   = basic + hra + da + ta + special;

          const pfEmployee  = payrollService._calcPF(basic,  salary.pf_employee);
          const pfEmployer  = payrollService._calcPF(basic,  salary.pf_employer);
          const esiEmployee = payrollService._calcESI(gross, salary.esi_employee);
          const esiEmployer = payrollService._calcESI(gross, salary.esi_employer);
          const pt          = salary.pt_monthly  || 0;
          const tds         = salary.tds_monthly || 0;

          const salaryComponents = payrollService._parseJSON(salary.salary_structure?.components, []);
          const overtimeRule = Array.isArray(salaryComponents)
            ? salaryComponents.find((component) => component?.code === 'overtime')
            : null;
          const overtimeMultiplier = Math.max(0, Math.min(5, Number(overtimeRule?.value) || 0));
          const scheduledHours = scheduledHoursByEmployee[emp.id] || 8;
          const overtimeAmount = att.otHours > 0 && overtimeMultiplier > 0 && workingDays > 0
            ? Math.round((salary.gross_monthly / (workingDays * scheduledHours)) * att.otHours * overtimeMultiplier)
            : 0;
          const otherEarnings   = (encashMap[emp.id] || 0) + (bonusMap[emp.id] || 0) + overtimeAmount;
          const otherDeductions = 0;
          const totalDeduct     = pfEmployee + esiEmployee + pt + tds + otherDeductions;
          const netSalary       = Math.max(0, gross + otherEarnings - totalDeduct);

          payslips.push({
            company_id:        companyId,
            payroll_run_id:    runId,
            employee_id:       emp.id,
            month,
            year,
            working_days:      workingDays,
            present_days:      att.present,
            lop_days:          lopDays,
            paid_days:         paidDays,
            gross,
            basic,
            hra,
            da,
            ta,
            special_allowance: special,
            other_earnings:    otherEarnings,
            pf_employee:       pfEmployee,
            pf_employer:       pfEmployer,
            esi_employee:      esiEmployee,
            esi_employer:      esiEmployer,
            pt,
            tds,
            lwf_employee:      0,
            lwf_employer:      0,
            other_deductions:  otherDeductions,
            total_deductions:  totalDeduct,
            net_salary:        netSalary,
            is_published:      false,
          });

          totalGross      += gross + otherEarnings;
          totalDeductions += totalDeduct;
          totalNet        += netSalary;
        }

        await tx.payslips.deleteMany({ where: { company_id: companyId, payroll_run_id: runId, employee: { company_id: companyId, deleted_at: null } } });
        const createdPayslips = [];
        for (const payslip of payslips) {
          createdPayslips.push(await tx.payslips.create({
            data: payslip,
            select: { id: true, employee_id: true },
          }));
        }

        const payslipByEmployee = new Map(createdPayslips.map((payslip) => [payslip.employee_id, payslip.id]));
        for (const encashment of encashments) {
          const payslipId = payslipByEmployee.get(encashment.employee_id);
          if (!payslipId) continue;
          await tx.leave_encashments.updateMany({
            where: {
              company_id: companyId,
              id: encashment.id,
              employee_id: encashment.employee_id,
              leave_type_id: encashment.leave_type_id,
              status: 'approved',
              add_to_payroll: true,
              payslip_id: null,
            },
            data: { status: 'paid', payslip_id: payslipId },
          });
        }

        const runUpdate = await tx.payroll_runs.updateMany({
          where: { id: runId, company_id: companyId, status: 'processing' },
          data: {
            total_employees: payslips.length,
            total_gross: totalGross,
            total_deductions: totalDeductions,
            total_net: totalNet,
            status: 'processed',
            processed_at: new Date(),
            processed_by: processedBy,
          },
        });
        if (runUpdate.count !== 1) throw new Error('PAYROLL_RUN_STATE_CHANGED');
        const updatedRun = await tx.payroll_runs.findFirst({ where: { id: runId, company_id: companyId } });

        return { run: updatedRun, payslipCount: payslips.length };
        }, { isolationLevel: 'Serializable' });
      } catch (error) {
        if (error.code === 'P2034' && attempt < 4) {
          await new Promise((resolve) => setTimeout(resolve, 25 * (2 ** attempt)));
          continue;
        }
        if (error.code === 'P2034') throw new Error('RUN_ALREADY_PROCESSING');
        throw error;
      }
    }
    throw new Error('RUN_ALREADY_PROCESSING');
  },

  lockRun: async (db, runId, companyId, lockedBy) => db.$transaction(async (tx) => {
    const run = await tx.payroll_runs.findFirst({ where: { id: runId, company_id: companyId } });
    if (!run) throw new Error('NOT_FOUND');
    if (run.status !== 'processed') throw new Error('NOT_PROCESSED');

    const locked = await tx.payroll_runs.updateMany({
      where: { id: runId, company_id: companyId, status: 'processed' },
      data: { status: 'locked', locked_at: new Date(), locked_by: lockedBy },
    });
    if (locked.count !== 1) throw new Error('RUN_LOCKED');
    return tx.payroll_runs.findFirst({ where: { id: runId, company_id: companyId } });
  }, { isolationLevel: 'Serializable' }),

  publishRun: async (db, runId, companyId, allowPublished = false) => {
    let publication;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        publication = await db.$transaction(async (tx) => {
          const run = await tx.payroll_runs.findFirst({ where: { id: runId, company_id: companyId } });
          if (!run) throw new Error('NOT_FOUND');
          if (run.status === 'published' && !allowPublished) return null;
          if (run.status !== 'locked' && !(allowPublished && run.status === 'published')) throw new Error('NOT_LOCKED');

          if (run.status === 'locked') {
            const claimedRun = await tx.payroll_runs.updateMany({
              where: { id: runId, company_id: companyId, status: 'locked' },
              data: { status: 'published' },
            });
            if (claimedRun.count !== 1) {
              const conflict = new Error('PAYROLL_PUBLICATION_CONCURRENT');
              conflict.code = 'P2034';
              throw conflict;
            }
          }

          const payslips = await tx.payslips.findMany({
            where: { company_id: companyId, payroll_run_id: runId, employee: { company_id: companyId } },
            include: { employee: { select: { id: true, first_name: true, last_name: true, work_email: true, personal_email: true } } },
          });
          await tx.payslips.updateMany({
            where: { company_id: companyId, payroll_run_id: runId, employee: { company_id: companyId }, is_published: false },
            data: { is_published: true },
          });
          if (payslips.length) {
            await tx.payroll_publication_deliveries.createMany({
              data: payslips.map((payslip) => ({
                company_id: companyId,
                payroll_run_id: runId,
                payslip_id: payslip.id,
                recipient_email: payslip.employee?.work_email || payslip.employee?.personal_email || null,
                status: 'pending',
              })),
              skipDuplicates: true,
            });
          }
          return payslips;
        }, { isolationLevel: 'Serializable' });
        break;
      } catch (error) {
        if (error?.code === 'P2034' && attempt < 2) continue;
        throw error;
      }
    }
    if (publication === null) {
      return {
        published: true,
        alreadyPublished: true,
        emailsAttempted: 0,
        delivery: { sent: 0, failed: 0, skipped: 0, alreadySent: 0, inProgress: 0, attempted: 0 },
      };
    }
    if (!publication) throw new Error('PAYROLL_PUBLICATION_RETRY_EXHAUSTED');

    const summary = { sent: 0, failed: 0, skipped: 0, alreadySent: 0, inProgress: 0, attempted: 0 };
    const leaseMs = 5 * 60 * 1000;
    for (const payslip of publication) {
      const recipient = payslip.employee?.work_email || payslip.employee?.personal_email || null;
      let delivery = await db.payroll_publication_deliveries.findFirst({
        where: { company_id: companyId, payroll_run_id: runId, payslip_id: payslip.id },
      });
      if (!delivery) {
        summary.failed += 1;
        continue;
      }
      if (delivery.status === 'sent') {
        summary.alreadySent += 1;
        continue;
      }
      const now = new Date();
      if (!recipient) {
        const skipped = await db.payroll_publication_deliveries.updateMany({
          where: {
            id: delivery.id,
            company_id: companyId,
            OR: [
              { status: { in: ['pending', 'failed', 'skipped'] } },
              { status: 'sending', OR: [{ locked_until: { lt: now } }, { locked_until: null }] },
            ],
          },
          data: { status: 'skipped', recipient_email: null, claim_token: null, locked_until: null, last_error: 'NO_EMPLOYEE_EMAIL' },
        });
        if (skipped.count === 1) summary.skipped += 1;
        else summary.inProgress += 1;
        continue;
      }

      const claimToken = randomUUID();
      const claimed = await db.payroll_publication_deliveries.updateMany({
        where: {
          id: delivery.id,
          company_id: companyId,
          OR: [
            { status: { in: ['pending', 'failed', 'skipped'] } },
            { status: 'sending', OR: [{ locked_until: { lt: now } }, { locked_until: null }] },
          ],
        },
        data: {
          status: 'sending',
          recipient_email: recipient,
          attempt_count: { increment: 1 },
          claim_token: claimToken,
          locked_until: new Date(now.getTime() + leaseMs),
          last_error: null,
        },
      });
      if (claimed.count !== 1) {
        delivery = await db.payroll_publication_deliveries.findUnique({ where: { id: delivery.id } });
        if (delivery?.status === 'sent') summary.alreadySent += 1;
        else summary.inProgress += 1;
        continue;
      }

      summary.attempted += 1;
      const name = `${payslip.employee?.first_name || ''} ${payslip.employee?.last_name || ''}`.trim() || recipient;
      try {
        const result = await emailService.sendPayslip(db, companyId, {
          email: recipient,
          name,
          month: payslip.month,
          year: payslip.year,
          netSalary: payslip.net_salary,
        });
        if (result?.success !== true) throw new Error(result?.message || 'EMAIL_DELIVERY_FAILED');
        const markedSent = await db.payroll_publication_deliveries.updateMany({
          where: { id: delivery.id, company_id: companyId, status: 'sending', claim_token: claimToken },
          data: { status: 'sent', sent_at: new Date(), claim_token: null, locked_until: null, last_error: null },
        });
        if (markedSent.count === 1) summary.sent += 1;
        else summary.inProgress += 1;
      } catch (error) {
        const message = String(error?.message || error || 'EMAIL_DELIVERY_FAILED').slice(0, 1000);
        const markedFailed = await db.payroll_publication_deliveries.updateMany({
          where: { id: delivery.id, company_id: companyId, status: 'sending', claim_token: claimToken },
          data: { status: 'failed', claim_token: null, locked_until: null, last_error: message },
        });
        if (markedFailed.count === 1) summary.failed += 1;
        else summary.inProgress += 1;
        logger.error('[Payroll/PublishRun] Payslip email failed', { runId, payslipId: payslip.id, error: message });
      }
    }

    return { published: true, emailsAttempted: summary.attempted, delivery: summary };
  },

  retryPublicationDeliveries: async (db, runId, companyId) => {
    const run = await db.payroll_runs.findFirst({ where: { id: runId, company_id: companyId } });
    if (!run) throw new Error('NOT_FOUND');
    if (run.status !== 'published') throw new Error('RUN_NOT_PUBLISHED');
    return payrollService.publishRun(db, runId, companyId, true);
  },

  deleteRun: async (db, runId, companyId) => db.$transaction(async (tx) => {
    const run = await tx.payroll_runs.findFirst({ where: { id: runId, company_id: companyId } });
    if (!run) throw new Error('NOT_FOUND');
    if (['locked', 'published'].includes(run.status)) throw new Error('CANNOT_DELETE_LOCKED');

    const payslips = await tx.payslips.findMany({
      where: { company_id: companyId, payroll_run_id: runId, employee: { company_id: companyId, deleted_at: null } },
      select: { id: true },
    });
    if (payslips.length > 0) {
      const linkedEncashments = await tx.leave_encashments.findMany({
        where: { company_id: companyId, payslip_id: { in: payslips.map((payslip) => payslip.id) }, status: 'paid' },
        select: { id: true, company_id: true, employee_id: true, leave_type_id: true },
      });
      await assertCompanyLeaveEncashments(tx, companyId, linkedEncashments);
      await tx.leave_encashments.updateMany({
        where: { company_id: companyId, id: { in: linkedEncashments.map((row) => row.id) }, status: 'paid' },
        data: { status: 'approved', payslip_id: null },
      });
    }
    await tx.payslips.deleteMany({ where: { company_id: companyId, payroll_run_id: runId, employee: { company_id: companyId, deleted_at: null } } });
    const runBonuses = await tx.payroll_bonuses.findMany({
      where: { payroll_run_id: runId },
      select: { id: true, company_id: true, employee_id: true },
    });
    await assertCompanyPayrollBonuses(tx, companyId, runBonuses);
    await tx.payroll_bonuses.deleteMany({
      where: { id: { in: runBonuses.map((bonus) => bonus.id) }, payroll_run_id: runId, company_id: companyId },
    });
    const deletedRun = await tx.payroll_runs.deleteMany({
      where: { id: run.id, company_id: companyId },
    });
    if (deletedRun.count !== 1) throw new Error('NOT_FOUND');
    return { deleted: true };
  }, { isolationLevel: 'Serializable' }),

  listPayslips: async (db, runId, companyId, query = {}) => {
    const run = await db.payroll_runs.findFirst({ where: { id: runId, company_id: companyId } });
    if (!run) throw new Error('NOT_FOUND');

    const limit = Math.min(parseInt(query.limit) || 50, 200);
    const payslips = await db.payslips.findMany({
      where: { company_id: companyId, payroll_run_id: runId, employee: { company_id: companyId, deleted_at: null } },
      include: {
        employee: {
          select: {
            id: true, first_name: true, last_name: true, employee_code: true,
            department:  { select: { name: true, company_id: true } },
            designation: { select: { name: true, company_id: true } },
            bank_accounts: {
              where:  { is_primary: true, deleted_at: null },
              select: { bank_name: true, ifsc_code: true, account_number: true },
              take:   1,
            },
          },
        },
      },
      orderBy: { employee: { employee_code: 'asc' } },
      take: limit,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });

    let filtered = payslips;
    if (query.search) {
      const s = query.search.toLowerCase();
      filtered = payslips.filter(p =>
        p.employee.first_name.toLowerCase().includes(s) ||
        p.employee.last_name.toLowerCase().includes(s)  ||
        p.employee.employee_code.toLowerCase().includes(s)
      );
    }

    const safeFiltered = filtered.map((payslip) => ({
      ...payslip,
      employee: sanitizeEmployeeOrgReferences(payslip.employee, companyId),
    }));
    return { data: safeFiltered, run, cursor: safeFiltered.at(-1)?.id || null, hasMore: payslips.length === limit };
  },

  getPayslip: async (db, runId, empId, companyId) => {
    const run = await db.payroll_runs.findFirst({ where: { id: runId, company_id: companyId } });
    if (!run) throw new Error('NOT_FOUND');
    const payslip = await db.payslips.findFirst({
      where: { company_id: companyId, payroll_run_id: runId, employee_id: empId, employee: { company_id: companyId, deleted_at: null } },
      include: {
        payroll_run: true,
        employee: {
          select: {
            id: true, first_name: true, last_name: true, employee_code: true,
            department:    { select: { name: true, company_id: true } },
            designation:   { select: { name: true, company_id: true } },
            uan_number: true, esi_ip_number: true,
            bank_accounts: { where: { is_primary: true, deleted_at: null }, take: 1 },
          },
        },
      },
    });
    if (!payslip) throw new Error('NOT_FOUND');
    return {
      ...payslip,
      employee: sanitizeEmployeeOrgReferences(payslip.employee, companyId),
    };
  },

  updatePayslip: async (db, runId, empId, data, companyId) => db.$transaction(async (tx) => {
    let run = await tx.payroll_runs.findFirst({ where: { id: runId, company_id: companyId } });
    if (!run) throw new Error('NOT_FOUND');

    // Serialize payslip edits against payroll lock/publication/deletion transitions.
    // Recheck the state after acquiring the row lock so a stale preflight cannot
    // permit edits after another transaction has locked or published the run.
    const runLock = await tx.$queryRaw`SELECT id FROM payroll_runs
      WHERE id = ${runId} AND company_id = ${companyId} AND status = 'processed'
      FOR UPDATE`;
    if (!runLock.length) throw new Error('RUN_LOCKED');
    run = await tx.payroll_runs.findFirst({ where: { id: runId, company_id: companyId } });
    if (!run) throw new Error('NOT_FOUND');
    if (run.status !== 'processed') throw new Error('RUN_LOCKED');

    const payslip = await tx.payslips.findFirst({
      where: { company_id: companyId, payroll_run_id: runId, employee_id: empId, employee: { company_id: companyId, deleted_at: null } },
    });
    if (!payslip) throw new Error('NOT_FOUND');

    const updateData = {};
    for (const key of ['other_earnings', 'other_deductions', 'tds']) {
      if (data[key] === undefined) continue;
      const value = Number(data[key]);
      if (!Number.isSafeInteger(value) || value < 0) throw new Error('INVALID_PAYSLIP_INPUT');
      updateData[key] = value;
    }

    const merged = { ...payslip, ...updateData };
    if (data.lop_days !== undefined) {
      const lopDays = Number(data.lop_days);
      const eligibleWorkingDays = Math.max(0, Number(payslip.paid_days || 0) + Number(payslip.lop_days || 0));
      if (!Number.isFinite(lopDays) || lopDays < 0 || lopDays > eligibleWorkingDays) {
        throw new Error('INVALID_PAYSLIP_INPUT');
      }

      const monthStart = new Date(run.year, run.month - 1, 1);
      const monthEnd = new Date(run.year, run.month, 0, 23, 59, 59, 999);
      const salaryRows = await tx.employee_salaries.findMany({
        where: {
          company_id: companyId,
          employee_id: empId,
          effective_from: { lte: monthEnd },
          OR: [{ effective_to: null }, { effective_to: { gt: monthStart } }],
          employee: { company_id: companyId, deleted_at: null },
        },
        orderBy: { effective_from: 'desc' },
        include: { salary_structure: { select: { company_id: true, deleted_at: true } } },
      });
      if (!salaryRows.length) throw new Error('NO_SALARY');
      // Do not hide corrupted foreign/deleted salary-structure links by filtering
      // them out of the lookup. Any overlapping invalid assignment fails closed.
      if (salaryRows.some((row) =>
        row.salary_structure?.company_id !== companyId || row.salary_structure?.deleted_at !== null
      )) {
        throw new Error('INVALID_EMPLOYEE_SALARY_OWNERSHIP');
      }
      const salary = salaryRows[0];

      const paidDays = Math.max(0, eligibleWorkingDays - lopDays);
      const ratio = payslip.working_days > 0 ? paidDays / payslip.working_days : 1;
      const basic = Math.round(salary.basic * ratio);
      const hra = Math.round(salary.hra * ratio);
      const da = Math.round((salary.da || 0) * ratio);
      const ta = Math.round((salary.ta || 0) * ratio);
      const special = Math.round((salary.special_allowance || 0) * ratio);
      const gross = basic + hra + da + ta + special;
      const pfEmployee = payrollService._calcPF(basic, salary.pf_employee);
      const pfEmployer = payrollService._calcPF(basic, salary.pf_employer);
      const esiEmployee = payrollService._calcESI(gross, salary.esi_employee);
      const esiEmployer = payrollService._calcESI(gross, salary.esi_employer);

      Object.assign(updateData, {
        lop_days: lopDays,
        paid_days: paidDays,
        present_days: Math.min(payslip.present_days, paidDays),
        basic,
        hra,
        da,
        ta,
        special_allowance: special,
        gross,
        pf_employee: pfEmployee,
        pf_employer: pfEmployer,
        esi_employee: esiEmployee,
        esi_employer: esiEmployer,
        pt: salary.pt_monthly || 0,
      });
    }

    const finalValues = { ...payslip, ...updateData };
    const totalDeductions = finalValues.pf_employee + finalValues.esi_employee + finalValues.pt + finalValues.tds + finalValues.other_deductions;
    const netSalary = Math.max(0, finalValues.gross + finalValues.other_earnings - totalDeductions);
    const payslipUpdate = await tx.payslips.updateMany({
      where: {
        id: payslip.id,
        company_id: companyId,
        payroll_run_id: runId,
        employee_id: empId,
        employee: { company_id: companyId, deleted_at: null },
      },
      data: { ...updateData, total_deductions: totalDeductions, net_salary: netSalary },
    });
    if (payslipUpdate.count !== 1) throw new Error('NOT_FOUND');
    const updated = await tx.payslips.findFirst({
      where: {
        id: payslip.id,
        company_id: companyId,
        payroll_run_id: runId,
        employee_id: empId,
        employee: { company_id: companyId, deleted_at: null },
      },
    });

    const totals = await tx.payslips.aggregate({
      where: { company_id: companyId, payroll_run_id: runId, employee: { company_id: companyId, deleted_at: null } },
      _sum: { gross: true, other_earnings: true, total_deductions: true, net_salary: true },
      _count: { _all: true },
    });
    const runUpdate = await tx.payroll_runs.updateMany({
      where: { id: runId, company_id: companyId, status: 'processed' },
      data: {
        total_employees: totals._count._all,
        total_gross: (totals._sum.gross || 0) + (totals._sum.other_earnings || 0),
        total_deductions: totals._sum.total_deductions || 0,
        total_net: totals._sum.net_salary || 0,
      },
    });
    if (runUpdate.count !== 1) throw new Error('PAYROLL_RUN_STATE_CHANGED');

    return updated;
  }),

  addBonus: async (db, runId, companyId, data) => db.$transaction(async (tx) => {
    const run = await tx.payroll_runs.findFirst({ where: { id: runId, company_id: companyId } });
    if (!run) throw new Error('NOT_FOUND');
    if (!['draft', 'processed'].includes(run.status)) throw new Error('RUN_LOCKED');

    const employeeLock = await tx.$queryRaw`SELECT id FROM employees
      WHERE id = ${data.employee_id} AND company_id = ${companyId} AND deleted_at IS NULL
      FOR SHARE`;
    if (!employeeLock.length) throw new Error('NOT_FOUND');

    const employee = await tx.employees.findFirst({
      where: { id: data.employee_id, company_id: companyId, deleted_at: null },
      select: { id: true },
    });
    if (!employee) throw new Error('NOT_FOUND');
    if (data.created_by) {
      const creator = await tx.users.findFirst({
        where: { id: data.created_by, company_id: companyId, is_active: true, deleted_at: null },
        select: { id: true },
      });
      if (!creator) throw new Error('NOT_FOUND');
    }

    const amount = Number(data.amount);
    if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error('INVALID_BONUS_AMOUNT');

    return tx.payroll_bonuses.create({
      data: {
        company_id: companyId,
        payroll_run_id: runId,
        employee_id: data.employee_id,
        bonus_type: data.bonus_type || 'adhoc',
        amount,
        taxable: data.taxable !== false,
        notes: data.notes || null,
        created_by: data.created_by || null,
      },
    });
  }, { isolationLevel: 'Serializable' }),

  removeBonus: async (db, bonusId, runId, companyId) => db.$transaction(async (tx) => {
    const run = await tx.payroll_runs.findFirst({ where: { id: runId, company_id: companyId } });
    if (!run) throw new Error('NOT_FOUND');
    if (!['draft', 'processed'].includes(run.status)) throw new Error('RUN_LOCKED');

    // Read ownership identifiers first, then validate the Employee before
    // loading or deleting any payroll-sensitive bonus fields.
    const bonus = await tx.payroll_bonuses.findFirst({
      where: { id: bonusId, payroll_run_id: runId },
      select: { id: true, company_id: true, employee_id: true },
    });
    if (!bonus || bonus.company_id !== companyId) throw new Error('NOT_FOUND');
    const employeeLock = await tx.$queryRaw`SELECT id FROM employees
      WHERE id = ${bonus.employee_id} AND company_id = ${companyId} AND deleted_at IS NULL
      FOR SHARE`;
    if (!employeeLock.length) throw new Error('NOT_FOUND');
    const employee = await tx.employees.findFirst({
      where: { id: bonus.employee_id, company_id: companyId, deleted_at: null },
      select: { id: true },
    });
    if (!employee) throw new Error('NOT_FOUND');
    const deleted = await tx.payroll_bonuses.deleteMany({
      where: { id: bonus.id, payroll_run_id: runId, company_id: companyId, employee_id: employee.id },
    });
    if (deleted.count !== 1) throw new Error('NOT_FOUND');
    return { deleted: true };
  }, { isolationLevel: 'Serializable' }),

  listSalaryStructures: async (db, companyId) => {
    const structures = await db.salary_structures.findMany({
      where:   { company_id: companyId, deleted_at: null },
      orderBy: { created_at: 'desc' },
    });
    const structureIds = structures.map((structure) => structure.id);
    const salaryCounts = structureIds.length
      ? await db.employee_salaries.groupBy({
          by: ['salary_structure_id'],
          where: {
            company_id: companyId,
            salary_structure_id: { in: structureIds },
            employee: { company_id: companyId },
          },
          _count: { _all: true },
        })
      : [];
    const countByStructure = new Map(salaryCounts.map((row) => [row.salary_structure_id, row._count._all]));
    return structures.map((structure) => ({
      ...structure,
      _count: { employee_salaries: countByStructure.get(structure.id) || 0 },
      components: payrollService._parseJSON(structure.components, []),
    }));
  },

  createSalaryStructure: async (db, companyId, data) => {
    if (!data.name?.trim()) throw new Error('NAME_REQUIRED');
    const components = validateSalaryComponents(data.components || []);
    return db.salary_structures.create({
      data: { company_id: companyId, name: data.name.trim(), components: JSON.stringify(components) },
    });
  },

  updateSalaryStructure: async (db, id, companyId, data) => db.$transaction(async (tx) => {
    // Serialize structure edits against concurrent employee salary assignment.
    const structureLock = await tx.$queryRaw`SELECT id FROM salary_structures
      WHERE id = ${id} AND company_id = ${companyId} AND deleted_at IS NULL
      FOR UPDATE`;
    if (!structureLock.length) throw new Error('NOT_FOUND');
    const s = await tx.salary_structures.findFirst({ where: { id, company_id: companyId, deleted_at: null } });
    if (!s) throw new Error('NOT_FOUND');
    const assignedCount = await tx.employee_salaries.count({
      where: { company_id: companyId, salary_structure_id: id, employee: { company_id: companyId } },
    });
    if (assignedCount > 0) throw new Error('STRUCTURE_IN_USE');
    const components = data.components === undefined ? s.components : JSON.stringify(validateSalaryComponents(data.components));
    const updated = await tx.salary_structures.updateMany({
      where: { id: s.id, company_id: companyId, deleted_at: null },
      data: { name: data.name?.trim() || s.name, components },
    });
    if (updated.count !== 1) throw new Error('NOT_FOUND');
    return tx.salary_structures.findFirst({ where: { id: s.id, company_id: companyId, deleted_at: null } });
  }),

  deleteSalaryStructure: async (db, id, companyId) => db.$transaction(async (tx) => {
    // Hold the parent row while checking assignments and soft-deleting it.
    const structureLock = await tx.$queryRaw`SELECT id FROM salary_structures
      WHERE id = ${id} AND company_id = ${companyId} AND deleted_at IS NULL
      FOR UPDATE`;
    if (!structureLock.length) throw new Error('NOT_FOUND');
    const s = await tx.salary_structures.findFirst({ where: { id, company_id: companyId, deleted_at: null } });
    if (!s) throw new Error('NOT_FOUND');
    const assignedCount = await tx.employee_salaries.count({
      where: { company_id: companyId, salary_structure_id: id, employee: { company_id: companyId } },
    });
    if (assignedCount > 0) throw new Error('STRUCTURE_IN_USE');
    const deleted = await tx.salary_structures.updateMany({
      where: { id: s.id, company_id: companyId, deleted_at: null },
      data: { deleted_at: new Date() },
    });
    if (deleted.count !== 1) throw new Error('NOT_FOUND');
    return { deleted: true };
  }),

  getEmployeeSalary: async (db, empId, companyId) => {
    const emp = await db.employees.findFirst({ where: { id: empId, company_id: companyId, deleted_at: null } });
    if (!emp) throw new Error('NOT_FOUND');

    const current = await db.employee_salaries.findFirst({
      where: { company_id: companyId, employee_id: empId, effective_to: null, salary_structure: { company_id: companyId, deleted_at: null } },
      orderBy: { effective_from: 'desc' },
      include: { salary_structure: true },
    });
    const history = await db.employee_salaries.findMany({
      where: { company_id: companyId, employee_id: empId, effective_to: { not: null }, salary_structure: { company_id: companyId, deleted_at: null } },
      orderBy: { effective_from: 'desc' },
      take:    5,
    });
    return { current, history };
  },

  setEmployeeSalary: async (db, companyId, data) => db.$transaction(async (tx) => {
    const employeeId = data.employee_id || data.employeeId;
    const salaryStructureId = data.salary_structure_id || data.salaryStructureId;
    const ctcAnnual = Number(data.ctc_annual ?? data.ctcAnnual);
    const effectiveFrom = new Date(data.effective_from || data.effectiveFrom);

    const emp = await tx.employees.findFirst({
      where: { id: employeeId, company_id: companyId, deleted_at: null },
      select: { id: true },
    });
    if (!emp) throw new Error('EMPLOYEE_NOT_FOUND');

    // Share-lock the selected structure so update/delete cannot pass their
    // unassigned check concurrently with this salary-row insertion.
    const structureLock = await tx.$queryRaw`SELECT id FROM salary_structures
      WHERE id = ${salaryStructureId} AND company_id = ${companyId} AND deleted_at IS NULL
      FOR SHARE`;
    if (!structureLock.length) throw new Error('SALARY_STRUCTURE_NOT_FOUND');
    const structure = await tx.salary_structures.findFirst({
      where: { id: salaryStructureId, company_id: companyId, deleted_at: null },
      select: { id: true, components: true },
    });
    if (!structure) throw new Error('SALARY_STRUCTURE_NOT_FOUND');

    if (!Number.isSafeInteger(ctcAnnual) || ctcAnnual <= 0 || Number.isNaN(effectiveFrom.getTime())) {
      throw new Error('INVALID_SALARY_INPUT');
    }

    const currentRows = await tx.employee_salaries.findMany({
      where: { company_id: companyId, employee_id: employeeId, effective_to: null },
      orderBy: { effective_from: 'desc' },
      select: {
        id: true,
        effective_from: true,
        employee: { select: { company_id: true, deleted_at: true } },
        salary_structure: { select: { company_id: true, deleted_at: true } },
      },
    });
    if (currentRows.length > 1) throw new Error('CURRENT_SALARY_STATE_INVALID');
    if (currentRows.some((row) =>
      row.employee?.company_id !== companyId
      || row.employee?.deleted_at !== null
      || row.salary_structure?.company_id !== companyId
      || row.salary_structure?.deleted_at !== null
    )) {
      throw new Error('SALARY_OWNERSHIP_CHANGED');
    }
    const current = currentRows[0] || null;
    const sameEffectiveDay = Boolean(current && new Date(current.effective_from).toISOString().slice(0, 10) === effectiveFrom.toISOString().slice(0, 10));
    if (current && new Date(current.effective_from) >= effectiveFrom && !sameEffectiveDay) {
      throw new Error('INVALID_EFFECTIVE_DATE');
    }

    const monthlyCtc = Math.round(ctcAnnual / 12);
    const components = payrollService._parseJSON(structure.components, []);
    const componentConfig = (code, field, fallback) => {
      const component = Array.isArray(components) ? components.find((item) => item?.code === code) : null;
      const value = component?.[field];
      return value == null ? fallback : Number(value);
    };
    const basicPercent = componentConfig('basic', 'value', 40);
    const hraPercent = componentConfig('hra', 'value', 50);
    const basic = data.basic != null ? Number(data.basic) : Math.round(monthlyCtc * basicPercent / 100);
    const hra = data.hra != null ? Number(data.hra) : Math.round(basic * hraPercent / 100);
    const da = data.da != null ? Number(data.da) : componentConfig('da', 'value', 0);
    const ta = data.ta != null ? Number(data.ta) : componentConfig('ta', 'value', 0);
    const pfEmployer = data.pf_employer != null ? Number(data.pf_employer) : payrollService._calcPF(basic, null);
    let grossMonthly = data.gross_monthly != null ? Number(data.gross_monthly) : monthlyCtc - pfEmployer;
    let esiEmployer = data.esi_employer != null
      ? Number(data.esi_employer)
      : (grossMonthly <= 2100000 ? Math.round(grossMonthly * 0.0325) : 0);
    if (data.gross_monthly == null) {
      for (let attempt = 0; attempt < 3; attempt++) {
        esiEmployer = grossMonthly <= 2100000 ? Math.round(grossMonthly * 0.0325) : 0;
        grossMonthly = monthlyCtc - pfEmployer - esiEmployer;
      }
    }
    const specialAllowance = data.special_allowance != null
      ? Number(data.special_allowance)
      : Math.max(0, grossMonthly - basic - hra - da - ta);
    const pfEmployee = data.pf_employee != null ? Number(data.pf_employee) : payrollService._calcPF(basic, null);
    const esiEmployee = data.esi_employee != null
      ? Number(data.esi_employee)
      : (grossMonthly <= 2100000 ? Math.round(grossMonthly * 0.0075) : 0);
    const ptMonthly = Number(data.pt_monthly || 0);
    const tdsMonthly = Number(data.tds_monthly || 0);
    const netMonthly = data.net_monthly != null
      ? Number(data.net_monthly)
      : Math.max(0, grossMonthly - pfEmployee - esiEmployee - ptMonthly - tdsMonthly);

    const amounts = [basic, hra, da, ta, specialAllowance, grossMonthly, pfEmployee, pfEmployer, esiEmployee, esiEmployer, ptMonthly, tdsMonthly, netMonthly];
    if (amounts.some((value) => !Number.isSafeInteger(value) || value < 0) || !Number.isFinite(basicPercent) || basicPercent < 0 || basicPercent > 100 || !Number.isFinite(hraPercent) || hraPercent < 0 || hraPercent > 100 || basic + hra + da + ta + specialAllowance !== grossMonthly) {
      throw new Error('INVALID_SALARY_INPUT');
    }

    const salaryData = {
      company_id: companyId,
      employee_id: employeeId,
      salary_structure_id: salaryStructureId,
      ctc_annual: ctcAnnual,
      basic,
      hra,
      da,
      ta,
      special_allowance: specialAllowance,
      gross_monthly: grossMonthly,
      pf_employee: pfEmployee,
      pf_employer: pfEmployer,
      esi_employee: esiEmployee,
      esi_employer: esiEmployer,
      pt_monthly: ptMonthly,
      tds_monthly: tdsMonthly,
      net_monthly: netMonthly,
      effective_from: sameEffectiveDay ? current.effective_from : effectiveFrom,
      effective_to: null,
    };

    if (sameEffectiveDay) {
      const updated = await tx.employee_salaries.updateMany({
        where: {
          id: current.id,
          company_id: companyId,
          employee_id: employeeId,
          salary_structure_id: salaryStructureId,
          employee: { company_id: companyId, deleted_at: null },
          salary_structure: { company_id: companyId, deleted_at: null },
        },
        data: salaryData,
      });
      if (updated.count !== 1) throw new Error('SALARY_OWNERSHIP_CHANGED');
      return tx.employee_salaries.findFirst({
        where: {
          id: current.id,
          employee_id: employeeId,
          salary_structure_id: salaryStructureId,
          employee: { company_id: companyId, deleted_at: null },
          salary_structure: { company_id: companyId, deleted_at: null },
        },
      });
    }

    if (current) {
      const closed = await tx.employee_salaries.updateMany({
        where: {
          id: current.id,
          company_id: companyId,
          employee_id: employeeId,
          effective_to: null,
          employee: { company_id: companyId, deleted_at: null },
          salary_structure: { company_id: companyId, deleted_at: null },
        },
        data: { effective_to: effectiveFrom },
      });
      if (closed.count !== 1) throw new Error('SALARY_OWNERSHIP_CHANGED');
    }

    return tx.employee_salaries.create({ data: salaryData });
  }),

  monthlyReport: async (db, companyId, month, year) => {
    const run = await db.payroll_runs.findFirst({
      where: { company_id: companyId, month: parseInt(month), year: parseInt(year) },
    });
    if (!run) throw new Error('NOT_FOUND');

    const payslips = await db.payslips.findMany({
      where:   { company_id: companyId, payroll_run_id: run.id, employee: { company_id: companyId, deleted_at: null } },
      include: {
        employee: { select: { first_name: true, last_name: true, employee_code: true, department: { select: { name: true, company_id: true } } } },
      },
      orderBy: { employee: { employee_code: 'asc' } },
    });

    return {
      run,
      payslips: payslips.map((payslip) => ({
        ...payslip,
        employee: sanitizeEmployeeOrgReferences(payslip.employee, companyId),
      })),
    };
  },

  bankTransferReport: async (db, companyId, month, year) => {
    const run = await db.payroll_runs.findFirst({
      where: { company_id: companyId, month: parseInt(month), year: parseInt(year) },
    });
    if (!run) throw new Error('NOT_FOUND');

    const payslips = await db.payslips.findMany({
      where:   { company_id: companyId, payroll_run_id: run.id, employee: { company_id: companyId, deleted_at: null } },
      include: {
        employee: {
          select: {
            first_name: true, last_name: true, employee_code: true,
            bank_accounts: { where: { is_primary: true, deleted_at: null }, select: { bank_name: true, ifsc_code: true, account_number: true }, take: 1 },
          },
        },
      },
    });

    const bankTransferRows = payslips.map((payslip) => ({
      ...payslip,
      employee: {
        ...payslip.employee,
        bank_accounts: (payslip.employee?.bank_accounts || []).map((account) => ({
          ...account,
          account_number: decrypt(account.account_number),
        })),
      },
    }));
    return { run, payslips: bankTransferRows };
  },

  pfStatement: async (db, companyId, month, year) => {
    const run = await db.payroll_runs.findFirst({
      where: { company_id: companyId, month: parseInt(month), year: parseInt(year) },
    });
    if (!run) throw new Error('NOT_FOUND');

    const payslips = await db.payslips.findMany({
      where:   { company_id: companyId, payroll_run_id: run.id, pf_employee: { gt: 0 }, employee: { company_id: companyId, deleted_at: null } },
      include: {
        employee: {
          select: { first_name: true, last_name: true, employee_code: true, uan_number: true },
        },
      },
    });

    const reportPayslips = payslips.map((payslip) => ({
      ...payslip,
      employee: {
        ...payslip.employee,
        uan_number: payslip.employee?.uan_number
          ? (decrypt(payslip.employee.uan_number) || payslip.employee.uan_number)
          : null,
      },
    }));
    return {
      run,
      payslips: reportPayslips,
      totalEmployee: payslips.reduce((s, p) => s + p.pf_employee, 0),
      totalEmployer: payslips.reduce((s, p) => s + p.pf_employer, 0),
    };
  },

  esiStatement: async (db, companyId, month, year) => {
    const run = await db.payroll_runs.findFirst({
      where: { company_id: companyId, month: parseInt(month), year: parseInt(year) },
    });
    if (!run) throw new Error('NOT_FOUND');

    const payslips = await db.payslips.findMany({
      where:   { company_id: companyId, payroll_run_id: run.id, esi_employee: { gt: 0 }, employee: { company_id: companyId, deleted_at: null } },
      include: {
        employee: {
          select: { first_name: true, last_name: true, employee_code: true, esi_ip_number: true },
        },
      },
    });

    const reportPayslips = payslips.map((payslip) => ({
      ...payslip,
      employee: {
        ...payslip.employee,
        esi_ip_number: payslip.employee?.esi_ip_number
          ? (decrypt(payslip.employee.esi_ip_number) || payslip.employee.esi_ip_number)
          : null,
      },
    }));
    return {
      run,
      payslips: reportPayslips,
      totalEmployee: payslips.reduce((s, p) => s + p.esi_employee, 0),
      totalEmployer: payslips.reduce((s, p) => s + p.esi_employer, 0),
    };
  },

  _getWorkingDays: async (db, companyId, month, year, daysInMonth) => {
    const startDate = new Date(year, month - 1, 1);
    const endDate   = new Date(year, month - 1, daysInMonth);

    const holidays = await db.holidays.findMany({
      where: { company_id: companyId, date: { gte: startDate, lte: endDate }, deleted_at: null },
    });
    const holidayDates = new Set(holidays.map(h => h.date.toISOString().slice(0, 10)));

    let workingDays = 0;
    for (let d = 1; d <= daysInMonth; d++) {
      const date  = new Date(year, month - 1, d);
      const dow   = date.getDay();
      const dateStr = date.toISOString().slice(0, 10);
      if (dow !== 0 && dow !== 6 && !holidayDates.has(dateStr)) workingDays++;
    }
    return workingDays || 26;
  },

  _calcPF: (basic, override) => {
    if (override != null) return override;
    const pfWage = Math.min(basic, 1500000); 
    return Math.round(pfWage * 0.12);
  },

  _calcESI: (gross, override) => {
    if (override != null) return override;
    if (gross > 2100000) return 0; 
    return Math.round(gross * 0.0075);
  },

  _parseJSON: (val, fallback) => {
    if (!val) return fallback;
    try { return JSON.parse(val); } catch { return fallback; }
  },
};

module.exports = payrollService;

