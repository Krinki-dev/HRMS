'use strict';

const { assertSchemaName, validatePostgresUrl } = require('./tenantStorageConfig');

// This URL is a provisioning-only identity. It must never be used by tenant
// request routing or exposed to tenant-facing code.
function resolveManagedTenantProvisioningUrl({ schemaName, env = process.env } = {}) {
  const rawUrl = String(env.TENANT_PROVISIONING_DATABASE_URL || '').trim();
  if (!rawUrl) {
    const error = new Error('Managed tenant provisioning database URL is not configured.');
    error.code = 'TENANT_PROVISIONING_DATABASE_URL_REQUIRED';
    throw error;
  }

  const schema = assertSchemaName(schemaName);
  const parsed = validatePostgresUrl(rawUrl);
  parsed.searchParams.set('schema', schema);
  return parsed.toString();
}

module.exports = { resolveManagedTenantProvisioningUrl };
