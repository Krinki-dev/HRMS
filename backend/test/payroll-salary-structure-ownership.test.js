'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const payrollService = require('../modules/payroll/payroll.service');

const input = {
  employee_id: 'employee-a',
  salary_structure_id: 'structure-a',
  ctc_annual: 1200000,
  basic: 50000,
  hra: 20000,
  gross_monthly: 70000,
  net_monthly: 65000,
  effective_from: '2027-01-01',
};

function makeDb({ employee = { id: 'employee-a' }, structure = { id: 'structure-a', components: '[]' } } = {}) {
  const calls = { transactions: 0, historyUpdates: [], creates: [] };
  const tx = {
    employees: { findFirst: async ({ where }) => {
      assert.deepEqual(where, { id: input.employee_id, company_id: 'company-a', deleted_at: null });
      return employee;
    } },
    salary_structures: { findFirst: async ({ where }) => {
      assert.deepEqual(where, { id: input.salary_structure_id, company_id: 'company-a', deleted_at: null });
      return structure;
    } },
    employee_salaries: {
      findFirst: async () => null,
      updateMany: async (args) => { calls.historyUpdates.push(args); },
      create: async ({ data }) => { calls.creates.push(data); return { id: 'salary-new', ...data }; },
    },
  };
  const db = {
    $transaction: async (callback, options) => {
      calls.transactions += 1;
      assert.deepEqual(options, { isolationLevel: 'Serializable' });
      return callback(tx);
    },
  };
  return { db, calls };
}

test('salary assignment rejects an employee outside the authenticated company', async () => {
  const { db, calls } = makeDb({ employee: null });
  await assert.rejects(payrollService.setEmployeeSalary(db, 'company-a', input), { message: 'EMPLOYEE_NOT_FOUND' });
  assert.equal(calls.historyUpdates.length, 0);
  assert.equal(calls.creates.length, 0);
});

test('salary assignment rejects a foreign or deleted salary structure before history mutation', async () => {
  const { db, calls } = makeDb({ structure: null });
  await assert.rejects(payrollService.setEmployeeSalary(db, 'company-a', input), { message: 'SALARY_STRUCTURE_NOT_FOUND' });
  assert.equal(calls.transactions, 1);
  assert.equal(calls.historyUpdates.length, 0);
  assert.equal(calls.creates.length, 0);
});

test('salary assignment validates ownership and writes salary history in one serializable transaction', async () => {
  const { db, calls } = makeDb();
  const result = await payrollService.setEmployeeSalary(db, 'company-a', input);
  assert.equal(result.id, 'salary-new');
  assert.equal(calls.transactions, 1);
  assert.equal(calls.creates[0].salary_structure_id, 'structure-a');
  assert.equal(calls.creates[0].employee_id, 'employee-a');
});

test('salary history query scopes the related structure to the authenticated company', async () => {
  const current = { id: 'salary-current', employee_id: 'employee-a', salary_structure_id: 'foreign-structure', effective_to: null, salary_structure: null };
  let currentWhere;
  let historyWhere;
  const db = {
    employees: { findFirst: async ({ where }) => { assert.deepEqual(where, { id: 'employee-a', company_id: 'company-a', deleted_at: null }); return { id: 'employee-a' }; } },
    employee_salaries: {
      findFirst: async ({ where }) => { currentWhere = where; return current; },
      findMany: async ({ where }) => { historyWhere = where; return []; },
    },
  };
  const result = await payrollService.getEmployeeSalary(db, 'employee-a', 'company-a');
  assert.equal(currentWhere.salary_structure.company_id, 'company-a');
  assert.equal(currentWhere.salary_structure.deleted_at, null);
  assert.equal(historyWhere.salary_structure.company_id, 'company-a');
  assert.equal(result.current.salary_structure, null);
});
