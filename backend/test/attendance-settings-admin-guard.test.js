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
  const guarded = [
    /router\\.post\\s*\\(\\s*'\\/shifts',\\s*requireSetupComplete,\\s*requireSettingsAdminRole,\\s*checkPermission\\('attendance','create'\\),\\s*ctrl\\.createShift\\s*\\)/,
    /router\\.put\\s*\\(\\s*'\\/shifts\\/:id',\\s*requireSetupComplete,\\s*requireSettingsAdminRole,\\s*checkPermission\\('attendance','edit'\\),\\s*ctrl\\.updateShift\\s*\\)/,
    /router\\.delete\\s*\\(\\s*'\\/shifts\\/:id',\\s*requireSetupComplete,\\s*requireSettingsAdminRole,\\s*checkPermission\\('attendance','delete'\\),\\s*ctrl\\.deleteShift\\s*\\)/,
    /router\\.post\\s*\\(\\s*'\\/holidays',\\s*requireSetupComplete,\\s*requireSettingsAdminRole,\\s*checkPermission\\('attendance','create'\\),\\s*ctrl\\.addHoliday\\s*\\)/,
    /router\\.delete\\s*\\(\\s*'\\/holidays\\/:id',\\s*requireSetupComplete,\\s*requireSettingsAdminRole,\\s*checkPermission\\('attendance','delete'\\),\\s*ctrl\\.deleteHoliday\\s*\\)/,
    /router\\.post\\s*\\(\\s*'\\/holidays\\/load-national',\\s*requireSetupComplete,\\s*requireSettingsAdminRole,\\s*checkPermission\\('attendance','create'\\),\\s*ctrl\\.loadNationalHolidays\\s*\\)/,
  ];
  for (const pattern of guarded) assert.match(routes, pattern);

  assert.match(routes, /router\\.get\\s*\\(\\s*'\\/shifts',\\s*checkPermission\\('attendance','view'\\),\\s*ctrl\\.getShifts\\s*\\)/);
  assert.match(routes, /router\\.get\\s*\\(\\s*'\\/holidays',\\s*checkPermission\\('attendance','view'\\),\\s*ctrl\\.getHolidays\\s*\\)/);
});
