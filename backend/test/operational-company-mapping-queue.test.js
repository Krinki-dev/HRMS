'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildOperationalCompanyMappingQueueQuery } = require('../modules/platform/operationalCompanyMappingQueue');

test('identity mapping queue lists only tenants without an assigned immutable identity', () => {
  const query = buildOperationalCompanyMappingQueueQuery({ status: 'all', limit: 25 });
  assert.match(query.sql, /operational_company_id IS NULL/);
  assert.match(query.sql, /deleted_at IS NULL/);
  assert.match(query.sql, /ORDER BY updated_at DESC, id DESC/);
  assert.equal(query.take, 25);
});

test('ready filter requires classified ready storage and no live lease', () => {
  const query = buildOperationalCompanyMappingQueueQuery({ status: 'ready' });
  assert.match(query.sql, /storage_tier IS NOT NULL/);
  assert.match(query.sql, /storage_status = 'ready'/);
  assert.match(query.sql, /db_mode IN \('cloud', 'external_cloud', 'local'\)/);
  assert.match(query.sql, /storage_lease_token IS NULL/);
  assert.match(query.sql, /storage_lease_expires_at <= NOW/);
});

test('blocked filter includes unclassified, non-ready, or leased tenants', () => {
  const query = buildOperationalCompanyMappingQueueQuery({ status: 'blocked' });
  assert.match(query.sql, /storage_tier = 'legacy_unclassified'/);
  assert.match(query.sql, /storage_status IS DISTINCT FROM 'ready'/);
  assert.match(query.sql, /storage_lease_token IS NOT NULL/);
  assert.match(query.sql, /db_mode NOT IN \('cloud', 'external_cloud', 'local'\)/);
});

test('identity queue validates filters, cursor and clamps page size', () => {
  assert.throws(() => buildOperationalCompanyMappingQueueQuery({ status: 'unknown' }), /Invalid identity mapping queue status/);
  assert.throws(() => buildOperationalCompanyMappingQueueQuery({ cursor: 'not-a-uuid' }), /Invalid identity mapping queue cursor/);
  const query = buildOperationalCompanyMappingQueueQuery({ limit: 1000 });
  assert.equal(query.take, 100);
});
