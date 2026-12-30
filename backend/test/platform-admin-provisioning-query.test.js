'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildProvisioningQueueQuery } = require('../modules/platform/adminProvisioningQuery');

test('provisioning queue includes failed and expired inactive tenants only', () => {
  const query = buildProvisioningQueueQuery();
  assert.match(query.sql, /deleted_at IS NULL/);
  assert.match(query.sql, /is_active = false/);
  assert.match(query.sql, /storage_status = 'failed'/);
  assert.match(query.sql, /storage_lease_expires_at <= NOW\(\)/);
  assert.match(query.sql, /storage_status = 'failed' AND storage_lease_token IS NULL/);
  assert.match(query.sql, /storage_status = 'provisioning' AND storage_lease_token IS NOT NULL AND storage_lease_expires_at IS NOT NULL/);
  assert.match(query.sql, /provisioning_attempts < 5/);
  assert.match(query.sql, /ORDER BY updated_at DESC, id DESC/);
  assert.equal(query.take, 20);
});

test('provisioning queue supports bounded failed and expired filters', () => {
  const failed = buildProvisioningQueueQuery({ status: 'failed', limit: 500 });
  const expired = buildProvisioningQueueQuery({ status: 'expired', limit: 5 });

  assert.match(failed.sql, /storage_status = 'failed'/);
  assert.equal(failed.take, 100);
  assert.match(expired.sql, /storage_status = 'provisioning'/);
  assert.equal(expired.take, 5);
});

test('provisioning queue cursor is UUID validated and parameterized', () => {
  const cursor = '11111111-1111-4111-8111-111111111111';
  const query = buildProvisioningQueueQuery({ cursor });
  assert.match(query.sql, /\(updated_at, id\) < \(SELECT updated_at, id FROM tenants WHERE id = \$1::uuid/);
  assert.deepEqual(query.params, [cursor]);
  assert.throws(() => buildProvisioningQueueQuery({ cursor: 'invalid' }), /Invalid provisioning queue cursor/);
});

test('provisioning queue rejects unsupported state filters', () => {
  assert.throws(() => buildProvisioningQueueQuery({ status: 'ready' }), /Invalid provisioning queue status/);
});
