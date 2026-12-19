'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const requireCompanyEmployee = require('../modules/employees/employeeOwnership.middleware');

const routes = fs.readFileSync(path.join(__dirname, '../modules/employees/employees.routes.js'), 'utf8');

test('nested employee profile route groups register the shared company-ownership middleware', () => {
  assert.match(routes, /const requireCompanyEmployee = require\('\.\/employeeOwnership\.middleware'\)/);
  assert.match(routes, /router\.use\('\/:id',[\s\S]*?requireCompanyEmployee\(req, res, next\)/);
  for (const group of ['addresses', 'education', 'family', 'prev-employment']) {
    assert.match(routes, new RegExp(`router\\.(?:get|post|put|delete)\\(['"]/:id/${group}\\b`));
  }
});

test('parent ownership middleware runs after authentication and before nested handlers', () => {
  const authIndex = routes.indexOf('router.use(auth);');
  const guardIndex = routes.indexOf("router.use('/:id',");
  const firstNestedRoute = routes.indexOf("router.get('/:id/addresses/:type'");
  assert.ok(authIndex >= 0 && guardIndex > authIndex && firstNestedRoute > guardIndex);
});

test('parent ownership middleware scopes employee lookup to the authenticated company', async () => {
  let query;
  let nextCalled = false;
  const req = {
    user: { companyId: 'company-1' },
    params: { id: 'employee-1' },
    db: { employees: { findFirst: async (args) => { query = args.where; return { id: 'employee-1' }; } } },
  };
  const res = { status() { return this; }, json() { return this; } };
  await requireCompanyEmployee(req, res, () => { nextCalled = true; });
  assert.deepEqual(query, {
    id: 'employee-1',
    company_id: 'company-1',
    deleted_at: null,
  });
  assert.equal(req.employee.id, 'employee-1');
  assert.equal(nextCalled, true);
});

test('parent ownership middleware blocks foreign or deleted employees', async () => {
  let nextCalled = false;
  let statusCode;
  let response;
  const req = {
    user: { companyId: 'company-1' },
    params: { id: 'foreign-employee' },
    db: { employees: { findFirst: async () => null } },
  };
  const res = {
    status(code) { statusCode = code; return this; },
    json(value) { response = value; return this; },
  };
  await requireCompanyEmployee(req, res, () => { nextCalled = true; });
  assert.equal(nextCalled, false);
  assert.equal(statusCode, 404);
  assert.equal(response.code, 'ERR_NOT_FOUND');
});

test('parent ownership middleware fails closed without authenticated company context', async () => {
  let nextCalled = false;
  let statusCode;
  const req = { user: {}, params: { id: 'employee-1' }, db: { employees: { findFirst: async () => ({ id: 'employee-1' }) } } };
  const res = { status(code) { statusCode = code; return this; }, json() { return this; } };
  await requireCompanyEmployee(req, res, () => { nextCalled = true; });
  assert.equal(nextCalled, false);
  assert.equal(statusCode, 401);
});
