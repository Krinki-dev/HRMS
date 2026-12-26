'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const employeeService = require('../modules/employees/employees.service');
const employeeController = require('../modules/employees/employees.controller');
const minio = require('../shared/utils/minio');
const { checkSensitivePermission } = require('../shared/middleware/permission');
const { validateEmployeeDocumentObjectKey } = require('../modules/employees/employeeDocumentValidation');
const controller = fs.readFileSync(path.join(__dirname, '../modules/employees/employees.controller.js'), 'utf8');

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
  const tx = {
    $queryRaw: async (strings, ...values) => {
      assert.match(strings.join('?'), /FOR SHARE/);
      assert.deepEqual(values, ['employee-1', 'company-1']);
      return [{ id: 'employee-1' }];
    },
    employee_documents: {
      create: async ({ data }) => {
        created = data;
        return { id: 'document-1', ...data };
      },
    },
  };
  const db = { $transaction: async (callback) => callback(tx) };

  await employeeService.addDocument(db, 'company-1', 'employee-1', {
    documentType: 'identity',
    documentName: 'Identity proof',
    documentNumber: 'masked-in-test',
    fileUrl: 'company-1/employee-documents/document-1.pdf',
    isVerified: true,
  });

  assert.equal(created.is_verified, false);
  assert.deepEqual(created.employee, { connect: { id: 'employee-1' } });
  assert.equal(created.document_number, 'masked-in-test');
  assert.equal(created.file_name, '');
});

function assertBankRouteRequiresSensitiveEdit(method, routePath, handler) {
  const marker = `router.${method}`;
  const routeStart = routes.lastIndexOf(marker, routes.indexOf(`'${routePath}'`));
  const handlerIndex = routes.indexOf(handler, routeStart);
  assert.ok(routeStart >= 0 && handlerIndex > routeStart, `route ${method} ${routePath} exists`);
  const route = routes.slice(routeStart, handlerIndex);
  assert.ok(route.includes("checkSensitivePermission('employees', 'edit_sensitive')"), route);
}

test('employee bank account writes require the separate sensitive-edit permission', () => {
  assertBankRouteRequiresSensitiveEdit('post', '/:id/bank', 'ctrl.addBankAccount');
  assertBankRouteRequiresSensitiveEdit('put', '/:id/bank/:bid', 'ctrl.updateBankAccount');
  assertBankRouteRequiresSensitiveEdit('delete', '/:id/bank/:bid', 'ctrl.deleteBankAccount');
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


test('employee document downloads require an object key under the authenticated company prefix', () => {
  assert.equal(validateEmployeeDocumentObjectKey('company-a', 'company-a/employee-documents/doc-1.pdf'), true);
  assert.equal(validateEmployeeDocumentObjectKey('company-a', 'company-b/employee-documents/doc-2.pdf'), false);
  assert.equal(validateEmployeeDocumentObjectKey('company-a', 'employee-documents/doc-3.pdf'), false);
  assert.equal(validateEmployeeDocumentObjectKey('company-a', 'https://storage.example/doc-4.pdf'), false);
  assert.equal(validateEmployeeDocumentObjectKey('', 'company-a/employee-documents/doc-1.pdf'), false);

  const guardIndex = controller.indexOf('validateEmployeeDocumentObjectKey(req.user.companyId, document.file_url)');
  const objectReadIndex = controller.indexOf('minio.minioClient.getObject(minio.BUCKET_NAME, document.file_url');
  assert.ok(guardIndex >= 0 && objectReadIndex > guardIndex, 'company prefix must be validated before MinIO object access');
});


test('employee document download rejects a foreign-company object key before MinIO access', async () => {
  const originalGetDocumentFile = employeeService.getDocumentFile;
  const originalGetObject = minio.minioClient.getObject;
  let minioReadCalled = false;
  employeeService.getDocumentFile = async () => ({
    id: 'document-a',
    file_url: 'company-b/employee-documents/private.pdf',
    file_name: 'private.pdf',
  });
  minio.minioClient.getObject = () => { minioReadCalled = true; };

  const res = {
    statusCode: null,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };

  try {
    await employeeController.downloadDocument({
      db: {},
      user: { companyId: 'company-a' },
      params: { id: 'employee-a', did: 'document-a' },
    }, res);
    assert.equal(res.statusCode, 404);
    assert.equal(minioReadCalled, false);
  } finally {
    employeeService.getDocumentFile = originalGetDocumentFile;
    minio.minioClient.getObject = originalGetObject;
  }
});


test('employee document creation rejects an object key owned by another company', async () => {
  let createCalled = false;
  const db = {
    employees: { findFirst: async () => ({ id: 'employee-a' }) },
    employee_documents: { create: async () => { createCalled = true; } },
  };

  await assert.rejects(
    employeeService.addDocument(db, 'company-a', 'employee-a', {
      documentType: 'identity',
      documentName: 'Foreign object reference',
      fileUrl: 'company-b/employee-documents/private.pdf',
    }),
    { message: 'INVALID_DOCUMENT_STORAGE_OWNERSHIP' },
  );
  assert.equal(createCalled, false);
});


test('employee document metadata redacts object keys outside the authenticated company prefix', async () => {
  let auditData;
  const tx = {
    $queryRaw: async (strings, ...values) => {
      assert.match(strings.join('?'), /FOR SHARE/);
      assert.deepEqual(values, ['employee-a', 'company-a']);
      return [{ id: 'employee-a' }];
    },
    employee_documents: {
      findMany: async () => [
        { id: 'foreign-doc', file_url: 'company-b/employee-documents/private.pdf' },
        { id: 'owned-doc', file_url: 'company-a/employee-documents/owned.pdf' },
      ],
    },
    audit_logs: { create: async ({ data }) => { auditData = data; } },
  };
  const db = { $transaction: async (callback) => callback(tx) };

  const documents = await employeeService.getDocuments(db, 'company-a', 'employee-a', { userId: 'actor-1', ip: '127.0.0.1' });
  assert.equal(documents.find((document) => document.id === 'foreign-doc').file_url, null);
  assert.equal(documents.find((document) => document.id === 'owned-doc').file_url, 'company-a/employee-documents/owned.pdf');
  assert.equal(auditData.action, 'view_sensitive');
  assert.equal(auditData.record_type, 'employee_documents');
  assert.equal(auditData.user_id, 'actor-1');
  assert.deepEqual(JSON.parse(auditData.new_values), { employee_id: 'employee-a', documentCount: 2 });
});


test('employee bank-account reads fail closed unless the sensitive access audit commits', async () => {
  const tx = {
    $queryRaw: async () => [{ id: 'employee-a' }],
    employee_bank_accounts: { findMany: async () => [{ id: 'bank-a', account_number: 'encrypted-value' }] },
    audit_logs: { create: async ({ data }) => { assert.equal(data.action, 'view_sensitive'); assert.equal(data.record_type, 'employee_bank_accounts'); assert.equal(data.user_id, 'actor-a'); } },
  };
  const db = { $transaction: async (callback) => callback(tx) };
  const rows = await employeeService.getBankAccounts(db, 'company-a', 'employee-a', { userId: 'actor-a', ip: '127.0.0.1' });
  assert.equal(rows.length, 1);

  const failingDb = { $transaction: async (callback) => callback({
    $queryRaw: async () => [{ id: 'employee-a' }],
    employee_bank_accounts: { findMany: async () => [{ id: 'bank-a' }] },
    audit_logs: { create: async () => { throw new Error('audit storage unavailable'); } },
  }) };
  await assert.rejects(employeeService.getBankAccounts(failingDb, 'company-a', 'employee-a', { userId: 'actor-a' }), { message: 'DOCUMENT_ACCESS_AUDIT_FAILED' });
});

test('employee document downloads write an actor-attributed access audit before returning file metadata', async () => {
  let auditData;
  const tx = {
    $queryRaw: async () => [{ id: 'employee-a' }],
    employee_documents: { findFirst: async () => ({ id: 'doc-a', file_url: 'company-a/employee-documents/doc-a.pdf' }) },
    audit_logs: { create: async ({ data }) => { auditData = data; } },
  };
  const db = { $transaction: async (callback) => callback(tx) };
  const doc = await employeeService.getDocumentFile(db, 'company-a', 'employee-a', 'doc-a', { userId: 'actor-a', ip: '127.0.0.1' });
  assert.equal(doc.id, 'doc-a');
  assert.equal(auditData.action, 'view_sensitive');
  assert.equal(auditData.record_type, 'employee_document_download');
  assert.equal(auditData.record_id, 'doc-a');
  assert.deepEqual(JSON.parse(auditData.new_values), { employee_id: 'employee-a', access: 'download' });
});
