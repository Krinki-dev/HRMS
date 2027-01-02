'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { resolveTarget, normalizeMigrationSql, readMigrationFiles, computeSchemaFingerprint, adoptBaseline, applyMigrations } = require('../scripts/migration-runner');

function withDirectory(run) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'hrms-versioned-migrations-'));
  try { run(directory); } finally { fs.rmSync(directory, { recursive: true, force: true }); }
}

test('versioned migration target requires an explicit target and target-specific URL', () => {
  assert.throws(() => resolveTarget(undefined, {}), /MIGRATION_TARGET_REQUIRED/);
  assert.throws(() => resolveTarget('central', {}), /MIGRATION_DATABASE_URL_REQUIRED/);
  assert.throws(() => resolveTarget('operational', { DEV_TENANT_DATABASE_URL: 'postgres://tenant' }), /OPERATIONAL_MIGRATION_SCHEMA_REQUIRED/);
  assert.deepEqual(resolveTarget('central', { CENTRAL_DATABASE_DIRECT_URL: 'postgres://central', OPERATIONAL_MIGRATION_SCHEMA: 'tenant_a' }),
    { target: 'central', connectionString: 'postgres://central', schema: 'public', ledger: 'hrms_central_schema_migrations' });
  assert.throws(() => resolveTarget('central', { CENTRAL_DIRECT_URL: 'postgres://central', CENTRAL_MIGRATION_SCHEMA: 'central_custom', OPERATIONAL_MIGRATION_SCHEMA: 'tenant_a' }), /CENTRAL_MIGRATION_SCHEMA_MUST_BE_PUBLIC/);
  assert.equal(resolveTarget('operational', { DEV_TENANT_DIRECT_URL: 'postgres://tenant', OPERATIONAL_MIGRATION_SCHEMA: 'tenant_a' }).schema, 'tenant_a');
  assert.throws(() => resolveTarget('central', { CENTRAL_DATABASE_URL: 'postgres://central', CENTRAL_MIGRATION_SCHEMA: 'central_custom' }), /CENTRAL_MIGRATION_SCHEMA_MUST_BE_PUBLIC/);
  assert.throws(() => resolveTarget('central', { NODE_ENV: 'production', CENTRAL_DATABASE_URL: 'postgres://runtime' }), /CENTRAL_MIGRATION_DIRECT_URL_REQUIRED/);
  assert.throws(() => resolveTarget('operational', { NODE_ENV: 'production', DEV_TENANT_DIRECT_URL: 'postgres://runtime', OPERATIONAL_MIGRATION_SCHEMA: 'public' }), /OPERATIONAL_MIGRATION_DIRECT_URL_REQUIRED/);
  assert.equal(resolveTarget('operational', { DEV_TENANT_DIRECT_URL: 'postgres://tenant', OPERATIONAL_MIGRATION_SCHEMA: 'tenant_a' }, 'tenant_override').schema, 'tenant_override');
});

test('migration files require immutable timestamped names and non-empty SQL', () => {
  withDirectory((directory) => {
    assert.throws(() => readMigrationFiles(directory), /NO_VERSIONED_MIGRATIONS/);
    fs.writeFileSync(path.join(directory, 'not-versioned.sql'), 'SELECT 1;');
    assert.throws(() => readMigrationFiles(directory), /INVALID_MIGRATION_FILENAME/);
  });
  withDirectory((directory) => {
    fs.writeFileSync(path.join(directory, '20261227090000_example.sql'), 'SELECT 1;');
    const [migration] = readMigrationFiles(directory);
    assert.match(migration.checksum, /^[a-f0-9]{64}$/);
    assert.equal(migration.name, '20261227090000_example.sql');
  });
});

test('versioned runner serializes a release, records successful SQL and skips identical checksums', async () => {
  const statements = [];
  const ledger = new Map();
  const client = {
    async query(sql, params = []) {
      statements.push(sql);
      if (sql.startsWith('SELECT schema_name')) return { rows: [{ schema_name: 'public' }] };
      if (sql.startsWith('SELECT to_regclass')) return { rows: [{ table_name: 'public.hrms_operational_schema_baselines' }] };
      if (sql.startsWith('SELECT baseline_id')) return { rows: [{ baseline_id: 'approved-baseline-v1', baseline_version: 'baseline', fingerprint: 'c'.repeat(64) }] };
      if (sql.startsWith('SELECT migration_name, checksum')) return { rows: [...ledger.entries()].map(([migration_name, checksum]) => ({ migration_name, checksum })) };
      if (sql.startsWith('SELECT checksum')) {
        const migrationName = params[0];
        return { rows: ledger.has(migrationName) ? [{ checksum: ledger.get(migrationName) }] : [] };
      }
      if (sql.startsWith('INSERT INTO')) { ledger.set(params[0], params[1]); return { rows: [] }; }
      return { rows: [] };
    },
    release() {},
  };
  const pool = { connect: async () => client };
  const migration = { name: '20261227090000_example.sql', checksum: 'a'.repeat(64), sql: 'CREATE TABLE sample (id integer);' };
  const first = await applyMigrations({ pool, target: 'operational', schema: 'public', migrations: [migration] });
  const second = await applyMigrations({ pool, target: 'operational', schema: 'public', migrations: [migration] });
  assert.deepEqual(first.applied, [migration.name]);
  assert.deepEqual(second.applied, []);
  assert.equal(second.skipped, 1);
  assert.ok(statements.includes('BEGIN'));
  assert.ok(statements.includes('COMMIT'));
});

test('versioned runner refuses checksum drift for an already applied migration', async () => {
  const migration = { name: '20261227090000_example.sql', checksum: 'b'.repeat(64), sql: 'SELECT 2;' };
  const client = {
    async query(sql) {
      if (sql.startsWith('SELECT schema_name')) return { rows: [{ schema_name: 'public' }] };
      if (sql.startsWith('SELECT to_regclass')) return { rows: [{ table_name: 'public.hrms_central_schema_baselines' }] };
      if (sql.startsWith('SELECT baseline_id')) return { rows: [{ baseline_id: 'approved-baseline-v1', baseline_version: 'baseline', fingerprint: 'c'.repeat(64) }] };
      if (sql.startsWith('SELECT migration_name, checksum')) return { rows: [{ migration_name: migration.name, checksum: 'a'.repeat(64) }] };
      if (sql.startsWith('SELECT checksum')) return { rows: [{ checksum: 'a'.repeat(64) }] };
      return { rows: [] };
    },
    release() {},
  };
  await assert.rejects(applyMigrations({ pool: { connect: async () => client }, target: 'central', schema: 'public', migrations: [migration] }),
    /MIGRATION_CHECKSUM_MISMATCH/);
});


test('migration loader reads an ordered manifest without copying legacy SQL files', () => {
  withDirectory((root) => {
    const directory = path.join(root, 'operational');
    fs.mkdirSync(directory);
    fs.writeFileSync(path.join(root, '20261227090000_example.sql'), 'BEGIN; SELECT 1; COMMIT;');
    fs.writeFileSync(path.join(directory, 'manifest.json'), JSON.stringify({
      migrations: [{ name: '20261227090000_example.sql', file: '../20261227090000_example.sql' }],
    }));
    const [migration] = readMigrationFiles(directory);
    assert.equal(migration.sql.trim(), 'SELECT 1;');
    assert.match(migration.checksum, /^[a-f0-9]{64}$/);
  });
});

test('migration loader blocks manifest path traversal and malformed transaction wrappers', () => {
  withDirectory((root) => {
    const directory = path.join(root, 'central');
    fs.mkdirSync(directory);
    fs.writeFileSync(path.join(directory, 'manifest.json'), JSON.stringify({
      migrations: [{ name: '20261227090000_example.sql', file: '../../outside.sql' }],
    }));
    assert.throws(() => readMigrationFiles(directory), /MIGRATION_PATH_OUTSIDE_ROOT/);
  });
  assert.throws(() => normalizeMigrationSql('BEGIN; SELECT 1;', 'bad.sql'), /MIGRATION_TRANSACTION_WRAPPER_INVALID/);
});


test('schema fingerprint is stable and includes the security-relevant catalog surfaces', async () => {
  const client = { query: async () => ({ rows: [{ name: 'same' }] }) };
  const first = await computeSchemaFingerprint(client, 'public');
  const second = await computeSchemaFingerprint(client, 'public');
  assert.equal(first.fingerprint, second.fingerprint);
  assert.match(first.fingerprint, /^[a-f0-9]{64}$/);
  assert.deepEqual(Object.keys(first.catalog), ['tables', 'columns', 'constraints', 'indexes', 'views', 'materializedViews', 'partitioning', 'policies', 'triggers', 'routines', 'grants', 'columnGrants', 'sequenceGrants', 'routineGrants', 'schema', 'defaultGrants', 'extensions', 'sequences', 'types', 'enumTypes']);
});

test('baseline adoption refuses a catalog that does not match the approved fingerprint', async () => {
  const client = {
    async query(sql) {
      if (sql.startsWith('SELECT schema_name')) return { rows: [{ schema_name: 'public' }] };
      return { rows: [] };
    },
    release() {},
  };
  await assert.rejects(adoptBaseline({
    pool: { connect: async () => client },
    target: 'central', schema: 'public', baselineId: 'baseline-v1', baselineVersion: '20261227090000_example.sql',
    expectedFingerprint: 'a'.repeat(64), adoptedBy: 'release-review',
    migrations: [{ name: '20261227090000_example.sql', checksum: 'b'.repeat(64), sql: 'SELECT 1;' }],
  }), /MIGRATION_BASELINE_FINGERPRINT_MISMATCH/);
});


test('schema fingerprints normalize dedicated schema names while preserving catalog structure', async () => {
  const clientFor = (schema) => ({
    async query(sql) {
      if (sql.includes('FROM pg_indexes')) return { rows: [{ indexdef: 'CREATE INDEX ON "' + schema + '".employees (company_id)' }] };
      if (sql.includes('FROM pg_namespace')) return { rows: [{ owner: 'hrms_runtime' }] };
      return { rows: [] };
    },
  });
  const shared = await computeSchemaFingerprint(clientFor('public'), 'public');
  const dedicated = await computeSchemaFingerprint(clientFor('tenant_alpha'), 'tenant_alpha');
  assert.equal(shared.fingerprint, dedicated.fingerprint);
});


test('baseline adoption records an immutable checksum ledger through the reviewed version', async () => {
  const inserts = [];
  const client = {
    async query(sql) {
      if (sql.startsWith('SELECT schema_name')) return { rows: [{ schema_name: 'public' }] };
      if (sql.startsWith('SELECT fingerprint')) return { rows: [] };
      if (sql.startsWith('SELECT checksum')) return { rows: [] };
      if (sql.startsWith('INSERT INTO')) inserts.push(sql);
      return { rows: [] };
    },
    release() {},
  };
  const pool = { connect: async () => client };
  const migrations = [
    { name: '20261227080000_first.sql', checksum: 'a'.repeat(64), sql: 'SELECT 1;' },
    { name: '20261227090000_second.sql', checksum: 'b'.repeat(64), sql: 'SELECT 2;' },
    { name: '20261227100000_future.sql', checksum: 'c'.repeat(64), sql: 'SELECT 3;' },
  ];
  const expectedFingerprint = (await computeSchemaFingerprint(client, 'public')).fingerprint;
  const result = await adoptBaseline({
    pool, target: 'operational', schema: 'public', baselineId: 'approved-v1',
    baselineVersion: '20261227090000_second.sql', expectedFingerprint,
    adoptedBy: 'release-review', migrations,
  });
  assert.equal(result.adoptedMigrationCount, 2);
  assert.equal(inserts.filter((sql) => sql.includes('hrms_operational_schema_migrations')).length, 2);
  assert.equal(inserts.filter((sql) => sql.includes('hrms_operational_schema_baselines')).length, 1);
});


test('current Central and Operational manifests resolve every migration and preserve retention SQL integrity', () => {
  const root = path.resolve(__dirname, '../db-migrations');
  const operational = readMigrationFiles(path.join(root, 'operational'));
  const central = readMigrationFiles(path.join(root, 'central'));
  assert.equal(operational.length, 27);
  assert.equal(central.length, 23);
  assert.ok(operational.some((migration) => migration.name === '20270101070000_otp_store_tenant_company_integrity.sql'));

  const identityPrerequisiteIndex = central.findIndex((migration) => migration.name === '20261208000000_tenant_operational_company_id_prerequisite.sql');
  const bootstrapTokensIndex = central.findIndex((migration) => migration.name === '20261208000100_platform_admin_bootstrap_tokens.sql');
  const identityEnforcementIndex = central.findIndex((migration) => migration.name === '20261208000200_tenant_operational_company_identity.sql');
  const bootstrapTokensRlsIndex = central.findIndex((migration) => migration.name === '20261208000300_platform_admin_bootstrap_tokens_rls.sql');
  assert.ok(identityPrerequisiteIndex >= 0, 'Central operational-company identity prerequisite must be registered');
  assert.ok(identityPrerequisiteIndex < bootstrapTokensIndex, 'operational_company_id must exist before bootstrap-token migration');
  assert.ok(bootstrapTokensIndex < identityEnforcementIndex, 'identity uniqueness and immutability migration must follow the prerequisite and token table');
  assert.ok(identityEnforcementIndex < bootstrapTokensRlsIndex, 'bootstrap-token RLS must follow token table creation');
  assert.match(central[identityPrerequisiteIndex].sql, /ADD COLUMN IF NOT EXISTS operational_company_id UUID/i);
  assert.match(central[bootstrapTokensRlsIndex].sql, /ENABLE ROW LEVEL SECURITY/i);
  assert.match(central[bootstrapTokensRlsIndex].sql, /CREATE POLICY platform_admin_bootstrap_tokens_platform_admin/i);

  const retention = central.find((migration) => migration.name === '20261229000100_backup_retention_policy.sql');
  assert.ok(retention, 'Central retention migration must be loaded from its manifest');
  assert.match(retention.sql, /CHECK \(sha256 ~ '\^\[0-9a-f\]\{64\}\$'\)/);
  assert.doesNotMatch(retention.sql.trim(), /COMMIT;$/);
  assert.doesNotMatch(retention.sql, /COMMIT;\s*\),/);
});


test('versioned runner refuses a missing baseline without creating metadata tables', async () => {
  const statements = [];
  const client = {
    async query(sql) {
      statements.push(sql);
      if (sql.startsWith('SELECT schema_name')) return { rows: [{ schema_name: 'public' }] };
      if (sql.startsWith('SELECT to_regclass')) return { rows: [{ table_name: null }] };
      return { rows: [] };
    },
    release() {},
  };
  await assert.rejects(applyMigrations({
    pool: { connect: async () => client }, target: 'central', schema: 'public',
    migrations: [{ name: '20261227090000_example.sql', checksum: 'a'.repeat(64), sql: 'SELECT 1;' }],
  }), /MIGRATION_BASELINE_NOT_ADOPTED/);
  assert.equal(statements.some((sql) => sql.startsWith('CREATE TABLE')), false);
});
