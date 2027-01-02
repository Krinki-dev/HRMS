'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const fields = [
  'runtime_db_url_enc',
  'runtime_role_name',
  'runtime_role_status',
  'runtime_role_generation',
  'runtime_role_provisioned_at',
  'runtime_role_rotated_at',
  'runtime_role_error_code',
  'runtime_role_lease_token',
  'runtime_role_lease_expires_at',
  'runtime_role_attempts',
];

test('managed tenant runtime-role credential contract is consistent across Central schema sources', () => {
  const prisma = read('prisma/central.prisma');
  const generated = read('shared/generated/central-client/schema.prisma');
  const baseline = read('prisma/central_schema.sql');
  const migration = read('db-migrations/central/20270101100000_tenant_runtime_role_credentials.sql');
  const leaseMigration = read('db-migrations/central/20270101110000_tenant_runtime_role_provisioning_lease.sql');
  const manifest = JSON.parse(read('db-migrations/central/manifest.json'));

  for (const field of fields) {
    assert.match(prisma, new RegExp('\\b' + field + '\\b'), 'Central Prisma is missing ' + field);
    assert.match(generated, new RegExp('\\b' + field + '\\b'), 'generated Central schema is missing ' + field);
    assert.match(baseline, new RegExp('\\b' + field + '\\b'), 'fresh Central baseline is missing ' + field);
    assert.match(migration, new RegExp('\\b' + field + '\\b'), 'upgrade migration is missing ' + field);
  }

  assert.match(prisma, /runtime_role_status\s+String\s+@default\("not_configured"\)/);
  assert.match(prisma, /runtime_role_generation\s+Int\s+@default\(0\)/);
  assert.match(migration, /runtime_role_status_check/);
  assert.match(migration, /runtime_role_generation_check/);
  assert.match(migration, /runtime_role_status IN \('not_configured', 'pending', 'provisioning', 'ready', 'rotating', 'revoked', 'failed'\)/);
  assert.match(migration, /runtime_role_generation >= 0/);
  assert.match(baseline, /CREATE INDEX IF NOT EXISTS tenants_runtime_role_status_idx/);
  assert.match(migration, /CREATE INDEX IF NOT EXISTS tenants_runtime_role_status_idx/);

  const entry = manifest.migrations.find((item) => item.name === '20270101100000_tenant_runtime_role_credentials.sql');
  assert.ok(entry, 'runtime-role credential migration must be registered in Central manifest');
  assert.equal(entry.file, '20270101100000_tenant_runtime_role_credentials.sql');
  assert.match(migration, /COMMENT ON COLUMN public\.tenants\.runtime_db_url_enc/);
  assert.match(leaseMigration, /runtime_role_lease_token/);
  assert.match(leaseMigration, /runtime_role_lease_expires_at/);
  assert.match(leaseMigration, /runtime_role_attempts_check/);
  assert.match(leaseMigration, /runtime_role_attempts <= 5/);
  assert.ok(manifest.migrations.some((item) => item.name === '20270101110000_tenant_runtime_role_provisioning_lease.sql'));
});

test('managed runtime credentials remain separate from customer-managed database URLs', () => {
  const prisma = read('prisma/central.prisma');
  const resolver = read('shared/utils/tenantStorageResolver.js');
  const migration = read('db-migrations/central/20270101100000_tenant_runtime_role_credentials.sql');

  assert.match(prisma, /db_url\s+String\?/);
  assert.match(prisma, /runtime_db_url_enc\s+String\?/);
  assert.match(migration, /separate from db_url/i);
  assert.match(resolver, /runtime_db_url_enc/);
  assert.match(resolver, /runtime_role_status !== 'ready'/);
  assert.match(resolver, /TENANT_RUNTIME_ROLE_IDENTITY_MISMATCH/);
  assert.match(resolver, /TENANT_RUNTIME_ROLE_NOT_READY/);
});

test('dedicated-schema runtime provisioning binds the database login to its tenant/company before activation', () => {
  const provisioner = read('shared/utils/tenantRuntimeRoleProvisioner.js');
  assert.match(provisioner, /operational_company_id IS NOT NULL/);
  assert.match(provisioner, /RETURNING id, operational_company_id, schema_name/);
  assert.match(provisioner, /bindTenantRuntimeRole\(client,\s*\{/);
  assert.match(provisioner, /companyId:\s*tenant\.operational_company_id/);
  assert.ok(
    provisioner.indexOf('await bindTenantRuntimeRole(client') <
    provisioner.indexOf('SET runtime_db_url_enc ='),
    'protected identity mapping must be bound before runtime credentials are marked ready'
  );
});

test('failed dedicated-role finalization deactivates its protected identity mapping before reporting failure', () => {
  assert.match(read('shared/utils/tenantRuntimeIdentity.js'), /pg_advisory_xact_lock/);
  assert.match(read('shared/utils/tenantRuntimeIdentity.js'), /shouldDeactivateOnFailure: !wasActive/);
  const provisioner = read('shared/utils/tenantRuntimeRoleProvisioner.js');
  assert.match(provisioner, /deactivateTenantRuntimeRole\(cleanupClient/);
  assert.match(provisioner, /error\.runtimeRoleCleanupCode/);
  assert.ok(
    provisioner.indexOf('await deactivateTenantRuntimeRole(cleanupClient') < provisioner.indexOf('runtime_role_status = \'failed\''),
    'identity mapping cleanup must precede the Central failed-state transition'
  );
});


test('dedicated-schema runtime binding validates the company in the resolved tenant schema before role mutation', () => {
  const provisioner = read('shared/utils/tenantRuntimeRoleProvisioner.js');
  assert.match(provisioner, /async function assertOperationalCompanyExists/);
  assert.match(provisioner, /SELECT id FROM \$\{sqlIdentifier\(safeSchemaName\)\}\.companies WHERE id = \$1/);
  assert.match(provisioner, /TENANT_RUNTIME_ROLE_COMPANY_NOT_FOUND/);
  const companyCheck = provisioner.indexOf('await assertOperationalCompanyExists(client, schemaName, tenant.operational_company_id)');
  const roleMutation = provisioner.indexOf('const roleState = await client.query');
  const identityBind = provisioner.indexOf('await bindTenantRuntimeRole(client');
  assert.ok(companyCheck >= 0 && companyCheck < roleMutation, 'company must be verified before role mutation');
  assert.ok(companyCheck < identityBind, 'company must be verified before identity binding');
});


test('shared-schema runtime provisioning is tenant-specific and allows only the protected RLS helper outside public', () => {
  const provisioner = read('shared/utils/tenantRuntimeRoleProvisioner.js');
  assert.match(provisioner, /storage_tier IN \\(\'shared\', \'dedicated_schema\'\\)/);
  assert.match(provisioner, /function resolveRuntimeSchemaName/);
  assert.match(provisioner, /tenant\.storage_tier === \'shared\'/);
  assert.match(provisioner, /TENANT_RUNTIME_ROLE_SCHEMA_MISMATCH/);
  assert.equal((provisioner.match(/to_regprocedure\('hrms_security\.current_runtime_company_id\(\)'\)/g) || []).length, 2);
  assert.match(provisioner, /routine\.prosecdef = TRUE/);
  assert.match(provisioner, /has_target_definer_routine_execute/);
  assert.match(provisioner, /companyId:\s*tenant\.operational_company_id/);
});


test('new managed-cloud tenant registration provisions its runtime identity before activation', () => {
  const service = read('modules/platform/platform.service.js');
  const storageReady = service.indexOf("SET storage_status = 'ready'");
  const provisioner = service.indexOf('await provisionTenantRuntimeRole(tenantId)');
  const activation = service.indexOf("runtime_role_status = 'ready'", provisioner);
  assert.ok(storageReady >= 0 && provisioner > storageReady, 'storage must be ready before role provisioning claim');
  assert.ok(activation > provisioner, 'tenant activation must require the provisioned runtime role');
  assert.match(service, /SET runtime_role_status = 'failed'/);
  assert.match(service, /storage_status = 'ready',[\s\S]*?runtime_role_status = 'failed'/);
});


test('controlled pre-stage CLI is dry-run by default and requires explicit apply plus an environment gate', () => {
  const script = read('scripts/provision-tenant-runtime-roles.js');
  assert.match(script, /const apply = process\.argv\.includes\('--apply'\)/);
  assert.match(script, /TENANT_RUNTIME_ROLE_PROVISIONING_ENABLED !== 'true'/);
  assert.match(script, /runtime_role_status <> 'ready'/);
  assert.match(script, /storage_tier IN \('shared', 'dedicated_schema'\)/);
  assert.match(script, /provisionTenantRuntimeRole\(candidate\.id\)/);
  assert.match(script, /mode: 'dry_run'/);
  assert.match(script, /activeTenantsStillWithoutRuntimeRole/);
  assert.match(script, /if \(results\.some\(\(item\) => item\.status === 'failed'\) \|\| activeNotReady\.length > 0\)/);
});


test('runtime credential rotation failure fences the exact prior active identity mapping', () => {
  const provisioner = read('shared/utils/tenantRuntimeRoleProvisioner.js');
  assert.match(provisioner, /SELECT tenant_id, company_id, is_active, xmin::text AS binding_version/);
  assert.match(provisioner, /identityCleanupRequired = priorBinding\.rowCount === 1 && priorBinding\.rows\[0\]\.is_active === true/);
  assert.match(provisioner, /identityCleanupRequired && identityBindingVersion && pool/);
  assert.match(provisioner, /bindingVersion: identityBindingVersion/);
});
