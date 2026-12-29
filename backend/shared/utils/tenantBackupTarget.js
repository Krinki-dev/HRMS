'use strict';

const { STORAGE_TIERS, STORAGE_STATUSES, deriveTenantSchemaName, assertSchemaName } = require('./tenantStorageConfig');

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
    const error = new Error('Shared-database backup requires the approved row-level tenant export manifest; whole-database dumps are prohibited.');
    error.code = 'BACKUP_SHARED_DATABASE_EXPORT_NOT_CONFIGURED';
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
