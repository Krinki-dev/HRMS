'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { assertManualTenantActivationAllowed } = require('../modules/platform/tenantActivationPolicy');

const READY_SUSPENDED = {
  id: '11111111-1111-4111-8111-111111111111',
  deleted_at: null,
  is_active: false,
  db_mode: 'cloud',
  storage_tier: 'shared',
  storage_status: 'ready',
  is_setup_complete: true,
  storage_lease_token: null,
  storage_lease_expires_at: null,
};

test('manual activation allows only a suspended, setup-complete tenant with ready classified storage', () => {
  assert.equal(assertManualTenantActivationAllowed(READY_SUSPENDED), true);
  assert.equal(assertManualTenantActivationAllowed({
    ...READY_SUSPENDED,
    storage_lease_expires_at: new Date(Date.now() - 60_000),
  }), true);
});

test('manual activation rejects failed provisioning and legacy unclassified storage', () => {
  assert.throws(
    () => assertManualTenantActivationAllowed({ ...READY_SUSPENDED, storage_status: 'failed' }),
    { code: 'TENANT_NOT_ACTIVATABLE' }
  );
  assert.throws(
    () => assertManualTenantActivationAllowed({ ...READY_SUSPENDED, storage_tier: 'legacy_unclassified', storage_status: 'legacy_unclassified' }),
    { code: 'TENANT_NOT_ACTIVATABLE' }
  );
  assert.throws(
    () => assertManualTenantActivationAllowed({ ...READY_SUSPENDED, db_mode: 'hybrid' }),
    { code: 'TENANT_NOT_ACTIVATABLE' }
  );
});

test('manual activation rejects incomplete setup, active tenants, and live leases', () => {
  assert.throws(
    () => assertManualTenantActivationAllowed({ ...READY_SUSPENDED, is_setup_complete: false }),
    { code: 'TENANT_NOT_ACTIVATABLE' }
  );
  assert.throws(
    () => assertManualTenantActivationAllowed({ ...READY_SUSPENDED, is_active: true }),
    { code: 'TENANT_NOT_ACTIVATABLE' }
  );
  assert.throws(
    () => assertManualTenantActivationAllowed({ ...READY_SUSPENDED, storage_lease_token: 'lease-token' }),
    { code: 'TENANT_NOT_ACTIVATABLE' }
  );
  assert.throws(
    () => assertManualTenantActivationAllowed({ ...READY_SUSPENDED, storage_lease_expires_at: new Date(Date.now() + 60_000) }),
    { code: 'TENANT_NOT_ACTIVATABLE' }
  );
});

test('manual activation rejects missing or deleted tenants', () => {
  assert.throws(() => assertManualTenantActivationAllowed(null), { code: 'TENANT_NOT_FOUND' });
  assert.throws(
    () => assertManualTenantActivationAllowed({ ...READY_SUSPENDED, deleted_at: new Date() }),
    { code: 'TENANT_NOT_FOUND' }
  );
});
