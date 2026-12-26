'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const employeeService = require('../modules/employees/employees.service');

test('adding a primary employee bank account atomically demotes previous primary accounts and encrypts the number', async () => {
  let demotion;
  let created;
  const tx = {
    $queryRaw: async (strings, ...values) => {
      const sql = strings.join('?');
      if (sql.includes('FOR SHARE')) {
        assert.match(sql, /company_id = \?/);
        assert.match(sql, /deleted_at IS NULL/);
        assert.deepEqual(values, ['employee-a', 'company-a']);
        return [{ id: 'employee-a' }];
      }
      assert.match(sql, /pg_advisory_xact_lock/);
      assert.deepEqual(values, ['employee-a']);
      return [{ lock_acquired: true }];
    },
    employee_bank_accounts: {
      updateMany: async (args) => { demotion = args; return { count: 1 }; },
      create: async ({ data }) => { created = data; return data; },
    },
  };
  const db = { $transaction: (callback) => callback(tx) };

  await employeeService.addBankAccount(db, 'company-a', 'employee-a', {
    bankName: 'State Bank',
    accountNumber: '123456789012',
    ifscCode: 'SBIN0001234',
    accountType: 'savings',
  });

  assert.deepEqual(demotion.where, { employee_id: 'employee-a', deleted_at: null });
  assert.equal(created.is_primary, true);
  assert.equal(created.ifsc_code, 'SBIN0001234');
  assert.notEqual(created.account_number, '123456789012');
});

test('updating a primary bank account demotes siblings and encrypts replacement account numbers', async () => {
  const updates = [];
  const tx = {
    $queryRaw: async (strings, ...values) => {
      const sql = strings.join('?');
      if (sql.includes('FOR SHARE')) {
        assert.match(sql, /company_id = \?/);
        assert.match(sql, /deleted_at IS NULL/);
        assert.deepEqual(values, ['employee-a', 'company-a']);
        return [{ id: 'employee-a' }];
      }
      assert.match(sql, /pg_advisory_xact_lock/);
      assert.deepEqual(values, ['employee-a']);
      return [{ lock_acquired: true }];
    },
    employee_bank_accounts: {
      updateMany: async (args) => { updates.push(args); return { count: 1 }; },
      findFirst: async ({ where }) => where.id === 'bank-a' ? { id: 'bank-a', employee_id: 'employee-a', account_number: 'old-cipher', ifsc_code: 'SBIN0001234', bank_name: 'State Bank', account_type: 'savings', is_primary: false } : null,
    },
  };
  const db = { $transaction: (callback) => callback(tx) };

  await employeeService.updateBankAccount(db, 'company-a', 'employee-a', 'bank-a', {
    accountNumber: '987654321098',
    ifscCode: 'HDFC0001234',
    isPrimary: true,
  });

  assert.deepEqual(updates[0].where, { employee_id: 'employee-a', id: { not: 'bank-a' }, deleted_at: null });
  assert.deepEqual(updates[1].where, { id: 'bank-a', employee_id: 'employee-a', deleted_at: null });
  assert.equal(updates[1].data.is_primary, true);
  assert.equal(updates[1].data.ifsc_code, 'HDFC0001234');
  assert.notEqual(updates[1].data.account_number, '987654321098');
});

test('bank account reads lock the same-company employee before loading children', async () => {
  const events = [];
  const db = {
    $transaction: async callback => callback({
      $queryRaw: async (strings, ...values) => {
        events.push({ type: 'lock', sql: strings.join('?'), values });
        return [{ id: 'employee-a' }];
      },
      employee_bank_accounts: {
        findMany: async () => { events.push({ type: 'read' }); return []; },
      },
      audit_logs: {
        create: async ({ data }) => { events.push({ type: 'audit', data }); },
      },
    }),
  };

  assert.deepEqual(await employeeService.getBankAccounts(db, 'company-a', 'employee-a', { userId: 'test-actor' }), []);
  assert.deepEqual(events.map(event => event.type), ['lock', 'read', 'audit']);
  assert.equal(events[2].data.action, 'view_sensitive');
  assert.equal(events[2].data.record_type, 'employee_bank_accounts');
  assert.match(events[0].sql, /company_id = \?/);
  assert.match(events[0].sql, /deleted_at IS NULL/);
  assert.match(events[0].sql, /FOR SHARE/);
  assert.deepEqual(events[0].values, ['employee-a', 'company-a']);
});

test('bank account operations reject malformed IFSC codes before database writes', async () => {
  let transactionStarted = false;
  const db = { $transaction: async () => { transactionStarted = true; } };
  await assert.rejects(
    () => employeeService.addBankAccount(db, 'company-a', 'employee-a', {
      bankName: 'Bank', accountNumber: '123456', ifscCode: 'BAD',
    }),
    /INVALID_BANK_ACCOUNT/
  );
  await assert.rejects(
    () => employeeService.updateBankAccount(db, 'company-a', 'employee-a', 'bank-a', { ifscCode: 'BAD' }),
    /INVALID_BANK_ACCOUNT/
  );
  assert.equal(transactionStarted, false);
});


test('deleting the primary bank account promotes the most recent remaining account', async () => {
  let deleted;
  let promoted;
  const tx = {
    $queryRaw: async (strings, ...values) => {
      const sql = strings.join('?');
      if (sql.includes('FOR SHARE')) {
        assert.match(sql, /company_id = \?/);
        assert.match(sql, /deleted_at IS NULL/);
        assert.deepEqual(values, ['employee-a', 'company-a']);
        return [{ id: 'employee-a' }];
      }
      assert.match(sql, /pg_advisory_xact_lock/);
      assert.deepEqual(values, ['employee-a']);
      return [{ lock_acquired: true }];
    },
    employee_bank_accounts: {
      findFirst: async ({ where }) => where.id === 'bank-a'
        ? { id: 'bank-a', employee_id: 'employee-a', is_primary: true }
        : { id: 'bank-b', employee_id: 'employee-a', is_primary: false },
      updateMany: async (args) => {
        if (args.where.id === 'bank-a') { deleted = args; return { count: 1 }; }
        promoted = args; return { count: 1 };
      },
    },
  };
  const db = { $transaction: (callback) => callback(tx) };

  const result = await employeeService.deleteBankAccount(db, 'company-a', 'employee-a', 'bank-a');

  assert.equal(result.deleted, true);
  assert.ok(deleted.data.deleted_at instanceof Date);
  assert.equal(deleted.data.is_primary, false);
  assert.deepEqual(deleted.where, { id: 'bank-a', employee_id: 'employee-a', deleted_at: null });
  assert.deepEqual(promoted.where, { id: 'bank-b', employee_id: 'employee-a', deleted_at: null });
  assert.deepEqual(promoted.data, { is_primary: true });
});
