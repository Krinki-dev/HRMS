'use strict';

const crypto = require('node:crypto');
const dns = require('node:dns').promises;

const verificationCache = new Map();

function buildDomainVerificationChallenge(tenantId, domain, env = process.env) {
  const secret = String(env.CUSTOM_DOMAIN_VERIFICATION_SECRET || (env.NODE_ENV === 'production' ? '' : env.ENCRYPTION_KEY) || '');
  const minimumSecretBytes = env.NODE_ENV === 'production' ? 32 : 16;
  if (Buffer.byteLength(secret, 'utf8') < minimumSecretBytes || secret.includes('REPLACE_WITH') || secret.includes('REPLACE_ME')) {
    throw new Error('DOMAIN_VERIFICATION_SECRET_REQUIRED');
  }
  const key = crypto.createHash('sha256').update(secret, 'utf8').digest();
  const value = crypto.createHmac('sha256', key)
    .update('hrms-domain-v1:' + String(tenantId) + ':' + String(domain).toLowerCase())
    .digest('hex');
  return {
    recordType: 'TXT',
    recordName: '_hrms-verification.' + String(domain).toLowerCase(),
    recordValue: 'hrms-domain-verification=' + value,
  };
}

async function verifyDomainTxtRecord(recordName, expectedValue, resolver = dns) {
  const records = await resolver.resolveTxt(recordName);
  const values = records.map((record) => record.join('').trim());
  const expected = Buffer.from(String(expectedValue), 'utf8');
  return values.some((value) => {
    const actual = Buffer.from(value, 'utf8');
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  });
}

async function verifyTenantDomainRequest({ tenantId, domain, secure, env = process.env, now = Date.now() }) {
  if (secure !== true) return false;
  let challenge;
  try {
    challenge = buildDomainVerificationChallenge(tenantId, domain, env);
  } catch {
    return false;
  }
  const cacheKey = String(tenantId) + ':' + String(domain).toLowerCase() + ':' + challenge.recordValue;
  const cached = verificationCache.get(cacheKey);
  if (cached && cached.expiresAt > now) return cached.verified;
  let verified = false;
  try {
    verified = await verifyDomainTxtRecord(challenge.recordName, challenge.recordValue);
  } catch {
    verified = false;
  }
  if (verificationCache.size >= 5000) verificationCache.delete(verificationCache.keys().next().value);
  verificationCache.set(cacheKey, { verified, expiresAt: now + 30_000 });
  return verified;
}

module.exports = { buildDomainVerificationChallenge, verifyDomainTxtRecord, verifyTenantDomainRequest };
