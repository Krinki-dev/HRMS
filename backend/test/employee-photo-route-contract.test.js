'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const employeeApi = fs.readFileSync(path.join(root, '../frontend/src/services/employeeApi.js'), 'utf8');
const employeeRoutes = fs.readFileSync(path.join(root, 'modules/employees/employees.routes.js'), 'utf8');
const employeeService = fs.readFileSync(path.join(root, 'modules/employees/employees.service.js'), 'utf8');
const employeeController = fs.readFileSync(path.join(root, 'modules/employees/employees.controller.js'), 'utf8');
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const commonUi = fs.readFileSync(path.join(root, '../frontend/src/components/ui/Common.jsx'), 'utf8');
const authService = fs.readFileSync(path.join(root, 'modules/auth/auth.service.js'), 'utf8');
const authRoutes = fs.readFileSync(path.join(root, 'modules/auth/auth.routes.js'), 'utf8');
const leaveService = fs.readFileSync(path.join(root, 'modules/leave/leave.service.js'), 'utf8');
const photoValidation = require('../modules/employees/employeeDocumentValidation');
const employeeServiceModule = require('../modules/employees/employees.service');

test('employee photo upload frontend contract matches the authenticated backend route', () => {
  assert.match(employeeApi, /uploadPhoto:\s*\(id,\s*file\)\s*=>\s*\{/);
  assert.match(employeeApi, /api\.put\(\`\/employees\/\$\{id\}\/photo\`,\s*fd/);
  assert.doesNotMatch(employeeApi, /api\.post\(\`\/employees\/\$\{id\}\/photo\`,\s*fd/);
  assert.match(employeeApi, /fd\.append\('photo',\s*file\)/);
  assert.match(employeeRoutes, /router\.put\(\s*'\/:id\/photo'/);
});


test('employee photo reads require the authenticated company and employees.view permission', () => {
  assert.match(employeeRoutes, /router\.use\(auth\);[\s\S]*router\.use\(requireCompanyContext\);/);
  assert.match(employeeRoutes, /router\.get\('\/:id\/photo',\s*checkPermission\('employees',\s*'view'\),\s*ctrl\.getPhoto\)/);
  assert.match(employeeController, /svc\.getPhotoSource\(req\.db,\s*req\.user\.companyId,\s*req\.params\.id\)/);
  assert.match(employeeService, /where:\s*\{\s*id,\s*company_id:\s*companyId,\s*deleted_at:\s*null\s*\}/);
  assert.match(employeeService, /employee_photo_consents\.findFirst\([\s\S]*?withdrawn_at:\s*null/);
});

test('employee photo delivery rejects unsafe paths and verifies static-root separation', () => {
  assert.match(employeeService, /filename !== path\.basename\(filename\)/);
  assert.match(employeeService, /new RegExp\('\^photo_' \+ id \+ '_\[0-9\]\+/);
  assert.match(employeeController, /Cache-Control',\s*'private, no-store'/);
  assert.match(employeeController, /X-Content-Type-Options',\s*'nosniff'/);
  assert.match(employeeController, /validateEmployeePhotoBuffer\(buffer, mimeType\)/);
  assert.match(employeeController, /res\.send\(buffer\)/);
  assert.match(server, /app\.use\('\/uploads',\s*express\.static\(require\('path'\)\.join\(__dirname, 'uploads'\)\)\)/);
  const photoDirectory = path.resolve(root, '../uploads/employees');
  const staticDirectory = path.resolve(root, 'uploads');
  assert.notEqual(photoDirectory, staticDirectory);
});

test('employee photo URLs use authenticated API and Avatar falls back safely', () => {
  assert.match(employeeService, /photoUrl:\s*e\.photo_url\s*\?\s*`\/employees\/\$\{e\.id\}\/photo`\s*:\s*null/);
  assert.match(authService, /photoUrl:\s*user\.employee\.photo_url\s*\?\s*`\/employees\/\$\{user\.employee\.id\}\/photo`\s*:\s*null/);
  assert.match(authRoutes, /photoUrl:\s*user\.employee\.photo_url\s*\?\s*`\/employees\/\$\{user\.employee\.id\}\/photo`\s*:\s*null/);
  assert.match(leaveService, /photoUrl:\s*l\.employee\.photo_url\s*\?\s*`\/employees\/\$\{l\.employee\.id\}\/photo`\s*:\s*null/);
  assert.match(commonUi, /api\.get\(photoUrl,\s*\{\s*responseType:\s*'blob'\s*\}\)/);
  assert.match(commonUi, /URL\.revokeObjectURL\(objectUrl\)/);
});


test('employee photo upload validates image signatures and scans before updating the photo record', () => {
  const { validateEmployeePhotoBuffer } = photoValidation;
  assert.equal(validateEmployeePhotoBuffer(Buffer.from([0xff, 0xd8, 0xff, 0x00]), 'image/jpeg'), true);
  assert.equal(validateEmployeePhotoBuffer(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), 'image/png'), true);
  assert.equal(validateEmployeePhotoBuffer(Buffer.from('RIFFxxxxWEBP'), 'image/webp'), true);
  assert.equal(validateEmployeePhotoBuffer(Buffer.from('GIF89a'), 'image/gif'), true);
  assert.equal(validateEmployeePhotoBuffer(Buffer.from('%PDF-1.7'), 'image/png'), false);
  assert.equal(validateEmployeePhotoBuffer(Buffer.alloc(0), 'image/jpeg'), false);
  assert.equal(validateEmployeePhotoBuffer(Buffer.alloc(5 * 1024 * 1024 + 1), 'image/jpeg'), false);

  const uploadHandler = employeeController.slice(employeeController.indexOf('uploadPhoto: wrap'), employeeController.indexOf('getBankAccounts: wrap'));
  assert.match(uploadHandler, /validateEmployeePhotoBuffer\(buffer, req\.file\.mimetype\)/);
  assert.match(uploadHandler, /buffer = stripEmployeePhotoMetadata\(buffer, req\.file\.mimetype\)/);
  assert.ok(uploadHandler.indexOf('stripEmployeePhotoMetadata') < uploadHandler.indexOf('clamavScanner.scanBuffer'));
  assert.ok(uploadHandler.indexOf('clamavScanner.scanBuffer') < uploadHandler.indexOf('minio.uploadFile'));
  assert.match(uploadHandler, /clamavScanner\.scanBuffer\(buffer\)/);
  assert.ok(uploadHandler.indexOf('clamavScanner.scanBuffer') < uploadHandler.indexOf('svc.updatePhoto'));
  assert.match(uploadHandler, /minio\.uploadFile\(/);
  assert.match(uploadHandler, /minio\.deleteFile\(objectName\)/);
  assert.doesNotMatch(uploadHandler, /req\.file\.path/);
});


test('employee photo file resolution scopes company ownership and rejects unsafe stored paths', async () => {
  const companyId = 'company-1';
  const employeeId = 'employee-123';
  const filename = `photo_${employeeId}_1700000000000.jpg`;
  const originalStat = fs.promises.stat;
  let capturedWhere = null;
  fs.promises.stat = async () => ({ isFile: () => true });

  try {
    const db = {
      employees: {
        findFirst: async ({ where }) => {
          capturedWhere = where;
          return { id: employeeId, photo_url: `/uploads/employees/${filename}` };
        },
      },
    };
    const resolved = await employeeServiceModule.getPhotoFilePath(db, companyId, employeeId);
    assert.equal(resolved, path.resolve(__dirname, '../../uploads/employees', filename));
    assert.deepEqual(capturedWhere, { id: employeeId, company_id: companyId, deleted_at: null });

    await assert.rejects(
      employeeServiceModule.getPhotoFilePath({ employees: { findFirst: async () => null } }, companyId, employeeId),
      { message: 'NOT_FOUND' }
    );

    for (const photoUrl of [
      '/uploads/employees/../secret.jpg',
      '/uploads/employees/photo-another-employee-1700000000000.jpg',
      'https://example.invalid/photo.jpg',
    ]) {
      await assert.rejects(
        employeeServiceModule.getPhotoFilePath({
          employees: { findFirst: async () => ({ id: employeeId, photo_url: photoUrl }) },
        }, companyId, employeeId),
        { message: 'NOT_FOUND' }
      );
    }
  } finally {
    fs.promises.stat = originalStat;
  }
});
