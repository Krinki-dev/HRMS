'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateTenantAdminUpdate, isValidTenantId } = require('../modules/platform/tenantAdminValidation');

test('tenant profile updates reject direct plan and expiry overrides', () => {
  const plan = validateTenantAdminUpdate({ plan: 'enterprise' });
  const expiry = validateTenantAdminUpdate({ planExpiresAt: '2027-01-01T00:00:00.000Z' });

  assert.equal(plan.valid, false);
  assert.match(plan.errors.join(' '), /verified subscription workflow/);
  assert.equal(expiry.valid, false);
  assert.match(expiry.errors.join(' '), /verified billing workflow/);
});

test('tenant profile updates continue to accept validated contact and capacity fields', () => {
  const result = validateTenantAdminUpdate({
    maxEmployees: 500,
    adminName: 'Platform Contact',
    adminPhone: '+91 9876543210',
    primaryColor: '#2563eb',
  });

  assert.equal(result.valid, true);
  assert.deepEqual(result.errors, []);
});

test('tenant profile updates reject primary admin email changes until identity rebind is atomic', () => {
  const result = validateTenantAdminUpdate({ adminEmail: 'new-admin@example.test' });
  assert.equal(result.valid, false);
  assert.match(result.errors.join(' '), /verified identity-management workflow/);
});

test('tenant profile updates reject invalid employee limits and contact data', () => {
  const result = validateTenantAdminUpdate({
    maxEmployees: 0,
    adminEmail: 'not-an-email',
    primaryColor: 'blue',
  });

  assert.equal(result.valid, false);
  assert.match(result.errors.join(' '), /Employee limit/);
  assert.match(result.errors.join(' '), /administrator email/);
  assert.match(result.errors.join(' '), /hexadecimal color/);
});

test('tenant lifecycle ID validation accepts canonical UUIDs and rejects malformed values', () => {
  assert.equal(isValidTenantId('11111111-1111-4111-8111-111111111111'), true);
  for (const value of ['', null, undefined, 123, 'not-a-uuid', '11111111-1111-0111-8111-111111111111', '11111111-1111-4111-7111-111111111111']) {
    assert.equal(isValidTenantId(value), false);
  }
});


test('all tenant-targeted Platform Admin routes reject malformed tenant IDs before database work', async () => {
  process.env.CENTRAL_DATABASE_URL ||= 'postgresql://test:test@127.0.0.1:5432/hrms_test?schema=public';
  const router = require('../modules/platform/admin.routes');
  const routes = [
    ['post', '/provisioning-queue/:id/retry', 400],
    ['get', '/tenants/:id/operational-company-candidates', 400],
    ['post', '/tenants/:id/operational-company-mapping', 400],
    ['get', '/tenants/:id', 404],
    ['put', '/tenants/:id', 400],
    ['post', '/tenants/:id/suspend', 400],
    ['post', '/tenants/:id/activate', 400],
    ['get', '/tenants/:id/deletion-readiness', 400],
    ['post', '/tenants/:id/delete-permanent', 400],
    ['delete', '/tenants/:id', 400],
    ['get', '/tenants/:id/modules', 400],
    ['put', '/tenants/:id/modules', 400],
    ['get', '/tenants/:id/notifications', 400],
    ['put', '/tenants/:id/notifications', 400],
    ['post', '/tenants/:id/notifications/test', 400],
    ['get', '/tenants/:id/migration-history', 404],
    ['get', '/tenants/:id/migration-preview', 404],
  ];

  for (const [method, path, expectedStatus] of routes) {
    const layer = router.stack.find((entry) => entry.route?.path === path && entry.route.methods[method]);
    assert.ok(layer, `missing ${method.toUpperCase()} ${path}`);
    const handler = layer.route.stack[layer.route.stack.length - 1].handle;
    const res = {
      statusCode: 200,
      body: null,
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; },
    };
    await handler({
      params: { id: 'not-a-uuid' },
      body: { reason: 'Malformed tenant ID route test' },
      query: {},
      user: { id: '55555555-5555-4555-8555-555555555555', email: 'platform@example.test' },
    }, res);
    assert.equal(res.statusCode, expectedStatus, `${method.toUpperCase()} ${path} should reject malformed tenant IDs`);
  }
});
