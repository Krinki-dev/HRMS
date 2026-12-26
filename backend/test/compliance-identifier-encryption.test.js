'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const complianceService = require('../modules/compliance/compliance.service');
const { decrypt, encrypt } = require('../shared/utils/encryption');
const fs = require('node:fs');
const path = require('node:path');

test('compliance UAN updates encrypt the identifier before database persistence', async () => {
  let saved;
  const tx = {
    employees: {
      findMany: async ({ where }) => where.id.in.map((id) => ({ id })),
      updateMany: async ({ where, data }) => {
        saved = { where, data };
        return { count: 1 };
      },
    },
  };
  const db = { $transaction: (callback) => callback(tx) };

  const result = await complianceService.updateUAN(db, 'company-a', [
    { employeeId: 'employee-a', uanNumber: '100200300400' },
  ]);

  assert.deepEqual(result, { updated: 1 });
  assert.equal(saved.where.company_id, 'company-a');
  assert.notEqual(saved.data.uan_number, '100200300400');
  assert.equal(decrypt(saved.data.uan_number), '100200300400');
});

test('compliance PF and ESI summaries decrypt encrypted statutory identifiers', async () => {
  const db = {
    payroll_runs: {
      findFirst: async () => ({ id: 'run-a', status: 'locked' }),
    },
    payslips: {
      findMany: async ({ where }) => {
        assert.deepEqual(where.employee, { company_id: 'company-a', deleted_at: null });
        return [{
        employee_id: 'employee-a',
        basic: 2000000,
        gross: 3000000,
        pf_employee: where.pf_employee ? 240000 : 0,
        pf_employer: where.pf_employee ? 240000 : 0,
        esi_employee: where.esi_employee ? 22500 : 0,
        esi_employer: where.esi_employee ? 97500 : 0,
        employee: {
          id: 'employee-a',
          first_name: 'Asha',
          last_name: 'Rao',
          employee_code: 'A-001',
          uan_number: encrypt('100200300400'),
          esi_ip_number: encrypt('123456789012'),
        },
      }];
      },
    },
  };

  const pf = await complianceService.pfSummary(db, 'company-a', 11, 2026);
  const esi = await complianceService.esiSummary(db, 'company-a', 11, 2026);
  assert.equal(pf.employees[0].uan, '100200300400');
  assert.equal(esi.employees[0].ipNumber, '123456789012');
});


test('compliance PF/ESI views and UAN writes require employee sensitive permissions', () => {
  const routes = fs.readFileSync(path.join(__dirname, '../modules/compliance/compliance.routes.js'), 'utf8');
  assert.match(routes, /router\.get\s*\('\/pf',\s*can\('view'\),\s*perm\.checkSensitivePermission\('employees', 'view_sensitive'\)/);
  assert.match(routes, /router\.post\('\/pf\/ecr',\s*can\('create'\),\s*perm\.checkSensitivePermission\('employees', 'view_sensitive'\)/);
  assert.match(routes, /router\.put\s*\('\/pf\/uan',\s*can\('edit'\),\s*perm\.checkSensitivePermission\('employees', 'edit_sensitive'\)/);
  assert.match(routes, /router\.get\s*\('\/esi',\s*can\('view'\),\s*perm\.checkSensitivePermission\('employees', 'view_sensitive'\)/);
  assert.match(routes, /router\.post\('\/esi\/challan',\s*can\('create'\),\s*perm\.checkSensitivePermission\('employees', 'view_sensitive'\)/);
});


test('compliance PT, TDS and LWF employee-level outputs require sensitive-data permission', () => {
  const routes = fs.readFileSync(path.join(__dirname, '../modules/compliance/compliance.routes.js'), 'utf8');
  const routeLine = (method, pathName) => routes.split(/\r?\n/).find((line) =>
    line.includes('router.' + method) && line.includes("'" + pathName + "'")
  );
  const assertSensitiveRoute = (method, pathName, basePermission, handler) => {
    const line = routeLine(method, pathName);
    assert.ok(line, 'missing ' + method.toUpperCase() + ' ' + pathName + ' route');
    assert.ok(line.includes(basePermission), line);
    assert.ok(line.includes("perm.checkSensitivePermission('employees', 'view_sensitive')"), line);
    assert.ok(line.includes(handler), line);
  };

  assertSensitiveRoute('get', '/pt', "can('view')", 'ctrl.ptSummary');
  assertSensitiveRoute('post', '/pt/challan', "can('create')", 'ctrl.generatePTChallan');
  assertSensitiveRoute('get', '/tds', "can('view')", 'ctrl.tdsSummary');
  assertSensitiveRoute('get', '/lwf', "can('view')", 'ctrl.lwfSummary');
  assertSensitiveRoute('post', '/lwf/return', "can('create')", 'ctrl.generateLWFReturn');
});

test('Form 16 includes only locked or published payroll runs', async () => {
  let query;
  const db = {
    payslips: {
      findMany: async (args) => {
        query = args;
        return [];
      },
    },
  };

  const result = await complianceService.generateForm16(db, 'company-a', '2026-2027');
  assert.deepEqual(query.where.payroll_run, {
    is: {
      company_id: 'company-a',
      status: { in: ['locked', 'published'] },
    },
  });
  assert.deepEqual(result.employees, []);
});

test('LWF return exposes payroll status and rejects draft payroll', async () => {
  const db = {
    payroll_runs: {
      findFirst: async () => ({ id: 'run-a', status: 'draft' }),
    },
    payslips: {
      findMany: async () => [],
    },
  };

  const summary = await complianceService.lwfSummary(db, 'company-a', 5, 2027);
  assert.equal(summary.summary.payrollStatus, 'draft');
  await assert.rejects(
    () => complianceService.generateLWFReturn(db, 'company-a', 5, 2027),
    { message: 'PAYROLL_NOT_LOCKED' },
  );
});
