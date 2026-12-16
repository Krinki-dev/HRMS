'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { Pool } = require('pg');

const databaseUrl = process.env.BASELINE_TEST_DATABASE_URL;

test('payroll publication delivery migration creates tenant ledger and is idempotent', {
  skip: !databaseUrl && 'BASELINE_TEST_DATABASE_URL not configured',
}, async () => {
  const pool = new Pool({ connectionString: databaseUrl });
  const client = await pool.connect();
  const schema = `payroll_delivery_${randomUUID().replace(/-/g, '')}`;
  try {
    await client.query(`CREATE SCHEMA "${schema}"`);
    await client.query(`SET search_path TO "${schema}"`);
    await client.query('CREATE TABLE payroll_runs (id TEXT PRIMARY KEY, company_id TEXT NOT NULL, UNIQUE(company_id, id))');
    await client.query('CREATE TABLE payslips (id TEXT PRIMARY KEY, payroll_run_id TEXT NOT NULL, UNIQUE(payroll_run_id, id))');

    const migration = fs.readFileSync(
      path.join(__dirname, '../db-migrations/20261215_payroll_publication_delivery_ledger.sql'),
      'utf8'
    );
    await client.query(migration);
    await client.query(migration);

    const columns = await client.query(
      'SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = $2',
      [schema, 'payroll_publication_deliveries']
    );
    const names = new Set(columns.rows.map((row) => row.column_name));
    for (const column of [
      'company_id', 'payroll_run_id', 'payslip_id', 'recipient_email',
      'status', 'attempt_count', 'claim_token', 'locked_until', 'sent_at', 'last_error',
    ]) assert.ok(names.has(column), `missing ledger column ${column}`);

    const indexes = await client.query(
      'SELECT indexname FROM pg_indexes WHERE schemaname = $1 AND tablename = $2',
      [schema, 'payroll_publication_deliveries']
    );
    const indexNames = new Set(indexes.rows.map((row) => row.indexname));
    assert.ok(indexNames.has('payroll_publication_deliveries_company_run_status_idx'));
    assert.ok(indexNames.has('payroll_publication_deliveries_status_lease_idx'));

    const foreignKeys = await client.query(
      `SELECT count(*)::int AS count
       FROM pg_constraint c
       JOIN pg_class t ON t.oid = c.conrelid
       JOIN pg_namespace n ON n.oid = t.relnamespace
       WHERE n.nspname = $1 AND t.relname = $2 AND c.contype = 'f'`,
      [schema, 'payroll_publication_deliveries']
    );
    assert.equal(foreignKeys.rows[0].count, 2);
  } finally {
    await client.query('RESET search_path').catch(() => {});
    await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`).catch(() => {});
    client.release();
    await pool.end();
  }
});
