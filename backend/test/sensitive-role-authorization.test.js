'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { isTrustedSystemRole } = require('../shared/utils/isTrustedSystemRole');

const AUDIT_ROLES = new Set(['super_admin', 'admin', 'hr_admin']);
const HR_ROLES = new Set(['super_admin', 'admin', 'hr_admin', 'hr_manager', 'hr']);

test('a custom role named Admin cannot reveal sensitive audit-log values', () => {
  assert.equal(isTrustedSystemRole({ role: { name: 'Admin', is_system: false, deleted_at: null } }, AUDIT_ROLES), false);
});

test('the seeded Admin-equivalent system role retains sensitive audit access', () => {
  assert.equal(isTrustedSystemRole({ role: { name: 'Admin', is_system: true, deleted_at: null } }, AUDIT_ROLES), true);
});

test('a custom role named HR cannot access Automation Management routes', () => {
  assert.equal(isTrustedSystemRole({ role: { name: 'HR', is_system: false, deleted_at: null } }, HR_ROLES), false);
});

test('HR Manager does not gain Automation Management access beyond the prior allowlist', () => {
  assert.equal(isTrustedSystemRole({ role: { name: 'HR Manager', is_system: true, deleted_at: null } }, HR_ROLES), false);
});

test('Audit routes use trusted system-role identity for every sensitive-data decision', () => {
  const source = fs.readFileSync(path.resolve(__dirname, '../modules/audit/audit.routes.js'), 'utf8');
  assert.equal(source.includes('ADMIN_ROLES.includes(req.user.role)'), false);
  assert.equal(source.split('isTrustedSystemRole(req.operationalUser, SENSITIVE_AUDIT_SYSTEM_ROLES)').length - 1, 3);
});

test('Automation Management router-wide HR guard uses the trusted Operational role record', () => {
  const source = fs.readFileSync(path.resolve(__dirname, '../modules/automation/management/management.routes.js'), 'utf8');
  assert.equal(source.includes('HR.includes(req.user?.role)'), false);
  assert.ok(source.includes('isTrustedSystemRole(req.operationalUser, HR_SYSTEM_ROLES)'));
  assert.ok(source.includes('router.use(requireHr)'));
});

test('dormant legacy KYC router is safe if a future release ever mounts it', () => {
  const source = fs.readFileSync(path.resolve(__dirname, '../modules/automation/kyc/kyc.routes.js'), 'utf8');
  assert.equal(source.includes('HR.includes(req.user.role)'), false);
  assert.ok(source.includes('isTrustedSystemRole(req.operationalUser, HR_SYSTEM_ROLES)'));
});
