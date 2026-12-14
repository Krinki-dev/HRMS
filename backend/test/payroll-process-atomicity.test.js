'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const payrollService = require('../modules/payroll/payroll.service');

test('processRun compare-and-set rejects a run whose observed state was already claimed', async () => {
  let claimArgs;
  let replacementWrites = 0;
  const tx = {
    payroll_runs: {
      findFirst: async ({ where }) => {
        assert.deepEqual(where, { id: 'run-a', company_id: 'company-a' });
        return { id: 'run-a', company_id: 'company-a', status: 'draft', month: 3, year: 2027 };
      },
      updateMany: async (args) => {
        claimArgs = args;
        return { count: 0 };
      },
    },
    payslips: {
      findMany: async () => { replacementWrites++; return []; },
      deleteMany: async () => { replacementWrites++; return { count: 0 }; },
      create: async () => { replacementWrites++; },
    },
    leave_encashments: { updateMany: async () => { replacementWrites++; } },
  };
  const db = { $transaction: async (callback) => callback(tx) };

  await assert.rejects(
    payrollService.processRun(db, 'run-a', 'company-a', 'processor-a'),
    /RUN_ALREADY_PROCESSING/
  );
  assert.deepEqual(claimArgs, {
    where: { id: 'run-a', company_id: 'company-a', status: 'draft' },
    data: { status: 'processing' },
  });
  assert.equal(replacementWrites, 0, 'no payslip or encashment mutation may happen unless the run claim succeeds');
});
