'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { permanentlyDeleteTenant } = require('../modules/platform/tenantDeletion.service');

const tenantId = '2c6b9b7a-8d52-4b2f-9d47-8c1e6b8b1a10';

test('permanent tenant deletion fails closed until independent restore verification and approval exist', async () => {
  let writes = 0;
  const centralDb = {
    async $queryRaw() {
      return [{
        id: tenantId,
        name: 'Safety Fixture',
        subdomain: 'safety-fixture',
        storage_tier: 'dedicated_schema',
        storage_status: 'ready',
        schema_name: 'tenant_2c6b9b7a8d524b2f9d478c1e6b8b1a10',
        db_mode: 'cloud',
      }];
    },
    async $executeRaw() {
      writes += 1;
    },
  };

  await assert.rejects(
    permanentlyDeleteTenant({
      centralDb,
      tenantId,
      actorEmail: 'admin@example.test',
      reason: 'Approved deletion safety test',
    }),
    (error) => {
      assert.equal(error.code, 'RESTORE_VERIFICATION_REQUIRED');
      assert.equal(error.status, 409);
      return true;
    }
  );

  assert.equal(writes, 0, 'no central tenant records may be deleted while the safety gate is closed');
});
