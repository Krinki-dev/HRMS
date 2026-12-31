'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { lifecycleService } = require('../modules/employees/employees.lifecycle.service');

function dbFactory({ employee = {}, refs = {}, existingExit = null, pending = 1, currentSalary = { id: 'salary-old', effective_from: new Date('2026-01-01'), salary_structure: { company_id: 'c1', deleted_at: null } }, salaryStructure = true, payrollRun = null } = {}) {
  const calls = { employeeUpdates: [], transferCreates: [], exitCreates: [], checklistCreates: [], userUpdates: [], audits: [], fnfCreates: [], salaryUpdates: [], salaryCreates: [] };
  const tx = {
    $queryRaw: async (strings, ...values) => employee?.id === values[0] ? [{ id: employee.id }] : [],
    employees: {
      findFirst: async () => ({ ...employee, ...(calls.employeeUpdates[calls.employeeUpdates.length - 1] || {}) }),
      updateMany: async ({ data }) => { calls.employeeUpdates.push(data); return { count: 1 }; },
    },
    departments: { findFirst: async ({ where }) => refs[where.id] ? { id: where.id } : null },
    branches: { findFirst: async ({ where }) => refs[where.id] ? { id: where.id } : null },
    designations: { findFirst: async ({ where }) => refs[where.id] ? { id: where.id } : null },
    employee_transfers: {
      create: async ({ data }) => { calls.transferCreates.push(data); return { id: 'transfer-1', ...data }; },
      findMany: async () => [],
    },
    salary_structures: { findFirst: async () => salaryStructure ? { id: 'structure-1' } : null },
    payroll_runs: { findFirst: async () => payrollRun },
    employee_salaries: {
      findMany: async () => currentSalary ? [currentSalary] : [],
      findFirst: async () => currentSalary,
      updateMany: async (args) => { calls.salaryUpdates.push(args); return { count: 1 }; },
      create: async ({ data }) => { calls.salaryCreates.push(data); return { id: 'salary-new', ...data }; },
    },
    employee_exits: {
      findFirst: async ({ where }) => where.id ? { id: where.id, last_working_date: new Date('2027-01-31') } : existingExit,
      create: async ({ data }) => { calls.exitCreates.push(data); return { id: 'exit-1', ...data }; },
      update: async () => ({}),
    },
    exit_checklist_items: {
      createMany: async ({ data }) => { calls.checklistCreates.push(data); },
      findFirst: async () => ({ id: 'item-1' }),
      update: async ({ data }) => ({ id: 'item-1', ...data }),
      count: async () => pending,
    },
    users: { updateMany: async (args) => { calls.userUpdates.push(args); } },
    fnf_settlements: { findFirst: async () => null, create: async ({ data }) => { calls.fnfCreates.push(data); return { id: 'fnf-1', ...data }; } },
    audit_logs: { create: async ({ data }) => { calls.audits.push(data); } },
  };
  return { calls, ...tx, $transaction: async (fn) => fn(tx) };
}

test('probation confirmation is company-scoped and audited', async () => {
  const db = dbFactory({ employee: { id: 'e1', status: 'probation', confirmation_date: null } });
  const result = await lifecycleService.confirmProbation(db, 'c1', 'e1', { userId: 'u1' });
  assert.equal(result.status, 'active');
  assert.equal(db.calls.employeeUpdates[0].status, 'active');
  assert.equal(db.calls.audits[0].action, 'confirm_probation');
});

test('probation confirmation rejects employees outside the company without writes', async () => {
  const db = dbFactory({ employee: null });
  await assert.rejects(lifecycleService.confirmProbation(db, 'c1', 'foreign', {}), { message: 'NOT_FOUND' });
  assert.equal(db.calls.employeeUpdates.length, 0);
});

test('transfer rejects a foreign department before creating history or changing employee', async () => {
  const db = dbFactory({ employee: { id: 'e1', status: 'active', department_id: 'd1', branch_id: 'b1', designation_id: 'g1', reporting_to: null } });
  await assert.rejects(lifecycleService.transferEmployee(db, 'c1', 'e1', {
    type: 'transfer', departmentId: 'foreign-dept', effectiveDate: '2026-12-01',
  }), { message: 'INVALID_DEPARTMENT' });
  assert.equal(db.calls.transferCreates.length, 0);
  assert.equal(db.calls.employeeUpdates.length, 0);
});

test('transfer records before/after state and updates only validated same-company references', async () => {
  const db = dbFactory({
    employee: { id: 'e1', status: 'active', department_id: 'd1', branch_id: 'b1', designation_id: 'g1', reporting_to: null },
    refs: { d2: true, b2: true, g2: true },
  });
  const result = await lifecycleService.transferEmployee(db, 'c1', 'e1', {
    type: 'both', departmentId: 'd2', branchId: 'b2', designationId: 'g2',
    effectiveDate: '2026-12-01', reason: 'Organization change',
  }, { userId: 'u1' });
  assert.equal(result.id, 'transfer-1');
  assert.equal(db.calls.employeeUpdates[0].department_id, 'd2');
  assert.equal(db.calls.transferCreates[0].from_department, 'd1');
  assert.equal(db.calls.transferCreates[0].to_department, 'd2');
  assert.equal(db.calls.audits[0].action, 'employee_transfer');
});

test('promotion salary revision updates history atomically with promotion and audit', async () => {
  const db = dbFactory({
    employee: { id: 'e1', status: 'active', department_id: 'd1', branch_id: 'b1', designation_id: 'g1', reporting_to: null },
    refs: { d1: true, b1: true, g1: true, g2: true },
  });
  const result = await lifecycleService.transferEmployee(db, 'c1', 'e1', {
    type: 'promotion', designationId: 'g2', effectiveDate: '2026-12-01',
    salaryRevision: {
      salaryStructureId: 'structure-1', ctcAnnual: 900000, basic: 30000, hra: 12000,
      grossMonthly: 60000, netMonthly: 54000, pfEmployee: 1800,
    },
  }, { userId: 'u1' });
  assert.equal(result.salaryRevision.id, 'salary-new');
  assert.equal(db.calls.salaryUpdates[0].data.effective_to.toISOString(), '2026-12-01T00:00:00.000Z');
  assert.equal(db.calls.salaryCreates[0].effective_from.toISOString(), '2026-12-01T00:00:00.000Z');
  assert.equal(db.calls.salaryCreates[0].ctc_annual, 900000);
  assert.equal(db.calls.transferCreates.length, 1);
  assert.equal(db.calls.audits[0].new_values.includes('salaryRevisionId'), true);
});

test('promotion salary revision rejects a current salary linked to another company structure', async () => {
  const db = dbFactory({
    employee: { id: 'e1', status: 'active', department_id: 'd1', branch_id: 'b1', designation_id: 'g1', reporting_to: null },
    refs: { d1: true, b1: true, g1: true, g2: true },
    currentSalary: {
      id: 'salary-old',
      effective_from: new Date('2026-01-01'),
      salary_structure: { company_id: 'company-b', deleted_at: null },
    },
  });
  await assert.rejects(lifecycleService.transferEmployee(db, 'c1', 'e1', {
    type: 'promotion', designationId: 'g2', effectiveDate: '2026-12-01',
    salaryRevision: { salaryStructureId: 'structure-1', ctcAnnual: 900000, basic: 30000, grossMonthly: 60000, netMonthly: 54000 },
  }), { message: 'INVALID_CURRENT_SALARY_OWNERSHIP' });
  assert.equal(db.calls.salaryUpdates.length, 0);
  assert.equal(db.calls.salaryCreates.length, 0);
  assert.equal(db.calls.transferCreates.length, 0);
});

test('promotion salary revision rejects a salary structure from outside the company', async () => {
  const db = dbFactory({
    employee: { id: 'e1', status: 'active', department_id: 'd1', branch_id: 'b1', designation_id: 'g1', reporting_to: null },
    refs: { d1: true, b1: true, g1: true, g2: true },
    salaryStructure: false,
  });
  await assert.rejects(lifecycleService.transferEmployee(db, 'c1', 'e1', {
    type: 'promotion', designationId: 'g2', effectiveDate: '2026-12-01',
    salaryRevision: { salaryStructureId: 'foreign-structure', ctcAnnual: 900000, basic: 30000, grossMonthly: 60000, netMonthly: 54000 },
  }), { message: 'INVALID_SALARY_STRUCTURE' });
  assert.equal(db.calls.salaryUpdates.length, 0);
  assert.equal(db.calls.salaryCreates.length, 0);
  assert.equal(db.calls.transferCreates.length, 0);
});

test('promotion salary revision rejects a month with an existing payroll run', async () => {
  const db = dbFactory({
    employee: { id: 'e1', status: 'active', department_id: 'd1', branch_id: 'b1', designation_id: 'g1', reporting_to: null },
    refs: { d1: true, b1: true, g1: true, g2: true },
    payrollRun: { id: 'run-1', status: 'draft' },
  });
  await assert.rejects(lifecycleService.transferEmployee(db, 'c1', 'e1', {
    type: 'promotion', designationId: 'g2', effectiveDate: '2026-12-01',
    salaryRevision: { salaryStructureId: 'structure-1', ctcAnnual: 900000, basic: 30000, grossMonthly: 60000, netMonthly: 54000 },
  }), { message: 'PAYROLL_RUN_EXISTS_FOR_REVISION_MONTH' });
  assert.equal(db.calls.salaryUpdates.length, 0);
  assert.equal(db.calls.salaryCreates.length, 0);
  assert.equal(db.calls.transferCreates.length, 0);
});

test('promotion salary revision rejects mid-month effective dates', async () => {
  const db = dbFactory({
    employee: { id: 'e1', status: 'active', department_id: 'd1', branch_id: 'b1', designation_id: 'g1', reporting_to: null },
    refs: { d1: true, b1: true, g1: true, g2: true },
  });
  await assert.rejects(lifecycleService.transferEmployee(db, 'c1', 'e1', {
    type: 'promotion', designationId: 'g2', effectiveDate: '2026-12-12',
    salaryRevision: { salaryStructureId: 'structure-1', ctcAnnual: 900000, basic: 30000, grossMonthly: 60000, netMonthly: 54000 },
  }), { message: 'SALARY_REVISION_MUST_START_MONTH' });
  assert.equal(db.calls.salaryCreates.length, 0);
});

test('exit initiation creates a checklist and moves employee to notice', async () => {
  const db = dbFactory({ employee: { id: 'e1', status: 'active' } });
  const result = await lifecycleService.initiateExit(db, 'c1', 'e1', {
    separationType: 'resignation', lastWorkingDate: '2027-01-31',
    noticePeriodDays: 30, noticeServed: 'full', reason: 'Personal reasons',
  }, { userId: 'u1' });
  assert.equal(result.id, 'exit-1');
  assert.equal(db.calls.checklistCreates[0].length, 6);
  assert.equal(db.calls.employeeUpdates[0].status, 'notice');
  assert.equal(db.calls.audits[0].action, 'employee_exit_initiated');
});

test('exit initiation rejects an already active exit without writes', async () => {
  const db = dbFactory({ employee: { id: 'e1', status: 'active' }, existingExit: { id: 'exit-existing' } });
  await assert.rejects(lifecycleService.initiateExit(db, 'c1', 'e1', {
    separationType: 'resignation', lastWorkingDate: '2027-01-31',
  }), { message: 'ACTIVE_EXIT_ALREADY_EXISTS' });
  assert.equal(db.calls.exitCreates.length, 0);
  assert.equal(db.calls.employeeUpdates.length, 0);
});

test('employee access is disabled only when every exit checklist item is complete', async () => {
  const db = dbFactory({ employee: { id: 'e1', status: 'notice' }, pending: 0 });
  const result = await lifecycleService.updateExitChecklistItem(db, 'c1', 'e1', 'exit-1', 'item-1', { completed: true }, { userId: 'u1' });
  assert.equal(result.exitCompleted, true);
  assert.equal(db.calls.employeeUpdates[0].status, 'terminated');
  assert.equal(db.calls.userUpdates[0].where.company_id, 'c1');
  assert.equal(db.calls.userUpdates[0].data.is_active, false);
});

test('foreign exit checklist item is rejected before any completion write', async () => {
  const db = dbFactory({ employee: { id: 'e1', status: 'notice' } });
  db.exit_checklist_items.findFirst = async () => null;
  await assert.rejects(lifecycleService.updateExitChecklistItem(db, 'c1', 'e1', 'exit-1', 'foreign-item', { completed: true }), { message: 'EXIT_CHECKLIST_ITEM_NOT_FOUND' });
  assert.equal(db.calls.employeeUpdates.length, 0);
  assert.equal(db.calls.userUpdates.length, 0);
});

test('Full & Final checklist item cannot be completed without a settlement record', async () => {
  const db = dbFactory({ employee: { id: 'e1', status: 'notice' } });
  db.exit_checklist_items.findFirst = async () => ({ id: 'item-1', item_name: 'Full & Final Settlement' });
  let itemUpdated = false;
  db.exit_checklist_items.update = async () => { itemUpdated = true; return {}; };
  await assert.rejects(
    lifecycleService.updateExitChecklistItem(db, 'c1', 'e1', 'exit-1', 'item-1', { completed: true }),
    { message: 'FNF_SETTLEMENT_REQUIRED' },
  );
  assert.equal(itemUpdated, false);
  assert.equal(db.calls.employeeUpdates.length, 0);
});

test('transfer rejects a manager from another company', async () => {
  const db = dbFactory({
    employee: { id: 'e1', status: 'active', department_id: null, branch_id: null, designation_id: null, reporting_to: null },
  });
  db.employees.findFirst = async ({ where }) => where.id === 'e1'
    ? { id: 'e1', status: 'active', department_id: null, branch_id: null, designation_id: null, reporting_to: null }
    : null;
  await assert.rejects(
    lifecycleService.transferEmployee(db, 'c1', 'e1', {
      type: 'transfer', managerId: 'foreign-manager', effectiveDate: '2026-12-01',
    }),
    { message: 'INVALID_MANAGER' },
  );
  assert.equal(db.calls.transferCreates.length, 0);
  assert.equal(db.calls.employeeUpdates.length, 0);
});

test('FnF settlement records reviewed amounts and calculates net payable', async () => {
  const db = dbFactory({ employee: { id: 'e1', status: 'notice' } });
  const result = await lifecycleService.recordFnFSettlement(db, 'c1', 'e1', 'exit-1', {
    salaryDays: 10, salaryAmount: 10000, leaveEncashment: 2000, gratuity: 0,
    reimbursements: 500, noticeRecovery: 1000, loanRecovery: 500,
  }, { userId: 'u1' });
  assert.equal(result.total_payable, 11000);
  assert.equal(db.calls.fnfCreates[0].company_id, 'company-1');
  assert.equal(db.calls.fnfCreates[0].employee_id, 'e1');
  assert.equal(db.calls.fnfCreates[0].exit_id, 'exit-1');
  assert.equal(db.calls.audits[0].action, 'employee_fnf_settlement_recorded');
});

test('FnF settlement rejects negative amounts without creating a record', async () => {
  const db = dbFactory({ employee: { id: 'e1', status: 'notice' } });
  await assert.rejects(
    lifecycleService.recordFnFSettlement(db, 'c1', 'e1', 'exit-1', { salaryAmount: -1 }),
    { message: 'INVALID_FNF_AMOUNT' },
  );
  assert.equal(db.calls.fnfCreates.length, 0);
});
