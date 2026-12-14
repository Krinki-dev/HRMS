'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const employeeService = require('../modules/employees/employees.service');

test('adding a primary employee bank account atomically demotes previous primary accounts and encrypts the number', async () => {
  let demotion;
  let created;
  const tx = {
    employees: { findFirst: async () => ({ id: 'employee-a' }) },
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
  let demotion;
  let update;
  const tx = {
    employees: { findFirst: async () => ({ id: 'employee-a' }) },
    employee_bank_accounts: {
      findFirst: async () => ({ id: 'bank-a', employee_id: 'employee-a', account_number: 'old-cipher', ifsc_code: 'SBIN0001234', bank_name: 'State Bank', account_type: 'savings', is_primary: false }),
      updateMany: async (args) => { demotion = args; return { count: 1 }; },
      update: async ({ data }) => { update = data; return data; },
    },
  };
  const db = { $transaction: (callback) => callback(tx) };

  await employeeService.updateBankAccount(db, 'company-a', 'employee-a', 'bank-a', {
    accountNumber: '987654321098',
    ifscCode: 'HDFC0001234',
    isPrimary: true,
  });

  assert.deepEqual(demotion.where, { employee_id: 'employee-a', id: { not: 'bank-a' }, deleted_at: null });
  assert.equal(update.is_primary, true);
  assert.equal(update.ifsc_code, 'HDFC0001234');
  assert.notEqual(update.account_number, '987654321098');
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
