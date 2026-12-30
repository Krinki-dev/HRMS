'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const plansService = require('../modules/platform/plans.service');

function makeTransaction() {
  return {
    reads: [],
    writes: [],
    async $queryRaw(strings, ...values) {
      this.reads.push({ sql: strings.join('?'), values });
      return [];
    },
    async $executeRaw(strings, ...values) {
      this.writes.push({ sql: strings.join('?'), values });
      return 1;
    },
  };
}

test('plan catalog mutations can share the caller transaction with audit logging', async () => {
  const tx = makeTransaction();
  const plan = await plansService.savePlan({
    name: 'Integration Plan',
    slug: 'integration-plan',
    base_price_paise: 100000,
    employee_cap: 100,
    per_employee_excess_paise: 1000,
    included_modules: ['employees'],
    addon_modules: ['attendance'],
    trial_days: 0,
    sort_order: 50,
  }, tx);

  assert.match(tx.reads[0].sql, /SELECT values FROM platform_settings/);
  assert.match(tx.writes[0].sql, /INSERT INTO platform_settings/);
  assert.equal(plan.slug, 'integration-plan');
  assert.equal(tx.reads.length, 1);
  assert.equal(tx.writes.length, 1);
});

test('pricing, discount and promo mutations reuse a supplied transaction', async () => {
  const tx = makeTransaction();
  await plansService.saveModulePricing({ payroll: { price_paise: 5000, type: 'per_employee' } }, tx);
  await plansService.saveDiscounts({ tenure: [], bundle: { trigger_count: 3, pct: 0, is_stackable: false } }, tx);
  await plansService.savePromoCode({
    code: 'TXTEST',
    type: 'percent',
    value_pct: 10,
    value_paise: null,
    is_active: true,
  }, tx);

  assert.equal(tx.reads.length, 1, 'only promo save requires a read-modify-write read');
  assert.equal(tx.writes.length, 3);
  assert.ok(tx.writes.every((entry) => /INSERT INTO platform_settings/.test(entry.sql)));
});
