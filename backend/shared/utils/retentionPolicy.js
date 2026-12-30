'use strict';

// Callers must supply the approved legal minimum for the record class and
// jurisdiction. This helper never invents a legal period or permits a shorter
// configured period to override that minimum.
function resolveRetentionPeriod(configuredPeriod, legalMinimum, maximum = Number.MAX_SAFE_INTEGER) {
  if (!Number.isSafeInteger(legalMinimum) || legalMinimum < 0
    || !Number.isSafeInteger(maximum) || maximum < legalMinimum) {
    throw new Error('RETENTION_POLICY_BOUNDS_INVALID');
  }
  const configured = Number(configuredPeriod);
  if (!Number.isSafeInteger(configured) || configured < 0) return legalMinimum;
  return Math.min(maximum, Math.max(legalMinimum, configured));
}

function parseLegalRetentionSchedule(raw = process.env.HRMS_LEGAL_RETENTION_MINIMUMS_JSON) {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw;
  const source = String(raw || '').trim();
  if (!source) return {};
  let parsed;
  try { parsed = JSON.parse(source); } catch { throw new Error('RETENTION_SCHEDULE_INVALID_JSON'); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('RETENTION_SCHEDULE_INVALID');
  }
  return parsed;
}

// Schedule keys are explicit jurisdiction + record-class pairs, for example
// "IN:payroll" or "*:employee_core". Values are approved minimum years;
// no statutory period is guessed or silently defaulted.
function resolveRecordRetentionPeriod({
  recordClass,
  jurisdiction,
  configuredPeriod,
  maximum = Number.MAX_SAFE_INTEGER,
  schedule = process.env.HRMS_LEGAL_RETENTION_MINIMUMS_JSON,
} = {}) {
  const normalizedClass = String(recordClass || '').trim().toLowerCase();
  const normalizedJurisdiction = String(jurisdiction || '').trim().toUpperCase();
  if (!/^[a-z][a-z0-9_.-]{0,63}$/.test(normalizedClass) || !normalizedJurisdiction) {
    throw new Error('RETENTION_RECORD_SCOPE_REQUIRED');
  }
  const approved = parseLegalRetentionSchedule(schedule);
  const key = normalizedJurisdiction + ':' + normalizedClass;
  const fallbackKey = '*:' + normalizedClass;
  const legalMinimum = Object.prototype.hasOwnProperty.call(approved, key)
    ? approved[key]
    : approved[fallbackKey];
  if (!Number.isSafeInteger(legalMinimum) || legalMinimum < 0) {
    throw new Error('RETENTION_LEGAL_MINIMUM_NOT_CONFIGURED');
  }
  return resolveRetentionPeriod(configuredPeriod, legalMinimum, maximum);
}

module.exports = { resolveRetentionPeriod, parseLegalRetentionSchedule, resolveRecordRetentionPeriod };
