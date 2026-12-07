'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { recordPlatformAdminAudit } = require('../modules/platform/platformAdminAudit');

test('platform audit accepts provisioning recovery with outcome metadata', async () => {
  let values;
  const tx = {
    async $executeRaw(strings, ...args) {
      values = args;
      assert.match(strings.join('?'), /INSERT INTO public\.platform_admin_audit_logs/i);
      return 1;
    },
  };
  await recordPlatformAdminAudit(tx, {
    user: { id: '11111111-1111-4111-8111-111111111111', email: 'ADMIN@example.test' },
    headers: { 'user-agent': 'unit-test' },
  }, {
    action: 'provisioning.retry',
    targetType: 'tenant',
    targetId: '22222222-2222-4222-8222-222222222222',
    reason: 'Recover tenant after activation failure',
    metadata: { outcome: 'activated_existing_bootstrap' },
  });
  assert.equal(values[2], 'provisioning.retry');
  assert.equal(values[1], 'admin@example.test');
  assert.deepEqual(JSON.parse(values[6]), { outcome: 'activated_existing_bootstrap' });
});
