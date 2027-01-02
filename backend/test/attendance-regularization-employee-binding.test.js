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
    $queryRaw: async (strings, ...values) => {
      const sql = strings.join('');
      if (sql.includes('FROM employees')) return [{ id: values[0] }];
      assert.match(sql, /INNER JOIN employees AS e\s+ON e\.company_id = rr\.company_id AND e\.id = rr\.employee_id/);
      assert.match(sql, /e\.company_id =/);
      assert.deepEqual(values, ['request-1', companyId, 'pending']);
      return [{
        id: 'request-1',
        employee_id: employeeId,
        status: 'pending',
        requested_checkin: null,
        requested_checkout: null,
        date: new Date('2026-12-10T00:00:00.000Z'),
      }];
    },
    regularization_requests: {
      updateMany: async ({ where }) => {
        updateWhere = where;
        // Simulate a concurrent reassignment to Company B after the
        // ownership-bound read but before the approval compare-and-set.
        return { count: 0 };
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

  assert.equal(updateWhere.company_id, companyId);
  assert.equal(updateWhere.employee_id, employeeId);
  assert.equal(updateWhere.id, 'request-1');
  assert.equal(updateWhere.status, 'pending');
  assert.equal(attendanceWriteAttempted, false);
});
