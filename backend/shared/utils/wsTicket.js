'use strict';

const crypto = require('crypto');
const IORedis = require('ioredis');

const TICKET_TTL_MS = 15_000;
const KEY_PREFIX = 'hrms:ws-ticket:';
let redis = null;

function getRedis() {
  const redisUrl = String(process.env.REDIS_URL || '').trim();
  if (!redisUrl) throw new Error('REDIS_URL is required for shared WebSocket ticket storage.');
  if (!redis) {
    redis = new IORedis(redisUrl, { maxRetriesPerRequest: null, enableReadyCheck: true });
  }
  return redis;
}

/**
 * One-time WebSocket ticket carrying authenticated immutable workspace identity.
 * Redis SET NX + Lua GET/DEL provides cross-process atomic one-time consumption.
 */
async function issueTicket({ userId, tenantId, companyId } = {}) {
  if (typeof userId !== 'string' || !userId.trim()) {
    throw new TypeError('userId is required to issue a WebSocket ticket.');
  }
  if (typeof tenantId !== 'string' || !tenantId.trim() ||
      typeof companyId !== 'string' || !companyId.trim()) {
    throw new TypeError('tenantId and companyId are required to issue a WebSocket ticket.');
  }

  const ticket = crypto.randomUUID();
  const value = JSON.stringify({ userId, tenantId, companyId });
  const stored = await getRedis().set(`${KEY_PREFIX}${ticket}`, value, 'PX', TICKET_TTL_MS, 'NX');
  if (stored !== 'OK') throw new Error('WS_TICKET_STORE_WRITE_FAILED');
  return ticket;
}

async function consumeTicket(ticket) {
  if (typeof ticket !== 'string' || !ticket.trim()) return null;
  const script = `
    local value = redis.call('GET', KEYS[1])
    if value then redis.call('DEL', KEYS[1]) end
    return value
  `;
  const raw = await getRedis().eval(script, 1, `${KEY_PREFIX}${ticket}`);
  if (!raw) return null;
  try {
    const record = JSON.parse(raw);
    if (!record?.userId || !record?.tenantId || !record?.companyId) return null;
    return {
      userId: record.userId,
      tenantId: record.tenantId,
      companyId: record.companyId,
    };
  } catch {
    return null;
  }
}

async function closeTicketStore() {
  const connection = redis;
  redis = null;
  if (connection) await connection.quit().catch(() => {});
}

module.exports = { issueTicket, consumeTicket, closeTicketStore };
