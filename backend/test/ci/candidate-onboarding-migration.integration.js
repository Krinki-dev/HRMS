'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { Pool } = require('pg');

const databaseUrl = process.env.DEV_TENANT_DATABASE_URL;
if (!databaseUrl) throw new Error('DEV_TENANT_DATABASE_URL is required for candidate onboarding migration integration');

function quoteIdentifier(value) {
  return '"' + String(value).replace(/"/g, '""') + '"';
}

async function main() {
  const schema = 'candidate_migration_' + randomUUID().replace(/-/g, '').slice(0, 16);
  const pool = new Pool({ connectionString: databaseUrl });
  const client = await pool.connect();

  try {
    await client.query(`CREATE SCHEMA ${quoteIdentifier(schema)}`);
    await client.query(`SET search_path TO ${quoteIdentifier(schema)}`);
    await client.query(`
      CREATE TABLE employees (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL
      );
      CREATE UNIQUE INDEX employees_company_id_id_key ON employees(company_id, id);
      CREATE TABLE candidates (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL
      );
    `);

    const migration = fs.readFileSync(
      path.join(__dirname, '../../db-migrations/20261210_candidate_employee_conversion.sql'),
      'utf8'
    );

    // Run twice to prove the draft migration is repeatable on an existing
    // tenant PostgreSQL schema, without touching any production database.
    await client.query(migration);
    await client.query(migration);

    const columns = await client.query(
      `SELECT table_name, column_name
         FROM information_schema.columns
        WHERE table_schema = $1
          AND ((table_name = 'candidates' AND column_name = 'converted_employee_id')
            OR (table_name = 'candidate_documents' AND column_name = 'employee_id'))`,
      [schema]
    );
    assert.equal(columns.rowCount, 2);

    const constraints = await client.query(
      `SELECT conname FROM pg_constraint
        WHERE connamespace = $1::regnamespace
          AND conname IN (
            'candidates_company_id_converted_employee_id_fkey',
            'candidate_documents_company_id_employee_id_fkey'
          )`,
      [schema]
    );
    assert.equal(constraints.rowCount, 2);

    await client.query(
      `INSERT INTO employees (id, company_id) VALUES ('employee-a', 'company-a'), ('employee-b', 'company-b')`
    );
    await client.query(
      `INSERT INTO candidates (id, company_id) VALUES ('candidate-a', 'company-a'), ('candidate-b', 'company-b')`
    );

    await client.query(
      `UPDATE candidates SET converted_employee_id = 'employee-a' WHERE id = 'candidate-a'`
    );
    await assert.rejects(
      client.query(`UPDATE candidates SET converted_employee_id = 'employee-a' WHERE id = 'candidate-b'`),
      (error) => error.code === '23503'
    );

    await client.query(`
      INSERT INTO candidate_onboarding_invites
        (id, company_id, candidate_id, token_hash, expires_at, created_by)
      VALUES ('invite-a', 'company-a', 'candidate-a', 'token-hash-a', NOW() + INTERVAL '1 day', 'hr-user')
    `);
    await client.query(`
      INSERT INTO candidate_documents
        (id, company_id, candidate_id, invite_id, employee_id, original_name, object_key, mime_type, size_bytes)
      VALUES
        ('document-a', 'company-a', 'candidate-a', 'invite-a', 'employee-a',
         'id.pdf', 'company-a/candidate-documents/id.pdf', 'application/pdf', 100)
    `);
    await assert.rejects(
      client.query(`
        INSERT INTO candidate_documents
          (id, company_id, candidate_id, invite_id, employee_id, original_name, object_key, mime_type, size_bytes)
        VALUES
          ('document-b', 'company-a', 'candidate-a', 'invite-a', 'employee-b',
           'foreign.pdf', 'company-a/candidate-documents/foreign.pdf', 'application/pdf', 100)
      `),
      (error) => error.code === '23503'
    );

    process.stdout.write('Candidate onboarding migration applied twice; same-company links accepted and cross-company links rejected.\\n');
  } finally {
    await client.query('RESET search_path').catch(() => {});
    await client.query(`DROP SCHEMA IF EXISTS ${quoteIdentifier(schema)} CASCADE`).catch(() => {});
    client.release();
    await pool.end();
  }
}

main().catch((error) => {
  process.stderr.write((error.stack || error.message) + '\\n');
  process.exitCode = 1;
});
