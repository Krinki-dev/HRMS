'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  evaluateBootstrapState,
  validateRecoveryRequest,
} = require('../modules/platform/provisioningRecovery.service');

const tenantId = '2c6b9b7a-8d52-4b2f-9d47-8c1e6b8b1a10';

test('provisioning recovery requires a valid tenant UUID and auditable reason', () => {
  assert.equal(validateRecoveryRequest(tenantId, 'Support verified seed commit'), 'Support verified seed commit');
  assert.throws(() => validateRecoveryRequest('not-a-uuid', 'Support verified seed commit'), {
    code: 'INVALID_TENANT_ID',
  });
  assert.throws(() => validateRecoveryRequest(tenantId, 'short'), {
    code: 'INVALID_RECOVERY_REASON',
  });
  assert.throws(() => validateRecoveryRequest(tenantId, 'x'.repeat(501)), {
    code: 'INVALID_RECOVERY_REASON',
  });
});

test('provisioning recovery only accepts one internally consistent existing bootstrap', () => {
  assert.deepEqual(evaluateBootstrapState({
    companies: 1,
    adminUsers: 1,
    centralAdminIndex: 1,
    adminCompanyMatches: true,
    adminHasRole: true,
    centralIdentityMatches: true,
  }), { recoverable: true, code: null });
});

test('provisioning recovery rejects missing or duplicate company records', () => {
  for (const companies of [0, 2]) {
    assert.deepEqual(evaluateBootstrapState({
      companies,
      adminUsers: 1,
      centralAdminIndex: 1,
    }), { recoverable: false, code: 'TENANT_COMPANY_STATE_UNSAFE' });
  }
});

test('provisioning recovery rejects missing or duplicate administrator records', () => {
  for (const adminUsers of [0, 2]) {
    assert.deepEqual(evaluateBootstrapState({
      companies: 1,
      adminUsers,
      centralAdminIndex: 1,
    }), { recoverable: false, code: 'ADMIN_BOOTSTRAP_REQUIRED' });
  }
});

test('provisioning recovery rejects mismatched company, missing role or Central identity', () => {
  const base = { companies: 1, adminUsers: 1, centralAdminIndex: 1 };
  assert.equal(evaluateBootstrapState({ ...base, adminCompanyMatches: false }).code, 'TENANT_ADMIN_RELATIONSHIP_UNSAFE');
  assert.equal(evaluateBootstrapState({ ...base, adminHasRole: false }).code, 'TENANT_ADMIN_RELATIONSHIP_UNSAFE');
  assert.equal(evaluateBootstrapState({ ...base, centralIdentityMatches: false }).code, 'CENTRAL_ADMIN_INDEX_UNSAFE');
  assert.equal(evaluateBootstrapState({ ...base, centralAdminIndex: 0 }).code, 'CENTRAL_ADMIN_INDEX_UNSAFE');
  assert.equal(evaluateBootstrapState({ ...base, centralAdminIndex: 2 }).code, 'CENTRAL_ADMIN_INDEX_UNSAFE');
});
