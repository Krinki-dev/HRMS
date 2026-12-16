'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { Client } = require('pg');

const databaseUrl = process.env.OPERATIONAL_RESTRICTED_TEST_DATABASE_URL;

test('Operational PostgreSQL integration uses a restricted non-owner application role', {
  skip: !databaseUrl && 'PAYROLL_TEST_TENANT_DATABASE_URL not set — CI must provide the restricted role URL',
}, async () => {
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    const result = await client.query(`
      SELECT current_user AS current_user,
             role.rolsuper,
             role.rolcreatedb,
             role.rolcreaterole,
             role.rolbypassrls,
             role.rolcanlogin,
             pg_get_userbyid(table_row.relowner) AS table_owner,
             has_schema_privilege(current_user, 'public', 'USAGE') AS schema_usage,
             has_table_privilege(current_user, 'public.companies', 'SELECT,INSERT,UPDATE,DELETE') AS company_dml
      FROM pg_roles AS role
      JOIN pg_class AS table_row ON table_row.relname = 'companies'
      JOIN pg_namespace AS namespace ON namespace.oid = table_row.relnamespace
      WHERE role.rolname = current_user AND namespace.nspname = 'public'
      LIMIT 1
    `);
    assert.equal(result.rowCount, 1, 'expected the companies table and current role to exist');
    const row = result.rows[0];
    assert.equal(row.current_user, 'hrms_operational_app');
    assert.equal(row.rolsuper, false);
    assert.equal(row.rolcreatedb, false);
    assert.equal(row.rolcreaterole, false);
    assert.equal(row.rolbypassrls, false);
    assert.equal(row.rolcanlogin, true);
    assert.notEqual(row.table_owner, row.current_user, 'application role must not own operational tables');
    assert.equal(row.schema_usage, true);
    assert.equal(row.company_dml, true);
  } finally {
    await client.end();
  }
});
