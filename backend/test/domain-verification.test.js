'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  buildDomainVerificationChallenge,
  verifyDomainTxtRecord,
} = require('../shared/utils/domainVerification');

test('domain verification challenge is tenant and domain bound', () => {
  const env = { NODE_ENV: 'production', CUSTOM_DOMAIN_VERIFICATION_SECRET: 'a'.repeat(48) };
  const a = buildDomainVerificationChallenge('tenant-a', 'hr.example.com', env);
  const same = buildDomainVerificationChallenge('tenant-a', 'hr.example.com', env);
  const otherTenant = buildDomainVerificationChallenge('tenant-b', 'hr.example.com', env);
  const otherDomain = buildDomainVerificationChallenge('tenant-a', 'payroll.example.com', env);
  assert.deepEqual(a, same);
  assert.notEqual(a.recordValue, otherTenant.recordValue);
  assert.notEqual(a.recordValue, otherDomain.recordValue);
  assert.equal(a.recordName, '_hrms-verification.hr.example.com');
});

test('production custom-domain verification rejects missing, short and placeholder secrets', () => {
  assert.throws(() => buildDomainVerificationChallenge('tenant-a', 'hr.example.com', { NODE_ENV: 'production' }), /DOMAIN_VERIFICATION_SECRET_REQUIRED/);
  assert.throws(() => buildDomainVerificationChallenge('tenant-a', 'hr.example.com', {
    NODE_ENV: 'production', CUSTOM_DOMAIN_VERIFICATION_SECRET: 'short',
  }), /DOMAIN_VERIFICATION_SECRET_REQUIRED/);
  assert.throws(() => buildDomainVerificationChallenge('tenant-a', 'hr.example.com', {
    NODE_ENV: 'production', CUSTOM_DOMAIN_VERIFICATION_SECRET: 'REPLACE_WITH_32_PLUS_RANDOM_BYTES',
  }), /DOMAIN_VERIFICATION_SECRET_REQUIRED/);
});

test('TXT resolver compares the complete expected record value', async () => {
  const resolver = {
    resolveTxt: async () => [
      ['unrelated-value'],
      ['hrms-domain-', 'verification=abc123'],
    ],
  };
  assert.equal(await verifyDomainTxtRecord('_hrms-verification.hr.example.com', 'hrms-domain-verification=abc123', resolver), true);
  assert.equal(await verifyDomainTxtRecord('_hrms-verification.hr.example.com', 'hrms-domain-verification=wrong', resolver), false);
});
