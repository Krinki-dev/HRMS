'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const { Client } = require('pg');

const CENTRAL_URL = process.env.AUTH_TEST_CENTRAL_DATABASE_URL;
const TENANT_URL = process.env.DEV_TENANT_DATABASE_URL;

test('failed provisioning administrator can recover once with a short-lived email token', {
  skip: (!CENTRAL_URL || !TENANT_URL) && 'Disposable Central and tenant PostgreSQL URLs are required',
}, async (t) => {
  process.env.CENTRAL_DATABASE_URL = CENTRAL_URL;
  process.env.CLOUD_TENANT_DATABASE_URL = TENANT_URL;
  process.env.NODE_ENV = 'test';

  const express = require('express');
  const { PrismaClient } = require('@prisma/client');
  const emailService = require('../shared/utils/emailService');
  const platformRoutes = require('../modules/platform/platform.routes');

  const centralUrl = new URL(CENTRAL_URL);
  centralUrl.searchParams.delete('schema');
  const central = new Client({ connectionString: centralUrl.toString() });
  const tenantDb = new PrismaClient({ datasources: { db: { url: TENANT_URL } } });
  await central.connect();
  await tenantDb.$connect();

  const tenantId = crypto.randomUUID();
  const companyId = crypto.randomUUID();
  const roleId = crypto.randomUUID();
  const userId = crypto.randomUUID();
  const suffix = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  const subdomain = `recovery-${suffix}`;
  const email = `recovery-admin-${suffix}@example.test`;
  const originalSend = emailService.sendPasswordReset;
  let recoveryLink = null;
  emailService.sendPasswordReset = async (_db, _companyId, payload) => {
    recoveryLink = payload.resetLink;
    assert.equal(payload.expiryMinutes, 20);
    return { success: true };
  };

  const app = express();
  // Use separate test client IPs for the two rate-limited recovery endpoints.
  app.set('trust proxy', 'loopback');
  app.use(express.json());
  app.use('/platform', platformRoutes);
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/platform/admin-bootstrap`;

  t.after(async () => {
    emailService.sendPasswordReset = originalSend;
    await new Promise((resolve) => server.close(resolve));
    try {
      await central.query('DELETE FROM public.tenants WHERE id = $1::uuid', [tenantId]);
      await tenantDb.users.deleteMany({ where: { id: userId } });
      await tenantDb.roles.deleteMany({ where: { id: roleId } });
      await tenantDb.companies.deleteMany({ where: { id: companyId } });
    } finally {
      await tenantDb.$disconnect();
      await central.end();
    }
  });

  await central.query(
    `INSERT INTO public.tenants
      (id, operational_company_id, name, subdomain, admin_name, admin_email,
       db_mode, schema_name, storage_tier, storage_status, storage_error_code, is_active, is_setup_complete)
     VALUES ($1::uuid, $2::uuid, $3, $4, 'Recovery Admin', $5,
             'cloud', 'public', 'shared', 'failed', 'TENANT_SEED_FAILED', false, false)`,
    [tenantId, companyId, `Recovery Tenant ${suffix}`, subdomain, email]
  );

  await tenantDb.$executeRaw`
    INSERT INTO companies (id, name, email, is_active, created_at, updated_at)
    VALUES (${companyId}::uuid, ${'Recovery Company ' + suffix}, ${email}, true, NOW(), NOW())
  `;
  await tenantDb.$executeRaw`
    INSERT INTO roles (id, company_id, name, description, permissions, is_system, created_at, updated_at)
    VALUES (${roleId}::uuid, ${companyId}::uuid, 'Super Admin', 'Full access', '{}', true, NOW(), NOW())
  `;
  const initialHash = await bcrypt.hash('Initial-Password-123!', 12);
  await tenantDb.$executeRaw`
    INSERT INTO users (id, company_id, role_id, email, password_hash, is_active, is_first_login, created_at, updated_at)
    VALUES (${userId}::uuid, ${companyId}::uuid, ${roleId}::uuid, ${email}, ${initialHash}, true, true, NOW(), NOW())
  `;
  await central.query(
    `INSERT INTO public.central_user_index
      (id, email, subdomain, company_id, user_id, is_platform_admin, is_active, created_at, updated_at)
     VALUES (gen_random_uuid(), $1, $2, $3::uuid, $4::uuid, false, false, NOW(), NOW())`,
    [email, subdomain, tenantId, userId]
  );

  // A stale lease token blocks recovery even if its expiry timestamp is absent.
  await central.query(
    'UPDATE public.tenants SET storage_lease_token = $2::uuid, storage_lease_expires_at = NULL WHERE id = $1::uuid',
    [tenantId, crypto.randomUUID()]
  );
  const leasedRequest = await fetch(`${base}/request`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.10' },
    body: JSON.stringify({ email, subdomain }),
  });
  assert.equal(leasedRequest.status, 200);
  assert.equal(recoveryLink, null, 'a tenant with any lease token must not receive a recovery link');
  const noLeaseTokens = await central.query(
    'SELECT COUNT(*)::int AS count FROM public.platform_admin_bootstrap_tokens WHERE tenant_id = $1::uuid',
    [tenantId]
  );
  assert.equal(noLeaseTokens.rows[0].count, 0);
  await central.query(
    'UPDATE public.tenants SET storage_lease_token = NULL WHERE id = $1::uuid',
    [tenantId]
  );

  // Simulate SMTP failure after token persistence. The endpoint stays generic,
  // but the undelivered token must be revoked in Central PostgreSQL.
  emailService.sendPasswordReset = async (_db, _companyId, payload) => {
    recoveryLink = payload.resetLink;
    assert.equal(payload.expiryMinutes, 20);
    throw new Error('Simulated SMTP outage');
  };
  const failedDelivery = await fetch(`${base}/request`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.10' },
    body: JSON.stringify({ email, subdomain }),
  });
  assert.equal(failedDelivery.status, 200);
  const undeliveredToken = new URL(recoveryLink).searchParams.get('token');
  const undeliveredDigest = crypto.createHash('sha256').update(undeliveredToken).digest('hex');
  const revokedRows = await central.query(
    'SELECT consumed_at FROM public.platform_admin_bootstrap_tokens WHERE token_hash = $1',
    [undeliveredDigest]
  );
  assert.equal(revokedRows.rows.length, 1);
  assert.ok(revokedRows.rows[0].consumed_at, 'SMTP failure must revoke the undelivered token');

  emailService.sendPasswordReset = async (_db, _companyId, payload) => {
    recoveryLink = payload.resetLink;
    assert.equal(payload.expiryMinutes, 20);
    return { success: true };
  };
  const requested = await fetch(`${base}/request`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.10' },
    body: JSON.stringify({ email, subdomain }),
  });
  assert.equal(requested.status, 200);
  assert.ok(recoveryLink);
  const expiredToken = new URL(recoveryLink).searchParams.get('token');
  const expiredDigest = crypto.createHash('sha256').update(expiredToken).digest('hex');
  await central.query(
    'UPDATE public.platform_admin_bootstrap_tokens SET expires_at = NOW() - INTERVAL \'1 minute\' WHERE token_hash = $1',
    [expiredDigest]
  );

  const expiredCompletion = await fetch(`${base}/complete`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.11' },
    body: JSON.stringify({ token: expiredToken, password: 'New-Recovered-Password-2026!' }),
  });
  assert.equal(expiredCompletion.status, 400);
  const stillInactive = await central.query(
    'SELECT is_active, storage_status FROM public.tenants WHERE id = $1::uuid',
    [tenantId]
  );
  assert.deepEqual(stillInactive.rows[0], { is_active: false, storage_status: 'failed' });

  recoveryLink = null;
  const requestedAgain = await fetch(`${base}/request`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.10' },
    body: JSON.stringify({ email, subdomain }),
  });
  assert.equal(requestedAgain.status, 200);
  const firstIssuedToken = new URL(recoveryLink).searchParams.get('token');
  assert.ok(firstIssuedToken);

  // A later request revokes the earlier pending link; only one digest remains pending.
  const firstIssuedDigest = crypto.createHash('sha256').update(firstIssuedToken).digest('hex');
  const secondRequest = await fetch(`${base}/request`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.10' },
    body: JSON.stringify({ email, subdomain }),
  });
  assert.equal(secondRequest.status, 200);
  const token = new URL(recoveryLink).searchParams.get('token');
  assert.ok(token);
  assert.notEqual(token, firstIssuedToken);
  const firstTokenState = await central.query(
    'SELECT consumed_at FROM public.platform_admin_bootstrap_tokens WHERE token_hash = $1',
    [firstIssuedDigest]
  );
  assert.ok(firstTokenState.rows[0].consumed_at, 'A newer recovery request must revoke the previous link');
  const pendingTokens = await central.query(
    'SELECT COUNT(*)::int AS count FROM public.platform_admin_bootstrap_tokens WHERE tenant_id = $1::uuid AND consumed_at IS NULL',
    [tenantId]
  );
  assert.equal(pendingTokens.rows[0].count, 1);

  // Completion must also re-check the lease, not just the request endpoint.
  await central.query(
    'UPDATE public.tenants SET storage_lease_token = $2::uuid, storage_lease_expires_at = NULL WHERE id = $1::uuid',
    [tenantId, crypto.randomUUID()]
  );
  const blockedCompletion = await fetch(`${base}/complete`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.11' },
    body: JSON.stringify({ token, password: 'New-Recovered-Password-2026!' }),
  });
  assert.equal(blockedCompletion.status, 400);
  const blockedTenant = await central.query(
    'SELECT is_active, storage_status FROM public.tenants WHERE id = $1::uuid',
    [tenantId]
  );
  assert.deepEqual(blockedTenant.rows[0], { is_active: false, storage_status: 'failed' });
  await central.query(
    'UPDATE public.tenants SET storage_lease_token = NULL WHERE id = $1::uuid',
    [tenantId]
  );

  const newPassword = 'New-Recovered-Password-2026!';
  const completed = await fetch(`${base}/complete`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.11' },
    body: JSON.stringify({ token, password: newPassword }),
  });
  assert.equal(completed.status, 200, JSON.stringify(await completed.clone().json()));
  const updatedUser = await tenantDb.users.findUnique({ where: { id: userId } });
  assert.equal(await bcrypt.compare(newPassword, updatedUser.password_hash), true);
  assert.equal(updatedUser.token_version, 1, 'bootstrap password recovery must revoke prior refresh/access sessions');
  const tenantRows = await central.query(
    'SELECT is_active, storage_status, is_setup_complete FROM public.tenants WHERE id = $1::uuid',
    [tenantId]
  );
  assert.deepEqual(tenantRows.rows[0], { is_active: true, storage_status: 'ready', is_setup_complete: true });

  const consumedDigest = crypto.createHash('sha256').update(token).digest('hex');
  const consumedRows = await central.query(
    'SELECT consumed_at FROM public.platform_admin_bootstrap_tokens WHERE token_hash = $1',
    [consumedDigest]
  );
  assert.equal(consumedRows.rows.length, 1);
  assert.ok(consumedRows.rows[0].consumed_at, 'Successful completion must consume the token');
});
