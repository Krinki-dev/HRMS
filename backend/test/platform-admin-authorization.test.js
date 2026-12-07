'use strict';

process.env.CENTRAL_DATABASE_URL ||= 'postgresql://test:test@127.0.0.1:5432/hrms_test?schema=public';

const test = require('node:test');
const assert = require('node:assert/strict');
const requirePlatformAdmin = require('../shared/middleware/platformAdmin');

function responseRecorder() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('platform admin guard accepts only Central-indexed platform administrators', () => {
  const res = responseRecorder();
  let continued = false;
  requirePlatformAdmin(
    { user: { id: 'platform-user', is_platform_admin: true, role: 'employee' } },
    res,
    () => { continued = true; }
  );
  assert.equal(continued, true);
  assert.equal(res.statusCode, 200);
});

test('tenant JWT role super_admin cannot grant platform administrator access', () => {
  const res = responseRecorder();
  let continued = false;
  requirePlatformAdmin(
    { user: { id: 'tenant-user', is_platform_admin: false, role: 'super_admin' } },
    res,
    () => { continued = true; }
  );
  assert.equal(continued, false);
  assert.equal(res.statusCode, 403);
  assert.equal(res.body.success, false);
});

test('ordinary tenant Admin cannot access platform administration', () => {
  const res = responseRecorder();
  let continued = false;
  requirePlatformAdmin(
    { user: { id: 'tenant-admin', is_platform_admin: false, role: 'Admin' } },
    res,
    () => { continued = true; }
  );
  assert.equal(continued, false);
  assert.equal(res.statusCode, 403);
});

test('missing authenticated identity is rejected', () => {
  const res = responseRecorder();
  let continued = false;
  requirePlatformAdmin({}, res, () => { continued = true; });
  assert.equal(continued, false);
  assert.equal(res.statusCode, 401);
});

test('platform admin router mounts authentication before the Central identity guard', () => {
  const router = require('../modules/platform/admin.routes');
  const authIndex = router.stack.findIndex((layer) => layer.name === 'authMiddleware');
  const guardIndex = router.stack.findIndex((layer) => layer.name === 'requirePlatformAdmin');
  assert.ok(authIndex >= 0, 'admin router must authenticate before authorization');
  assert.ok(guardIndex > authIndex, 'Central identity guard must run after authentication');
});

test('platform audit log endpoint is registered behind the admin router guard', () => {
  const router = require('../modules/platform/admin.routes');
  const routes = router.stack.filter((layer) => layer.route?.path === '/audit-logs');
  assert.equal(routes.length, 1, 'platform audit log endpoint must be registered exactly once');
});

test('read-only provisioning recovery queue is registered behind the admin router guard', () => {
  const router = require('../modules/platform/admin.routes');
  const routes = router.stack.filter((layer) => layer.route?.path === '/provisioning-queue');
  assert.equal(routes.length, 1, 'provisioning recovery queue endpoint must be registered exactly once');
});

test('plan administration routes use the shared Central identity guard', () => {
  const router = require('../modules/platform/plans.routes');
  const guard = requirePlatformAdmin;
  const protectedRoutes = router.stack.filter((layer) => layer.route?.path.startsWith('/admin/plans'));
  assert.ok(protectedRoutes.length > 0, 'plan administration routes should be registered');
  for (const route of protectedRoutes) {
    assert.ok(route.route.stack.some((layer) => layer.handle === guard), `route ${route.route.path} lacks platform admin guard`);
  }
});

test('subscription tenant-targeted billing routes require Central platform admin identity', () => {
  const router = require('../modules/platform/subscription.routes');
  const protectedPaths = [
    '/admin/subscription/:tenantId',
    '/admin/subscription/:tenantId/invoices',
    '/admin/subscription/:tenantId/invoices/:invoiceId/pdf',
  ];
  for (const path of protectedPaths) {
    const routes = router.stack.filter((layer) => layer.route?.path === path);
    assert.ok(routes.length > 0, `missing route ${path}`);
    for (const route of routes) {
      assert.ok(route.route.stack.some((layer) => layer.handle === requirePlatformAdmin), `route ${path} lacks platform admin guard`);
    }
  }
});

test('company document review routes require Central platform admin identity', () => {
  const router = require('../modules/platform/brand.routes');
  const protectedPaths = [
    '/company-documents/review-queue',
    '/company-documents/:id/review-download',
    '/company-documents/:id/reviews',
    '/company-documents/:id/review',
  ];
  for (const path of protectedPaths) {
    const routes = router.stack.filter((layer) => layer.route?.path === path);
    assert.ok(routes.length > 0, `missing route ${path}`);
    for (const route of routes) {
      assert.ok(route.route.stack.some((layer) => layer.handle === requirePlatformAdmin), `route ${path} lacks platform admin guard`);
    }
  }
});
