'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { Client } = require('pg');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('node:crypto');

const CENTRAL_URL = process.env.AUTH_TEST_CENTRAL_DATABASE_URL;
const TENANT_URL = process.env.DEV_TENANT_DATABASE_URL;

test('HTTP login, OTP verification, refresh rotation and logout work against disposable PostgreSQL', {
  skip: (!CENTRAL_URL || !TENANT_URL) && 'Disposable Central and tenant PostgreSQL URLs are required',
}, async (t) => {
  process.env.CENTRAL_DATABASE_URL = CENTRAL_URL;
  process.env.JWT_ACCESS_SECRET = 'http-auth-integration-access-secret-32';
  process.env.JWT_REFRESH_SECRET = 'http-auth-integration-refresh-secret-32';
  process.env.NODE_ENV = 'test';

  const { PrismaClient } = require('@prisma/client');
  const express = require('express');
  const cookieParser = require('cookie-parser');
  const emailService = require('../shared/utils/emailService');
  const eventNotifier = require('../modules/notifications/event-notifier.service');
  const authRoutes = require('../modules/auth/auth.routes');

  const centralConnection = new URL(CENTRAL_URL);
  centralConnection.searchParams.delete('schema');
  const central = new Client({ connectionString: centralConnection.toString() });
  const tenantDb = new PrismaClient({ datasources: { db: { url: TENANT_URL } } });
  await central.connect();
  await tenantDb.$connect();

  const tenantId = randomUUID();
  const companyId = randomUUID();
  const roleId = randomUUID();
  const userId = randomUUID();
  const email = `auth-e2e-${userId}@example.test`;
  const password = 'Disposable-E2E-password-123!';
  let capturedOtp = null;
  let otpMailCompanyId = null;
  const originalSendOtp = emailService.sendOTP;
  const originalNotifyLogin = eventNotifier.notifyLogin;
  eventNotifier.notifyLogin = async () => {};
  emailService.sendOTP = async (_db, company, payload) => {
    otpMailCompanyId = company;
    capturedOtp = payload.otp;
  };

  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use((req, _res, next) => {
    req.db = tenantDb;
    req.tenant = { id: tenantId, name: 'Disposable E2E Tenant' };
    next();
  });
  app.use('/auth', authRoutes);
  const server = app.listen(0);
  const baseUrl = `http://127.0.0.1:${server.address().port}/auth`;

  t.after(async () => {
    emailService.sendOTP = originalSendOtp;
    eventNotifier.notifyLogin = originalNotifyLogin;
    await new Promise((resolve) => server.close(resolve));
    try {
      await central.query('DELETE FROM public.central_user_index WHERE company_id = $1::uuid', [tenantId]);
      await central.query('DELETE FROM public.tenants WHERE id = $1::uuid', [tenantId]);
      await tenantDb.token_blacklist.deleteMany({ where: { user_id: userId } });
      await tenantDb.password_resets.deleteMany({ where: { user_id: userId } });
      await tenantDb.otp_store.deleteMany({ where: { identifier: { contains: email } } });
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
      (id, name, subdomain, plan, db_mode, schema_name, storage_tier, storage_status,
       is_active, is_setup_complete, created_at, updated_at)
     VALUES ($1::uuid, 'Disposable E2E Tenant', $2, 'trial', 'cloud', 'public',
             'shared', 'ready', true, true, NOW(), NOW())`,
    [tenantId, `e2e-${userId.slice(0, 8)}`]
  );

  await tenantDb.companies.create({
    data: { id: companyId, name: 'Disposable E2E Company', is_active: true },
  });
  await tenantDb.roles.create({
    data: { id: roleId, company_id: companyId, name: 'HR Admin', permissions: '{}', is_system: true },
  });
  await tenantDb.users.create({
    data: {
      id: userId,
      company_id: companyId,
      role_id: roleId,
      email,
      password_hash: await bcrypt.hash(password, 10),
      is_active: true,
      is_first_login: false,
    },
  });
  await central.query(
    `INSERT INTO public.central_user_index
      (email, subdomain, company_id, user_id, is_platform_admin, is_active, created_at, updated_at)
     VALUES ($1, $2, $3::uuid, $4::uuid, false, true, NOW(), NOW())`,
    [email, `e2e-${userId.slice(0, 8)}`, tenantId, userId]
  );

  const wrongCompanyResponse = await fetch(`${baseUrl}/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password, companyId: randomUUID() }),
  });
  assert.equal(wrongCompanyResponse.status, 401, 'a user cannot select another operational company');

  const wrongTenantResponse = await fetch(`${baseUrl}/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password, companyId, tenantId: randomUUID() }),
  });
  assert.equal(wrongTenantResponse.status, 401, 'a request body cannot rebind the authenticated tenant host');

  const loginResponse = await fetch(`${baseUrl}/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password, companyId }),
  });
  assert.equal(loginResponse.status, 200);
  const loginBody = await loginResponse.json();
  assert.equal(loginBody.success, true);
  assert.equal(loginBody.data.user.tenantId, tenantId);
  assert.equal(loginBody.data.user.id, userId);
  assert.ok(loginBody.data.accessToken);
  const firstCookie = loginResponse.headers.get('set-cookie')?.split(';')[0];
  assert.match(firstCookie || '', /^refreshToken=/);

  const refreshAttempts = await Promise.all([
    fetch(`${baseUrl}/refresh`, { method: 'POST', headers: { cookie: firstCookie } }),
    fetch(`${baseUrl}/refresh`, { method: 'POST', headers: { cookie: firstCookie } }),
  ]);
  const refreshResponse = refreshAttempts.find((response) => response.status === 200);
  const replayResponse = refreshAttempts.find((response) => response.status === 401);
  assert.ok(refreshResponse, 'exactly one concurrent refresh attempt must succeed');
  assert.ok(replayResponse, 'the concurrent replay must be rejected');
  const refreshBody = await refreshResponse.json();
  assert.equal(refreshBody.success, true);
  assert.equal(refreshBody.data.user.tenantId, tenantId);
  assert.ok(refreshBody.data.accessToken);
  const rotatedCookie = refreshResponse.headers.get('set-cookie')?.split(';')[0];
  assert.ok(rotatedCookie && rotatedCookie !== firstCookie, 'refresh token cookie must rotate');
  const otpSendResponse = await fetch(`${baseUrl}/send-otp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, companyId, purpose: 'login' }),
  });
  assert.equal(otpSendResponse.status, 200);
  assert.ok(capturedOtp, 'OTP must be generated and delivered through the test mail adapter');
  assert.equal(otpMailCompanyId, companyId, 'OTP mail settings must be scoped to the operational company');

  const otpVerifyResponse = await fetch(`${baseUrl}/verify-otp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, companyId, otp: capturedOtp, purpose: 'login' }),
  });
  assert.equal(otpVerifyResponse.status, 200);
  const otpBody = await otpVerifyResponse.json();
  assert.equal(otpBody.success, true);
  assert.equal(otpBody.data.user.tenantId, tenantId);
  assert.ok(otpBody.data.accessToken);
  const otpCookie = otpVerifyResponse.headers.get('set-cookie')?.split(';')[0];
  assert.match(otpCookie || '', /^refreshToken=/);

  const logoutResponse = await fetch(`${baseUrl}/logout`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${otpBody.data.accessToken}`,
      cookie: otpCookie,
    },
  });
  assert.equal(logoutResponse.status, 200);
  assert.equal((await logoutResponse.json()).success, true);
  assert.match(logoutResponse.headers.get('set-cookie') || '', /refreshToken=;/);

  const postLogoutRefresh = await fetch(`${baseUrl}/refresh`, {
    method: 'POST',
    headers: { cookie: otpCookie },
  });
  assert.equal(postLogoutRefresh.status, 401, 'a successfully logged-out refresh token must be rejected');

  const changeLogin = await fetch(`${baseUrl}/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password, companyId }),
  });
  assert.equal(changeLogin.status, 200);
  const changeLoginBody = await changeLogin.json();
  const changeCookie = changeLogin.headers.get('set-cookie')?.split(';')[0];
  const changeClaims = jwt.decode(decodeURIComponent(changeCookie.split('=')[1]));
  assert.equal(changeClaims.tokenVersion, 0);
  const changedPassword = 'Changed-E2E-password-456!';
  const changePasswordResponse = await fetch(`${baseUrl}/change-password`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${changeLoginBody.data.accessToken}`,
    },
    body: JSON.stringify({ currentPassword: password, newPassword: changedPassword }),
  });
  assert.equal(changePasswordResponse.status, 200);
  assert.equal((await tenantDb.users.findUnique({ where: { id: userId } })).token_version, 1);
  const oldAccessAfterChange = await fetch(`${baseUrl}/me`, {
    headers: { authorization: `Bearer ${changeLoginBody.data.accessToken}` },
  });
  assert.equal(oldAccessAfterChange.status, 401, 'password change must revoke already-issued access tokens too');
  const refreshAfterChange = await fetch(`${baseUrl}/refresh`, {
    method: 'POST',
    headers: { cookie: changeCookie },
  });
  assert.equal(refreshAfterChange.status, 401, 'password change must revoke every previously issued refresh session');

  const resetLogin = await fetch(`${baseUrl}/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: changedPassword, companyId }),
  });
  assert.equal(resetLogin.status, 200);
  const resetLoginBody = await resetLogin.json();
  const resetLoginCookie = resetLogin.headers.get('set-cookie')?.split(';')[0];
  const resetToken = randomUUID();
  await tenantDb.password_resets.create({
    data: {
      user_id: userId,
      token_hash: crypto.createHash('sha256').update(resetToken).digest('hex'),
      expires_at: new Date(Date.now() + 10 * 60 * 1000),
      used: false,
      type: 'reset',
    },
  });
  const resetPassword = 'Reset-E2E-password-789!';
  const resetResponse = await fetch(`${baseUrl}/reset-password`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token: resetToken, newPassword: resetPassword }),
  });
  assert.equal(resetResponse.status, 200);
  assert.equal((await tenantDb.users.findUnique({ where: { id: userId } })).token_version, 2);
  const oldAccessAfterReset = await fetch(`${baseUrl}/me`, {
    headers: { authorization: `Bearer ${resetLoginBody.data.accessToken}` },
  });
  assert.equal(oldAccessAfterReset.status, 401, 'password reset must revoke already-issued access tokens too');
  const refreshAfterReset = await fetch(`${baseUrl}/refresh`, {
    method: 'POST',
    headers: { cookie: resetLoginCookie },
  });
  assert.equal(refreshAfterReset.status, 401, 'password reset must revoke every previously issued refresh session');

  const finalLogin = await fetch(`${baseUrl}/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: resetPassword, companyId }),
  });
  assert.equal(finalLogin.status, 200);
  const finalLoginBody = await finalLogin.json();
  const finalCookie = finalLogin.headers.get('set-cookie')?.split(';')[0];
  const finalClaims = jwt.decode(decodeURIComponent(finalCookie.split('=')[1]));
  assert.equal(finalClaims.tokenVersion, 2);

  const functionName = `auth_blacklist_fail_${userId.replace(/-/g, '')}`;
  const triggerName = `auth_blacklist_fail_trg_${userId.replace(/-/g, '')}`;
  let triggerCreated = false;
  try {
    await tenantDb.$executeRawUnsafe(`
      CREATE FUNCTION public."${functionName}"() RETURNS trigger
      LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.user_id = '${userId}'::uuid THEN
          RAISE EXCEPTION 'INJECTED_TOKEN_BLACKLIST_FAILURE';
        END IF;
        RETURN NEW;
      END;
      $$;
    `);
    await tenantDb.$executeRawUnsafe(`
      CREATE TRIGGER "${triggerName}"
      BEFORE INSERT ON token_blacklist
      FOR EACH ROW EXECUTE FUNCTION public."${functionName}"()
    `);
    triggerCreated = true;
    const failedLogout = await fetch(`${baseUrl}/logout`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${finalLoginBody.data.accessToken}`,
        cookie: finalCookie,
      },
    });
    assert.equal(failedLogout.status, 503, 'logout must not claim success when revocation storage fails');
    assert.doesNotMatch(failedLogout.headers.get('set-cookie') || '', /refreshToken=;/, 'retain the cookie so the client can retry revocation');
    const failedRefresh = await fetch(`${baseUrl}/refresh`, {
      method: 'POST',
      headers: { cookie: finalCookie },
    });
    assert.equal(failedRefresh.status, 401, 'refresh must fail closed when blacklist persistence fails');
  } finally {
    if (triggerCreated) await tenantDb.$executeRawUnsafe(`DROP TRIGGER IF EXISTS "${triggerName}" ON token_blacklist`).catch(() => {});
    await tenantDb.$executeRawUnsafe(`DROP FUNCTION IF EXISTS public."${functionName}"()`).catch(() => {});
  }

});
