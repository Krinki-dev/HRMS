'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const attendanceRoutes = fs.readFileSync(
  require.resolve('../modules/attendance/attendance.routes'),
  'utf8',
);
const settingsRoutes = fs.readFileSync(
  require.resolve('../modules/settings/settings.routes'),
  'utf8',
);
const requireSettingsAdminRole = require('../shared/middleware/requireSettingsAdminRole');
const { checkPermission, checkModuleEnabled } = require('../shared/middleware/permission');

function runMiddleware(middleware, req) {
  let nextCalled = false;
  let responseStatus = null;
  let responseBody = null;
  const res = {
    status(code) {
      responseStatus = code;
      return this;
    },
    json(body) {
      responseBody = body;
      return this;
    },
  };
  const result = middleware(req, res, () => { nextCalled = true; });
  return Promise.resolve(result).then(() => ({ nextCalled, responseStatus, responseBody }));
}

test('Attendance and Settings shift/holiday writes share the same entitlement and admin gates', () => {
  assert.match(attendanceRoutes, /router\.use\(checkModuleEnabled\('attendance'\)\)/);
  assert.match(settingsRoutes, /const attendanceModuleEnabled = perm\.checkModuleEnabled\('attendance'\)/);

  for (const [method, path, action] of [
    ['post', '/shifts', 'create'],
    ['put', '/shifts/:id', 'edit'],
    ['delete', '/shifts/:id', 'delete'],
    ['post', '/holidays', 'create'],
    ['post', '/holidays/load-national', 'create'],
    ['delete', '/holidays/:id', 'delete'],
  ]) {
    const attendancePattern = new RegExp(
      `router\\.${method}\\(\\s*['"]${path.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\$&')}['"]\\s*,\\s*requireSetupComplete\\s*,\\s*requireSettingsAdminRole\\s*,\\s*checkPermission\\('attendance', '${action}'\\)`,
    );
    assert.match(attendanceRoutes, attendancePattern, `Attendance ${method.toUpperCase()} ${path} must keep setup/admin/attendance gates`);
    const settingsPattern = new RegExp(
      `router\\.${method}\\(\\s*['"]${path.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\$&')}['"]\\s*,\\s*attendanceModuleEnabled\\s*,\\s*requireSetupComplete\\s*,\\s*requireSettingsAdminRole\\s*,\\s*canAttendance\\('${action}'\\)`,
    );
    assert.match(settingsRoutes, settingsPattern, `Settings ${method.toUpperCase()} ${path} must use the same Attendance policy`);
  }
});

test('seeded HR Admin role can manage shifts through the canonical Attendance permission', async () => {
  const req = {
    user: { role: 'HR Admin', permissions: { attendance: { create: true } } },
    tenant: { enabledModules: ['attendance'] },
  };
  const module = await runMiddleware(checkModuleEnabled('attendance'), req);
  const role = await runMiddleware(requireSettingsAdminRole, req);
  const permission = await runMiddleware(checkPermission('attendance', 'create'), req);

  assert.equal(module.nextCalled, true);
  assert.equal(role.nextCalled, true);
  assert.equal(permission.nextCalled, true);
});

test('HR Manager role is not granted Attendance setup writes by the role gate or seeded permissions', async () => {
  const req = {
    user: { role: 'HR Manager', permissions: { attendance: { create: false } } },
    tenant: { enabledModules: ['attendance'] },
  };
  const role = await runMiddleware(requireSettingsAdminRole, req);
  assert.equal(role.nextCalled, true);

  const permission = await runMiddleware(checkPermission('attendance', 'create'), req);
  assert.equal(permission.nextCalled, false);
  assert.equal(permission.responseStatus, 403);
});

test('Settings compatibility routes enforce Attendance module entitlement', async () => {
  const req = {
    user: { role: 'HR Admin', permissions: { attendance: { create: true } } },
    tenant: { enabledModules: ['payroll'] },
  };
  const result = await runMiddleware(checkModuleEnabled('attendance'), req);
  assert.equal(result.nextCalled, false);
  assert.equal(result.responseStatus, 403);
  assert.equal(result.responseBody.code, 'FORBIDDEN');
});
