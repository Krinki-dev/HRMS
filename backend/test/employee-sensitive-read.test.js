'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const employeeService = require('../modules/employees/employees.service');

const employee = {
  id: 'employee-a',
  company_id: 'company-a',
  employee_code: 'EMP0001',
  first_name: 'Asha',
  last_name: 'Rao',
  uan_number: '123456789012',
  esi_ip_number: '987654321098',
  aadhaar_number: null,
  pan_number: null,
  department: null,
  designation: null,
  branch: null,
  manager: null,
  bank_accounts: [],
  documents: [],
  user: null,
};

test('ordinary employee detail response masks UAN and ESI identifiers', async () => {
  const db = { employees: { findFirst: async () => employee } };
  const result = await employeeService.getOne(db, 'company-a', 'employee-a');
  assert.notEqual(result.uanMasked, employee.uan_number);
  assert.notEqual(result.esiIpMasked, employee.esi_ip_number);
  assert.equal(result.uanMasked.endsWith('9012'), true);
  assert.equal(result.esiIpMasked.endsWith('1098'), true);
});

test('sensitive unmask returns UAN and ESI only through the audited path', async () => {
  let auditEntry;
  const tx = {
    employees: { findFirst: async () => employee },
    employee_bank_accounts: { findMany: async () => [] },
    audit_logs: { create: async ({ data }) => { auditEntry = data; return { id: 'audit-a' }; } },
  };
  const db = { $transaction: (callback) => callback(tx) };
  const result = await employeeService.unmask(db, 'company-a', 'employee-a', {
    userId: 'hr-a',
    ip: '127.0.0.1',
  });
  assert.equal(result.uanNumber, employee.uan_number);
  assert.equal(result.esiIpNumber, employee.esi_ip_number);
  assert.deepEqual(JSON.parse(auditEntry.new_values).fieldsViewed, [
    'aadhaar_number',
    'pan_number',
    'uan_number',
    'esi_ip_number',
    'bank_account_numbers',
  ]);
});


test('sensitive unmask denies disclosure when the audit actor is missing', async () => {
  const tx = {
    employees: { findFirst: async () => employee },
    employee_bank_accounts: { findMany: async () => [] },
    audit_logs: { create: async () => { throw new Error('audit store unavailable'); } },
  };
  const db = { $transaction: (callback) => callback(tx) };
  await assert.rejects(
    employeeService.unmask(db, 'company-a', 'employee-a', { userId: 'hr-a' }),
    /DOCUMENT_ACCESS_AUDIT_FAILED/
  );
});


test('sensitive bank-account list returns masked display values, never ciphertext or plaintext', async () => {
  const { encrypt } = require('../shared/utils/encryption');
  const tx = {
    $queryRaw: async () => [{ id: 'employee-a' }],
    employee_bank_accounts: {
      findMany: async () => [{
        id: 'bank-a', bank_name: 'State Bank', account_number: encrypt('987654321012'),
        ifsc_code: 'SBIN0001234', account_type: 'savings', is_primary: true,
      }],
    },
    audit_logs: { create: async () => ({ id: 'audit-a' }) },
  };
  const db = { $transaction: (callback) => callback(tx) };
  const rows = await employeeService.getBankAccounts(db, 'company-a', 'employee-a', { userId: 'hr-a' });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, 'bank-a');
  assert.notEqual(rows[0].accountMasked, '987654321012');
  assert.equal(rows[0].accountMasked.endsWith('1012'), true);
  assert.equal(Object.hasOwn(rows[0], 'account_number'), false);
});
