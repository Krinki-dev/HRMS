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
  const attendanceSource = attendanceRoutes.replace(/\s+/g, '');
  const settingsSource = settingsRoutes.replace(/\s+/g, '');

  for (const path of ['/shifts', '/holidays']) {
    assert.ok(
      attendanceSource.includes(`router.get('${path}',checkPermission('attendance','view'),`),
      `Attendance GET ${path} must use attendance.view`,
    );
    assert.ok(
      settingsSource.includes(`router.get('${path}',attendanceModuleEnabled,canAttendance('view'),`),
      `Settings GET ${path} must use the same Attendance view policy`,
    );
  }

  for (const [method, path, action] of [
    ['post', '/shifts', 'create'],
    ['put', '/shifts/:id', 'edit'],
    ['delete', '/shifts/:id', 'delete'],
    ['post', '/holidays', 'create'],
    ['post', '/holidays/load-national', 'create'],
    ['delete', '/holidays/:id', 'delete'],
  ]) {
    const attendanceNeedle = `router.${method}('${path}',requireSetupComplete,requireSettingsAdminRole,checkPermission('attendance','${action}'),`;
    const settingsNeedle = `router.${method}('${path}',attendanceModuleEnabled,requireSetupComplete,requireSettingsAdminRole,canAttendance('${action}'),`;
    assert.ok(attendanceSource.includes(attendanceNeedle), `Attendance ${method.toUpperCase()} ${path} must keep setup/admin/attendance gates`);
    assert.ok(settingsSource.includes(settingsNeedle), `Settings ${method.toUpperCase()} ${path} must use the same Attendance policy`);
  }
});

test('seeded HR Admin role can manage shifts through the canonical Attendance permission', async () => {
  const req = {
    user: { role: 'HR Admin', permissions: { attendance: { create: true } } },
    operationalUser: { role: { name: 'HR Admin', is_system: true } },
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
    operationalUser: { role: { name: 'HR Manager', is_system: true } },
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
  assert.equal(result.responseBody.code, 'ERR_FORBIDDEN');
});
