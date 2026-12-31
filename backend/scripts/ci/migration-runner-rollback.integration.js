'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { Pool } = require('pg');
const {
  computeSchemaFingerprint,
  adoptBaseline,
  applyMigrations,
} = require('../migration-runner');

const databaseUrl = process.env.MIGRATION_RUNNER_TEST_DATABASE_URL;
if (!databaseUrl) throw new Error('MIGRATION_RUNNER_TEST_DATABASE_URL is required.');

function migration(name, sql) {
  return {
    name,
    sql,
    checksum: crypto.createHash('sha256').update(sql, 'utf8').digest('hex'),
  };
}

async function main() {
  const pool = new Pool({ connectionString: databaseUrl, max: 1 });
  const client = await pool.connect();
  try {
    const schema = await client.query(
      "SELECT schema_name FROM information_schema.schemata WHERE schema_name = 'public'"
    );
    if (!schema.rows.length) throw new Error('CI rollback test public schema is missing.');
    const failed = migration(
      '20261231000000_ci_failure_probe.sql',
      'CREATE TABLE public.ci_failed_migration_probe (id INTEGER PRIMARY KEY); INSERT INTO public.ci_failed_migration_probe (id) VALUES (1); SELECT 1 / 0;'
    );
    const successful = migration(
      '20261231000100_ci_success_probe.sql',
      'CREATE TABLE public.ci_success_migration_probe (id INTEGER PRIMARY KEY); INSERT INTO public.ci_success_migration_probe (id) VALUES (1);'
    );
    const initial = await computeSchemaFingerprint(client, 'public');
    client.release();

    await adoptBaseline({
      pool,
      target: 'operational',
      schema: 'public',
      baselineId: 'ci-runner-rollback-v1',
      baselineVersion: 'baseline',
      expectedFingerprint: initial.fingerprint,
      adoptedBy: 'github-actions-disposable-rollback-test',
      migrations: [failed, successful],
    });

    await assert.rejects(
      applyMigrations({ pool, target: 'operational', schema: 'public', migrations: [failed] }),
      /division by zero/i
    );

    const rollbackState = await pool.query(`
      SELECT to_regclass('public.ci_failed_migration_probe') AS failed_table,
             COUNT(*)::int AS failed_ledger_rows
        FROM public.hrms_operational_schema_migrations
       WHERE migration_name = $1
    `, [failed.name]);
    if (rollbackState.rows[0].failed_table || rollbackState.rows[0].failed_ledger_rows !== 0) {
      throw new Error('Failed migration left schema or ledger changes behind.');
    }

    const applied = await applyMigrations({
      pool, target: 'operational', schema: 'public', migrations: [successful],
    });
    assert.deepEqual(applied.applied, [successful.name]);
    const repeated = await applyMigrations({
      pool, target: 'operational', schema: 'public', migrations: [successful],
    });
    assert.deepEqual(repeated.applied, []);
    assert.equal(repeated.skipped, 1);

    const successState = await pool.query(
      'SELECT COUNT(*)::int AS row_count FROM public.ci_success_migration_probe'
    );
    assert.equal(successState.rows[0].row_count, 1);
    process.stdout.write('[Migration runner rollback] Failed DDL rolled back; successful migration committed once and replay skipped.\\n');
  } finally {
    // The first client is released above before adoption; release is safe only
    // when the setup check did not throw before that point.
    if (!client.released) client.release();
    await pool.end();
  }
}

main().catch((error) => {
  console.error('[Migration runner rollback] Failed:', error);
  process.exitCode = 1;
});
