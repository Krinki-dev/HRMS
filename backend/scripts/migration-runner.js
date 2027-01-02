'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const TARGETS = Object.freeze({
  central: {
    ledger: 'hrms_central_schema_migrations',
    baseline: 'hrms_central_schema_baselines',
    urlVariables: ['CENTRAL_DATABASE_DIRECT_URL', 'CENTRAL_DIRECT_URL', 'CENTRAL_DATABASE_URL'],
    schemaVariables: ['CENTRAL_MIGRATION_SCHEMA'],
    schemaRequired: false,
  },
  operational: {
    ledger: 'hrms_operational_schema_migrations',
    baseline: 'hrms_operational_schema_baselines',
    urlVariables: ['OPERATIONAL_DIRECT_URL', 'DEV_TENANT_DIRECT_URL', 'CLOUD_TENANT_DATABASE_URL', 'DEV_TENANT_DATABASE_URL'],
    schemaVariables: ['OPERATIONAL_MIGRATION_SCHEMA'],
    schemaRequired: true,
  },
});

function quoteIdentifier(value) {
  if (typeof value !== 'string' || !/^[a-z_][a-z0-9_]*$/i.test(value)) throw new Error('INVALID_MIGRATION_SCHEMA');
  return '"' + value.replace(/"/g, '""') + '"';
}

function resolveTarget(target, env = process.env, schemaOverride) {
  const definition = TARGETS[target];
  if (!definition) throw new Error('MIGRATION_TARGET_REQUIRED');
  if (env.NODE_ENV === 'production' && target === 'central'
      && !(env.CENTRAL_DATABASE_DIRECT_URL || env.CENTRAL_DIRECT_URL)) {
    throw new Error('CENTRAL_MIGRATION_DIRECT_URL_REQUIRED');
  }
  if (env.NODE_ENV === 'production' && target === 'operational' && !env.OPERATIONAL_DIRECT_URL) {
    throw new Error('OPERATIONAL_MIGRATION_DIRECT_URL_REQUIRED');
  }
  const connectionString = definition.urlVariables.map((key) => env[key]).find((value) => typeof value === 'string' && value.trim());
  if (!connectionString) throw new Error('MIGRATION_DATABASE_URL_REQUIRED');
  const configuredSchema = definition.schemaVariables.map((key) => env[key]).find((value) => typeof value === 'string' && value.trim());
  const schema = schemaOverride || configuredSchema || (target === 'central' ? 'public' : undefined);
  if (definition.schemaRequired && !schema) throw new Error('OPERATIONAL_MIGRATION_SCHEMA_REQUIRED');
  if (target === 'central' && schema !== 'public') throw new Error('CENTRAL_MIGRATION_SCHEMA_MUST_BE_PUBLIC');
  quoteIdentifier(schema);
  return { target, connectionString, schema, ledger: definition.ledger };
}

function normalizeMigrationSql(rawSql, name) {
  let sql = String(rawSql || '');
  const hasOuterBegin = /^\s*(?:(?:--[^\n]*(?:\n|$))|(?:\/\*[\s\S]*?\*\/\s*))*\s*BEGIN(?:\s+TRANSACTION)?\s*;/i.test(sql);
  const hasOuterCommit = /COMMIT\s*;\s*(?:(?:--[^\n]*(?:\n|$))|(?:\/\*[\s\S]*?\*\/\s*))*$/i.test(sql);
  if (hasOuterBegin !== hasOuterCommit) throw new Error('MIGRATION_TRANSACTION_WRAPPER_INVALID: ' + name);
  if (hasOuterBegin) {
    sql = sql.replace(/^\s*(?:(?:--[^\n]*(?:\n|$))|(?:\/\*[\s\S]*?\*\/\s*))*\s*(BEGIN(?:\s+TRANSACTION)?\s*;\s*)/i, (match) => match.replace(/BEGIN(?:\s+TRANSACTION)?\s*;\s*/i, ''));
    sql = sql.replace(/COMMIT\s*;\s*(?:(?:--[^\n]*(?:\n|$))|(?:\/\*[\s\S]*?\*\/\s*))*$/i, '');
  }
  if (/^\s*(BEGIN|COMMIT|ROLLBACK)\s*;/im.test(sql)) throw new Error('MIGRATION_MUST_NOT_MANAGE_TRANSACTION: ' + name);
  if (!sql.trim()) throw new Error('EMPTY_MIGRATION: ' + name);
  return sql;
}

function readMigrationFiles(directory) {
  if (!fs.existsSync(directory) || !fs.statSync(directory).isDirectory()) throw new Error('MIGRATION_DIRECTORY_MISSING');
  const rootDirectory = path.resolve(directory, '..');
  const manifestPath = path.join(directory, 'manifest.json');
  let entries;
  if (fs.existsSync(manifestPath)) {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    if (!manifest || !Array.isArray(manifest.migrations)) throw new Error('INVALID_MIGRATION_MANIFEST');
    if (manifest.target && manifest.target !== path.basename(directory)) throw new Error('MIGRATION_MANIFEST_TARGET_MISMATCH');
    entries = manifest.migrations;
  } else {
    entries = fs.readdirSync(directory).filter((name) => name.endsWith('.sql')).sort()
      .map((name) => ({ name, file: name }));
  }
  if (entries.length === 0) throw new Error('NO_VERSIONED_MIGRATIONS');
  const seenNames = new Set();
  let previousName = null;
  return entries.map((entry) => {
    const name = entry?.name;
    const relativeFile = entry?.file;
    if (typeof name !== 'string' || !/^\d{14}_[a-z0-9_]+\.sql$/.test(name)) throw new Error('INVALID_MIGRATION_FILENAME: ' + String(name));
    if (seenNames.has(name) || (previousName && previousName >= name)) throw new Error('MIGRATION_MANIFEST_ORDER_INVALID: ' + name);
    seenNames.add(name);
    previousName = name;
    if (typeof relativeFile !== 'string' || path.isAbsolute(relativeFile)) throw new Error('INVALID_MIGRATION_PATH: ' + name);
    const filePath = path.resolve(directory, relativeFile);
    const relativeToRoot = path.relative(rootDirectory, filePath);
    if (relativeToRoot.startsWith('..') || path.isAbsolute(relativeToRoot) || !filePath.endsWith('.sql')) {
      throw new Error('MIGRATION_PATH_OUTSIDE_ROOT: ' + name);
    }
    const rawSql = fs.readFileSync(filePath, 'utf8');
    const sql = normalizeMigrationSql(rawSql, name);
    return { name, sql, checksum: crypto.createHash('sha256').update(sql, 'utf8').digest('hex') };
  });
}


async function computeSchemaFingerprint(client, schema) {
  const excluded = ['prisma_migrations', 'hrms_central_schema_migrations', 'hrms_operational_schema_migrations',
    'hrms_central_schema_baselines', 'hrms_operational_schema_baselines'];
  const catalog = {};
  const queries = [
    ['tables', 'SELECT t.table_name, t.table_type, pg_get_userbyid(c.relowner) AS owner, c.relrowsecurity, c.relforcerowsecurity FROM information_schema.tables t JOIN pg_class c ON c.relname = t.table_name JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = t.table_schema WHERE t.table_schema = $1 AND t.table_name <> ALL($2::text[]) ORDER BY t.table_name'],
    ['columns', 'SELECT table_name, column_name, ordinal_position, data_type, udt_name, is_nullable, column_default, character_maximum_length, numeric_precision, numeric_scale FROM information_schema.columns WHERE table_schema = $1 AND table_name <> ALL($2::text[]) ORDER BY table_name, ordinal_position'],
    ['constraints', 'SELECT c.relname AS table_name, con.conname, con.contype, con.condeferrable, con.condeferred, pg_get_constraintdef(con.oid, true) AS definition FROM pg_constraint con JOIN pg_class c ON c.oid = con.conrelid JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = $1 AND c.relname <> ALL($2::text[]) ORDER BY c.relname, con.conname'],
    ['indexes', 'SELECT tablename, indexname, indexdef FROM pg_indexes WHERE schemaname = $1 AND tablename <> ALL($2::text[]) ORDER BY tablename, indexname'],
    ['views', 'SELECT viewname, viewowner, definition FROM pg_views WHERE schemaname = $1 ORDER BY viewname'],
    ['materializedViews', 'SELECT matviewname, matviewowner, definition, ispopulated FROM pg_matviews WHERE schemaname = $1 ORDER BY matviewname'],
    ['partitioning', 'SELECT parent.relname AS parent_table, child.relname AS partition_table, pg_get_expr(child.relpartbound, child.oid, true) AS partition_bound FROM pg_inherits i JOIN pg_class parent ON parent.oid = i.inhparent JOIN pg_class child ON child.oid = i.inhrelid JOIN pg_namespace n ON n.oid = child.relnamespace WHERE n.nspname = $1 ORDER BY parent.relname, child.relname'],
    ['policies', `SELECT c.relname AS table_name, c.relrowsecurity, c.relforcerowsecurity, p.polname, p.polcmd, p.polpermissive, (SELECT string_agg(CASE WHEN policy_role.role_oid = 0 THEN 'PUBLIC' ELSE role_name.rolname END, ',' ORDER BY CASE WHEN policy_role.role_oid = 0 THEN 'PUBLIC' ELSE role_name.rolname END) FROM unnest(p.polroles) AS policy_role(role_oid) LEFT JOIN pg_roles role_name ON role_name.oid = policy_role.role_oid) AS roles, pg_get_expr(p.polqual, p.polrelid) AS using_expression, pg_get_expr(p.polwithcheck, p.polrelid) AS check_expression FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = $1 AND c.relname <> ALL($2::text[]) ORDER BY c.relname, p.polname`],
    ['triggers', 'SELECT c.relname AS table_name, t.tgname, pg_get_triggerdef(t.oid, true) AS definition FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = $1 AND NOT t.tgisinternal AND c.relname <> ALL($2::text[]) ORDER BY c.relname, t.tgname'],
    ['routines', `SELECT p.proname, pg_get_function_identity_arguments(p.oid) AS arguments, pg_get_functiondef(p.oid) AS definition, pg_get_userbyid(p.proowner) AS owner, p.proacl FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = $1 AND p.prokind IN ('f', 'p', 'w') ORDER BY p.proname, arguments`],
    ['grants', 'SELECT table_name, grantee, privilege_type, is_grantable FROM information_schema.role_table_grants WHERE table_schema = $1 AND table_name <> ALL($2::text[]) ORDER BY table_name, grantee, privilege_type'],
    ['columnGrants', 'SELECT table_name, column_name, grantee, privilege_type, is_grantable FROM information_schema.column_privileges WHERE table_schema = $1 AND table_name <> ALL($2::text[]) ORDER BY table_name, column_name, grantee, privilege_type'],
    ['sequenceGrants', `SELECT c.relname AS sequence_name, CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE grantee.rolname END AS grantee, a.privilege_type, a.is_grantable FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace CROSS JOIN LATERAL aclexplode(COALESCE(c.relacl, acldefault('S', c.relowner))) a LEFT JOIN pg_roles grantee ON grantee.oid = a.grantee WHERE n.nspname = $1 AND c.relkind = 'S' ORDER BY c.relname, grantee, a.privilege_type`],
    ['routineGrants', `SELECT p.proname AS routine_name, pg_get_function_identity_arguments(p.oid) AS arguments, CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE grantee.rolname END AS grantee, a.privilege_type, a.is_grantable FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace CROSS JOIN LATERAL aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) a LEFT JOIN pg_roles grantee ON grantee.oid = a.grantee WHERE n.nspname = $1 ORDER BY p.proname, arguments, grantee, a.privilege_type`],
    ['schema', 'SELECT nspname, pg_get_userbyid(nspowner) AS owner, nspacl FROM pg_namespace WHERE nspname = $1'],
    ['defaultGrants', `SELECT d.defaclobjtype, pg_get_userbyid(d.defaclrole) AS owner, COALESCE(n.nspname, '') AS schema_name, d.defaclacl FROM pg_default_acl d LEFT JOIN pg_namespace n ON n.oid = d.defaclnamespace WHERE d.defaclnamespace = 0 OR n.nspname = $1 ORDER BY d.defaclobjtype, owner, schema_name`],
    ['extensions', 'SELECT e.extname, e.extversion, n.nspname AS schema_name FROM pg_extension e JOIN pg_namespace n ON n.oid = e.extnamespace WHERE n.nspname = $1 ORDER BY e.extname'],
    ['sequences', 'SELECT c.relname, pg_get_userbyid(c.relowner) AS owner, s.seqtypid::regtype::text AS data_type, s.seqstart, s.seqincrement, s.seqmax, s.seqmin, s.seqcache, s.seqcycle FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace JOIN pg_sequence s ON s.seqrelid = c.oid WHERE n.nspname = $1 AND c.relkind = \'S\' ORDER BY c.relname'],
    ['types', 'SELECT t.typname, t.typtype, t.typcategory, t.typnotnull, t.typdefault, format_type(t.oid, NULL) AS formatted_type, bt.typname AS base_type, bn.nspname AS base_schema FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace LEFT JOIN pg_type bt ON bt.oid = t.typbasetype LEFT JOIN pg_namespace bn ON bn.oid = bt.typnamespace WHERE n.nspname = $1 AND t.typtype IN (\'c\', \'d\', \'e\', \'m\', \'r\') AND (t.typrelid = 0 OR NOT EXISTS (SELECT 1 FROM pg_class owned_table WHERE owned_table.oid = t.typrelid AND owned_table.relname = ANY($2::text[]))) ORDER BY t.typname'],
    ['enumTypes', 'SELECT t.typname, e.enumlabel, e.enumsortorder FROM pg_type t JOIN pg_enum e ON e.enumtypid = t.oid JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = $1 ORDER BY t.typname, e.enumsortorder'],
  ];
  for (const [key, sql] of queries) {
    const params = sql.includes('$2') ? [schema, excluded] : [schema];
    const result = await client.query(sql, params);
    catalog[key] = result.rows;
  }
  function normalizeSchemaReferences(value) {
    if (typeof value === 'string') {
      return value.replaceAll('"' + schema + '".', '"{schema}".').replaceAll(schema + '.', '{schema}.');
    }
    if (Array.isArray(value)) return value.map(normalizeSchemaReferences);
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, normalizeSchemaReferences(item)]));
    }
    return value;
  }
  const normalizedCatalog = normalizeSchemaReferences(catalog);
  const serialized = JSON.stringify(normalizedCatalog);
  return { fingerprint: crypto.createHash('sha256').update(serialized, 'utf8').digest('hex'), catalog: normalizedCatalog };
}

async function adoptBaseline({ pool, target, schema, baseline, ledger, baselineId, baselineVersion, expectedFingerprint, adoptedBy, migrations }) {
  if (typeof baselineId !== 'string' || !/^[a-z0-9][a-z0-9._-]{1,127}$/i.test(baselineId)) throw new Error('MIGRATION_BASELINE_ID_REQUIRED');
  if (typeof expectedFingerprint !== 'string' || !/^[a-f0-9]{64}$/i.test(expectedFingerprint)) throw new Error('MIGRATION_BASELINE_FINGERPRINT_REQUIRED');
  if (typeof adoptedBy !== 'string' || !adoptedBy.trim() || adoptedBy.length > 128) throw new Error('MIGRATION_BASELINE_ADOPTED_BY_REQUIRED');
  if (typeof baselineVersion !== 'string' || !migrations?.length) throw new Error('MIGRATION_BASELINE_VERSION_REQUIRED');
  if (baselineVersion !== 'baseline' && !migrations.some((migration) => migration.name === baselineVersion)) {
    throw new Error('MIGRATION_BASELINE_VERSION_UNKNOWN');
  }
  const schemaSql = quoteIdentifier(schema);
  const baselineSql = schemaSql + '.' + quoteIdentifier(baseline || TARGETS[target]?.baseline || '');
  const ledgerSql = schemaSql + '.' + quoteIdentifier(ledger || TARGETS[target]?.ledger || '');
  const client = await pool.connect();
  try {
    const schemaExists = await client.query('SELECT schema_name FROM information_schema.schemata WHERE schema_name = $1', [schema]);
    if (!schemaExists.rows.length) throw new Error('MIGRATION_SCHEMA_NOT_FOUND');
    await client.query('BEGIN');
    try {
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', ['hrms:baseline:' + target + ':' + schema]);
      await client.query('SET LOCAL search_path TO ' + schemaSql + ', public');
      const actual = await computeSchemaFingerprint(client, schema);
      if (actual.fingerprint !== expectedFingerprint.toLowerCase()) {
        throw new Error('MIGRATION_BASELINE_FINGERPRINT_MISMATCH: expected ' + expectedFingerprint + ' but catalog is ' + actual.fingerprint);
      }
      await client.query(
        'CREATE TABLE IF NOT EXISTS ' + baselineSql + ' (' +
        'baseline_id TEXT PRIMARY KEY, baseline_version TEXT NOT NULL, fingerprint CHAR(64) NOT NULL, adopted_at TIMESTAMPTZ NOT NULL DEFAULT now(), adopted_by VARCHAR(128) NOT NULL)'
      );
      await client.query('ALTER TABLE ' + baselineSql + ' ADD COLUMN IF NOT EXISTS baseline_version TEXT NOT NULL DEFAULT \'baseline\'');
      await client.query(
        'CREATE TABLE IF NOT EXISTS ' + ledgerSql + ' (' +
        'migration_name TEXT PRIMARY KEY, checksum CHAR(64) NOT NULL, applied_at TIMESTAMPTZ NOT NULL DEFAULT now(), execution_ms INTEGER NOT NULL)'
      );
      const prior = await client.query('SELECT fingerprint, baseline_version FROM ' + baselineSql + ' WHERE baseline_id = $1', [baselineId]);
      if (prior.rows.length && (String(prior.rows[0].fingerprint).trim() !== actual.fingerprint
        || prior.rows[0].baseline_version !== baselineVersion)) {
        throw new Error('MIGRATION_BASELINE_ID_CHECKSUM_MISMATCH');
      }
      const adoptedMigrations = baselineVersion === 'baseline' ? [] : migrations.filter((migration) => migration.name <= baselineVersion);
      for (const migration of adoptedMigrations) {
        const history = await client.query('SELECT checksum FROM ' + ledgerSql + ' WHERE migration_name = $1', [migration.name]);
        if (history.rows.length) {
          if (String(history.rows[0].checksum).trim() !== migration.checksum) throw new Error('MIGRATION_CHECKSUM_MISMATCH: ' + migration.name);
        } else {
          await client.query(
            'INSERT INTO ' + ledgerSql + ' (migration_name, checksum, execution_ms) VALUES ($1, $2, 0)',
            [migration.name, migration.checksum]
          );
        }
      }
      if (!prior.rows.length) {
        await client.query(
          'INSERT INTO ' + baselineSql + ' (baseline_id, baseline_version, fingerprint, adopted_by) VALUES ($1, $2, $3, $4)',
          [baselineId, baselineVersion, actual.fingerprint, adoptedBy.trim()]
        );
      }
      await client.query('COMMIT');
      return { target, schema, baselineId, baselineVersion, fingerprint: actual.fingerprint, alreadyAdopted: prior.rows.length > 0, adoptedMigrationCount: adoptedMigrations.length };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    }
  } finally {
    client.release();
  }
}


async function validateMigrationLedger(client, { schema, ledger, baselineVersion, migrations }) {
  if (baselineVersion !== 'baseline' && !migrations.some((migration) => migration.name === baselineVersion)) {
    throw new Error('MIGRATION_BASELINE_VERSION_UNKNOWN');
  }
  const ledgerSql = quoteIdentifier(schema) + '.' + quoteIdentifier(ledger);
  const exists = await client.query('SELECT to_regclass($1) AS table_name', [schema + '.' + ledger]);
  if (!exists.rows[0]?.table_name) throw new Error('MIGRATION_BASELINE_LEDGER_MISSING');
  const rows = await client.query('SELECT migration_name, checksum FROM ' + ledgerSql);
  const known = new Map(migrations.map((migration) => [migration.name, migration.checksum]));
  const recorded = new Map();
  for (const row of rows.rows) {
    if (!known.has(row.migration_name)) throw new Error('MIGRATION_BASELINE_LEDGER_UNKNOWN: ' + row.migration_name);
    if (String(row.checksum).trim() !== known.get(row.migration_name)) {
      throw new Error('MIGRATION_CHECKSUM_MISMATCH: ' + row.migration_name);
    }
    recorded.set(row.migration_name, String(row.checksum).trim());
  }
  if (baselineVersion !== 'baseline') {
    for (const migration of migrations.filter((entry) => entry.name <= baselineVersion)) {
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
  return { recordedCount: recorded.size };
}

async function applyMigrations({ pool, target, schema, ledger, migrations }) {
  const schemaSql = quoteIdentifier(schema);
  const ledgerSql = schemaSql + '.' + quoteIdentifier(ledger || TARGETS[target]?.ledger || '');
  const client = await pool.connect();
  const lockKey = 'hrms:' + target + ':' + schema;
  const applied = [];
  let skipped = 0;
  try {
    const schemaExists = await client.query('SELECT schema_name FROM information_schema.schemata WHERE schema_name = $1', [schema]);
    if (!schemaExists.rows.length) throw new Error('MIGRATION_SCHEMA_NOT_FOUND');
    const baselineSql = schemaSql + '.' + quoteIdentifier(TARGETS[target]?.baseline || '');
    const baselineExists = await client.query(
      'SELECT to_regclass($1) AS table_name',
      [schema + '.' + (TARGETS[target]?.baseline || '')]
    );
    if (!baselineExists.rows[0]?.table_name) throw new Error('MIGRATION_BASELINE_NOT_ADOPTED');
    const baseline = await client.query('SELECT baseline_id, baseline_version, fingerprint FROM ' + baselineSql + ' ORDER BY adopted_at DESC LIMIT 1');
    if (!baseline.rows.length) throw new Error('MIGRATION_BASELINE_NOT_ADOPTED');
    if (typeof baseline.rows[0].baseline_id !== 'string'
        || !/^[a-z0-9][a-z0-9._-]{1,127}$/i.test(baseline.rows[0].baseline_id)
        || typeof baseline.rows[0].fingerprint !== 'string' || !/^[a-f0-9]{64}$/i.test(baseline.rows[0].fingerprint)) {
      throw new Error('MIGRATION_BASELINE_RECORD_INVALID');
    }
    await validateMigrationLedger(client, {
      schema, ledger: ledger || TARGETS[target]?.ledger || '',
      baselineVersion: baseline.rows[0].baseline_version, migrations,
    });

    // Transaction-scoped advisory locks work with both direct PostgreSQL and
    // transaction-pooling proxies. Every migration and its ledger row commit together.
    for (const migration of migrations) {
      await client.query('BEGIN');
      try {
        await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [lockKey]);
        await client.query('SET LOCAL search_path TO ' + schemaSql + ', public');
        const history = await client.query(
          'SELECT checksum FROM ' + ledgerSql + ' WHERE migration_name = $1',
          [migration.name]
        );
        if (history.rows.length) {
          if (String(history.rows[0].checksum).trim() !== migration.checksum) {
            throw new Error('MIGRATION_CHECKSUM_MISMATCH: ' + migration.name);
          }
          await client.query('COMMIT');
          skipped += 1;
          continue;
        }
        const started = Date.now();
        await client.query(migration.sql);
        await client.query(
          'INSERT INTO ' + ledgerSql + ' (migration_name, checksum, execution_ms) VALUES ($1, $2, $3)',
          [migration.name, migration.checksum, Math.max(0, Date.now() - started)]
        );
        await client.query('COMMIT');
        applied.push(migration.name);
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        throw error;
      }
    }
    return { target, schema, applied, skipped };
  } finally {
    client.release();
  }
}


async function main(argv = process.argv.slice(2), env = process.env) {
  const args = Object.fromEntries(argv.filter((arg) => arg.startsWith('--')).map((arg) => {
    const [key, ...value] = arg.slice(2).split('=');
    return [key, value.length ? value.join('=') : true];
  }));
  const target = args.target || env.MIGRATION_TARGET;
  const config = resolveTarget(target, env, args.schema);
  const directory = path.resolve(__dirname, '../db-migrations', config.target);
  const { Pool } = require('pg');
  const pool = new Pool({ connectionString: config.connectionString, max: 1 });
  try {
    if (args['adopt-baseline']) {
      const migrations = readMigrationFiles(directory);
      const result = await adoptBaseline({
        pool, ...config, baselineId: args['baseline-id'], baselineVersion: args['baseline-version'],
        expectedFingerprint: args['expected-fingerprint'], adoptedBy: args['adopted-by'] || env.MIGRATION_BASELINE_ADOPTED_BY,
        migrations,
      });
      console.log('[Migration] Baseline adopted: ' + result.target + '/' + result.schema + ' ' + result.baselineId + ' ' + result.fingerprint);
      return;
    }
    if (args['print-fingerprint']) {
      const client = await pool.connect();
      try {
        const exists = await client.query('SELECT schema_name FROM information_schema.schemata WHERE schema_name = $1', [config.schema]);
        if (!exists.rows.length) throw new Error('MIGRATION_SCHEMA_NOT_FOUND');
        await client.query('BEGIN');
        await client.query('SET LOCAL search_path TO ' + quoteIdentifier(config.schema) + ', public');
        const actual = await computeSchemaFingerprint(client, config.schema);
        await client.query('COMMIT');
        console.log('[Migration] Catalog fingerprint ' + config.target + '/' + config.schema + ': ' + actual.fingerprint);
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        throw error;
      } finally {
        client.release();
      }
      return;
    }
    const migrations = readMigrationFiles(directory);
    const result = await applyMigrations({ pool, ...config, migrations });
    console.log('[Migration] ' + result.target + '/' + result.schema + ': applied=' + result.applied.length + ', unchanged=' + result.skipped);
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
  main().catch((error) => {
    console.error('[Migration] BLOCKED: ' + error.message);
    process.exitCode = 1;
  });
}

module.exports = { TARGETS, quoteIdentifier, resolveTarget, normalizeMigrationSql, readMigrationFiles, computeSchemaFingerprint, adoptBaseline, validateMigrationLedger, applyMigrations, main };
