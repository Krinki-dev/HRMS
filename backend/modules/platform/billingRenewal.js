'use strict';

function addCalendarMonthsClamped(value, months = 1) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || !Number.isInteger(months) || months < 1) {
    throw new TypeError('A valid date and positive whole-month duration are required.');
  }
  const day = date.getUTCDate();
  const targetMonth = date.getUTCMonth() + months;
  const targetYear = date.getUTCFullYear() + Math.floor(targetMonth / 12);
  const normalizedMonth = targetMonth % 12;
  const lastDay = new Date(Date.UTC(targetYear, normalizedMonth + 1, 0)).getUTCDate();
  date.setUTCDate(1);
  date.setUTCFullYear(targetYear, normalizedMonth, Math.min(day, lastDay));
  return date;
}

function getMonthlyRenewalPeriod(planExpiresAt, now = new Date()) {
  if (planExpiresAt === null || planExpiresAt === undefined || planExpiresAt === '') return null;
  const startAt = new Date(planExpiresAt);
  const current = new Date(now);
  if (!Number.isFinite(startAt.getTime()) || !Number.isFinite(current.getTime())) return null;
  if (startAt.getTime() > current.getTime()) return null;

  const expiresAt = addCalendarMonthsClamped(startAt, 1);
  const asUtcDate = (date) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  // Invoice period_end is an inclusive calendar date. A timestamp expiry on
  // the 25th means the preceding billing day is the 24th, even if expiry is
  // later than midnight.
  const periodEnd = new Date(Date.UTC(expiresAt.getUTCFullYear(), expiresAt.getUTCMonth(), expiresAt.getUTCDate() - 1));
  return {
    startAt,
    expiresAt,
    periodStart: asUtcDate(startAt),
    periodEnd,
  };
}

function buildRenewalInvoiceNumber(subdomain, periodStart) {
  const slug = String(subdomain || 'tenant').replace(/[^a-z0-9]/gi, '').toUpperCase().slice(0, 18) || 'TENANT';
  const date = new Date(periodStart);
  if (!Number.isFinite(date.getTime())) throw new TypeError('A valid renewal period start is required.');
  const ymd = date.getUTCFullYear() + String(date.getUTCMonth() + 1).padStart(2, '0') + String(date.getUTCDate()).padStart(2, '0');
  return 'REN-' + slug + '-' + ymd;
}

function getSubscriptionExpiry(currentExpiry, months, now = new Date()) {
  const current = new Date(now);
  if (!Number.isFinite(current.getTime()) || !Number.isInteger(Number(months)) ||
      Number(months) < 1 || Number(months) > 24) {
    throw new TypeError('A valid current date and subscription duration from 1 to 24 months are required.');
  }
  const paidThrough = currentExpiry === null || currentExpiry === undefined || currentExpiry === ''
    ? current
    : new Date(currentExpiry);
  const base = Number.isFinite(paidThrough.getTime()) && paidThrough.getTime() > current.getTime()
    ? paidThrough
    : current;
  return addCalendarMonthsClamped(base, Number(months));
}

function getLaterExpiry(currentExpiry, requestedExpiry) {
  const requested = new Date(requestedExpiry);
  if (!Number.isFinite(requested.getTime())) throw new TypeError('Renewal expiry snapshot is invalid.');
  if (currentExpiry === null || currentExpiry === undefined) return requested;
  const current = new Date(currentExpiry);
  if (!Number.isFinite(current.getTime())) return requested;
  return current.getTime() > requested.getTime() ? current : requested;
}


function calculateMonthlyRenewalFromSnapshot(snapshot) {
  if (!snapshot || snapshot.version !== 1 || typeof snapshot.planSlug !== 'string' ||
      !/^[a-z0-9][a-z0-9_-]{0,39}$/i.test(snapshot.planSlug)) {
    throw new TypeError('A supported subscription renewal snapshot is required.');
  }
  const integer = (value, label) => {
    const number = value;
    if (typeof number !== 'number' || !Number.isSafeInteger(number) || number < 0) throw new TypeError(`Renewal snapshot ${label} must be a non-negative whole number.`);
    return number;
  };
  const employeeCount = integer(snapshot.employeeCount, 'employee count');
  if (employeeCount > 1000000) throw new TypeError('Renewal snapshot employee count exceeds the supported limit.');
  const baseMonthlyPaise = integer(snapshot.baseMonthlyPaise, 'base price');
  const bundleDiscountPct = snapshot.bundleDiscountPct;
  if (typeof bundleDiscountPct !== 'number' || !Number.isFinite(bundleDiscountPct) || bundleDiscountPct < 0 || bundleDiscountPct > 100) {
    throw new TypeError('Renewal snapshot bundle discount is invalid.');
  }
  if (!Array.isArray(snapshot.addons) || snapshot.addons.length > 20) {
    throw new TypeError('Renewal snapshot add-ons are invalid.');
  }
  const seen = new Set();
  const moduleDetails = [];
  let modulesTotal = 0;
  for (const addon of snapshot.addons) {
    const name = String(addon?.module || '');
    if (!/^[a-z][a-z0-9_]{0,39}$/.test(name) || seen.has(name)) throw new TypeError('Renewal snapshot contains an invalid or duplicate add-on.');
    seen.add(name);
    if (!['flat', 'per_employee'].includes(addon.type)) throw new TypeError(`Renewal snapshot pricing type is invalid for ${name}.`);
    const unit = integer(addon.unitPaise, `${name} unit price`);
    const monthly = integer(addon.monthlyPaise, `${name} monthly price`);
    const expected = addon.type === 'per_employee' ? unit * Math.max(employeeCount, 1) : unit;
    if (!Number.isSafeInteger(expected) || monthly !== expected) throw new TypeError(`Renewal snapshot monthly price is inconsistent for ${name}.`);
    modulesTotal += monthly;
    if (!Number.isSafeInteger(modulesTotal)) throw new TypeError('Renewal add-on total exceeds the supported amount.');
    moduleDetails.push({ name, type: addon.type, original: monthly, discount: 0, final: monthly });
  }
  const subtotal = baseMonthlyPaise + modulesTotal;
  if (!Number.isSafeInteger(subtotal) || subtotal <= 0) throw new TypeError('Renewal monthly subtotal is invalid.');
  // Tenure and promo concessions apply to the prepaid checkout term only.
  // The contracted bundle discount is the only recurring discount.
  const bundleDiscountAmount = Math.round(subtotal * bundleDiscountPct / 100);
  const amountBeforeTax = Math.max(0, subtotal - bundleDiscountAmount);
  const taxAmount = Math.round(amountBeforeTax * 0.18);
  const finalPrice = amountBeforeTax + taxAmount;
  if (!Number.isSafeInteger(finalPrice) || finalPrice <= 0) throw new TypeError('Renewal monthly total is invalid.');
  return {
    finalPrice,
    currency: 'INR',
    breakDown: {
      base: { original: baseMonthlyPaise, discount: 0, final: baseMonthlyPaise },
      excessCharges: 0,
      modules: { total: modulesTotal, list: moduleDetails },
      discounts: { percentage: bundleDiscountPct, amount: bundleDiscountAmount, flat: 0 },
      tax: { rate: 18, amount: taxAmount },
      employeeCount, planSlug: snapshot.planSlug, snapshotVersion: snapshot.version,
    },
  };
}


function buildRenewalSnapshotFromCheckoutMetadata(metadata, capturedAmountPaise) {
  const breakdown = metadata?.price?.breakdown;
  if (capturedAmountPaise !== undefined && (
    typeof capturedAmountPaise !== 'number' || !Number.isSafeInteger(capturedAmountPaise) || capturedAmountPaise <= 0 ||
    typeof metadata?.price?.total_paise !== 'number' || !Number.isSafeInteger(metadata.price.total_paise) ||
    metadata.price.total_paise !== capturedAmountPaise
  )) return null;
  if (!metadata || typeof metadata.planSlug !== 'string' ||
      !/^[a-z0-9][a-z0-9_-]{0,39}$/i.test(metadata.planSlug) ||
      typeof metadata.employeeCount !== 'number' || !Number.isSafeInteger(metadata.employeeCount) ||
      metadata.employeeCount < 0 || metadata.employeeCount > 1000000 ||
      typeof breakdown?.base_monthly_paise !== 'number' || !Number.isSafeInteger(breakdown.base_monthly_paise) ||
      breakdown.base_monthly_paise < 0 ||
      (breakdown.bundle_discount_pct !== undefined && typeof breakdown.bundle_discount_pct !== 'number') ||
      !Array.isArray(metadata.selectedAddons) || metadata.selectedAddons.length > 20 ||
      metadata.selectedAddons.some((module) => typeof module !== 'string' || !/^[a-z][a-z0-9_]{0,39}$/.test(module)) ||
      new Set(metadata.selectedAddons).size !== metadata.selectedAddons.length ||
      !Array.isArray(breakdown?.addons)) return null;
  if (breakdown.addons.some((addon) =>
    !addon || typeof addon.module !== 'string' ||
    typeof addon.unit_paise !== 'number' || !Number.isSafeInteger(addon.unit_paise) ||
    typeof addon.monthly_paise !== 'number' || !Number.isSafeInteger(addon.monthly_paise)
  )) return null;
  const addons = breakdown.addons.map((addon) => ({
    module: addon.module,
    type: addon.type,
    unitPaise: addon.unit_paise,
    monthlyPaise: addon.monthly_paise,
  }));
  const selected = [...metadata.selectedAddons].map(String).sort();
  const priced = addons.map((addon) => addon.module).sort();
  if (selected.length !== priced.length || selected.some((module, index) => module !== priced[index])) return null;
  const snapshot = {
    version: 1,
    planSlug: metadata.planSlug,
    employeeCount: metadata.employeeCount,
    baseMonthlyPaise: breakdown.base_monthly_paise,
    bundleDiscountPct: breakdown.bundle_discount_pct === undefined ? 0 : breakdown.bundle_discount_pct,
    addons,
  };
  try {
    calculateMonthlyRenewalFromSnapshot(snapshot);
    return snapshot;
  } catch {
    return null;
  }
}

module.exports = {
  addCalendarMonthsClamped,
  getMonthlyRenewalPeriod,
  buildRenewalInvoiceNumber,
  getLaterExpiry,
  getSubscriptionExpiry,
  calculateMonthlyRenewalFromSnapshot,
  buildRenewalSnapshotFromCheckoutMetadata,
};
