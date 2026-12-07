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
