'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateModulePricing, validateDiscountConfig } = require('../modules/platform/platformPlanConfigValidation');

test('accepts valid module pricing and normalizes optional labels', () => {
  assert.deepEqual(validateModulePricing({
    payroll: { price_paise: 5000, type: 'per_employee', label: ' Payroll ', desc: ' Payroll ' },
  }), {
    payroll: { price_paise: 5000, type: 'per_employee', label: 'Payroll', desc: 'Payroll' },
  });
});

test('rejects unknown modules, negative amounts, unsupported types and oversized labels', () => {
  assert.throws(() => validateModulePricing({ mystery: { price_paise: 1, type: 'flat' } }), /Unsupported module/);
  assert.throws(() => validateModulePricing({ payroll: { price_paise: -1, type: 'flat' } }), /whole amount/);
  assert.throws(() => validateModulePricing({ payroll: { price_paise: 1, type: 'per_month' } }), /flat or per_employee/);
  assert.throws(() => validateModulePricing({ payroll: { price_paise: 1, type: 'flat', label: 'x'.repeat(81) } }), /Label/);
});

test('accepts valid discounts including the supported three-month term', () => {
  assert.deepEqual(validateDiscountConfig({
    tenure: [{ months: 3, label: '3 Months', pct: 3, note: '' }],
    bundle: { trigger_count: 3, pct: 15, note: 'Bundle', is_stackable: false },
  }), {
    tenure: [{ months: 3, label: '3 Months', pct: 3, note: '' }],
    bundle: { trigger_count: 3, pct: 15, is_stackable: false, note: 'Bundle' },
  });
});

test('rejects out-of-range percentages, duplicate billing periods and invalid bundle rules', () => {
  assert.throws(() => validateDiscountConfig({
    tenure: [{ months: 12, label: 'Annual', pct: 101 }],
    bundle: { trigger_count: 3, pct: 15, is_stackable: false },
  }), /between 0 and 100/);
  assert.throws(() => validateDiscountConfig({
    tenure: [{ months: 6, label: 'Half-year', pct: 5 }, { months: 6, label: 'Duplicate', pct: 6 }],
    bundle: { trigger_count: 3, pct: 15, is_stackable: false },
  }), /unique supported periods/);
  assert.throws(() => validateDiscountConfig({
    tenure: [],
    bundle: { trigger_count: 0, pct: 15, is_stackable: false },
  }), /trigger count/);
});

test('rejects unexpected configuration keys rather than persisting arbitrary JSON', () => {
  assert.throws(() => validateModulePricing({ payroll: { price_paise: 1, type: 'flat', injected: true } }), /unsupported fields/);
  assert.throws(() => validateDiscountConfig({
    tenure: [], bundle: { trigger_count: 3, pct: 15, is_stackable: false }, unexpected: true,
  }), /supported tenure list/);
});
