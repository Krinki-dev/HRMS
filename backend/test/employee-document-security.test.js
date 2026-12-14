'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const employeeService = require('../modules/employees/employees.service');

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
        assert.deepEqual(where, { id: 'employee-1', company_id: 'company-1' });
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
