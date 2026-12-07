'use strict';

/**
 * Count Central KYC records for Platform Admin metrics.
 * Accepts the RLS-scoped tagged-query function so callers cannot accidentally
 * bypass the Central platform-admin transaction context.
 */
async function getCentralKycRecordCount(queryRaw) {
  if (typeof queryRaw !== 'function') throw new TypeError('A Central RLS-scoped query function is required');
  const rows = await queryRaw`SELECT COUNT(*) AS total FROM central_kyc_records`;
  return Number(rows[0]?.total || 0);
}

module.exports = { getCentralKycRecordCount };
