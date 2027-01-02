'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  deriveRuntimeRoleName,
  resolveRuntimeSchemaName,
  buildRuntimeConnectionUrl,
  assertOperationalCompanyExists,
  hasUnsafeRuntimeRolePrivileges,
} = require('../shared/utils/tenantRuntimeRoleProvisioner');

test('runtime role names are deterministic, tenant-scoped and identifier-safe', () => {
  assert.equal(
    deriveRuntimeRoleName('123e4567-e89b-12d3-a456-426614174000'),
    'hrms_rt_123e4567e89b12d3a456426614174000'
  );
  assert.throws(() => deriveRuntimeRoleName('not-a-uuid'), { code: 'TENANT_RUNTIME_ROLE_INVALID_TENANT' });
});

test('runtime connection URL replaces admin identity and pins the tenant schema', () => {
  const result = new URL(buildRuntimeConnectionUrl(
    'postgresql://provisioner:secret@db.example.test/hrms?sslmode=require',
    'hrms_rt_123e4567e89b12d3a456426614174000',
    'random-secret',
    'tenant_123e4567e89b12d3a456426614174000'
  ));
  assert.equal(result.username, 'hrms_rt_123e4567e89b12d3a456426614174000');
  assert.equal(result.password, 'random-secret');
  assert.equal(result.searchParams.get('schema'), 'tenant_123e4567e89b12d3a456426614174000');
  assert.equal(result.searchParams.get('sslmode'), 'require');
  assert.throws(() => buildRuntimeConnectionUrl('mysql://host/db', 'role', 'secret', 'tenant_valid'));
  assert.throws(() => buildRuntimeConnectionUrl('postgres://host/db', 'role', 'secret', 'Public'));
});


test('runtime identity company lookup is schema-qualified and parameterizes the company id', async () => {
  const calls = [];
  const client = { query: async (sql, values) => {
    calls.push({ sql, values });
    return { rowCount: 1, rows: [{ id: '223e4567-e89b-42d3-a456-426614174000' }] };
  } };
  assert.equal(await assertOperationalCompanyExists(
    client,
    'tenant_123e4567e89b12d3a456426614174000',
    '223e4567-e89b-42d3-a456-426614174000'
  ), true);
  assert.match(calls[0].sql, /"tenant_123e4567e89b12d3a456426614174000"\.companies/);
  assert.match(calls[0].sql, /id = \$1/);
  assert.deepEqual(calls[0].values, ['223e4567-e89b-42d3-a456-426614174000']);
});

test('runtime identity provisioning fails closed when the company is absent from its tenant schema', async () => {
  const client = { query: async () => ({ rowCount: 0, rows: [] }) };
  await assert.rejects(
    assertOperationalCompanyExists(client, 'tenant_123e4567e89b12d3a456426614174000', '223e4567-e89b-42d3-a456-426614174000'),
    { code: 'TENANT_RUNTIME_ROLE_COMPANY_NOT_FOUND' }
  );
});

test('runtime role privilege contract rejects every escalation and accepts only a least-privilege login', () => {
  const safeRole = {
    rolsuper: false,
    rolcreatedb: false,
    rolcreaterole: false,
    rolreplication: false,
    rolbypassrls: false,
    rolinherit: false,
    rolcanlogin: true,
    has_memberships: false,
    owns_objects: false,
    target_schema_create: false,
    public_schema_create: false,
    database_create: false,
    external_schema_create: false,
    external_routine_execute: false,
    has_external_object_access: false,
  };
  assert.equal(hasUnsafeRuntimeRolePrivileges(safeRole), false);
  assert.equal(hasUnsafeRuntimeRolePrivileges(null), true);
  for (const flag of [
    'rolsuper', 'rolcreatedb', 'rolcreaterole', 'rolreplication', 'rolbypassrls',
    'rolinherit', 'has_memberships', 'owns_objects', 'target_schema_create',
    'public_schema_create', 'database_create', 'external_schema_create', 'external_routine_execute', 'has_target_definer_routine_execute', 'has_external_object_access',
  ]) {
    assert.equal(hasUnsafeRuntimeRolePrivileges({ ...safeRole, [flag]: true }), true, flag);
  }
  assert.equal(hasUnsafeRuntimeRolePrivileges({ ...safeRole, rolcanlogin: false }), true);
});


test('runtime-role schema selection supports shared public and immutable dedicated schemas only', () => {
  const tenantId = '123e4567-e89b-12d3-a456-426614174000';
  assert.equal(resolveRuntimeSchemaName({ id: tenantId, storage_tier: 'shared', schema_name: 'public' }), 'public');
  assert.equal(resolveRuntimeSchemaName({
    id: tenantId,
    storage_tier: 'dedicated_schema',
    schema_name: 'tenant_123e4567e89b12d3a456426614174000',
  }), 'tenant_123e4567e89b12d3a456426614174000');
  assert.throws(() => resolveRuntimeSchemaName({ id: tenantId, storage_tier: 'shared', schema_name: 'tenant_wrong' }), {
    code: 'TENANT_RUNTIME_ROLE_SCHEMA_MISMATCH',
  });
  assert.throws(() => resolveRuntimeSchemaName({
    id: tenantId,
    storage_tier: 'dedicated_schema',
    schema_name: 'tenant_other',
  }), { code: 'TENANT_RUNTIME_ROLE_SCHEMA_MISMATCH' });
});

test('runtime privilege checks allow only the protected tenant identity helper outside the target schema', () => {
  const provisioner = require('../shared/utils/tenantRuntimeRoleProvisioner');
  const safeRole = {
    rolsuper: false, rolcreatedb: false, rolcreaterole: false, rolreplication: false,
    rolbypassrls: false, rolinherit: false, rolcanlogin: true, has_memberships: false,
    owns_objects: false, target_schema_create: false, public_schema_create: false,
    database_create: false, external_schema_create: false, external_routine_execute: false,
    has_external_object_access: false,
  };
  assert.equal(provisioner.hasUnsafeRuntimeRolePrivileges(safeRole), false);
  assert.equal(provisioner.hasUnsafeRuntimeRolePrivileges({ ...safeRole, external_routine_execute: true }), true);
});


test('shared runtime grants are limited to the complete inventoried Operational model set', async () => {
  const { grantTenantRuntimePrivileges, SHARED_RUNTIME_TABLES } = require('../shared/utils/tenantRuntimeRoleProvisioner');
  const calls = [];
  const client = { query: async (sql, values) => {
    calls.push({ sql, values });
    if (/SELECT DISTINCT sequence\.relname/.test(sql)) {
      return { rowCount: 1, rows: [{ sequence_name: 'employees_id_seq' }] };
    }
    return { rowCount: 0, rows: [] };
  } };
  const result = await grantTenantRuntimePrivileges(client, {
    schemaName: 'public',
    roleName: 'hrms_rt_123e4567e89b12d3a456426614174000',
    storageTier: 'shared',
    schemaOwner: 'migration_owner',
  });
  assert.equal(SHARED_RUNTIME_TABLES.length, 91);
  assert.equal(result.tableCount, 91);
  assert.equal(result.sequenceCount, 1);
  assert.equal(result.defaultPrivileges, false);
  assert.match(calls[0].sql, /GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE/);
  assert.match(calls[0].sql, /"public"\."companies"/);
  assert.doesNotMatch(calls[0].sql, /ALL TABLES|hrms_operational_schema_migrations|hrms_operational_schema_baselines/);
  assert.match(calls[1].sql, /pg_depend/);
  assert.deepEqual(calls[1].values, ['public', SHARED_RUNTIME_TABLES]);
  assert.match(calls[2].sql, /GRANT USAGE, SELECT, UPDATE ON SEQUENCE "public"\."employees_id_seq"/);
});


test('runtime role grant helper rejects untrusted role names and unsupported storage tiers', async () => {
  const { grantTenantRuntimePrivileges } = require('../shared/utils/tenantRuntimeRoleProvisioner');
  const client = { query: async () => { throw new Error('query must not run'); } };
  await assert.rejects(
    grantTenantRuntimePrivileges(client, { schemaName: 'public', roleName: 'other_role', storageTier: 'shared' }),
    { code: 'TENANT_RUNTIME_ROLE_GRANT_TARGET_INVALID' }
  );
  await assert.rejects(
    grantTenantRuntimePrivileges(client, { schemaName: 'public', roleName: 'hrms_rt_123e4567e89b12d3a456426614174000', storageTier: 'dedicated_database' }),
    { code: 'TENANT_RUNTIME_ROLE_GRANT_TARGET_INVALID' }
  );
});
