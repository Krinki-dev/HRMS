'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  educationService,
  familyService,
  prevEmploymentService,
} = require('../modules/employees/employees.extended.service');

test('education bulk replacement clears and recreates rows inside one transaction', async () => {
  const calls = [];
  const tx = {
    $queryRaw: async (strings, ...values) => {
      const sql = strings.join('?');
      assert.match(sql, /company_id = \\?/);
      assert.match(sql, /status = 'active'/);
      assert.match(sql, /deleted_at IS NULL/);
      assert.match(sql, /FOR SHARE/);
      assert.deepEqual(values, ['employee-a', 'company-a']);
      return [{ id: 'employee-a' }];
    },
    employee_education: {
      updateMany: async (args) => { calls.push(['delete', args]); return { count: 1 }; },
      create: async ({ data }) => { calls.push(['create', data]); return { id: 'edu-new' }; },
    },
  };
  let transactionCount = 0;
  const db = { $transaction: async (callback) => { transactionCount++; return callback(tx); } };
  const result = await educationService.bulkReplace(db, 'company-a', 'employee-a', [{ eduLevel: 'graduate' }]);
  assert.deepEqual(result, { count: 1 });
  assert.equal(transactionCount, 1);
  assert.equal(calls.length, 2);
  assert.equal(calls[1][1].employee_id, 'employee-a');
});

test('family bulk replacement clears and recreates rows inside one transaction', async () => {
  const calls = [];
  const tx = {
    $queryRaw: async (strings, ...values) => {
      const sql = strings.join('?');
      assert.match(sql, /company_id = \\?/);
      assert.match(sql, /status = 'active'/);
      assert.match(sql, /deleted_at IS NULL/);
      assert.match(sql, /FOR SHARE/);
      assert.deepEqual(values, ['employee-a', 'company-a']);
      return [{ id: 'employee-a' }];
    },
    employee_family: {
      updateMany: async (args) => { calls.push(['delete', args]); return { count: 1 }; },
      create: async ({ data }) => { calls.push(['create', data]); return { id: 'family-new' }; },
    },
  };
  let transactionCount = 0;
  const db = { $transaction: async (callback) => { transactionCount++; return callback(tx); } };
  const result = await familyService.bulkReplace(db, 'company-a', 'employee-a', [{ name: 'Asha', relationship: 'spouse' }]);
  assert.deepEqual(result, { count: 1 });
  assert.equal(transactionCount, 1);
  assert.equal(calls.length, 2);
  assert.equal(calls[1][1].employee_id, 'employee-a');
});

test('previous-employment bulk replacement clears and recreates rows inside one transaction', async () => {
  const calls = [];
  const tx = {
    $queryRaw: async (strings, ...values) => {
      const sql = strings.join('?');
      assert.match(sql, /company_id = \\?/);
      assert.match(sql, /status = 'active'/);
      assert.match(sql, /deleted_at IS NULL/);
      assert.match(sql, /FOR SHARE/);
      assert.deepEqual(values, ['employee-a', 'company-a']);
      return [{ id: 'employee-a' }];
    },
    employee_prev_employment: {
      updateMany: async (args) => { calls.push(['delete', args]); return { count: 1 }; },
      create: async ({ data }) => { calls.push(['create', data]); return { id: 'prev-new' }; },
    },
  };
  let transactionCount = 0;
  const db = { $transaction: async (callback) => { transactionCount++; return callback(tx); } };
  const result = await prevEmploymentService.bulkReplace(db, 'company-a', 'employee-a', [{ companyName: 'Prior employer' }]);
  assert.deepEqual(result, { count: 1 });
  assert.equal(transactionCount, 1);
  assert.equal(calls.length, 2);
  assert.equal(calls[1][1].employee_id, 'employee-a');
});

test('empty bulk replacement is an atomic clear rather than a silent no-op', async () => {
  for (const [service, model] of [
    [educationService, 'employee_education'],
    [familyService, 'employee_family'],
    [prevEmploymentService, 'employee_prev_employment'],
  ]) {
    let cleared = false;
    const tx = { $queryRaw: async (strings, ...values) => {
      const sql = strings.join('?');
      assert.match(sql, /company_id = \\?/);
      assert.match(sql, /status = 'active'/);
      assert.match(sql, /deleted_at IS NULL/);
      assert.match(sql, /FOR SHARE/);
      assert.deepEqual(values, ['employee-a', 'company-a']);
      return [{ id: 'employee-a' }];
    }, [model]: { updateMany: async () => { cleared = true; return { count: 2 }; } } };
    const db = { $transaction: async (callback) => callback(tx) };
    const result = await service.bulkReplace(db, 'company-a', 'employee-a', []);
    assert.deepEqual(result, { count: 0 });
    assert.equal(cleared, true);
  }
});

test('bulk replacement propagates insert failures so the database transaction can roll back', async () => {
  let transactionEntered = false;
  const tx = {
    $queryRaw: async (strings, ...values) => {
      const sql = strings.join('?');
      assert.match(sql, /company_id = \\?/);
      assert.match(sql, /status = 'active'/);
      assert.match(sql, /deleted_at IS NULL/);
      assert.match(sql, /FOR SHARE/);
      assert.deepEqual(values, ['employee-a', 'company-a']);
      return [{ id: 'employee-a' }];
    },
    employee_education: {
      updateMany: async () => ({ count: 1 }),
      create: async () => { throw new Error('INJECTED_INSERT_FAILURE'); },
    },
  };
  const db = {
    $transaction: async (callback) => {
      transactionEntered = true;
      return callback(tx);
    },
  };
  await assert.rejects(
    educationService.bulkReplace(db, 'company-a', 'employee-a', [{ eduLevel: 'graduate' }]),
    /INJECTED_INSERT_FAILURE/
  );
  assert.equal(transactionEntered, true);
});
