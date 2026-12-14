'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const routes = fs.readFileSync(
  path.join(__dirname, '../modules/employees/employees.routes.js'),
  'utf8'
);

test('employee create and update require sensitive permission for government identifiers', () => {
  const createStart = routes.indexOf("router.post(\n  '/',");
  const createEnd = routes.indexOf("\n);", createStart);
  const createRoute = routes.slice(createStart, createEnd);
  assert.match(createRoute, /checkSensitivePayloadPermission\('employees', 'edit_sensitive', \['aadhaarNumber', 'panNumber', 'uanNumber', 'esiIpNumber', 'disabilityStatus'\]\)/);

  const updateStart = routes.indexOf("router.put(\n  '/:id',");
  const updateEnd = routes.indexOf("\n);", updateStart);
  const updateRoute = routes.slice(updateStart, updateEnd);
  assert.match(updateRoute, /checkSensitivePayloadPermission\('employees', 'edit_sensitive', \['aadhaarNumber', 'panNumber', 'uanNumber', 'esiIpNumber', 'disabilityStatus'\]\)/);
});

test('employee bank account create and update require sensitive permission', () => {
  const postStart = routes.indexOf("router.post(\n  '/:id/bank',");
  const postEnd = routes.indexOf("\n);", postStart);
  assert.match(routes.slice(postStart, postEnd), /checkSensitivePayloadPermission\('employees', 'edit_sensitive', \['accountNumber'\]\)/);

  const putStart = routes.indexOf("router.put(\n  '/:id/bank/:bid',");
  const putEnd = routes.indexOf("\n);", putStart);
  assert.match(routes.slice(putStart, putEnd), /checkSensitivePayloadPermission\('employees', 'edit_sensitive', \['accountNumber'\]\)/);
});


const { checkSensitivePayloadPermission } = require('../shared/middleware/permission');

test('sensitive payload gate checks top-level fields, including explicit clears', () => {
  const middleware = checkSensitivePayloadPermission('employees', 'edit_sensitive', ['aadhaarNumber']);
  let nextCalled = false;
  let statusCode;
  let responseBody;
  const req = { body: { aadhaarNumber: null }, user: { permissions: {} } };
  const res = {
    status(code) { statusCode = code; return this; },
    json(body) { responseBody = body; return body; },
  };

  middleware(req, res, () => { nextCalled = true; });
  assert.equal(nextCalled, false);
  assert.equal(statusCode, 403);
  assert.equal(responseBody.success, false);
});

test('sensitive payload gate checks bulk rows and permits ordinary non-sensitive updates', () => {
  const middleware = checkSensitivePayloadPermission('employees', 'edit_sensitive', ['panNumber']);
  let nextCalled = false;
  const deniedRes = {
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return body; },
  };
  middleware({ body: { rows: [{ firstName: 'Asha', panNumber: '' }] }, user: { permissions: {} } }, deniedRes, () => { nextCalled = true; });
  assert.equal(nextCalled, false);
  assert.equal(deniedRes.statusCode, 403);

  let ordinaryNext = false;
  middleware({ body: { firstName: 'Asha' }, user: { permissions: {} } }, {}, () => { ordinaryNext = true; });
  assert.equal(ordinaryNext, true);
});


test('employee document uploads are stored privately and downloads require sensitive permission', () => {
  assert.match(routes, /storage: multer\.memoryStorage\(\)/);
  assert.match(routes, /documentUpload\.single\('document'\)/);
  const downloadStart = routes.indexOf("router.get(\n  '/:id/documents/:did/download'");
  const downloadEnd = routes.indexOf("\n);", downloadStart);
  const downloadRoute = routes.slice(downloadStart, downloadEnd);
  assert.match(downloadRoute, /checkPermission\('employees', 'view'\)/);
  assert.match(downloadRoute, /checkSensitivePermission\('employees', 'view_sensitive'\)/);
  assert.match(downloadRoute, /ctrl\.downloadDocument/);
  const controller = fs.readFileSync(path.join(__dirname, '../modules/employees/employees.controller.js'), 'utf8');
  assert.match(controller, /minio\.uploadFile\([\s\S]*'employee-documents'/);
  assert.match(controller, /minio\.minioClient\.getObject/);
});
