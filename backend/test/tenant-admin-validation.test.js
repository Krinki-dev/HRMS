'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateTenantAdminUpdate } = require('../modules/platform/tenantAdminValidation');

test('tenant profile updates reject direct plan and expiry overrides', () => {
  const plan = validateTenantAdminUpdate({ plan: 'enterprise' });
  const expiry = validateTenantAdminUpdate({ planExpiresAt: '2027-01-01T00:00:00.000Z' });

  assert.equal(plan.valid, false);
  assert.match(plan.errors.join(' '), /verified subscription workflow/);
  assert.equal(expiry.valid, false);
  assert.match(expiry.errors.join(' '), /verified billing workflow/);
});

test('tenant profile updates continue to accept validated contact and capacity fields', () => {
  const result = validateTenantAdminUpdate({
    maxEmployees: 500,
    adminName: 'Platform Contact',
    adminEmail: 'contact@example.test',
    adminPhone: '+91 9876543210',
    primaryColor: '#2563eb',
  });

  assert.equal(result.valid, true);
  assert.deepEqual(result.errors, []);
});

test('tenant profile updates reject invalid employee limits and contact data', () => {
  const result = validateTenantAdminUpdate({
    maxEmployees: 0,
    adminEmail: 'not-an-email',
    primaryColor: 'blue',
  });

  assert.equal(result.valid, false);
  assert.match(result.errors.join(' '), /Employee limit/);
  assert.match(result.errors.join(' '), /administrator email/);
  assert.match(result.errors.join(' '), /hexadecimal color/);
});
