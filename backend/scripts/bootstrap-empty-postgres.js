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
        SELECT 1 FROM pg_operator o JOIN pg_namespace n ON n.oid = o.oprnamespace
         WHERE n.nspname = $1
           AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_operator'::regclass AND d.objid = o.oid AND d.deptype = 'e')
      )
      OR EXISTS (
        SELECT 1 FROM pg_collation c JOIN pg_namespace n ON n.oid = c.collnamespace
         WHERE n.nspname = $1
           AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_collation'::regclass AND d.objid = c.oid AND d.deptype = 'e')
      )
      OR EXISTS (
        SELECT 1 FROM pg_conversion c JOIN pg_namespace n ON n.oid = c.connamespace
         WHERE n.nspname = $1
           AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_conversion'::regclass AND d.objid = c.oid AND d.deptype = 'e')
      )
      OR EXISTS (
        SELECT 1 FROM pg_opclass c JOIN pg_namespace n ON n.oid = c.opcnamespace
         WHERE n.nspname = $1
           AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_opclass'::regclass AND d.objid = c.oid AND d.deptype = 'e')
      )
      OR EXISTS (
        SELECT 1 FROM pg_opfamily f JOIN pg_namespace n ON n.oid = f.opfnamespace
         WHERE n.nspname = $1
           AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_opfamily'::regclass AND d.objid = f.oid AND d.deptype = 'e')
      )
      OR EXISTS (
        SELECT 1 FROM pg_ts_config c JOIN pg_namespace n ON n.oid = c.cfgnamespace
         WHERE n.nspname = $1
           AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_ts_config'::regclass AND d.objid = c.oid AND d.deptype = 'e')
      )
      OR EXISTS (
        SELECT 1 FROM pg_ts_dict dct JOIN pg_namespace n ON n.oid = dct.dictnamespace
         WHERE n.nspname = $1
           AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_ts_dict'::regclass AND d.objid = dct.oid AND d.deptype = 'e')
      )
      OR EXISTS (
        SELECT 1 FROM pg_ts_parser p JOIN pg_namespace n ON n.oid = p.prsnamespace
         WHERE n.nspname = $1
           AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_ts_parser'::regclass AND d.objid = p.oid AND d.deptype = 'e')
      )
      OR EXISTS (
        SELECT 1 FROM pg_ts_template t JOIN pg_namespace n ON n.oid = t.tmplnamespace
         WHERE n.nspname = $1
           AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_ts_template'::regclass AND d.objid = t.oid AND d.deptype = 'e')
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

function stripTransactionStatements(sql) {
  const stripped = String(sql || '').replace(/^\\s*(?:BEGIN(?:\\s+TRANSACTION)?|COMMIT)\\s*;\\s*$/gim, '');
  if (/^\\s*(?:BEGIN|COMMIT|ROLLBACK)\\s*;/im.test(stripped)) {
    throw new Error('MIGRATION_BOOTSTRAP_TRANSACTION_CONTROL_UNSUPPORTED');
  }
  return stripped;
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

async function validateExistingBaseline(client, schema, definition, migrations, record) {
  if (!record || typeof record.baseline_id !== 'string'
      || !/^[a-z0-9][a-z0-9._-]{1,127}$/i.test(record.baseline_id)
      || typeof record.fingerprint !== 'string' || !/^[a-f0-9]{64}$/i.test(record.fingerprint)) {
    throw new Error('MIGRATION_BASELINE_RECORD_INVALID');
  }
  if (record.baseline_version !== 'baseline'
      && !migrations.some((migration) => migration.name === record.baseline_version)) {
    throw new Error('MIGRATION_BASELINE_VERSION_UNKNOWN');
  }
  const ledgerTable = await client.query('SELECT to_regclass($1) AS table_name', [schema + '.' + definition.ledger]);
  if (!ledgerTable.rows[0]?.table_name) throw new Error('MIGRATION_BASELINE_LEDGER_MISSING');
  const ledger = await client.query(
    'SELECT migration_name, checksum FROM ' + quoteIdentifier(schema) + '.' + quoteIdentifier(definition.ledger)
  );
  const known = new Map(migrations.map((migration) => [migration.name, migration.checksum]));
  const recorded = new Map();
  for (const row of ledger.rows) {
    if (!known.has(row.migration_name) || String(row.checksum).trim() !== known.get(row.migration_name)) {
      throw new Error('MIGRATION_BASELINE_LEDGER_DRIFT: ' + row.migration_name);
    }
    recorded.set(row.migration_name, String(row.checksum).trim());
  }
  if (record.baseline_version !== 'baseline') {
    for (const migration of migrations.filter((entry) => entry.name <= record.baseline_version)) {
      if (recorded.get(migration.name) !== migration.checksum) {
        throw new Error('MIGRATION_BASELINE_LEDGER_INCOMPLETE: ' + migration.name);
      }
    }
  }
  let missingEarlierMigration = false;
  for (const migration of migrations) {
    if (recorded.has(migration.name) && missingEarlierMigration) {
      throw new Error('MIGRATION_BASELINE_LEDGER_ORDER_INVALID: ' + migration.name);
    }
    if (!recorded.has(migration.name)) missingEarlierMigration = true;
  }
  return record;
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
        'SELECT baseline_id, baseline_version, fingerprint FROM ' + baselineSqlName + ' ORDER BY adopted_at DESC LIMIT 1'
      );
      if (!records.rows.length) throw new Error('MIGRATION_BASELINE_RECORD_MISSING');
      const existingBaseline = await validateExistingBaseline(client, schema, definition, migrations, records.rows[0]);
      client.release();
      client = null;
      const result = await apply({
        pool, target, schema, ledger: definition.ledger, migrations,
      });
      return { target, schema, bootstrapped: false, baselineId: existingBaseline.baseline_id, ...result };
    }

    if (await schemaHasUserObjects(client, schema)) {
      throw new Error('MIGRATION_BOOTSTRAP_REFUSES_NON_EMPTY_SCHEMA');
    }

    await client.query('BEGIN');
    try {
      if (target === 'operational') {
        await client.query('SET LOCAL search_path TO ' + schemaSql + ', public');
      }
      await client.query(target === 'central' ? stripTransactionStatements(baselineSql) : baselineSql);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    }
    await client.query('BEGIN');
    let actual;
    try {
      await client.query('SET LOCAL search_path TO ' + schemaSql + ', public');
      actual = await fingerprint(client, schema);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    }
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
  stripTransactionStatements,
  buildBaselineId,
  validateExistingBaseline,
  bootstrapEmptyTarget,
  main,
};
