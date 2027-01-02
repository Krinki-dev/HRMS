'use strict';

// Controlled pre-stage for tenant-specific PostgreSQL logins.
// Dry-run is the default. This script never runs a migration or changes RLS.
const { centralPrisma } = require('../shared/utils/centralPrisma');
const { withPlatformAdminRLS } = require('../shared/utils/rlsContext');
const { provisionTenantRuntimeRole } = require('../shared/utils/tenantRuntimeRoleProvisioner');

const apply = process.argv.includes('--apply');
const tenantIdArg = process.argv.find((value) => value.startsWith('--tenant-id='));
const tenantId = tenantIdArg ? tenantIdArg.slice('--tenant-id='.length) : null;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function main() {
  if (tenantId && !UUID_RE.test(tenantId)) throw new Error('INVALID_TENANT_ID');
  if (apply && process.env.TENANT_RUNTIME_ROLE_PROVISIONING_ENABLED !== 'true') {
    throw new Error('TENANT_RUNTIME_ROLE_PROVISIONING_ENABLED=true is required with --apply');
  }

  const candidates = await withPlatformAdminRLS(centralPrisma, (tx) => tx.$queryRaw`
    SELECT id, storage_tier, runtime_role_status, runtime_role_attempts,
           runtime_role_lease_expires_at, is_active
    FROM public.tenants
    WHERE deleted_at IS NULL
      AND db_mode = 'cloud'
      AND storage_tier IN ('shared', 'dedicated_schema')
      AND storage_status = 'ready'
      AND operational_company_id IS NOT NULL
      AND runtime_role_status <> 'ready'
      AND runtime_role_attempts < 5
      AND (
        runtime_role_status IN ('not_configured', 'pending', 'failed')
        OR (runtime_role_status = 'provisioning' AND runtime_role_lease_expires_at < NOW())
      )
      AND (${tenantId}::uuid IS NULL OR id = ${tenantId}::uuid)
    ORDER BY CASE WHEN storage_tier = 'shared' THEN 0 ELSE 1 END, created_at, id
  `);

  const preview = candidates.map((row) => ({
    tenantId: row.id,
    storageTier: row.storage_tier,
    runtimeRoleStatus: row.runtime_role_status,
    attempts: row.runtime_role_attempts,
    active: row.is_active,
  }));
  if (!apply) {
    process.stdout.write(JSON.stringify({ mode: 'dry_run', count: preview.length, candidates: preview }, null, 2) + '\n');
    return;
  }

  const results = [];
  for (const candidate of candidates) {
    try {
      const result = await provisionTenantRuntimeRole(candidate.id);
      results.push({ tenantId: candidate.id, status: 'ready', generation: result.generation });
    } catch (error) {
      results.push({
        tenantId: candidate.id,
        status: 'failed',
        code: /^[A-Z0-9_]{1,80}$/.test(error.code || '') ? error.code : 'RUNTIME_ROLE_PROVISIONING_FAILED',
      });
    }
  }
  const activeNotReady = await withPlatformAdminRLS(centralPrisma, (tx) => tx.$queryRaw`
    SELECT id, storage_tier, runtime_role_status
    FROM public.tenants
    WHERE deleted_at IS NULL
      AND is_active = true
      AND db_mode = 'cloud'
      AND storage_tier IN ('shared', 'dedicated_schema')
      AND storage_status = 'ready'
      AND runtime_role_status <> 'ready'
    ORDER BY storage_tier, id
  `);
  process.stdout.write(JSON.stringify({
    mode: 'apply',
    attempted: results.length,
    ready: results.filter((item) => item.status === 'ready').length,
    failed: results.filter((item) => item.status === 'failed').length,
    activeTenantsStillWithoutRuntimeRole: activeNotReady.length,
    activeTenantBlockers: activeNotReady.map((row) => ({ tenantId: row.id, storageTier: row.storage_tier, status: row.runtime_role_status })),
    results,
  }, null, 2) + '\n');
  if (results.some((item) => item.status === 'failed') || activeNotReady.length > 0) process.exitCode = 1;
}

main()
  .catch((error) => {
    process.stderr.write((/^[A-Z0-9_]{1,80}$/.test(error.code || '') ? error.code : error.message) + '\n');
    process.exitCode = 1;
  })
  .finally(async () => {
    await centralPrisma.$disconnect().catch(() => {});
  });
