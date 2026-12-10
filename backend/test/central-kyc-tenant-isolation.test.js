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


test('Aadhaar identifiers use tenant-scoped versioned HMAC and never fall back to plain SHA-256', () => {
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

test('Aadhaar HMAC fails closed when the dedicated secret is absent', () => {
  const previous = process.env.AADHAAR_HMAC_KEY;
  delete process.env.AADHAAR_HMAC_KEY;
  try {
    assert.throws(() => hashAadhaar('123456789012', 'tenant-a'), /AADHAAR_HMAC_KEY/);
  } finally {
    if (previous !== undefined) process.env.AADHAAR_HMAC_KEY = previous;
  }
});

test('Aadhaar identifier uses versioned tenant-scoped HMAC and fails closed without a key', () => {
  const { hashAadhaar, legacyHashAadhaar } = require('../shared/utils/centralDb');
  const previousKey = process.env.AADHAAR_HMAC_KEY;
  try {
    delete process.env.AADHAAR_HMAC_KEY;
    assert.throws(() => hashAadhaar('123456789012', 'tenant-1'), /AADHAAR_HMAC_KEY/);
    process.env.AADHAAR_HMAC_KEY = 'test-only-hmac-secret-that-is-at-least-32-bytes';
    const tenantOne = hashAadhaar('123456789012', 'tenant-1');
    const tenantOneAgain = hashAadhaar('1234 5678 9012', 'tenant-1');
    const tenantTwo = hashAadhaar('123456789012', 'tenant-2');
    assert.match(tenantOne, /^v2:[a-f0-9]{64}$/);
    assert.equal(tenantOne, tenantOneAgain);
    assert.notEqual(tenantOne, tenantTwo);
    assert.equal(legacyHashAadhaar('123456789012').length, 64);
    assert.notEqual(tenantOne, legacyHashAadhaar('123456789012'));
  } finally {
    if (previousKey === undefined) delete process.env.AADHAAR_HMAC_KEY;
    else process.env.AADHAAR_HMAC_KEY = previousKey;
  }
});
