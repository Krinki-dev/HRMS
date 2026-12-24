'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const requireSettingsAdminRole = require('../shared/middleware/requireSettingsAdminRole');

function invoke(role, isPlatformAdmin = false, hasSystemRole = true) {
  let nextCalled = false;
  let statusCode;
  let body;
  const req = {
    user: { role, is_platform_admin: isPlatformAdmin },
    operationalUser: hasSystemRole && role ? { role: { name: role, is_system: true } } : undefined,
  };
  const res = {
    status(code) { statusCode = code; return this; },
    json(value) { body = value; return this; },
  };
  requireSettingsAdminRole(req, res, () => { nextCalled = true; });
  return { nextCalled, statusCode, body };
}

test('Attendance settings guard accepts canonical HR admin slugs and seeded display labels', () => {
  for (const role of [
    'company_admin', 'Company Admin',
    'hr_admin', 'HR Admin',
    'hr_manager', 'HR Manager',
    'super_admin', 'Super Admin',
    'admin',
  ]) {
    assert.equal(invoke(role).nextCalled, true, role);
  }
});

test('JWT role labels alone cannot grant settings administration without a protected system-role record', () => {
  const result = invoke('HR Admin', false, false);
  assert.equal(result.nextCalled, false);
  assert.equal(result.statusCode, 403);
});

test('trusted platform-admin context bypasses tenant role labels', () => {
  assert.equal(invoke('Platform Operator', true).nextCalled, true);
});

test('Attendance settings guard denies managers, recruiters and ordinary employees', () => {
  for (const role of ['Manager', 'manager', 'employee', 'Recruiter', undefined]) {
    const result = invoke(role);
    assert.equal(result.nextCalled, false, String(role));
    assert.equal(result.statusCode, 403);
    assert.equal(result.body.code, 'FORBIDDEN');
  }
});

test('Attendance shift and holiday mutations require setup completion and HR-admin role', () => {
  const routes = fs.readFileSync(
    path.join(__dirname, '../modules/attendance/attendance.routes.js'),
    'utf8'
  );
  const normalized = routes.replace(/\s+/g, ' ');

  const expected = [
    "router.post ('/shifts', requireSetupComplete, requireSettingsAdminRole, checkPermission('attendance','create'), ctrl.createShift);",
    "router.put ('/shifts/:id', requireSetupComplete, requireSettingsAdminRole, checkPermission('attendance','edit'), ctrl.updateShift);",
    "router.delete('/shifts/:id', requireSetupComplete, requireSettingsAdminRole, checkPermission('attendance','delete'), ctrl.deleteShift);",
    "router.post ('/holidays', requireSetupComplete, requireSettingsAdminRole, checkPermission('attendance','create'), ctrl.addHoliday);",
    "router.delete('/holidays/:id', requireSetupComplete, requireSettingsAdminRole, checkPermission('attendance','delete'), ctrl.deleteHoliday);",
    "router.post ('/holidays/load-national', requireSetupComplete, requireSettingsAdminRole, checkPermission('attendance','create'), ctrl.loadNationalHolidays);",
  ];
  for (const route of expected) assert.ok(normalized.includes(route), route);

  assert.ok(normalized.includes("router.get ('/shifts', checkPermission('attendance','view'), ctrl.getShifts);"));
  assert.ok(normalized.includes("router.get ('/holidays', checkPermission('attendance','view'), ctrl.getHolidays);"));
});

test('operational Settings mutations share the HR-admin guard without gating company or database configuration', () => {
  const settingsRoutes = fs.readFileSync(
    path.join(__dirname, '../modules/settings/settings.routes.js'),
    'utf8'
  );
  assert.match(settingsRoutes, /const requireSettingsAdminRole = require\('\.\.\/\.\.\/shared\/middleware\/requireSettingsAdminRole'\)/);
  assert.ok(settingsRoutes.includes('requireSettingsAdminRole'));
  assert.ok(!settingsRoutes.includes('requireAdminRole'));
  assert.match(settingsRoutes, /router\.put\('\/company',[^\n]*ctrl\.updateCompany\)/);
  assert.match(settingsRoutes, /router\.put\('\/db-config',[^\n]*ctrl\.updateDbConfig\)/);
  assert.match(settingsRoutes, /router\.post\([\s\S]*?'\/departments',[\s\S]*?requireSettingsAdminRole[\s\S]*?ctrl\.createDepartment/);
  assert.match(settingsRoutes, /router\.post\([\s\S]*?'\/shifts',[\s\S]*?requireSettingsAdminRole[\s\S]*?ctrl\.createShift/);
});
