'use strict';

/**
 * GAP-0001 HTTP + PostgreSQL acceptance test.
 * Exercises real auth routes against disposable Central and Operational
 * PostgreSQL databases. No production/customer database is used.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const CENTRAL_URL = process.env.CENTRAL_DATABASE_URL;
const OPERATIONAL_URL = process.env.DEV_TENANT_DATABASE_URL;
const JWT_ACCESS_SECRET = 'gap-0001-access-secret-for-disposable-tests';
const JWT_REFRESH_SECRET = 'gap-0001-refresh-secret-for-disposable-tests';

test('GAP-0001: password login, OTP login and refresh preserve distinct Central tenant and Operational company IDs', {
  skip: !CENTRAL_URL || !OPERATIONAL_URL
    ? 'CENTRAL_DATABASE_URL and DEV_TENANT_DATABASE_URL are required; configured in Backend Tests CI'
    : false,
}, async (t) => {
  process.env.JWT_ACCESS_SECRET = JWT_ACCESS_SECRET;
  process.env.JWT_REFRESH_SECRET = JWT_REFRESH_SECRET;
  process.env.NODE_ENV = 'test';
  process.env.CLOUD_TENANT_DATABASE_URL = OPERATIONAL_URL;

  const { PrismaClient } = require('@prisma/client');
  const { centralPrisma } = require('../shared/utils/centralPrisma');
  const emailService = require('../shared/utils/emailService');
  const eventNotifier = require('../modules/notifications/event-notifier.service');

  const operationalDb = new PrismaClient({
    datasources: { db: { url: OPERATIONAL_URL } },
  });
  const suffix = String(process.pid) + '-' + Date.now() + '-' + Math.random().toString(16).slice(2);
  const email = 'gap0001-' + suffix + '@example.test';
  const subdomain = ('gap0001-' + suffix).toLowerCase().replace(/[^a-z0-9-]/g, '-');
  let centralTenant;
  let collisionTenant;
  let centralPrincipalA;
  let centralPrincipalB;
  let company;
  let role;
  let user;
  let issuedOtp = null;
  const originalSendOTP = emailService.sendOTP;
  const originalNotifyLogin = eventNotifier.notifyLogin;

  emailService.sendOTP = async (_db, _companyId, payload) => {
    issuedOtp = payload.otp;
    return true;
  };
  eventNotifier.notifyLogin = () => Promise.resolve();

  t.after(async () => {
    emailService.sendOTP = originalSendOTP;
    eventNotifier.notifyLogin = originalNotifyLogin;
    if (user) {
      await operationalDb.token_blacklist.deleteMany({ where: { user_id: user.id } });
      await operationalDb.password_resets.deleteMany({ where: { user_id: user.id } });
      await operationalDb.users.deleteMany({ where: { id: user.id } });
    }
    if (role) await operationalDb.roles.deleteMany({ where: { id: role.id } });
    if (company) await operationalDb.companies.deleteMany({ where: { id: company.id } });
    const tenantIds = [centralTenant?.id, collisionTenant?.id].filter(Boolean);
    if (tenantIds.length) {
      await centralPrisma.central_user_index.deleteMany({ where: { company_id: { in: tenantIds } } });
      await centralPrisma.tenants.deleteMany({ where: { id: { in: tenantIds } } });
    }
    await operationalDb.otp_store.deleteMany({ where: { identifier: { contains: suffix.toLowerCase() } } });
    await operationalDb.$disconnect();
  });

  centralTenant = await centralPrisma.tenants.create({
    data: {
      name: 'GAP-0001 ' + suffix,
      subdomain,
      admin_email: email,
      storage_tier: 'shared',
      storage_status: 'ready',
      schema_name: 'public',
      db_mode: 'cloud',
      db_url: null,
      is_active: true,
    },
  });

  collisionTenant = await centralPrisma.tenants.create({
    data: {
      name: 'GAP-0001 Collision ' + suffix,
      subdomain: subdomain + '-collision',
      admin_email: email,
      storage_tier: 'shared',
      storage_status: 'ready',
      schema_name: 'public',
      db_mode: 'cloud',
      db_url: null,
      is_active: true,
    },
  });

  company = await operationalDb.companies.create({
    data: { name: 'GAP-0001 Operational Company ' + suffix },
  });
  await centralPrisma.tenants.update({
    where: { id: centralTenant.id },
    data: { operational_company_id: company.id },
  });
  role = await operationalDb.roles.create({
    data: { company_id: company.id, name: 'GAP-0001 Role ' + suffix, permissions: '[]' },
  });
  user = await operationalDb.users.create({
    data: {
      company_id: company.id,
      role_id: role.id,
      email,
      password_hash: await bcrypt.hash('Gap0001-Test-Password!', 4),
      is_active: true,
    },
  });
  // Deliberately create the opposite-privilege membership first. Operational
  // user UUIDs are local to tenant databases and may collide across tenants.
  centralPrincipalB = await centralPrisma.central_user_index.create({
    data: {
      email,
      subdomain: collisionTenant.subdomain,
      company_id: collisionTenant.id,
      user_id: user.id,
      is_platform_admin: true,
      is_active: true,
    },
  });
  centralPrincipalA = await centralPrisma.central_user_index.create({
    data: {
      email,
      subdomain,
      company_id: centralTenant.id,
      user_id: user.id,
      is_platform_admin: false,
      is_active: true,
    },
  });
  const duplicateMemberships = await centralPrisma.central_user_index.findMany({
    where: { user_id: user.id, is_active: true },
  });
  assert.equal(duplicateMemberships.length, 2, 'fixture must contain the same operational UUID in two Central tenant memberships');

  assert.notEqual(centralTenant.id, company.id, 'fixture must use distinct Central and Operational UUIDs');

  const express = require('express');
  const authRoutes = require('../modules/auth/auth.routes');
  const authMiddleware = require('../shared/middleware/auth');
  const authService = require('../modules/auth/auth.service');
  const app = express();
  app.use(express.json());
  let requestTenantId = centralTenant.id;
  let attachTenantContext = true;
  app.use((req, _res, next) => {
    req.tenant = attachTenantContext ? { id: requestTenantId } : null;
    req.db = attachTenantContext ? operationalDb : null;
    req.cookies = Object.fromEntries(
      String(req.headers.cookie || '')
        .split(';')
        .map((part) => part.trim())
        .filter(Boolean)
        .map((part) => {
          const index = part.indexOf('=');
          return [part.slice(0, index), decodeURIComponent(part.slice(index + 1))];
        }),
    );
    next();
  });
  app.use('/auth', authRoutes);
  app.get('/auth-probe', authMiddleware, (req, res) => res.json({
    isPlatformAdmin: req.user.is_platform_admin,
    centralTenantId: req.user.centralTenantId,
  }));
  const server = app.listen(0);
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const baseUrl = 'http://127.0.0.1:' + server.address().port;

  async function post(path, body, cookie) {
    const response = await fetch(baseUrl + '/auth' + path, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(cookie ? { cookie: 'refreshToken=' + encodeURIComponent(cookie) } : {}),
      },
      body: JSON.stringify(body),
    });
    return {
      response,
      body: await response.json(),
      setCookie: response.headers.get('set-cookie') || '',
    };
  }

  function tokenPairFrom(result) {
    assert.equal(result.response.status, 200, JSON.stringify(result.body));
    const accessToken = result.body.data && result.body.data.accessToken;
    assert.ok(accessToken, 'response must contain an access token');
    const claims = jwt.verify(accessToken, JWT_ACCESS_SECRET);
    assert.equal(claims.centralTenantId, centralTenant.id);
    assert.equal(claims.tenantId, centralTenant.id);
    assert.equal(claims.companyId, company.id);
    assert.equal(claims.centralPrincipalId, centralPrincipalA.id);
    assert.notEqual(claims.centralTenantId, claims.companyId);
    const refreshCookie = result.setCookie.match(/refreshToken=([^;]+)/)?.[1];
    assert.ok(refreshCookie, 'response must set an httpOnly refresh cookie');
    const refreshClaims = jwt.verify(decodeURIComponent(refreshCookie), JWT_REFRESH_SECRET);
    assert.equal(refreshClaims.centralTenantId, centralTenant.id);
    assert.equal(refreshClaims.companyId, company.id);
    assert.equal(refreshClaims.centralPrincipalId, centralPrincipalA.id);
    assert.equal(result.body.data.user.is_platform_admin, false);
    return { accessToken, refreshToken: decodeURIComponent(refreshCookie) };
  }

  const passwordLogin = await post('/login', {
    email: email.toUpperCase(),
    password: 'Gap0001-Test-Password!',
    tenantId: centralTenant.id,
    companyId: company.id,
  });
  const passwordTokens = tokenPairFrom(passwordLogin);
  assert.equal(await authService.isPlatformAdmin(user.id, centralTenant.id, centralPrincipalA.id), false);
  assert.equal(await authService.isPlatformAdmin(user.id, collisionTenant.id, centralPrincipalB.id), true);
  assert.equal(await authService.isPlatformAdmin(user.id, null), false, 'missing tenant binding must fail closed');
  const probeResponse = await fetch(baseUrl + '/auth-probe', {
    headers: { authorization: 'Bearer ' + passwordTokens.accessToken },
  });
  assert.equal(probeResponse.status, 200);
  const probe = await probeResponse.json();
  assert.equal(probe.isPlatformAdmin, false, 'middleware must use the signed tenant-bound Central principal');
  assert.equal(probe.centralTenantId, centralTenant.id);

  const mismatch = await post('/login', {
    email,
    password: 'Gap0001-Test-Password!',
    tenantId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    companyId: company.id,
  });
  assert.equal(mismatch.response.status, 401);

  const sent = await post('/send-otp', { email, companyId: company.id, purpose: 'login' });
  assert.equal(sent.response.status, 200, JSON.stringify(sent.body));
  assert.ok(issuedOtp, 'OTP email adapter must capture the generated OTP in this test');
  const otpLogin = await post('/verify-otp', {
    email,
    otp: issuedOtp,
    companyId: company.id,
    purpose: 'login',
  });
  const otpTokens = tokenPairFrom(otpLogin);
  assert.notEqual(otpTokens.refreshToken, passwordTokens.refreshToken);

  attachTenantContext = false;
  requestTenantId = null;
  const refreshed = await post('/refresh', {}, otpTokens.refreshToken);
  attachTenantContext = true;
  requestTenantId = centralTenant.id;
  const refreshedTokens = tokenPairFrom(refreshed);
  assert.notEqual(refreshedTokens.refreshToken, otpTokens.refreshToken);
  const oldTokenHash = require('crypto').createHash('sha256').update(otpTokens.refreshToken).digest('hex');
  const revoked = await operationalDb.token_blacklist.findUnique({ where: { token_hash: oldTokenHash } });
  assert.ok(revoked, 'the consumed refresh token must be blacklisted');

  requestTenantId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const crossTenantRefresh = await post('/refresh', {}, refreshedTokens.refreshToken);
  assert.equal(crossTenantRefresh.response.status, 401);
});
