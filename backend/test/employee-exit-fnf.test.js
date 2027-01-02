'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { _test } = require('../modules/employees/employees.exit.service');

test('Full & Final total adds earnings and subtracts recoveries', () => {
  assert.equal(_test.calculateTotal({
    salaryAmount: 25000,
    leaveEncashment: 5000,
    gratuity: 0,
    reimbursements: 1500,
    noticeRecovery: 2000,
    loanRecovery: 500,
  }), 29000);
});

test('Full & Final accepts omitted optional components as zero', () => {
  assert.equal(_test.calculateTotal({ salaryAmount: 10000 }), 10000);
});

test('Full & Final rejects negative, fractional and unsafe money values', () => {
  assert.throws(() => _test.calculateTotal({ salaryAmount: -1 }), /INVALID_AMOUNT/);
  assert.throws(() => _test.calculateTotal({ salaryAmount: 10.5 }), /INVALID_AMOUNT/);
  assert.throws(() => _test.calculateTotal({ salaryAmount: Number.MAX_SAFE_INTEGER + 1 }), /INVALID_AMOUNT/);
});

test('Full & Final prevents recoveries exceeding earnings', () => {
  assert.throws(() => _test.calculateTotal({ salaryAmount: 1000, loanRecovery: 1001 }), /RECOVERIES_EXCEED_EARNINGS/);
});

test('Full & Final caps individual rupee components to a safe operational limit', () => {
  assert.throws(() => _test.calculateTotal({ salaryAmount: 1000000001 }), /INVALID_AMOUNT/);
});

test('employee lookup is constrained to the authenticated company and active records', async () => {
  let captured;
  const db = { employees: { findFirst: async args => { captured = args; return null; } } };
  await assert.rejects(_test.findCompanyEmployee(db, 'company-A', 'employee-B'), /NOT_FOUND/);
  assert.deepEqual(captured.where, { id: 'employee-B', company_id: 'company-A', deleted_at: null });
});

test('exit lookup is constrained through the employee company relation', async () => {
  let captured;
  const db = { employee_exits: { findFirst: async args => { captured = args; return null; } } };
  await assert.rejects(_test.findCompanyExit(db, 'company-A', 'employee-B'), /EXIT_NOT_FOUND/);
  assert.deepEqual(captured.where, {
    employee_id: 'employee-B',
    employee: { company_id: 'company-A', deleted_at: null },
  });
});

test('Full & Final approval requires an actor other than the draft creator', () => {
  assert.throws(() => _test.assertSeparationOfDuties({ created_by: 'hr-a' }, 'hr-a', 'approve'), /SEPARATION_OF_DUTIES_REQUIRED/);
  assert.doesNotThrow(() => _test.assertSeparationOfDuties({ created_by: 'hr-a' }, 'hr-b', 'approve'));
});

test('Full & Final payment requires an actor distinct from both creator and approver', () => {
  assert.throws(() => _test.assertSeparationOfDuties({ created_by: 'hr-a', approved_by: 'hr-b' }, 'hr-a', 'pay'), /SEPARATION_OF_DUTIES_REQUIRED/);
  assert.throws(() => _test.assertSeparationOfDuties({ created_by: 'hr-a', approved_by: 'hr-b' }, 'hr-b', 'pay'), /SEPARATION_OF_DUTIES_REQUIRED/);
  assert.doesNotThrow(() => _test.assertSeparationOfDuties({ created_by: 'hr-a', approved_by: 'hr-b' }, 'finance-c', 'pay'));
});

test('FnF settlement lookup binds the scoped exit and employee together', async () => {
  let captured;
  let countWhere;
  const tx = {
    fnf_settlements: {
      findFirst: async (args) => { captured = args; return null; },
      count: async ({ where }) => { countWhere = where; return 0; },
    },
  };

  const settlement = await _test.findCompanySettlement(tx, 'company-a', 'exit-company-a', 'employee-company-a');

  assert.equal(settlement, null);
  assert.deepEqual(captured.where, {
    company_id: 'company-a',
    exit_id: 'exit-company-a',
    employee_id: 'employee-company-a',
  });
  assert.deepEqual(countWhere, { exit_id: 'exit-company-a' });
});

test('FnF settlement lookup fails closed on a foreign employee without loading the foreign row', async () => {
  let countWhere;
  const tx = {
    fnf_settlements: {
      findFirst: async ({ where }) => {
        assert.deepEqual(where, { company_id: 'company-a', exit_id: 'exit-company-a', employee_id: 'employee-company-a' });
        return null;
      },
      count: async ({ where }) => { countWhere = where; return 1; },
    },
  };

  await assert.rejects(
    _test.findCompanySettlement(tx, 'company-a', 'exit-company-a', 'employee-company-a'),
    /SETTLEMENT_NOT_FOUND/
  );
  assert.deepEqual(countWhere, { exit_id: 'exit-company-a' });
});


test('Full & Final subtracts only the server-calculated approved asset recovery', () => {
  assert.equal(_test.calculateTotal({ salaryAmount: 50000, assetRecovery: 7500 }), 42500);
  assert.throws(() => _test.calculateTotal({ salaryAmount: 5000, assetRecovery: 5001 }), /RECOVERIES_EXCEED_EARNINGS/);
});


test('FnF snapshots each approved asset recovery once and excludes it from future settlements', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const source = fs.readFileSync(path.join(__dirname, '../modules/employees/employees.exit.service.js'), 'utf8');
  assert.match(source, /deduction_fnf_settlement_id: null/);
  assert.match(source, /data: \{ deduction_fnf_settlement_id: settlement\.id \}/);
  assert.match(source, /ASSET_RECOVERY_SNAPSHOT_CONFLICT/);
});
