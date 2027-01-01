'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  assertRuntimeIdentity,
  deactivateTenantRuntimeRole,
} = require('../shared/utils/tenantRuntimeIdentity');

const identity = {
  tenantId: '123e4567-e89b-42d3-a456-426614174000',
  companyId: '223e4567-e89b-42d3-a456-426614174000',
  roleName: 'hrms_rt_123e4567e89b42d3a456426614174000',
};

test('runtime identity accepts only UUID tenant/company ids and deterministic HRMS role names', () => {
  assert.deepEqual(assertRuntimeIdentity(identity), identity);
  assert.throws(() => assertRuntimeIdentity({ ...identity, tenantId: 'tenant-1' }), {
    code: 'TENANT_RUNTIME_IDENTITY_INVALID_TENANT',
  });
  assert.throws(() => assertRuntimeIdentity({ ...identity, companyId: 'company-1' }), {
    code: 'TENANT_RUNTIME_IDENTITY_INVALID_COMPANY',
  });
  assert.throws(() => assertRuntimeIdentity({ ...identity, roleName: 'shared_runtime' }), {
    code: 'TENANT_RUNTIME_IDENTITY_INVALID_ROLE',
  });
});

test('protected runtime identity mapping uses session_user and a non-caller-controlled mapping table', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const sql = fs.readFileSync(
    path.resolve(__dirname, '../db-migrations/operational/20270101120000_protected_runtime_role_identity.sql'),
    'utf8'
  );
  assert.match(sql, /CREATE SCHEMA IF NOT EXISTS hrms_security/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS hrms_security\.tenant_runtime_role_map/);
  assert.match(sql, /SECURITY DEFINER/);
  assert.match(sql, /mapping\.role_name = session_user/);
  assert.match(sql, /SET search_path = pg_catalog, hrms_security/);
  assert.match(sql, /REVOKE ALL ON TABLE hrms_security\.tenant_runtime_role_map FROM PUBLIC/);
  assert.doesNotMatch(sql, /current_setting\s*\(\s*'app\.current_tenant'/i);
  assert.doesNotMatch(sql, /CREATE POLICY|ENABLE ROW LEVEL SECURITY/i);
});

test('runtime identity deactivation is scoped to the exact role, tenant and company tuple', async () => {
  const calls = [];
  const client = { query: async (sql, values) => { calls.push({ sql, values }); return { rowCount: 1, rows: [{ role_name: identity.roleName }] }; } };
  assert.equal(await deactivateTenantRuntimeRole(client, identity), true);
  assert.match(calls[0].sql, /SET is_active = FALSE/);
  assert.match(calls[0].sql, /WHERE role_name = \$1/);
  assert.match(calls[0].sql, /tenant_id = \$2::uuid/);
  assert.match(calls[0].sql, /company_id = \$3/);
  assert.deepEqual(calls[0].values, [identity.roleName, identity.tenantId, identity.companyId]);
});
