'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { checkPermission } = require('../shared/middleware/permission');

function invoke(role, permissions, moduleName = 'settings', action = 'create') {
  const req = { user: { id: 'user-test', role, permissions } };
  const res = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  let nextCalled = false;
  checkPermission(moduleName, action)(req, res, () => { nextCalled = true; });
  return { req, res, nextCalled };
}

test('HR Admin display name does not bypass its persisted permission document', () => {
  const result = invoke('HR Admin', { settings: { create: false } });
  assert.equal(result.nextCalled, false);
  assert.equal(result.res.statusCode, 403);
});

test('Admin display name does not grant permissions absent from the persisted document', () => {
  const result = invoke('Admin', { payroll: { delete: false } }, 'payroll', 'delete');
  assert.equal(result.nextCalled, false);
  assert.equal(result.res.statusCode, 403);
});

test('Super Admin receives access through explicit persisted permission values', () => {
  const result = invoke('Super Admin', { payroll: { delete: true } }, 'payroll', 'delete');
  assert.equal(result.nextCalled, true);
  assert.equal(result.res.statusCode, 200);
});

test('custom role named admin receives only its explicitly granted actions', () => {
  const result = invoke('admin', { settings: { view: true, create: false } }, 'settings', 'view');
  assert.equal(result.nextCalled, true);
  const denied = invoke('admin', { settings: { view: true, create: false } }, 'settings', 'create');
  assert.equal(denied.nextCalled, false);
  assert.equal(denied.res.statusCode, 403);
});

 
const requireSettingsAdminRole = require('../shared/middleware/requireSettingsAdminRole');

function invokeSettingsGuard(role, isSystem, isPlatformAdmin = false) {
  const req = {
    user: { role, is_platform_admin: isPlatformAdmin },
    operationalUser: { role: { name: role, is_system: isSystem } },
  };
  const res = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  let nextCalled = false;
  requireSettingsAdminRole(req, res, () => { nextCalled = true; });
  return { res, nextCalled };
}

test('custom role named HR Admin cannot bypass the HR settings role guard', () => {
  const result = invokeSettingsGuard('HR Admin', false);
  assert.equal(result.nextCalled, false);
  assert.equal(result.res.statusCode, 403);
});

test('the seeded HR Admin system role retains its intended HR settings capability', () => {
  const result = invokeSettingsGuard('HR Admin', true);
  assert.equal(result.nextCalled, true);
});

test('custom role named Super Admin cannot bypass the HR settings role guard', () => {
  const result = invokeSettingsGuard('Super Admin', false);
  assert.equal(result.nextCalled, false);
  assert.equal(result.res.statusCode, 403);
});

test('verified Platform Admin retains the explicit platform-level bypass', () => {
  const result = invokeSettingsGuard('Employee', false, true);
  assert.equal(result.nextCalled, true);
});
