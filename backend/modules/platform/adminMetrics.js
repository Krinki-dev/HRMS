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


/**
 * Sum contracted employee seats across active tenant records.
 * This is capacity, not the count of actual employee rows in tenant databases.
 */
async function getEmployeeCapacity(queryRaw) {
  if (typeof queryRaw !== 'function') throw new TypeError('A Central RLS-scoped query function is required');
  const rows = await queryRaw`SELECT COALESCE(SUM(max_employees), 0) AS total FROM tenants WHERE deleted_at IS NULL`;
  return Number(rows[0]?.total || 0);
}

module.exports = { getCentralKycRecordCount, getEmployeeCapacity };

