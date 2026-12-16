'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

// The helper module constructs a Prisma client at import time. Supply a valid
// placeholder URL so these pure argument-validation tests do not require a
// configured Central database or open a network connection.
process.env.CENTRAL_DATABASE_URL ||= 'postgresql://test:test@127.0.0.1:5432/hrms_test';

const {
  findKycByHash,
  findKycByAadhaar,
  findKycById,
  createKycRecord,
  upsertKycRecord,
  linkKycToEmployee,
  hashAadhaar,
  legacyHashAadhaar,
} = require('../shared/utils/centralDb');

test('KYC lookup and mutation APIs reject missing Central tenant identity', async () => {
  await assert.rejects(findKycByHash(null, 'aadhaar-hash'), /Central tenant ID is required/);
  await assert.rejects(findKycById(null, 'record-id'), /Central tenant ID is required/);
  await assert.rejects(createKycRecord(null, {}), /Central tenant ID is required/);
  await assert.rejects(upsertKycRecord(null, 'aadhaar-hash', {}), /Central tenant ID is required/);
  await assert.rejects(linkKycToEmployee(null, 'record-id', 'employee-id'), /Central tenant ID is required/);
});


test('Aadhaar identifiers use versioned tenant-scoped HMAC and never fall back to plain SHA-256', () => {
  const previous = process.env.AADHAAR_HMAC_KEY;
  process.env.AADHAAR_HMAC_KEY = 'test-only-aadhaar-hmac-key-32-bytes-minimum';
  try {
    const a = hashAadhaar('1234 5678 9012', 'tenant-a');
    const b = hashAadhaar('123456789012', 'tenant-a');
    const otherTenant = hashAadhaar('123456789012', 'tenant-b');
    assert.match(a, /^v2:[a-f0-9]{64}$/);
    assert.equal(a, b);
    assert.notEqual(a, otherTenant);
    assert.notEqual(a, legacyHashAadhaar('123456789012'));
    assert.equal(legacyHashAadhaar('123456789012').length, 64);
  } finally {
    if (previous === undefined) delete process.env.AADHAAR_HMAC_KEY;
    else process.env.AADHAAR_HMAC_KEY = previous;
  }
});

test('Aadhaar HMAC fails closed when the dedicated secret or tenant identity is absent', () => {
  const previous = process.env.AADHAAR_HMAC_KEY;
  delete process.env.AADHAAR_HMAC_KEY;
  try {
    assert.throws(() => hashAadhaar('123456789012', 'tenant-a'), /AADHAAR_HMAC_KEY/);
    process.env.AADHAAR_HMAC_KEY = 'test-only-aadhaar-hmac-key-32-bytes-minimum';
    assert.throws(() => hashAadhaar('123456789012'), /Tenant identity is required/);
    assert.throws(() => hashAadhaar('123', 'tenant-a'), /12-digit Aadhaar/);
  } finally {
    if (previous === undefined) delete process.env.AADHAAR_HMAC_KEY;
    else process.env.AADHAAR_HMAC_KEY = previous;
  }
});

test('legacy SHA-256 KYC lookup has an explicit tenant-scoped HMAC upgrade path', () => {
  assert.equal(typeof findKycByAadhaar, 'function');
  const source = require('node:fs').readFileSync(require('node:path').join(__dirname, '../shared/utils/centralDb.js'), 'utf8');
  assert.ok(source.includes('const oldHash = legacyHashAadhaar(plainAadhaar);'));
  assert.ok(source.includes('A versioned tenant-scoped Aadhaar HMAC is required.'));
  assert.ok(source.includes('findKycByAadhaar'));
  assert.ok(source.includes('SET aadhaar_hash = ${currentHash}'));
});
