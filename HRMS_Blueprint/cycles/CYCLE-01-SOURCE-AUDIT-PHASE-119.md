# Cycle 01 — Source Audit Phase 119: Migration inventory and dependency-order review

Date: 2026-12-01
Branch: architecture/postgres-tenant-isolation
Mode: Static migration/source/documentation inventory only
Protected main: untouched
Application source/tests/schema/SQL: unchanged

## Scope
Inventory the current Central SQL artifacts, operational Prisma migration directory, documented apply order, package scripts and Railway startup command. The purpose is to prevent an unsafe migration from being mistaken for an approved PostgreSQL tenant migration. No migration was executed.

## Current migration inventory

### Central/platform SQL artifacts
| Artifact | Observed purpose | Disposition from source/docs |
|---|---|---|
| 20260606_rls_and_function_fix.sql | Historical Central RLS/function hardening | Retained history; not safe to rerun blindly; policy creation not fully idempotent |
| 20260813_gst_canonical_columns_and_backup_config.sql | Central GST/backup-config compatibility | Currently invoked by Railway startup helper on every deploy |
| 20261124_payment_order_ledger.sql | Payment order and webhook ledger component | Historical component; consolidated into Central platform upgrade |
| 20261124_company_document_workflow.sql | Company document workflow component | Historical component; consolidated into Central platform upgrade |
| 20261124_tenant_onboarding_progress.sql | Central tenant onboarding fields | Historical component; consolidated into Central platform upgrade |
| 20261124_tenant_storage_lifecycle.sql | Central tenant storage lifecycle columns/checks | Historical component; consolidated into Central platform upgrade |
| 20261125_central_platform_schema_upgrade.sql | Consolidated Central schema upgrade | README identifies as preferred single-file Central upgrade |
| 20261125_central_kyc_tenant_isolation.sql | Central KYC tenant_id, uniqueness and tenant RLS | Separate ordered KYC migration; existing rows remain tenant_id NULL |
| 20261125_central_kyc_employee_link.sql | Optional KYC employee link | README says apply after KYC tenant isolation and before enabling link endpoint |
| 20261125_tenant_migration_jobs.sql | Central append-only migration inventory table + RLS | Apply before enabling inventory endpoint |
| 20261126_tenant_provisioning_leases.sql | Central provisioning lease metadata | Apply to Central only after verified backup |
| 20261128_central_rls_policy_completion.sql | Final Central RLS policy set | Prepared migration; README says not production-executed |
| 20261124_tenant_storage_inventory.sql | Read-only diagnostic | Not a migration; read-only transaction/rollback |
| 20261125_tenant_postgres_inventory.sql | Read-only inventory | Not a schema/data migration |
| 20261125_tenant_storage_classification_preview.sql | Read-only storage classification preview | Not a migration; no metadata mutation |

### Operational Prisma migrations
- Operational schema source is backend/prisma/schema.prisma and targets PostgreSQL.
- The only checked-in Prisma migration directory is literally named backend/prisma/migrations     11223; it contains one initial migration and migration_lock.toml with provider=mssql.
- The initial migration uses SQL Server syntax. It is not a PostgreSQL baseline or upgrade chain and must not be run against PostgreSQL.
- backend/package.json still exposes migrate = npx prisma migrate dev. The script is unsafe for the current operational history until the baseline is reconciled and an approved PostgreSQL migration chain exists.

## Deployment and runner observations
- railway.json starts backend/scripts/apply_canonical_schema_migration.js before server.js.
- The helper reads only 20260813_gst_canonical_columns_and_backup_config.sql, splits it into statements, and executes statements one-by-one through centralPrisma.$executeRawUnsafe.
- The helper catches migration errors and resolves without a non-zero exit, so the chained server startup can continue after a migration failure. This remains the existing GAP-0078 deployment/migration-gate issue.
- The helper changes CENTRAL_DATABASE_URL to CENTRAL_DIRECT_URL when present and not in CI. This is intentional for direct migration connectivity but must remain a Central-only target.
- No central ordered migration ledger/manifest or exact schema-drift gate was found. README documents a manual dependency order and explicitly warns against separately rerunning component migrations after the consolidated upgrade.

## Dependency ordering documented or implied
1. Verified Central backup and target identity check before any Central upgrade.
2. Apply the preferred consolidated Central platform upgrade (or reconcile a partial prior deployment first); do not also blindly reapply its component migrations.
3. Apply KYC tenant isolation only after the Central KYC table exists; preserve existing tenant_id NULL rows pending evidence-based ownership reconciliation.
4. Apply KYC employee-link migration after KYC tenant isolation and before enabling that endpoint.
5. Apply tenant migration-jobs and provisioning-lease migrations to Central before enabling their dependent platform workflows.
6. Apply final Central RLS completion only after reviewing prior policy names and stale permissive policies; the KYC policy mismatch remains GAP-0120.
7. Separately establish the operational PostgreSQL baseline and ordered upgrade chain. This cannot be substituted by Central SQL migrations, Prisma db push in CI, or the read-only tenant migration inventory test.
8. Before production enablement, verify the deployed Central role is not owner/superuser/BYPASSRLS, inspect live pg_policies and grants, and test fresh bootstrap vs upgrade path under a restricted non-owner role.

## Existing findings revalidated — no duplicate IDs
- GAP-0003 P0 remains open: no canonical PostgreSQL operational Prisma migration history; legacy lock/history is MSSQL.
- GAP-0047/GAP-0048 remain open for deployed Central role/catalog and clean-install/upgrade policy verification; static source parity is not live catalog evidence.
- GAP-0078 P1 remains open: Railway startup migration is non-fatal, statement-by-statement and not a controlled migration stage.
- GAP-0115 remains a separate historical Central SQL syntax issue; Phase 119 did not execute SQL or re-parse all function bodies and does not close it.
- GAP-0120 P1 remains open: upgrade path may retain central_kyc_records_tenant_policy while fresh bootstrap does not.
- GAP-0004 remains open for actual shared-to-dedicated paid data migration/promotion and provisioning recovery.
- No new gap ID assigned. Historical component/consolidated duplication is a sequencing and drift-control risk already captured by the migration-baseline/deployment findings; do not create duplicate root-cause IDs.

## Execution and disposition
- Static file inventory, SQL text inspection, package script and deployment configuration review only.
- No SQL parser, migration, db push, database/catalog, server, deployment, provider, backup or restore operation was run.
- No application source/test/schema/SQL changes; copyAllowed=false; protected main untouched.
- Migration inventory is not an execution authorization. Do not run the legacy Prisma migrate command or manually apply a partial Central sequence without verified backup, exact dependency review and explicit approval.

## Next recommended audit
Reconcile the current operational Prisma schema against the legacy initial SQL and identify a safe PostgreSQL baseline strategy without generating or applying migrations. Produce a schema-drift and migration acceptance checklist, then return to P0 identity and tenant-promotion runtime gates.