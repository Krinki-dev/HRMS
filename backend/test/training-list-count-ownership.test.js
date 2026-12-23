'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const trainingService = require('../modules/training/training.service');

const COMPANY_A = 'company-a';
const TRAINING_A = 'training-a';

test('training list counts nominations and attendance only for employees owned by the company', async () => {
  const calls = { employees: null, nominations: null, attendance: null };
  const db = {
    trainings: {
      findMany: async ({ where }) => {
        assert.deepEqual(where, { company_id: COMPANY_A, deleted_at: null });
        return [{ id: TRAINING_A, company_id: COMPANY_A, name: 'Company A Training' }];
      },
    },
    employees: {
      findMany: async ({ where }) => {
        calls.employees = where;
        return [{ id: 'employee-a' }];
      },
    },
    training_nominations: {
      groupBy: async (args) => {
        calls.nominations = args;
        return [{ training_id: TRAINING_A, _count: { _all: 1 } }];
      },
    },
    training_attendance: {
      groupBy: async (args) => {
        calls.attendance = args;
        return [{ training_id: TRAINING_A, _count: { _all: 1 } }];
      },
    },
  };

  const result = await trainingService.list(db, COMPANY_A);
  assert.deepEqual(calls.employees, { company_id: COMPANY_A, deleted_at: null, select: { id: true } });
  assert.deepEqual(calls.nominations.where, {
    training_id: { in: [TRAINING_A] },
    employee_id: { in: ['employee-a'] },
  });
  assert.deepEqual(calls.attendance.where, {
    training_id: { in: [TRAINING_A] },
    employee_id: { in: ['employee-a'] },
  });
  assert.deepEqual(result[0]._count, { nominations: 1, attendance: 1 });
});

test('training list returns zero counts when the company has no employees', async () => {
  let childQueryCalled = false;
  const db = {
    trainings: { findMany: async () => [{ id: TRAINING_A }] },
    employees: { findMany: async () => [] },
    training_nominations: { groupBy: async () => { childQueryCalled = true; return []; } },
    training_attendance: { groupBy: async () => { childQueryCalled = true; return []; } },
  };

  const result = await trainingService.list(db, COMPANY_A);
  assert.deepEqual(result[0]._count, { nominations: 0, attendance: 0 });
  assert.equal(childQueryCalled, false);
});
