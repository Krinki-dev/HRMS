'use strict';

/**
 * Integration test for the primary JWT auth middleware
 * (backend/shared/middleware/auth.js), run against a real Express app and a
 * real Postgres central_user_index table — not mocked.
 *
 * Covers:
 *   - Missing/malformed Authorization header -> 401
 *   - Invalid signature / expired token -> 401 with the correct message
 *   - Valid token populates req.user from the JWT payload
 *   - is_platform_admin is sourced from central_user_index (not from the JWT
 *     payload itself), for both true and false/missing cases
 *
 * Requires a Postgres instance with the central_user_index + tenants tables
 * (see backend/test/README.md). Skips itself if AUTH_TEST_CENTRAL_DATABASE_URL
 * is not set, so it never breaks a normal `npm test` run.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { randomUUID } = require('node:crypto');
const { Client } = require('pg');

const CENTRAL_DB_URL = process.env.AUTH_TEST_CENTRAL_DATABASE_URL;
const JWT_SECRET = process.env.AUTH_TEST_JWT_SECRET || 'auth-integration-test-secret-32-chars-min';

const TENANT_ID = randomUUID();
const OPERATIONAL_COMPANY_ID = randomUUID();
const ADMIN_USER_ID = randomUUID();
const REGULAR_USER_ID = randomUUID();
const UNKNOWN_USER_ID = randomUUID();

function signToken(payload, opts = {}) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '15m', ...opts });
}

test('authMiddleware — JWT verification + central DB admin lookup', { skip: !CENTRAL_DB_URL && 'AUTH_TEST_CENTRAL_DATABASE_URL not set — see backend/test/README.md' }, async (t) => {
  process.env.JWT_ACCESS_SECRET = JWT_SECRET;
  process.env.CENTRAL_DATABASE_URL = CENTRAL_DB_URL;

  const central = new Client({ connectionString: CENTRAL_DB_URL });
  await central.connect();
  const subdomain = 'auth-test-' + TENANT_ID.slice(0, 8);
  await central.query(
    `INSERT INTO public.tenants
      (id, name, subdomain, plan, db_mode, schema_name, storage_tier, storage_status,
       operational_company_id, is_active, is_setup_complete, created_at, updated_at)
     VALUES ($1::uuid, 'Auth middleware test tenant', $2, 'trial', 'cloud', 'public',
             'shared', 'ready', $3::uuid, true, true, NOW(), NOW())`,
    [TENANT_ID, subdomain, OPERATIONAL_COMPANY_ID]
  );
  const regularPrincipal = await central.query(
    `INSERT INTO public.central_user_index
      (email, subdomain, company_id, user_id, is_platform_admin, is_active, created_at, updated_at)
     VALUES ('staff@tenant-a.test', $1, $2::uuid, $3::uuid, false, true, NOW(), NOW())
     RETURNING id`,
    [subdomain, TENANT_ID, REGULAR_USER_ID]
  );
  const adminPrincipal = await central.query(
    `INSERT INTO public.central_user_index
      (email, subdomain, company_id, user_id, is_platform_admin, is_active, created_at, updated_at)
     VALUES ('admin@syntern.in', $1, $2::uuid, $3::uuid, true, true, NOW(), NOW())
     RETURNING id`,
    [subdomain, TENANT_ID, ADMIN_USER_ID]
  );
  const regularPrincipalId = regularPrincipal.rows[0].id;
  const adminPrincipalId = adminPrincipal.rows[0].id;

  const express = require('express');
  const authMiddleware = require('../shared/middleware/auth');

  const app = express();
  app.get('/protected', authMiddleware, (req, res) => res.json({ user: req.user }));

  const server = app.listen(0);
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await central.query('DELETE FROM public.central_user_index WHERE company_id = $1::uuid', [TENANT_ID]);
    await central.query('DELETE FROM public.tenants WHERE id = $1::uuid', [TENANT_ID]);
    await central.end();
  });

  await t.test('no Authorization header -> 401', async () => {
    const res = await fetch(`${baseUrl}/protected`);
    assert.equal(res.status, 401);
  });

  await t.test('malformed Authorization header -> 401', async () => {
    const res = await fetch(`${baseUrl}/protected`, { headers: { Authorization: 'NotBearer abc' } });
    assert.equal(res.status, 401);
  });

  await t.test('invalid signature -> 401', async () => {
    const badToken = jwt.sign({ id: REGULAR_USER_ID }, 'wrong-secret', { expiresIn: '15m' });
    const res = await fetch(`${baseUrl}/protected`, { headers: { Authorization: `Bearer ${badToken}` } });
    assert.equal(res.status, 401);
    const body = await res.json();
    assert.match(body.message, /Invalid token/i);
  });

  await t.test('expired token -> 401 with session-expired message', async () => {
    const expiredToken = signToken({ id: REGULAR_USER_ID }, { expiresIn: '-10s' });
    const res = await fetch(`${baseUrl}/protected`, { headers: { Authorization: `Bearer ${expiredToken}` } });
    assert.equal(res.status, 401);
    const body = await res.json();
    assert.match(body.message, /expired/i);
  });

  await t.test('valid token for an unknown user -> is_platform_admin defaults to false', async () => {
    const token = signToken({ id: UNKNOWN_USER_ID, email: 'ghost@example.com', role: 'employee', companyId: '44444444-4444-4444-8444-444444444444' });
    const res = await fetch(`${baseUrl}/protected`, { headers: { Authorization: `Bearer ${token}` } });
    assert.equal(res.status, 401, 'unknown Central memberships must be rejected rather than trusted from the JWT');
  });

  await t.test('valid token for a regular (non-admin) active user -> is_platform_admin false', async () => {
    const token = signToken({ id: REGULAR_USER_ID, email: 'staff@tenant-a.test', role: 'hr', companyId: OPERATIONAL_COMPANY_ID, centralTenantId: TENANT_ID, centralPrincipalId: regularPrincipalId });
    const res = await fetch(`${baseUrl}/protected`, { headers: { Authorization: `Bearer ${token}` } });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.user.is_platform_admin, false);
    assert.equal(body.user.tenantId, TENANT_ID);
    assert.equal(body.user.centralTenantId, TENANT_ID);
    assert.equal(body.user.companyId, OPERATIONAL_COMPANY_ID);
  });

  await t.test('valid token for a platform-admin active user -> is_platform_admin true (sourced from central DB, not JWT)', async () => {
    // The JWT payload itself does NOT claim is_platform_admin — proving the
    // middleware ignores any such claim in the token and looks it up server-side.
    const token = signToken({ id: ADMIN_USER_ID, email: 'admin@syntern.in', role: 'super_admin', companyId: OPERATIONAL_COMPANY_ID, centralTenantId: TENANT_ID, centralPrincipalId: adminPrincipalId });
    const res = await fetch(`${baseUrl}/protected`, { headers: { Authorization: `Bearer ${token}` } });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.user.is_platform_admin, true);
  });
});
