'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { buildOtpIdentifier, buildOtpScope } = require('../shared/utils/otpIdentity');

const root = path.join(__dirname, '..');
const service = fs.readFileSync(path.join(root, 'modules/auth/auth.service.js'), 'utf8');
const routes = fs.readFileSync(path.join(root, 'modules/auth/auth.routes.js'), 'utf8');
const schema = fs.readFileSync(path.join(root, 'prisma/schema.prisma'), 'utf8');
const migration = fs.readFileSync(path.join(root, 'db-migrations/operational/20270101070000_otp_store_tenant_company_integrity.sql'), 'utf8');

test('OTP identifier is normalized and namespaced by tenant and operational company', () => {
  assert.equal(buildOtpIdentifier('TENANT-A', 'COMPANY-A', ' Person@Example.COM '), 'tenant:tenant-a:company:company-a:email:person@example.com');
});

test('OTP scope exposes normalized tenant and company ownership columns', () => {
  assert.deepEqual(buildOtpScope('TENANT-A', 'COMPANY-A', ' Person@Example.COM '), {
    tenant_id: 'tenant-a', company_id: 'company-a',
    identifier: 'tenant:tenant-a:company:company-a:email:person@example.com',
  });
});

test('the same email is isolated across tenant and company contexts', () => {
  const a = buildOtpScope('tenant-a', 'company-a', 'person@example.com');
  const b = buildOtpScope('tenant-b', 'company-a', 'person@example.com');
  const c = buildOtpScope('tenant-a', 'company-b', 'person@example.com');
  assert.notEqual(a.identifier, b.identifier);
  assert.notEqual(a.identifier, c.identifier);
  assert.notEqual(a.tenant_id, b.tenant_id);
  assert.notEqual(a.company_id, c.company_id);
});

test('OTP identity fails closed when tenant, company or email context is missing', () => {
  assert.throws(() => buildOtpIdentifier(null, 'company-a', 'person@example.com'), /tenant context is required/);
  assert.throws(() => buildOtpIdentifier('tenant-a', null, 'person@example.com'), /company context is required/);
  assert.throws(() => buildOtpIdentifier('tenant-a', 'company-a', ' '), /email is required/);
});

test('OTP create and verify paths use explicit tenant/company predicates', () => {
  const sendStart = service.indexOf('async sendOtp(');
  const verifyStart = service.indexOf('async verifyOtp(');
  const loginStart = service.indexOf('async resolveUserIdentity(');
  const send = service.slice(sendStart, verifyStart);
  const verify = service.slice(verifyStart, loginStart);
  assert.match(send, /buildOtpScope\(tenantId, companyId, email\)/);
  assert.match(send, /where: \{ tenant_id, company_id, identifier, purpose \}/);
  assert.match(send, /tenant_id,\s+company_id,\s+identifier,/);
  assert.match(verify, /buildOtpScope\(tenantId, companyId, email\)/);
  assert.match(verify, /tenant_id,\s+company_id,\s+identifier,\s+purpose,/);
  assert.match(verify, /attempts: \{ lt: 5 \}/);
  assert.match(verify, /otp_hash: otpHash,/);
});

test('OTP verification route passes resolved tenant and company IDs', () => {
  assert.match(routes, /authService\.verifyOtp\(activeDb, tenantId, companyId, normalizedEmail, otp, purpose\)/);
});

test('OTP schema enforces direct company ownership and indexed tenant scope', () => {
  const start = schema.indexOf('model otp_store {');
  const end = schema.indexOf('\n}', start);
  const model = schema.slice(start, end);
  assert.match(model, /tenant_id\s+String/);
  assert.match(model, /company_id\s+String/);
  assert.match(model, /company companies @relation/);
  assert.match(model, /@@index\(\[tenant_id, company_id, identifier, purpose\]/);
});

test('OTP migration validates legacy namespaces and fails closed on orphaned companies', () => {
  assert.match(migration, /regexp_match\(/);
  assert.match(migration, /manual review is required/);
  assert.match(migration, /pre-existing tenant\/company columns that conflict/);
  assert.match(migration, /LEFT JOIN companies c ON c\.id = o\.company_id/);
  assert.match(migration, /otp_store_company_fk/);
  assert.match(migration, /otp_store_tenant_company_identifier_ck/);
  assert.match(migration, /ALTER COLUMN tenant_id SET NOT NULL/);
  assert.match(migration, /ALTER COLUMN company_id SET NOT NULL/);
});

test('OTP request context rejects a conflicting caller-selected tenant', () => {
  const start = routes.indexOf('async function getActiveContext');
  const end = routes.indexOf("router.post('/send-otp'", start);
  const resolver = routes.slice(start, end);
  assert.match(resolver, /requestTenantId !== resolvedTenantId/);
  assert.match(resolver, /const selectedTenantId = req\.body\?\.tenantId \|\| null/);
});
