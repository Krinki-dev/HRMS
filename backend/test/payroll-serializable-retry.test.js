'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const payrollService = require('../modules/payroll/payroll.service');

test('payroll processing retries transient PostgreSQL serialization conflicts with bounded backoff', async () => {
  let attempts = 0;
  const db = {
    $transaction: async () => {
      attempts += 1;
      if (attempts < 3) {
        const error = new Error('serialization conflict');
        error.code = 'P2034';
        throw error;
      }
      return { run: { id: 'run-a', status: 'processed' }, payslipCount: 0 };
    },
  };
  const result = await payrollService.processRun(db, 'run-a', 'company-a', 'actor-a');
  assert.equal(attempts, 3);
  assert.equal(result.run.id, 'run-a');
});

test('payroll processing stops after five serialization conflicts without claiming success', async () => {
  let attempts = 0;
  const db = {
    $transaction: async () => {
      attempts += 1;
      const error = new Error('serialization conflict');
      error.code = 'P2034';
      throw error;
    },
  };
  await assert.rejects(payrollService.processRun(db, 'run-a', 'company-a', 'actor-a'), /RUN_ALREADY_PROCESSING/);
  assert.equal(attempts, 5);
});
