'use strict';

const {
  OPERATIONAL_MODEL_MANIFEST,
  MODEL_MANIFEST_SNAPSHOT,
} = require('../../modules/platform/tenantMigrationModelManifest');

const ALLOWED_BACKUP_DISPOSITIONS = new Set([
  'tenant_rows',
  'dependent_rows',
  'tenant_keyed_rows',
  'global_reference_copy',
  'explicit_exclusion',
  'retained_shared_audit',
]);

function getSharedTenantBackupContractStatus() {
  const models = Array.isArray(OPERATIONAL_MODEL_MANIFEST) ? OPERATIONAL_MODEL_MANIFEST : [];
  const unresolved = models.filter((model) => (
    !model
    || model.backupVerified !== true
    || !ALLOWED_BACKUP_DISPOSITIONS.has(model.backupDisposition)
    || typeof model.backupOwnerPredicate !== 'string'
    || !model.backupOwnerPredicate.trim()
    || typeof model.backupDependencyGroup !== 'string'
    || !model.backupDependencyGroup.trim()
  ));
  const expectedCount = Number(MODEL_MANIFEST_SNAPSHOT?.operationalModelCount || 0);
  const inventoryMatches = expectedCount > 0 && models.length === expectedCount;
  return {
    ready: inventoryMatches && unresolved.length === 0,
    modelCount: models.length,
    expectedModelCount: expectedCount,
    unresolvedModelCount: unresolved.length + (inventoryMatches ? 0 : 1),
    unresolvedModels: unresolved.map((model) => model?.name || 'unknown').slice(0, 100),
  };
}

function assertSharedTenantBackupContractReady() {
  const status = getSharedTenantBackupContractStatus();
  if (!status.ready) {
    const error = new Error(
      'Shared tenant backup is blocked: every Operational model needs a reviewed tenant-row predicate, dependency group and explicit include/exclude disposition.',
    );
    error.code = 'BACKUP_SHARED_DATABASE_EXPORT_NOT_CONFIGURED';
    error.backupContract = status;
    throw error;
  }
  return status;
}

module.exports = {
  getSharedTenantBackupContractStatus,
  assertSharedTenantBackupContractReady,
};
