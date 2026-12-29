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

test('Cloudflare managed CNAME is created only for the configured platform target', async () => {
  const originalFetch = global.fetch;
  const calls = [];
  global.fetch = async (url, options = {}) => {
    calls.push({ url: String(url), options });
    if (String(url).endsWith('/zones/' + zoneId)) return response({ name: 'example.com' });
    if (String(url).includes('/dns_records?type=TXT')) return response([]);
    if (String(url).endsWith('/dns_records') && options.method === 'POST' && JSON.parse(options.body).type === 'TXT') {
      return response({ id: 'txt-record' });
    }
    if (String(url).includes('/dns_records?name=')) return response([]);
    if (String(url).endsWith('/dns_records') && options.method === 'POST' && JSON.parse(options.body).type === 'CNAME') {
      return response({ id: 'cname-record' });
    }
    throw new Error('unexpected request');
  };
  try {
    const result = await ensureCloudflareTxtChallenge({
      tenantId, domain: 'hr.example.com',
      recordName: '_hrms-verification.hr.example.com',
      recordValue: 'hrms-domain-verification=abc123',
      env: { ...env, CUSTOM_DOMAIN_CNAME_TARGET: 'app.syntern.in' },
    });
    assert.equal(result.cname.target, 'app.syntern.in');
    assert.equal(result.cname.created, true);
    const cnameBody = JSON.parse(calls[calls.length - 1].options.body);
    assert.equal(cnameBody.type, 'CNAME');
    assert.equal(cnameBody.name, 'hr.example.com');
    assert.equal(cnameBody.content, 'app.syntern.in');
    assert.equal(cnameBody.proxied, false);
  } finally {
    global.fetch = originalFetch;
  }
});

test('Cloudflare managed CNAME refuses to overwrite an existing A record', async () => {
  const originalFetch = global.fetch;
  global.fetch = async (url) => {
    if (String(url).endsWith('/zones/' + zoneId)) return response({ name: 'example.com' });
    if (String(url).includes('/dns_records?type=TXT')) return response([{
      id: 'existing-txt', type: 'TXT', name: '_hrms-verification.hr.example.com',
      content: 'hrms-domain-verification=abc123',
    }]);
    if (String(url).includes('/dns_records?name=')) return response([{
      id: 'existing-a', type: 'A', name: 'hr.example.com', content: '192.0.2.10',
    }]);
    throw new Error('unexpected request');
  };
  try {
    await assert.rejects(() => ensureCloudflareTxtChallenge({
      tenantId, domain: 'hr.example.com',
      recordName: '_hrms-verification.hr.example.com',
      recordValue: 'hrms-domain-verification=abc123',
      env: { ...env, CUSTOM_DOMAIN_CNAME_TARGET: 'app.syntern.in' },
    }), /CLOUDFLARE_CNAME_CONFLICTING_RECORD/);
  } finally {
    global.fetch = originalFetch;
  }
});

test('Cloudflare API refuses placeholder credentials before making a request', async () => {
  const originalFetch = global.fetch;
  let called = false;
  global.fetch = async () => { called = true; throw new Error('network must not be called'); };
  try {
    await assert.rejects(() => ensureCloudflareTxtChallenge({
      tenantId, domain: 'hr.example.com',
      recordName: '_hrms-verification.hr.example.com',
      recordValue: 'hrms-domain-verification=abc123',
      env: { ...env, CLOUDFLARE_API_TOKEN: 'REPLACE_WITH_CLOUDFLARE_API_TOKEN' },
    }), /CLOUDFLARE_API_TOKEN_REQUIRED/);
    assert.equal(called, false);
  } finally {
    global.fetch = originalFetch;
  }
});
