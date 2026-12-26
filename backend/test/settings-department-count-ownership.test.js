'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const settings = require('../modules/settings/settings.service');

const COMPANY_A = 'company-a';
const DEPARTMENT_A = 'department-a';

test('department list counts only employees belonging to the authenticated company', async () => {
  let countQuery;
  const db = {
    departments: {
      findMany: async () => [{ id: DEPARTMENT_A, company_id: COMPANY_A, name: 'HR' }],
    },
    employees: {
      groupBy: async (args) => {
        countQuery = args;
        return [{ department_id: DEPARTMENT_A, _count: { _all: 2 } }];
      },
    },
  };

  const result = await settings.listDepartments(db, COMPANY_A);
  assert.deepEqual(countQuery.where, {
    company_id: COMPANY_A,
    deleted_at: null,
    department_id: { in: [DEPARTMENT_A] },
  });
  assert.deepEqual(result[0]._count, { employees: 2 });
});

test('department removal ignores a foreign-company employee linked through a corrupted department scalar', async () => {
  let employeeCountQuery;
  let updateCalled = false;
  const tx = {
    departments: {
      findFirst: async ({ where }) => {
        assert.deepEqual(where, { id: DEPARTMENT_A, company_id: COMPANY_A, deleted_at: null });
        return { id: DEPARTMENT_A };
      },
      updateMany: async () => { updateCalled = true; return { count: 1 }; },
    },
    employees: {
      count: async ({ where }) => { employeeCountQuery = where; return 0; },
    },
    job_requisitions: {
      count: async ({ where }) => {
        assert.deepEqual(where, {
          department_id: DEPARTMENT_A,
          company_id: COMPANY_A,
          deleted_at: null,
          status: { in: ['pending_approval', 'approved', 'posted'] },
        });
        return 0;
      },
    },
  };
  const db = { $transaction: async (callback) => callback(tx) };

  await settings.deleteDepartment(db, COMPANY_A, DEPARTMENT_A);
  assert.deepEqual(employeeCountQuery, { department_id: DEPARTMENT_A, company_id: COMPANY_A, deleted_at: null });
  assert.equal(updateCalled, true);
});

test('department removal remains blocked by employees owned by that company', async () => {
  let updateCalled = false;
  const tx = {
    departments: { findFirst: async () => ({ id: DEPARTMENT_A }), updateMany: async () => { updateCalled = true; return { count: 1 }; } },
    employees: { count: async ({ where }) => {
      assert.deepEqual(where, { department_id: DEPARTMENT_A, company_id: COMPANY_A, deleted_at: null });
      return 1;
    } },
  };
  const db = { $transaction: async (callback) => callback(tx) };

  await assert.rejects(settings.deleteDepartment(db, COMPANY_A, DEPARTMENT_A), { message: 'HAS_EMPLOYEES' });
  assert.equal(updateCalled, false);
});
