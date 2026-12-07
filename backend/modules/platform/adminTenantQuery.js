'use strict';

const TENANT_SELECT = `SELECT id, name, subdomain, custom_domain, plan, plan_expires_at,
              is_active, is_setup_complete, admin_name, admin_email, admin_phone,
              gstin, state, city, db_mode, created_at, updated_at
       FROM tenants`;

function isValidTenantCursor(cursor) {
  return !cursor || /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(cursor));
}

function normalizeLimit(value) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed === 0) return 20;
  return Math.min(Math.max(Math.trunc(parsed), 1), 100);
}

function buildTenantListQuery({ search = '', plan = '', status = 'active', limit = 20, cursor } = {}) {
  const take = normalizeLimit(limit);
  const conditions = ['deleted_at IS NULL'];
  const params = [];
  let idx = 1;

  if (status === 'active') conditions.push('is_active = true');
  if (status === 'suspended') conditions.push('is_active = false');

  const normalizedPlan = String(plan || '').trim();
  if (normalizedPlan) {
    conditions.push(`plan = $${idx++}`);
    params.push(normalizedPlan);
  }

  const normalizedSearch = String(search || '').trim().slice(0, 120);
  if (normalizedSearch) {
    conditions.push(`(name ILIKE $${idx} OR subdomain ILIKE $${idx} OR admin_email ILIKE $${idx} OR gstin ILIKE $${idx})`);
    params.push(`%${normalizedSearch}%`);
    idx += 1;
  }

  if (cursor) {
    conditions.push(`(created_at, id) < (SELECT created_at, id FROM tenants WHERE id = $${idx++}::uuid AND deleted_at IS NULL)`);
    params.push(cursor);
  }

  return {
    sql: `${TENANT_SELECT} WHERE ${conditions.join(' AND ')} ORDER BY created_at DESC, id DESC LIMIT ${take + 1}`,
    params,
    take,
  };
}

module.exports = { buildTenantListQuery, normalizeLimit, isValidTenantCursor };
