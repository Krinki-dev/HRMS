'use strict';

const EXIT_CHECKLIST = [
  'Asset Return',
  'IT Access Revocation',
  'Knowledge Transfer / Handover',
  'ID Card / Access Card Return',
  'Pending Dues / Reimbursements Clearance',
  'Full & Final Settlement',
];

const TRANSFER_TYPES = new Set(['transfer', 'promotion', 'both']);
const SEPARATION_TYPES = new Set(['resignation', 'termination', 'retirement', 'absconding']);
const NOTICE_STATES = new Set(['full', 'short', 'waived']);

function validDate(value, field) {
  const date = value instanceof Date ? value : new Date(value);
  if (!value || Number.isNaN(date.getTime())) throw new Error(`INVALID_${field.toUpperCase()}`);
  return date;
}

async function audit(tx, { companyId, userId, ip, action, recordId, oldValues, newValues }) {
  await tx.audit_logs.create({
    data: {
      company_id: companyId,
      user_id: userId || null,
      module: 'employees',
      action,
      record_id: recordId,
      record_type: 'employee_lifecycle',
      old_values: oldValues ? JSON.stringify(oldValues) : null,
      new_values: newValues ? JSON.stringify(newValues) : null,
      ip_address: ip || null,
    },
  });
}

async function getActiveEmployee(tx, companyId, employeeId) {
  if (!companyId || !employeeId || typeof tx?.$queryRaw !== 'function') throw new Error('NOT_FOUND');
  const ownedRows = await tx.$queryRaw`
    SELECT id
    FROM employees
    WHERE id = ${employeeId}
      AND company_id = ${companyId}
      AND deleted_at IS NULL
    FOR SHARE
  `;
  if (!Array.isArray(ownedRows) || ownedRows.length !== 1) throw new Error('NOT_FOUND');
  const employee = await tx.employees.findFirst({
    where: { id: employeeId, company_id: companyId, deleted_at: null },
  });
  if (!employee) throw new Error('NOT_FOUND');
  return employee;
}

async function validateCompanyActor(tx, companyId, userId) {
  if (!userId) return;
  const actor = await tx.users.findFirst({
    where: { id: userId, company_id: companyId, is_active: true, deleted_at: null },
    select: { id: true },
  });
  if (!actor) throw new Error('NOT_FOUND');
}

async function validateReference(tx, model, id, companyId, label) {
  if (!id) return;
  const row = await tx[model].findFirst({
    where: { id, company_id: companyId, deleted_at: null, is_active: true },
    select: { id: true },
  });
  if (!row) throw new Error(`INVALID_${label.toUpperCase()}`);
}

const lifecycleService = {
  async confirmProbation(db, companyId, employeeId, actor = {}) {
    return db.$transaction(async (tx) => {
      await validateCompanyActor(tx, companyId, actor.userId);
      const employee = await getActiveEmployee(tx, companyId, employeeId);
      if (employee.status !== 'probation') throw new Error('EMPLOYEE_NOT_ON_PROBATION');
      const confirmedAt = actor.confirmationDate ? validDate(actor.confirmationDate, 'confirmation_date') : new Date();
      if (confirmedAt.getTime() > Date.now()) throw new Error('CONFIRMATION_DATE_IN_FUTURE');
      const changed = await tx.employees.updateMany({
        where: { id: employee.id, company_id: companyId, deleted_at: null, status: 'probation' },
        data: { status: 'active', confirmation_date: confirmedAt },
      });
      if (changed.count !== 1) throw new Error('NOT_FOUND');
      const updated = await tx.employees.findFirst({
        where: { id: employee.id, company_id: companyId, deleted_at: null },
      });
      if (!updated) throw new Error('NOT_FOUND');
      await audit(tx, {
        companyId, userId: actor.userId, ip: actor.ip,
        action: 'confirm_probation', recordId: employeeId,
        oldValues: { status: employee.status, confirmation_date: employee.confirmation_date },
        newValues: { status: updated.status, confirmation_date: updated.confirmation_date },
      });
      return { employeeId, status: updated.status, confirmationDate: updated.confirmation_date };
    });
  },

  async transferEmployee(db, companyId, employeeId, input, actor = {}) {
    return db.$transaction(async (tx) => {
      await validateCompanyActor(tx, companyId, actor.userId);
      const employee = await getActiveEmployee(tx, companyId, employeeId);
      if (!['active', 'probation'].includes(employee.status)) throw new Error('EMPLOYEE_NOT_ELIGIBLE_FOR_TRANSFER');
      const type = String(input.type || '').toLowerCase();
      if (!TRANSFER_TYPES.has(type)) throw new Error('INVALID_TRANSFER_TYPE');
      const effectiveDate = validDate(input.effectiveDate, 'effective_date');
      if (effectiveDate.getTime() > Date.now()) throw new Error('FUTURE_EFFECTIVE_DATE_NOT_SUPPORTED');

      const optionalId = (value, current) => value === '' ? null : (value ?? current);
      const next = {
        department_id: optionalId(input.departmentId, employee.department_id),
        branch_id: optionalId(input.branchId, employee.branch_id),
        designation_id: optionalId(input.designationId, employee.designation_id),
        reporting_to: optionalId(input.managerId, employee.reporting_to),
      };
      if (next.reporting_to === employeeId) throw new Error('EMPLOYEE_CANNOT_REPORT_TO_SELF');
      await Promise.all([
        validateReference(tx, 'departments', next.department_id, companyId, 'department'),
        validateReference(tx, 'branches', next.branch_id, companyId, 'branch'),
        validateReference(tx, 'designations', next.designation_id, companyId, 'designation'),
      ]);
      if (next.reporting_to) {
        const manager = await tx.employees.findFirst({
          where: { id: next.reporting_to, company_id: companyId, deleted_at: null, status: { in: ['active', 'probation'] } },
          select: { id: true },
        });
        if (!manager) throw new Error('INVALID_MANAGER');
      }

      const salaryInput = input.salaryRevision;
      let salaryRevision = null;
      if (salaryInput) {
        if (type === 'transfer') throw new Error('SALARY_REVISION_REQUIRES_PROMOTION');
        if (effectiveDate.getUTCDate() !== 1) throw new Error('SALARY_REVISION_MUST_START_MONTH');
        const salaryStructure = await tx.salary_structures.findFirst({
          where: {
            id: salaryInput.salaryStructureId,
            company_id: companyId,
            deleted_at: null,
          },
          select: { id: true },
        });
        if (!salaryStructure) throw new Error('INVALID_SALARY_STRUCTURE');

        const payrollRun = await tx.payroll_runs.findFirst({
          where: {
            company_id: companyId,
            OR: [
              { year: { gt: effectiveDate.getUTCFullYear() } },
              {
                year: effectiveDate.getUTCFullYear(),
                month: { gte: effectiveDate.getUTCMonth() + 1 },
              },
            ],
          },
          select: { id: true, status: true },
        });
        if (payrollRun) throw new Error('PAYROLL_RUN_EXISTS_FOR_REVISION_MONTH');

        const currentSalaryRows = await tx.employee_salaries.findMany({
          where: {
            company_id: companyId,
            employee_id: employeeId,
            effective_to: null,
            employee: { company_id: companyId, deleted_at: null },
          },
          orderBy: { effective_from: 'desc' },
          include: { salary_structure: { select: { company_id: true, deleted_at: true } } },
        });
        if (!currentSalaryRows.length) throw new Error('CURRENT_SALARY_NOT_FOUND');
        if (currentSalaryRows.length !== 1) throw new Error('CURRENT_SALARY_STATE_INVALID');
        // Do not filter a corrupted foreign/deleted structure link out of the lookup.
        const currentSalary = currentSalaryRows[0];
        if (currentSalary.salary_structure?.company_id !== companyId || currentSalary.salary_structure?.deleted_at !== null) {
          throw new Error('INVALID_CURRENT_SALARY_OWNERSHIP');
        }
        if (effectiveDate <= currentSalary.effective_from) throw new Error('INVALID_EFFECTIVE_DATE');

        const integerAmount = (value, field, required = false) => {
          if ((value === undefined || value === null || value === '') && !required) return 0;
          const amount = Number(value);
          if (!Number.isSafeInteger(amount) || amount < 0 || amount > 2147483647 || (required && amount === 0)) {
            throw new Error('INVALID_SALARY_REVISION_AMOUNT');
          }
          return amount;
        };
        const salaryAmounts = {
          ctc_annual: integerAmount(salaryInput.ctcAnnual, 'ctcAnnual', true),
          basic: integerAmount(salaryInput.basic, 'basic', true),
          hra: integerAmount(salaryInput.hra, 'hra'),
          da: integerAmount(salaryInput.da, 'da'),
          ta: integerAmount(salaryInput.ta, 'ta'),
          special_allowance: integerAmount(salaryInput.specialAllowance, 'specialAllowance'),
          gross_monthly: integerAmount(salaryInput.grossMonthly, 'grossMonthly', true),
          pf_employee: integerAmount(salaryInput.pfEmployee, 'pfEmployee'),
          pf_employer: integerAmount(salaryInput.pfEmployer, 'pfEmployer'),
          esi_employee: integerAmount(salaryInput.esiEmployee, 'esiEmployee'),
          esi_employer: integerAmount(salaryInput.esiEmployer, 'esiEmployer'),
          pt_monthly: integerAmount(salaryInput.ptMonthly, 'ptMonthly'),
          tds_monthly: integerAmount(salaryInput.tdsMonthly, 'tdsMonthly'),
          net_monthly: integerAmount(salaryInput.netMonthly, 'netMonthly', true),
        };
        const closedCurrentSalary = await tx.employee_salaries.updateMany({
          where: {
            company_id: companyId,
            employee_id: employeeId,
            effective_to: null,
            employee: { company_id: companyId, deleted_at: null },
            salary_structure: { company_id: companyId, deleted_at: null },
          },
          data: { effective_to: effectiveDate },
        });
        if (closedCurrentSalary.count !== 1) throw new Error('CURRENT_SALARY_NOT_FOUND');
        salaryRevision = await tx.employee_salaries.create({
          data: {
            company_id: companyId,
            employee_id: employeeId,
            salary_structure_id: salaryStructure.id,
            ...salaryAmounts,
            effective_from: effectiveDate,
            effective_to: null,
          },
        });
      }

      const changed = Object.keys(next).some((key) => next[key] !== employee[key]);
      if (!changed && !salaryRevision) throw new Error('NO_TRANSFER_CHANGES');
      const history = await tx.employee_transfers.create({
        data: {
          employee_id: employeeId,
          type,
          from_department: employee.department_id,
          to_department: next.department_id,
          from_branch: employee.branch_id,
          to_branch: next.branch_id,
          from_designation: employee.designation_id,
          to_designation: next.designation_id,
          from_manager: employee.reporting_to,
          to_manager: next.reporting_to,
          effective_date: effectiveDate,
          reason: input.reason?.trim() || null,
          letter_url: input.letterUrl || null,
          created_by: actor.userId || null,
        },
      });
      const employeeUpdate = await tx.employees.updateMany({
        where: { id: employeeId, company_id: companyId, deleted_at: null },
        data: next,
      });
      if (employeeUpdate.count !== 1) throw new Error('NOT_FOUND');
      await audit(tx, {
        companyId, userId: actor.userId, ip: actor.ip,
        action: 'employee_transfer', recordId: employeeId,
        oldValues: {
          departmentId: employee.department_id, branchId: employee.branch_id,
          designationId: employee.designation_id, managerId: employee.reporting_to,
        },
        newValues: {
          ...next, transferId: history.id, type, effectiveDate,
          ...(salaryRevision ? { salaryRevisionId: salaryRevision.id, salaryRevisionEffectiveFrom: salaryRevision.effective_from } : {}),
        },
      });
      return { ...history, salaryRevision };
    }, { isolationLevel: 'Serializable' });
  },

  async listTransfers(db, companyId, employeeId) {
    return db.$transaction(async (tx) => {
      await getActiveEmployee(tx, companyId, employeeId);
      return tx.employee_transfers.findMany({
        where: { employee_id: employeeId },
        orderBy: { effective_date: 'desc' },
      });
    });
  },

  async initiateExit(db, companyId, employeeId, input, actor = {}) {
    return db.$transaction(async (tx) => {
      await validateCompanyActor(tx, companyId, actor.userId);
      const employee = await getActiveEmployee(tx, companyId, employeeId);
      if (!['active', 'probation', 'notice'].includes(employee.status)) throw new Error('EMPLOYEE_NOT_ELIGIBLE_FOR_EXIT');
      const separationType = String(input.separationType || '').toLowerCase();
      if (!SEPARATION_TYPES.has(separationType)) throw new Error('INVALID_SEPARATION_TYPE');
      const lastWorkingDate = validDate(input.lastWorkingDate, 'last_working_date');
      const noticePeriodDays = Number(input.noticePeriodDays || 0);
      if (!Number.isInteger(noticePeriodDays) || noticePeriodDays < 0 || noticePeriodDays > 365) throw new Error('INVALID_NOTICE_PERIOD_DAYS');
      const noticeServed = String(input.noticeServed || 'full').toLowerCase();
      if (!NOTICE_STATES.has(noticeServed)) throw new Error('INVALID_NOTICE_SERVED');
      const existing = await tx.employee_exits.findFirst({
        where: { employee_id: employeeId, status: { not: 'completed' } },
        select: { id: true },
      });
      if (existing) throw new Error('ACTIVE_EXIT_ALREADY_EXISTS');

      const exit = await tx.employee_exits.create({
        data: {
          employee_id: employeeId,
          separation_type: separationType,
          last_working_date: lastWorkingDate,
          notice_period_days: noticePeriodDays,
          notice_served: noticeServed,
          reason: input.reason?.trim() || null,
          exit_interview_date: input.exitInterviewDate ? validDate(input.exitInterviewDate, 'exit_interview_date') : null,
          status: 'initiated',
          created_by: actor.userId || null,
        },
      });
      await tx.exit_checklist_items.createMany({
        data: EXIT_CHECKLIST.map((item_name) => ({ exit_id: exit.id, item_name, completed: false })),
      });
      const employeeUpdate = await tx.employees.updateMany({
        where: { id: employeeId, company_id: companyId, deleted_at: null },
        data: { status: 'notice' },
      });
      if (employeeUpdate.count !== 1) throw new Error('NOT_FOUND');
      await audit(tx, {
        companyId, userId: actor.userId, ip: actor.ip,
        action: 'employee_exit_initiated', recordId: employeeId,
        oldValues: { status: employee.status },
        newValues: { exitId: exit.id, status: 'notice', separationType, lastWorkingDate },
      });
      return { ...exit, checklist: EXIT_CHECKLIST.map((item_name) => ({ item_name, completed: false })) };
    });
  },

  async recordFnFSettlement(db, companyId, employeeId, exitId, input, actor = {}) {
    return db.$transaction(async (tx) => {
      await validateCompanyActor(tx, companyId, actor.userId);
      await getActiveEmployee(tx, companyId, employeeId);
      const exit = await tx.employee_exits.findFirst({
        where: { id: exitId, employee_id: employeeId, status: { not: 'completed' } },
        select: { id: true },
      });
      if (!exit) throw new Error('EXIT_NOT_FOUND');
      const fields = ['salaryDays', 'salaryAmount', 'leaveEncashment', 'gratuity', 'reimbursements', 'noticeRecovery', 'loanRecovery'];
      const amounts = {};
      for (const field of fields) {
        const value = input[field] == null || input[field] === '' ? 0 : Number(input[field]);
        if (!Number.isSafeInteger(value) || value < 0 || value > 2147483647) throw new Error('INVALID_FNF_AMOUNT');
        if (field === 'salaryDays' && value > 31) throw new Error('INVALID_FNF_AMOUNT');
        amounts[field] = value;
      }
      const existing = await tx.fnf_settlements.findFirst({
        where: { company_id: companyId, employee_id: employeeId, exit_id: exitId },
        select: { id: true },
      });
      if (existing) throw new Error('FNF_SETTLEMENT_ALREADY_EXISTS');
      const totalPayable = amounts.salaryAmount + amounts.leaveEncashment + amounts.gratuity + amounts.reimbursements - amounts.noticeRecovery - amounts.loanRecovery;
      if (!Number.isSafeInteger(totalPayable) || totalPayable < -2147483648 || totalPayable > 2147483647) throw new Error('INVALID_FNF_AMOUNT');
      const settlement = await tx.fnf_settlements.create({
        data: {
          company_id: companyId,
          employee_id: employeeId,
          exit_id: exitId,
          salary_days: amounts.salaryDays,
          salary_amount: amounts.salaryAmount,
          leave_encashment: amounts.leaveEncashment,
          gratuity: amounts.gratuity,
          reimbursements: amounts.reimbursements,
          notice_recovery: amounts.noticeRecovery,
          loan_recovery: amounts.loanRecovery,
          total_payable: totalPayable,
          processed_by: actor.userId || null,
          processed_at: new Date(),
        },
      });
      await audit(tx, {
        companyId, userId: actor.userId, ip: actor.ip,
        action: 'employee_fnf_settlement_recorded', recordId: employeeId,
        newValues: { exitId, settlementId: settlement.id, ...amounts, totalPayable },
      });
      return settlement;
    });
  },

  async getExit(db, companyId, employeeId) {
    return db.$transaction(async (tx) => {
      await getActiveEmployee(tx, companyId, employeeId);
      const exit = await tx.employee_exits.findFirst({
        where: { employee_id: employeeId },
        orderBy: { created_at: 'desc' },
        include: { checklist_items: true },
      });
      if (!exit) return null;
      const fnfSettlement = await tx.fnf_settlements.findFirst({
        where: { company_id: companyId, employee_id: employeeId, exit_id: exit.id },
      });
      return { ...exit, fnfSettlement };
    });
  },

  async updateExitChecklistItem(db, companyId, employeeId, exitId, itemId, input, actor = {}) {
    return db.$transaction(async (tx) => {
      await validateCompanyActor(tx, companyId, actor.userId);
      await getActiveEmployee(tx, companyId, employeeId);
      const exit = await tx.employee_exits.findFirst({
        where: { id: exitId, employee_id: employeeId, status: { not: 'completed' } },
        select: { id: true },
      });
      if (!exit) throw new Error('EXIT_NOT_FOUND');
      const item = await tx.exit_checklist_items.findFirst({
        where: { id: itemId, exit_id: exitId },
      });
      if (!item) throw new Error('EXIT_CHECKLIST_ITEM_NOT_FOUND');
      const completed = Boolean(input.completed);
      if (completed && item.item_name === 'Full & Final Settlement') {
        const settlement = await tx.fnf_settlements.findFirst({
          where: { company_id: companyId, employee_id: employeeId, exit_id: exitId },
          select: { id: true },
        });
        if (!settlement) throw new Error('FNF_SETTLEMENT_REQUIRED');
      }
      const updated = await tx.exit_checklist_items.update({
        where: { id: itemId },
        data: {
          completed,
          completed_by: completed ? (actor.userId || null) : null,
          completed_at: completed ? new Date() : null,
          notes: input.notes?.trim() || null,
        },
      });
      const pending = await tx.exit_checklist_items.count({
        where: { exit_id: exitId, completed: false },
      });
      if (pending === 0) {
        await tx.employee_exits.update({ where: { id: exitId }, data: { status: 'completed' } });
        const completedExit = await tx.employee_exits.findFirst({
          where: { id: exitId, employee_id: employeeId },
          select: { last_working_date: true },
        });
        if (!completedExit) throw new Error('EXIT_NOT_FOUND');
        const terminatedEmployee = await tx.employees.updateMany({
          where: { id: employeeId, company_id: companyId, deleted_at: null },
          data: { status: 'terminated', date_of_leaving: completedExit.last_working_date },
        });
        if (terminatedEmployee.count !== 1) throw new Error('NOT_FOUND');
        await tx.users.updateMany({
          where: { employee_id: employeeId, company_id: companyId, deleted_at: null },
          data: { is_active: false },
        });
      }
      await audit(tx, {
        companyId, userId: actor.userId, ip: actor.ip,
        action: 'employee_exit_checklist_updated', recordId: employeeId,
        newValues: { exitId, itemId, completed, pendingItems: pending, exitCompleted: pending === 0 },
      });
      return { item: updated, pendingItems: pending, exitCompleted: pending === 0 };
    });
  },
};

module.exports = { lifecycleService, EXIT_CHECKLIST };
