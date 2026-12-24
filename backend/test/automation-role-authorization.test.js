'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { isTrustedSystemRole } = require('../shared/utils/isTrustedSystemRole');

const HR_SYSTEM_ROLES = new Set(['super_admin', 'admin', 'hr_admin', 'hr_manager', 'hr']);

test('a custom role named HR cannot access HR-gated automation endpoints', () => {
  assert.equal(isTrustedSystemRole({ role: { name: 'HR', is_system: false, deleted_at: null } }, HR_SYSTEM_ROLES), false);
});

test('a custom role named HR Admin cannot access HR-gated automation endpoints', () => {
  assert.equal(isTrustedSystemRole({ role: { name: 'HR Admin', is_system: false, deleted_at: null } }, HR_SYSTEM_ROLES), false);
});

test('the seeded HR Admin system role retains its intended automation access', () => {
  assert.equal(isTrustedSystemRole({ role: { name: 'HR Admin', is_system: true, deleted_at: null } }, HR_SYSTEM_ROLES), true);
});

test('the seeded HR Manager system role is recognized using its canonical normalized name', () => {
  assert.equal(isTrustedSystemRole({ role: { name: 'HR Manager', is_system: true, deleted_at: null } }, HR_SYSTEM_ROLES), true);
});

test('non-HR system roles cannot access HR-gated automation endpoints', () => {
  assert.equal(isTrustedSystemRole({ role: { name: 'Employee', is_system: true, deleted_at: null } }, HR_SYSTEM_ROLES), false);
});

test('deleted system roles and missing Operational role records fail closed', () => {
  assert.equal(isTrustedSystemRole({ role: { name: 'HR Admin', is_system: true, deleted_at: new Date() } }, HR_SYSTEM_ROLES), false);
  assert.equal(isTrustedSystemRole(null, HR_SYSTEM_ROLES), false);
});

test('every inline HR check in automation routes uses the trusted Operational system-role predicate', () => {
  const source = fs.readFileSync(path.resolve(__dirname, '../modules/automation/automation.routes.js'), 'utf8');
  assert.doesNotMatch(source, /HR\\.includes\\(req\\.user\\.role\\)/);
  assert.match(source, /function isTrustedHR\\(req\\)/);
  assert.ok((source.match(/isTrustedHR\\(req\\)/g) || []).length >= 14);
});
