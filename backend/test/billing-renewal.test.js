'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  addCalendarMonthsClamped,
  getMonthlyRenewalPeriod,
  buildRenewalInvoiceNumber,
  getLaterExpiry,
  getSubscriptionExpiry,
  calculateMonthlyRenewalFromSnapshot,
  buildRenewalSnapshotFromCheckoutMetadata,
} = require('../modules/platform/billingRenewal');

test('does not create a renewal invoice before paid-through time', () => {
  assert.equal(getMonthlyRenewalPeriod('2026-12-01T12:00:00.000Z', '2026-12-01T11:59:59.999Z'), null);
});

test('does not invent a renewal period for legacy paid tenants with no expiry', () => {
  assert.equal(getMonthlyRenewalPeriod(null, '2026-12-01T00:00:00.000Z'), null);
});

test('anchors a renewal period to a mid-month paid-through timestamp', () => {
  const period = getMonthlyRenewalPeriod('2026-11-25T10:30:00.000Z', '2026-11-25T10:30:00.000Z');
  assert.equal(period.startAt.toISOString(), '2026-11-25T10:30:00.000Z');
  assert.equal(period.expiresAt.toISOString(), '2026-12-25T10:30:00.000Z');
  assert.equal(period.periodStart.toISOString(), '2026-11-25T00:00:00.000Z');
  assert.equal(period.periodEnd.toISOString(), '2026-12-24T00:00:00.000Z');
});

test('clamps month-end renewal dates instead of overflowing into the following month', () => {
  assert.equal(addCalendarMonthsClamped('2026-01-31T09:00:00.000Z', 1).toISOString(), '2026-02-28T09:00:00.000Z');
  assert.equal(addCalendarMonthsClamped('2028-01-31T09:00:00.000Z', 1).toISOString(), '2028-02-29T09:00:00.000Z');
});

test('uses the prior calendar day as the inclusive invoice period end for timed expiry', () => {
  const period = getMonthlyRenewalPeriod('2026-11-25T10:30:00.000Z', '2026-11-25T10:30:00.000Z');
  assert.equal(period.periodEnd.toISOString(), '2026-12-24T00:00:00.000Z');
});

test('uses a deterministic invoice number for duplicate daily cron runs', () => {
  const first = buildRenewalInvoiceNumber('acme-india', '2026-11-25T00:00:00.000Z');
  const second = buildRenewalInvoiceNumber('acme-india', '2026-11-25T00:00:00.000Z');
  assert.equal(first, 'REN-ACMEINDIA-20261125');
  assert.equal(second, first);
});

test('extends from the later of current paid-through date and invoice snapshot', () => {
  assert.equal(
    getLaterExpiry('2026-12-25T00:00:00.000Z', '2026-12-20T00:00:00.000Z').toISOString(),
    '2026-12-25T00:00:00.000Z'
  );
  assert.equal(
    getLaterExpiry('2026-11-25T00:00:00.000Z', '2026-12-25T00:00:00.000Z').toISOString(),
    '2026-12-25T00:00:00.000Z'
  );
});

test('extends a paid subscription from its future paid-through date', () => {
  assert.equal(
    getSubscriptionExpiry('2027-01-31T10:00:00.000Z', 1, '2026-12-08T10:00:00.000Z').toISOString(),
    '2027-02-28T10:00:00.000Z'
  );
});

test('starts a new or already-expired subscription from the current time', () => {
  assert.equal(
    getSubscriptionExpiry('2026-11-30T10:00:00.000Z', 1, '2026-12-08T10:00:00.000Z').toISOString(),
    '2027-01-08T10:00:00.000Z'
  );
  assert.equal(
    getSubscriptionExpiry(null, 12, '2026-12-08T10:00:00.000Z').toISOString(),
    '2027-12-08T10:00:00.000Z'
  );
});

test('rejects invalid subscription terms instead of silently calculating an expiry', () => {
  for (const months of [0, -1, 1.5, 25, 'invalid']) {
    assert.throws(() => getSubscriptionExpiry(null, months, '2026-12-08T10:00:00.000Z'));
  }
});


test('calculates renewal from the paid checkout snapshot, not active module inventory or seat capacity', () => {
  const result = calculateMonthlyRenewalFromSnapshot({
    version: 1,
    planSlug: 'pro',
    employeeCount: 25,
    baseMonthlyPaise: 349900,
    bundleDiscountPct: 15,
    addons: [
      { module: 'fieldforce', type: 'per_employee', unitPaise: 2500, monthlyPaise: 62500 },
      { module: 'recruitment', type: 'flat', unitPaise: 120000, monthlyPaise: 120000 },
    ],
  });
  assert.equal(result.breakDown.modules.total, 182500);
  assert.equal(result.breakDown.base.final, 349900);
  assert.equal(result.breakDown.discounts.amount, 79860);
  assert.equal(result.breakDown.tax.amount, 81457);
  assert.equal(result.finalPrice, 533997);
  assert.equal(result.breakDown.employeeCount, 25);
});

test('rejects a malformed or inconsistent renewal snapshot rather than guessing from max_employees', () => {
  assert.throws(() => calculateMonthlyRenewalFromSnapshot(null), /snapshot/);
  assert.throws(() => calculateMonthlyRenewalFromSnapshot({
    version: 1, planSlug: 'pro', employeeCount: 25, baseMonthlyPaise: 349900,
    bundleDiscountPct: 0,
    addons: [{ module: 'fieldforce', type: 'per_employee', unitPaise: 2500, monthlyPaise: 2500 }],
  }), /inconsistent/);
});

test('does not apply one-time promo or prepaid tenure discounts to monthly renewal snapshots', () => {
  const result = calculateMonthlyRenewalFromSnapshot({
    version: 1, planSlug: 'pro', employeeCount: 1, baseMonthlyPaise: 10000,
    bundleDiscountPct: 0, addons: [],
    prepaidTenureDiscountPct: 20, promoDeductionPaise: 5000,
  });
  assert.equal(result.breakDown.discounts.amount, 0);
  assert.equal(result.finalPrice, 11800);
});


test('rebuilds a valid renewal snapshot from an older captured checkout order', () => {
  const snapshot = buildRenewalSnapshotFromCheckoutMetadata({
    planSlug: 'pro',
    selectedAddons: ['fieldforce'],
    employeeCount: 25,
    price: {
      breakdown: {
        base_monthly_paise: 349900,
        bundle_discount_pct: 0,
        addons: [{ module: 'fieldforce', type: 'per_employee', unit_paise: 2500, monthly_paise: 62500 }],
      },
    },
  });
  assert.deepEqual(snapshot, {
    version: 1,
    planSlug: 'pro',
    employeeCount: 25,
    baseMonthlyPaise: 349900,
    bundleDiscountPct: 0,
    addons: [{ module: 'fieldforce', type: 'per_employee', unitPaise: 2500, monthlyPaise: 62500 }],
  });
});

test('requires legacy checkout metadata total to match the captured payment order amount', () => {
  const metadata = {
    planSlug: 'pro',
    selectedAddons: ['fieldforce'],
    employeeCount: 25,
    price: {
      total_paise: 500000,
      breakdown: {
        base_monthly_paise: 349900,
        bundle_discount_pct: 0,
        addons: [{ module: 'fieldforce', type: 'per_employee', unit_paise: 2500, monthly_paise: 62500 }],
      },
    },
  };
  assert.ok(buildRenewalSnapshotFromCheckoutMetadata(metadata, 500000));
  assert.equal(buildRenewalSnapshotFromCheckoutMetadata(metadata, 500001), null);
  assert.equal(buildRenewalSnapshotFromCheckoutMetadata({
    ...metadata, price: { ...metadata.price, total_paise: undefined },
  }, 500000), null);
});

test('does not build a renewal snapshot when checkout add-ons and priced add-ons disagree', () => {
  const snapshot = buildRenewalSnapshotFromCheckoutMetadata({
    planSlug: 'pro',
    selectedAddons: ['recruitment'],
    employeeCount: 25,
    price: {
      breakdown: {
        base_monthly_paise: 349900,
        bundle_discount_pct: 0,
        addons: [{ module: 'fieldforce', type: 'per_employee', unit_paise: 2500, monthly_paise: 62500 }],
      },
    },
  });
  assert.equal(snapshot, null);
});


test('rejects renewal snapshots above the supported employee-count limit', () => {
  assert.throws(() => calculateMonthlyRenewalFromSnapshot({
    version: 1, planSlug: 'pro', employeeCount: 1000001, baseMonthlyPaise: 10000,
    bundleDiscountPct: 0, addons: [],
  }), /employee count exceeds/);
});


test('rejects legacy checkout metadata with missing or coerced numeric snapshot fields', () => {
  const valid = {
    planSlug: 'pro',
    selectedAddons: ['fieldforce'],
    employeeCount: 25,
    price: {
      breakdown: {
        base_monthly_paise: 349900,
        bundle_discount_pct: 0,
        addons: [{ module: 'fieldforce', type: 'per_employee', unit_paise: 2500, monthly_paise: 62500 }],
      },
    },
  };
  for (const malformed of [
    { ...valid, employeeCount: null },
    { ...valid, employeeCount: '25' },
    { ...valid, price: { breakdown: { ...valid.price.breakdown, base_monthly_paise: null } } },
    { ...valid, price: { breakdown: { ...valid.price.breakdown, addons: [{ ...valid.price.breakdown.addons[0], unit_paise: null }] } } },
    { ...valid, selectedAddons: ['fieldforce', 'fieldforce'] },
    { ...valid, selectedAddons: ['../fieldforce'] },
  ]) {
    assert.equal(buildRenewalSnapshotFromCheckoutMetadata(malformed), null);
  }
});

test('rejects null or string values in a persisted renewal snapshot instead of coercing them to zero', () => {
  const base = {
    version: 1, planSlug: 'pro', employeeCount: 25, baseMonthlyPaise: 349900,
    bundleDiscountPct: 0, addons: [],
  };
  assert.throws(() => calculateMonthlyRenewalFromSnapshot({ ...base, employeeCount: null }), /employee count/);
  assert.throws(() => calculateMonthlyRenewalFromSnapshot({ ...base, baseMonthlyPaise: '349900' }), /base price/);
  assert.throws(() => calculateMonthlyRenewalFromSnapshot({ ...base, bundleDiscountPct: null }), /bundle discount/);
});
