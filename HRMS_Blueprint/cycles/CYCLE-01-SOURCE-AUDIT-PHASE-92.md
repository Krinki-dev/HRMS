# Cycle 01 — Phase 92: P0 source-to-test evidence reconciliation

**Date:** 2026-12-01  
**Repository:** `Krinki-dev/HRMS`  
**Branch:** `architecture/postgres-tenant-isolation`  
**Scope:** Static source and test-suite inspection for active P0 findings. No test execution or database operation.

## 1. Executive result

The six active P0 blockers were cross-checked against current source, test files and CI configuration. Selected tests exist, including real disposable PostgreSQL integration suites, but they do not establish full release acceptance for the P0 scope.

Active P0 findings remain:
- GAP-0001 — Central/operational identity and authentication E2E.
- GAP-0002 — exhaustive company isolation across shared operational storage.
- GAP-0003 — canonical PostgreSQL migration baseline.
- GAP-0004 — signup, provisioning and paid-storage lifecycle.
- GAP-0006 — shared/dedicated backup and independently verified restore.
- GAP-0020 — real WebSocket ticket/upgrade/isolation integration.

GAP-0021 and GAP-0066 remain closed only for their narrow handler-export and syntax defects. GAP-0030 remains superseded/not a defect under the approved architecture. No P0 status was upgraded to verified closed in Phase 92.

## 2. Finding-by-finding evidence

### GAP-0001 — Authentication and identity boundary

**Current test evidence**
- `auth-company-selection.test.js`, `auth-refresh-tenant-binding.test.js`, `tenant-identity.test.js` and `otp-tenant-isolation.test.js` are predominantly source-text/pure-helper assertions.
- `auth-middleware.test.js` exercises the real middleware against Central PostgreSQL when `AUTH_TEST_CENTRAL_DATABASE_URL` is set.
- `auth-provisioning-readiness.test.js` reads source files and asserts source patterns; it is not an end-to-end signup/login test.

**Gap:** no authenticated HTTP/browser sequence proving login, selected workspace, OTP, refresh rotation, logout revocation and password reset against both Central and operational databases. The middleware integration alone does not prove the full session lifecycle.

**Acceptance:** disposable Central + operational PostgreSQL; tenant A/B; duplicate tenant-local UUIDs; host/body mismatch; multiple workspaces; OTP issue/verify; refresh/logout/replay; browser deep-link and selected-company consistency.

### GAP-0002 — Shared operational company isolation

**Current test evidence**
- Mocked service ownership tests: `ownership-regression.test.js`, `leave-company-scope.test.js`, `assets-tenant-ownership.test.js`, `attendance-tenant-ownership.test.js`, `performance-tenant-ownership.test.js`, `training-tenant-ownership.test.js`.
- Real PostgreSQL integration tests: `payroll-integration.test.js` and `compliance-integration.test.js`, each scoped to selected company-isolation cases.
- `rls-tenant-isolation.test.js` exercises Central `tenant_modules` RLS with a non-owner role; it is not a complete operational company-isolation suite.
- Phase 85 inventories 83 operational Prisma models, but the model inventory is not a complete active-writer/reader test map.

**Gap:** selected module regressions do not prove every active route, nested child, export, worker, bulk operation or polymorphic reference is company-scoped. The test README explicitly warns that PostgreSQL table owners/superusers bypass RLS; production role attributes must be checked separately.

**Acceptance:** two operational companies in one disposable tenant database; route × model × operation inventory; negative foreign-ID tests for all active read/write paths; include exports, workers, nested relations and bulk operations. No reliance on unverified operational RLS.

### GAP-0003 — PostgreSQL migration baseline

**Current source evidence**
- `backend/prisma/schema.prisma` declares PostgreSQL.
- The only Prisma migration directory is literally named `migrations     11223`; its `migration_lock.toml` says `provider = "mssql"`.
- Its `20260310153658_init/migration.sql` begins with `BEGIN TRY`, uses `[dbo]`, `NVARCHAR`, `BIT` and SQL Server constraint syntax.
- `backend/package.json` still exposes `prisma migrate dev`.
- `railway.json` chains `scripts/apply_canonical_schema_migration.js` before server start. That script executes a Central SQL file statement-by-statement and catches migration errors while continuing startup.

**Gap:** no canonical operational PostgreSQL migration history or proven clean-install/upgrade path. The separate Railway Central SQL helper is not a substitute for a canonical operational Prisma baseline and is fail-open.

**Acceptance:** freeze the legacy MSSQL history; design a reviewed PostgreSQL baseline and forward-only upgrades; disposable clean install + supported upgrade snapshots; migration lock/provider validation; transactional/recovery behavior; migration failure must block readiness. No migration was run in this phase.

### GAP-0004 — Signup, storage routing and paid provisioning

**Current source/test evidence**
- PostgreSQL descriptor/resolver and middleware exist: `tenantStorageConfig.js`, `tenantStorageResolver.js`, `shared/middleware/tenant.js`.
- Paid readiness guard exists: `paidStorageGuard.js`.
- `tenant-storage-config.test.js`, `tenant-storage-resolver.test.js`, `paid-storage-guard.test.js` are helper-level tests.
- `auth-provisioning-readiness.test.js` asserts source patterns for readiness, lease ownership, seed and activation, rather than executing the whole lifecycle against disposable Central + tenant databases.

**Gap:** helper correctness does not prove actual signup, operational seed transaction, activation/index state, lease expiry/reclaim, first authenticated request, paid promotion or rollback.

**Acceptance:** disposable Central + operational PostgreSQL; run real registration through preflight, lease, seed, activation and first request; inject failure before/after seed; test retry/reclaim; prove Free/Trial shared routing and Paid dedicated readiness; checkout remains blocked until target storage is ready. Promotion/copy/cutover needs its own verified design and tests.

### GAP-0006 — Backup and restore

**Current source/test evidence**
- `backupService.js` uses `pg_dump` and gzip, then uploads to Google Drive or OneDrive. It explicitly blocks shared/legacy storage in the reviewed backup path.
- `tenantBackupTarget.js` accepts only ready dedicated schema/database targets.
- `tenantDeletion.service.js` blocks permanent deletion with `RESTORE_VERIFICATION_REQUIRED`; this is a correct fail-closed guard.
- `tenant-backup-target.test.js` and `tenant-deletion-guard.test.js` test target/guard helpers, not backup restoration.
- `server.js` starts automation and billing workers but does not invoke `backupService.scheduleAll()`.

**Gap:** no shared-storage/Central/MinIO backup strategy, artifact encryption/key-recovery proof, restore implementation or independently verified restore drill. The scheduler's existence does not prove it is started or runs correctly.

**Acceptance:** backup/restore matrix for shared and dedicated tenant data, Central metadata and MinIO objects; authenticated encryption and key recovery; scheduler owner/frequency/monitoring; restore integrity and ownership proof; keep permanent deletion disabled until independently verified.

### GAP-0020 — WebSocket isolation

**Current source/test evidence**
- `wsTicket.js` issues 15-second one-time tickets from a process-local `Map`.
- `server.js` consumes the ticket during the `/ws` HTTP upgrade and registers the identity returned by the ticket.
- `ws-ticket.test.js` exercises the ticket helper and verifies identity propagation plus one-time consume/replay; it does not test the 15-second expiry clock or a real socket endpoint.
- `notifications-websocket-scope.test.js` uses fake EventEmitter sockets to verify service-level tenant/company broadcast scoping.

**Gap:** helper-level ticket issue/consume/replay is covered, but no reviewed test exercises the real ticket endpoint, HTTP upgrade, TTL expiry, reconnect or cross-replica ticket consumption. A process-local ticket store creates a multi-replica availability constraint even though the service-level company broadcast tests are positive controls.

**Acceptance:** authenticated real socket tests for issue/consume, expiry, replay, handshake rejection, reconnect, Company A/B isolation and multi-replica routing or a shared atomic ticket store.

## 3. CI configuration review

`.github/workflows/backend-tests.yml` provisions disposable PostgreSQL 16 Central and tenant databases, pushes the current Prisma schemas, applies Central RLS SQL, seeds Central auth/RLS fixtures and runs `npm test`. It configures the five database-dependent suites described in `backend/test/README.md`, including Central auth middleware, Central RLS, Payroll, Compliance and tenant migration inventory.

This phase inspected the workflow configuration only. No workflow run result was retrieved or executed in Phase 92; therefore no pass count, zero-skip result or exact-head CI success is claimed. A green backend workflow would still not prove browser E2E, exhaustive operational isolation, full migration baseline acceptance, backup restore or real WebSocket upgrade behavior.

## 4. Updated matrix and next sequence

The P0 matrix rows now distinguish:
- static source assertions vs pure helper tests vs mocked service tests vs real PostgreSQL integration tests;
- what each current test actually covers;
- what is absent and must be proven before closure.

Recommended dependency order:
1. GAP-0003: establish and independently validate the PostgreSQL baseline before any customer migration.
2. GAP-0002: build the two-company operational PostgreSQL harness and complete route/model ownership matrix.
3. GAP-0001: run full authenticated HTTP/browser identity and session lifecycle E2E.
4. GAP-0004: execute real signup/provisioning/paid-readiness lifecycle against disposable databases.
5. GAP-0006: implement and independently verify backup/restore, retaining deletion guard.
6. GAP-0020: run real WebSocket upgrade/ticket/tenant-isolation integration, including deployment topology.

## 5. Safety and disposition

No application source, test, Prisma schema, SQL or migration file was changed. No test was executed; no server boot, HTTP/browser request, database connection/catalog query, SQL execution, migration, backup/restore, deployment, payment/provider call, credential access or destructive operation occurred. Only audit documentation was updated. `main` remains untouched; `copyAllowed=false`.

**Phase 92 conclusion:** P0 evidence coverage is now more accurately classified, but all six active P0 findings remain In Progress/Open/awaiting verification. The audit is not complete and no release sign-off is issued.
