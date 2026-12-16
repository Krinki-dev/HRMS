'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const attendance = require('../modules/attendance/attendance.service');

test('overtime comp-off approval and balance credit are one transaction', async () => {
  const calls = [];
  const tx = {
    attendance: {
      findFirst: async () => ({ id: 'att-a', employee_id: 'emp-a', date: new Date('2026-12-01'), overtime_hours: 8 }),
      updateMany: async (args) => { calls.push(['claim', args]); return { count: 1 }; },
    },
    leave_types: { findFirst: async () => ({ id: 'co-a' }) },
    leave_balances: { upsert: async (args) => { calls.push(['credit', args]); } },
  };
  const db = { $transaction: async (callback, options) => {
    assert.equal(options.isolationLevel, 'Serializable');
    return callback(tx);
  } };
  const result = await attendance.approveOvertime(db, 'att-a', 'company-a', { type: 'comp_off' });
  assert.equal(result.otStatus, 'approved');
  assert.equal(calls.length, 2);
  assert.equal(calls[0][1].where.ot_status, 'pending');
  assert.equal(calls[1][1].update.accrued.increment, 1);
});

test('duplicate overtime approval cannot credit comp-off twice', async () => {
  let creditCalls = 0;
  const tx = {
    attendance: {
      findFirst: async () => ({ id: 'att-a', employee_id: 'emp-a', date: new Date('2026-12-01'), overtime_hours: 8 }),
      updateMany: async () => ({ count: 0 }),
    },
    leave_types: { findFirst: async () => ({ id: 'co-a' }) },
    leave_balances: { upsert: async () => { creditCalls++; } },
  };
  const db = { $transaction: async (callback) => callback(tx) };
  await assert.rejects(attendance.approveOvertime(db, 'att-a', 'company-a', { type: 'comp_off' }), /ALREADY_DECIDED/);
  assert.equal(creditCalls, 0);
});

test('overtime approval rejects unsupported types', async () => {
  let transactionStarted = false;
  const db = { $transaction: async (callback) => { transactionStarted = true; return callback({}); } };
  await assert.rejects(attendance.approveOvertime(db, 'att-a', 'company-a', { type: 'cash' }), /INVALID_OVERTIME_TYPE/);
  assert.equal(transactionStarted, false);
});
