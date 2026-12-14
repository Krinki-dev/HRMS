'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { Pool } = require('pg');

const databaseUrl = process.env.BASELINE_TEST_DATABASE_URL;

test('active leave overlap exclusion migration is idempotent and rejects concurrent duplicate ranges', {
  skip: !databaseUrl && 'BASELINE_TEST_DATABASE_URL not configured',
}, async () => {
  const pool = new Pool({ connectionString: databaseUrl });
  const client = await pool.connect();
  const schema = `leave_overlap_${randomUUID().replace(/-/g, '')}`;
  const employeeId = randomUUID();
  try {
    await client.query(`CREATE SCHEMA "${schema}"`);
    await client.query(`SET search_path TO "${schema}", public`);
    await client.query(`
      CREATE TABLE leave_applications (
        id TEXT PRIMARY KEY,
        employee_id TEXT NOT NULL,
        from_date TIMESTAMPTZ NOT NULL,
        to_date TIMESTAMPTZ NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending'
      )
    `);
    const migration = fs.readFileSync(
      path.join(__dirname, '../db-migrations/20261214_leave_overlap_exclusion.sql'),
      'utf8'
    );
    await client.query(migration);
    await client.query(migration);

    await client.query(
      'INSERT INTO leave_applications (id, employee_id, from_date, to_date, status) VALUES ($1, $2, $3, $4, $5)',
      ['first', employeeId, '2027-01-05', '2027-01-07', 'pending']
    );
    await assert.rejects(
      client.query(
        'INSERT INTO leave_applications (id, employee_id, from_date, to_date, status) VALUES ($1, $2, $3, $4, $5)',
        ['overlap', employeeId, '2027-01-07', '2027-01-08', 'pending']
      ),
      (error) => error.code === '23P01' && error.constraint === 'leave_applications_employee_active_dates_excl'
    );

    await client.query(
      'INSERT INTO leave_applications (id, employee_id, from_date, to_date, status) VALUES ($1, $2, $3, $4, $5)',
      ['non-overlap', employeeId, '2027-01-08', '2027-01-09', 'pending']
    );
    await client.query(
      'INSERT INTO leave_applications (id, employee_id, from_date, to_date, status) VALUES ($1, $2, $3, $4, $5)',
      ['rejected-overlap', employeeId, '2027-01-06', '2027-01-07', 'rejected']
    );
    await client.query(
      'INSERT INTO leave_applications (id, employee_id, from_date, to_date, status) VALUES ($1, $2, $3, $4, $5)',
      ['cancelled-overlap', employeeId, '2027-01-06', '2027-01-07', 'cancelled']
    );

    const constraints = await client.query(
      `SELECT count(*)::int AS count
       FROM pg_constraint c
       JOIN pg_class t ON t.oid = c.conrelid
       JOIN pg_namespace n ON n.oid = t.relnamespace
       WHERE n.nspname = $1 AND t.relname = $2 AND c.conname = $3`,
      [schema, 'leave_applications', 'leave_applications_employee_active_dates_excl']
    );
    assert.equal(constraints.rows[0].count, 1);
  } finally {
    await client.query('RESET search_path').catch(() => {});
    await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`).catch(() => {});
    client.release();
    await pool.end();
  }
});
