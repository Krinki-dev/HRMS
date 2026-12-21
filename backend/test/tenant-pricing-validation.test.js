'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateTenantPricingUpdate } = require('../modules/platform/tenantPricingValidation');

test('tenant pricing validation accepts bounded snake_case pricing fields and modules', () => {
  const result = validateTenantPricingUpdate({
    base_price_paise: 149900,
    discount_base_pct: 10.5,
    discount_bundle_pct: 5,
    bundle_trigger_count: 3,
    is_stackable: false,
    modules: [
      { name: 'employees', isActive: true, customPricePaise: null },
      { name: 'payroll', isActive: true, customPricePaise: 5000 },
    ],
  });

  assert.equal(result.data.base_price_paise, 149900);
  assert.deepEqual(result.changedFields, [
    'base_price_paise', 'discount_base_pct',
    'discount_bundle_pct', 'bundle_trigger_count', 'is_stackable',
  ]);
  assert.equal(result.modules[1].customPricePaise, 5000);
});

test('tenant pricing validation rejects legacy employee cap and overage fields', () => {
  assert.throws(() => validateTenantPricingUpdate({ employeeCap: 25 }), /Unsupported pricing field/);
  assert.throws(() => validateTenantPricingUpdate({ per_employee_excess_paise: 5000 }), /Unsupported pricing field/);
  const result = validateTenantPricingUpdate({
    basePricePaise: 0,
    offerExpiryDate: '2027-01-31T00:00:00.000Z',
    finalOverridePaise: null,
  });
  assert.equal(result.data.base_price_paise, 0);
  assert.ok(result.data.offer_expiry_date instanceof Date);
  assert.equal(result.data.final_override_paise, null);
});

test('tenant pricing validation rejects invalid percentages, negative prices and unknown fields', () => {
  assert.throws(() => validateTenantPricingUpdate({ discount_base_pct: 101 }), /between 0 and 100/);
  assert.throws(() => validateTenantPricingUpdate({ base_price_paise: -1 }), /whole number/);
  assert.throws(() => validateTenantPricingUpdate({ is_admin: true }), /Unsupported pricing field/);
});

test('tenant pricing validation rejects malformed and duplicate module entitlements', () => {
  assert.throws(() => validateTenantPricingUpdate({
    modules: [{ name: 'employees', isActive: true }, { name: 'employees', isActive: false }],
  }), /valid and unique/);
  assert.throws(() => validateTenantPricingUpdate({
    modules: [{ name: 'employees', isActive: 'yes' }],
  }), /boolean isActive/);
  assert.throws(() => validateTenantPricingUpdate({
    modules: [{ name: 'payroll', isActive: true, customPricePaise: -10 }],
  }), /whole number/);
});
