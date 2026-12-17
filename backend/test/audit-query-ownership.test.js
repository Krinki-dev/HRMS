'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildAuditWhere } = require('../modules/audit/auditQuery');

test('audit list filters always bind the authenticated company', () => {
  const where = buildAuditWhere({ companyId: 'company-a', canSeeSensitive: true });
  assert.deepEqual(where, { company_id: 'company-a' });
});

test('audit filters compose with company ownership and sensitive-event restrictions', () => {
  const where = buildAuditWhere({
    companyId: 'company-a',
    module: 'employees',
    action: 'update',
    userId: 'user-a',
    recordId: 'employee-a',
    from: '2026-12-01',
    to: '2026-12-17',
    search: 'salary',
    canSeeSensitive: false,
  });

  assert.equal(where.company_id, 'company-a');
  assert.equal(where.module, 'employees');
  assert.equal(where.action, 'update');
  assert.equal(where.user_id, 'user-a');
  assert.equal(where.record_id, 'employee-a');
  assert.equal(where.created_at.gte.toISOString(), '2026-12-01T00:00:00.000Z');
  assert.equal(where.created_at.lte.toISOString(), '2026-12-17T23:59:59.999Z');
  assert.deepEqual(where.AND, [{ action: { not: 'view_sensitive' } }]);
  assert.deepEqual(where.OR, [
    { new_values: { contains: 'salary' } },
    { old_values: { contains: 'salary' } },
    { record_id: { contains: 'salary' } },
  ]);
});

test('non-admin cannot request sensitive-only events by overriding the action filter', () => {
  const where = buildAuditWhere({
    companyId: 'company-a',
    action: 'view_sensitive',
    canSeeSensitive: false,
  });

  assert.equal(where.company_id, 'company-a');
  assert.equal(where.action, 'view_sensitive');
  assert.deepEqual(where.AND, [{ action: { not: 'view_sensitive' } }]);
});
