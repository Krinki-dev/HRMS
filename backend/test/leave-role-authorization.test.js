'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { isTrustedSystemRole } = require('../shared/utils/isTrustedSystemRole');

const HR_SYSTEM_ROLES = new Set(['super_admin', 'admin', 'hr_admin']);

test('custom role named Admin cannot receive company-wide Leave scope', () => {
  assert.equal(isTrustedSystemRole({ role: { name: 'Admin', is_system: false, deleted_at: null } }, HR_SYSTEM_ROLES), false);
});

test('custom role named HR Admin cannot receive company-wide Leave scope', () => {
  assert.equal(isTrustedSystemRole({ role: { name: 'HR Admin', is_system: false, deleted_at: null } }, HR_SYSTEM_ROLES), false);
});

test('the seeded HR Admin system role retains company-wide Leave scope', () => {
  assert.equal(isTrustedSystemRole({ role: { name: 'HR Admin', is_system: true, deleted_at: null } }, HR_SYSTEM_ROLES), true);
});

test('Leave dashboard, approvals and balance lookups use the trusted Operational role record', () => {
  const source = fs.readFileSync(path.resolve(__dirname, '../modules/leave/leave.controller.js'), 'utf8');
  assert.equal(source.includes('ADMIN_ROLES.includes(req.user.role)'), false);
  assert.ok(source.includes('resolveEmployeeDataScope(req.db, req.user.companyId'));
  assert.ok(source.includes('isTrustedSystemRole(req.operationalUser, HR_SYSTEM_ROLES)'));
});
