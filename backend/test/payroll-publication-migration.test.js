'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { Pool } = require('pg');

const databaseUrl = process.env.BASELINE_TEST_DATABASE_URL;

test('payroll publication delivery migration is idempotent and company-scoped', {
  skip: !databaseUrl && 'BASELINE_TEST_DATABASE_URL not configured',
}, async () => {
  const pool = new Pool({ connectionString: databaseUrl });
  const client = await pool.connect();
  const schema = `payroll_delivery_${randomUUID().replace(/-/g, '')}`;
  try {
    await client.query(`CREATE SCHEMA "${schema}"`);
    await client.query(`SET search_path TO "${schema}"`);
    await client.query('CREATE TABLE payroll_runs (id TEXT PRIMARY KEY, company_id TEXT NOT NULL)');
    await client.query('CREATE TABLE payslips (id TEXT PRIMARY KEY, payroll_run_id TEXT NOT NULL)');

    const migration = fs.readFileSync(
      path.join(__dirname, '../db-migrations/20261215_payroll_publication_delivery_ledger.sql'),
      'utf8'
    );
    await client.query(migration);
    await client.query(migration);

    await client.query('INSERT INTO payroll_runs (id, company_id) VALUES ($1, $2), ($3, $4)', ['run-a', 'company-a', 'run-b', 'company-b']);
    await client.query('INSERT INTO payslips (id, payroll_run_id) VALUES ($1, $2), ($3, $4), ($5, $6), ($7, $8)', ['slip-a', 'run-a', 'slip-b', 'run-b', 'slip-c', 'run-b', 'slip-d', 'run-a']);

    await client.query(
      `INSERT INTO payroll_publication_deliveries (id, company_id, payroll_run_id, payslip_id)
       VALUES ($1, $2, $3, $4)`,
      [randomUUID(), 'company-a', 'run-a', 'slip-a']
    );
    await client.query(
      `INSERT INTO payroll_publication_deliveries (id, company_id, payroll_run_id, payslip_id)
       VALUES ($1, $2, $3, $4)`,
      [randomUUID(), 'company-b', 'run-b', 'slip-b']
    );
    await assert.rejects(
      client.query(
        `INSERT INTO payroll_publication_deliveries (id, company_id, payroll_run_id, payslip_id)
         VALUES ($1, $2, $3, $4)`,
        [randomUUID(), 'company-a', 'run-a', 'slip-a']
      ),
      (error) => error.code === '23505'
    );

    await assert.rejects(
      client.query(
        `INSERT INTO payroll_publication_deliveries (id, company_id, payroll_run_id, payslip_id)
         VALUES ($1, $2, $3, $4)`,
        [randomUUID(), 'company-a', 'run-a', 'slip-c']
      ),
      (error) => error.code === '23503' && error.constraint === 'payroll_publication_deliveries_payroll_run_id_payslip_id_fkey'
    );
    await assert.rejects(
      client.query(
        `INSERT INTO payroll_publication_deliveries (id, company_id, payroll_run_id, payslip_id)
         VALUES ($1, $2, $3, $4)`,
        [randomUUID(), 'company-b', 'run-a', 'slip-d']
      ),
      (error) => error.code === '23503' && error.constraint === 'payroll_publication_deliveries_company_id_payroll_run_id_fkey'
    );

    const indexes = await client.query(
      'SELECT indexname FROM pg_indexes WHERE schemaname = $1 AND tablename = $2',
      [schema, 'payroll_publication_deliveries']
    );
    const names = new Set(indexes.rows.map((row) => row.indexname));
    assert.ok(names.has('payroll_publication_deliveries_payroll_run_id_payslip_id_key'));
    assert.ok(names.has('payroll_publication_deliveries_company_run_status_idx'));
    assert.ok(names.has('payroll_publication_deliveries_status_lease_idx'));

    const foreignKeys = await client.query(
      `SELECT count(*)::int AS count FROM pg_constraint c
       JOIN pg_class t ON t.oid = c.conrelid
       JOIN pg_namespace n ON n.oid = t.relnamespace
       WHERE n.nspname = $1 AND t.relname = $2 AND c.contype = 'f'`,
      [schema, 'payroll_publication_deliveries']
    );
    assert.equal(foreignKeys.rows[0].count, 2);
    const statusCheck = await client.query(
      `SELECT count(*)::int AS count FROM pg_constraint c
       JOIN pg_class t ON t.oid = c.conrelid
       JOIN pg_namespace n ON n.oid = t.relnamespace
       WHERE n.nspname = $1 AND t.relname = $2 AND c.conname = 'payroll_publication_deliveries_status_check'`,
      [schema, 'payroll_publication_deliveries']
    );
    assert.equal(statusCheck.rows[0].count, 1);
  } finally {
    await client.query('RESET search_path').catch(() => {});
    await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`).catch(() => {});
    client.release();
    await pool.end();
  }
});
