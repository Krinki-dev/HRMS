'use strict';

const { Client } = require('pg');

const adminUrl = process.env.CI_POSTGRES_ADMIN_URL;
const appPassword = process.env.OPERATIONAL_TEST_APP_PASSWORD;
if (!adminUrl) throw new Error('CI_POSTGRES_ADMIN_URL is required.');
if (!appPassword || appPassword.length < 16) {
  throw new Error('OPERATIONAL_TEST_APP_PASSWORD must be a CI-only value of at least 16 characters.');
}

const databaseUrl = new URL(adminUrl);
databaseUrl.pathname = '/hrms_tenant_test';

function quoteLiteral(value) {
  return "'" + String(value).replace(/'/g, "''") + "'";
}

(async () => {
  const client = new Client({ connectionString: databaseUrl.toString() });
  await client.connect();
  try {
    await client.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'hrms_operational_app') THEN
          CREATE ROLE hrms_operational_app LOGIN;
        END IF;
      END
      $$;
    `);
    await client.query(
      "ALTER ROLE hrms_operational_app LOGIN PASSWORD " + quoteLiteral(appPassword)
      + " NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS"
    );
    await client.query('GRANT CONNECT ON DATABASE hrms_tenant_test TO hrms_operational_app');
    await client.query('GRANT USAGE ON SCHEMA public TO hrms_operational_app');
    await client.query('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO hrms_operational_app');
    await client.query('GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO hrms_operational_app');

    const role = await client.query(
      `SELECT rolsuper, rolcreatedb, rolcreaterole, rolbypassrls
       FROM pg_roles WHERE rolname = 'hrms_operational_app'`
    );
    if (role.rowCount !== 1) throw new Error('Operational test role was not created.');
    const flags = role.rows[0];
    if (flags.rolsuper || flags.rolcreatedb || flags.rolcreaterole || flags.rolbypassrls) {
      throw new Error('Operational test role unexpectedly has elevated PostgreSQL privileges.');
    }

    const grants = await client.query(
      `SELECT has_schema_privilege('hrms_operational_app', 'public', 'USAGE') AS schema_usage,
              has_table_privilege('hrms_operational_app', 'public.companies', 'SELECT,INSERT,UPDATE,DELETE') AS company_dml,
              EXISTS (
                SELECT 1
                FROM pg_class c
                JOIN pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = 'public'
                  AND c.relkind IN ('r', 'p', 'v', 'm', 'S')
                  AND c.relowner = (SELECT oid FROM pg_roles WHERE rolname = 'hrms_operational_app')
              ) AS owns_public_relation,
              EXISTS (
                SELECT 1 FROM pg_auth_members m
                WHERE m.member = (SELECT oid FROM pg_roles WHERE rolname = 'hrms_operational_app')
              ) AS has_inherited_role_membership,
              (SELECT rolinherit FROM pg_roles WHERE rolname = 'hrms_operational_app') AS inherits_roles`
    );
    const grantState = grants.rows[0];
    if (!grantState.schema_usage || !grantState.company_dml) {
      throw new Error('Operational test role is missing required application grants.');
    }
    if (grantState.owns_public_relation) {
      throw new Error('Operational test role must not own any public-schema relation.');
    }
    if (grantState.has_inherited_role_membership || grantState.inherits_roles) {
      throw new Error('Operational test role must not inherit privileges through role membership.');
    }
    console.log('[CI PostgreSQL setup] Restricted Operational application role is ready (non-owner, no elevated flags, no inherited role membership).');
  } finally {
    await client.end();
  }
})().catch((error) => {
  console.error('[CI PostgreSQL setup] Failed to grant Operational test role:', error);
  process.exitCode = 1;
});
