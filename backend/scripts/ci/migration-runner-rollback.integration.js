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
  let clientReleased = false;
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
    clientReleased = true;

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

    await pool.query(`
      CREATE SCHEMA hrms_adoption_probe;
      CREATE TYPE hrms_adoption_probe.employee_state AS ENUM ('active', 'inactive');
      CREATE SEQUENCE hrms_adoption_probe.employee_id_seq;
      CREATE TABLE hrms_adoption_probe.employees (
        id INTEGER PRIMARY KEY DEFAULT nextval('hrms_adoption_probe.employee_id_seq'),
        state hrms_adoption_probe.employee_state NOT NULL DEFAULT 'active',
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE FUNCTION hrms_adoption_probe.touch_updated_at()
      RETURNS trigger LANGUAGE plpgsql AS $function$
      BEGIN
        NEW.updated_at := now();
        RETURN NEW;
      END;
      $function$;
      CREATE TRIGGER employees_touch_updated_at
        BEFORE UPDATE ON hrms_adoption_probe.employees
        FOR EACH ROW EXECUTE FUNCTION hrms_adoption_probe.touch_updated_at();
      ALTER TABLE hrms_adoption_probe.employees ENABLE ROW LEVEL SECURITY;
      CREATE POLICY employees_read ON hrms_adoption_probe.employees
        FOR SELECT USING (true);
      CREATE VIEW hrms_adoption_probe.active_employees AS
        SELECT id, state FROM hrms_adoption_probe.employees WHERE state = 'active';
      GRANT SELECT ON hrms_adoption_probe.employees TO PUBLIC;
      GRANT USAGE, SELECT ON SEQUENCE hrms_adoption_probe.employee_id_seq TO PUBLIC;
    `);
    const adoptionMigrations = [
      migration('20261231000200_adoption_first.sql', 'SELECT 1;'),
      migration('20261231000300_adoption_second.sql', 'SELECT 2;'),
    ];
    const adoptionClient = await pool.connect();
    await adoptionClient.query('BEGIN');
    await adoptionClient.query('SET LOCAL search_path TO "hrms_adoption_probe", public');
    const adoptionFingerprint = await computeSchemaFingerprint(adoptionClient, 'hrms_adoption_probe');
    await adoptionClient.query('COMMIT');
    adoptionClient.release();
    const adoptionArgs = {
      pool,
      target: 'operational',
      schema: 'hrms_adoption_probe',
      baselineId: 'ci-adoption-probe-v1',
      baselineVersion: adoptionMigrations[1].name,
      adoptedBy: 'github-actions-disposable-adoption-test',
      migrations: adoptionMigrations,
    };
    await assert.rejects(
      adoptBaseline({ ...adoptionArgs, expectedFingerprint: 'a'.repeat(64) }),
      /MIGRATION_BASELINE_FINGERPRINT_MISMATCH/
    );
    const refused = await pool.query(
      "SELECT to_regclass('hrms_adoption_probe.hrms_operational_schema_baselines') AS baseline_table"
    );
    assert.equal(refused.rows[0].baseline_table, null);

    await adoptBaseline({ ...adoptionArgs, expectedFingerprint: adoptionFingerprint.fingerprint });
    const adoptionClientAfter = await pool.connect();
    await adoptionClientAfter.query('BEGIN');
    await adoptionClientAfter.query('SET LOCAL search_path TO "hrms_adoption_probe", public');
    const fingerprintAfterAdoption = await computeSchemaFingerprint(adoptionClientAfter, 'hrms_adoption_probe');
    await adoptionClientAfter.query('COMMIT');
    adoptionClientAfter.release();
    assert.equal(fingerprintAfterAdoption.fingerprint, adoptionFingerprint.fingerprint);
    const adoptedReplay = await applyMigrations({
      pool, target: 'operational', schema: 'hrms_adoption_probe', migrations: adoptionMigrations,
    });
    assert.deepEqual(adoptedReplay.applied, []);
    assert.equal(adoptedReplay.skipped, 2);
    process.stdout.write('[Migration runner rollback] Failed DDL rolled back; successful migration committed once; fingerprint-verified populated-schema adoption and replay passed.\\n');
  } finally {
    if (!clientReleased) client.release();
    await pool.end();
  }
}

main().catch((error) => {
  console.error('[Migration runner rollback] Failed:', error);
  process.exitCode = 1;
});
