'use strict';

const FIELD_MAP = {
  base_price_paise: 'base_price_paise',
  basePricePaise: 'base_price_paise',
  employee_cap: 'employee_cap',
  employeeCap: 'employee_cap',
  per_employee_excess_paise: 'per_employee_excess_paise',
  perEmployeeExcessPaise: 'per_employee_excess_paise',
  discount_base_pct: 'discount_base_pct',
  discountBasePct: 'discount_base_pct',
  discount_bundle_pct: 'discount_bundle_pct',
  discountBundlePct: 'discount_bundle_pct',
  bundle_trigger_count: 'bundle_trigger_count',
  bundleTriggerCount: 'bundle_trigger_count',
  discount_tenure_pct: 'discount_tenure_pct',
  discountTenurePct: 'discount_tenure_pct',
  tenure_months: 'tenure_months',
  tenureMonths: 'tenure_months',
  offer_flat_paise: 'offer_flat_paise',
  offerFlatPaise: 'offer_flat_paise',
  offer_expiry_date: 'offer_expiry_date',
  offerExpiryDate: 'offer_expiry_date',
  is_stackable: 'is_stackable',
  isStackable: 'is_stackable',
  final_override_paise: 'final_override_paise',
  finalOverridePaise: 'final_override_paise',
  billing_cycle: 'billing_cycle',
  billingCycle: 'billing_cycle',
};

const MODULES = new Set([
  'employees', 'attendance', 'leave', 'payroll', 'compliance', 'recruitment',
  'performance', 'training', 'assets', 'expenses', 'reports', 'automation',
  'notifications', 'settings', 'documents', 'fieldforce', 'ai',
]);

function invalid(message) {
  const error = new Error(message);
  error.status = 400;
  error.code = 'ERR_VALIDATION';
  return error;
}

function integer(value, label, { nullable = false, min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  if (nullable && (value === null || value === '')) return null;
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < min || number > max) {
    throw invalid(`${label} must be a whole number between ${min} and ${max}.`);
  }
  return number;
}

function percentage(value, label) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0 || number > 100 || Math.round(number * 100) !== number * 100) {
    throw invalid(`${label} must be between 0 and 100 with at most two decimal places.`);
  }
  return number;
}

function validateTenantPricingUpdate(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw invalid('Pricing update must be an object.');
  }

  const data = {};
  const changedFields = [];
  let modules;

  for (const [key, value] of Object.entries(body)) {
    if (key === 'modules') {
      modules = value;
      continue;
    }
    const field = FIELD_MAP[key];
    if (!field) throw invalid(`Unsupported pricing field: ${key}.`);
    if (Object.prototype.hasOwnProperty.call(data, field)) {
      throw invalid(`Pricing field ${field} was provided more than once.`);
    }

    switch (field) {
      case 'base_price_paise':
        data[field] = integer(value, 'Base price');
        break;
      case 'employee_cap':
        data[field] = integer(value, 'Employee cap', { nullable: true, min: 1, max: 10000000 });
        break;
      case 'per_employee_excess_paise':
      case 'offer_flat_paise':
        data[field] = integer(value, field, { nullable: field === 'offer_flat_paise' });
        break;
      case 'final_override_paise':
        data[field] = integer(value, 'Final override', { nullable: true });
        break;
      case 'discount_base_pct':
      case 'discount_bundle_pct':
      case 'discount_tenure_pct':
        data[field] = percentage(value, field);
        break;
      case 'bundle_trigger_count':
        data[field] = integer(value, 'Bundle trigger count', { min: 1, max: 20 });
        break;
      case 'tenure_months':
        data[field] = integer(value, 'Tenure months', { min: 1, max: 120 });
        break;
      case 'offer_expiry_date': {
        if (value === null || value === '') {
          data[field] = null;
          break;
        }
        const date = new Date(value);
        if (!Number.isFinite(date.getTime())) throw invalid('Offer expiry date is invalid.');
        data[field] = date;
        break;
      }
      case 'is_stackable':
        if (typeof value !== 'boolean') throw invalid('is_stackable must be boolean.');
        data[field] = value;
        break;
      case 'billing_cycle':
        if (!['monthly', 'quarterly', 'annual', '1_month', '3_months', '6_months', '12_months'].includes(value)) {
          throw invalid('Billing cycle is invalid.');
        }
        data[field] = value;
        break;
      default:
        throw invalid(`Unsupported pricing field: ${key}.`);
    }
    changedFields.push(field);
  }

  if (modules !== undefined) {
    if (!Array.isArray(modules) || modules.length > MODULES.size) {
      throw invalid('Modules must be a bounded array.');
    }
    const seen = new Set();
    modules = modules.map((module) => {
      if (!module || typeof module.name !== 'string' || !MODULES.has(module.name) || seen.has(module.name)) {
        throw invalid('Module names must be valid and unique.');
      }
      seen.add(module.name);
      if (typeof module.isActive !== 'boolean') throw invalid(`Module ${module.name} requires a boolean isActive value.`);
      const customPricePaise = module.customPricePaise == null || module.customPricePaise === ''
        ? null
        : integer(module.customPricePaise, `Custom price for ${module.name}`);
      return { name: module.name, isActive: module.isActive, customPricePaise };
    });
  }

  if (!Object.keys(data).length && modules === undefined) {
    throw invalid('At least one pricing or module field is required.');
  }

  return { data, modules, changedFields };
}

module.exports = { validateTenantPricingUpdate, MODULES };
