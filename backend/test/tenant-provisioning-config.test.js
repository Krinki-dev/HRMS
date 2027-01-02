'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { resolveManagedTenantProvisioningUrl } = require('../shared/utils/tenantProvisioningConfig');

test('managed provisioning URL is sourced only from its dedicated privileged setting', () => {
  const result = resolveManagedTenantProvisioningUrl({
    schemaName: 'public',
    env: {
      TENANT_PROVISIONING_DATABASE_URL: 'postgresql://provisioner:secret@db.example.test:5432/hrms',
      CLOUD_TENANT_DATABASE_URL: 'postgresql://runtime:secret@db.example.test:5432/hrms',
    },
  });
  const parsed = new URL(result);
  assert.equal(parsed.username, 'provisioner');
  assert.equal(parsed.searchParams.get('schema'), 'public');
});

test('managed provisioning refuses to fall back to tenant runtime or application URLs', () => {
  assert.throws(() => resolveManagedTenantProvisioningUrl({
    schemaName: 'public',
    env: { CLOUD_TENANT_DATABASE_URL: 'postgresql://runtime:secret@db.example.test:5432/hrms' },
  }), { code: 'TENANT_PROVISIONING_DATABASE_URL_REQUIRED' });
});

test('managed provisioning rejects invalid schema identifiers', () => {
  assert.throws(() => resolveManagedTenantProvisioningUrl({
    schemaName: 'public;drop schema public',
    env: { TENANT_PROVISIONING_DATABASE_URL: 'postgresql://provisioner:secret@db.example.test:5432/hrms' },
  }), /Schema name must be a lowercase PostgreSQL identifier/);
});

test('managed provisioning accepts PostgreSQL URLs only', () => {
  assert.throws(() => resolveManagedTenantProvisioningUrl({
    schemaName: 'public',
    env: { TENANT_PROVISIONING_DATABASE_URL: 'mysql://provisioner:secret@db.example.test:3306/hrms' },
  }), /Only PostgreSQL connection URLs are supported/);
});
