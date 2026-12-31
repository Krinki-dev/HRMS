'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { Client } = require('pg');

const UPGRADE_DATABASE_URL = process.env.CENTRAL_RLS_POLICY_TEST_DATABASE_URL;
const FRESH_DATABASE_URL = process.env.CENTRAL_RLS_FRESH_POLICY_TEST_DATABASE_URL;
const TENANT_A = '11111111-1111-1111-1111-111111111111';
const TENANT_B = '22222222-2222-2222-2222-222222222222';

async function verifyKycRlsDatabase(t, databaseUrl) {
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  t.after(async () => client.end());

  const role = await client.query(
    `SELECT r.rolsuper, r.rolbypassrls,
            c.relowner = (SELECT oid FROM pg_roles WHERE rolname = current_user) AS owns_table
       FROM pg_roles r
       JOIN pg_class c ON c.relname = 'central_kyc_records'
       JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
      WHERE r.rolname = current_user`
  );
  assert.equal(role.rowCount, 1, 'connected role and KYC table must exist');
  assert.equal(role.rows[0].rolsuper, false, 'test role must not be superuser');
  assert.equal(role.rows[0].rolbypassrls, false, 'test role must not have BYPASSRLS');
  assert.equal(role.rows[0].owns_table, false, 'test role must not own the KYC table');

  // RLS is only effective for the application role when it is neither a
  // superuser, BYPASSRLS role, nor owner of any protected Central table.
  const protectedTables = [
    'tenants', 'backup_config', 'tenant_db_config', 'tenant_modules',
    'central_user_index', 'tenant_branch_links', 'central_kyc_records',
    'central_gst_records', 'platform_settings', 'tenant_pricing_configs',
    'invoices', 'payment_orders', 'payment_webhook_events', 'billing_events',
    'company_documents', 'company_document_reviews', 'tenant_migration_jobs',
    'platform_admin_audit_logs', 'tenant_migration_job_state',
    'candidate_verification_sessions', 'candidate_verification_consent_events',
    'platform_admin_bootstrap_tokens',
  ];
  const tableSecurity = await client.query(
    `SELECT c.relname, c.relrowsecurity,
            c.relowner = (SELECT oid FROM pg_roles WHERE rolname = current_user) AS app_role_owns_table
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r'
        AND c.relname = ANY($1::text[])
      ORDER BY c.relname`,
    [protectedTables]
  );
  assert.equal(tableSecurity.rowCount, protectedTables.length, 'all protected Central tables must exist');
  for (const table of tableSecurity.rows) {
    assert.equal(table.relrowsecurity, true, `RLS must be enabled for ${table.relname}`);
    assert.equal(table.app_role_owns_table, false, `application role must not own ${table.relname}`);
  }

  const policyCoverage = await client.query(
    `SELECT tablename, COUNT(*)::int AS policy_count
       FROM pg_policies
      WHERE schemaname = 'public' AND tablename = ANY($1::text[])
      GROUP BY tablename`,
    [protectedTables]
  );
  assert.equal(policyCoverage.rowCount, protectedTables.length, 'every protected Central table must have at least one policy');

  const policies = await client.query(
    `SELECT policyname, permissive, cmd
       FROM pg_policies
      WHERE schemaname = 'public' AND tablename = 'central_kyc_records'
      ORDER BY policyname`
  );
  assert.deepEqual(
    policies.rows,
    [{ policyname: 'central_kyc_records_tenant_policy', permissive: 'PERMISSIVE', cmd: 'ALL' }],
    'upgrade must leave only the intended tenant-scoped KYC policy'
  );

  await client.query('BEGIN');
  try {
    await client.query("SELECT set_config('app.current_tenant', $1, true)", [TENANT_A]);
    const tenantA = await client.query('SELECT aadhaar_hash FROM public.central_kyc_records');
    assert.equal(tenantA.rowCount, 1, 'Tenant A must read its own KYC row');
    assert.equal(tenantA.rows[0].aadhaar_hash, 'ci-same-aadhaar-hash');
    const inserted = await client.query(
      `INSERT INTO public.central_kyc_records (tenant_id, aadhaar_hash, method)
       VALUES ($1::uuid, 'ci-unique-tenant-a-hash', 'offline_xml')
       RETURNING aadhaar_hash`,
      [TENANT_A]
    );
    assert.equal(inserted.rowCount, 1, 'Tenant A must be able to create its own KYC row');
    const updated = await client.query(
      `UPDATE public.central_kyc_records SET method = 'otp_based'
       WHERE tenant_id = $1::uuid AND aadhaar_hash = 'ci-unique-tenant-a-hash'
       RETURNING method`,
      [TENANT_A]
    );
    assert.equal(updated.rowCount, 1, 'Tenant A must be able to update its own KYC row');
    const foreignUpdate = await client.query(
      `UPDATE public.central_kyc_records SET method = 'otp_based'
       WHERE tenant_id = $1::uuid AND aadhaar_hash = 'ci-same-aadhaar-hash'
       RETURNING aadhaar_hash`,
      [TENANT_B]
    );
    assert.equal(foreignUpdate.rowCount, 0, 'Tenant A must not update Tenant B KYC rows');
  } finally {
    await client.query('ROLLBACK');
  }

  await client.query('BEGIN');
  try {
    await client.query("SELECT set_config('app.current_tenant', $1, true)", [TENANT_B]);
    const tenantB = await client.query('SELECT aadhaar_hash FROM public.central_kyc_records');
    assert.equal(tenantB.rowCount, 1, 'Tenant B must read its own KYC row');
    assert.equal(tenantB.rows[0].aadhaar_hash, 'ci-same-aadhaar-hash');
  } finally {
    await client.query('ROLLBACK');
  }

  // Exercise the same transaction-scoped helper used by centralDb.js KYC CRUD.
  const { PrismaClient } = require('../shared/generated/central-client');
  const { withTenantRLS } = require('../shared/utils/rlsContext');
  const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  t.after(async () => prisma.$disconnect());
  const helperRows = await withTenantRLS(
    prisma,
    TENANT_A,
    (tx) => tx.$queryRaw`SELECT aadhaar_hash FROM public.central_kyc_records`
  );
  assert.deepEqual(
    helperRows.map((row) => row.aadhaar_hash),
    ['ci-same-aadhaar-hash'],
    'withTenantRLS must return only the authenticated tenant KYC row'
  );

  await client.query('BEGIN');
  try {
    await client.query("SELECT set_config('jwt.claims.is_platform_admin', 'true', true)");
    const platformAdmin = await client.query('SELECT aadhaar_hash FROM public.central_kyc_records');
    assert.equal(platformAdmin.rowCount, 3, 'platform-admin context should read both tenant fixtures and the legacy NULL-tenant row');
  } finally {
    await client.query('ROLLBACK');
  }

  const bootstrapPolicy = await client.query(
    `SELECT policyname, cmd FROM pg_policies
      WHERE schemaname = 'public' AND tablename = 'platform_admin_bootstrap_tokens'`
  );
  assert.deepEqual(
    bootstrapPolicy.rows,
    [{ policyname: 'platform_admin_bootstrap_tokens_platform_admin', cmd: 'ALL' }],
    'recovery-token table must have exactly one Platform Admin-only RLS policy'
  );

  const tokenHash = 'a'.repeat(64);
  await client.query('BEGIN');
  try {
    await client.query("SELECT set_config('jwt.claims.is_platform_admin', 'true', true)");
    await client.query(
      `INSERT INTO public.platform_admin_bootstrap_tokens
        (tenant_id, operational_company_id, user_id, token_hash, expires_at)
       VALUES ($1::uuid, $1::uuid, $2::uuid, $3, NOW() + INTERVAL '20 minutes')`,
      [TENANT_A, '44444444-4444-4444-4444-444444444444', tokenHash]
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }

  await client.query('BEGIN');
  try {
    const anonymousRows = await client.query(
      'SELECT id FROM public.platform_admin_bootstrap_tokens WHERE token_hash = $1',
      [tokenHash]
    );
    assert.equal(anonymousRows.rowCount, 0, 'missing Platform Admin context must not read recovery tokens');
  } finally {
    await client.query('ROLLBACK');
  }

  await client.query('BEGIN');
  try {
    await client.query("SELECT set_config('app.current_tenant', $1, true)", [TENANT_A]);
    const tenantRows = await client.query(
      'SELECT id FROM public.platform_admin_bootstrap_tokens WHERE token_hash = $1',
      [tokenHash]
    );
    assert.equal(tenantRows.rowCount, 0, 'tenant context must not read Platform Admin recovery tokens');
  } finally {
    await client.query('ROLLBACK');
  }

  await client.query('BEGIN');
  try {
    await client.query("SELECT set_config('jwt.claims.is_platform_admin', 'true', true)");
    const adminRows = await client.query(
      'SELECT id FROM public.platform_admin_bootstrap_tokens WHERE token_hash = $1',
      [tokenHash]
    );
    assert.equal(adminRows.rowCount, 1, 'Platform Admin context must read recovery tokens');
    await client.query(
      'DELETE FROM public.platform_admin_bootstrap_tokens WHERE token_hash = $1',
      [tokenHash]
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}


test('Central KYC upgrade path enforces tenant CRUD isolation', {
  skip: !UPGRADE_DATABASE_URL && 'CENTRAL_RLS_POLICY_TEST_DATABASE_URL not set — disposable PostgreSQL required',
}, async (t) => {
  await verifyKycRlsDatabase(t, UPGRADE_DATABASE_URL);
});

test('Central KYC fresh bootstrap enforces tenant CRUD isolation', {
  skip: !FRESH_DATABASE_URL && 'CENTRAL_RLS_FRESH_POLICY_TEST_DATABASE_URL not set — disposable PostgreSQL required',
}, async (t) => {
  await verifyKycRlsDatabase(t, FRESH_DATABASE_URL);
});
