'use strict';

const { createHash } = require('node:crypto');
const { PrismaClient } = require('../generated/central-client');
const { centralPrisma } = require('./centralPrisma');
const { withPlatformAdminRLS } = require('./rlsContext');

const SNAPSHOT_FORMAT = 'HRMS_CENTRAL_TENANT_METADATA';
const SNAPSHOT_VERSION = 1;
const TENANT_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// This is deliberately an allowlist. Platform-wide records, other tenants,
// webhook payloads and platform-admin audit history never enter a tenant backup.
const TENANT_MODELS = [
  ['tenant_modules', 'tenant_id'],
  ['central_user_index', 'company_id'],
  ['tenant_branch_links', 'tenant_id'],
  ['tenant_pricing_configs', 'tenant_id'],
  ['invoices', 'tenant_id'],
  ['billing_events', 'tenant_id'],
  ['company_documents', 'tenant_id'],
  ['company_document_reviews', 'tenant_id'],
  ['backup_config', 'company_id'],
  ['tenant_db_config', 'company_id'],
  ['central_kyc_records', 'tenant_id'],
  ['payment_orders', 'tenant_id'],
  ['tenant_migration_jobs', 'tenant_id'],
  ['candidate_verification_sessions', 'tenant_id'],
  ['candidate_verification_consent_events', 'tenant_id'],
];

function encodeValue(value) {
  if (value instanceof Date) return { __hrmsBackupType: 'date', value: value.toISOString() };
  if (typeof value === 'bigint') return { __hrmsBackupType: 'bigint', value: value.toString() };
  if (Array.isArray(value)) return value.map(encodeValue);
  if (value && typeof value === 'object') {
    if (typeof value.toJSON === 'function' && value.constructor?.name === 'Decimal') {
      return { __hrmsBackupType: 'decimal', value: value.toString() };
    }
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, encodeValue(item)]));
  }
  return value;
}

function decodeValue(value) {
  if (Array.isArray(value)) return value.map(decodeValue);
  if (value && typeof value === 'object') {
    if (value.__hrmsBackupType === 'date') return new Date(value.value);
    if (value.__hrmsBackupType === 'bigint') return BigInt(value.value);
    if (value.__hrmsBackupType === 'decimal') return value.value;
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, decodeValue(item)]));
  }
  return value;
}

function snapshotDigest(snapshot) {
  return createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
}

async function createCentralTenantSnapshot(companyId, prisma = centralPrisma) {
  if (!TENANT_ID_PATTERN.test(String(companyId || ''))) throw new Error('BACKUP_COMPANY_ID_INVALID');

  const snapshot = await withPlatformAdminRLS(prisma, async (tx) => {
    const tenant = await tx.tenants.findUnique({ where: { id: companyId } });
    if (!tenant) throw new Error('CENTRAL_BACKUP_TENANT_NOT_FOUND');

    const records = {};
    for (const [delegate, tenantField] of TENANT_MODELS) {
      records[delegate] = await tx[delegate].findMany({
        where: { [tenantField]: companyId },
        orderBy: { id: 'asc' },
      });
    }

    const migrationJobIds = records.tenant_migration_jobs.map((job) => job.id);
    records.tenant_migration_job_state = migrationJobIds.length
      ? await tx.tenant_migration_job_state.findMany({
        where: { job_id: { in: migrationJobIds } },
        orderBy: { job_id: 'asc' },
      })
      : [];

    return {
      format: SNAPSHOT_FORMAT,
      version: SNAPSHOT_VERSION,
      tenantId: companyId,
      capturedAt: new Date().toISOString(),
      tenant: encodeValue(tenant),
      records: encodeValue(records),
    };
  });

  return { snapshot, sha256: snapshotDigest(snapshot) };
}

function validateCentralTenantSnapshot(snapshot, expectedCompanyId) {
  if (!snapshot || snapshot.format !== SNAPSHOT_FORMAT || snapshot.version !== SNAPSHOT_VERSION
      || snapshot.tenantId !== expectedCompanyId || !snapshot.tenant
      || snapshot.tenant.id !== expectedCompanyId || !snapshot.records
      || typeof snapshot.records !== 'object' || Array.isArray(snapshot.records)) {
    throw new Error('CENTRAL_BACKUP_SNAPSHOT_INVALID');
  }
  const allowed = new Set([...TENANT_MODELS.map(([name]) => name), 'tenant_migration_job_state']);
  for (const [name, rows] of Object.entries(snapshot.records)) {
    if (!allowed.has(name) || !Array.isArray(rows)) throw new Error('CENTRAL_BACKUP_SNAPSHOT_INVALID');
  }
  for (const [name, tenantField] of TENANT_MODELS) {
    const rows = snapshot.records[name];
    if (!Array.isArray(rows)) throw new Error('CENTRAL_BACKUP_SNAPSHOT_INCOMPLETE');
    if (rows.some((row) => row?.[tenantField] !== expectedCompanyId)) {
      throw new Error('CENTRAL_BACKUP_SNAPSHOT_CROSS_TENANT_RECORD');
    }
  }
  const migrationJobIds = new Set(snapshot.records.tenant_migration_jobs.map((job) => job.id));
  if (!Array.isArray(snapshot.records.tenant_migration_job_state)
      || snapshot.records.tenant_migration_job_state.some((row) => !migrationJobIds.has(row.job_id))) {
    throw new Error('CENTRAL_BACKUP_SNAPSHOT_INVALID_MIGRATION_STATE');
  }
  if (!Array.isArray(snapshot.records.tenant_migration_job_state)) {
    throw new Error('CENTRAL_BACKUP_SNAPSHOT_INCOMPLETE');
  }
  return true;
}

function validateCentralRestoreTarget(databaseUrl, expectedDatabaseName) {
  let parsed;
  try { parsed = new URL(databaseUrl); } catch { throw new Error('CENTRAL_RESTORE_TARGET_INVALID'); }
  const databaseName = decodeURIComponent(parsed.pathname.slice(1));
  if (!['postgres:', 'postgresql:'].includes(parsed.protocol) || !parsed.hostname
      || !parsed.username || !/^hrms_restore_central_[a-z0-9_]{3,48}$/.test(databaseName)
      || databaseName !== expectedDatabaseName || parsed.searchParams.has('schema')) {
    throw new Error('CENTRAL_RESTORE_TARGET_MUST_BE_EXPLICIT_ISOLATED_DATABASE');
  }
  return databaseName;
}

async function assertCentralTenantRestoreTargetEmpty({
  targetDatabaseUrl,
  expectedTargetDatabaseName,
  prismaFactory = (url) => new PrismaClient({ datasources: { db: { url } } }),
}) {
  const databaseName = validateCentralRestoreTarget(targetDatabaseUrl, expectedTargetDatabaseName);
  const prisma = prismaFactory(targetDatabaseUrl);
  try {
    return await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT set_config('jwt.claims.is_platform_admin', 'true', true)`;
      const delegates = ['tenants', ...TENANT_MODELS.map(([name]) => name), 'tenant_migration_job_state'];
      for (const delegate of delegates) {
        if (await tx[delegate].count() !== 0) {
          throw new Error('CENTRAL_RESTORE_TARGET_MUST_BE_EMPTY_FOR_TENANT_METADATA');
        }
      }
      return { empty: true, targetDatabase: databaseName };
    }, { maxWait: 10000, timeout: 120000 });
  } finally {
    await prisma.$disconnect().catch(() => {});
  }
}

async function restoreCentralTenantSnapshot(snapshot, {
  companyId,
  targetDatabaseUrl,
  expectedTargetDatabaseName,
  prismaFactory = (url) => new PrismaClient({ datasources: { db: { url } } }),
}) {
  validateCentralTenantSnapshot(snapshot, companyId);
  const databaseName = validateCentralRestoreTarget(targetDatabaseUrl, expectedTargetDatabaseName);
  const prisma = prismaFactory(targetDatabaseUrl);

  try {
    return await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT set_config('jwt.claims.is_platform_admin', 'true', true)`;
      const targetCounts = {};
      for (const delegate of ['tenants', ...TENANT_MODELS.map(([name]) => name), 'tenant_migration_job_state']) {
        targetCounts[delegate] = await tx[delegate].count();
        if (targetCounts[delegate] !== 0) {
          throw new Error('CENTRAL_RESTORE_TARGET_MUST_BE_EMPTY_FOR_TENANT_METADATA');
        }
      }

      await tx.tenants.create({ data: decodeValue(snapshot.tenant) });
      const ordered = [
        'tenant_modules',
        'central_user_index',
        'tenant_branch_links',
        'tenant_pricing_configs',
        'invoices',
        'billing_events',
        'company_documents',
        'backup_config',
        'tenant_db_config',
        'central_kyc_records',
        'payment_orders',
        'tenant_migration_jobs',
        'company_document_reviews',
        'candidate_verification_sessions',
        'candidate_verification_consent_events',
        'tenant_migration_job_state',
      ];
      for (const delegate of ordered) {
        const rows = decodeValue(snapshot.records[delegate] || []);
        if (rows.length) await tx[delegate].createMany({ data: rows });
      }
      return {
        restored: true,
        tenantId: companyId,
        targetDatabase: databaseName,
        restoredCollections: 1 + ordered.filter((name) => snapshot.records[name]?.length).length,
        restoredRows: 1 + ordered.reduce((sum, name) => sum + (snapshot.records[name]?.length || 0), 0),
      };
    }, { maxWait: 10000, timeout: 120000 });
  } finally {
    await prisma.$disconnect().catch(() => {});
  }
}

module.exports = {
  createCentralTenantSnapshot,
  validateCentralTenantSnapshot,
  restoreCentralTenantSnapshot,
  assertCentralTenantRestoreTargetEmpty,
  snapshotDigest,
};
