'use strict';

const path = require('node:path');
const { readMigrationFiles, applyMigrations } = require('./migration-runner');

function resolveOperationalTargets(tenants, resolveStorageTarget, { sharedDirectUrl, requireDedicatedDatabaseDirectUrl = false } = {}) {
  if (!Array.isArray(tenants)) throw new Error('INVALID_TENANT_LIST');
  const grouped = new Map();
  for (const tenant of tenants) {
    const target = resolveStorageTarget(tenant);
    if (target.storageTier === 'dedicated_database' && requireDedicatedDatabaseDirectUrl) {
      throw new Error('OPERATIONAL_DEDICATED_DATABASE_MIGRATION_CREDENTIAL_REQUIRED');
    }
    const url = new URL(target.databaseUrl);
    const schema = target.schemaName || 'public';
    url.searchParams.delete('schema');
    let connectionString = url.toString();
    if (sharedDirectUrl && ['shared', 'dedicated_schema'].includes(target.storageTier)) {
      const directUrl = new URL(sharedDirectUrl);
      if (directUrl.pathname !== url.pathname) {
        throw new Error('OPERATIONAL_DIRECT_URL_DATABASE_MISMATCH');
      }
      directUrl.searchParams.delete('schema');
      connectionString = directUrl.toString();
    }
    const key = connectionString + '|' + schema;
    const current = grouped.get(key) || { connectionString, schema, tenantIds: [], storageTier: target.storageTier };
    current.tenantIds.push(tenant.id);
    grouped.set(key, current);
  }
  return [...grouped.values()];
}

async function migrateAllOperationalTenants({
  centralDb,
  resolveStorageTarget,
  poolFactory,
  apply = applyMigrations,
  migrations,
  sharedDirectUrl,
  requireDedicatedDatabaseDirectUrl,
}) {
  if (!centralDb?.tenants?.findMany || typeof resolveStorageTarget !== 'function' || typeof poolFactory !== 'function') {
    throw new Error('OPERATIONAL_MIGRATION_DEPENDENCIES_REQUIRED');
  }
  const tenants = await centralDb.tenants.findMany({
    where: { storage_status: 'ready', deleted_at: null },
    select: {
      id: true, plan: true, storage_tier: true, storage_status: true, db_mode: true, db_url: true, schema_name: true,
      local_db_type: true, local_db_host: true, local_db_port: true, local_db_name: true, local_db_user: true, local_db_pass: true,
    },
    orderBy: { id: 'asc' },
  });
  const targets = resolveOperationalTargets(tenants, resolveStorageTarget, {
    sharedDirectUrl, requireDedicatedDatabaseDirectUrl,
  });
  const results = [];
  for (const target of targets) {
    const pool = poolFactory({ connectionString: target.connectionString, max: 1 });
    try {
      const result = await apply({
        pool,
        target: 'operational',
        schema: target.schema,
        ledger: 'hrms_operational_schema_migrations',
        migrations,
      });
      results.push({ ...result, tenantCount: target.tenantIds.length, tenantIds: target.tenantIds });
    } finally {
      await pool.end();
    }
  }
  return { tenantCount: tenants.length, targetCount: targets.length, results };
}

async function main() {
  require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
  const { Pool } = require('pg');
  const { centralPrisma } = require('../shared/utils/centralPrisma');
  const { decrypt } = require('../shared/utils/encryption');
  const { resolveTenantStorageTarget } = require('../shared/utils/tenantStorageResolver');
  const migrations = readMigrationFiles(path.resolve(__dirname, '../db-migrations/operational'));
  try {
    const result = await migrateAllOperationalTenants({
      centralDb: centralPrisma,
      sharedDirectUrl: process.env.OPERATIONAL_DIRECT_URL || process.env.DEV_TENANT_DIRECT_URL || null,
      requireDedicatedDatabaseDirectUrl: process.env.NODE_ENV === 'production',
      resolveStorageTarget: (tenant) => resolveTenantStorageTarget(tenant, {
        cloudDatabaseUrl: process.env.CLOUD_TENANT_DATABASE_URL || (process.env.NODE_ENV === 'development' ? process.env.DEV_TENANT_DATABASE_URL : null),
        decryptValue: (value) => decrypt(value) || value,
        env: process.env,
      }),
      poolFactory: (config) => new Pool(config),
      migrations,
    });
    console.log('[Migration] Operational tenant targets complete: tenants=' + result.tenantCount + ', targets=' + result.targetCount);
  } finally {
    await centralPrisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error('[Migration] OPERATIONAL TENANT RELEASE BLOCKED: ' + error.message);
    process.exitCode = 1;
  });
}

module.exports = { resolveOperationalTargets, migrateAllOperationalTenants };
