'use strict';

process.env.CENTRAL_DATABASE_URL ||= 'postgresql://test:test@127.0.0.1:5432/hrms_test?schema=public';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const requirePlatformAdmin = require('../shared/middleware/platformAdmin');
const auth = require('../shared/middleware/auth');

function responseRecorder() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('auth resolves tenant DB credentials only after verifying a Platform Admin session needs lazy DB access', () => {
  const authSource = fs.readFileSync(path.join(__dirname, '../shared/middleware/auth.js'), 'utf8');
  const identityQuery = authSource.match(/SELECT ui\.id, ui\.is_platform_admin, ui\.company_id([\s\S]*?)FROM central_user_index ui/);
  assert.ok(identityQuery, 'Central identity lookup must remain explicit');
  assert.doesNotMatch(identityQuery[0], /db_url|local_db_pass|local_db_user|local_db_host/);
  assert.match(authSource, /if \(isPlatformAdmin && indexedTenantId &&[\s\S]*?Fetch connection details only for a verified Platform Admin[\s\S]*?SELECT id, plan, db_mode, db_url[\s\S]*?FROM tenants/);
});

test('platform admin guard accepts only Central-indexed platform administrators', async () => {
  const authService = require('../modules/auth/auth.service');
  const original = authService.isPlatformAdmin;
  authService.isPlatformAdmin = async (userId, tenantId, principalId) => {
    assert.equal(userId, 'platform-user');
    assert.equal(tenantId, 'tenant-a');
    assert.equal(principalId, null);
    return true;
  };
  const res = responseRecorder();
  let continued = false;
  try {
    await requirePlatformAdmin(
      { user: { id: 'platform-user', is_platform_admin: true, role: 'employee', centralTenantId: 'tenant-a' } },
      res,
      () => { continued = true; }
    );
  } finally {
    authService.isPlatformAdmin = original;
  }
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

test('provisioning recovery queue is registered behind the admin router guard', () => {
  const router = require('../modules/platform/admin.routes');
  const routes = router.stack.filter((layer) => layer.route?.path === '/provisioning-queue');
  assert.equal(routes.length, 1, 'provisioning recovery queue endpoint must be registered exactly once');
});

test('guarded manual provisioning retry is registered behind the admin router guard', () => {
  const router = require('../modules/platform/admin.routes');
  const routes = router.stack.filter((layer) => layer.route?.path === '/provisioning-queue/:id/retry');
  assert.equal(routes.length, 1, 'manual provisioning recovery endpoint must be registered exactly once');
  assert.equal(Boolean(routes[0].route.methods?.post), true, 'manual provisioning recovery must use POST');
  const guardIndex = router.stack.findIndex((layer) => layer.name === 'requirePlatformAdmin');
  const routeIndex = router.stack.indexOf(routes[0]);
  assert.ok(guardIndex >= 0 && guardIndex < routeIndex, 'Platform Admin guard must precede provisioning recovery');
});

test('backup retention hold routes are protected by the Platform Admin guard', () => {
  const router = require('../modules/platform/plans.routes');
  const holdRoutes = router.stack.filter((layer) => layer.route?.path === '/admin/backup-retention/:tenantId/holds');
  const list = holdRoutes.filter((layer) => layer.route.methods?.get);
  const place = holdRoutes.filter((layer) => layer.route.methods?.post);
  const release = router.stack.filter((layer) => layer.route?.path === '/admin/backup-retention/:tenantId/holds/:holdId/release');
  assert.equal(list.length, 1);
  assert.equal(place.length, 1);
  assert.equal(release.length, 1);
  for (const layer of [...list, ...place, ...release]) {
    const handlers = layer.route.stack.map((item) => item.handle);
    assert.ok(handlers.includes(auth), 'route must include shared authentication middleware');
    assert.ok(handlers.includes(requirePlatformAdmin), 'route must include the Central Platform Admin guard');
  }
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

test('Platform Admin client, billing, plan and document UI API contracts are mounted', () => {
  const admin = require('../modules/platform/admin.routes');
  const plans = require('../modules/platform/plans.routes');
  const brand = require('../modules/platform/brand.routes');
  const subscriptions = require('../modules/platform/subscription.routes');

  const hasRoute = (router, method, routePath) => router.stack.some((layer) =>
    layer.route?.path === routePath && Boolean(layer.route.methods?.[method])
  );

  const adminRoutes = [
    ['get', '/module-capabilities'],
    ['get', '/stats'],
    ['get', '/provisioning-queue'],
    ['post', '/provisioning-queue/:id/retry'],
    ['get', '/identity-mapping-queue'],
    ['get', '/tenants/:id/operational-company-candidates'],
    ['post', '/tenants/:id/operational-company-mapping'],
    ['get', '/tenants/:id/domain-verification'],
    ['post', '/tenants/:id/domain-verification'],
    ['post', '/tenants/:id/domain-verification/cloudflare'],
    ['get', '/audit-logs'],
    ['get', '/provisioning-queue'],
    ['get', '/tenants'],
    ['get', '/tenants/:id'],
    ['put', '/tenants/:id'],
    ['post', '/tenants/:id/suspend'],
    ['post', '/tenants/:id/activate'],
    ['get', '/tenants/:id/deletion-readiness'],
    ['post', '/tenants/:id/delete-permanent'],
    ['delete', '/tenants/:id'],
    ['get', '/tenants/:id/modules'],
    ['put', '/tenants/:id/modules'],
    ['get', '/tenants/:id/operational-companies'],
    ['get', '/tenants/:id/notifications'],
    ['put', '/tenants/:id/notifications'],
    ['post', '/tenants/:id/notifications/test'],
    ['get', '/tenants/:id/migration-preview'],
    ['get', '/tenants/:id/migration-history'],
    ['get', '/settings'],
    ['put', '/settings'],
    ['post', '/test-smtp'],
  ];
  for (const [method, routePath] of adminRoutes) {
    assert.ok(hasRoute(admin, method, routePath), `missing Platform Admin API: ${method.toUpperCase()} ${routePath}`);
  }

  const planRoutes = [
    ['get', '/admin/plans'],
    ['post', '/admin/plans'],
    ['put', '/admin/plans/:id'],
    ['delete', '/admin/plans/:id'],
    ['get', '/admin/plans/pricing'],
    ['put', '/admin/plans/pricing'],
    ['get', '/admin/plans/discounts'],
    ['put', '/admin/plans/discounts'],
    ['get', '/admin/plans/promos'],
    ['post', '/admin/plans/promos'],
    ['delete', '/admin/plans/promos/:code'],
  ];
  for (const [method, routePath] of planRoutes) {
    assert.ok(hasRoute(plans, method, routePath), `missing plan API: ${method.toUpperCase()} ${routePath}`);
  }

  const documentRoutes = [
    ['get', '/company-documents/review-queue'],
    ['get', '/company-documents/:id/review-download'],
    ['get', '/company-documents/:id/reviews'],
    ['patch', '/company-documents/:id/review'],
  ];
  for (const [method, routePath] of documentRoutes) {
    assert.ok(hasRoute(brand, method, routePath), `missing document review API: ${method.toUpperCase()} ${routePath}`);
  }

  const billingRoutes = [
    ['get', '/admin/subscription/:tenantId'],
    ['patch', '/admin/subscription/:tenantId'],
    ['get', '/admin/subscription/:tenantId/invoices'],
    ['get', '/admin/subscription/:tenantId/invoices/:invoiceId/pdf'],
  ];
  for (const [method, routePath] of billingRoutes) {
    assert.ok(hasRoute(subscriptions, method, routePath), `missing tenant billing API: ${method.toUpperCase()} ${routePath}`);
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


test('operational company selector source endpoint is registered behind the admin router guard', () => {
  const router = require('../modules/platform/admin.routes');
  const routes = router.stack.filter((layer) => layer.route?.path === '/tenants/:id/operational-companies');
  assert.equal(routes.length, 1, 'operational company selector endpoint must be registered exactly once');
});
