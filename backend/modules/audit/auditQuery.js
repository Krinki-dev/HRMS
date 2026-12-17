'use strict';

function buildAuditWhere({
  companyId,
  module: moduleName,
  action,
  userId,
  recordId,
  from,
  to,
  search,
  canSeeSensitive,
}) {
  const where = { company_id: companyId };

  if (moduleName) where.module = moduleName;
  if (action) where.action = action;
  if (userId) where.user_id = userId;
  if (recordId) where.record_id = recordId;

  if (from || to) {
    where.created_at = {
      ...(from ? { gte: new Date(from) } : {}),
      ...(to ? { lte: new Date(`${to}T23:59:59.999Z`) } : {}),
    };
  }

  if (search) {
    where.OR = [
      { new_values: { contains: search } },
      { old_values: { contains: search } },
      { record_id: { contains: search } },
    ];
  }

  // Keep the authenticated company predicate unconditional. Non-admins may
  // never reveal sensitive audit events, even when filtering by action.
  if (!canSeeSensitive) {
    where.AND = [...(where.AND || []), { action: { not: 'view_sensitive' } }];
  }

  return where;
}

module.exports = { buildAuditWhere };
