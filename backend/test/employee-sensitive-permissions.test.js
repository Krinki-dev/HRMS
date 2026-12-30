'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const routes = fs.readFileSync(
  path.join(__dirname, '../modules/employees/employees.routes.js'),
  'utf8'
);

test('employee create and update require sensitive permission for supported government identifiers', () => {
  const expected = "checkSensitivePayloadPermission('employees', 'edit_sensitive', ['panNumber', 'uanNumber', 'esiIpNumber', 'disabilityStatus'])";
  const createStart = routes.indexOf("router.post(\n  '/',");
  const createEnd = routes.indexOf("\n);", createStart);
  const createRoute = routes.slice(createStart, createEnd);
  assert.ok(createRoute.includes(expected));
  const updateStart = routes.indexOf("router.put(\n  '/:id',");
  const updateEnd = routes.indexOf("\n);", updateStart);
  const updateRoute = routes.slice(updateStart, updateEnd);
  assert.ok(updateRoute.includes(expected));
  assert.ok(!createRoute.includes("'aadhaarNumber'"));
  assert.ok(!updateRoute.includes("'aadhaarNumber'"));
});

test('employee bank account create and update require sensitive permission', () => {
  const postStart = routes.indexOf("router.post(\n  '/:id/bank',");
  const postEnd = routes.indexOf("\n);", postStart);
  assert.match(routes.slice(postStart, postEnd), /checkSensitivePayloadPermission\('employees', 'edit_sensitive', \['accountNumber'\]\)/);

  const putStart = routes.indexOf("router.put(\n  '/:id/bank/:bid',");
  const putEnd = routes.indexOf("\n);", putStart);
  assert.match(routes.slice(putStart, putEnd), /checkSensitivePayloadPermission\('employees', 'edit_sensitive', \['accountNumber'\]\)/);
});


test('all employee bank-account mutations require strict sensitive-write permission', () => {
  for (const [method, route] of [
    ['post', "'/:id/bank'"],
    ['put', "'/:id/bank/:bid'"],
    ['delete', "'/:id/bank/:bid'"],
  ]) {
    const start = routes.indexOf(`router.${method}(\n  ${route},`);
    const end = routes.indexOf("\n);", start);
    assert.notEqual(start, -1, `missing bank ${method.toUpperCase()} route`);
    assert.match(routes.slice(start, end), /checkSensitivePermission\('employees', 'edit_sensitive'\)/);
  }
});

const { checkSensitivePayloadPermission, checkSensitivePermission } = require('../shared/middleware/permission');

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


const { validateEmployeeDocumentBuffer } = require('../modules/employees/employeeDocumentValidation');

test('employee document validation checks file signatures, not only client MIME types', () => {
  assert.equal(validateEmployeeDocumentBuffer(Buffer.from('%PDF-1.7 test'), 'application/pdf'), true);
  assert.equal(validateEmployeeDocumentBuffer(Buffer.from('not a PDF'), 'application/pdf'), false);
  assert.equal(validateEmployeeDocumentBuffer(Buffer.from([0xff, 0xd8, 0xff, 0x00]), 'image/jpeg'), true);
  assert.equal(validateEmployeeDocumentBuffer(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), 'image/png'), true);
  assert.equal(validateEmployeeDocumentBuffer(Buffer.from('%PDF-1.7'), 'image/png'), false);
  assert.equal(validateEmployeeDocumentBuffer(Buffer.alloc(0), 'application/pdf'), false);
});

test('employee document upload invokes fail-closed malware scanning before MinIO storage', () => {
  const controller = fs.readFileSync(path.join(__dirname, '../modules/employees/employees.controller.js'), 'utf8');
  assert.match(controller, /clamavScanner\.scanBuffer\(req\.file\.buffer\)/);
  assert.ok(controller.indexOf('clamavScanner.scanBuffer') < controller.indexOf('minio.uploadFile'));
});

test('tenant admin role does not bypass strict sensitive bank-write permission', () => {
  const middleware = checkSensitivePermission('employees', 'edit_sensitive');
  let nextCalled = false;
  const res = {
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return body; },
  };
  middleware({ user: { role: 'admin', permissions: {} } }, res, () => { nextCalled = true; });
  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 403);

  let explicitlyAllowed = false;
  middleware({ user: { role: 'admin', permissions: { employees: { edit_sensitive: true } } } }, {}, () => { explicitlyAllowed = true; });
  assert.equal(explicitlyAllowed, true);
});


test('employee PII and bank details stay masked until audited sensitive reveal', () => {
  const service = fs.readFileSync(path.join(__dirname, '../modules/employees/employees.service.js'), 'utf8');
  const formatterStart = service.indexOf('const formatEmployee =');
  const formatterEnd = service.indexOf('const employeeInclude =', formatterStart);
  assert.ok(formatterStart >= 0 && formatterEnd > formatterStart);
  assert.doesNotMatch(service.slice(formatterStart, formatterEnd), /account_number|bankAccounts/);
  assert.match(service, /aadhaarMasked:\s+e\.aadhaar_number \? mask\(decrypt\(e\.aadhaar_number\)/);
  assert.match(service, /panMasked:\s+e\.pan_number \? mask\(decrypt\(e\.pan_number\)/);
  assert.match(service, /uanMasked:\s+e\.uan_number \? mask\(decrypt\(e\.uan_number\)/);
  assert.match(service, /esiIpMasked:\s+e\.esi_ip_number \? mask\(decrypt\(e\.esi_ip_number\)/);
  assert.match(service, /uan_number:\s+data\.uanNumber \? encrypt\(/);
  assert.match(service, /esi_ip_number:\s+data\.esiIpNumber \? encrypt\(/);
  assert.match(service, /uan_number:\s+data\.uanNumber !== undefined \? \(data\.uanNumber \? encrypt\(/);
  assert.match(service, /esi_ip_number:\s+data\.esiIpNumber !== undefined \? \(data\.esiIpNumber \? encrypt\(/);
  assert.match(service, /bankAccounts: bankAccounts\.map/);
  assert.match(service, /bank_account_numbers/);

  const unmaskStart = routes.indexOf("router.get('/:id/unmask'");
  const unmaskEnd = routes.indexOf('\n', unmaskStart);
  assert.match(routes.slice(unmaskStart, unmaskEnd), /checkPermission\('employees', 'view'\)/);
  assert.match(routes.slice(unmaskStart, unmaskEnd), /checkSensitivePermission\('employees', 'view_sensitive'\)/);
});


test('audited employee sensitive reveal decrypts Aadhaar, PAN, and bank account data', async () => {
  const employeeService = require('../modules/employees/employees.service');
  const { encrypt } = require('../shared/utils/encryption');
  let audit;
  const tx = {
    employees: {
      findFirst: async () => ({
        id: 'employee-a',
        company_id: 'company-a',
        employee_code: 'A-001',
        aadhaar_number: encrypt('123456789012'),
        pan_number: encrypt('ABCDE1234F'),
        uan_number: encrypt('100200300400'),
        esi_ip_number: encrypt('123456789012'),
      }),
    },
    employee_bank_accounts: {
      findMany: async () => [{
        id: 'bank-a',
        bank_name: 'State Bank',
        ifsc_code: 'SBIN0001234',
        account_number: encrypt('987654321012'),
      }],
    },
    audit_logs: { create: async ({ data }) => { audit = data; return data; } },
  };
  const db = { $transaction: (callback) => callback(tx) };

  const revealed = await employeeService.unmask(db, 'company-a', 'employee-a', { userId: 'hr-a' });
  assert.equal(revealed.aadhaarNumber, '123456789012');
  assert.equal(revealed.panNumber, 'ABCDE1234F');
  assert.equal(revealed.uanNumber, '100200300400');
  assert.equal(revealed.esiIpNumber, '123456789012');
  assert.equal(revealed.bankAccounts[0].accountNumber, '987654321012');
  assert.ok(audit.new_values || audit.newValues || audit.action === 'view_sensitive');
});
