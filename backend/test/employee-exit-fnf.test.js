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
