# Cycle 01 — Phase 80 source audit: inherited P0 tenant, migration, storage and backup blockers

**Date:** 2026-11-30  
**Repository:** Krinki-dev/HRMS  
**Branch:** architecture/postgres-tenant-isolation  
**Starting HEAD:** 915bf6721a6b3bbce37214266675c17baa36a1b0  
**Scope:** Revalidate inherited P0 findings GAP-0001, GAP-0002, GAP-0003, GAP-0004 and GAP-0006; provisioning recovery GAP-0005; backup scheduler GAP-0076. Static source/test inspection only.

## 1. Executive result

- Verified the working branch was identical to the Phase 79 matrix-refinement HEAD before starting.
- No new gap ID assigned. All P0 blockers remain open or fixed-awaiting-verification; no P0 was closed.
- **GAP-0001 P0 remains Fixed — Awaiting Verification:** login/company selection, OTP namespace and refresh-token tenant/company binding are implemented and covered by source-inspecting Node tests. Those tests read source files and assert patterns; no real HTTP + PostgreSQL + browser login/OTP/refresh E2E was run or established by this phase. User-to-employee company equality remains a separate GAP-0046 dependency.
- **GAP-0002 P0 remains Open:** tenant middleware routes by resolved Central tenant/storage target, while operational same-company isolation depends on service-level `company_id` predicates (no operational RLS session is intended under the approved architecture). Existing ownership regression tests use mocked Prisma objects; no exhaustive two-company PostgreSQL/HTTP negative suite was found. Previously confirmed active gaps (GAP-0082, GAP-0114, GAP-0118 and others) demonstrate incomplete coverage.
- **GAP-0003 P0 remains Open:** Prisma datasource is PostgreSQL, but the only checked-in Prisma migration directory is literally named `backend/prisma/migrations     11223` (spaces/suffix), its lock file says `provider = "mssql"`, and the initial SQL uses SQL Server `[dbo]`, `NVARCHAR`, `BIT`, `IDENTITY`/SQL Server constructs. `backend/package.json` runs `prisma migrate dev` without an alternate migration directory. No canonical PostgreSQL operational baseline/history is established.
- **GAP-0004 P0 remains Partially Implemented / Open:** storage resolver and middleware fail closed for unclassified/not-ready targets; registration performs DB/schema preflight, lease-based activation and leaves failed tenants inactive; paid subscription order creation and verification are blocked unless storage is already ready and dedicated. However, no automated shared-to-dedicated promotion/data-copy workflow is present. Paid checkout is intentionally blocked until a dedicated schema/database is provisioned out-of-band. Full provisioning/promotion E2E across all modes remains absent.
- **GAP-0005 P1 remains Open:** registration has a 30-minute lease, failure state, inactive Central index until seeding succeeds and atomic company/role/user seed. No recovery worker or retry orchestration is present; comments explicitly describe a future worker. No failure-injection or lease-expiry recovery E2E was run.
- **GAP-0006 P0 remains Open:** backup helper permits dedicated schema/database only and blocks shared/legacy storage. There is no restore service/file in the backend tree. `backupService.scheduleAll()` exists but the standard `server.js` startup starts the Automation worker and Billing cron only; it does not invoke the backup scheduler. An external scheduler was not established in the repository. No backup/restore integration test was run.
- **GAP-0076 P1 revalidated:** backup scheduler is not started by the standard server; external scheduler remains unknown.
- No runtime, test, database, migration, backup, restore, deployment or payment operation was executed.

## 2. GAP-0001 — authentication identity separation and session binding

### Positive source controls

- `resolveUserIdentity(db, tenantId, email, requestedCompanyId)` queries Central `central_user_index` by normalized email + Central tenant UUID (`company_id` in this Central table) and requires exactly one active indexed user ID.
- Operational user lookup uses indexed user ID + normalized email; selected company mismatch is rejected.
- Password login lookup includes user ID + email + operational company_id + active status.
- OTP identifier is normalized and namespaced by Central tenant ID, operational company ID and email. OTP verification uses the same identifier and caps attempts.
- Refresh route rejects Central tenant mismatch, resolves the signed tenant directly when request middleware has no DB, rejects ambiguous legacy membership, scopes operational user by company_id and checks decoded company mismatch.
- New tenant Central user-index row remains inactive until operational seed succeeds (GAP-0005 dependency).

### Remaining verification

- `auth-company-selection.test.js`, `auth-refresh-tenant-binding.test.js`, `otp-tenant-isolation.test.js` and `auth-provisioning-readiness.test.js` use `fs.readFileSync` to inspect source and assert regex/patterns. OTP identifier helper has unit tests. These are useful regression guards but are not a live end-to-end auth flow.
- No real browser/API test proves email lookup → company selection → password → OTP → access token → refresh rotation against PostgreSQL and the actual Central/tenant schemas.
- Refresh/login include the employee relation but do not independently prove `user.employee.company_id === user.company_id`; this remains GAP-0046.
- Status remains **Fixed — Awaiting real login/OTP/refresh E2E verification**.

## 3. GAP-0002 — shared public-schema tenant/company isolation

- `tenantMiddleware` resolves the Central tenant record and uses `resolveTenantStorageTarget`; unclassified or non-ready storage fails closed.
- Free/Trial managed-cloud uses shared `public`; paid managed-cloud uses tenant-specific dedicated schema; customer-managed local/external modes use dedicated databases. Operational company IDs remain distinct from Central tenant IDs.
- `tenantSessionMiddleware` is intentionally a no-op: operational business data is isolated by selected DB/schema plus explicit `company_id` predicates. Central RLS is transaction-scoped through `withTenantRLS`/`withPlatformAdminRLS`. Do not add an operational RLS finding solely because no session variable is set.
- `ownership-regression.test.js` exercises selected service methods with in-memory mock objects; it is not a real PostgreSQL integration suite and covers only selected methods.
- The only inspected real PostgreSQL integration test is for migration inventory classification, not application API isolation.
- Known concrete gaps remain in Employee nested resources (GAP-0082), Recruitment interview/offer handlers (GAP-0114), onboarding draft employee link (GAP-0118), and other active module references. The risk register remains open.
- Required proof: real PostgreSQL fixture with two companies in the same schema; authenticated users from A/B; negative tests across all mounted modules for list/detail/create/update/delete/bulk/export/worker paths; prove no cross-company read, mutation, aggregate or export.

## 4. GAP-0003 — canonical PostgreSQL operational migration baseline

- Operational `backend/prisma/schema.prisma` declares PostgreSQL.
- Checked-in migration path is `backend/prisma/migrations     11223/`, not conventional `backend/prisma/migrations/`.
- Its `migration_lock.toml` contains `provider = "mssql"`.
- Initial `migration.sql` contains SQL Server syntax such as `CREATE TABLE [dbo].[companies]`, `NVARCHAR`, `BIT`, and SQL Server default/constraint conventions.
- Backend `migrate` script is `npx prisma migrate dev`; no script points Prisma to the whitespace-suffixed legacy folder.
- Central schema is maintained through `central_schema.sql` plus standalone additive scripts; there is no single ordered versioned migration chain equivalent to Prisma migrations.
- No migration command was executed. GAP-0041 is a superseded duplicate of this canonical GAP-0003.

## 5. GAP-0004 — tenant storage lifecycle and paid promotion

### Positive source controls

- `tenantStorageConfig.buildStorageDescriptor` enforces Free/Trial managed cloud = shared public schema, Paid managed cloud = dedicated schema or explicitly approved dedicated DB, and customer-managed local/external = dedicated DB.
- `resolveTenantStorageTarget` validates storage tier/status, PostgreSQL URL, schema identifier and tenant-derived schema name; non-ready/unclassified records fail closed.
- `tenantMiddleware` routes only through the resolver for known tenants; it does not accept arbitrary request-body DB URLs.
- New customer-managed registrations are blocked unless `CUSTOMER_DATABASE_CONNECTIONS_ENABLED=true`; source comment ties this to approved outbound network policy.
- Registration validates URL/mode, preflights connectivity and minimum HRMS tables, writes Central tenant in `provisioning` with lease token, seeds company/role/admin atomically, and only then activates tenant and Central user index. Failure leaves tenant inactive and storage status failed.
- `paidStorageGuard.isPaidStorageReady` and subscription order/verification paths block paid checkout/activation unless storage is ready and dedicated.

### Remaining blocker

- No automated paid promotion workflow or source-to-dedicated-schema copy service was found. Trial tenants remain on shared public storage until a dedicated target is prepared out-of-band; paid checkout is blocked until `isPaidStorageReady` succeeds.
- No end-to-end promotion proves source inventory → target schema creation → DDL/schema version match → copy → FK/index/constraint validation → row counts/checksums → cutover → rollback.
- Customer-managed DB settings/test routes and outbound network policy remain separate concerns under GAP-0043; do not claim the registration feature flag alone secures every connection path.
- Status remains **Partially Implemented / Open**; no automatic promotion is claimed.

## 6. GAP-0005 — provisioning recovery

- Registration lease is 30 minutes; token, expiry and attempt count are stored in Central.
- Central tenant row starts inactive/provisioning; Central user index starts inactive.
- Operational company/role/admin creation occurs in one Prisma transaction.
- Failed seed marks storage failed and clears lease only when token and expected state match.
- Successful activation requires one row returned from lease-token/expiry/status predicate, then activates Central user index.
- No recovery worker/retry claimant is present in the inspected module tree; comments refer to a future recovery worker. The source readiness tests are static source assertions.
- Required tests: fail at every provisioning step, expire/reclaim lease, retry idempotently, ensure old worker token cannot activate or overwrite new attempt, ensure no active Central index before seed success.

## 7. GAP-0006 and GAP-0076 — backup/restore lifecycle

- `getSafeBackupTarget` allows ready dedicated schema or dedicated database only; shared and legacy storage are blocked.
- `backupService.runBackup` resolves tenant target and uses PostgreSQL `pg_dump`; scheduler helper `scheduleAll` queries enabled Central backup configs.
- `backupService` exports only `runBackup`, `scheduleAll` and `gdriveOAuth`; no restore implementation is present in the backend tree.
- Standard `server.js` startup starts Automation queue and Billing cron; it does not import or call `backupService.scheduleAll()`.
- Backup unit test covers target policy only. No real pg_dump/upload/retention/restore test exists in the inspected paths. No external scheduler definition was found in the repository; do not assume none exists operationally.
- Shared Free/Trial tenants cannot be backed up through the tenant-specific backup target helper. Backup policy for shared public storage requires a separate platform-level strategy.
- GAP-0076 remains Open until scheduler activation or a verified external scheduler contract is documented; GAP-0006 remains Open until shared backup, restore, retention and recovery drills are proven.

## 8. Verification and safety

- Starting HEAD verified identical to `915bf6721a6b3bbce37214266675c17baa36a1b0`.
- Read current auth service/routes/middleware, tenant identity and storage resolver/config, platform registration/subscription/payment guard, Prisma migration path/lock/initial SQL, backup target/service, server startup and relevant tests.
- No tests executed, no Prisma commands, no SQL parsing/execution, no DB connections/catalog queries, no backup/restore, no migrations, no deployment, no payments/provider calls, no credentials or destructive operations.
- No application source/test/schema/SQL changes. Documentation only. `main` untouched. `copyAllowed=false`.
- Next: verify current source and acceptance criteria for P1 storage/backup/tenant membership/KYC/RLS findings, then reconcile the full matrix and manifest. Keep application implementation blocked until independent roadmap verification.
