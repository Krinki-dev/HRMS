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
  assert.match(employeeController, /svc\.getPhotoFilePath\(req\.db,\s*req\.user\.companyId,\s*req\.params\.id\)/);
  assert.match(employeeService, /where:\s*\{\s*id,\s*company_id:\s*companyId,\s*deleted_at:\s*null\s*\}/);
});

test('employee photo delivery rejects unsafe paths and is not publicly statically served', () => {
  assert.match(employeeService, /filename !== path\.basename\(filename\)/);
  assert.match(employeeService, /new RegExp\('\^photo_' \+ id \+ '_\[0-9\]\+/);
  assert.match(employeeController, /Cache-Control',\s*'private, no-store'/);
  assert.match(employeeController, /X-Content-Type-Options',\s*'nosniff'/);
  assert.match(server, /app\.use\('\/uploads\/employees',[\s\S]*?sendStatus\(404\)\);[\s\S]*app\.use\('\/uploads',\s*express\.static/);
});

test('employee photo URLs use authenticated API and Avatar falls back safely', () => {
  assert.match(employeeService, /photoUrl:\s*e\.photo_url\s*\?\s*`\/employees\/\$\{e\.id\}\/photo`\s*:\s*null/);
  assert.match(authService, /photoUrl:\s*user\.employee\.photo_url\s*\?\s*`\/employees\/\$\{user\.employee\.id\}\/photo`\s*:\s*null/);
  assert.match(authRoutes, /photoUrl:\s*user\.employee\.photo_url\s*\?\s*`\/employees\/\$\{user\.employee\.id\}\/photo`\s*:\s*null/);
  assert.match(leaveService, /photoUrl:\s*l\.employee\.photo_url\s*\?\s*`\/employees\/\$\{l\.employee\.id\}\/photo`\s*:\s*null/);
  assert.match(commonUi, /api\.get\(photoUrl,\s*\{\s*responseType:\s*'blob'\s*\}\)/);
  assert.match(commonUi, /URL\.revokeObjectURL\(objectUrl\)/);
});
