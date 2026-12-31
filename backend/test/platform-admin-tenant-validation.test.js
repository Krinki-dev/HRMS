'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateTenantAdminUpdate } = require('../modules/platform/tenantAdminValidation');

test('tenant admin update accepts bounded seat limits and contact fields', () => {
  const result = validateTenantAdminUpdate({
    maxEmployees: 250,
    adminName: 'Platform Customer Admin',
    adminPhone: '+91 98765 43210',
    primaryColor: '#2563eb',
    backgroundColor: '#fff',
  });
  assert.deepEqual(result, { valid: true, errors: [] });
});

test('tenant admin update rejects direct plan and expiry overrides', () => {
  const plan = validateTenantAdminUpdate({ plan: 'starter' });
  const expiry = validateTenantAdminUpdate({ planExpiresAt: '2027-01-31T00:00:00.000Z' });
  assert.equal(plan.valid, false);
  assert.ok(plan.errors.some((message) => message.includes('verified subscription workflow')));
  assert.equal(expiry.valid, false);
  assert.ok(expiry.errors.some((message) => message.includes('verified billing workflow')));
});

test('tenant admin update rejects non-integer and excessive employee limits', () => {
  for (const maxEmployees of [1.5, 'NaN', 1_000_001, 0]) {
    assert.equal(validateTenantAdminUpdate({ maxEmployees }).valid, false);
  }
});

test('tenant admin update blocks primary admin email changes until identity rebind is verified', () => {
  const result = validateTenantAdminUpdate({ adminEmail: 'new-admin@example.test' });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((message) => message.includes('verified identity-management workflow')));
});

test('tenant admin update rejects invalid email, phone, and color values', () => {
  const result = validateTenantAdminUpdate({
    adminEmail: 'not-an-email',
    adminPhone: 'call-me-maybe',
    primaryColor: 'url(javascript:alert(1))',
  });
  assert.equal(result.valid, false);
  assert.equal(result.errors.length, 3);
});

test('tenant admin update permits blank optional contact values and nullable branding fields', () => {
  const result = validateTenantAdminUpdate({
    adminPhone: '',
    primaryColor: null,
    backgroundColor: '',
  });
  assert.deepEqual(result, { valid: true, errors: [] });
});

test('tenant admin update blocks plan overrides regardless of catalogue membership', () => {
  for (const plan of ['free', 'trial', 'starter', 'enterprise', 'custom']) {
    const result = validateTenantAdminUpdate({ plan });
    assert.equal(result.valid, false);
    assert.ok(result.errors.some((message) => message.includes('verified subscription workflow')));
  }
});
