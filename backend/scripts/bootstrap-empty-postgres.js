'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const {
  TARGETS,
  quoteIdentifier,
  resolveTarget,
  readMigrationFiles,
  computeSchemaFingerprint,
  adoptBaseline,
  applyMigrations,
} = require('./migration-runner');

function hasUserSchemaObjectsSql() {
  return `
    SELECT (
      EXISTS (
        SELECT 1
          FROM pg_class c
          JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = $1
           AND c.relkind IN ('r', 'p', 'v', 'm', 'S', 'f')
           AND NOT EXISTS (
             SELECT 1 FROM pg_depend d
              WHERE d.classid = 'pg_class'::regclass
                AND d.objid = c.oid
                AND d.deptype = 'e'
           )
      )
      OR EXISTS (
        SELECT 1
          FROM pg_proc p
          JOIN pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = $1
           AND NOT EXISTS (
             SELECT 1 FROM pg_depend d
              WHERE d.classid = 'pg_proc'::regclass
                AND d.objid = p.oid
                AND d.deptype = 'e'
           )
      )
      OR EXISTS (
        SELECT 1
          FROM pg_type t
          JOIN pg_namespace n ON n.oid = t.typnamespace
         WHERE n.nspname = $1
           AND t.typtype IN ('d', 'e', 'r')
           AND NOT EXISTS (
             SELECT 1 FROM pg_depend d
              WHERE d.classid = 'pg_type'::regclass
                AND d.objid = t.oid
                AND d.deptype = 'e'
           )
      )
    ) AS has_user_objects
  `;
}

async function schemaHasUserObjects(client, schema) {
  const result = await client.query(hasUserSchemaObjectsSql(), [schema]);
  if (!result.rows.length || typeof result.rows[0].has_user_objects !== 'boolean') {
    throw new Error('MIGRATION_BOOTSTRAP_SCHEMA_PREFLIGHT_FAILED');
  }
  return result.rows[0].has_user_objects;
}

function createOperationalBaselineSql() {
  const backendRoot = path.resolve(__dirname, '..');
  const sql = execFileSync('npx', [
    'prisma', 'migrate', 'diff',
    '--from-empty',
    '--to-schema-datamodel', 'prisma/schema.prisma',
    '--script',
  ], { cwd: backendRoot, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  if (!sql.trim()) throw new Error('MIGRATION_BOOTSTRAP_BASELINE_EMPTY');
  return sql;
}

function loadBaselineSql(target) {
  if (target === 'central') {
    return fs.readFileSync(path.resolve(__dirname, '../prisma/central_schema.sql'), 'utf8');
  }
  if (target === 'operational') return createOperationalBaselineSql();
  throw new Error('MIGRATION_TARGET_REQUIRED');
}

function buildBaselineId(target, schema, baselineSql, migrations) {
  const digest = crypto.createHash('sha256')
    .update(target + '\\0' + schema + '\\0' + baselineSql + '\\0')
    .update(migrations.map((migration) => migration.name + ':' + migration.checksum).join('\\n'))
    .digest('hex');
  return 'clean-' + digest.slice(0, 48);
}

async function bootstrapEmptyTarget({
  config,
  poolFactory,
  baselineSql,
  migrations,
  fingerprint = computeSchemaFingerprint,
  adopt = adoptBaseline,
  apply = applyMigrations,
}) {
  const target = config.target;
  const definition = TARGETS[target];
  if (!definition) throw new Error('MIGRATION_TARGET_REQUIRED');
  const schema = config.schema;
  const schemaSql = quoteIdentifier(schema);
  const baselineSqlName = schemaSql + '.' + quoteIdentifier(definition.baseline);
  const pool = poolFactory({ connectionString: config.connectionString, max: 1 });
  let client;
  try {
    client = await pool.connect();
    const schemaExists = await client.query(
      'SELECT schema_name FROM information_schema.schemata WHERE schema_name = $1',
      [schema]
    );
    if (!schemaExists.rows.length) throw new Error('MIGRATION_SCHEMA_NOT_FOUND');

    const baselineTable = await client.query('SELECT to_regclass($1) AS table_name', [schema + '.' + definition.baseline]);
    if (baselineTable.rows[0]?.table_name) {
      const records = await client.query(
        'SELECT baseline_id, baseline_version FROM ' + baselineSqlName + ' ORDER BY adopted_at DESC LIMIT 1'
      );
      if (!records.rows.length) throw new Error('MIGRATION_BASELINE_RECORD_MISSING');
      client.release();
      client = null;
      const result = await apply({
        pool, target, schema, ledger: definition.ledger, migrations,
      });
      return { target, schema, bootstrapped: false, baselineId: records.rows[0].baseline_id, ...result };
    }

    if (await schemaHasUserObjects(client, schema)) {
      throw new Error('MIGRATION_BOOTSTRAP_REFUSES_NON_EMPTY_SCHEMA');
    }

    await client.query(baselineSql);
    const actual = await fingerprint(client, schema);
    const baselineId = buildBaselineId(target, schema, baselineSql, migrations);
    client.release();
    client = null;

    const adopted = await adopt({
      pool,
      target,
      schema,
      baseline: definition.baseline,
      ledger: definition.ledger,
      baselineId,
      baselineVersion: 'baseline',
      expectedFingerprint: actual.fingerprint,
      adoptedBy: 'hrms-clean-install-bootstrap',
      migrations,
    });
    const result = await apply({
      pool, target, schema, ledger: definition.ledger, migrations,
    });
    return { target, schema, bootstrapped: true, baselineId, fingerprint: adopted.fingerprint, ...result };
  } finally {
    if (client) client.release();
    await pool.end();
  }
}

async function main(argv = process.argv.slice(2), env = process.env) {
  const args = Object.fromEntries(argv.filter((arg) => arg.startsWith('--')).map((arg) => {
    const [key, ...value] = arg.slice(2).split('=');
    return [key, value.length ? value.join('=') : true];
  }));
  const target = args.target || env.MIGRATION_TARGET;
  const config = resolveTarget(target, env, args.schema);
  const directory = path.resolve(__dirname, '../db-migrations', target);
  const migrations = readMigrationFiles(directory);
  const baselineSql = loadBaselineSql(target);
  const { Pool } = require('pg');
  const result = await bootstrapEmptyTarget({
    config,
    poolFactory: (options) => new Pool(options),
    baselineSql,
    migrations,
  });
  console.log('[Migration] ' + target + '/' + config.schema
    + ': bootstrap=' + (result.bootstrapped ? 'created' : 'existing')
    + ', applied=' + result.applied.length
    + ', unchanged=' + result.skipped);
}

if (require.main === module) {
  require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
  main().catch((error) => {
    console.error('[Migration] BOOTSTRAP BLOCKED: ' + error.message);
    process.exitCode = 1;
  });
}

module.exports = {
  hasUserSchemaObjectsSql,
  schemaHasUserObjects,
  createOperationalBaselineSql,
  loadBaselineSql,
  buildBaselineId,
  bootstrapEmptyTarget,
  main,
};
