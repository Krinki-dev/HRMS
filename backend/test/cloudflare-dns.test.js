'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { getTenantZoneId, ensureCloudflareTxtChallenge } = require('../modules/platform/cloudflareDns.service');

const tenantId = '11111111-1111-4111-8111-111111111111';
const zoneId = 'a'.repeat(32);
const env = {
  CLOUDFLARE_API_TOKEN: 'test-token-not-a-real-credential',
  CLOUDFLARE_TENANT_ZONE_IDS_JSON: JSON.stringify({ [tenantId]: zoneId }),
};

function response(result, ok = true) {
  return { ok, json: async () => ({ success: ok, result }) };
}

test('Cloudflare zone mapping requires an explicit valid tenant zone ID', () => {
  assert.equal(getTenantZoneId(tenantId, env), zoneId);
  assert.throws(() => getTenantZoneId('22222222-2222-4222-8222-222222222222', env), /CLOUDFLARE_TENANT_ZONE_NOT_CONFIGURED/);
  assert.throws(() => getTenantZoneId(tenantId, { ...env, CLOUDFLARE_TENANT_ZONE_IDS_JSON: '{' }), /CLOUDFLARE_TENANT_ZONE_MAP_INVALID/);
});

test('Cloudflare TXT challenge creates a record only in the mapped zone', async () => {
  const originalFetch = global.fetch;
  const calls = [];
  global.fetch = async (url, options = {}) => {
    calls.push({ url: String(url), options });
    if (String(url).endsWith('/zones/' + zoneId)) return response({ name: 'example.com' });
    if (String(url).includes('/dns_records?')) return response([]);
    if (String(url).endsWith('/dns_records')) return response({ id: 'record-1' });
    throw new Error('unexpected request');
  };
  try {
    const result = await ensureCloudflareTxtChallenge({
      tenantId, domain: 'hr.example.com',
      recordName: '_hrms-verification.hr.example.com',
      recordValue: 'hrms-domain-verification=abc123',
      env,
    });
    assert.equal(result.created, true);
    assert.equal(result.recordId, 'record-1');
    assert.equal(calls.length, 3);
    assert.equal(JSON.parse(calls[2].options.body).type, 'TXT');
    assert.equal(JSON.parse(calls[2].options.body).proxied, false);
  } finally {
    global.fetch = originalFetch;
  }
});

test('Cloudflare TXT challenge reuses an exact existing record without mutation', async () => {
  const originalFetch = global.fetch;
  let postCount = 0;
  global.fetch = async (url, options = {}) => {
    if (String(url).endsWith('/zones/' + zoneId)) return response({ name: 'example.com' });
    if (String(url).includes('/dns_records?')) return response([{
      id: 'existing-record', type: 'TXT', name: '_hrms-verification.hr.example.com',
      content: 'hrms-domain-verification=abc123',
    }]);
    if (options.method === 'POST') postCount += 1;
    throw new Error('unexpected mutation');
  };
  try {
    const result = await ensureCloudflareTxtChallenge({
      tenantId, domain: 'hr.example.com',
      recordName: '_hrms-verification.hr.example.com',
      recordValue: 'hrms-domain-verification=abc123',
      env,
    });
    assert.equal(result.created, false);
    assert.equal(result.recordId, 'existing-record');
    assert.equal(postCount, 0);
  } finally {
    global.fetch = originalFetch;
  }
});

test('Cloudflare zone mismatch is rejected before DNS record mutation', async () => {
  const originalFetch = global.fetch;
  let calls = 0;
  global.fetch = async () => { calls += 1; return response({ name: 'other.example' }); };
  try {
    await assert.rejects(() => ensureCloudflareTxtChallenge({
      tenantId, domain: 'hr.example.com',
      recordName: '_hrms-verification.hr.example.com',
      recordValue: 'hrms-domain-verification=abc123',
      env,
    }), /CLOUDFLARE_ZONE_DOMAIN_MISMATCH/);
    assert.equal(calls, 1);
  } finally {
    global.fetch = originalFetch;
  }
});
