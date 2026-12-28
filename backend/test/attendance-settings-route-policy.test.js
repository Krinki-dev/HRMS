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
const requireAttendancePolicyAdminRole = require('../shared/middleware/requireAttendancePolicyAdminRole');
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
    const attendanceNeedle = `router.${method}('${path}',requireSetupComplete,requireAttendancePolicyAdminRole,checkPermission('attendance','${action}'),`;
    const settingsNeedle = `router.${method}('${path}',attendanceModuleEnabled,requireSetupComplete,requireAttendancePolicyAdminRole,canAttendance('${action}'),`;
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
  const role = await runMiddleware(requireAttendancePolicyAdminRole, req);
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
  const role = await runMiddleware(requireAttendancePolicyAdminRole, req);
  assert.equal(role.nextCalled, false);
  assert.equal(role.responseStatus, 403);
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

test('only trusted Super Admin and HR Admin may mutate Attendance shift and holiday policy', async () => {
  for (const roleName of ['Super Admin', 'HR Admin']) {
    const result = await runMiddleware(requireAttendancePolicyAdminRole, {
      user: { is_platform_admin: false },
      operationalUser: { role: { name: roleName, is_system: true } },
    });
    assert.equal(result.nextCalled, true, roleName);
  }
  for (const roleName of ['HR Manager', 'Manager', 'Admin']) {
    const result = await runMiddleware(requireAttendancePolicyAdminRole, {
      user: { is_platform_admin: false },
      operationalUser: { role: { name: roleName, is_system: true } },
    });
    assert.equal(result.nextCalled, false, roleName);
    assert.equal(result.responseStatus, 403);
  }
});

test('day-level shift assignment uses attendance approval permission, not the policy-admin gate', () => {
  const source = settingsRoutes.replace(/\\s+/g, '');
  assert.ok(source.includes("router.post('/shifts/:id/assign',attendanceModuleEnabled,requireSetupComplete,canAttendance('approve'),ctrl.assignShift)"));
  assert.ok(source.includes("router.get('/shifts/assignable-employees',attendanceModuleEnabled,canAttendance('approve'),ctrl.listAssignableShiftEmployees)"));
});
