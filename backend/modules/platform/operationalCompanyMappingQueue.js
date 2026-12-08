'use strict';

const { isValidTenantCursor, normalizeLimit } = require('./adminTenantQuery');

function buildOperationalCompanyMappingQueueQuery({ status = 'all', limit = 20, cursor = null } = {}) {
  if (!isValidTenantCursor(cursor)) throw new Error('Invalid identity mapping queue cursor');
  const normalizedStatus = String(status || 'all').trim().toLowerCase();
  if (!['all', 'ready', 'blocked'].includes(normalizedStatus)) {
    throw new Error('Invalid identity mapping queue status');
  }

  const conditions = ['deleted_at IS NULL', 'operational_company_id IS NULL'];
  const params = [];
  if (normalizedStatus === 'ready') {
    conditions.push("storage_tier IS NOT NULL AND storage_tier <> 'legacy_unclassified' AND db_mode IN ('cloud', 'external_cloud', 'local') AND storage_status = 'ready' AND storage_lease_token IS NULL AND (storage_lease_expires_at IS NULL OR storage_lease_expires_at <= NOW())");
  } else if (normalizedStatus === 'blocked') {
    conditions.push("(storage_tier IS NULL OR storage_tier = 'legacy_unclassified' OR db_mode IS NULL OR db_mode NOT IN ('cloud', 'external_cloud', 'local') OR storage_status IS DISTINCT FROM 'ready' OR storage_lease_token IS NOT NULL OR storage_lease_expires_at > NOW())");
  }

  if (cursor) {
    conditions.push('(updated_at, id) < (SELECT updated_at, id FROM tenants WHERE id = $1::uuid AND deleted_at IS NULL)');
    params.push(cursor);
  }

  const take = normalizeLimit(limit);
  return {
    sql: `SELECT id, name, legal_name, subdomain, gstin, pan, plan, db_mode,
                 storage_tier, storage_status, storage_lease_expires_at,
                 created_at, updated_at,
                 CASE
                   WHEN storage_tier IS NULL OR storage_tier = 'legacy_unclassified' THEN 'storage_unclassified'
                   WHEN db_mode IS NULL OR db_mode NOT IN ('cloud', 'external_cloud', 'local') THEN 'storage_not_ready'
                   WHEN storage_status IS DISTINCT FROM 'ready' THEN 'storage_not_ready'
                   WHEN storage_lease_token IS NOT NULL OR storage_lease_expires_at > NOW() THEN 'lease_active'
                   ELSE 'ready'
                 END AS mapping_state
          FROM public.tenants
          WHERE ${conditions.join(' AND ')}
          ORDER BY updated_at DESC, id DESC
          LIMIT ${take + 1}`,
    params,
    take,
  };
}

module.exports = { buildOperationalCompanyMappingQueueQuery };
