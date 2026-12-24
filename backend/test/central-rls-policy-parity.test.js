'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const centralPrisma = fs.readFileSync(path.join(root, 'prisma/central.prisma'), 'utf8');
const migration = fs.readFileSync(path.join(root, 'db-migrations/20261128_central_rls_policy_completion.sql'), 'utf8');
const kycTenantMigration = fs.readFileSync(path.join(root, 'db-migrations/20261125_central_kyc_tenant_isolation.sql'), 'utf8');
const bootstrap = fs.readFileSync(path.join(root, 'prisma/central_schema.sql'), 'utf8');
const platformAuditMigration = fs.readFileSync(path.join(root, 'db-migrations/20261207_platform_admin_audit_logs.sql'), 'utf8');
const candidateVerificationRlsMigration = fs.readFileSync(path.join(root, 'db-migrations/20261216_candidate_verification_rls_policies.sql'), 'utf8');
const migrationJobStateMigration = fs.readFileSync(path.join(root, 'db-migrations/20261224213000_tenant_migration_job_state.sql'), 'utf8');

const centralTables = [
  'tenants',
  'backup_config',
  'tenant_db_config',
  'tenant_modules',
  'central_user_index',
  'tenant_branch_links',
  'central_kyc_records',
  'central_gst_records',
  'platform_settings',
  'tenant_pricing_configs',
  'invoices',
  'payment_orders',
  'payment_webhook_events',
  'billing_events',
  'company_documents',
  'company_document_reviews',
  'tenant_migration_jobs',
];

test('Central Prisma models include the RLS inventory, platform audit log and candidate consent records', () => {
  const models = [...centralPrisma.matchAll(/model\s+(\w+)\s*\{/g)].map((match) => match[1]);
  assert.equal(models.length, 21);
  for (const table of centralTables) assert.ok(models.includes(table), `missing Prisma model ${table}`);
  assert.ok(models.includes('platform_admin_audit_logs'), 'missing Prisma model platform_admin_audit_logs');
  assert.ok(models.includes('candidate_verification_sessions'), 'missing candidate verification session model');
  assert.ok(models.includes('candidate_verification_consent_events'), 'missing candidate consent event model');
  assert.ok(models.includes('tenant_migration_job_state'), 'missing mutable migration worker state model');
});

test('every Central table has RLS enabled and an explicit policy in the migration', () => {
  for (const table of centralTables) {
    assert.match(migration, new RegExp(`ALTER TABLE public\\.${table} ENABLE ROW LEVEL SECURITY;`), `RLS not enabled for ${table}`);
    assert.match(migration, new RegExp(`CREATE POLICY [a-z0-9_]+ ON public\\.${table}`), `policy missing for ${table}`);
  }
});

test('fresh-install Central schema contains the same RLS policy coverage', () => {
  for (const table of centralTables) {
    assert.match(bootstrap, new RegExp(`ALTER TABLE public\\.${table} ENABLE ROW LEVEL SECURITY;`), `bootstrap RLS missing for ${table}`);
    assert.match(bootstrap, new RegExp(`CREATE POLICY [a-z0-9_]+ ON public\\.${table}`), `bootstrap policy missing for ${table}`);
  }
});

test('platform admin audit log has an idempotent migration and platform-only RLS policy', () => {
  assert.match(platformAuditMigration, /CREATE TABLE IF NOT EXISTS public\.platform_admin_audit_logs/);
  assert.match(platformAuditMigration, /ALTER TABLE public\.platform_admin_audit_logs ENABLE ROW LEVEL SECURITY;/);
  assert.match(platformAuditMigration, /CREATE POLICY platform_admin_audit_logs_platform_admin ON public\.platform_admin_audit_logs/);
  assert.match(platformAuditMigration, /current_setting\('jwt\.claims\.is_platform_admin', true\) = 'true'/);
  assert.match(platformAuditMigration, /CREATE TRIGGER platform_admin_audit_logs_append_only[\s\S]*BEFORE UPDATE OR DELETE/);
  assert.match(platformAuditMigration, /CREATE TRIGGER platform_admin_audit_logs_no_truncate[\s\S]*BEFORE TRUNCATE/);
  assert.match(platformAuditMigration, /DROP TRIGGER IF EXISTS platform_admin_audit_logs_no_truncate/);
  assert.match(bootstrap, /DROP TRIGGER IF EXISTS platform_admin_audit_logs_no_truncate/);
  assert.match(bootstrap, /CREATE TRIGGER platform_admin_audit_logs_no_truncate[\s\S]*BEFORE TRUNCATE/);
  assert.match(platformAuditMigration, /LANGUAGE plpgsql\s+AS \$platform_admin_audit_trigger\$[\s\S]*END;\s+\$platform_admin_audit_trigger\$;/);
  assert.match(bootstrap, /CREATE TRIGGER platform_admin_audit_logs_append_only[\s\S]*BEFORE UPDATE OR DELETE/);
  assert.match(bootstrap, /CREATE TABLE IF NOT EXISTS platform_admin_audit_logs/);
  assert.match(bootstrap, /ALTER TABLE public\.platform_admin_audit_logs ENABLE ROW LEVEL SECURITY;/);
  assert.match(bootstrap, /CREATE POLICY platform_admin_audit_logs_platform_admin ON public\.platform_admin_audit_logs/);
});

test('tenant-owned Central tables require the matching tenant or platform-admin context', () => {
  for (const table of ['backup_config', 'tenant_db_config', 'tenant_modules', 'tenant_pricing_configs', 'invoices', 'tenant_branch_links', 'central_user_index', 'payment_orders', 'billing_events', 'company_documents', 'central_kyc_records']) {
    const start = migration.indexOf(`CREATE POLICY ${table === 'tenant_modules' ? 'tenant_modules_access' : table === 'tenant_pricing_configs' ? 'tenant_pricing_configs_access' : table === 'invoices' ? 'invoices_tenant_access' : table === 'tenant_branch_links' ? 'tenant_branch_links_access' : table === 'central_user_index' ? 'central_user_index_access' : table === 'payment_orders' ? 'payment_orders_tenant_access' : table === 'billing_events' ? 'billing_events_tenant_access' : table === 'company_documents' ? 'company_documents_tenant_access' : table === 'central_kyc_records' ? 'central_kyc_records_tenant_policy' : table + '_tenant_access'} ON public.${table}`);
    assert.ok(start >= 0, `tenant policy missing for ${table}`);
    const end = migration.indexOf(';', start);
    const policy = migration.slice(start, end);
    assert.match(policy, /jwt\.claims\.is_platform_admin/);
    assert.match(policy, /app\.current_tenant/);
  }
});

test('global Central ledgers and settings are restricted to platform-admin context', () => {
  for (const [table, policyName] of [
    ['payment_webhook_events', 'payment_webhook_events_platform_admin'],
    ['platform_settings', 'platform_settings_platform_admin'],
    ['central_gst_records', 'central_gst_records_platform_admin'],
    ['company_document_reviews', 'company_document_reviews_platform_admin'],
    ['tenant_migration_jobs', 'tenant_migration_jobs_platform_admin'],
    ['tenants', 'tenants_platform_admin_access'],
  ]) {
    const start = migration.indexOf(`CREATE POLICY ${policyName} ON public.${table}`);
    assert.ok(start >= 0, `platform-only policy missing for ${table}`);
    const end = migration.indexOf(';', start);
    assert.match(migration.slice(start, end), /jwt\.claims\.is_platform_admin/);
  }
});

test('migration does not force table-owner RLS before deployed role ownership is verified', () => {
  assert.doesNotMatch(migration, /FORCE ROW LEVEL SECURITY/i);
  assert.match(migration, /app role must not own/i);
});

test('KYC tenant RLS policy and tenant-scoped uniqueness match in both install paths', () => {
  for (const source of [migration, bootstrap]) {
    const policyStart = source.indexOf('CREATE POLICY central_kyc_records_tenant_policy ON public.central_kyc_records');
    assert.ok(policyStart >= 0, 'tenant-scoped KYC policy must exist');
    const policyEnd = source.indexOf(';', policyStart);
    const policy = source.slice(policyStart, policyEnd);
    assert.ok(policy.includes("current_setting('jwt.claims.is_platform_admin'"));
    assert.ok(policy.includes("current_setting('app.current_tenant'"));
    assert.ok(policy.includes('tenant_id::text'));
    assert.ok(!source.includes('CREATE POLICY central_kyc_records_platform_admin ON public.central_kyc_records'));
  }
  assert.ok(
    migration.includes('DROP POLICY IF EXISTS central_kyc_records_platform_admin ON public.central_kyc_records;'),
    'upgrade must remove the legacy platform-only policy before recreating tenant-scoped policy'
  );
  assert.ok(centralPrisma.includes('@@unique([tenant_id, aadhaar_hash])'));
  assert.ok(bootstrap.includes('CREATE UNIQUE INDEX IF NOT EXISTS central_kyc_records_tenant_id_aadhaar_hash_key'));
  assert.ok(kycTenantMigration.includes('CREATE UNIQUE INDEX IF NOT EXISTS central_kyc_records_tenant_id_aadhaar_hash_key'));
  assert.ok(!bootstrap.includes('aadhaar_hash    TEXT NOT NULL UNIQUE'), 'fresh install must not enforce global Aadhaar uniqueness');
});

test('tenant migration-job trigger uses a valid PostgreSQL dollar-quoted function body', () => {
  const migrationJobs = fs.readFileSync(path.join(root, 'db-migrations/20261125_tenant_migration_jobs.sql'), 'utf8');
  assert.match(migrationJobs, /LANGUAGE plpgsql\s+AS \$\$[\s\S]*?END;\s+\$\$;/);
  assert.doesNotMatch(migrationJobs, /LANGUAGE plpgsql\s+AS \$\s/);
});


test('candidate verification sessions and consent events have tenant-scoped RLS after their ledger migration', () => {
  for (const table of ['candidate_verification_sessions', 'candidate_verification_consent_events']) {
    assert.ok(candidateVerificationRlsMigration.includes(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`));
    assert.ok(candidateVerificationRlsMigration.includes(`CREATE POLICY `) && candidateVerificationRlsMigration.includes(`ON public.${table}`));
  }
  assert.ok(candidateVerificationRlsMigration.includes("current_setting('jwt.claims.is_platform_admin', true) = 'true'"));
  assert.ok(candidateVerificationRlsMigration.includes("tenant_id::text = current_setting('app.current_tenant', true)"));
  assert.ok(!candidateVerificationRlsMigration.includes('FOR ALL'));
  assert.ok(!candidateVerificationRlsMigration.includes('FOR DELETE'));
});


test('tenant migration worker state has platform-only RLS in upgrade and fresh-install paths', () => {
  for (const source of [migrationJobStateMigration, bootstrap]) {
    assert.match(source, /ALTER TABLE public\\.tenant_migration_job_state ENABLE ROW LEVEL SECURITY;/);
    assert.match(source, /CREATE POLICY tenant_migration_job_state_platform_admin ON public\\.tenant_migration_job_state/);
    assert.match(source, /current_setting\\('jwt\\.claims\\.is_platform_admin', true\\) = 'true'/);
  }
  assert.match(migrationJobStateMigration, /lease_token_hash VARCHAR\\(64\\)/);
  assert.match(migrationJobStateMigration, /FOR ALL/);
});
