'use strict';

async function assertActiveCompanyUser(db, companyId, userId) {
  if (!companyId || !userId) throw new Error('COMPANY_CONTEXT_REQUIRED');
  const user = await db.users.findFirst({
    where: { id: userId, company_id: companyId, is_active: true, deleted_at: null },
    select: { id: true },
  });
  if (!user) throw new Error('NOT_FOUND');
}

const clients = new Map();
const socketIdentity = new WeakMap();

function removeSocket(userId, ws) {
  const sockets = clients.get(userId);
  if (!sockets) return;
  sockets.delete(ws);
  socketIdentity.delete(ws);
  if (sockets.size === 0) clients.delete(userId);
}

const register = (identity, ws) => {
  if (!identity || ![identity.userId, identity.tenantId, identity.companyId]
    .every((value) => typeof value === 'string' && value.trim())) {
    throw new TypeError('Verified WebSocket user, tenant and company identity are required.');
  }
  if (!ws || typeof ws.on !== 'function') {
    throw new TypeError('A valid WebSocket connection is required.');
  }

  const normalizedIdentity = Object.freeze({
    userId: identity.userId,
    tenantId: identity.tenantId || null,
    companyId: identity.companyId || null,
  });

  if (!clients.has(normalizedIdentity.userId)) clients.set(normalizedIdentity.userId, new Set());
  clients.get(normalizedIdentity.userId).add(ws);
  socketIdentity.set(ws, normalizedIdentity);

  ws.on('close', () => removeSocket(normalizedIdentity.userId, ws));
  ws.on('error', () => removeSocket(normalizedIdentity.userId, ws));
};

const pushToUser = (userId, payload, tenantId, companyId) => {
  // Do not emit cross-workspace user notifications when the caller cannot
  // provide the same verified identity tuple used at socket registration.
  if (!tenantId || !companyId) return;
  const sockets = clients.get(userId);
  if (!sockets) return;
  const msg = JSON.stringify(payload);
  sockets.forEach((ws) => {
    const identity = socketIdentity.get(ws);
    if (identity?.tenantId !== tenantId || identity?.companyId !== companyId) return;
    try { if (ws.readyState === 1) ws.send(msg); } catch (_) {}
  });
};

const pushToCompany = (tenantId, companyId, payload) => {
  // Missing tenant context must fail closed, never become a global broadcast.
  if (!tenantId || !companyId) return;
  const msg = JSON.stringify({ ...payload, _broadcast: true });
  clients.forEach((sockets) => {
    sockets.forEach((ws) => {
      const identity = socketIdentity.get(ws);
      if (identity?.tenantId !== tenantId || identity?.companyId !== companyId) return;
      try { if (ws.readyState === 1) ws.send(msg); } catch (_) {}
    });
  });
};

const create = async (db, companyId, { userIds, type, title, body, link, priority = 'normal' }, tenantId = null) => {
  if (!companyId) throw new Error('COMPANY_CONTEXT_REQUIRED');
  const targetIds = [...new Set(userIds || [])];
  if (targetIds.length) {
    const companyUsers = await db.users.findMany({
      where: { id: { in: targetIds }, company_id: companyId, is_active: true, deleted_at: null },
      select: { id: true },
    });
    if (companyUsers.length !== targetIds.length) throw new Error('FOREIGN_AUDIENCE');
  }
  const announcement = await db.announcements.create({
    data: {
      company_id: companyId,
      title,
      body,
      type,
      priority,
      audience_type: userIds?.length ? 'specific' : 'all',
      audience_ids: JSON.stringify(userIds || []),
      notify_inapp: true,
    },
  });

  const targets = userIds?.length ? userIds : [];
  const wsPayload = {
    id: announcement.id,
    type,
    title,
    body,
    link,
    priority,
    created_at: announcement.created_at,
  };

  if (targets.length) {
    targets.forEach((uid) => pushToUser(uid, wsPayload, tenantId, companyId));
  } else {
    pushToCompany(tenantId, companyId, wsPayload);
  }

  return announcement;
};

const list = async (db, companyId, userId, query = {}) => {
  if (!companyId || !userId) throw new Error('COMPANY_CONTEXT_REQUIRED');
  const { limit = 20, cursor } = query;
  const take = Math.min(parseInt(limit, 10) || 20, 50);

  // audience_ids is stored as JSON text. Use JSON array containment rather
  // than substring matching so one user's ID cannot match another user's ID.
  const items = await db.$queryRaw`
    SELECT
      a.id,
      a.title,
      a.body,
      a.type,
      a.priority,
      a.is_pinned,
      a.created_at,
      EXISTS (
        SELECT 1 FROM announcement_reads ar
        WHERE ar.announcement_id = a.id AND ar.user_id = ${userId}
      ) AS is_read,
      (
        SELECT ar.read_at FROM announcement_reads ar
        WHERE ar.announcement_id = a.id AND ar.user_id = ${userId}
        LIMIT 1
      ) AS read_at
    FROM announcements a
    WHERE a.company_id = ${companyId}
      AND a.deleted_at IS NULL
      AND a.notify_inapp = TRUE
      AND (
        a.audience_type = 'all'
        OR (
          a.audience_type = 'specific'
          AND a.audience_ids::jsonb @> jsonb_build_array(${userId}::text)
        )
      )
      AND (
        ${cursor || null}::text IS NULL
        OR (a.created_at, a.id) < (
          SELECT c.created_at, c.id
          FROM announcements c
          WHERE c.id = ${cursor || null}
            AND c.company_id = ${companyId}
            AND c.deleted_at IS NULL
        )
      )
    ORDER BY a.created_at DESC, a.id DESC
    LIMIT ${take + 1}
  `;

  const hasMore = items.length > take;
  const data = items.slice(0, take);
  return {
    data,
    pagination: {
      hasMore,
      nextCursor: hasMore ? data[data.length - 1]?.id : null,
      count: data.length,
    },
  };
};

const unreadCount = async (db, companyId, userId) => {
  if (!companyId || !userId) throw new Error('COMPANY_CONTEXT_REQUIRED');
  const rows = await db.$queryRaw`
    SELECT COUNT(*)::int AS count
    FROM announcements a
    WHERE a.company_id = ${companyId}
      AND a.deleted_at IS NULL
      AND a.notify_inapp = TRUE
      AND NOT EXISTS (
        SELECT 1 FROM announcement_reads ar
        WHERE ar.announcement_id = a.id AND ar.user_id = ${userId}
      )
      AND (
        a.audience_type = 'all'
        OR (
          a.audience_type = 'specific'
          AND a.audience_ids::jsonb @> jsonb_build_array(${userId}::text)
        )
      )
  `;
  return { count: rows[0]?.count || 0 };
};

const markRead = async (db, notificationId, userId, companyId) => {
  if (!companyId) throw new Error('COMPANY_CONTEXT_REQUIRED');
  await assertActiveCompanyUser(db, companyId, userId);
  const announcement = await db.announcements.findFirst({
    where: { id: notificationId, company_id: companyId, notify_inapp: true, deleted_at: null },
    select: { id: true, audience_type: true, audience_ids: true },
  });
  if (!announcement) throw new Error('NOT_FOUND');

  // A company match alone is insufficient: specific-audience announcements
  // must not be marked read by another employee in the same company.
  if (announcement.audience_type !== 'all') {
    let audienceIds;
    try {
      audienceIds = JSON.parse(announcement.audience_ids || '[]');
    } catch {
      throw new Error('NOT_FOUND');
    }
    if (announcement.audience_type !== 'specific'
      || !Array.isArray(audienceIds)
      || !audienceIds.includes(userId)) {
      throw new Error('NOT_FOUND');
    }
  }

  await db.announcement_reads.upsert({
    where: { announcement_id_user_id: { announcement_id: notificationId, user_id: userId } },
    create: { announcement_id: notificationId, user_id: userId },
    update: { read_at: new Date() },
  });
  return { success: true };
};

const markAllRead = async (db, companyId, userId) => {
  if (!companyId || !userId) throw new Error('COMPANY_CONTEXT_REQUIRED');
  await assertActiveCompanyUser(db, companyId, userId);
  const unread = await db.$queryRaw`
    SELECT a.id
    FROM announcements a
    WHERE a.company_id = ${companyId}
      AND a.deleted_at IS NULL
      AND a.notify_inapp = TRUE
      AND (
        a.audience_type = 'all'
        OR (
          a.audience_type = 'specific'
          AND a.audience_ids::jsonb @> jsonb_build_array(${userId}::text)
        )
      )
      AND NOT EXISTS (
        SELECT 1 FROM announcement_reads ar
        WHERE ar.announcement_id = a.id AND ar.user_id = ${userId}
      )
  `;

  if (unread.length) {
    await db.announcement_reads.createMany({
      data: unread.map((n) => ({ announcement_id: n.id, user_id: userId })),
      skipDuplicates: true,
    });
  }

  return { marked: unread.length };
};

module.exports = {
  register,
  pushToUser,
  pushToCompany,
  create,
  list,
  unreadCount,
  markRead,
  markAllRead,
};
