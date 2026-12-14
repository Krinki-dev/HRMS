'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { Pool } = require('pg');

const databaseUrl = process.env.BASELINE_TEST_DATABASE_URL;

test('leave attendance provenance migration is additive and idempotent', {
  skip: !databaseUrl && 'BASELINE_TEST_DATABASE_URL not configured',
}, async () => {
  const pool = new Pool({ connectionString: databaseUrl });
  const client = await pool.connect();
  const schema = `leave_provenance_${randomUUID().replace(/-/g, '')}`;
  try {
    await client.query(`CREATE SCHEMA "${schema}"`);
    await client.query(`SET search_path TO "${schema}"`);
    await client.query('CREATE TABLE leave_applications (id TEXT PRIMARY KEY)');
    await client.query('CREATE TABLE attendance (id TEXT PRIMARY KEY, employee_id TEXT NOT NULL, date TIMESTAMPTZ NOT NULL)');

    const migration = fs.readFileSync(
      path.join(__dirname, '../db-migrations/20261214_leave_attendance_provenance.sql'),
      'utf8'
    );
    await client.query(migration);
    await client.query(migration);

    const columns = await client.query(
      'SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = $2',
      [schema, 'attendance']
    );
    const names = new Set(columns.rows.map((row) => row.column_name));
    assert.ok(names.has('leave_application_id'));
    assert.ok(names.has('pre_leave_status'));

    const indexes = await client.query(
      'SELECT indexname FROM pg_indexes WHERE schemaname = $1 AND tablename = $2',
      [schema, 'attendance']
    );
    assert.ok(indexes.rows.some((row) => row.indexname === 'attendance_leave_application_id_idx'));

    const foreignKeys = await client.query(
      `SELECT count(*)::int AS count
       FROM pg_constraint c
       JOIN pg_class t ON t.oid = c.conrelid
       JOIN pg_namespace n ON n.oid = t.relnamespace
       WHERE n.nspname = $1 AND t.relname = $2 AND c.contype = 'f'`,
      [schema, 'attendance']
    );
    assert.equal(foreignKeys.rows[0].count, 1);
  } finally {
    await client.query('RESET search_path').catch(() => {});
    await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`).catch(() => {});
    client.release();
    await pool.end();
  }
});
