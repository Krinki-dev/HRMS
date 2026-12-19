'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const requireCompanyEmployee = require('../modules/employees/employeeOwnership.middleware');

const routes = fs.readFileSync(path.join(__dirname, '../modules/employees/employees.routes.js'), 'utf8');

test('all nested employee resources share the dynamic parent company-ownership guard', () => {
  assert.match(routes, /const requireCompanyEmployee = require\('\.\/employeeOwnership\.middleware'\)/);
  assert.match(routes, /router\.use\('\/:id',[\s\S]*?requireCompanyEmployee\(req, res, next\)/);
  for (const resource of ['addresses', 'education', 'family', 'prev-employment']) {
    assert.match(routes, new RegExp(`router\\.(?:get|post|put|delete)\\(['"]/:id/${resource}\\b`));
  }
  const middleware = fs.readFileSync(path.join(__dirname, '../modules/employees/employeeOwnership.middleware.js'), 'utf8');
  assert.match(middleware, /id: req\.params\.id/);
  assert.match(middleware, /company_id: req\.user\.companyId/);
  assert.match(middleware, /deleted_at: null/);
});

test('nested employee ownership middleware rejects foreign or deleted employees before child handlers', async () => {
  let nextCalled = false;
  let query;
  const res = {
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return body; },
  };
  await requireCompanyEmployee({
    params: { id: 'employee-b' },
    user: { companyId: 'company-a' },
    db: { employees: { findFirst: async (args) => { query = args; return null; } } },
  }, res, () => { nextCalled = true; });
  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 404);
  assert.deepEqual(query.where, { id: 'employee-b', company_id: 'company-a', deleted_at: null });
});

test('nested employee ownership middleware forwards only a verified parent employee', async () => {
  let nextCalled = false;
  const req = {
    params: { id: 'employee-a' },
    user: { companyId: 'company-a' },
    db: { employees: { findFirst: async () => ({ id: 'employee-a' }) } },
  };
  await requireCompanyEmployee(req, {}, () => { nextCalled = true; });
  assert.equal(nextCalled, true);
  assert.deepEqual(req.employee, { id: 'employee-a' });
});

test('nested employee ownership middleware fails closed without authenticated company context', async () => {
  let queryCalled = false;
  const res = {
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return body; },
  };
  await requireCompanyEmployee({
    params: { id: 'employee-a' },
    user: {},
    db: { employees: { findFirst: async () => { queryCalled = true; return { id: 'employee-a' }; } } },
  }, res, () => {});
  assert.equal(queryCalled, false);
  assert.equal(res.statusCode, 401);
});
