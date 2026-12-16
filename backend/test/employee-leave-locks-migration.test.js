'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { Pool } = require('pg');

const databaseUrl = process.env.BASELINE_TEST_DATABASE_URL;

test('employee leave mutex migration is additive and idempotent', {
  skip: !databaseUrl && 'BASELINE_TEST_DATABASE_URL not configured',
}, async () => {
  const pool = new Pool({ connectionString: databaseUrl });
  const client = await pool.connect();
  const schema = `employee_leave_lock_${randomUUID().replace(/-/g, '')}`;
  try {
    await client.query(`CREATE SCHEMA "${schema}"`);
    await client.query(`SET search_path TO "${schema}"`);
    await client.query('CREATE TABLE employees (id TEXT PRIMARY KEY, company_id TEXT NOT NULL)');
    const migration = fs.readFileSync(
      path.join(__dirname, '../db-migrations/20261214_employee_leave_locks.sql'),
      'utf8'
    );
    await client.query(migration);
    await client.query(migration);

    const columns = await client.query(
      'SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = $2',
      [schema, 'employee_leave_locks']
    );
    const names = new Set(columns.rows.map((row) => row.column_name));
    assert.deepEqual([...names].sort(), ['company_id', 'employee_id', 'lock_version', 'updated_at']);

    const indexes = await client.query(
      'SELECT indexname FROM pg_indexes WHERE schemaname = $1 AND tablename = $2',
      [schema, 'employee_leave_locks']
    );
    assert.ok(indexes.rows.some((row) => row.indexname === 'employee_leave_locks_company_id_idx'));
    assert.ok(indexes.rows.some((row) => row.indexname === 'employee_leave_locks_company_id_employee_id_key'));

    const foreignKeys = await client.query(
      `SELECT count(*)::int AS count
       FROM pg_constraint c
       JOIN pg_class t ON t.oid = c.conrelid
       JOIN pg_namespace n ON n.oid = t.relnamespace
       WHERE n.nspname = $1 AND t.relname = $2 AND c.contype = 'f'`,
      [schema, 'employee_leave_locks']
    );
    assert.equal(foreignKeys.rows[0].count, 1);
  } finally {
    await client.query('RESET search_path').catch(() => {});
    await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`).catch(() => {});
    client.release();
    await pool.end();
  }
});
