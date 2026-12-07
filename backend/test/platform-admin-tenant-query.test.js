'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildTenantListQuery, normalizeLimit, isValidTenantCursor } = require('../modules/platform/adminTenantQuery');

test('tenant list pagination clamps limits to a safe range', () => {
  assert.equal(normalizeLimit(undefined), 20);
  assert.equal(normalizeLimit('0'), 20);
  assert.equal(normalizeLimit('-4'), 1);
  assert.equal(normalizeLimit('1000'), 100);
  assert.equal(normalizeLimit('not-a-number'), 20);
});

test('tenant list cursor uses a stable created_at and id tuple', () => {
  const query = buildTenantListQuery({
    status: 'all',
    limit: '25',
    cursor: '123e4567-e89b-12d3-a456-426614174000',
  });
  assert.match(query.sql, /\(created_at, id\) < \(SELECT created_at, id FROM tenants WHERE id = \$1::uuid/);
  assert.match(query.sql, /ORDER BY created_at DESC, id DESC LIMIT 26$/);
  assert.deepEqual(query.params, ['123e4567-e89b-12d3-a456-426614174000']);
  assert.equal(query.take, 25);
});

test('tenant list search and plan filters remain parameterized and bounded', () => {
  const query = buildTenantListQuery({
    status: 'active',
    plan: 'pro',
    search: '  acme%_company  ',
    limit: 500,
  });
  assert.match(query.sql, /is_active = true/);
  assert.match(query.sql, /plan = \$1/);
  assert.match(query.sql, /name ILIKE \$2/);
  assert.deepEqual(query.params, ['pro', '%acme%_company%']);
  assert.equal(query.take, 100);
  assert.match(query.sql, /LIMIT 101$/);
});

test('suspended status is company-filtered and deleted tenants are always excluded', () => {
  const query = buildTenantListQuery({ status: 'suspended' });
  assert.match(query.sql, /deleted_at IS NULL/);
  assert.match(query.sql, /is_active = false/);
});

test('tenant list cursor accepts UUIDs and rejects arbitrary SQL-like input', () => {
  assert.equal(isValidTenantCursor('123e4567-e89b-12d3-a456-426614174000'), true);
  assert.equal(isValidTenantCursor(undefined), true);
  assert.equal(isValidTenantCursor("' OR 1=1 --"), false);
});
