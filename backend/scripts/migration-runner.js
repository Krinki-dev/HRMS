'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const TARGETS = Object.freeze({
  central: {
    ledger: 'hrms_central_schema_migrations',
    urlVariables: ['CENTRAL_DIRECT_URL', 'CENTRAL_DATABASE_URL'],
    schemaRequired: false,
  },
  operational: {
    ledger: 'hrms_operational_schema_migrations',
    urlVariables: ['OPERATIONAL_DIRECT_URL', 'DEV_TENANT_DIRECT_URL', 'DEV_TENANT_DATABASE_URL'],
    schemaRequired: true,
  },
});

function quoteIdentifier(value) {
  if (typeof value !== 'string' || !/^[a-z_][a-z0-9_]*$/i.test(value)) throw new Error('INVALID_MIGRATION_SCHEMA');
  return '"' + value.replace(/"/g, '""') + '"';
}

function resolveTarget(target, env = process.env) {
  const definition = TARGETS[target];
  if (!definition) throw new Error('MIGRATION_TARGET_REQUIRED');
  const connectionString = definition.urlVariables.map((key) => env[key]).find((value) => typeof value === 'string' && value.trim());
  if (!connectionString) throw new Error('MIGRATION_DATABASE_URL_REQUIRED');
  const schema = target === 'central' ? (env.MIGRATION_SCHEMA || 'public') : env.MIGRATION_SCHEMA;
  if (definition.schemaRequired && !schema) throw new Error('OPERATIONAL_MIGRATION_SCHEMA_REQUIRED');
  quoteIdentifier(schema);
  return { target, connectionString, schema, ledger: definition.ledger };
}

function normalizeMigrationSql(rawSql, name) {
  let sql = String(rawSql || '');
  const hasOuterBegin = /^\s*BEGIN(?:\s+TRANSACTION)?\s*;\s*/i.test(sql);
  const hasOuterCommit = /\s*COMMIT\s*;\s*(?:--[^\n]*(?:\n|$)\s*)*$/.test(sql);
  if (hasOuterBegin !== hasOuterCommit) throw new Error('MIGRATION_TRANSACTION_WRAPPER_INVALID: ' + name);
  if (hasOuterBegin) {
    sql = sql.replace(/^\s*BEGIN(?:\s+TRANSACTION)?\s*;\s*/i, '');
    sql = sql.replace(/\s*COMMIT\s*;\s*(?:--[^\n]*(?:\n|$)\s*)*$/, '');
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
    entries = manifest.migrations;
  } else {
    entries = fs.readdirSync(directory).filter((name) => name.endsWith('.sql')).sort()
      .map((name) => ({ name, file: name }));
  }
  if (entries.length === 0) throw new Error('NO_VERSIONED_MIGRATIONS');
  return entries.map((entry) => {
    const name = entry?.name;
    const relativeFile = entry?.file;
    if (typeof name !== 'string' || !/^\d{14}_[a-z0-9_]+\.sql$/.test(name)) throw new Error('INVALID_MIGRATION_FILENAME: ' + String(name));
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
    await client.query(
      'CREATE TABLE IF NOT EXISTS ' + ledgerSql + ' (' +
      'migration_name TEXT PRIMARY KEY, checksum CHAR(64) NOT NULL, applied_at TIMESTAMPTZ NOT NULL DEFAULT now(), execution_ms INTEGER NOT NULL)'
    );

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
    return [key, value.join('=')];
  }));
  const target = args.target || env.MIGRATION_TARGET;
  if (args.schema) env.MIGRATION_SCHEMA = args.schema;
  const config = resolveTarget(target, env);
  const directory = path.resolve(__dirname, '../db-migrations', config.target);
  const migrations = readMigrationFiles(directory);
  const { Pool } = require('pg');
  const pool = new Pool({ connectionString: config.connectionString, max: 1 });
  try {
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

module.exports = { TARGETS, quoteIdentifier, resolveTarget, normalizeMigrationSql, readMigrationFiles, applyMigrations, main };
