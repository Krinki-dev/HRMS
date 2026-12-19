'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const expenses = require('../modules/expenses/expenses.service');

const COMPANY_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

test('expense claim detail is company-filtered before claim and item data is loaded', async () => {
  let sql = '';
  let values = [];
  let claimRead = false;
  const db = {
    $queryRaw: async (strings, ...params) => {
      sql = strings.join('');
      values = params;
      return [];
    },
    expense_claims: {
      findFirst: async () => { claimRead = true; return null; },
    },
  };

  await assert.rejects(
    expenses.getClaim(db, 'claim-b', 'employee-a', COMPANY_A),
    /NOT_FOUND/
  );

  assert.match(sql, /INNER JOIN employees AS e ON e\.id = ec\.employee_id/);
  assert.match(sql, /ec\.id =/);
  assert.match(sql, /e\.company_id =/);
  assert.match(sql, /e\.deleted_at IS NULL/);
  assert.deepEqual(values, ['claim-b', COMPANY_A]);
  assert.equal(claimRead, false, 'foreign claim and item data must not be loaded');
});
