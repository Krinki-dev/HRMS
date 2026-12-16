'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const attendance = require('../modules/attendance/attendance.service');

test('regularization approval compare-and-set retains the company-validated employee binding', async () => {
  const companyId = 'company-a';
  const employeeId = 'employee-a';
  let attendanceWriteAttempted = false;
  let updateWhere;

  const tx = {
    regularization_requests: {
      findFirst: async () => ({
        id: 'request-1',
        employee_id: employeeId,
        status: 'pending',
        requested_checkin: null,
        requested_checkout: null,
        date: new Date('2026-12-10T00:00:00.000Z'),
      }),
      updateMany: async ({ where }) => {
        updateWhere = where;
        // Simulate a concurrent reassignment to Company B after the initial
        // read/company check but before the approval compare-and-set.
        return { count: where.employee_id === employeeId ? 0 : 1 };
      },
    },
    employees: {
      findFirst: async ({ where }) => {
        assert.equal(where.id, employeeId);
        assert.equal(where.company_id, companyId);
        return { id: employeeId };
      },
    },
    attendance: {
      upsert: async () => {
        attendanceWriteAttempted = true;
      },
    },
  };

  const db = { $transaction: async (callback) => callback(tx) };

  await assert.rejects(
    () => attendance.approveRegularization(db, 'request-1', companyId, 'approver-a'),
    { message: 'ALREADY_DECIDED' },
  );

  assert.equal(updateWhere.employee_id, employeeId);
  assert.equal(updateWhere.id, 'request-1');
  assert.equal(updateWhere.status, 'pending');
  assert.equal(attendanceWriteAttempted, false);
});
