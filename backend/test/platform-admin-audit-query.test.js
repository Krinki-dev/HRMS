'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildPlatformAuditQuery } = require('../modules/platform/platformAdminAuditQuery');

test('platform audit query bounds page size and parameterizes filters', () => {
  const query = buildPlatformAuditQuery({
    limit: 1000,
    action: 'tenant.suspended',
    targetType: 'tenant',
  });
  assert.equal(query.take, 100);
  assert.match(query.sql, /ORDER BY created_at DESC, id DESC/i);
  assert.match(query.sql, /LIMIT 101/i);
  assert.match(query.sql, /action = \$1/i);
  assert.match(query.sql, /target_type = \$2/i);
  assert.deepEqual(query.params, ['tenant.suspended', 'tenant']);
});

test('platform audit query uses stable UUID cursor pagination', () => {
  const cursor = '11111111-1111-4111-8111-111111111111';
  const query = buildPlatformAuditQuery({ limit: 25, cursor, action: 'tenant.updated' });
  assert.equal(query.take, 25);
  assert.match(query.sql, /\(created_at, id\) < \(SELECT created_at, id FROM platform_admin_audit_logs WHERE id = \$2::uuid\)/i);
  assert.deepEqual(query.params, ['tenant.updated', cursor]);
});

test('platform audit query rejects malformed cursors and truncates filter lengths', () => {
  assert.throws(() => buildPlatformAuditQuery({ cursor: 'not-a-uuid' }), /Invalid audit cursor/);
  const query = buildPlatformAuditQuery({ action: 'x'.repeat(200), targetType: 'y'.repeat(200) });
  assert.equal(query.params[0].length, 80);
  assert.equal(query.params[1].length, 80);
});
