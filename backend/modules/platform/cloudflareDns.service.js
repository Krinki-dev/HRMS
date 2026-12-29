'use strict';

const DOMAIN_RE = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;

function getTenantZoneId(tenantId, env = process.env) {
  const raw = String(env.CLOUDFLARE_TENANT_ZONE_IDS_JSON || '').trim();
  if (!raw) throw new Error('CLOUDFLARE_TENANT_ZONE_MAP_REQUIRED');
  let map;
  try { map = JSON.parse(raw); } catch { throw new Error('CLOUDFLARE_TENANT_ZONE_MAP_INVALID'); }
  if (!map || typeof map !== 'object' || Array.isArray(map)) throw new Error('CLOUDFLARE_TENANT_ZONE_MAP_INVALID');
  const zoneId = String(map[String(tenantId)] || '').trim();
  if (!/^[a-f0-9]{32}$/i.test(zoneId)) throw new Error('CLOUDFLARE_TENANT_ZONE_NOT_CONFIGURED');
  return zoneId;
}

async function cloudflareRequest(path, options = {}, env = process.env) {
  const token = String(env.CLOUDFLARE_API_TOKEN || '').trim();
  if (!token || token.includes('REPLACE_WITH') || token.includes('REPLACE_ME')) throw new Error('CLOUDFLARE_API_TOKEN_REQUIRED');
  const response = await fetch('https://api.cloudflare.com/client/v4' + path, {
    ...options,
    headers: {
      Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    signal: AbortSignal.timeout(10000),
  });
  let payload;
  try { payload = await response.json(); } catch { throw new Error('CLOUDFLARE_RESPONSE_INVALID'); }
  if (!response.ok || payload?.success !== true) {
    const code = payload?.errors?.[0]?.code;
    throw new Error(Number.isInteger(code) ? 'CLOUDFLARE_API_ERROR_' + code : 'CLOUDFLARE_API_REQUEST_FAILED');
  }
  return payload.result;
}

async function ensureCloudflareTxtChallenge({ tenantId, domain, recordName, recordValue, env = process.env }) {
  const normalizedDomain = String(domain || '').trim().toLowerCase();
  const normalizedRecordName = String(recordName || '').trim().toLowerCase();
  const normalizedRecordValue = String(recordValue || '').trim();
  const txtRecordDomain = normalizedRecordName.startsWith('_hrms-verification.')
    ? normalizedRecordName.slice('_hrms-verification.'.length)
    : '';
  if (!DOMAIN_RE.test(normalizedDomain) || !DOMAIN_RE.test(txtRecordDomain)
    || txtRecordDomain !== normalizedDomain || !normalizedRecordValue) {
    throw new Error('CLOUDFLARE_DNS_CHALLENGE_INVALID');
  }
  const zoneId = getTenantZoneId(tenantId, env);
  const zone = await cloudflareRequest('/zones/' + encodeURIComponent(zoneId), { method: 'GET' }, env);
  const zoneName = String(zone?.name || '').toLowerCase();
  if (!DOMAIN_RE.test(zoneName) || !(normalizedDomain === zoneName || normalizedDomain.endsWith('.' + zoneName))
    || !(normalizedRecordName === zoneName || normalizedRecordName.endsWith('.' + zoneName))) {
    throw new Error('CLOUDFLARE_ZONE_DOMAIN_MISMATCH');
  }

  const query = '?type=TXT&name=' + encodeURIComponent(normalizedRecordName) + '&per_page=100';
  const existing = await cloudflareRequest('/zones/' + encodeURIComponent(zoneId) + '/dns_records' + query, { method: 'GET' }, env);
  const match = Array.isArray(existing) ? existing.find((record) => record.type === 'TXT' && record.name === normalizedRecordName && record.content === normalizedRecordValue) : null;
  let txtRecordId = match?.id || null;
  let txtCreated = false;
  if (!match) {
    const created = await cloudflareRequest('/zones/' + encodeURIComponent(zoneId) + '/dns_records', {
      method: 'POST',
      body: JSON.stringify({ type: 'TXT', name: normalizedRecordName, content: normalizedRecordValue, ttl: 3600, proxied: false }),
    }, env);
    txtRecordId = created.id;
    txtCreated = true;
  }

  // CNAME routing is optional and only created when the platform owner has
  // explicitly configured the canonical ingress target. Never overwrite a
  // customer's existing conflicting record.
  const cnameTarget = String(env.CUSTOM_DOMAIN_CNAME_TARGET || '').trim().toLowerCase().replace(/\.$/, '');
  let cname = null;
  if (cnameTarget) {
    if (!DOMAIN_RE.test(cnameTarget)) throw new Error('CLOUDFLARE_CNAME_TARGET_INVALID');
    const cnameQuery = '?name=' + encodeURIComponent(normalizedDomain) + '&per_page=100';
    const cnameRecords = await cloudflareRequest('/zones/' + encodeURIComponent(zoneId) + '/dns_records' + cnameQuery, { method: 'GET' }, env);
    const matching = Array.isArray(cnameRecords)
      ? cnameRecords.find((record) => record.type === 'CNAME' && record.name === normalizedDomain && String(record.content || '').toLowerCase().replace(/\.$/, '') === cnameTarget)
      : null;
    const conflicting = Array.isArray(cnameRecords)
      ? cnameRecords.find((record) => record.name === normalizedDomain && record.type !== 'CNAME')
      : null;
    if (conflicting) throw new Error('CLOUDFLARE_CNAME_CONFLICTING_RECORD');
    if (matching) cname = { recordId: matching.id, target: cnameTarget, created: false };
    else {
      const createdCname = await cloudflareRequest('/zones/' + encodeURIComponent(zoneId) + '/dns_records', {
        method: 'POST',
        body: JSON.stringify({ type: 'CNAME', name: normalizedDomain, content: cnameTarget, ttl: 3600, proxied: false }),
      }, env);
      cname = { recordId: createdCname.id, target: cnameTarget, created: true };
    }
  }
  return { provider: 'cloudflare', recordId: txtRecordId, recordName: normalizedRecordName, created: txtCreated, cname };
}

module.exports = { getTenantZoneId, ensureCloudflareTxtChallenge };
