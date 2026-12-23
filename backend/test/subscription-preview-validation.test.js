'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeSubscriptionPreviewInput } = require('../modules/platform/subscriptionPreviewValidation');

test('subscription preview preserves snake_case billing config and custom module prices', () => {
  const result = normalizeSubscriptionPreviewInput({
    config: {
      base_price_paise: 149900,
      discount_base_pct: 10,
      discount_bundle_pct: 5,
      bundle_trigger_count: 3,
      is_stackable: false,
    },
    activeModules: [{ module_name: 'employees', custom_price_paise: 2500 }],
    employeeCount: 25,
  });

  assert.equal(result.config.base_price_paise, 149900);
  assert.equal(result.config.employee_cap, null);
  assert.equal(result.config.per_employee_excess_paise, 0);
  assert.equal(result.config.discount_base_pct, 10);
  assert.deepEqual(result.activeModules, [{ module_name: 'employees', custom_price_paise: 2500 }]);
  assert.equal(result.employeeCount, 25);
});

test('subscription preview supports camelCase config and string module names', () => {
  const result = normalizeSubscriptionPreviewInput({
    config: { basePricePaise: 10000, discountBasePct: 5, isStackable: true },
    activeModules: ['payroll'],
    employeeCount: 10,
  });
  assert.equal(result.config.base_price_paise, 10000);
  assert.equal(result.config.discount_base_pct, 5);
  assert.deepEqual(result.activeModules, [{ module_name: 'payroll', custom_price_paise: null }]);
});

test('subscription preview rejects invalid module names and employee counts', () => {
  assert.throws(() => normalizeSubscriptionPreviewInput({
    config: { base_price_paise: 1000 }, activeModules: ['not-a-module'], employeeCount: 0,
  }), /module name is invalid/);
  assert.throws(() => normalizeSubscriptionPreviewInput({
    config: { base_price_paise: 1000 }, activeModules: [], employeeCount: -1,
  }), /Employee count must be a whole number/);
});
