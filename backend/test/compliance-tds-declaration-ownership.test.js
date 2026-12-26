'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const complianceService = require('../modules/compliance/compliance.service');

const ACTIVE_STATUSES = ['active', 'probation', 'notice'];

test('TDS declaration read validates employee company, active state and deletion before child lookup', async () => {
  let childRead = false;
  const db = {
    employees: {
      findFirst: async ({ where }) => {
        assert.equal(where.id, 'employee-a');
        assert.equal(where.company_id, 'company-a');
        assert.equal(where.deleted_at, null);
        assert.deepEqual(where.status.in, ACTIVE_STATUSES);
        return { id: 'employee-a' };
      },
    },
    tds_declarations: { findFirst: async ({ where }) => { childRead = true; return { id: 'declaration-a', ...where }; } },
  };
  const result = await complianceService.getMyDeclaration(db, 'employee-a', 'company-a', '2026-27');
  assert.equal(result.id, 'declaration-a');
  assert.equal(childRead, true);
});

test('TDS declaration read rejects a foreign, deleted or terminal employee before child lookup', async () => {
  let childRead = false;
  const db = {
    employees: { findFirst: async ({ where }) => { assert.deepEqual(where.status.in, ACTIVE_STATUSES); return null; } },
    tds_declarations: { findFirst: async () => { childRead = true; return null; } },
  };
  await assert.rejects(complianceService.getMyDeclaration(db, 'employee-b', 'company-a', '2026-27'), /NOT_FOUND/);
  assert.equal(childRead, false);
});

test('TDS declaration save validates active employee ownership inside the write transaction', async () => {
  let childWrite = false;
  const tx = {
    employees: { findFirst: async ({ where }) => {
      assert.equal(where.id, 'employee-a');
      assert.equal(where.company_id, 'company-a');
      assert.deepEqual(where.status.in, ACTIVE_STATUSES);
      return null;
    } },
    tds_declarations: {
      findFirst: async () => { childWrite = true; return null; },
      create: async () => { childWrite = true; return { id: 'declaration-a' }; },
    },
  };
  const db = { $transaction: (callback) => callback(tx) };
  await assert.rejects(complianceService.saveDeclaration(db, 'employee-a', 'company-a', { financialYear: '2026-27' }), /NOT_FOUND/);
  assert.equal(childWrite, false);
});
