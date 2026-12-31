'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  hasUserSchemaObjectsSql,
  schemaHasUserObjects,
  buildBaselineId,
  stripTransactionStatements,
  validateExistingBaseline,
  bootstrapEmptyTarget,
} = require('../scripts/bootstrap-empty-postgres');

const config = {
  target: 'central',
  schema: 'public',
  connectionString: 'postgres://disposable/central',
  ledger: 'hrms_central_schema_migrations',
};
const migrations = [{
  name: '20261231000000_example.sql',
  checksum: 'a'.repeat(64),
  sql: 'SELECT 1;',
}];

function mockPool(queryHandler) {
  const client = {
    query: queryHandler,
    release() {},
  };
  return {
    connect: async () => client,
    end: async () => {},
  };
}

test('empty-schema detector excludes extension-owned objects and checks relations, routines and custom types', () => {
  const sql = hasUserSchemaObjectsSql();
  assert.match(sql, /relkind IN \('r', 'p', 'v', 'm', 'S', 'f'\)/);
  assert.match(sql, /deptype = 'e'/);
  assert.match(sql, /FROM pg_proc/);
  assert.match(sql, /FROM pg_operator/);
  assert.match(sql, /FROM pg_collation/);
  assert.match(sql, /FROM pg_type/);
});

test('schemaHasUserObjects returns the catalog result without treating unknown as empty', async () => {
  assert.equal(await schemaHasUserObjects({ query: async () => ({ rows: [{ has_user_objects: true }] }) }, 'public'), true);
  assert.equal(await schemaHasUserObjects({ query: async () => ({ rows: [{ has_user_objects: false }] }) }, 'public'), false);
  await assert.rejects(schemaHasUserObjects({ query: async () => ({ rows: [] }) }, 'public'), /MIGRATION_BOOTSTRAP_SCHEMA_PREFLIGHT_FAILED/);
});

test('clean-install baseline identity is deterministic and changes with schema or migration content', () => {
  const first = buildBaselineId('central', 'public', 'CREATE TABLE sample(id int);', migrations);
  assert.equal(first, buildBaselineId('central', 'public', 'CREATE TABLE sample(id int);', migrations));
  assert.notEqual(first, buildBaselineId('central', 'tenant_a', 'CREATE TABLE sample(id int);', migrations));
  assert.notEqual(first, buildBaselineId('central', 'public', 'CREATE TABLE sample(id bigint);', migrations));
});

test('bootstrap refuses a populated schema when no reviewed baseline record exists', async () => {
  let baselineApplied = false;
  const pool = mockPool(async (sql) => {
    if (sql.startsWith('SELECT schema_name')) return { rows: [{ schema_name: 'public' }] };
    if (sql.startsWith('SELECT to_regclass')) return { rows: [{ table_name: null }] };
    if (sql.includes('has_user_objects')) return { rows: [{ has_user_objects: true }] };
    if (sql === 'BASELINE SQL') baselineApplied = true;
    return { rows: [] };
  });
  await assert.rejects(
    bootstrapEmptyTarget({
      config, poolFactory: () => pool, baselineSql: 'BASELINE SQL', migrations,
    }),
    /MIGRATION_BOOTSTRAP_REFUSES_NON_EMPTY_SCHEMA/
  );
  assert.equal(baselineApplied, false);
});

test('bootstrap adopts a generated baseline and applies the manifest only for an empty schema', async () => {
  let baselineApplied = false;
  let adoptedArgs;
  let applyArgs;
  const pool = mockPool(async (sql) => {
    if (sql.startsWith('SELECT schema_name')) return { rows: [{ schema_name: 'public' }] };
    if (sql.startsWith('SELECT to_regclass')) return { rows: [{ table_name: null }] };
    if (sql.includes('has_user_objects')) return { rows: [{ has_user_objects: false }] };
    if (sql === 'BASELINE SQL') { baselineApplied = true; return { rows: [] }; }
    return { rows: [] };
  });
  const result = await bootstrapEmptyTarget({
    config,
    poolFactory: () => pool,
    baselineSql: 'BASELINE SQL',
    migrations,
    fingerprint: async () => ({ fingerprint: 'b'.repeat(64) }),
    adopt: async (args) => { adoptedArgs = args; return { fingerprint: args.expectedFingerprint }; },
    apply: async (args) => { applyArgs = args; return { applied: [migrations[0].name], skipped: 0 }; },
  });
  assert.equal(baselineApplied, true);
  assert.equal(adoptedArgs.baselineVersion, 'baseline');
  assert.equal(adoptedArgs.expectedFingerprint, 'b'.repeat(64));
  assert.equal(adoptedArgs.adoptedBy, 'hrms-clean-install-bootstrap');
  assert.deepEqual(applyArgs.migrations, migrations);
  assert.equal(result.bootstrapped, true);
  assert.equal(result.applied.length, 1);
});

test('bootstrap reuses an existing baseline and never reapplies the baseline SQL', async () => {
  let baselineApplied = false;
  let applyArgs;
  const pool = mockPool(async (sql) => {
    if (sql.startsWith('SELECT schema_name')) return { rows: [{ schema_name: 'public' }] };
    if (sql.startsWith('SELECT to_regclass')) return { rows: [{ table_name: 'hrms_central_schema_baselines' }] };
    if (sql.startsWith('SELECT baseline_id')) return { rows: [{ baseline_id: 'approved-v1', baseline_version: 'baseline', fingerprint: 'b'.repeat(64) }] };
    if (sql.startsWith('SELECT migration_name')) return { rows: [] };
    if (sql === 'BASELINE SQL') baselineApplied = true;
    return { rows: [] };
  });
  const result = await bootstrapEmptyTarget({
    config,
    poolFactory: () => pool,
    baselineSql: 'BASELINE SQL',
    migrations,
    apply: async (args) => { applyArgs = args; return { applied: [], skipped: 1 }; },
  });
  assert.equal(baselineApplied, false);
  assert.equal(applyArgs.schema, 'public');
  assert.equal(result.bootstrapped, false);
  assert.equal(result.baselineId, 'approved-v1');
  assert.equal(result.skipped, 1);
});


test('existing baseline requires a matching complete checksum ledger', async () => {
  const record = { baseline_id: 'approved-v1', baseline_version: migrations[0].name, fingerprint: 'b'.repeat(64) };
  const client = { query: async (sql) => {
    if (sql.startsWith('SELECT to_regclass')) return { rows: [{ table_name: 'public.hrms_central_schema_migrations' }] };
    if (sql.startsWith('SELECT migration_name')) return { rows: [{ migration_name: migrations[0].name, checksum: migrations[0].checksum }] };
    return { rows: [] };
  } };
  assert.equal((await validateExistingBaseline(client, 'public', {
    ledger: 'hrms_central_schema_migrations',
  }, migrations, record)).baseline_id, 'approved-v1');
  await assert.rejects(validateExistingBaseline({ query: async (sql) => sql.startsWith('SELECT to_regclass')
    ? { rows: [{ table_name: 'public.hrms_central_schema_migrations' }] } : { rows: [] } }, 'public', {
    ledger: 'hrms_central_schema_migrations',
  }, migrations, record), /MIGRATION_BASELINE_LEDGER_INCOMPLETE/);
  await assert.rejects(validateExistingBaseline({ query: async () => ({ rows: [] }) }, 'public', {
    ledger: 'hrms_central_schema_migrations',
  }, migrations, { ...record, fingerprint: 'not-a-fingerprint' }), /MIGRATION_BASELINE_RECORD_INVALID/);
  const twoMigrations = [migrations[0], { name: '20261231000100_next.sql', checksum: 'c'.repeat(64) }];
  const outOfOrderClient = { query: async (sql) => {
    if (sql.startsWith('SELECT to_regclass')) return { rows: [{ table_name: 'public.hrms_central_schema_migrations' }] };
    if (sql.startsWith('SELECT migration_name')) return { rows: [{ migration_name: twoMigrations[1].name, checksum: twoMigrations[1].checksum }] };
    return { rows: [] };
  } };
  await assert.rejects(validateExistingBaseline(outOfOrderClient, 'public', {
    ledger: 'hrms_central_schema_migrations',
  }, twoMigrations, { ...record, baseline_version: 'baseline' }), /MIGRATION_BASELINE_LEDGER_ORDER_INVALID/);
});


test('Operational baseline is installed inside the selected schema search path', async () => {
  const statements = [];
  let adoptedArgs;
  const client = { query: async (sql) => {
    statements.push(sql);
    if (sql.startsWith('SELECT schema_name')) return { rows: [{ schema_name: 'tenant_a' }] };
    if (sql.startsWith('SELECT to_regclass')) return { rows: [{ table_name: null }] };
    if (sql.includes('has_user_objects')) return { rows: [{ has_user_objects: false }] };
    return { rows: [] };
  }, release() {} };
  const pool = { connect: async () => client, end: async () => {} };
  const operationalConfig = { ...config, target: 'operational', schema: 'tenant_a' };
  const result = await bootstrapEmptyTarget({
    config: operationalConfig, poolFactory: () => pool, baselineSql: 'BASELINE SQL', migrations,
    fingerprint: async () => ({ fingerprint: 'c'.repeat(64) }),
    adopt: async (args) => { adoptedArgs = args; return { fingerprint: args.expectedFingerprint }; },
    apply: async () => ({ applied: [], skipped: 0 }),
  });
  assert.ok(statements.includes('SET LOCAL search_path TO "tenant_a", public'));
  assert.ok(statements.indexOf('BEGIN') < statements.indexOf('BASELINE SQL'));
  assert.ok(statements.indexOf('BASELINE SQL') < statements.indexOf('COMMIT'));
  assert.equal(adoptedArgs.schema, 'tenant_a');
  assert.equal(result.bootstrapped, true);
});


test('Central baseline transaction wrappers are removed so bootstrap can commit atomically', () => {
  assert.equal(stripTransactionStatements('-- header\\nBEGIN;\\nCREATE TABLE sample (id int);\\nCOMMIT;\\n'), '-- header\\nCREATE TABLE sample (id int);\\n');
  assert.throws(() => stripTransactionStatements('ROLLBACK;'), /MIGRATION_BOOTSTRAP_TRANSACTION_CONTROL_UNSUPPORTED/);
});
