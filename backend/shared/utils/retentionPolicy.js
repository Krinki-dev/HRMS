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

module.exports = { resolveRetentionPeriod };
