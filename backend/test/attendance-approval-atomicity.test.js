'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const attendance = require('../modules/attendance/attendance.service');

function attendanceRecord() {
  return { id: 'att-a', employee_id: 'emp-a', date: new Date('2026-12-01'), overtime_hours: 8 };
}

test('overtime comp-off approval claims attendance and credits balance in one transaction', async () => {
  const calls = [];
  let transactionCount = 0;
  const tx = {
    $queryRaw: async (strings, ...params) => [{ id: params[0] }],
    attendance: {
      findFirst: async (args) => { calls.push(['find', args]); return attendanceRecord(); },
      updateMany: async (args) => { calls.push(['claim', args]); return { count: 1 }; },
    },
    leave_types: { findFirst: async (args) => { calls.push(['leaveType', args]); return { id: 'co-a' }; } },
    leave_balances: { upsert: async (args) => { calls.push(['credit', args]); } },
  };
  const db = { $transaction: async (callback) => { transactionCount += 1; return callback(tx); } };

  const result = await attendance.approveOvertime(db, 'att-a', 'company-a', { type: 'comp_off' });
  assert.equal(result, undefined);
  assert.equal(transactionCount, 1);
  assert.equal(calls.length, 4);
  assert.equal(calls[1][1].where.ot_status, 'pending');
  assert.equal(calls[1][1].where.employee.company_id, 'company-a');
  assert.deepEqual(calls[1][1].data, { ot_status: 'approved', ot_type: 'comp_off' });
  assert.equal(calls[3][1].update.accrued.increment, 1);
});

test('concurrent overtime approval that loses the conditional claim returns an already-decided conflict and cannot credit comp-off twice', async () => {
  let creditCalls = 0;
  const tx = {
    $queryRaw: async (strings, ...params) => [{ id: params[0] }],
    attendance: { findFirst: async () => attendanceRecord(), updateMany: async () => ({ count: 0 }) },
    leave_types: { findFirst: async () => ({ id: 'co-a' }) },
    leave_balances: { upsert: async () => { creditCalls += 1; } },
  };
  const db = { $transaction: async (callback) => callback(tx) };
  await assert.rejects(attendance.approveOvertime(db, 'att-a', 'company-a', { type: 'comp_off' }), { message: 'ALREADY_DECIDED' });
  assert.equal(creditCalls, 0);
});

test('overtime approval rejects unsupported types before any write', async () => {
  let transactionStarted = false;
  const db = { $transaction: async (callback) => { transactionStarted = true; return callback({}); } };
  await assert.rejects(attendance.approveOvertime(db, 'att-a', 'company-a', { type: 'cash' }), { message: 'INVALID_OVERTIME_TYPE' });
  assert.equal(transactionStarted, true);
});
