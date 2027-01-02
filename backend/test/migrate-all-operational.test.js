'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { resolveOperationalTargets, migrateAllOperationalTenants } = require('../scripts/migrate-all-operational');

test('operational migration targets deduplicate shared DB/schema and isolate dedicated schemas', () => {
  const tenants = [
    { id: 'shared-a' }, { id: 'shared-b' }, { id: 'dedicated-c' },
  ];
  const targets = resolveOperationalTargets(tenants, (tenant) => ({
    databaseUrl: tenant.id === 'dedicated-c'
      ? 'postgresql://user:pass@db.example/hrms?schema=tenant_c'
      : 'postgresql://user:pass@db.example/hrms?schema=public',
    schemaName: tenant.id === 'dedicated-c' ? 'tenant_c' : 'public',
    storageTier: tenant.id === 'dedicated-c' ? 'dedicated_schema' : 'shared',
  }));
  assert.equal(targets.length, 2);
  assert.equal(targets.find((target) => target.schema === 'public').tenantIds.length, 2);
  assert.equal(targets.find((target) => target.schema === 'tenant_c').tenantIds[0], 'dedicated-c');
  assert.equal(targets[0].connectionString.includes('schema='), false);
});

test('operational orchestrator migrates each unique ready target sequentially and closes pools', async () => {
  const poolEvents = [];
  const applied = [];
  const centralDb = { tenants: { findMany: async (args) => {
    assert.deepEqual(args.where, { storage_status: 'ready', deleted_at: null });
    return [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  } } };
  const result = await migrateAllOperationalTenants({
    centralDb,
    resolveStorageTarget: (tenant) => ({
      databaseUrl: tenant.id === 'c' ? 'postgres://db/tenant?schema=tenant_c' : 'postgres://db/shared?schema=public',
      schemaName: tenant.id === 'c' ? 'tenant_c' : 'public',
      storageTier: tenant.id === 'c' ? 'dedicated_schema' : 'shared',
    }),
    poolFactory: (config) => {
      poolEvents.push(['open', config.connectionString]);
      return { end: async () => poolEvents.push(['close', config.connectionString]) };
    },
    apply: async (args) => {
      applied.push({ target: args.target, schema: args.schema, tenantCount: args.migrations.length });
      return { applied: ['migration.sql'], skipped: 0 };
    },
    migrations: [{ name: 'migration.sql' }],
  });
  assert.equal(result.tenantCount, 3);
  assert.equal(result.targetCount, 2);
  assert.deepEqual(applied.map((item) => item.schema).sort(), ['public', 'tenant_c']);
  assert.equal(poolEvents.filter((item) => item[0] === 'open').length, 2);
  assert.equal(poolEvents.filter((item) => item[0] === 'close').length, 2);
});

test('operational orchestrator stops on a target failure and still closes its pool', async () => {
  let closed = false;
  await assert.rejects(migrateAllOperationalTenants({
    centralDb: { tenants: { findMany: async () => [{ id: 'a' }] } },
    resolveStorageTarget: () => ({ databaseUrl: 'postgres://db/a', schemaName: 'public', storageTier: 'dedicated_database' }),
    poolFactory: () => ({ end: async () => { closed = true; } }),
    apply: async () => { throw new Error('MIGRATION_FAILED'); },
    migrations: [{ name: 'migration.sql' }],
  }), /MIGRATION_FAILED/);
  assert.equal(closed, true);
});


test('shared and dedicated-schema targets use the separate Operational migration URL', () => {
  const tenants = [{ id: 'shared-a' }, { id: 'schema-b' }, { id: 'enterprise-c' }];
  const targets = resolveOperationalTargets(tenants, (tenant) => ({
    databaseUrl: tenant.id === 'enterprise-c'
      ? 'postgresql://runtime@enterprise-db.example/enterprise?schema=public'
      : 'postgresql://runtime@pooler.example/hrms?schema=' + (tenant.id === 'shared-a' ? 'public' : 'tenant_b'),
    schemaName: tenant.id === 'shared-a' ? 'public' : tenant.id === 'schema-b' ? 'tenant_b' : null,
    storageTier: tenant.id === 'shared-a' ? 'shared' : tenant.id === 'schema-b' ? 'dedicated_schema' : 'dedicated_database',
  }), { sharedDirectUrl: 'postgresql://migrator@direct.example/hrms' });
  assert.equal(targets.find((target) => target.schema === 'public').connectionString, 'postgresql://migrator@direct.example/hrms');
  assert.equal(targets.find((target) => target.schema === 'tenant_b').connectionString, 'postgresql://migrator@direct.example/hrms');
  assert.equal(targets.find((target) => target.storageTier === 'dedicated_database').connectionString, 'postgresql://runtime@enterprise-db.example/enterprise');
});

test('shared migration URL must identify the same database as the resolved runtime target', () => {
  assert.throws(() => resolveOperationalTargets([{ id: 'shared' }], () => ({
    databaseUrl: 'postgresql://runtime@pooler.example/hrms?schema=public',
    schemaName: 'public', storageTier: 'shared',
  }), { sharedDirectUrl: 'postgresql://migrator@direct.example/another_db' }), /OPERATIONAL_DIRECT_URL_DATABASE_MISMATCH/);
});


test('production release refuses dedicated database migrations without a dedicated migration credential', () => {
  assert.throws(() => resolveOperationalTargets([{ id: 'enterprise' }], () => ({
    databaseUrl: 'postgresql://runtime@enterprise-db.example/enterprise',
    schemaName: null,
    storageTier: 'dedicated_database',
  }), { requireDedicatedDatabaseDirectUrl: true }), /OPERATIONAL_DEDICATED_DATABASE_MIGRATION_CREDENTIAL_REQUIRED/);
});
