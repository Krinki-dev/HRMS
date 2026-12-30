'use strict';

const { isValidTenantCursor, normalizeLimit } = require('./adminTenantQuery');

function buildProvisioningQueueQuery({ status = 'all', limit = 20, cursor = null } = {}) {
  if (!isValidTenantCursor(cursor)) throw new Error('Invalid provisioning queue cursor');
  const normalizedStatus = String(status || 'all').trim().toLowerCase();
  if (!['all', 'failed', 'expired'].includes(normalizedStatus)) {
    throw new Error('Invalid provisioning queue status');
  }

  const conditions = [
    'deleted_at IS NULL',
    'is_active = false',
    'provisioning_attempts < 5',
    "((storage_status = 'failed' AND storage_lease_token IS NULL AND (storage_lease_expires_at IS NULL OR storage_lease_expires_at <= NOW())) OR (storage_status = 'provisioning' AND storage_lease_token IS NOT NULL AND storage_lease_expires_at IS NOT NULL AND storage_lease_expires_at <= NOW()))",
  ];
  const params = [];
  if (normalizedStatus === 'failed') conditions.push("storage_status = 'failed'");
  if (normalizedStatus === 'expired') conditions.push("storage_status = 'provisioning'");

  if (cursor) {
    conditions.push('(updated_at, id) < (SELECT updated_at, id FROM tenants WHERE id = $1::uuid AND deleted_at IS NULL)');
    params.push(cursor);
  }

  const take = normalizeLimit(limit);
  return {
    sql: `SELECT id, name, subdomain, admin_email, storage_status, storage_error_code,
                 storage_lease_expires_at, provisioning_attempts, created_at, updated_at,
                 CASE
                   WHEN storage_status = 'failed' THEN 'failed'
                   ELSE 'lease_expired'
                 END AS recovery_state
          FROM tenants
          WHERE ${conditions.join(' AND ')}
          ORDER BY updated_at DESC, id DESC
          LIMIT ${take + 1}`,
    params,
    take,
  };
}

module.exports = { buildProvisioningQueueQuery };
