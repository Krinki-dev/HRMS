'use strict';

const ALLOWED_STORAGE_TIERS = new Set(['shared', 'dedicated_schema', 'dedicated_database']);

function assertManualTenantActivationAllowed(tenant, now = new Date()) {
  if (!tenant || !tenant.id || tenant.deleted_at) {
    const error = new Error('Tenant not found.');
    error.code = 'TENANT_NOT_FOUND';
    throw error;
  }
  if (tenant.is_active) {
    const error = new Error('Tenant is already active.');
    error.code = 'TENANT_NOT_ACTIVATABLE';
    throw error;
  }
  if (!['cloud', 'external_cloud', 'local'].includes(tenant.db_mode)
      || !ALLOWED_STORAGE_TIERS.has(tenant.storage_tier)
      || tenant.storage_status !== 'ready'
      || tenant.is_setup_complete !== true
      || tenant.storage_lease_token
      || (tenant.storage_lease_expires_at && new Date(tenant.storage_lease_expires_at) > now)) {
    const error = new Error('Only setup-complete tenants with classified, ready storage and no active provisioning lease can be reactivated. Failed or unclassified tenants must use the guarded recovery workflow.');
    error.code = 'TENANT_NOT_ACTIVATABLE';
    throw error;
  }
  return true;
}

module.exports = { ALLOWED_STORAGE_TIERS, assertManualTenantActivationAllowed };
