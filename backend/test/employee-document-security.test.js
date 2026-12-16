'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const employeeService = require('../modules/employees/employees.service');
const { checkSensitivePermission } = require('../shared/middleware/permission');

const routes = fs.readFileSync(path.join(__dirname, '../modules/employees/employees.routes.js'), 'utf8');

test('employee document metadata route requires sensitive-view permission', () => {
  assert.match(
    routes,
    /router\.get\('\/:id\/documents',\s*checkSensitivePermission\('employees', 'view_sensitive'\),\s*ctrl\.getDocuments\)/
  );
  assert.doesNotMatch(
    routes,
    /router\.get\('\/:id\/documents',\s*checkPermission\('employees', 'view'\)/
  );
});

test('employee document creator cannot self-assert verification', async () => {
  let created;
  const db = {
    employees: {
      findFirst: async ({ where }) => {
        assert.deepEqual(where, { id: 'employee-1', company_id: 'company-1', deleted_at: null });
        return { id: 'employee-1' };
      },
    },
    employee_documents: {
      create: async ({ data }) => {
        created = data;
        return { id: 'document-1', ...data };
      },
    },
  };

  await employeeService.addDocument(db, 'company-1', 'employee-1', {
    documentType: 'identity',
    documentName: 'Identity proof',
    documentNumber: 'masked-in-test',
    fileUrl: 'private-object-reference',
    isVerified: true,
  });

  assert.equal(created.is_verified, false);
});


test('employee bank account writes require the separate sensitive-edit permission', () => {
  for (const route of [
    /router\.post\(\s*'\/:id\/bank',\s*requireSetupComplete,\s*checkSensitivePermission\('employees', 'edit_sensitive'\),\s*ctrl\.addBankAccount\s*\)/,
    /router\.put\(\s*'\/:id\/bank\/:bid',\s*requireSetupComplete,\s*checkSensitivePermission\('employees', 'edit_sensitive'\),\s*ctrl\.updateBankAccount\s*\)/,
    /router\.delete\(\s*'\/:id\/bank\/:bid',\s*requireSetupComplete,\s*checkSensitivePermission\('employees', 'edit_sensitive'\),\s*ctrl\.deleteBankAccount\s*\)/,
  ]) assert.match(routes, route);
});


function invokeSensitiveEdit(role, permissions, isPlatformAdmin = false) {
  let nextCalled = false;
  let statusCode;
  let body;
  const req = { user: { role, permissions, is_platform_admin: isPlatformAdmin } };
  const res = {
    status(code) { statusCode = code; return this; },
    json(value) { body = value; return this; },
  };
  checkSensitivePermission('employees', 'edit_sensitive')(req, res, () => { nextCalled = true; });
  return { nextCalled, statusCode, body };
}

test('ordinary employee-edit permission does not authorize sensitive bank mutations', () => {
  for (const role of ['HR Admin', 'HR Manager', 'Super Admin', 'Manager', 'Employee']) {
    const result = invokeSensitiveEdit(role, { employees: { edit: true, view_sensitive: true } });
    assert.equal(result.nextCalled, false, role);
    assert.equal(result.statusCode, 403);
  }
});

test('only explicit sensitive editor permission or trusted platform-admin context authorizes bank mutations', () => {
  assert.equal(
    invokeSensitiveEdit('HR Admin', { employees: { edit_sensitive: true } }).nextCalled,
    true
  );
  assert.equal(invokeSensitiveEdit('Super Admin', {}, true).nextCalled, true);
});
