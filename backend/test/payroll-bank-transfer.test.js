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


test('employee self-service payslips require an active employee bound to the authenticated company', () => {
  const routes = fs.readFileSync(path.join(__dirname, '../modules/payroll/payroll.routes.js'), 'utf8');
  const helperStart = routes.indexOf('async function requireActiveSessionEmployee');
  const helperEnd = routes.indexOf("router.get('/my-payslips'", helperStart);
  const helper = routes.slice(helperStart, helperEnd);
  assert.match(helper, /company_id: req\.user\.companyId/);
  assert.match(helper, /deleted_at: null/);
  assert.match(helper, /status: \{ in: \['active', 'probation', 'notice'\] \}/);

  const listStart = routes.indexOf("router.get('/my-payslips',");
  const detailStart = routes.indexOf("router.get('/my-payslips/:month/:year'", listStart);
  const dashboardStart = routes.indexOf("router.get('/dashboard'", detailStart);
  assert.match(routes.slice(listStart, detailStart), /requireActiveSessionEmployee\(req, res\)/);
  assert.match(routes.slice(detailStart, dashboardStart), /requireActiveSessionEmployee\(req, res\)/);
  assert.match(routes, /function serializeSelfServicePayslip/);
  const serializerStart = routes.indexOf('function serializeSelfServicePayslip');
  const serializerEnd = routes.indexOf('async function requireActiveSessionEmployee', serializerStart);
  assert.doesNotMatch(routes.slice(serializerStart, serializerEnd), /pdf_url|employee_id|payroll_run_id|deleted_at/);
});


test('PF and ESI statutory reports require employee sensitive-data permission', () => {
  const routes = fs.readFileSync(path.join(__dirname, '../modules/payroll/payroll.routes.js'), 'utf8');
  assert.match(routes, /router\.get\('\/reports\/pf-statement',\s*checkPermission\('payroll', 'view'\), checkSensitivePermission\('employees', 'view_sensitive'\), c\.pfStatement\)/);
  assert.match(routes, /router\.get\('\/reports\/esi-statement',\s*checkPermission\('payroll', 'view'\), checkSensitivePermission\('employees', 'view_sensitive'\), c\.esiStatement\)/);
});


test('PF and ESI payroll statements decrypt statutory identifiers for protected exports', async () => {
  const db = {
    payroll_runs: {
      findFirst: async () => ({ id: 'run-a', company_id: 'company-a', month: 11, year: 2026, status: 'locked' }),
    },
    payslips: {
      findMany: async ({ where }) => [{
        id: 'payslip-a',
        pf_employee: where.pf_employee ? 1200 : 0,
        pf_employer: where.pf_employee ? 1200 : 0,
        esi_employee: where.esi_employee ? 500 : 0,
        esi_employer: where.esi_employee ? 1000 : 0,
        employee: {
          first_name: 'Asha',
          last_name: 'Rao',
          employee_code: 'A-001',
          uan_number: encrypt('100200300400'),
          esi_ip_number: encrypt('123456789012'),
        },
      }],
    },
  };

  const pf = await payrollService.pfStatement(db, 'company-a', 11, 2026);
  const esi = await payrollService.esiStatement(db, 'company-a', 11, 2026);
  assert.equal(pf.payslips[0].employee.uan_number, '100200300400');
  assert.equal(esi.payslips[0].employee.esi_ip_number, '123456789012');
});
