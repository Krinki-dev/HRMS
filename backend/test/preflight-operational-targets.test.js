'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateReleaseMigrationEnvironment } = require('../scripts/validate-release-migrations');
const { preflightOperationalTargets } = require('../scripts/preflight-operational-targets');

test('production release requires dedicated direct migration identities before database work', () => {
  assert.throws(() => validateReleaseMigrationEnvironment({ NODE_ENV: 'production' }), /CENTRAL_MIGRATION_DIRECT_URL_REQUIRED/);
  assert.throws(() => validateReleaseMigrationEnvironment({
    NODE_ENV: 'production', CENTRAL_DATABASE_DIRECT_URL: 'postgres://central',
  }), /OPERATIONAL_MIGRATION_DIRECT_URL_REQUIRED/);
  assert.throws(() => validateReleaseMigrationEnvironment({
    NODE_ENV: 'production', CENTRAL_DATABASE_DIRECT_URL: 'postgres://central',
    OPERATIONAL_DIRECT_URL: 'postgres://operational',
  }), /OPERATIONAL_MIGRATION_SCHEMA_REQUIRED/);
  assert.equal(validateReleaseMigrationEnvironment({
    NODE_ENV: 'production', CENTRAL_DATABASE_DIRECT_URL: 'postgres://central',
    OPERATIONAL_DIRECT_URL: 'postgres://operational', OPERATIONAL_MIGRATION_SCHEMA: 'public',
  }), true);
});

test('read-only Operational preflight accepts an empty Central install', async () => {
  const pool = { query: async () => ({ rows: [{ table_name: null }] }) };
  assert.deepEqual(await preflightOperationalTargets(pool), {
    tenantCount: 0, sharedCount: 0, dedicatedSchemaCount: 0,
  });
});

test('read-only Operational preflight accepts shared and dedicated-schema tenants', async () => {
  let call = 0;
  const pool = { query: async () => {
    call += 1;
    if (call === 1) return { rows: [{ table_name: 'tenants' }] };
    return { rows: [{ id: 'a', storage_tier: 'shared' }, { id: 'b', storage_tier: 'dedicated_schema' }] };
  } };
  assert.deepEqual(await preflightOperationalTargets(pool), {
    tenantCount: 2, sharedCount: 1, dedicatedSchemaCount: 1,
  });
});

test('read-only Operational preflight blocks dedicated database and unknown tiers before migrations', async () => {
  const poolFor = (tier) => {
    let call = 0;
    return { query: async () => {
      call += 1;
      return call === 1 ? { rows: [{ table_name: 'tenants' }] } : { rows: [{ id: 'tenant', storage_tier: tier }] };
    } };
  };
  await assert.rejects(preflightOperationalTargets(poolFor('dedicated_database')),
    /OPERATIONAL_DEDICATED_DATABASE_MIGRATION_CREDENTIAL_REQUIRED/);
  await assert.rejects(preflightOperationalTargets(poolFor(null)), /OPERATIONAL_STORAGE_TIER_UNCLASSIFIED/);
});


test('production migration URL validation rejects whitespace-only values', () => {
  assert.throws(() => validateReleaseMigrationEnvironment({
    NODE_ENV: 'production', CENTRAL_DATABASE_DIRECT_URL: '   ', OPERATIONAL_DIRECT_URL: 'postgres://operational',
    OPERATIONAL_MIGRATION_SCHEMA: 'public',
  }), /CENTRAL_MIGRATION_DIRECT_URL_REQUIRED/);
  assert.throws(() => validateReleaseMigrationEnvironment({
    NODE_ENV: 'production', CENTRAL_DATABASE_DIRECT_URL: 'postgres://central', OPERATIONAL_DIRECT_URL: '   ',
    OPERATIONAL_MIGRATION_SCHEMA: 'public',
  }), /OPERATIONAL_MIGRATION_DIRECT_URL_REQUIRED/);
});


test('production release rejects direct/runtime URLs that point to different databases', () => {
  assert.throws(() => validateReleaseMigrationEnvironment({
    NODE_ENV: 'production', CENTRAL_DATABASE_DIRECT_URL: 'postgres://migrator/central',
    CENTRAL_DATABASE_URL: 'postgres://runtime/other_central', OPERATIONAL_DIRECT_URL: 'postgres://migrator/tenant',
    OPERATIONAL_MIGRATION_SCHEMA: 'public', CLOUD_TENANT_DATABASE_URL: 'postgres://runtime/tenant',
  }), /CENTRAL_MIGRATION_DIRECT_URL_DATABASE_MISMATCH/);
  assert.throws(() => validateReleaseMigrationEnvironment({
    NODE_ENV: 'production', CENTRAL_DATABASE_DIRECT_URL: 'postgres://migrator/central',
    CENTRAL_DATABASE_URL: 'postgres://runtime/central', OPERATIONAL_DIRECT_URL: 'postgres://migrator/tenant',
    OPERATIONAL_MIGRATION_SCHEMA: 'public', CLOUD_TENANT_DATABASE_URL: 'postgres://runtime/other_tenant',
  }), /OPERATIONAL_DIRECT_URL_DATABASE_MISMATCH/);
});
