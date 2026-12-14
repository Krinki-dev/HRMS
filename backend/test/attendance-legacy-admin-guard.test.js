'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const requireSettingsAdminRole = require('../shared/middleware/requireSettingsAdminRole');

function invoke(role, isPlatformAdmin = false) {
  let nextCalled = false;
  let statusCode;
  let body;
  const req = { user: { role, is_platform_admin: isPlatformAdmin } };
  const res = {
    status(code) { statusCode = code; return this; },
    json(value) { body = value; return this; },
  };
  requireSettingsAdminRole(req, res, () => { nextCalled = true; });
  return { nextCalled, statusCode, body };
}

test('shared Attendance settings guard accepts seeded HR admin labels and canonical role slugs', () => {
  for (const role of ['company_admin', 'Company Admin', 'hr_admin', 'HR Admin', 'hr_manager', 'HR Manager', 'super_admin', 'Super Admin', 'admin']) {
    assert.equal(invoke(role).nextCalled, true, role);
  }
});

test('trusted platform-admin context bypasses the tenant role label allowlist', () => {
  assert.equal(invoke('Platform Operator', true).nextCalled, true);
});

test('shared Settings admin guard denies Manager and ordinary employee roles', () => {
  for (const role of ['Manager', 'manager', 'employee', 'Recruiter', undefined]) {
    const result = invoke(role);
    assert.equal(result.nextCalled, false, String(role));
    assert.equal(result.statusCode, 403);
    assert.equal(result.body.code, 'FORBIDDEN');
  }
});

test('legacy Attendance shift and holiday writes use setup and Settings admin guards', () => {
  const routes = fs.readFileSync(
    path.join(__dirname, '../modules/attendance/attendance.routes.js'),
    'utf8'
  );
  const guarded = [
    /router\.post\s*\('\/shifts',[^\n]*requireSetupComplete, requireSettingsAdminRole/,
    /router\.put\s*\('\/shifts\/:id',[^\n]*requireSetupComplete, requireSettingsAdminRole/,
    /router\.delete\('\/shifts\/:id',[^\n]*requireSetupComplete, requireSettingsAdminRole/,
    /router\.post\s*\('\/holidays',[^\n]*requireSetupComplete, requireSettingsAdminRole/,
    /router\.delete\('\/holidays\/:id',[^\n]*requireSetupComplete, requireSettingsAdminRole/,
    /router\.post\s*\('\/holidays\/load-national',[^\n]*requireSetupComplete, requireSettingsAdminRole/,
  ];
  for (const pattern of guarded) assert.match(routes, pattern);

  const controller = fs.readFileSync(
    path.join(__dirname, '../modules/attendance/attendance.controller.js'),
    'utf8'
  );
  assert.match(controller, /settingsService\.updateShift\(req\.db, req\.user\.companyId, req\.params\.id, req\.body\)/);
  assert.match(controller, /settingsService\.deleteShift\(req\.db, req\.user\.companyId, req\.params\.id\)/);
  assert.match(controller, /settingsService\.loadNationalHolidays\(req\.db, req\.user\.companyId, req\.body\.year\)/);
  assert.match(controller, /settingsService\.createShift\(req\.db, req\.user\.companyId, settingsPayload\)/);
  assert.match(controller, /settingsService\.addHoliday\(req\.db, req\.user\.companyId, settingsPayload\)/);
  assert.match(controller, /settingsService\.deleteHoliday\(req\.db, req\.user\.companyId, req\.params\.id\)/);
  assert.doesNotMatch(controller, /svc\.(createShift|updateShift|deleteShift|addHoliday|deleteHoliday|loadNationalHolidays)\(/);

  const attendanceService = fs.readFileSync(
    path.join(__dirname, '../modules/attendance/attendance.service.js'),
    'utf8'
  );
  assert.doesNotMatch(attendanceService, /\b(createShift|addHoliday|deleteHoliday):\s*async/);

  const settingsRoutes = fs.readFileSync(
    path.join(__dirname, '../modules/settings/settings.routes.js'),
    'utf8'
  );
  const settingsBoundary = settingsRoutes.slice(settingsRoutes.indexOf("router.get('/holidays'"), settingsRoutes.indexOf("router.get('/departments'"));
  assert.match(settingsBoundary, /perm\.checkPermission\('attendance', 'view'\)/);
  assert.match(settingsBoundary, /perm\.checkPermission\('attendance', 'create'\)/);
  assert.match(settingsBoundary, /perm\.checkPermission\('attendance', 'edit'\)/);
  assert.match(settingsBoundary, /perm\.checkPermission\('attendance', 'delete'\)/);
  assert.doesNotMatch(settingsBoundary, /can\('(view|create|edit|delete)'\)/);
});
