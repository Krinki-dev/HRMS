'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { Client } = require('pg');

const CENTRAL_URL = process.env.AUTH_TEST_CENTRAL_DATABASE_URL;
const TENANT_URL = process.env.DEV_TENANT_DATABASE_URL;

test('HTTP tenant registration provisions and activates a disposable shared PostgreSQL workspace', {
  skip: (!CENTRAL_URL || !TENANT_URL) && 'Disposable Central and tenant PostgreSQL URLs are required',
}, async (t) => {
  process.env.CENTRAL_DATABASE_URL = CENTRAL_URL;
  process.env.CLOUD_TENANT_DATABASE_URL = TENANT_URL;
  process.env.NODE_ENV = 'test';
  process.env.JWT_ACCESS_SECRET = process.env.AUTH_TEST_JWT_SECRET || 'auth-integration-test-secret-32-chars-min';
  process.env.JWT_REFRESH_SECRET = process.env.AUTH_TEST_JWT_SECRET || 'auth-integration-test-secret-32-chars-min';

  const express = require('express');
  const cookieParser = require('cookie-parser');
  const authRoutes = require('../modules/auth/auth.routes');
  const auth = require('../shared/middleware/auth');
  const adminRoutes = require('../modules/platform/admin.routes');
  const { PrismaClient } = require('@prisma/client');
  const emailService = require('../shared/utils/emailService');
  const platformRoutes = require('../modules/platform/platform.routes');

  const centralConnection = new URL(CENTRAL_URL);
  centralConnection.searchParams.delete('schema');
  const central = new Client({ connectionString: centralConnection.toString() });
  const tenantDb = new PrismaClient({ datasources: { db: { url: TENANT_URL } } });
  await central.connect();
  await tenantDb.$connect();

  const suffix = randomUUID().replace(/-/g, '').slice(0, 12);
  const subdomain = `ci-${suffix}`;
  const companyName = `CI Tenant ${suffix}`;
  const email = `ci-admin-${suffix}@example.test`;
  const adminPassword = 'Disposable-Registration-Password-123!';
  const originalWelcome = emailService.sendClientPortalWelcome;
  const originalCustom = emailService.sendCustom;
  emailService.sendClientPortalWelcome = async () => ({ success: true });
  emailService.sendCustom = async () => ({ success: true });

  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/platform', platformRoutes);
  app.use('/auth', authRoutes);
  // Mirror tenant middleware only on the authenticated admin route group.
  app.use('/platform/admin', (req, res, next) => { req.db = tenantDb; next(); }, adminRoutes);
  const server = app.listen(0);
  const baseUrl = `http://127.0.0.1:${server.address().port}/platform/register`;

  t.after(async () => {
    emailService.sendClientPortalWelcome = originalWelcome;
    emailService.sendCustom = originalCustom;
    await new Promise((resolve) => server.close(resolve));
    try {
      const tenantRows = await central.query(
        'SELECT id FROM public.tenants WHERE subdomain = $1 LIMIT 1',
        [subdomain]
      );
      const tenantId = tenantRows.rows[0]?.id;
      if (tenantId) {
        await central.query('DELETE FROM public.tenants WHERE id = $1::uuid', [tenantId]);
      }
      const company = await tenantDb.companies.findFirst({ where: { name: companyName } });
      if (company) {
        await tenantDb.users.deleteMany({ where: { email } });
        await tenantDb.roles.deleteMany({ where: { company_id: company.id } });
        await tenantDb.companies.delete({ where: { id: company.id } });
      }
    } finally {
      await tenantDb.$disconnect();
      await central.end();
    }
  });

  const response = await fetch(baseUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      company: { name: companyName, pan: 'ABCDE1234F' },
      subdomain,
      dbMode: 'cloud',
      consent: true,
      admin: { name: 'CI Admin', email, password: adminPassword },
    }),
  });

  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.success, true);
  assert.equal(body.data.subdomain, subdomain);
  assert.equal(body.data.setupReady, true);

  const tenantRows = await central.query(
    `SELECT id, operational_company_id, storage_tier, storage_status, is_active, is_setup_complete,
            storage_lease_token, storage_lease_expires_at
       FROM public.tenants WHERE subdomain = $1`,
    [subdomain]
  );
  assert.equal(tenantRows.rowCount, 1);
  const tenant = tenantRows.rows[0];
  assert.equal(tenant.storage_tier, 'shared');
  assert.equal(tenant.storage_status, 'ready');
  assert.equal(tenant.is_active, true);
  assert.equal(tenant.is_setup_complete, true);
  assert.equal(tenant.storage_lease_token, null);
  assert.equal(tenant.storage_lease_expires_at, null);

  const indexRows = await central.query(
    'SELECT is_active, company_id, user_id FROM public.central_user_index WHERE email = $1',
    [email]
  );
  assert.equal(indexRows.rowCount, 1);
  assert.equal(indexRows.rows[0].is_active, true);
  assert.equal(indexRows.rows[0].company_id, tenant.id);

  const user = await tenantDb.users.findFirst({
    where: { email },
    include: { company: true, role: true },
  });
  assert.ok(user);
  assert.equal(user.company.name, companyName);
  assert.equal(user.company.id, tenant.operational_company_id);
  assert.ok(tenant.operational_company_id);
  assert.equal(user.role.name, 'Super Admin');
  assert.equal(user.is_active, true);

  const employeeRole = await tenantDb.roles.findFirst({
    where: { company_id: user.company_id, name: 'Employee', is_system: true, deleted_at: null },
  });
  assert.ok(employeeRole, 'fresh tenant bootstrap must seed the system Employee role');
  const employeePermissions = JSON.parse(employeeRole.permissions);
  assert.equal(employeePermissions.employees?.view, false);
  assert.equal(employeePermissions.payroll?.view, true);
  assert.equal(employeePermissions.employees?.view_sensitive, false);

  // Exercise the real HTTP login flow against the newly registered tenant.
  const loginResponse = await fetch(`http://127.0.0.1:${server.address().port}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: adminPassword, tenantId: tenant.id }),
  });
  const loginBody = await loginResponse.json();
  assert.equal(
    loginResponse.status,
    200,
    `Tenant registration login failed: ${JSON.stringify(loginBody)}`
  );
  assert.equal(loginBody.success, true);
  assert.equal(loginBody.data.user.is_platform_admin, false);
  assert.equal(loginBody.data.user.tenantId, tenant.id);
  assert.equal(loginBody.data.user.role, 'Super Admin');
  const accessToken = loginBody.data.accessToken;
  assert.ok(accessToken);

  const activationUrl = `http://127.0.0.1:${server.address().port}/platform/admin/tenants/${tenant.id}/activate`;
  const tenantAdminDenied = await fetch(activationUrl, {
    method: 'POST',
    headers: { authorization: `Bearer ${accessToken}` },
  });
  assert.equal(tenantAdminDenied.status, 403, 'tenant Super Admin must not invoke Platform Admin activation');

  // Platform privilege is sourced from the Central identity index, not JWT role.
  await central.query(
    'UPDATE public.central_user_index SET is_platform_admin = true WHERE email = $1 AND company_id = $2::uuid',
    [email, tenant.id]
  );
  const platformLoginResponse = await fetch(`http://127.0.0.1:${server.address().port}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: adminPassword, tenantId: tenant.id }),
  });
  assert.equal(platformLoginResponse.status, 200);
  const platformLoginBody = await platformLoginResponse.json();
  assert.equal(platformLoginBody.success, true);
  assert.equal(platformLoginBody.data.user.is_platform_admin, true);
  const platformAccessToken = platformLoginBody.data.accessToken;
  assert.ok(platformAccessToken);

  await central.query(
    'UPDATE public.tenants SET is_active = false WHERE id = $1::uuid',
    [tenant.id]
  );
  const activationResponse = await fetch(activationUrl, {
    method: 'POST',
    headers: { authorization: `Bearer ${platformAccessToken}` },
  });
  assert.equal(activationResponse.status, 200, 'Central-indexed Platform Admin must activate a setup-complete tenant through the guarded HTTP route');
  const activationBody = await activationResponse.json();
  assert.equal(activationBody.success, true);
  assert.equal(activationBody.data.is_active, true);

  const reactivatedRows = await central.query(
    'SELECT is_active FROM public.tenants WHERE id = $1::uuid',
    [tenant.id]
  );
  assert.equal(reactivatedRows.rows[0].is_active, true);

  // A real Platform Admin must still be blocked from activating an incomplete tenant.
  await central.query(
    'UPDATE public.tenants SET is_active = false, is_setup_complete = false WHERE id = $1::uuid',
    [tenant.id]
  );
  const incompleteActivation = await fetch(activationUrl, {
    method: 'POST',
    headers: { authorization: `Bearer ${platformAccessToken}` },
  });
  assert.equal(incompleteActivation.status, 409, 'incomplete tenant setup must block activation');
  const stillInactive = await central.query(
    'SELECT is_active FROM public.tenants WHERE id = $1::uuid',
    [tenant.id]
  );
  assert.equal(stillInactive.rows[0].is_active, false);

  await central.query(
    'UPDATE public.tenants SET is_setup_complete = true, is_active = true WHERE id = $1::uuid',
    [tenant.id]
  );
  // Remove the temporary test privilege and verify the tenant admin can log in again.
  await central.query(
    'UPDATE public.central_user_index SET is_platform_admin = false WHERE email = $1 AND company_id = $2::uuid',
    [email, tenant.id]
  );
  const tenantLoginAfterActivation = await fetch(`http://127.0.0.1:${server.address().port}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: adminPassword, tenantId: tenant.id }),
  });
  assert.equal(tenantLoginAfterActivation.status, 200);
  const tenantLoginBody = await tenantLoginAfterActivation.json();
  assert.equal(tenantLoginBody.success, true);
  assert.equal(tenantLoginBody.data.user.is_platform_admin, false);
  assert.equal(tenantLoginBody.data.user.tenantId, tenant.id);
});
