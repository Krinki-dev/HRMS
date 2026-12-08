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

  const express = require('express');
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
  app.use('/platform', platformRoutes);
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
});
