'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { calculatePriceFromCatalog } = require('../modules/platform/plans.service');

test('employee count never creates a fixed-plan cap or overage charge', () => {
  const catalog = {
    plans: [{
      id: 'fixed-plan',
      slug: 'fixed',
      name: 'Fixed',
      is_active: true,
      base_price_paise: 10000,
      employee_cap: 1,
      per_employee_excess_paise: 5000,
      included_modules: [],
      addon_modules: [],
    }],
    modulePricing: {},
    discounts: { tenure: [], bundle: {} },
    planSlug: 'fixed',
    selectedAddons: [],
    billingMonths: 1,
  };

  const oneEmployee = calculatePriceFromCatalog({ ...catalog, employeeCount: 1 });
  const manyEmployees = calculatePriceFromCatalog({ ...catalog, employeeCount: 1000 });

  assert.equal(oneEmployee.breakdown.excess_paise, 0);
  assert.equal(manyEmployees.breakdown.excess_paise, 0);
  assert.equal(oneEmployee.breakdown.monthly_subtotal, 10000);
  assert.equal(manyEmployees.breakdown.monthly_subtotal, 10000);
  assert.equal(manyEmployees.total_paise, oneEmployee.total_paise);
});
