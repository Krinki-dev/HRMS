'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  evaluateBootstrapState,
  validateRecoveryRequest,
} = require('../modules/platform/provisioningRecovery.service');

test('recovery requires a valid tenant UUID and an auditable reason', () => {
  const id = '11111111-1111-4111-8111-111111111111';
  assert.equal(validateRecoveryRequest(id, 'Activation failed after seed'), 'Activation failed after seed');
  assert.throws(() => validateRecoveryRequest('not-a-uuid', 'Activation failed after seed'), {
    code: 'INVALID_TENANT_ID',
  });
  assert.throws(() => validateRecoveryRequest(id, 'short'), {
    code: 'INVALID_RECOVERY_REASON',
  });
  assert.throws(() => validateRecoveryRequest(id, 'x'.repeat(501)), {
    code: 'INVALID_RECOVERY_REASON',
  });
});

test('recovery activates only one consistent company, tenant admin and central identity', () => {
  assert.deepEqual(evaluateBootstrapState({
    companies: 1,
    adminUsers: 1,
    centralAdminIndex: 1,
  }), { recoverable: true, code: null });
});

test('recovery rejects mismatched tenant and Central identity relationships', () => {
  const base = { companies: 1, adminUsers: 1, centralAdminIndex: 1 };
  assert.equal(evaluateBootstrapState({ ...base, adminCompanyMatches: false }).code, 'TENANT_ADMIN_RELATIONSHIP_UNSAFE');
  assert.equal(evaluateBootstrapState({ ...base, adminHasRole: false }).code, 'TENANT_ADMIN_RELATIONSHIP_UNSAFE');
  assert.equal(evaluateBootstrapState({ ...base, centralIdentityMatches: false }).code, 'CENTRAL_ADMIN_INDEX_UNSAFE');
});

test('recovery refuses to create or guess missing bootstrap records', () => {
  assert.equal(evaluateBootstrapState({
    companies: 0,
    adminUsers: 0,
    centralAdminIndex: 1,
  }).code, 'TENANT_COMPANY_STATE_UNSAFE');

  assert.equal(evaluateBootstrapState({
    companies: 1,
    adminUsers: 0,
    centralAdminIndex: 1,
  }).code, 'ADMIN_BOOTSTRAP_REQUIRED');

  assert.equal(evaluateBootstrapState({
    companies: 1,
    adminUsers: 2,
    centralAdminIndex: 1,
  }).code, 'ADMIN_BOOTSTRAP_REQUIRED');

  assert.equal(evaluateBootstrapState({
    companies: 1,
    adminUsers: 1,
    centralAdminIndex: 0,
  }).code, 'CENTRAL_ADMIN_INDEX_UNSAFE');
});


test('recovery verifies the existing tenant administrator role before activation', async () => {
  const { retryTenantProvisioning } = require('../modules/platform/provisioningRecovery.service');
  const tenantId = '11111111-1111-4111-8111-111111111111';
  const companyId = '22222222-2222-4222-8222-222222222222';
  const adminId = '33333333-3333-4333-8333-333333333333';
  const foreignAdminId = '77777777-7777-4777-8777-777777777777';
  const deletedAdminId = '88888888-8888-4888-8888-888888888888';
  const foreignCompanyId = '99999999-9999-4999-8999-999999999999';
  const roleId = '44444444-4444-4444-8444-444444444444';
  let roleLookupCount = 0;
  let activationCount = 0;
  let roleName = 'Employee';
  const tenantRow = {
    id: tenantId,
    name: 'Recovery tenant',
    plan: 'free',
    admin_email: 'admin@example.test',
    operational_company_id: companyId,
    db_mode: 'cloud',
    db_url: null,
    schema_name: 'public',
    storage_tier: 'shared',
    local_db_type: null,
    local_db_host: null,
    local_db_port: null,
    local_db_name: null,
    local_db_user: null,
    local_db_pass: null,
  };
  const centralPrisma = {};
  const withPlatformAdminRLS = async (_client, callback) => callback({
    $queryRaw: async (strings) => {
      const sql = strings.join(' ');
      if (sql.includes('UPDATE public.tenants') && sql.includes('RETURNING id, name')) return [tenantRow];
      if (sql.includes('UPDATE public.tenants') && sql.includes('RETURNING id')) {
        activationCount += 1;
        return [{ id: tenantId }];
      }
      if (sql.includes('FROM central_user_index')) return [{ user_id: adminId }];
      throw new Error('Unexpected Central query: ' + sql);
    },
    $executeRaw: async () => 1,
  });
  const adminCandidates = [
    { id: adminId, company_id: companyId, role_id: roleId, is_active: true, deleted_at: null },
    { id: foreignAdminId, company_id: foreignCompanyId, role_id: roleId, is_active: true, deleted_at: null },
    { id: deletedAdminId, company_id: companyId, role_id: roleId, is_active: true, deleted_at: new Date() },
  ];
  class MockPrismaClient {
    constructor() {
      return {
        $connect: async () => {},
        $disconnect: async () => {},
        $queryRaw: async (strings, ...values) => {
          const sql = strings.join(' ');
          if (sql.includes('to_regclass')) return [{ companies: 'companies', users: 'users', roles: 'roles' }];
          if (sql.includes('FROM companies')) {
            assert.match(sql, /WHERE id =/);
            return tenantRow.operational_company_id === companyId ? [{ id: companyId }] : [];
          }
          if (sql.includes('FROM users')) {
            assert.match(sql, /company_id =/i, 'admin lookup must be scoped to the tenant operational company');
            assert.match(sql, /deleted_at IS NULL/i, 'soft-deleted admins must not be eligible for recovery');
            const scopedCompanyId = values.find((value) => value === tenantRow.operational_company_id);
            assert.ok(scopedCompanyId, 'admin lookup must bind the immutable operational company ID');
            return adminCandidates.filter((row) =>
              row.company_id === scopedCompanyId && row.is_active && row.deleted_at === null
            );
          }
          if (sql.includes('FROM roles')) {
            roleLookupCount += 1;
            assert.match(sql, /name = 'Super Admin'/);
            assert.match(sql, /company_id =/);
            return roleName === 'Super Admin'
              ? [{ id: roleId, name: roleName, company_id: companyId }]
              : [];
          }
          throw new Error('Unexpected tenant query: ' + sql);
        },
      };
    }
  }

  const recoveryArgs = {
    tenantId,
    reason: 'Recover verified tenant bootstrap',
    actor: { id: '55555555-5555-4555-8555-555555555555', email: 'platform@example.test' },
    centralPrisma,
    withPlatformAdminRLS,
    PrismaClient: MockPrismaClient,
    resolveTenantStorageTarget: () => ({ databaseUrl: 'postgresql://tenant.test/hrms' }),
    decrypt: (value) => value,
    cloudDatabaseUrl: 'postgresql://cloud.test/hrms',
    logger: { error() {}, warn() {} },
  };

  tenantRow.operational_company_id = '66666666-6666-4666-8666-666666666666';
  await assert.rejects(retryTenantProvisioning(recoveryArgs), {
    code: 'TENANT_COMPANY_STATE_UNSAFE',
  });
  assert.equal(activationCount, 0, 'A tenant must not recover against a company other than its immutable operational company ID');

  tenantRow.operational_company_id = companyId;
  await assert.rejects(retryTenantProvisioning(recoveryArgs), {
    code: 'TENANT_ADMIN_RELATIONSHIP_UNSAFE',
  });
  assert.equal(activationCount, 0, 'An Employee role must never activate a tenant as its bootstrap administrator');

  roleName = 'Super Admin';
  const result = await retryTenantProvisioning(recoveryArgs);

  assert.equal(result.status, 'ready');
  assert.equal(result.recovered, true);
  assert.equal(roleLookupCount, 2);
  assert.equal(activationCount, 1);
});
