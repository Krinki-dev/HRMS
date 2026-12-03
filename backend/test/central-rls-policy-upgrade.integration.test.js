'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { Client } = require('pg');

const DATABASE_URL = process.env.CENTRAL_RLS_POLICY_TEST_DATABASE_URL;
const TENANT_A = '11111111-1111-1111-1111-111111111111';
const TENANT_B = '22222222-2222-2222-2222-222222222222';

test('Central KYC upgrade policy enforces tenant ownership and platform-admin access under a non-owner role', {
  skip: !DATABASE_URL && 'CENTRAL_RLS_POLICY_TEST_DATABASE_URL not set — disposable PostgreSQL required',
}, async (t) => {
  const client = new Client({ connectionString: DATABASE_URL });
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
    assert.equal(tenantA.rows[0].aadhaar_hash, 'ci-kyc-hash-tenant-a');
  } finally {
    await client.query('ROLLBACK');
  }

  await client.query('BEGIN');
  try {
    await client.query("SELECT set_config('app.current_tenant', $1, true)", [TENANT_B]);
    const tenantB = await client.query('SELECT aadhaar_hash FROM public.central_kyc_records');
    assert.equal(tenantB.rowCount, 1, 'Tenant B must read its own KYC row');
    assert.equal(tenantB.rows[0].aadhaar_hash, 'ci-kyc-hash-tenant-b');
  } finally {
    await client.query('ROLLBACK');
  }

  await client.query('BEGIN');
  try {
    await client.query("SELECT set_config('jwt.claims.is_platform_admin', 'true', true)");
    const platformAdmin = await client.query('SELECT aadhaar_hash FROM public.central_kyc_records');
    assert.equal(platformAdmin.rowCount, 2, 'platform-admin context should read both disposable KYC fixtures');
  } finally {
    await client.query('ROLLBACK');
  }
});
