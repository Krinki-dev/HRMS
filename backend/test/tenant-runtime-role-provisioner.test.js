'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  deriveRuntimeRoleName,
  buildRuntimeConnectionUrl,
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
