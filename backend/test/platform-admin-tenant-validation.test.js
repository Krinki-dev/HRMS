'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateTenantAdminUpdate } = require('../modules/platform/tenantAdminValidation');

test('tenant admin update accepts a bounded plan, seat limit, expiry, and contact fields', () => {
  const result = validateTenantAdminUpdate({
    plan: 'starter',
    maxEmployees: 250,
    planExpiresAt: '2027-01-31T00:00:00.000Z',
    adminName: 'Platform Customer Admin',
    adminEmail: 'admin@example.test',
    adminPhone: '+91 98765 43210',
    primaryColor: '#2563eb',
    backgroundColor: '#fff',
  });
  assert.deepEqual(result, { valid: true, errors: [] });
});

test('tenant admin update rejects malformed plan slugs and unsafe employee limits', () => {
  const result = validateTenantAdminUpdate({ plan: 'starter; DROP TABLE tenants', maxEmployees: -1 });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((message) => message.includes('plan slug')));
  assert.ok(result.errors.some((message) => message.includes('Employee limit')));
});

test('tenant admin update rejects non-integer and excessive employee limits', () => {
  for (const maxEmployees of [1.5, 'NaN', 1_000_001, 0]) {
    assert.equal(validateTenantAdminUpdate({ maxEmployees }).valid, false);
  }
});

test('tenant admin update rejects invalid expiry, email, phone, and color values', () => {
  const result = validateTenantAdminUpdate({
    planExpiresAt: 'not-a-date',
    adminEmail: 'not-an-email',
    adminPhone: 'call-me-maybe',
    primaryColor: 'url(javascript:alert(1))',
  });
  assert.equal(result.valid, false);
  assert.equal(result.errors.length, 4);
});

test('tenant admin update permits explicit null expiry and blank optional contact values', () => {
  const result = validateTenantAdminUpdate({
    planExpiresAt: null,
    adminEmail: '',
    adminPhone: '',
    primaryColor: null,
    backgroundColor: '',
  });
  assert.deepEqual(result, { valid: true, errors: [] });
});

test('tenant admin update rejects a syntactically valid plan absent from the live catalogue', () => {
  const result = validateTenantAdminUpdate({ plan: 'enterprise' }, { planSlugs: ['free', 'pro'] });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((message) => message.includes('plan catalogue')));
});

test('tenant admin update accepts a plan that exists in the live catalogue', () => {
  const result = validateTenantAdminUpdate({ plan: 'custom' }, { planSlugs: ['free', 'custom', 'pro'] });
  assert.deepEqual(result, { valid: true, errors: [] });
});

test('tenant admin update accepts the system Trial state alongside catalogue plans', () => {
  const result = validateTenantAdminUpdate({ plan: 'trial' }, { planSlugs: ['free', 'custom', 'pro', 'trial'] });
  assert.deepEqual(result, { valid: true, errors: [] });
});
