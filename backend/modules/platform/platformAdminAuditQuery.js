'use strict';

const { isValidTenantCursor } = require('./adminTenantQuery');

function buildPlatformAuditQuery({ cursor, limit = 50, action = '', targetType = '' } = {}) {
  if (!isValidTenantCursor(cursor)) throw new Error('Invalid audit cursor');
  const parsedLimit = Number(limit);
  const take = !Number.isFinite(parsedLimit) || parsedLimit <= 0 ? 50 : Math.min(Math.trunc(parsedLimit), 100);
  const conditions = ['TRUE'];
  const params = [];
  let index = 1;

  const normalizedAction = String(action || '').trim().slice(0, 80);
  if (normalizedAction) {
    conditions.push(`action = $${index++}`);
    params.push(normalizedAction);
  }

  const normalizedTargetType = String(targetType || '').trim().slice(0, 80);
  if (normalizedTargetType) {
    conditions.push(`target_type = $${index++}`);
    params.push(normalizedTargetType);
  }

  if (cursor) {
    conditions.push(`(created_at, id) < (SELECT created_at, id FROM platform_admin_audit_logs WHERE id = $${index++}::uuid)`);
    params.push(cursor);
  }

  return {
    sql: `SELECT id, actor_user_id, actor_email, action, target_type, target_id,
                 reason, metadata, ip_address, created_at
          FROM platform_admin_audit_logs
          WHERE ${conditions.join(' AND ')}
          ORDER BY created_at DESC, id DESC
          LIMIT ${take + 1}`,
    params,
    take,
  };
}

module.exports = { buildPlatformAuditQuery };
