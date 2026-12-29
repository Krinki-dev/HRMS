'use strict';

const crypto = require('node:crypto');
const dns = require('node:dns').promises;

function buildDomainVerificationChallenge(tenantId, domain, env = process.env) {
  const secret = String(env.CUSTOM_DOMAIN_VERIFICATION_SECRET || env.ENCRYPTION_KEY || '');
  if (Buffer.byteLength(secret, 'utf8') < 32) throw new Error('DOMAIN_VERIFICATION_SECRET_REQUIRED');
  const value = crypto.createHmac('sha256', secret)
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
  const values = records.flat().map((value) => String(value).trim());
  const expected = Buffer.from(String(expectedValue), 'utf8');
  return values.some((value) => {
    const actual = Buffer.from(value, 'utf8');
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  });
}

module.exports = { buildDomainVerificationChallenge, verifyDomainTxtRecord };
