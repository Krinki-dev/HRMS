'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  evaluateBootstrapState,
  validateRecoveryRequest,
} = require('../modules/platform/provisioningRecovery.service');

test('recovery requires a valid tenant UUID and an auditable reason', () => {
  const id = '11111111-1111-4111-8111-111111111111';
  assert.equal(validateRecoveryRequest(id, 'Activation failed after seed'), 'Activation failed after seed');
  assert.throws(() => validateRecoveryRequest('not-a-uuid', 'Activation failed after seed'), {
    code: 'INVALID_TENANT_ID',
  });
  assert.throws(() => validateRecoveryRequest(id, 'short'), {
    code: 'INVALID_RECOVERY_REASON',
  });
  assert.throws(() => validateRecoveryRequest(id, 'x'.repeat(501)), {
    code: 'INVALID_RECOVERY_REASON',
  });
});

test('recovery activates only one consistent company, tenant admin and central identity', () => {
  assert.deepEqual(evaluateBootstrapState({
    companies: 1,
    adminUsers: 1,
    centralAdminIndex: 1,
  }), { recoverable: true, code: null });
});

test('recovery rejects mismatched tenant and Central identity relationships', () => {
  const base = { companies: 1, adminUsers: 1, centralAdminIndex: 1 };
  assert.equal(evaluateBootstrapState({ ...base, adminCompanyMatches: false }).code, 'TENANT_ADMIN_RELATIONSHIP_UNSAFE');
  assert.equal(evaluateBootstrapState({ ...base, adminHasRole: false }).code, 'TENANT_ADMIN_RELATIONSHIP_UNSAFE');
  assert.equal(evaluateBootstrapState({ ...base, centralIdentityMatches: false }).code, 'CENTRAL_ADMIN_INDEX_UNSAFE');
});

test('recovery refuses to create or guess missing bootstrap records', () => {
  assert.equal(evaluateBootstrapState({
    companies: 0,
    adminUsers: 0,
    centralAdminIndex: 1,
  }).code, 'TENANT_COMPANY_STATE_UNSAFE');

  assert.equal(evaluateBootstrapState({
    companies: 1,
    adminUsers: 0,
    centralAdminIndex: 1,
  }).code, 'ADMIN_BOOTSTRAP_REQUIRED');

  assert.equal(evaluateBootstrapState({
    companies: 1,
    adminUsers: 2,
    centralAdminIndex: 1,
  }).code, 'ADMIN_BOOTSTRAP_REQUIRED');

  assert.equal(evaluateBootstrapState({
    companies: 1,
    adminUsers: 1,
    centralAdminIndex: 0,
  }).code, 'CENTRAL_ADMIN_INDEX_UNSAFE');
});
