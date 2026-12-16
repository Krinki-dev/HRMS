'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { Pool } = require('pg');

const databaseUrl = process.env.BASELINE_TEST_DATABASE_URL;

test('employee shift soft-delete migration is additive and idempotent', {
  skip: !databaseUrl && 'BASELINE_TEST_DATABASE_URL not configured',
}, async () => {
  const pool = new Pool({ connectionString: databaseUrl });
  const client = await pool.connect();
  const schema = `employee_shift_soft_delete_${randomUUID().replace(/-/g, '')}`;
  try {
    await client.query(`CREATE SCHEMA "${schema}"`);
    await client.query(`SET search_path TO "${schema}"`);
    await client.query('CREATE TABLE employee_shifts (id TEXT PRIMARY KEY, employee_id TEXT NOT NULL, shift_id TEXT NOT NULL, effective_from TIMESTAMP NOT NULL, effective_to TIMESTAMP, created_at TIMESTAMP NOT NULL DEFAULT NOW())');
    const migration = fs.readFileSync(
      path.join(__dirname, '../db-migrations/20261216_employee_shifts_soft_delete.sql'),
      'utf8'
    );
    await client.query(migration);
    await client.query(migration);
    const columns = await client.query(
      'SELECT column_name, is_nullable, data_type FROM information_schema.columns WHERE table_schema = $1 AND table_name = $2',
      [schema, 'employee_shifts']
    );
    const deletedAt = columns.rows.find((row) => row.column_name === 'deleted_at');
    assert.ok(deletedAt);
    assert.equal(deletedAt.is_nullable, 'YES');
    assert.equal(deletedAt.data_type, 'timestamp without time zone');
  } finally {
    await client.query('RESET search_path').catch(() => {});
    await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`).catch(() => {});
    client.release();
    await pool.end();
  }
});
