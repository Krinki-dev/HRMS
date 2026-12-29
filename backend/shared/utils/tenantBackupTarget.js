'use strict';

const { STORAGE_TIERS, STORAGE_STATUSES, deriveTenantSchemaName, assertSchemaName } = require('./tenantStorageConfig');
const { assertSharedTenantBackupContractReady } = require('./sharedTenantBackupContract');

function getSafeBackupTarget(tenant) {
  if (!tenant || !tenant.id) {
    throw new Error('Tenant backup requires a valid tenant record.');
  }
  if (tenant.storage_tier === STORAGE_TIERS.LEGACY || tenant.storage_status === STORAGE_STATUSES.LEGACY) {
    const error = new Error('Legacy backup is blocked until the tenant storage ownership classification is complete.');
    error.code = 'BACKUP_LEGACY_STORAGE_UNCLASSIFIED';
    throw error;
  }
  if (tenant.storage_status !== STORAGE_STATUSES.READY) {
    const error = new Error('Tenant-specific backup is blocked while storage is not ready.');
    error.code = 'BACKUP_STORAGE_NOT_READY';
    throw error;
  }
  if (tenant.storage_tier === STORAGE_TIERS.DEDICATED_SCHEMA) {
    const schema = assertSchemaName(tenant.schema_name);
    if (schema !== deriveTenantSchemaName(tenant.id)) {
      throw new Error('Tenant backup schema does not match the tenant UUID.');
    }
    return schema;
  }
  if (tenant.storage_tier === STORAGE_TIERS.DEDICATED_DATABASE) {
    if (tenant.schema_name) {
      throw new Error('Dedicated database backup must not use a schema override.');
    }
    if (!['local', 'external_cloud', 'cloud'].includes(tenant.db_mode)) {
      throw new Error('Unsupported dedicated database backup mode.');
    }
    if (tenant.db_mode === 'cloud' && tenant.plan !== 'enterprise') {
      throw new Error('Platform-managed dedicated database backup is Enterprise-only.');
    }
    return null;
  }
  if (tenant.storage_tier === STORAGE_TIERS.SHARED) {
    try {
      assertSharedTenantBackupContractReady();
    } catch (error) {
      error.message = 'Shared-database backup is blocked until every Operational model has an explicitly reviewed tenant-row predicate, dependency group and include/exclude disposition. Whole-database dumps are prohibited.';
      throw error;
    }
    // A verified row-level exporter must be wired before this tier can be enabled.
    const error = new Error('Shared row-level backup contract is present but no reviewed exporter is registered.');
    error.code = 'BACKUP_SHARED_DATABASE_EXPORTER_UNAVAILABLE';
    throw error;
  }
  if (tenant.storage_tier === STORAGE_TIERS.LEGACY) {
    const error = new Error('Legacy backup is blocked until the tenant storage ownership classification is complete.');
    error.code = 'BACKUP_LEGACY_STORAGE_UNCLASSIFIED';
    throw error;
  }
  const error = new Error('Tenant-specific backup is blocked for an unsupported storage tier.');
  error.code = 'BACKUP_STORAGE_TIER_UNSUPPORTED';
  throw error;
}

module.exports = { getSafeBackupTarget };
