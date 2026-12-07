'use strict';

const { MODULES } = require('./tenantPricingValidation');

function normalizeSubscriptionPreviewInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body) || !body.config || typeof body.config !== 'object' || Array.isArray(body.config)) {
    const error = new Error('A valid pricing configuration is required.');
    error.status = 400;
    throw error;
  }

  const source = body.config;
  const pick = (snake, camel) => source[snake] !== undefined ? source[snake] : source[camel];
  const config = {
    ...source,
    base_price_paise: pick('base_price_paise', 'basePricePaise'),
    employee_cap: pick('employee_cap', 'employeeCap'),
    per_employee_excess_paise: pick('per_employee_excess_paise', 'perEmployeeExcessPaise'),
    discount_base_pct: pick('discount_base_pct', 'discountBasePct'),
    discount_module_pct: pick('discount_module_pct', 'discountModulePct') || {},
    discount_bundle_pct: pick('discount_bundle_pct', 'discountBundlePct'),
    bundle_trigger_count: pick('bundle_trigger_count', 'bundleTriggerCount'),
    discount_tenure_pct: pick('discount_tenure_pct', 'discountTenurePct'),
    is_stackable: pick('is_stackable', 'isStackable'),
    offer_flat_paise: pick('offer_flat_paise', 'offerFlatPaise'),
    offer_expiry_date: pick('offer_expiry_date', 'offerExpiryDate'),
    final_override_paise: pick('final_override_paise', 'finalOverridePaise'),
  };

  const employeeCount = Number(body.employeeCount ?? 0);
  if (!Number.isSafeInteger(employeeCount) || employeeCount < 0 || employeeCount > 10000000) {
    const error = new Error('Employee count must be a whole number between 0 and 10000000.');
    error.status = 400;
    throw error;
  }

  const activeModules = body.activeModules ?? [];
  if (!Array.isArray(activeModules) || activeModules.length > MODULES.size) {
    const error = new Error('Active modules must be a bounded array.');
    error.status = 400;
    throw error;
  }
  const normalizedModules = activeModules.map((module) => {
    const name = typeof module === 'string' ? module : module?.module_name;
    if (typeof name !== 'string' || !MODULES.has(name)) {
      const error = new Error('An active module name is invalid.');
      error.status = 400;
      throw error;
    }
    const rawPrice = typeof module === 'object' && module ? module.custom_price_paise : null;
    const customPrice = rawPrice == null ? null : Number(rawPrice);
    if (customPrice !== null && (!Number.isSafeInteger(customPrice) || customPrice < 0)) {
      const error = new Error(`Custom price for ${name} is invalid.`);
      error.status = 400;
      throw error;
    }
    return { module_name: name, custom_price_paise: customPrice };
  });

  return { config, activeModules: normalizedModules, employeeCount };
}

module.exports = { normalizeSubscriptionPreviewInput };
