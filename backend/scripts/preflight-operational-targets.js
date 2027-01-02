'use strict';

const path = require('node:path');
const { resolveTarget } = require('./migration-runner');

async function preflightOperationalTargets(pool) {
  if (!pool?.query) throw new Error('RELEASE_PREFLIGHT_DATABASE_REQUIRED');
  const table = await pool.query("SELECT to_regclass('public.tenants') AS table_name");
  if (!table.rows.length) throw new Error('RELEASE_PREFLIGHT_CENTRAL_CATALOG_UNREADABLE');
  if (!table.rows[0].table_name) return { tenantCount: 0, sharedCount: 0, dedicatedSchemaCount: 0 };

  const result = await pool.query(
    "SELECT id, storage_tier FROM public.tenants WHERE storage_status = 'ready' AND deleted_at IS NULL ORDER BY id"
  );
  let sharedCount = 0;
  let dedicatedSchemaCount = 0;
  for (const tenant of result.rows) {
    if (tenant.storage_tier === 'shared') sharedCount += 1;
    else if (tenant.storage_tier === 'dedicated_schema') dedicatedSchemaCount += 1;
    else if (tenant.storage_tier === 'dedicated_database') {
      throw new Error('OPERATIONAL_DEDICATED_DATABASE_MIGRATION_CREDENTIAL_REQUIRED');
    } else {
      throw new Error('OPERATIONAL_STORAGE_TIER_UNCLASSIFIED');
    }
  }
  return { tenantCount: result.rows.length, sharedCount, dedicatedSchemaCount };
}

async function main(env = process.env) {
  require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
  const config = resolveTarget('central', env);
  const { Pool } = require('pg');
  const pool = new Pool({ connectionString: config.connectionString, max: 1 });
  try {
    const result = await preflightOperationalTargets(pool);
    console.log('[Migration] Read-only Operational target preflight passed: tenants='
      + result.tenantCount + ', shared=' + result.sharedCount + ', dedicatedSchemas=' + result.dedicatedSchemaCount);
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error('[Migration] RELEASE TARGET PREFLIGHT BLOCKED: ' + error.message);
    process.exitCode = 1;
  });
}

module.exports = { preflightOperationalTargets, main };
