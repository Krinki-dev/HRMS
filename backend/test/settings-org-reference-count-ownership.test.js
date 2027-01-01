'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const settings = require('../modules/settings/settings.service');

const COMPANY_A = 'company-a';

test('shift list counts only active assignments belonging to company employees', async () => {
  let employeeQuery;
  let assignmentQuery;
  const db = {
    shifts: { findMany: async () => [{ id: 'shift-a', week_offs: '[0,6]' }] },
    employees: { findMany: async ({ where }) => {
      employeeQuery = where;
      return [{ id: 'employee-a' }];
    } },
    employee_shifts: { groupBy: async (args) => {
      assignmentQuery = args;
      return [{ shift_id: 'shift-a', _count: { _all: 1 } }];
    } },
  };

  const result = await settings.listShifts(db, COMPANY_A);
  assert.deepEqual(employeeQuery, { company_id: COMPANY_A, deleted_at: null });
  assert.deepEqual(assignmentQuery.where, {
    company_id: COMPANY_A,
    shift_id: { in: ['shift-a'] },
    employee_id: { in: ['employee-a'] },
    effective_to: null,
    deleted_at: null,
  });
  assert.equal(result[0].employeeCount, 1);
});

test('foreign employee shift assignment cannot block company shift deletion', async () => {
  let assignmentQuery;
  let updateCalled = false;
  const tx = {
    $queryRaw: async (strings, ...params) => [{ id: params[0] }],
    shifts: { findFirst: async () => ({ id: 'shift-a' }), updateMany: async () => { updateCalled = true; return { count: 1 }; } },
    employees: { findMany: async ({ where }) => { assert.deepEqual(where, { company_id: COMPANY_A, deleted_at: null }); return [{ id: 'employee-a' }]; } },
    employee_shifts: { groupBy: async (args) => { assignmentQuery = args; return []; } },
    audit_logs: { create: async () => ({ id: 'shift-delete-audit' }) },
  };
  const db = { $transaction: async (callback) => callback(tx) };

  await settings.deleteShift(db, COMPANY_A, 'shift-a', { userId: 'manager-a' });
  assert.deepEqual(assignmentQuery.where.employee_id, { in: ['employee-a'] });
  assert.equal(updateCalled, true);
});

test('designation list counts only employees belonging to the authenticated company', async () => {
  let countQuery;
  const db = {
    designations: { findMany: async () => [{ id: 'designation-a' }] },
    employees: { groupBy: async (args) => {
      countQuery = args;
      return [{ designation_id: 'designation-a', _count: { _all: 2 } }];
    } },
  };

  const result = await settings.listDesignations(db, COMPANY_A);
  assert.deepEqual(countQuery.where, {
    company_id: COMPANY_A,
    deleted_at: null,
    designation_id: { in: ['designation-a'] },
  });
  assert.deepEqual(result[0]._count, { employees: 2 });
});

test('foreign employee designation reference cannot block designation deletion', async () => {
  let countQuery;
  let updateCalled = false;
  const tx = {
    designations: { findFirst: async () => ({ id: 'designation-a' }), updateMany: async () => { updateCalled = true; return { count: 1 }; } },
    employees: { count: async ({ where }) => { countQuery = where; return 0; } },
    job_requisitions: { count: async () => 0 },
  };
  const db = { $transaction: async (callback) => callback(tx) };

  await settings.deleteDesignation(db, COMPANY_A, 'designation-a');
  assert.deepEqual(countQuery, { designation_id: 'designation-a', company_id: COMPANY_A, deleted_at: null });
  assert.equal(updateCalled, true);
});

test('branch list counts only employees belonging to the authenticated company', async () => {
  let countQuery;
  const db = {
    branches: { findMany: async () => [{ id: 'branch-a' }] },
    employees: { groupBy: async (args) => {
      countQuery = args;
      return [{ branch_id: 'branch-a', _count: { _all: 1 } }];
    } },
  };

  const result = await settings.listBranches(db, COMPANY_A);
  assert.deepEqual(countQuery.where, {
    company_id: COMPANY_A,
    deleted_at: null,
    branch_id: { in: ['branch-a'] },
  });
  assert.deepEqual(result[0]._count, { employees: 1 });
});

test('foreign employee branch reference cannot block branch deletion', async () => {
  let countQuery;
  let updateCalled = false;
  const tx = {
    branches: { findFirst: async () => ({ id: 'branch-a' }), updateMany: async () => { updateCalled = true; return { count: 1 }; } },
    employees: { count: async ({ where }) => { countQuery = where; return 0; } },
    job_requisitions: { count: async () => 0 },
  };
  const db = { $transaction: async (callback) => callback(tx) };

  await settings.deleteBranch(db, COMPANY_A, 'branch-a');
  assert.deepEqual(countQuery, { branch_id: 'branch-a', company_id: COMPANY_A, deleted_at: null });
  assert.equal(updateCalled, true);
});

test('department, designation and branch deletion is blocked by active recruitment requisitions', async () => {
  const cases = [
    { method: 'deleteDepartment', model: 'departments', field: 'department_id', id: 'department-a' },
    { method: 'deleteDesignation', model: 'designations', field: 'designation_id', id: 'designation-a' },
    { method: 'deleteBranch', model: 'branches', field: 'branch_id', id: 'branch-a' },
  ];
  for (const item of cases) {
    let updateCalled = false;
    let requisitionWhere;
    const tx = {
      [item.model]: {
        findFirst: async () => ({ id: item.id }),
        updateMany: async () => { updateCalled = true; return { count: 1 }; },
      },
      employees: { count: async () => 0 },
      job_requisitions: { count: async ({ where }) => { requisitionWhere = where; return 1; } },
    };
    const db = { $transaction: async (callback) => callback(tx) };
    await assert.rejects(() => settings[item.method](db, COMPANY_A, item.id), { message: 'HAS_REQUISITIONS' });
    assert.deepEqual(requisitionWhere, {
      [item.field]: item.id,
      company_id: COMPANY_A,
      deleted_at: null,
      status: { in: ['pending_approval', 'approved', 'posted'] },
    });
    assert.equal(updateCalled, false, item.method);
  }
});

