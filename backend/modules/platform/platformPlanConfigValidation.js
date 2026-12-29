'use strict';

const MODULES = new Set([
  'payroll', 'compliance', 'fieldforce', 'recruitment', 'performance',
  'training', 'expenses', 'assets', 'ai', 'backup_retention_extension',
]);
const BILLING_MONTHS = new Set([1, 3, 6, 12, 24]);

function invalid(message) {
  const error = new Error(message);
  error.status = 400;
  error.code = 'ERR_PLATFORM_PLAN_CONFIG';
  return error;
}

function plainObject(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw invalid(`${label} must be an object.`);
  }
  return value;
}

function percentage(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100 ||
      Math.round(value * 100) !== value * 100) {
    throw invalid(`${label} must be between 0 and 100 with at most two decimal places.`);
  }
  return value;
}

function validateModulePricing(input) {
  const pricing = plainObject(input, 'Module pricing');
  const entries = Object.entries(pricing);
  if (!entries.length || entries.length > MODULES.size) throw invalid('Module pricing contains an unsupported number of modules.');
  const normalized = {};
  for (const [moduleName, raw] of entries) {
    if (!MODULES.has(moduleName)) throw invalid(`Unsupported module pricing key: ${moduleName}.`);
    const config = plainObject(raw, `Pricing for ${moduleName}`);
    const allowed = new Set(['price_paise', 'type', 'label', 'desc']);
    if (Object.keys(config).some((key) => !allowed.has(key))) {
      throw invalid(`Pricing for ${moduleName} contains unsupported fields.`);
    }
    const price = config.price_paise;
    if (!Number.isSafeInteger(price) || price < 0 || price > 100_000_000_000) {
      throw invalid(`Price for ${moduleName} must be a whole amount in paise between 0 and 100,000,000,000.`);
    }
    if (!['flat', 'per_employee'].includes(config.type)) {
      throw invalid(`Pricing type for ${moduleName} must be flat or per_employee.`);
    }
    if (config.label !== undefined && (typeof config.label !== 'string' || config.label.trim().length > 80)) {
      throw invalid(`Label for ${moduleName} must be at most 80 characters.`);
    }
    if (config.desc !== undefined && (typeof config.desc !== 'string' || config.desc.trim().length > 240)) {
      throw invalid(`Description for ${moduleName} must be at most 240 characters.`);
    }
    normalized[moduleName] = {
      price_paise: price,
      type: config.type,
      ...(config.label !== undefined ? { label: config.label.trim() } : {}),
      ...(config.desc !== undefined ? { desc: config.desc.trim() } : {}),
    };
  }
  return normalized;
}

function validateDiscountConfig(input) {
  const discounts = plainObject(input, 'Discount configuration');
  if (Object.keys(discounts).some((key) => !['tenure', 'bundle'].includes(key)) ||
      !Array.isArray(discounts.tenure) || discounts.tenure.length > BILLING_MONTHS.size) {
    throw invalid('Discount configuration must contain a supported tenure list and bundle object.');
  }
  const seenMonths = new Set();
  const tenure = discounts.tenure.map((raw, index) => {
    const row = plainObject(raw, `Tenure discount ${index + 1}`);
    if (Object.keys(row).some((key) => !['months', 'label', 'pct', 'note'].includes(key))) {
      throw invalid(`Tenure discount ${index + 1} contains unsupported fields.`);
    }
    if (!Number.isInteger(row.months) || !BILLING_MONTHS.has(row.months) || seenMonths.has(row.months)) {
      throw invalid('Tenure months must be unique supported periods: 1, 3, 6, 12 or 24.');
    }
    seenMonths.add(row.months);
    if (typeof row.label !== 'string' || !row.label.trim() || row.label.length > 80) {
      throw invalid('Tenure discount label must be 1 to 80 characters.');
    }
    if (row.note !== undefined && (typeof row.note !== 'string' || row.note.length > 160)) {
      throw invalid('Tenure discount note must be at most 160 characters.');
    }
    return {
      months: row.months,
      label: row.label.trim(),
      pct: percentage(row.pct, `Tenure discount for ${row.months} months`),
      ...(row.note !== undefined ? { note: row.note.trim() } : {}),
    };
  });

  const bundle = plainObject(discounts.bundle, 'Bundle discount');
  if (Object.keys(bundle).some((key) => !['trigger_count', 'pct', 'note', 'is_stackable'].includes(key))) {
    throw invalid('Bundle discount contains unsupported fields.');
  }
  if (!Number.isInteger(bundle.trigger_count) || bundle.trigger_count < 1 || bundle.trigger_count > 20) {
    throw invalid('Bundle trigger count must be a whole number between 1 and 20.');
  }
  if (typeof bundle.is_stackable !== 'boolean') throw invalid('Bundle is_stackable must be boolean.');
  if (bundle.note !== undefined && (typeof bundle.note !== 'string' || bundle.note.length > 160)) {
    throw invalid('Bundle discount note must be at most 160 characters.');
  }
  return {
    tenure,
    bundle: {
      trigger_count: bundle.trigger_count,
      pct: percentage(bundle.pct, 'Bundle discount'),
      is_stackable: bundle.is_stackable,
      ...(bundle.note !== undefined ? { note: bundle.note.trim() } : {}),
    },
  };
}

module.exports = { validateModulePricing, validateDiscountConfig, BILLING_MONTHS };
