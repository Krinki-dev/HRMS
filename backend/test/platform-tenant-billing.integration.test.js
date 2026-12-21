'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { centralPrisma } = require('../shared/utils/centralPrisma');
const { withPlatformAdminRLS } = require('../shared/utils/rlsContext');
const { updateTenantPricing } = require('../modules/platform/subscription.controller');

function responseRecorder() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('Platform Admin billing changes and audit events commit or roll back together on PostgreSQL', {
  skip: !process.env.CENTRAL_DATABASE_URL && 'CENTRAL_DATABASE_URL is not configured',
}, async () => {
  const tenantId = randomUUID();
  const adminId = randomUUID();
  const subdomain = `billing-ci-${tenantId.slice(0, 8)}`;

  await withPlatformAdminRLS(centralPrisma, async (tx) => {
    await tx.tenants.create({
      data: { id: tenantId, name: 'Billing Integration Fixture', subdomain, is_active: true },
    });
    await tx.tenant_pricing_configs.create({
      data: { tenant_id: tenantId, base_price_paise: 100000, employee_cap: 100 },
    });
  });

  try {
    const failedResponse = responseRecorder();
    await updateTenantPricing({
      params: { tenantId },
      body: { base_price_paise: 250000 },
      user: { id: 'not-a-uuid', email: 'admin@example.test' },
      headers: {},
      ip: '127.0.0.1',
    }, failedResponse);

    assert.equal(failedResponse.statusCode, 500, 'invalid audit actor must fail the transaction');
    const unchanged = await withPlatformAdminRLS(centralPrisma, (tx) =>
      tx.tenant_pricing_configs.findUnique({ where: { tenant_id: tenantId } })
    );
    assert.equal(unchanged.base_price_paise, 100000, 'pricing update must roll back when audit insert fails');

    const successResponse = responseRecorder();
    await updateTenantPricing({
      params: { tenantId },
      body: {
        base_price_paise: 275000,
        employee_cap: 250,
        employee_cap: 250,
        discount_base_pct: 7.5,
        modules: [
          { name: 'employees', isActive: true, customPricePaise: 1200 },
          { name: 'payroll', isActive: false, customPricePaise: null },
        ],
      },
      user: { id: adminId, email: 'platform-admin@example.test', is_platform_admin: true },
      headers: { 'user-agent': 'platform-billing-integration-test' },
      ip: '127.0.0.1',
    }, successResponse);

    assert.equal(successResponse.statusCode, 200);
    assert.equal(successResponse.body.success, true);
    assert.equal(successResponse.body.data.base_price_paise, 275000);

    const result = await withPlatformAdminRLS(centralPrisma, async (tx) => {
      const config = await tx.tenant_pricing_configs.findUnique({ where: { tenant_id: tenantId } });
      const modules = await tx.tenant_modules.findMany({ where: { tenant_id: tenantId } });
      const audit = await tx.platform_admin_audit_logs.findMany({
        where: { actor_user_id: adminId, target_id: tenantId },
        orderBy: { created_at: 'asc' },
      });
      return { config, modules, audit };
    });

    assert.equal(result.config.base_price_paise, 275000);
    assert.equal(result.config.employee_cap, 250);
    assert.equal(result.modules.find((module) => module.module_name === 'employees')?.custom_price_paise, 1200);
    assert.equal(result.modules.find((module) => module.module_name === 'payroll')?.is_active, false);
    assert.deepEqual(result.audit.map((event) => event.action).sort(), ['tenant.modules.updated', 'tenant.pricing.updated']);
  } finally {
    await withPlatformAdminRLS(centralPrisma, (tx) =>
      tx.tenants.delete({ where: { id: tenantId } }).catch(() => null)
    );
  }
});
