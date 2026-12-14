'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const payrollService = require('../modules/payroll/payroll.service');
const { encrypt } = require('../shared/utils/encryption');
const fs = require('node:fs');
const path = require('node:path');

test('bank transfer report decrypts bank account details for the protected export', async () => {
  const accountNumber = '123456789012';
  const db = {
    payroll_runs: {
      findFirst: async () => ({ id: 'run-a', company_id: 'company-a', month: 11, year: 2026 }),
    },
    payslips: {
      findMany: async () => [{
        id: 'payslip-a',
        employee: {
          first_name: 'Asha',
          bank_accounts: [{
            bank_name: 'State Bank',
            ifsc_code: 'SBIN0001234',
            account_number: encrypt(accountNumber),
          }],
        },
      }],
    },
  };

  const result = await payrollService.bankTransferReport(db, 'company-a', 11, 2026);
  assert.equal(result.payslips[0].employee.bank_accounts[0].account_number, accountNumber);
});

test('bank transfer report route requires explicit employee sensitive-data permission', () => {
  const routes = fs.readFileSync(path.join(__dirname, '../modules/payroll/payroll.routes.js'), 'utf8');
  assert.match(
    routes,
    /router\.get\('\/reports\/bank-transfer', checkPermission\('payroll', 'view'\), checkSensitivePermission\('employees', 'view_sensitive'\), c\.bankTransferReport\)/
  );
});
