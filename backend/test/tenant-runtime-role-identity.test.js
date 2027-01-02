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
  assert.doesNotMatch(sql, /REFERENCES\s+public\.companies/i, 'mapping must not assume every tenant company lives in public');
  assert.match(sql, /Company existence is checked in the resolved tenant schema/);
  assert.doesNotMatch(sql, /current_setting\s*\(\s*'app\.current_tenant'/i);
  assert.doesNotMatch(sql, /CREATE POLICY|ENABLE ROW LEVEL SECURITY/i);
});

test('runtime identity bind serializes by role and preserves an already-active mapping on rollback paths', async () => {
  const calls = [];
  const client = { query: async (sql, values) => {
    calls.push({ sql, values });
    if (/SELECT tenant_id, company_id, is_active/.test(sql)) {
      return { rowCount: 1, rows: [{ tenant_id: identity.tenantId, company_id: identity.companyId, is_active: true, binding_version: '812345' }] };
    }
    if (/INSERT INTO hrms_security/.test(sql)) {
      return { rowCount: 1, rows: [{ role_name: identity.roleName, tenant_id: identity.tenantId, company_id: identity.companyId, is_active: true, binding_version: '812345' }] };
    }
    return { rowCount: 0, rows: [] };
  } };
  const binding = await require('../shared/utils/tenantRuntimeIdentity').bindTenantRuntimeRole(client, identity);
  assert.equal(binding.shouldDeactivateOnFailure, false);
  assert.equal(binding.bindingVersion, '812345');
  assert.equal(calls[0].sql, 'BEGIN');
  assert.match(calls[1].sql, /pg_advisory_xact_lock/);
  assert.match(calls[2].sql, /FOR UPDATE/);
  assert.equal(calls.at(-1).sql, 'COMMIT');
});

test('runtime identity deactivation is scoped to the exact role, tenant and company tuple', async () => {
  const calls = [];
  const client = { query: async (sql, values) => { calls.push({ sql, values }); return { rowCount: 1, rows: [{ role_name: identity.roleName }] }; } };
  assert.equal(await deactivateTenantRuntimeRole(client, { ...identity, bindingVersion: '812345' }), true);
  assert.match(calls[0].sql, /SET is_active = FALSE/);
  assert.match(calls[0].sql, /WHERE role_name = \$1/);
  assert.match(calls[0].sql, /tenant_id = \$2::uuid/);
  assert.match(calls[0].sql, /company_id = \$3/);
  assert.ok(calls[0].sql.includes('xmin::text = $4'));
  assert.deepEqual(calls[0].values, [identity.roleName, identity.tenantId, identity.companyId, '812345']);
});


test('stale provisioning cleanup cannot deactivate a newer runtime identity binding', async () => {
  const calls = [];
  const client = { query: async (sql, values) => { calls.push({ sql, values }); return { rowCount: 0, rows: [] }; } };
  assert.equal(await deactivateTenantRuntimeRole(client, { ...identity, bindingVersion: '812345' }), false);
  assert.ok(calls[0].sql.includes('xmin::text = $4'));
  assert.deepEqual(calls[0].values, [identity.roleName, identity.tenantId, identity.companyId, '812345']);
});

test('runtime identity deactivation refuses to run without the exact binding version', async () => {
  const client = { query: async () => { throw new Error('query must not run'); } };
  await assert.rejects(deactivateTenantRuntimeRole(client, identity), { code: 'TENANT_RUNTIME_IDENTITY_BINDING_VERSION_REQUIRED' });
});


test('runtime identity bind activates a new mapping and returns its exact row version', async () => {
  const calls = [];
  const client = { query: async (sql, values) => {
    calls.push({ sql, values });
    if (/SELECT tenant_id, company_id, is_active/.test(sql)) return { rowCount: 0, rows: [] };
    if (/INSERT INTO hrms_security/.test(sql)) {
      return { rowCount: 1, rows: [{ role_name: identity.roleName, tenant_id: identity.tenantId, company_id: identity.companyId, is_active: true, binding_version: '912345' }] };
    }
    return { rowCount: 0, rows: [] };
  } };
  const binding = await require('../shared/utils/tenantRuntimeIdentity').bindTenantRuntimeRole(client, identity);
  assert.equal(binding.shouldDeactivateOnFailure, true);
  assert.equal(binding.bindingVersion, '912345');
  assert.equal(calls[0].sql, 'BEGIN');
  assert.match(calls[1].sql, /pg_advisory_xact_lock/);
  assert.match(calls[2].sql, /FOR UPDATE/);
  assert.match(calls[3].sql, /ON CONFLICT \(role_name\) DO UPDATE/);
  assert.equal(calls.at(-1).sql, 'COMMIT');
});

test('runtime identity bind rejects a role already bound to another tenant and rolls back', async () => {
  const calls = [];
  const client = { query: async (sql, values) => {
    calls.push({ sql, values });
    if (/SELECT tenant_id, company_id, is_active/.test(sql)) {
      return { rowCount: 1, rows: [{ tenant_id: '323e4567-e89b-42d3-a456-426614174000', company_id: identity.companyId, is_active: false }] };
    }
    return { rowCount: 0, rows: [] };
  } };
  await assert.rejects(
    require('../shared/utils/tenantRuntimeIdentity').bindTenantRuntimeRole(client, identity),
    { code: 'TENANT_RUNTIME_IDENTITY_BINDING_CONFLICT' }
  );
  assert.equal(calls[0].sql, 'BEGIN');
  assert.match(calls[1].sql, /pg_advisory_xact_lock/);
  assert.match(calls[2].sql, /FOR UPDATE/);
  assert.equal(calls.at(-1).sql, 'ROLLBACK');
  assert.equal(calls.some((call) => /INSERT INTO hrms_security/.test(call.sql)), false);
});

test('runtime identity bind rolls back when the mapping write fails', async () => {
  const calls = [];
  const client = { query: async (sql, values) => {
    calls.push({ sql, values });
    if (/SELECT tenant_id, company_id, is_active/.test(sql)) return { rowCount: 0, rows: [] };
    if (/INSERT INTO hrms_security/.test(sql)) throw Object.assign(new Error('simulated mapping write failure'), { code: 'XX000' });
    return { rowCount: 0, rows: [] };
  } };
  await assert.rejects(
    require('../shared/utils/tenantRuntimeIdentity').bindTenantRuntimeRole(client, identity),
    { code: 'XX000' }
  );
  assert.equal(calls[0].sql, 'BEGIN');
  assert.equal(calls.at(-1).sql, 'ROLLBACK');
});

test('runtime identity bind rejects missing provisioning clients before opening a transaction', async () => {
  await assert.rejects(
    require('../shared/utils/tenantRuntimeIdentity').bindTenantRuntimeRole(null, identity),
    { code: 'TENANT_RUNTIME_IDENTITY_PROVISIONER_REQUIRED' }
  );
});


test('protected runtime identity SQL object contract constrains mapping identity and company binding', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const sql = fs.readFileSync(path.resolve(__dirname, '../db-migrations/operational/20270101120000_protected_runtime_role_identity.sql'), 'utf8');
  assert.match(sql, /role_name TEXT PRIMARY KEY/);
  assert.match(sql, /tenant_id UUID NOT NULL UNIQUE/);
  assert.match(sql, /company_id TEXT NOT NULL/);
  assert.match(sql, /is_active BOOLEAN NOT NULL DEFAULT TRUE/);
  assert.match(sql, /role_name ~ '\^hrms_rt_\[a-f0-9\]\{32\}\$'/);
  assert.match(sql, /length\(company_id\) BETWEEN 1 AND 128/);
  assert.match(sql, /WHERE is_active = TRUE/);
  assert.doesNotMatch(sql, /REFERENCES\s+[^;]+companies/i);
  assert.match(sql, /Operational companies\.id bound to this tenant runtime login/);
});

test('protected runtime identity SQL function has a constrained definer execution contract', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const sql = fs.readFileSync(path.resolve(__dirname, '../db-migrations/operational/20270101120000_protected_runtime_role_identity.sql'), 'utf8');
  assert.match(sql, /RETURNS TEXT[\s\S]*?LANGUAGE SQL[\s\S]*?STABLE[\s\S]*?SECURITY DEFINER/);
  assert.match(sql, /SET search_path = pg_catalog, hrms_security/);
  assert.match(sql, /FROM hrms_security\.tenant_runtime_role_map AS mapping/);
  assert.match(sql, /mapping\.role_name = session_user/);
  assert.match(sql, /mapping\.is_active = TRUE/);
  assert.doesNotMatch(sql, /current_setting\s*\(/i);
  assert.doesNotMatch(sql, /EXECUTE\s+format|EXECUTE\s+\$/i);
});

test('protected runtime identity SQL grants function-only public access and withholds mapping-table access', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const sql = fs.readFileSync(path.resolve(__dirname, '../db-migrations/operational/20270101120000_protected_runtime_role_identity.sql'), 'utf8');
  assert.match(sql, /REVOKE ALL ON SCHEMA hrms_security FROM PUBLIC/);
  assert.match(sql, /REVOKE ALL ON TABLE hrms_security\.tenant_runtime_role_map FROM PUBLIC/);
  assert.match(sql, /REVOKE ALL ON FUNCTION hrms_security\.current_runtime_company_id\(\) FROM PUBLIC/);
  assert.match(sql, /GRANT USAGE ON SCHEMA hrms_security TO PUBLIC/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION hrms_security\.current_runtime_company_id\(\) TO PUBLIC/);
  assert.doesNotMatch(sql, /GRANT\s+(SELECT|INSERT|UPDATE|DELETE|ALL)\s+ON\s+TABLE\s+hrms_security\.tenant_runtime_role_map/i);
});
