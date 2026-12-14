# Cycle 01 — Source Audit Phase 142: P0 tenant, identity, migration and recovery disposition

**Date:** 2026-12-14  
**Repository:** `Krinki-dev/HRMS`  
**Branch:** `main` (canonical single development branch per 2026-12-10 handover)  
**Audited source SHA:** `0f2c639b56d8ccfbb106b0000ba0308b64617bdc`  
**Work package:** HRMS-CORR-002  
**Scope:** Current-source revalidation of GAP-0001–GAP-0006. Static source, schema, migration-history and test-inventory review only.

## Executive disposition

| Finding | Current disposition | Evidence-based conclusion |
|---|---|---|
| GAP-0001 | Fixed — Awaiting HTTP/browser E2E | Central tenant UUID and operational company UUID are carried separately in tokens and resolved through selected Central identity. Full login/OTP/refresh/logout/reset browser and HTTP acceptance is still missing. |
| GAP-0002 | Open | Shared-schema isolation relies on company predicates as designed; current tests do not exhaustively cover every company-owned model, mounted route, nested resource, export, worker and bulk operation. |
| GAP-0003 | Open — P0 blocker | Current operational Prisma schema has 82 models; only legacy init SQL has 76 CREATE TABLE statements, six models absent, and the only checked-in migration lock is MSSQL with T-SQL DDL. No canonical PostgreSQL tenant migration baseline exists. |
| GAP-0004 | Partially implemented | Signup preflight, storage descriptor, bounded lease, atomic company/role/admin seed and guarded activation exist. Paid shared-to-dedicated migration is inventory-only; no copy/cutover/rollback implementation or full disposable lifecycle proof exists. |
| GAP-0005 | Partially implemented | Manual Platform Admin recovery queue and retry endpoint now exist; recovery claims a bounded lease and verifies existing company/admin/role/Central identity. No automatic worker; database-backed crash/concurrency/retry integration proof remains incomplete. |
| GAP-0006 | Open — P0 blocker | Tenant backup allows only ready dedicated targets. Shared-schema backup is blocked; Central/MinIO coverage, application-layer artifact encryption and restore implementation/drill are absent. Permanent deletion correctly remains fail-closed. |

No P0 finding is newly closed by this phase. No new GAP ID was assigned.

## Evidence by finding

### GAP-0001 — Central tenant vs operational company identity

- `backend/modules/auth/auth.service.js` signs access tokens with distinct `centralTenantId` and `companyId`; refresh tokens also carry both identities.
- `backend/shared/utils/tenantResolver.js` explicitly resolves operational `companyId` from authenticated user context and Central tenant ID from the signed identity (or verified platform-admin tenant context).
- `backend/test/auth-company-selection.test.js` covers selected Central-indexed user/company resolution and OTP identity binding; `backend/test/auth-refresh-tenant-binding.test.js` covers signed tenant/company mismatch rejection.
- These are primarily source-text/pure-helper assertions. The separate real-Central-PostgreSQL auth middleware test is optional and requires `AUTH_TEST_CENTRAL_DATABASE_URL`; complete HTTP/browser login, OTP, refresh rotation/replay, logout and password-reset E2E remains unverified.
- **Disposition:** retain Fixed — Awaiting HTTP/PostgreSQL/browser E2E. No production identity or session was exercised.

### GAP-0002 — Shared public-schema company isolation

- Frozen architecture uses tenant DB/schema routing plus mandatory `company_id` predicates for operational HR tables; operational RLS is not the isolation mechanism and GAP-0030's earlier missing-operational-RLS premise is superseded under the frozen design.
- Existing evidence includes mocked ownership regressions and real disposable-PostgreSQL Payroll/Compliance integration tests. These do not constitute exhaustive coverage across all 82 models, mounted routes, nested child records, exports, jobs, notifications and bulk operations.
- **Disposition:** Open. Build a two-company/one-tenant disposable PostgreSQL fixture and map every active company-owned model to read/write paths, including deliberately foreign IDs and negative assertions.

### GAP-0003 — Canonical PostgreSQL migration baseline

- `backend/prisma/schema.prisma` declares `provider = "postgresql"`; its datasource uses `DEV_TENANT_DATABASE_URL` and `DEV_TENANT_DIRECT_URL`.
- The only checked-in operational migration history is the whitespace-suffixed path `backend/prisma/migrations     11223/`. Its `migration_lock.toml` says `provider = "mssql"`; `20260310153658_init/migration.sql` contains `BEGIN TRY`, `[dbo]`, `NVARCHAR`, `DATETIME2` and other SQL Server syntax.
- Static comparison found **82 Prisma models vs 76 CREATE TABLE statements** in that legacy init SQL. The six Prisma models without a matching legacy CREATE TABLE are: `backup_config`, `employee_addresses`, `employee_education`, `employee_family`, `employee_prev_employment`, and `employee_onboarding_draft`. Current route/service review confirms the five Employee record/draft models are actively used by mounted Employee endpoints; the operational `backup_config` model is not used by the active backup path inspected, which reads Central `backup_config`. Treat that model as an explicit classification decision, not an automatic omission.
- `backend/scripts/migrate-deploy.js` expects a canonical `backend/prisma/migrations` directory, requires a PostgreSQL lock and non-empty migration SQL, and rejects SQL Server syntax. The current repository has no such canonical directory; the guard is expected to block deployment migration rather than silently no-op.
- `backend/package.json` now routes `npm run migrate` through this guarded script. Do not use `prisma migrate dev`, `migrate reset`, `db push`, or the legacy MSSQL history against any customer or production database.
- A review-only generator already exists at `.github/workflows/postgres-baseline.yml` with `workflow_dispatch`. It validates the Prisma schema, generates a candidate via `prisma migrate diff --from-empty`, applies it only to disposable PostgreSQL 16, verifies schema equivalence with a reverse diff, rejects T-SQL syntax, and uploads a 14-day artifact. It was not run for this audit SHA; no baseline artifact was generated or reviewed in this session.
- Root and backend Railway start commands still chain `apply_canonical_schema_migration.js` before server startup. That script targets the Central compatibility SQL file (not the operational tenant baseline), executes its statements in one Prisma transaction, and fails startup if it fails. This remains a deployment-time Central schema mutation that needs a separately governed migration stage; it is not evidence of a tenant PostgreSQL baseline.
- **Disposition:** Open, P0. Generate a candidate baseline from the current Prisma schema in an isolated build environment, reconcile all six missing-model histories and actual supported tenant schema snapshots, review DDL and constraints, then prove clean install and upgrade paths on disposable PostgreSQL before adopting it.

### GAP-0004 — Shared/dedicated storage lifecycle and paid promotion

- `tenantStorageConfig.js` assigns managed Free/Trial tenants to shared `public` and paid managed-cloud plans to UUID-derived dedicated schemas; customer-managed PostgreSQL is modeled as a dedicated database.
- `tenantStorageResolver.js` rejects unclassified or non-ready storage, enforces shared/public and dedicated/UUID-schema matching, and validates PostgreSQL targets. Production `tenant.js` calls this resolver before setting `req.db`; resolver failures return 503. The development-only root/preview fallback to `DEV_TENANT_DATABASE_URL` remains an explicit dev convenience and must not be mistaken for production routing.
- Signup preflights the database and minimum tables, creates a Central provisioning lease and inactive index, seeds the operational company/role/admin in one tenant transaction, and activates tenant + index only with the same unexpired lease token.
- Platform Admin `/tenants/:id/migration-preview` calls the inventory inspector and writes an immutable `inventory_only` or `blocked` audit row. It does not create the destination schema, copy tenant data, change routing metadata, or activate a paid subscription. No promotion/cutover/rollback service was found in the inspected active path.
- **Disposition:** Partially implemented. Full disposable Central + operational PostgreSQL signup/first-login/failure-injection tests and paid migration copy/cutover/reconciliation/rollback remain required.

### GAP-0005 — Provisioning recovery

- Current code has a Platform Admin-only `GET /provisioning-queue` and `POST /provisioning-queue/:id/retry` in `backend/modules/platform/admin.routes.js`.
- `adminProvisioningQuery.js` selects failed or expired provisioning leases. `provisioningRecovery.service.js` atomically claims an eligible tenant with a new lease token, increments attempts with a limit of five, verifies the existing operational company, administrator, Super Admin role and Central identity mapping, and only then activates.
- Unit tests cover validation and selected mocked recovery states; they do not yet prove concurrent claim exclusion, crash windows, retry after a committed seed, or real Central + tenant PostgreSQL behavior.
- No automatic background recovery worker was found. Recovery is manual Platform Admin action, not autonomous retry.
- **Disposition:** Partially implemented; update the stale prior description that claimed there was no admin retry path. Keep database-backed failure-injection/concurrency acceptance open.

### GAP-0006 — Backup, restore and deletion safety

- `tenantBackupTarget.js` deliberately permits only ready dedicated-schema or supported dedicated-database targets; shared/legacy storage is rejected.
- `backupService.js` creates gzip SQL dumps and uploads them; the dump pipeline does not apply the imported application encryption helper to the artifact. OAuth credential encryption is separate.
- No restore implementation/drill was found in the reviewed active path. Shared public-schema tenant-filtered backup, Central database coverage and MinIO object coverage are not implemented as a verified tenant restore workflow.
- Standard `server.js` does not activate `backupService.scheduleAll()`; scheduler schema/cadence defects remain tracked under backup scheduler findings.
- `tenantDeletion.service.js` calls a mandatory backup path and the deletion guard blocks shared/legacy and unsupported targets. Permanent deletion remains fail-closed pending independently verified restore and approval.
- **Disposition:** Open, P0. Keep deletion disabled until encrypted artifact/key recovery, shared and dedicated tenant ownership, Central/object coverage, and independently witnessed restore integrity are verified.

## Documentation drift corrected in this phase

- `HRMS_Blueprint/25_TENANT_STORAGE_RESOLVER.md` previously said the resolver was not wired into tenant middleware. Current `backend/shared/middleware/tenant.js` imports and calls it for known tenants in both production and the non-fallback development tenant path. The document is updated to describe actual behavior and retain the explicit development fallback caveat.
- Earlier Phase 141 notes said the package migrate script still invoked `prisma migrate dev`; current `backend/package.json` instead invokes the guarded `scripts/migrate-deploy.js`. The underlying lack of a canonical PostgreSQL migration history remains unchanged.

## CI and verification limits

- The audited source head is `0f2c639b56d8ccfbb106b0000ba0308b64617bdc`.
- GitHub Actions on the audited source SHA: Backend Tests run **48542040766** — success; Tenant Migration PostgreSQL Integration run **48542040733** — success. After the Phase 142 documentation follow-up, code-identical source commit `05e7d50a7abedf9bc0a7e4d264f7aa3fddf9cbe3` was tested: Backend Tests run **49201689532** passed **411/411** (0 failed, 0 skipped); Tenant Migration PostgreSQL Integration run **49201689439** succeeded, including inventory, audit RLS and provisioning queue integration. Later commits only changed documentation/branch policy. These suites do not establish the missing acceptance coverage listed above.
- No local test command was run in this session because no repository checkout/runtime is available in this environment. A direct checkout attempt could not resolve GitHub from the execution container.
- No database connection, catalog query, SQL execution, migration, backup, restore, deployment, payment, provider, customer-data or destructive operation was performed.
- No application source, tests, Prisma schema, SQL or migration files changed. Documentation only. `main` remains the canonical branch; no module sign-off granted.

## Next safe execution

1. Continue HRMS-CORR-002 by generating a **candidate only** PostgreSQL baseline from the current Prisma schema in an isolated disposable build; compare its 82-model DDL with all six models missing from the legacy init and with known supported tenant snapshots.
2. Add fresh-install and upgrade-snapshot disposable PostgreSQL tests; retain the migration deploy guard and do not apply any migration to customer/production databases.
3. Build the two-company operational isolation fixture (GAP-0002) and full Central + operational signup/first-login lifecycle tests (GAP-0004).
4. Do not start paid shared-to-dedicated copy/cutover or tenant deletion until data reconciliation and restore gates are independently proven.


## Phase 142 CI follow-up — 2026-12-14
- Documentation follow-up commit `05e7d50a7abedf9bc0a7e4d264f7aa3fddf9cbe3` preserved all application source/tests/schema/SQL; GitHub Actions ran on this code-identical source state.
- Backend Tests run **49201689532**: **411 passed, 0 failed, 0 skipped**.
- Tenant Migration PostgreSQL Integration run **49201689439**: success; PostgreSQL migration inventory integration, Platform Admin audit RLS integration and provisioning queue PostgreSQL integration steps all succeeded.
- Subsequent commits `ddc42a803302a5d5be47872c2a1e5c462ce9cd26` and `92af2f5d622632581ee58f0b43c4da51d62dd02a` only align documentation/branch policy and refresh the index date; no application code changed after the tested commit.
- These green suites are useful regression evidence, but they do not create the missing canonical tenant migration baseline, exhaustive two-company isolation suite, full signup/paid-promotion lifecycle proof or backup restore drill. GAP-0001–0006 dispositions remain unchanged.
