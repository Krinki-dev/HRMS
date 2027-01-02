'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { recordPlatformAdminAudit } = require('../modules/platform/platformAdminAudit');

function makeTx() {
  return {
    values: null,
    sql: '',
    async $executeRaw(strings, ...values) {
      this.sql = strings.join('?');
      this.values = values;
      return 1;
    },
  };
}

test('platform admin audit records actor, action, target, reason and safe metadata', async () => {
  const tx = makeTx();
  await recordPlatformAdminAudit(tx, {
    user: { id: '11111111-1111-4111-8111-111111111111', email: 'ADMIN@EXAMPLE.TEST' },
    ip: '192.0.2.10',
    headers: { 'user-agent': 'test-agent' },
  }, {
    action: 'tenant.suspended',
    targetType: 'tenant',
    targetId: '22222222-2222-4222-8222-222222222222',
    reason: 'Abuse report reviewed',
    metadata: { changedFields: ['is_active', 'suspension_reason'] },
  });

  assert.match(tx.sql, /INSERT INTO public\.platform_admin_audit_logs/i);
  assert.equal(tx.values[0], '11111111-1111-4111-8111-111111111111');
  assert.equal(tx.values[1], 'admin@example.test');
  assert.equal(tx.values[2], 'tenant.suspended');
  assert.equal(tx.values[3], 'tenant');
  assert.equal(tx.values[4], '22222222-2222-4222-8222-222222222222');
  assert.equal(tx.values[5], 'Abuse report reviewed');
  assert.deepEqual(JSON.parse(tx.values[6]), { changedFields: ['is_active', 'suspension_reason'] });
  assert.equal(tx.values[7], '192.0.2.10');
  assert.equal(tx.values[8], 'test-agent');
});

test('platform audit rejects missing actor identity and unsupported actions', async () => {
  const tx = makeTx();
  await assert.rejects(
    recordPlatformAdminAudit(tx, { user: { id: 'id' } }, { action: 'tenant.updated', targetType: 'tenant' }),
    /identity is required/
  );
  await assert.rejects(
    recordPlatformAdminAudit(tx, { user: { id: '11111111-1111-4111-8111-111111111111', email: 'admin@example.test' } }, { action: 'tenant.deleted', targetType: 'tenant' }),
    /Unsupported platform audit action/
  );
});

test('platform audit bounds user-agent and IP fields and normalizes empty metadata', async () => {
  const tx = makeTx();
  await recordPlatformAdminAudit(tx, {
    user: { id: '11111111-1111-4111-8111-111111111111', email: 'admin@example.test' },
    ip: 'x'.repeat(100),
    get: () => 'y'.repeat(700),
  }, { action: 'tenant.activated', targetType: 'tenant' });

  assert.equal(tx.values[6], '{}');
  assert.equal(tx.values[7].length, 64);
  assert.equal(tx.values[8].length, 500);
});

test('platform audit accepts the complete Platform Admin mutation catalog', async () => {
  const tx = makeTx();
  const actor = {
    user: { id: '11111111-1111-4111-8111-111111111111', email: 'admin@example.test' },
    headers: {},
  };
  const events = [
    { action: 'tenant.soft_deleted', targetType: 'tenant', targetId: '22222222-2222-4222-8222-222222222222', metadata: { changedFields: ['deleted_at'] } },
    { action: 'tenant.modules.updated', targetType: 'tenant', targetId: '22222222-2222-4222-8222-222222222222', metadata: { changedModules: [{ name: 'employees', isActive: true }] } },
    { action: 'tenant.pricing.updated', targetType: 'tenant', targetId: '22222222-2222-4222-8222-222222222222', metadata: { changedFields: ['base_price_paise'] } },
    { action: 'platform.settings.updated', targetType: 'platform_settings', metadata: { section: 'Email / SMTP', changedFields: ['smtpHost'] } },
    { action: 'plan.created', targetType: 'plan', targetId: '33333333-3333-4333-8333-333333333333', metadata: { changedFields: ['name', 'slug'] } },
    { action: 'plan.updated', targetType: 'plan', targetId: '33333333-3333-4333-8333-333333333333', metadata: { changedFields: ['base_price_paise'] } },
    { action: 'plan.deactivated', targetType: 'plan', targetId: '33333333-3333-4333-8333-333333333333', metadata: { changedFields: ['is_active'] } },
    { action: 'plan.pricing.updated', targetType: 'module_pricing', metadata: { modules: ['payroll'] } },
    { action: 'plan.discounts.updated', targetType: 'discount_config', metadata: { changedFields: ['tenure'] } },
    { action: 'plan.promo.saved', targetType: 'promo_code', metadata: { code: 'TEST10', type: 'percent', isActive: true } },
    { action: 'plan.promo.deleted', targetType: 'promo_code', metadata: { code: 'TEST10' } },
    { action: 'company_document.reviewed', targetType: 'company_document', targetId: '44444444-4444-4444-8444-444444444444', metadata: { fromStatus: 'submitted', toStatus: 'approved' } },
    { action: 'tenant.notifications.updated', targetType: 'tenant', targetId: '22222222-2222-4222-8222-222222222222', metadata: { changedFields: ['email_host'], emailSecretUpdated: true } },
    { action: 'tenant.notifications.smtp_test_sent', targetType: 'tenant', targetId: '22222222-2222-4222-8222-222222222222', metadata: { deliveryVerified: true } },
    { action: 'platform.smtp_test_sent', targetType: 'platform_settings', metadata: { deliveryVerified: true } },
    { action: 'backup.retention_hold.placed', targetType: 'tenant', targetId: '22222222-2222-4222-8222-222222222222', metadata: { holdId: '55555555-5555-4555-8555-555555555555', reason: 'Legal hold requested by counsel' } },
    { action: 'backup.retention_hold.released', targetType: 'tenant', targetId: '22222222-2222-4222-8222-222222222222', metadata: { holdId: '55555555-5555-4555-8555-555555555555', reason: 'Legal hold released after review' } },
  ];

  for (const event of events) {
    await recordPlatformAdminAudit(tx, actor, event);
    assert.match(tx.sql, /INSERT INTO public\.platform_admin_audit_logs/i);
    assert.equal(tx.values[2], event.action);
  }
});
