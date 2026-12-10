# Cycle 01 — Phase 70 source audit: SQL DDL, Prisma alignment and migration control

**Date:** 2026-11-30  
**Repository:** Krinki-dev/HRMS  
**Branch:** architecture/postgres-tenant-isolation  
**Starting HEAD:** 8704209140a2253e4047b2a6138388b0557dbbfd  
**Scope:** Static reconciliation of both Prisma schemas, Central bootstrap SQL, Central additive migrations, tenant migration artifacts and the documented provisioning sequence. No database or runtime operations.

## 1. Executive result

- Verified the working branch was identical to the Phase 69 final HEAD before this phase; compare returned `identical`, ahead 0 / behind 0.
- Compared all 17 Central Prisma models with the 17 table declarations in `backend/prisma/central_schema.sql`. The field-name reconciliation found no model fields missing from the corresponding bootstrap table definitions.
- Compared the Central RLS completion migration with the 17 Central models. It enables RLS on all 17 Central tables. This is a source-level coverage check, not proof that the migration has been applied or that the deployed database role is RLS-safe.
- **New GAP-0115 P1:** the PL/pgSQL immutable-audit trigger function uses a malformed lone-dollar body delimiter in both `backend/db-migrations/20261125_tenant_migration_jobs.sql` (line 40) and `backend/prisma/central_schema.sql` (line 618). PostgreSQL function bodies require a matching dollar-quote delimiter such as `$$`; the checked-in `AS $` / `$;` form is invalid. The dedicated migration transaction cannot complete as authored; the fresh-install bootstrap also fails at this function definition.
- **GAP-0003 P0 remains open:** operational Prisma is PostgreSQL, but its only checked-in migration history is still locked to `mssql` and contains SQL Server syntax. There is no canonical PostgreSQL tenant baseline or versioned PostgreSQL operational migration sequence. The backend `migrate` script still invokes `prisma migrate dev` against the operational schema, so it must not be used until the history is replaced and verified.
- Central KYC uniqueness remains migration-dependent: the fresh-install Central SQL baseline declares global uniqueness on `aadhaar_hash`; `20261125_central_kyc_tenant_isolation.sql` replaces it with tenant-scoped uniqueness to match the current Central Prisma model. The post-baseline migration is therefore part of the required install/upgrade sequence.
- The Central upgrade `20261125_central_platform_schema_upgrade.sql` creates five additive tables (payment orders, webhook inbox, company documents, review history and billing events) and adds storage/onboarding fields. It does not create the separate migration-job table or provisioning-lease columns; those are separate artifacts with their own prerequisites.
- No new operational schema mismatch was established by the static field-name comparison. No existing risk was closed.

## 2. Central Prisma / bootstrap reconciliation

### 2.1 Model and table coverage

- `backend/prisma/central.prisma`: 17 model declarations.
- `backend/prisma/central_schema.sql`: 17 corresponding `CREATE TABLE` declarations.
- Static field-name comparison: no missing model fields in the corresponding bootstrap table declarations; no extra bootstrap table was found.
- The 17-table Central RLS completion artifact lists all 17 Central models, including `tenant_migration_jobs`.
- This does not validate PostgreSQL types, indexes, defaults, FK semantics, check constraints, extension availability, actual deployed catalog state or RLS bypass behavior. Those require PostgreSQL validation/catalog inspection in an approved environment.

### 2.2 Migration-dependent Central schema

- `central_schema.sql` still declares `central_kyc_records.aadhaar_hash` globally unique.
- Current `central.prisma` expresses tenant-scoped uniqueness, and `20261125_central_kyc_tenant_isolation.sql` drops the global constraint and creates `(tenant_id, aadhaar_hash)`.
- Therefore, a fresh install must not stop after `central_schema.sql`; it must apply the reviewed Central add-ons in the documented order. Legacy rows intentionally remain `tenant_id IS NULL`; do not backfill by guessing.
- `20261125_central_platform_schema_upgrade.sql` does not include the migration-job table or provisioning lease fields. The separate `20261125_tenant_migration_jobs.sql` and `20261126_tenant_provisioning_leases.sql` artifacts are prerequisites for their respective features.
- `20261128_central_rls_policy_completion.sql` covers all 17 models but remains a separately gated artifact. The README correctly requires reviewing the legacy Settings DB-config routes and verifying that the deployed application role is not table owner, superuser or `BYPASSRLS` before enabling it.

## 3. GAP-0115 — malformed PL/pgSQL body delimiter

- **Priority:** P1
- **Status:** Open — source-confirmed SQL syntax defect; not executed against PostgreSQL
- **Affected files:**
  - `backend/db-migrations/20261125_tenant_migration_jobs.sql`, function body delimiter at line 40.
  - `backend/prisma/central_schema.sql`, corresponding function body delimiter at line 618.
- **Finding:** `public.prevent_tenant_migration_job_mutation()` is declared with `AS $` and terminated with `$;`. A lone dollar is not a valid PostgreSQL dollar-quoted string delimiter. Both scripts contain the same malformed function definition.
- **Impact:** The dedicated migration is wrapped in `BEGIN` / `COMMIT`; a syntax error aborts the transaction, so the migration-job table, policy and trigger are not installed by that script. The fresh-install bootstrap fails when it reaches the function definition and may leave earlier non-transactional DDL partially applied.
- **Required fix direction:** Use a valid matching delimiter (for example `AS $$ ... $$;`) in both artifacts; keep the two definitions identical. Do not execute either script until the correction is reviewed.
- **Acceptance tests:** parse/apply the dedicated migration against a disposable clean PostgreSQL database; verify table, indexes, RLS and trigger; verify UPDATE and DELETE are rejected while INSERT succeeds under the intended role; apply the fresh-install bootstrap from empty state; compare resulting columns/constraints/indexes against `central.prisma`; test rerun behavior.
- No runtime failure or production impact is claimed; neither script was executed in this audit.

## 4. Operational tenant schema and migration control

- `backend/prisma/schema.prisma` declares PostgreSQL and reads `DEV_TENANT_DATABASE_URL` (with `DEV_TENANT_DIRECT_URL` for direct operations).
- The checked-in legacy migration directory is literally named `backend/prisma/migrations     11223`; its lock file says `provider = "mssql"`, and its initial migration uses SQL Server constructs such as `BEGIN TRY`, `NVARCHAR`, `BIT`, `DATETIME2`, `[dbo]` and clustered indexes.
- `backend/package.json` still exposes `"migrate": "npx prisma migrate dev"`. With the current PostgreSQL datasource and MSSQL migration lock/history, this is not a safe tenant migration workflow.
- The repository's standalone SQL files are Central/platform migrations or read-only Central inventory scripts; they do not constitute a PostgreSQL operational baseline for the 82 current operational Prisma model declarations.
- The README explicitly says not to run the MSSQL history against PostgreSQL and requires a reconciled PostgreSQL baseline before tenant migration work. That warning is correct but does not itself prevent accidental invocation of the package script.
- GAP-0003 P0 remains open. Required work includes a versioned PostgreSQL baseline, ordered upgrade chain, checksum/history tracking, clean-install and upgrade tests, and a guarded command that cannot silently target a live customer database.

## 5. Migration ordering and drift-control conclusions

The current README documents a useful separation of Central and operational database roles, but the Central install/upgrade steps remain distributed across component files and feature-specific notes. Treat the following as a dependency map, not permission to run migrations:

1. Central fresh install: `backend/prisma/central_schema.sql`.
2. Existing Central upgrade: `20261125_central_platform_schema_upgrade.sql` (the user previously supplied verification of this Central upgrade; this phase did not query the live database).
3. Central KYC tenant isolation: after the Central KYC baseline exists; required for the current tenant-scoped unique contract.
4. KYC employee-link column: after KYC tenant-isolation migration and before enabling the link endpoint.
5. Tenant migration-job table: before enabling the platform storage-inventory audit endpoint. Its current SQL has GAP-0115.
6. Provisioning lease metadata: before deploying signup code that expects lease columns.
7. Central RLS completion: only after reviewing/disabling or migrating legacy direct-DB-config routes and verifying deployed DB role ownership/BYPASSRLS.
8. Tenant operational PostgreSQL baseline and subsequent upgrades: not yet present; GAP-0003 P0 blocks tenant migration/copy/promotion.

The component Central files retained as history must not be blindly replayed after the consolidated upgrade. A single machine-readable migration manifest and environment-specific release gate are still needed. Every migration should record target database role, dependencies, checksum, transactional/retry behavior, expected schema version and post-migration assertions. Drift should be detected against the expected catalog before application rollout.

## 6. Verification and safety

- Branch start verified identical to `8704209140a2253e4047b2a6138388b0557dbbfd`.
- Recursive tree: 617 entries, not truncated.
- Static comparisons: 17 Central models ↔ 17 Central bootstrap tables; no field-name gaps found; Central RLS artifact names 17 tables.
- No Prisma validate/generate, SQL parser, PostgreSQL execution, database catalog query, migration, backup/restore, tests, CI run, deployment, payment/provider call, credential change or destructive operation was performed.
- No application code, Prisma schema, SQL or migration was changed. Documentation only. `main` untouched.
- Existing GAP-0001, GAP-0002, GAP-0003, GAP-0004, GAP-0005, GAP-0006 and GAP-0102 remain open; no risk closed.
- Next: reconcile Central/operational datasource lifecycle and worker connections, finish active scalar-reference ledger, then independently verify the migration-ready manifest and final implementation roadmap. Keep inventory copy disabled; do not start application implementation before audit and roadmap verification are complete.
