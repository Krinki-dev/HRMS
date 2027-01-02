'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  validateMappingInput,
  getTaxIdentityEvidence,
  listOperationalCompanyCandidates,
  mapTenantOperationalCompany,
} = require('../modules/platform/operationalCompanyMapping.service');

const TENANT_ID = '11111111-1111-4111-8111-111111111111';
const COMPANY_ID = '22222222-2222-4222-8222-222222222222';
const ADMIN_ID = '33333333-3333-4333-8333-333333333333';

function tenant(overrides = {}) {
  return {
    id: TENANT_ID,
    name: 'Acme HR',
    legal_name: 'Acme HR Private Limited',
    subdomain: 'acme',
    admin_email: 'admin@acme.test',
    gstin: '07ABCDE1234F1Z5',
    pan: 'ABCDE1234F',
    db_mode: 'cloud',
    db_url: null,
    schema_name: 'public',
    storage_tier: 'shared',
    storage_status: 'ready',
    storage_lease_token: null,
    storage_lease_expires_at: null,
    local_db_type: null,
    local_db_host: null,
    local_db_port: null,
    local_db_name: null,
    local_db_user: null,
    local_db_pass: null,
    plan: 'free',
    operational_company_id: null,
    deleted_at: null,
    ...overrides,
  };
}

function company(overrides = {}) {
  return {
    id: COMPANY_ID,
    name: 'Acme HR',
    legal_name: 'Acme HR Private Limited',
    gstin: '07ABCDE1234F1Z5',
    pan: 'ABCDE1234F',
    city: 'New Delhi',
    state: 'Delhi',
    created_at: new Date('2025-01-01T00:00:00.000Z'),
    ...overrides,
  };
}

function makeDeps({ tenantRow = tenant(), companies = [company()], companyToMap = company(), adminRows = [{ id: ADMIN_ID, email: 'admin@acme.test', company_id: COMPANY_ID, role: { name: 'Super Admin', company_id: COMPANY_ID } }], centralIndexRows = [{ id: '44444444-4444-4444-8444-444444444444' }] } = {}) {
  const calls = { connect: 0, disconnect: 0, updates: 0, audits: [] };
  const centralPrisma = {};
  const withPlatformAdminRLS = async (_prisma, callback) => callback({
    $queryRaw: async (strings) => {
      const sql = strings.join(' ');
      if (sql.includes('FROM public.tenants') && sql.includes('LIMIT 1')) return [tenantRow];
      if (sql.includes('FROM public.central_user_index')) return centralIndexRows;
      if (sql.includes('FOR UPDATE')) return [{
        ...tenantRow,
        id: TENANT_ID,
        operational_company_id: tenantRow.operational_company_id,
      }];
      if (sql.includes('UPDATE public.tenants')) {
        calls.updates += 1;
        return [{ id: TENANT_ID, operational_company_id: COMPANY_ID }];
      }
      throw new Error(`Unexpected Central query: ${sql}`);
    },
  });
  class MockPrismaClient {
    constructor() {
      return {
        $connect: async () => { calls.connect += 1; },
        $disconnect: async () => { calls.disconnect += 1; },
        companies: {
          findMany: async () => companies,
          findFirst: async () => companyToMap,
        },
        users: { findMany: async () => adminRows },
      };
    }
  }
  return {
    calls,
    deps: {
      tenantId: TENANT_ID,
      centralPrisma,
      withPlatformAdminRLS,
      PrismaClient: MockPrismaClient,
      resolveTenantStorageTarget: () => ({ databaseUrl: 'postgresql://tenant.test/hrms' }),
      decrypt: (value) => value,
      cloudDatabaseUrl: 'postgresql://cloud.test/hrms',
      recordPlatformAdminAudit: async (_tx, req, event) => {
        calls.audits.push({ actor: req.user, event });
      },
      auditRequest: { user: { id: ADMIN_ID, email: 'platform-admin@example.test' } },
      actor: { id: ADMIN_ID, email: 'platform-admin@example.test' },
      tenantRow,
      companyId: COMPANY_ID,
      reason: 'Verified tenant company against its registered GST records.',
      confirmation: 'MAP COMPANY',
    },
  };
}

test('mapping requires explicit irreversible confirmation and a meaningful reason', () => {
  assert.throws(() => validateMappingInput({
    tenantId: TENANT_ID, companyId: COMPANY_ID, reason: 'verified', confirmation: 'MAP COMPANY',
  }), { code: 'INVALID_MAPPING_REASON' });
  assert.throws(() => validateMappingInput({
    tenantId: TENANT_ID, companyId: COMPANY_ID,
    reason: 'Verified legal company record with source documents.', confirmation: 'yes',
  }), { code: 'MAPPING_CONFIRMATION_REQUIRED' });
});

test('tax identity evidence requires exact GSTIN/PAN and never guesses by company name', () => {
  const evidence = getTaxIdentityEvidence(tenant(), company());
  assert.deepEqual(evidence, { gstinMatched: true, panMatched: true, taxIdentityVerified: true });
  assert.throws(
    () => getTaxIdentityEvidence(tenant(), company({ gstin: '09ABCDE1234F1Z5' })),
    { code: 'COMPANY_TAX_ID_MISMATCH' }
  );
  assert.throws(
    () => getTaxIdentityEvidence(tenant(), company({ gstin: null })),
    { code: 'COMPANY_TAX_ID_UNVERIFIED' }
  );
});

test('candidate lookup is read-only and reports exact identity evidence', async () => {
  const { deps, calls } = makeDeps();
  const result = await listOperationalCompanyCandidates(deps);
  assert.equal(result.candidates.length, 1);
  assert.equal(result.candidates[0].evidence.taxIdentityVerified, true);
  assert.equal(result.mappingIsIrreversible, true);
  assert.equal(calls.updates, 0);
  assert.equal(calls.disconnect, 1);
});

test('mapping writes immutable identity and audit event in one Central transaction', async () => {
  const { deps, calls } = makeDeps();
  const result = await mapTenantOperationalCompany(deps);
  assert.equal(result.tenantId, TENANT_ID);
  assert.equal(result.operationalCompanyId, COMPANY_ID);
  assert.equal(result.immutable, true);
  assert.equal(calls.updates, 1);
  assert.equal(calls.audits.length, 1);
  assert.equal(calls.audits[0].event.action, 'tenant.operational_company.mapped');
  assert.equal(calls.audits[0].event.reason, deps.reason);
  assert.equal(calls.audits[0].event.metadata.taxIdentityVerified, true);
  assert.equal(calls.disconnect, 1);
});

test('mapping requires exactly one active same-company Super Admin matching the registered admin email', async () => {
  const { deps, calls } = makeDeps({ adminRows: [] });
  await assert.rejects(mapTenantOperationalCompany(deps), { code: 'OPERATIONAL_ADMIN_IDENTITY_NOT_VERIFIED' });
  assert.equal(calls.updates, 0);
  assert.equal(calls.audits.length, 0);
  assert.equal(calls.disconnect, 1);
});

test('mapping requires one active Central index row for the verified Operational admin', async () => {
  const { deps, calls } = makeDeps({ centralIndexRows: [] });
  await assert.rejects(mapTenantOperationalCompany(deps), { code: 'CENTRAL_ADMIN_IDENTITY_NOT_VERIFIED' });
  assert.equal(calls.updates, 0);
  assert.equal(calls.audits.length, 0);
  assert.equal(calls.disconnect, 1);
});

test('mapping rejects a tenant that is not storage-classified and ready', async () => {
  const { deps, calls } = makeDeps({ tenantRow: tenant({ storage_tier: 'legacy_unclassified' }) });
  await assert.rejects(mapTenantOperationalCompany(deps), { code: 'TENANT_STORAGE_NOT_READY' });
  assert.equal(calls.connect, 0);
  assert.equal(calls.updates, 0);
});

test('mapping rejects a conflicting tenant tax identity without writing Central state', async () => {
  const { deps, calls } = makeDeps({ companyToMap: company({ pan: 'ZZZZZ9999Z' }) });
  await assert.rejects(mapTenantOperationalCompany(deps), { code: 'COMPANY_TAX_ID_MISMATCH' });
  assert.equal(calls.updates, 0);
  assert.equal(calls.audits.length, 0);
  assert.equal(calls.disconnect, 1);
});

test('mapping refuses to overwrite an identity already assigned by another administrator', async () => {
  const { deps, calls } = makeDeps({ tenantRow: tenant({ operational_company_id: COMPANY_ID }) });
  await assert.rejects(mapTenantOperationalCompany(deps), { code: 'OPERATIONAL_COMPANY_ALREADY_MAPPED' });
  assert.equal(calls.connect, 0);
  assert.equal(calls.updates, 0);
});
