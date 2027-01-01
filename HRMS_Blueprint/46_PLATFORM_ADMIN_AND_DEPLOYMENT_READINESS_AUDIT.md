# HRMS Platform Admin & Deployment Readiness Audit

- **Audit ID:** HRMS-DEPLOY-READINESS-2026-12-31
- **Baseline:** `main` at `ea91e20515aa0c39495490f0dd30ff2f83dba60e`
- **Working branch:** `audit/platform-admin-and-deployment-readiness-2026-12-31`
- **PR:** #35 (draft; findings and corrections will be accumulated here)
- **Audit order:** Platform Admin first; then HRMS modules in dependency order.
- **Safety boundary:** source/static analysis and disposable test environments only. No production/customer DB access, live migration, deployment, DNS/SSL, provider operation, or destructive production action is authorized.

## 1. Repository and work-item reconciliation (initial)

- All historical PRs #1–#34 are closed. PRs #34, #33, #32, #31, #30, #28, #27, #26, #25, #24, #23, #22, #21, #20, #16, #15, #14, #13, #11, #10, #9, #8, #3 and #1 are merged. PRs #29, #19, #12, #7, #6, #5 and #2 are closed without merge.
- No historical PR was open at audit start. PR #35 is the only intended new review vehicle.
- The consolidated register claims 200 historical IDs (GAP-0001 through GAP-0200), but explicitly says it is an inherited reconciliation draft, not a fresh code audit or release sign-off. Historical IDs and duplicate aliases must remain traceable; do not bulk-mark them closed without fresh evidence.
- Open GitHub issues at audit start:
  - #18 — P0 shared Operational PostgreSQL tenant isolation proof. Still a release blocker; its acceptance requires adversarial two-company PostgreSQL evidence under the actual restricted non-owner runtime role.
  - #17 — Employee exit/FnF authorization and lifecycle. Still open; separate permissions/separation of duties, immutable audit, concurrency-safe transitions and restricted-role PostgreSQL tests are required.
- GitHub currently reports 26 branch refs: `main`, the current PR #35 branch, and 24 legacy branches. Some closed/unmerged PR branches contain unique history (notably `feature/employee-lifecycle-exit-fnf`, explicitly described by issue #17 as 17 commits ahead and 228 behind main). Do not delete or discard a branch until its unique commits have been reconciled and preserved. Branch deletion is not exposed by the currently connected GitHub actions; no branch has been deleted by this audit.

## 2. First-pass schema and migration inventory

- Operational Prisma schema: 91 models; Central Prisma schema: 23 models (static model declaration count on current `main`).
- Central versioned migration manifest: 20 entries.
- Operational versioned migration manifest: 15 entries.
- The current migration manifests are distinct from the historical directory `backend/prisma/migrations     11223`; the deployment guide says that directory contains legacy SQL Server history and must not enter the active PostgreSQL migration path.
- The master GAP register had a stale statement that current manifests contained 19 Central and 15 Operational migrations. The checked-in manifests were verified at 20 Central and 15 Operational migrations, and the register's current instruction/count was corrected on this branch.
- Static model/migration counts do not prove schema parity. Each migration file, checksum, Prisma model/field/index/relation, raw SQL object, RLS policy, grant, trigger and bootstrap path must be compared and exercised.

## 3. GAP-0002 / Issue #18 — Operational tenant-isolation baseline

<badge color="danger">P0 — not closed</badge>

### Current source evidence
- The Operational database has 91 Prisma models: 40 directly company-scoped, 36 inheriting ownership through a Prisma relation, and 15 without a direct `company_id` or Prisma ownership relation.
- The historical 91-model verification matrix currently records 74 as `NEEDS_RECHECK`, 17 as `NOT_ASSESSED`, and 0 as `VERIFIED`. This is not an accepted isolation proof.
- `backend/shared/middleware/tenantSession.js` is currently a no-op (`next()` only). `backend/shared/utils/rlsContext.js` provides Central-database tenant/platform-admin context, not an Operational company context.
- The Operational migration manifest has no Operational RLS enablement/policy migration. The Operational Prisma schema has no RLS policy definitions. Existing service-level `company_id` filters and regression tests are useful defense-in-depth, but do not establish a database-enforced tenant boundary.
- The 13 unlinked models remaining after Batches 221–222 are: `companies`, `otp_store`, `temp_auth_tokens`, `compoff_records`, `payroll_bonuses`, `fnf_settlements`, `tds_declarations`, `pt_slabs`, `lwf_rules`, `expense_claims`, `portal_urls`, `sync_conflict_logs`, and `system_logs`. `regularization_requests` and `leave_encashments` now have direct company ownership fields and composite relations but remain NEEDS_RECHECK. Several contain employee or user IDs as plain scalar fields without a Prisma relation; others may be global reference/configuration/log tables. Do not blindly add `company_id` until each is classified by actual read/write paths and retention/security purpose.
#### Initial classification from current service references (not a closure decision)
- **Root ownership:** `companies` is the tenant's Operational company root; policy should bind the root row to the resolved company.
- **Namespaced authentication state:** `otp_store` is currently keyed by `buildOtpIdentifier(tenantId, companyId, email)` and service operations filter by `identifier + purpose`. This is better than email-only, but tenant/company are encoded inside a string rather than explicit columns; RLS cannot use a typed ownership predicate without a deliberate schema change or a carefully verified prefix policy.
- **Remaining active employee-owned scalar references without Prisma relations/FKs:** `payroll_bonuses`, `fnf_settlements`, `tds_declarations`, and `expense_claims`. `regularization_requests` and `leave_encashments` were corrected with company-scoped composite relations in Batches 221–222; full access-path and RLS proof remains open. Current services contain bespoke company ownership checks (joins to `employees`, employee/leave-type existence checks, or conditional transaction claims), but these are application-level protections. Add explicit relations/FKs or a documented inherited-parent RLS policy and test each mutation/read path.
- **Global statutory reference candidates:** `pt_slabs` and `lwf_rules` are read by state in `compliance.service.js`; current inspected paths are read-only and have no company owner. They need a controlled global-reference policy (tenant read, privileged write), not a fabricated company_id.
- **Unused/legacy candidates requiring a complete reference search:** `temp_auth_tokens`, `compoff_records`, `portal_urls`, `sync_conflict_logs`, and `system_logs` had no direct current module service usage in the searched paths; the schema/migration and tenant-migration manifests still reference some. Do not drop or mark global until worker, dynamic SQL, migration and external integration paths are checked.

- The user-approved isolation topology remains: Free/Trial shared database/shared schema; Standard Paid separate schemas; Enterprise/Premium dedicated databases. Isolation must be verified for each topology, including the privileges of the actual runtime DB role and direct cross-schema/cross-company access.
- The tenant middleware caches one PrismaClient per exact database URL (`dbPool` keyed by URL; default maximum 50). In Free/Trial shared DB/shared schema, tenants using the same shared URL therefore share the same Prisma pool. A single custom GUC set/reset around requests is not sufficient as the security boundary: pooled connections can be reused/concurrent, and an application role able to execute arbitrary SQL may be able to set a custom GUC itself. Do not treat `SET app.current_company_id` alone as protection against SQL injection.
- Recommended low-recurring-cost direction for owner review: tenant-specific least-privileged PostgreSQL runtime identities for shared-schema tenants (no SUPERUSER/BYPASSRLS and no membership in other tenant roles), RLS policies bound to a protected role-to-company mapping (not a user-settable company GUC), schema-limited roles for Standard Paid, and dedicated DB credentials for Enterprise/Premium. Keep the provisioning/admin credential separate from runtime credentials, store tenant runtime credentials encrypted in Central, and test using the actual non-owner role. This fits the approved tier topology but needs a concrete provisioning/rotation design and owner approval before implementation.

### Required next work (keep issue #18 open)
1. Reconcile the 17 unassessed models and all 74 needs-recheck models against every service/controller/raw SQL path; classify global versus company-owned data and identify parent ownership keys.
2. Design transaction-bound Operational company context and least-privileged runtime access without leaking context across pooled connections. Explicitly test context reset/rollback and adversarial cross-company reads/writes.
3. Add Operational RLS policies for direct company-owned tables and safe inherited-parent policies or explicit company ownership columns/foreign keys where relations are missing.
4. Verify shared-schema, separate-schema and dedicated-database paths using the actual runtime role; test that forged/missing company context and cross-tenant IDs are denied by PostgreSQL, not merely filtered by services.
5. Add catalog parity for policy enablement/force-RLS, policy expressions, grants, indexes and required FK constraints; run disposable PostgreSQL tests for each topology.
6. Only close GAP-0002 / Issue #18 after all 91 model dispositions are `VERIFIED` with adversarial integration evidence and the user approves closure.

## 4. Initial verified findings / candidates

### AUD-PA-001 — Platform Admin documentation and route-state drift
- `backend/modules/platform/admin.routes.js` mounts `auth` then the shared `requirePlatformAdmin` guard for the router.
- The same file currently exposes a provisioning queue, sets `recoveryActionsEnabled: true`, and registers a retry endpoint.
- The Platform Admin vertical-slice plan still describes this queue as read-only and says no recovery worker/retry action exists. This is a documentation/evidence drift candidate; verify the retry service's lease, idempotency, Central/Operational identity reconciliation, audit and failure compensation before accepting the code as complete.
- Platform Admin sidebar and frontend route coverage must be enumerated against every mounted route and backing data model; current UI presence is not acceptance evidence.
- Completed first-pass route inventory: 13 sidebar destinations; 30 core admin routes, 17 plan routes and 15 brand/document routes. Added the missing guarded `/admin/pricing` route. Frontend route regression coverage and the exact backend route inventory are now in tests; remaining request/response, transaction, audit and lifecycle verification is tracked below.

### AUD-DB-001 — First-install / seed path needs a strict release boundary
- `backend/package.json` exposes both `seed` and the versioned `migrate:release` command; postinstall generates both Prisma clients.
- `backend/prisma/seed.js` is development-oriented and has been hardened on this branch: it requires `NODE_ENV=development`, an explicit `HRMS_ENABLE_DEVELOPMENT_SEED=true` opt-in, Central and Operational development URLs, externally supplied admin email/password (minimum 16 characters), and no longer prints a default credential or instructs `prisma db push`. Central seed failures abort. The Central tenant is initially inactive and only marked ready/active after the Operational company, roles and admin are seeded and the UUID company mapping is verified.
- This is not proof that production installation uses this script. Trace all deployment entry points (Railway/Procfile/scripts/CI/install docs) and prove that a clean install cannot accidentally invoke development seed/db-push behavior or mark a partially bootstrapped installation ready.
- The development seed is now guarded and its partial-ready ordering corrected, but there is still no production-safe first Platform Admin bootstrap ceremony or complete schema-only fresh-install baseline adoption path. Those remain explicit installation blockers; the development seed must not be reused for production.
- The installation guide itself says it is a historical snapshot and not a production installation certification. Its clean-install, standalone bootstrap, baseline adoption, least-privilege role, storage/scanner, backup/restore and upgrade requirements remain acceptance gates.

### AUD-DOC-001 — Historical GAP status is not a closure certificate
- The master register is dated 2026-12-03, carries older branch/PR instructions, and includes inherited statuses and statements that explicitly require re-verification. It must be reconciled against current `main`, exact-head CI, source and disposable PostgreSQL evidence.
- GAP-0002 / #18 and GAP-0003 remain release-gated in the register. Other deployment blockers include paid tenant promotion, backup/restore, baseline adoption, RLS/security bootstrap, retention evidence, DNS/SSL readiness and operational release acceptance.
- Preserve historical IDs and aliases; update canonical dispositions with evidence rather than deleting history.

### AUD-PA-002 — Provisioning recovery implementation supersedes stale documentation/tests
- The active `frontend/src/App.jsx` route table and `frontend/src/components/admin/AdminLayout.jsx` both expose `/admin/provisioning`; `AdminProvisioningQueue.jsx` calls the real list/retry methods in `frontend/src/services/adminApi.js`.
- The backend mounts `/api/v1/platform/admin` and applies `auth` then `requirePlatformAdmin` at router scope. The queue and retry endpoints are present.
- The page and backend currently enable guarded manual recovery. The service uses a short lease, verifies the existing Operational company/admin/Super Admin role and inactive Central identity, and records success/failure audit entries. It intentionally does not create users or reset passwords.
- Corrected the Platform Admin plan's stale read-only/no-retry statements and changed the stale backend test title. Added an explicit POST retry-route registration/guard regression test. Full PostgreSQL retry/lease-race and browser acceptance remain pending; do not count the workflow as fully verified yet.
- Added the missing Backup Retention UI/API vertical slice: scoped hold history, place/release actions, audit action allowlist, and regression tests. PostgreSQL transaction/audit proof is pending.

### AUD-PA-006 — Backup-retention hold API has no Platform Admin UI/API client
- `backend/modules/platform/plans.routes.js` exposes authenticated Platform Admin POST routes to place and release backup-retention holds.
- Initially, repository code search found no matching frontend API client or Platform Admin page/control. Added a tenant-detail Backup Retention tab, a scoped GET history endpoint, API client methods, place/release controls with 10–1000 character reasons, and Platform Admin audit action allowlist entries. Added UI/API wiring and route-guard regression tests.
- Exact-head CI and PostgreSQL proof remain pending. Verify hold placement/release transaction rollback and audit rows under the real restricted Central application role before closing this finding.

### AUD-PA-009 — Pricing sidebar route was not registered (corrected)
- The active Platform Admin sidebar exposed `/admin/pricing`, and `PricingManager` was imported in `App.jsx`, but the guarded `/admin` route group did not register a `pricing` child route.
- The existing `frontend/test/platformAdminRoutes.test.js` enumerates sidebar destinations and asserts each one is registered under the Platform Admin guard. Added the missing `pricing` route using the existing `PricingManager` page.
- A later Backend Tests run found a stale assertion in `platform-admin-authorization.test.js`: it compared Express middleware function names to `auth`, while the actual registered function is the shared exported `authMiddleware`. Replaced name-based checks with exact handler identity checks for the shared auth middleware and `requirePlatformAdmin`; the production route already had both guards.
- Exact-head Frontend Build is pending; keep this finding open until the test and build pass.

### AUD-PA-008 — Backup-retention hold mutations previously rolled back at audit validation (corrected)
- Both existing POST endpoints called `recordPlatformAdminAudit` with `backup.retention_hold.placed` / `backup.retention_hold.released`, but those action names were missing from the audit allowlist. The audit writer threw inside the Central transaction, so the hold placement/release transaction rolled back.
- Added both action names to the allowlist, added them to the audit catalog test, added a GET hold-history route, and wired the tenant-detail Backup Retention tab to list/place/release with required reasons and audit invalidation.
- Added Platform Admin route-guard and frontend UI/API wiring tests. Exact-head CI and PostgreSQL evidence remain pending.

### AUD-DB-011 — Tenant registration previously accepted a 12-table partial schema (corrected; CI pending)
- The signup path previously checked only 12 named tables via `to_regclass('public...')`, and the hard-coded `public` lookup could validate the wrong schema for a dedicated-schema tenant.
- Replaced the minimum-table smoke check with the shared Prisma catalog verifier. Registration now checks every scalar/enum field in all 91 Operational Prisma models against the selected target schema, including physical column presence, nullability and supported native PostgreSQL type parity. The schema name is taken from the resolved storage descriptor; the `schema` URL parameter is removed only for the catalog connection, and catalog queries are explicitly schema-scoped. The verifier now also checks owning-side Prisma relations against PostgreSQL foreign-key column mappings; exact-head CI for that extension is pending.
- Registration fails closed before creating/activating the tenant if the full catalog check fails. Connection failures and schema mismatches retain distinct redacted error codes.
- Backend Tests on code head `874c33b` passed 1,139/1,139 with 0 failures after this wiring, including the disposable tenant-registration HTTP/PostgreSQL integration. Fresh-install catalog parity passed for Operational 91 models / 1,150 fields and Central 23 models / 369 fields. Frontend Build and Tenant Migration PostgreSQL Integration also passed on that code head. This still does not verify all index/default/check/RLS/SQL-only objects, FK action/deferrability, or prove the release baseline has been adopted.

### AUD-DB-010 — Clean-install baseline adoption is not wired into the release entry point
- `backend/package.json` defines `migrate:release` as manifest preflight, Central `migration-runner.js --target=central`, then `migrate-all-operational.js`.
- `applyMigrations()` explicitly throws `MIGRATION_BASELINE_NOT_ADOPTED` when the target schema has no recorded baseline. This is correct fail-closed behavior for an existing database whose schema provenance is unknown.
- The CI fresh-install tests bypass the production release entry point: Central applies `central_schema.sql` and then the migration set; Operational generates a Prisma from-empty baseline and applies its migration set. They prove these paths work in disposable PostgreSQL, but no installer command currently creates/adopts the matching Central and Operational baseline records for a genuinely empty installation before `migrate:release` runs.
- Required resolution: add an explicit, owner/operator-authorized fresh-install bootstrap that checks both target databases are truly empty, initializes the Central bootstrap SQL and Operational Prisma baseline, computes catalog fingerprints, adopts baseline records with an auditable installer identity, applies/records the versioned migrations, and stops safely on any ambiguity. Existing populated/unbaselined databases must never be auto-adopted. Do not run this against production/customer databases in this audit.

### AUD-PA-012 — Legacy tenant-company mapping did not prove the primary admin login identity (corrected; CI pending)
- The one-time legacy `operational_company_id` mapping validated tenant storage readiness and exact GSTIN/PAN evidence, but previously did not verify that the selected Operational company contained the registered active Super Admin or that the matching Central `central_user_index` row existed and was active.
- The mapping now requires exactly one active, non-deleted Super Admin in the selected Operational company whose email matches the Central tenant admin email (case-insensitive), and exactly one active Central index row matching the tenant ID, user ID and email. The checks occur before the immutable Central mapping write and audit event. Missing/ambiguous identity fails closed.
- Added regression tests for missing Operational Super Admin and missing Central index identity. The route maps these conditions to a conflict response. Exact-head Backend Tests and PostgreSQL integration are pending.

### AUD-PA-011 — Platform Admin tenant profile update could desynchronize the primary admin identity (corrected)
- `PUT /admin/tenants/:id` accepted `adminEmail` and updated only `tenants.admin_email`. It did not update the Operational `users.email` or Central `central_user_index.email`.
- The existing tenant Super Admin bootstrap-recovery flow requires those three identity references to match exactly. A Platform Admin email edit could therefore leave a login/recovery identity split across Central and Operational.
- Direct primary admin email edits are now rejected by `validateTenantAdminUpdate` with a requirement to use a future verified identity-management workflow. Other validated contact/capacity fields remain available. Added a regression test.
- This is intentionally fail-closed; do not add an email-sync write to the existing route without a verified multi-database identity-rebind transaction/compensation design. Exact-head CI is pending.

### AUD-PA-010 — Production first Platform Admin bootstrap ceremony is not implemented
- The existing `backend/prisma/seed.js` is now explicitly development-only and must not be used to create the production Platform Admin.
- No verified production path was found that creates the first Central-indexed `is_platform_admin=true` principal with one-time enrollment, owner authorization, proof of identity, secret-safe credential delivery/rotation, MFA/re-authentication and immutable audit evidence.
- This is distinct from Super Admin recovery (GAP-0005); tenant Super Admin recovery must not grant or bootstrap global Platform Admin authority.
- A production bootstrap mechanism requires an owner-approved authority/approval model. Until that decision and its integration tests exist, a fresh installation can have correct tables but no safe initial Platform Admin login.

### AUD-DB-009 — Fresh-install schema tests prove field availability, not full Prisma/catalog parity
- `central-fresh-install.integration.js` applies the Central bootstrap plus all 20 registered migrations, then asks the generated Central Prisma client to select every scalar field on all 23 models. `operational-fresh-install.integration.js` generates a baseline from the Operational Prisma schema, applies all 15 Operational migrations, then selects every scalar field on all 91 models.
- This is useful proof that the generated clients can query the resulting tables/columns, and the separate migration tests cover selected SQL constraints/RLS. It does **not** yet compare every Prisma scalar field's SQL type, nullability, default, native type, or every relation/index/unique/check/foreign-key definition against PostgreSQL catalogs. It also does not compare all SQL-only tables/functions/triggers/grants as a complete allowlisted inventory.
- Added `backend/scripts/ci/assert-prisma-catalog-parity.js` and wired it into both Central and Operational fresh-install integration tests. It compares every Prisma scalar/enum field's physical column presence and nullability, supported PostgreSQL native scalar types against `information_schema.columns`, and every owning-side Prisma relation's ordered local/foreign columns against `pg_constraint` foreign keys. Added unit tests for native type mapping, nullability/type mismatch, and missing FK failure. Exact-head CI for the FK extension is pending. This still does not compare every default, index, FK action/deferrability, check constraint, trigger, function, grant or RLS policy; the explicit SQL-owned object inventory remains required.
- The first catalog run immediately exposed a real mismatch: Central Prisma had `backup_config.id` and `tenant_db_config.id` declared as default Prisma strings while the canonical Central SQL creates both primary keys as PostgreSQL UUID. Added `@db.Uuid` to both Prisma fields; the SQL types were not changed. The next fresh-install run will continue through all fields and surface any further drift. Keep AUD-DB-009 open until exact-head CI passes.
- The full Platform Admin correction set passed on exact PR #35 head `bb7f1b5`: Backend Tests **1,145/1,145, 0 failures**; Operational catalog parity **91 models / 1,150 fields / 77 owning relations**; Central catalog parity **23 models / 369 fields / 13 owning relations**; Frontend Build passed; Tenant Migration PostgreSQL Integration passed. This includes tenant registration full-catalog preflight, primary-admin email identity guard, and legacy tenant-company mapping identity proof.
- Backend Tests on commit `5b8777b` then reported successful clean-install parity: Operational 91 models / 1,150 scalar+enum fields; Central 23 models / 369 fields. Both bootstrap/migration sequences completed and the type/nullability verifier passed. That run still had one unrelated development-seed source-test assertion failure, corrected in `fc451ae`; full exact-head CI remains pending.
- On commit `fc451ae`, Backend Tests passed 1,139/1,139 with 0 failures; the same run logged successful Operational (91 models / 1,150 fields) and Central (23 models / 369 fields) catalog parity. Frontend Build and Tenant Migration PostgreSQL Integration also passed on that code head. The current PR head `408c538` contains documentation/register reconciliation after the code commit; its exact-head Backend Tests run is still in progress.

### AUD-DB-008 — Fresh Central bootstrap exposed duplicate KYC policy creation (corrected)
- The new clean-install integration test applied `central_schema.sql` and then the full Central manifest. It failed at `20261125_central_kyc_tenant_isolation.sql` because the bootstrap SQL already creates `central_kyc_records_tenant_policy`, while the migration only dropped the older `central_kyc_records_policy` name before creating the same current policy.
- Updated the migration to drop both the legacy and current policy names before recreating the policy. This preserves the intended final policy and makes the bootstrap-plus-migration sequence rerunnable.
- The clean-install test must be rerun on the new PR head; further duplicate policy/table/constraint conflicts may be exposed by the full manifest.

### AUD-DB-006 — Backup-retention Prisma/index/SQL parity corrected; integration proof added
- Central Prisma declared a general index on `backup_retention_holds(tenant_id, released_at)`, while the SQL migration created a different active-row partial index on `(tenant_id, placed_at DESC) WHERE released_at IS NULL`. Removed the misleading Prisma index declaration and documented the SQL-managed partial index.
- Central Prisma declared a two-column archive evidence index not present in SQL, while the SQL migration created a redundant three-column lookup index alongside the unique constraint. Removed the redundant lookup index and the misleading Prisma declaration; mapped the Prisma unique constraint to the SQL name `backup_retention_archive_unique`.
- The migration previously placed check constraints only inside `CREATE TABLE IF NOT EXISTS`. If Prisma had already created the table, those checks were skipped. Added idempotent catalog-guarded constraint creation for existing tables, preserving checks for reason length, release-state consistency, archive year/provider/hash and unique archive identity.
- Added a disposable Central PostgreSQL integration test and CI step that run the migration twice against Prisma-created tables and verify constraints, RLS and the partial index. This is a test addition, not evidence of a production migration.

### AUD-PA-007 — Tenant migration worker state is not connected to the Platform Admin workflow
- `tenant_migration_job_state` is represented in Central Prisma and has a service/test surface, but repository code search found no production import/wiring of the job-state service and no worker/claim/heartbeat/transition route.
- Platform Admin currently offers a read-only inventory preview and migration-history view; the preview writes an audit inventory row. It does not perform schema creation, copy, reconciliation, cutover or rollback.
- This is intentionally not a completed tenant migration workflow. Keep production migration/cutover disabled until the worker is wired, UI/API permissions and lease handling are verified, and adversarial PostgreSQL copy/reconciliation/cutover/rollback tests exist.

### AUD-PA-005 — Duplicate unused Platform Admin route registry removed
- `frontend/src/App.jsx` is the active React Router source and registers the complete current Platform Admin route group.
- `frontend/src/router/adminRoutes.jsx` was an older duplicate route registry that omitted the newer documents, audit, provisioning, identity-mapping and module-capability destinations. Repository code search found no imports of this registry.
- Removed the unused file so future changes do not target a stale second route definition. The active route/sidebar contract remains protected by `frontend/test/platformAdminRoutes.test.js`.

### AUD-PA-003 — Platform Admin logout targeted a nonexistent route (corrected)
- The active Platform Admin layout previously called `navigate('/admin/login')` after clearing the auth store, but the active `frontend/src/App.jsx` route table registers the login screen at `/login`, not `/admin/login`.
- Corrected the logout destination to `/login` and added a frontend route-contract regression test in `frontend/test/platformAdminRoutes.test.js`.
- Verification is pending on the exact PR #35 head; do not count this correction as closed until Frontend Build passes.

### AUD-DB-002 — Release migration command has no clean-install baseline bootstrap path
- `backend/package.json` defines `migrate:release` as manifest preflight, then `migration-runner.js --target=central`, then `migrate-all-operational.js`. The Railway pre-deploy and Procfile release hooks invoke this command.
- `migration-runner.js`'s normal apply path requires a row in the target baseline ledger and throws `MIGRATION_BASELINE_NOT_ADOPTED` when none exists. Baseline adoption is a separate manual CLI mode requiring a precomputed catalog fingerprint, approved baseline ID/version and reviewer identity.
- `backend/prisma/central_schema.sql` is a manual Central bootstrap file; it does not create a Central baseline-adoption record. The CI helper `backend/scripts/ci/apply-central-bootstrap.js` applies that SQL for tests, but is not wired into the production release command.
- The Operational baseline workflow generates and applies a review-only schema artifact to disposable PostgreSQL; it does not adopt that baseline into a new Operational tenant schema. The normal release hook enumerates only tenants already marked ready.
- Therefore the source does not yet demonstrate a complete clean-install path from empty PostgreSQL to a release-ready Central + Operational schema. This is a P0 installation candidate, not a production failure reproduction. Define separate deterministic flows for (a) empty fresh install, (b) existing populated schema baseline adoption, and (c) subsequent upgrades. Never bypass fingerprint checks or auto-adopt an unknown populated schema.

### AUD-DB-003 — Central Prisma / bootstrap SQL has intentional-looking SQL-only objects that need explicit ownership
- Static comparison found 23 Central Prisma models, while `central_schema.sql` declares 22 `CREATE TABLE` statements in its base bootstrap. The two retention tables are added by the later registered Central retention migration, so this difference may be expected for a baseline-plus-migrations installation.
- `central_schema.sql` also creates `platform_admin_bootstrap_tokens`, which is used by raw SQL recovery code and migration SQL but is not represented as a Central Prisma model. This may be an intentional raw-SQL-only table; it must be recorded in an explicit SQL-owned object inventory and checked for migration/bootstrap parity.
- Do not treat raw SQL-only objects as missing by default. The audit must account for every table, column, index, constraint, policy, trigger and function in the combined clean-install sequence and distinguish Prisma-managed from SQL-managed objects.

### AUD-DB-004 — Tenant registration verifies only a minimum table subset
- `backend/modules/platform/platform.service.js` checks connectivity and only 12 named Operational tables (`companies`, `roles`, `users`, `employees`, `departments`, `designations`, `attendance`, Leave core tables, `otp_store`, `audit_logs`) before accepting registration.
- It then sets `schemaProvisioned = true` after that minimum preflight. It does not compare the complete database catalog with the Operational Prisma schema, the full 15-entry migration stream, SQL-managed objects, or an approved schema fingerprint.
- This can accept a partially installed/drifted schema that has the minimum tables but is missing other module tables, fields, indexes, constraints or SQL-managed security objects. A full release preflight is required before new tenants can be activated; tenant-level preflight must also verify the correct schema fingerprint/migration level for the selected topology.
- Customer-managed PostgreSQL registration already fails closed if the required schema is not present, but the check is not yet a complete schema-equivalence proof.

### AUD-DB-005 — CI does not exercise the complete fresh-install sequence
- `.github/workflows/backend-tests.yml` previously used `prisma db push` for the main Central/Operational test databases and applied selected migration files individually; the separate fresh Central fixture also received only selected migrations.
- Added `scripts/ci/central-fresh-install.integration.js` and a dedicated disposable Central install database. It applies `central_schema.sql`, then all 20 Central manifest migrations in order, and queries every Central Prisma model's scalar fields through the generated Central client. It also verifies the SQL-owned platform bootstrap token table. This new check is pending exact-head CI.
- Added `scripts/ci/operational-fresh-install.integration.js` and a dedicated disposable Operational install database. It generates the baseline from the canonical Operational Prisma schema, applies all 15 Operational manifest migrations, and queries every Operational Prisma model's scalar fields through the generated client. This new check is pending exact-head CI.
- These tests verify bootstrap + migration schema availability, but they do not yet establish the exact production `migrate:release` command from empty databases (which requires explicit baseline adoption), nor do they establish the complete Operational RLS/security bootstrap. Those remain release blockers.

### AUD-PA-004 — First Platform Admin bootstrap is not a documented production-safe install step
- The only checked-in script that seeds a Platform Admin index is `backend/prisma/seed.js`. It requires a development tenant URL, uses a fixed development user UUID and fixed `hello@syntern.in` identity, clones a development schema, and catches Central seed failures as warnings.
- This is not a production-safe first-admin bootstrap workflow and is not invoked by the Railway/Procfile release hooks.
- The existing `/admin-bootstrap/request` and `/admin-bootstrap/complete` routes implement tenant Super Admin recovery, not a first Platform Admin creation ceremony.
- A clean-install runbook needs an owner-authorized, one-time, credential-safe first Platform Admin bootstrap with Central identity verification, secret delivery/rotation and immutable audit. Do not reuse the development seed or permit support staff to create an unrestricted platform administrator unilaterally.
- Hardened the existing development seed: it now requires an explicit development-only opt-in, both development and Central database URLs, an externally supplied administrator email, and a password of at least 16 characters. Central seed errors now abort rather than warning and continuing; hard-coded default credentials and `prisma db push` instructions were removed. Added a source-contract regression test.
- This only prevents accidental use of the legacy development seed outside its intended environment. It does **not** implement the production first-Platform-Admin bootstrap ceremony; that remains an installation blocker and must be solved separately with owner authorization and secret-safe enrollment.
- Further trace found that the development seed did not populate `tenants.operational_company_id` or promote the seed tenant's storage lifecycle to `ready`, even though live auth now requires that Central-to-Operational binding. Corrected the seed to use a UUID-compatible company ID and write the Central mapping/readiness state after the Operational company is created. The source-contract test asserts this binding. This remains a development-only correction, not a production bootstrap solution.
- Tightened the sequence further: a newly created Central development tenant starts inactive and setup-incomplete; it becomes ready/active only after the Operational company, roles and administrator have been seeded and the UUID company binding is written. This avoids authenticating against a partially initialized seed. Regression assertions cover this ordering.

### AUD-DOC-002 — Migration README is materially stale
- `backend/db-migrations/README.md` still says the Central manifest is intentionally empty and Operational manifest contains only the Finance asset-recovery migration. Current manifests contain 20 Central and 15 Operational entries.
- The README also describes earlier migration wiring as incomplete/not connected to Railway, while current `Procfile` and Railway pre-deploy configuration invoke `migrate:release`.
- Refresh the operator guide and README only after the clean-install / baseline-adoption flow is established, so documentation does not overstate current deployability.

## 4. Platform Admin UI → API → service → Central data map (first pass)

| Platform Admin UI | Frontend API surface | Backend surface | Primary Central / external data |
|---|---|---|---|
| Dashboard / Analytics / Plans Analytics | `/platform/admin/stats`, `/platform/admin/plans` | `admin.routes.js`, `plans.routes.js`, `adminMetrics.js` | `tenants`, `tenant_pricing_configs`, invoices/billing ledgers and tenant operational aggregates |
| Clients / Client Detail | tenant list/detail, modules, suspend/activate, notifications, operational-company mapping, migration preview/history | `admin.routes.js`, mapping service, tenant inventory | `tenants`, `central_user_index`, `tenant_modules`, `tenant_migration_jobs`, operational company identity |
| Pricing & Plans | plan CRUD, base pricing, discounts, promo codes | `plans.routes.js`, subscription pricing validation/controller | `platform_settings` plan catalogue, `tenant_pricing_configs`, `tenant_modules` |
| Domains | custom-domain update, DNS challenge, Cloudflare TXT provisioning and verification | `admin.routes.js`, `cloudflareDns.service.js`, domain verification | `tenants.custom_domain*`; external DNS provider only on explicit operator action |
| Marketing / Settings | platform settings GET/PUT and SMTP test | `admin.routes.js`, settings validation/masking, SMTP transport | `platform_settings` plus environment-managed secrets |
| Document Review | review queue, per-tenant reviews, secure download, approve/reject | `brand.routes.js` | `company_documents`, `company_document_reviews`, private object storage |
| Audit Log | paginated audit query | `admin.routes.js`, `platformAdminAuditQuery.js` | append-only `platform_admin_audit_logs` |
| Provisioning Queue | list failed/expired leases and submit manual retry reason | `admin.routes.js`, `adminProvisioningQuery.js`, `provisioningRecovery.service.js` | `tenants` lease fields, `central_user_index`, tenant Operational company/users/roles |
| Identity Mapping | list mapping queue | `admin.routes.js`, `operationalCompanyMapping.service.js` | Central tenant-to-operational-company identity mapping |
| Module Capabilities | static capability inventory | `moduleCapabilities.js` | Source-derived metadata; not a database-backed completion certificate |

Initial route coverage: 13 sidebar destinations are present in the active `App.jsx` guarded route group after correction of the missing `/admin/pricing` child route. The Pricing Manager page was already imported and linked in the sidebar but its child route was absent; the existing sidebar-to-route regression test exposed this mismatch. The unused duplicate `frontend/src/router/adminRoutes.jsx` was removed.

The first-pass backend inventory now covers 30 route declarations in `admin.routes.js`, 17 in `plans.routes.js`, and 15 in `brand.routes.js`. Server mounts are `/api/v1/platform/admin` for core admin, `/api/v1/platform` for plans and brand/document routes. The core admin router applies `auth` then live Central `requirePlatformAdmin` at router scope; plans and privileged document routes use explicit Platform Admin middleware. Frontend API/page mapping has been traced for Dashboard, Clients/Detail, Plans, Pricing, Domains, Analytics, Marketing, Settings, Documents, Audit Logs, Provisioning, Identity Mapping and Module Capabilities. This is route-level parity only; request/response field-by-field validation and all transaction/audit proofs remain in progress.

Mutating core admin routes use the Central audit writer. Remaining deeper checks include tenant deletion's multi-stage compensation, domain-provider side effects, payment/webhook audit coverage, backup-retention hold rollback under the real runtime role, provisioning lease race/retry exhaustion, and full route-to-permission negative tests.

## 4. Platform Admin verification matrix (in progress)

For each Platform Admin screen/action, map:
1. Frontend route, component, control, payload, response envelope and error/loading/empty states.
2. API mount path, HTTP method, request schema, authentication and Central platform-admin authorization.
3. Controller/service implementation, transaction boundary, audit event, idempotency and error mapping.
4. Central Prisma model, migration DDL, indexes, constraints, RLS policies and grants.
5. Disposable PostgreSQL proof, negative authorization cases, exact-head CI and operator documentation.

Initial route inventory is in `backend/modules/platform/admin.routes.js`; complete cross-file route/API/UI/data mapping is pending.

## 5. Deployment and Prisma acceptance matrix (in progress)

- Validate both Prisma schemas and generate both clients from the exact release commit.
- Compare every Prisma model/field/relation/index/default/native type against canonical baseline SQL and all registered migrations.
- Check every manifest path, migration ordering, checksum, transaction behavior, rerun behavior, baseline adoption and forward-recovery semantics.
- Verify Central bootstrap and Operational bootstrap independently, including first platform administrator creation/recovery, tenant/company identity binding, roles/permissions, required reference/configuration rows, RLS, grants, extensions and storage readiness.
- Prove clean install and supported upgrade from populated disposable PostgreSQL snapshots; no blind `db push`, reset or destructive migration.
- Verify the actual release entry point and environment-variable contract; confirm failed prerequisites stop installation and do not create partially active tenants.
- Verify backup/restore and tenant-isolation gates before any deployment claim.

## 6. Issue disposition rule

An issue/GAP may be closed only when its acceptance criteria are satisfied by current-source evidence and tests on the exact PR head. A stale/duplicate record may be marked superseded only with an explicit canonical mapping and preserved history. Open P0 or security blockers must not be closed merely to make the tracker empty.

## 7. Legacy branch cleanup checkpoint

- GitHub reports no open historical PRs; PR #35 is the only open PR.
- At the time of this checkpoint, 24 legacy non-main branches were still present in addition to the new PR #35 branch.
- Branch comparison against current `main` shows several legacy branches contain commits not reachable from `main`, including `feature/employee-lifecycle-exit-fnf` (17 commits ahead, 1,540 behind), `feature/employee-joining-onboarding` (462 ahead, 1,540 behind), `gpt-edited/hrms-consolidated` (203 ahead, 1,540 behind), and `fix/role-tenant-isolation-ci` (717 ahead, 1,197 behind). These counts mean blanket deletion would discard branch references to unmerged/unique commit history.
- Some branches are only behind current `main`; others are diverged. Each must be classified and any unique commits preserved/reconciled before deletion. The connected GitHub action set exposes branch creation and ref updates but no branch-delete operation; no destructive ref rewrite was attempted.
- Branch-cleanup target remains exactly `main` plus PR #35's one working branch, but deletion is not complete. Preserve the outstanding unique history (especially FnF issue #17) until the corresponding code is reconciled.

## 8. Change log

### 2026-12-31 — Exact-head schema integration failure and correction
- The first exact-head Backend Tests run on PR #35 failed in `backup-retention-schema.integration.test.js`: Prisma-created `backup_retention_archive_evidence` already had a standalone unique index named `backup_retention_archive_unique`; the SQL migration then attempted to add a second unique constraint/index with the same relation name.
- Corrected the migration to detect the SQL constraint first, then drop the equivalent Prisma-created standalone index (if present) and create the canonical SQL-owned named unique constraint. The existing unique index already enforces the same key, so this is a representation reconciliation, not a weakening of uniqueness.
- Re-run of the Central retention migration twice and the full Backend Tests suite on the new exact PR head is pending. Do not close AUD-DB-006 until this passes.
- Tenant Migration PostgreSQL Integration passed on the prior PR #35 head; Frontend Build was still running when the Backend failure was inspected.

## 9. Change log

### 2026-12-31 — Initial repository inventory
- Created this audit record on one branch from current `main` and opened draft PR #35.
- Corrected Platform Admin logout to the registered `/login` route and added a route-contract regression test.
- Static inventory confirms 91 Operational Prisma models, 23 Central Prisma models, 20 Central migrations and 15 Operational migrations. The combined SQL bootstrap/migration parity and exact-head CI remain under review.
- No production/customer DB, live migration, DNS/SSL, provider operation or deployment was touched.
- Next: finish the Platform Admin UI/API/service/Central schema trace and resolve the clean-install baseline bootstrap path before moving to HRMS modules.


## 10. Latest Platform Admin audit continuation — 2026-12-31

### AUD-UI-001 — Duplicate Pricing Manager route in guarded Platform Admin route group
- The PR #35 branch had two identical child declarations for `/admin/pricing` in `frontend/src/App.jsx`. The canonical `main` branch already had one route; the earlier PR #35 change inserted a second copy while reconciling the sidebar destination.
- Removed the duplicate route, retaining one guarded `/admin/pricing` destination.
- Strengthened `frontend/test/platformAdminRoutes.test.js`: every sidebar destination must now appear exactly once inside the guarded Platform Admin route group, rather than merely appearing at least once.
- Source correction and regression assertion are committed on PR #35 branch. Exact-head CI has not yet reported a result; do not mark this finding verified-closed until the Frontend Build/test run passes on the latest PR head.

### AUD-INSTALL-001 — CI fresh-install smoke tests do not yet prove the production release/bootstrap ceremony
- The current Central fresh-install integration creates a disposable database from `backend/prisma/central_schema.sql`, then applies every Central manifest migration and checks Prisma model delegates/catalog parity.
- The Operational fresh-install integration generates a disposable baseline from `prisma/schema.prisma`, applies every Operational manifest migration and checks Prisma model delegates/catalog parity.
- These are useful empty-database schema checks, but they do not execute the actual `migrate:release` orchestration with baseline adoption, nor do they prove the first Platform Admin bootstrap ceremony, secret enrollment, initial tenant/Operational company creation, or failure recovery as one clean-install journey.
- `migrate:release` currently runs Central migrations and then migrates only Operational targets discovered from already-ready Central tenant rows. A clean Central database has no ready tenant rows, so this command alone does not create an initial Operational tenant schema. The product installation path must explicitly define and test how the first Operational schema is initialized before tenant registration's full catalog preflight can pass.
- Keep the production first-Platform-Admin bootstrap and clean-install baseline adoption as release blockers. Do not repurpose the development-only seed as a production bootstrap, and do not infer readiness from the two catalog smoke tests alone.

### Current exact-head state
- AUD-UI-001 source/test commit: `67b9330507a4aa731c9274c2137181d7927d1bdf`; the audit-note follow-up commit is `eb5db79a16a0e8832c39416cddfe590716ac43a3` (current branch head at this checkpoint).
- The change is committed to the existing PR #35 branch; no additional branch or PR was created.
- No exact-head CI status was available at the time of this note. No manual workflow dispatch/rerun, database connection, live migration, deployment or production operation was performed.


### AUD-INSTALL-002 — Railway clean-install baseline ordering

**Severity: P0 — source correction implemented in Batch 219; disposable CI verified. Production rollout remains separately gated.**

- `migrate:release` now runs manifest/environment validation, read-only Central target-tier preflight, atomic Central bootstrap from `backend/prisma/central_schema.sql`, Operational bootstrap from a generated PostgreSQL Prisma baseline under the selected schema search path, and then ready-tenant Operational migrations.
- Both baseline targets apply the complete ordered versioned manifest (22 Central / 15 Operational), record a SHA-256 catalog fingerprint and baseline version, and use the transactional checksum ledger.
- Populated schemas without an approved baseline are refused. Explicit adoption requires the exact reviewed fingerprint and migration version. Existing ledgers are checked for unknown entries, checksum drift, missing prefix entries and out-of-order history.
- Backend disposable PostgreSQL CI proves empty Central/Operational bootstrap and repeat-run safety, injected migration-failure rollback, and fingerprint-verified populated-schema adoption. Exact code head `0159edb256f50bb0e12a85ce08b50f813f0ac4d6`: Backend Tests run `53004296183`, Tenant PostgreSQL Baseline Generation run `53004296240`, Tenant Migration PostgreSQL Integration run `53004296350`, and Frontend Build run `53004296205` all passed.
- No production/customer database was connected and no production migration/deployment was executed. The canonical release command is source-implemented and disposable-CI verified; production use remains gated by the dedicated-database migration credential and release-governance residuals below.

### AUD-INSTALL-003 — Legacy `npm run migrate` command was not a safe operator entry point

**Disposition: Fixed in source — deprecated as a fail-closed no-op.**

- `backend/package.json` now routes `npm run migrate` to `scripts/deprecated-migrate-command.js`. It prints a warning and exits non-zero without opening a database connection.
- The explicit `npm run migrate:release` command remains separate because it can affect the Central database and multiple ready Operational targets; it must be used only in an explicitly approved release process.
- A regression test asserts that the legacy command is a no-op and points operators to the explicit release command.

### AUD-BOOT-001 — No production first Platform Admin enrollment ceremony is evidenced

- The only inspected seed path that creates a platform-admin identity is `backend/prisma/seed.js`; it explicitly exits unless `NODE_ENV=development` and `HRMS_ENABLE_DEVELOPMENT_SEED=true`, and requires externally supplied development credentials. This is correctly not a production bootstrap.
- `backend/modules/platform/adminBootstrapRecovery.js` is a recovery flow for an already-existing tenant Super Admin after a specific failed tenant-seed state (`storage_status='failed'`, `storage_error_code='TENANT_SEED_FAILED'`). It verifies existing tenant company/user/role records and resets that tenant user's password; it does not create the first Platform Admin or enroll a platform owner.
- `backend/modules/platform/provisioningRecovery.service.js` likewise explicitly does not create tenant tables, companies, roles, users, or passwords; it reconciles an existing partially committed tenant bootstrap.
- The Central schema contains the platform-admin identity index and audit records, but the inspected production release path does not define an owner-authorized, one-time first Platform Admin enrollment with secret delivery, anti-replay, expiry, audit and recovery controls.
- **Required correction:** implement and test a separate production owner-authorized first Platform Admin enrollment ceremony after Central baseline and required security policies exist. It must not be reachable through public tenant signup, must not use hard-coded/default credentials, must be one-time and auditable, and must not grant access until enrollment is verified. Keep the development seed and tenant Super Admin recovery paths separate.

### Evidence and disposition for this batch
- Confirmed from branch source: `railway.json`, `backend/railway.json`, `backend/package.json`, Central and Operational migration manifests, first Central migration SQL, Central baseline SQL, `migrate-all-operational.js`, `migrate-deploy.js`, development seed, and the two tenant recovery modules.
- Findings are recorded; no speculative code change was made because the missing clean-install orchestration requires an explicit supported production bootstrap design, not a one-line command substitution.
- Platform Admin and fresh-install audit remains **BLOCKED** on AUD-INSTALL-001/002 and AUD-BOOT-001. Continue with Central bootstrap and tenant provisioning vertical-slice evidence before moving to other HRMS modules.
- No CI result is claimed for the latest PR head. No production deployment, live migration, DNS/SSL action, customer DB access or destructive operation was performed.


## 11. Central Database vertical-slice audit — 2026-12-31

### Inventory and source cross-check
- Central Prisma schema contains 23 models. The canonical `central_schema.sql` contains 22 `CREATE TABLE IF NOT EXISTS` declarations. The two Prisma models `backup_retention_holds` and `backup_retention_archive_evidence` are intentionally created by the later Central backup-retention migration, not by the base SQL file.
- The baseline also creates `platform_admin_bootstrap_tokens`, a SQL-only table not represented as a Prisma model. Its current recovery service uses explicit parameterized raw SQL; it must remain in the SQL-owned object inventory and must not be silently omitted from schema/fingerprint reviews.
- The Central manifest had 20 ordered migrations before this batch. The release migration loader executes manifest entries in order and rejects non-ascending migration names. The fresh-install integration creates the Central baseline first, applies the manifest SQL, then checks Prisma catalog parity; this is a schema smoke test, not the actual baseline-adoption/release orchestration or application-role security proof.
- The catalog fingerprint implementation inventories tables, columns/defaults, constraints, indexes, RLS policies, triggers, routines, grants and enum types. The current Central integration test does not compare all of those surfaces against a reviewed golden fingerprint; the broader fingerprint and role/ownership gate remains a release requirement.

### AUD-DB-007 — Central migration dependency order blocked an upgrade from a pre-identity baseline
- Before correction, the ordered manifest listed `20261208000100_platform_admin_bootstrap_tokens.sql` before `20261208000200_tenant_operational_company_identity.sql`.
- The token migration explicitly aborts unless `public.tenants.operational_company_id` already exists. The later identity migration is the one that adds this column for existing installations. A legacy Central database without that column therefore fails at the token migration before the later migration can run.
- The canonical fresh-install baseline already contains the column, which is why the baseline-first CI path can mask this existing-install upgrade defect.
- **Correction committed:** added `20261208000000_tenant_operational_company_id_prerequisite.sql` before the token migration. It verifies `public.tenants` exists and adds the nullable UUID column with `IF NOT EXISTS`; the later identity migration remains responsible for the unique index and immutability trigger. This preserves old migration files/checksums and is idempotent for fresh baselines that already have the column.
- Strengthened `backend/test/migration-runner.test.js` to require prerequisite → bootstrap-token table → identity uniqueness/immutability ordering, and updated the Central manifest count from 20 to 21.
- **Verification state:** source-level order and loader/test assertions are corrected; no PostgreSQL migration was executed here. Keep AUD-DB-007 open pending exact-head Backend Tests and a disposable PostgreSQL upgrade test that starts from a pre-identity Central baseline (tenant table present, operational_company_id absent) and applies the full manifest twice.

### AUD-SEC-002 — Central RLS remains dependent on an externally verified runtime role
- The canonical Central baseline and `20261128_central_rls_policy_completion.sql` explicitly do not FORCE RLS. Their comments require the deployed application role not to own protected tables and not to have `BYPASSRLS`.
- `withTenantRLS` and `withPlatformAdminRLS` correctly scope settings and protected queries within the same Prisma transaction. That does not override PostgreSQL's table-owner or BYPASSRLS behavior.
- The inspected release manifest validator and migration runner fingerprint catalog grants/policies, but no source-level pre-deploy assertion was found that checks the actual Central runtime role's `rolsuper`, `rolbypassrls`, table ownership, membership in privileged roles or effective privileges.
- **Release gate:** verify the real configured Central runtime role against every RLS-protected table using disposable PostgreSQL roles, and add a fail-closed deployment preflight for owner/BYPASSRLS/privilege violations. Do not FORCE RLS or change grants against a live environment without separately reviewed role design and owner authorization.
- This is not certified by schema parity alone; no production role or database was accessed.

### Central audit residuals
- Field-level Prisma/catalog parity was not re-run in this chat; latest exact-head CI remains unverified.
- Full comparison of SQL-only objects, defaults, indexes, FK actions/deferrability, CHECK constraints, RLS policy expressions, grants, trigger/function definitions and real runtime role behavior remains pending.
- The two SQL-only recovery/bootstrap concerns and production first Platform Admin enrollment remain separate from the tenant Super Admin recovery token table.
- No production/customer database, live migration, deployment, DNS/SSL, payment/provider action or destructive operation was performed.


### AUD-DB-007 follow-up — PostgreSQL upgrade-path coverage added
- The existing Backend Tests workflow separately executed the tenant identity migration before the bootstrap-token migration. That manual step order did not follow the manifest's original token-before-identity order and therefore masked the release-runner defect.
- Extended `backend/scripts/ci/central-fresh-install.integration.js` to create a pre-identity upgrade fixture on its disposable Central install database: it removes the recovery-token table and identity column/index/trigger, applies the four ordered identity/token migrations twice, and verifies the column, token table, unique index, immutable trigger and token-table RLS policy.
- The new integration path is limited to the disposable CI database. It does not touch a production or customer database.

### AUD-SEC-003 — Tenant Super Admin recovery-token table was missing Central RLS
- `platform_admin_bootstrap_tokens` stores SHA-256 token digests, tenant/company/user bindings, expiry and consumption state. It was created by the Central baseline and token migration but was absent from the Central RLS policy-completion migration and had no table RLS policy.
- Every inspected read/write of this table in `adminBootstrapRecovery.js` is executed inside `withPlatformAdminRLS`, including the public email-request and token-completion handlers. That gives a compatible, narrow database policy boundary without changing the public recovery contract.
- **Correction committed:** added `20261208000300_platform_admin_bootstrap_tokens_rls.sql`, enabling RLS and adding a single `FOR ALL` policy requiring `jwt.claims.is_platform_admin = 'true'`. The migration is additive and does not rewrite previously applied migration SQL/checksums.
- Added manifest-order assertions and extended the Central fresh-install/upgrade integration to apply this migration twice and verify RLS is enabled with the expected policy.
- **Verification state:** source and integration assertions are committed; wait for exact-head Backend Tests and disposable PostgreSQL integration. RLS protection still depends on the runtime role not owning the table and not having BYPASSRLS; see AUD-SEC-002.

### Latest Central source correction checkpoint
- Central manifest now has 22 strictly ordered migrations.
- The relevant migration sequence is: `20261208000000_tenant_operational_company_id_prerequisite.sql` → `20261208000100_platform_admin_bootstrap_tokens.sql` → `20261208000200_tenant_operational_company_identity.sql` → `20261208000300_platform_admin_bootstrap_tokens_rls.sql`.
- Regression coverage checks the sequence and RLS policy definition. The disposable Central integration also simulates a pre-identity database and replays this sequence twice.
- Exact-head CI is pending; no migration has been run against production or customer data.


### AUD-SEC-003 follow-up — RLS integration coverage expanded
- Expanded `central-rls-policy-upgrade.integration.test.js` from the historical 17-table list to all 22 tables created by the canonical Central baseline. This includes `platform_admin_audit_logs`, `tenant_migration_job_state`, both candidate verification tables and `platform_admin_bootstrap_tokens`.
- The integration now checks RLS enabled state, non-ownership by the connected `hrms_app` role and policy presence for every baseline table in both upgrade and fresh-bootstrap fixtures.
- Added explicit recovery-token policy and behavior checks: the non-owner app role can create/read/delete a token only when the transaction-scoped Platform Admin GUC is true; no-context and tenant-context reads must return no token.
- Updated Backend Tests workflow to apply the token RLS migration twice to both Central RLS fixtures and grant the disposable `hrms_app` role only the DML needed for this test.
- The separate backup-retention integration already verifies RLS and denied tenant writes for the two migration-created retention tables. Production runtime role verification remains unproven.


### AUD-SEC-003 follow-up — SQL-only token catalog contract
- Extended the Central fresh-install integration to validate the SQL-only `platform_admin_bootstrap_tokens` contract directly, since it has no Prisma model: UUID identity columns and nullability, `CHAR(64)` token digest, expiry/consumption timestamps, and the partial unique index enforcing one unconsumed token per tenant.
- This complements the table-existence, RLS flag and policy checks; the test also exercises the pre-identity upgrade sequence twice.
- Latest source test commit: `9632a07d6f4b502da48e8eb076a73f315a507b6b`. At the last status check, no workflow run/status was yet associated with this exact head. On the immediately preceding code head, Frontend Build and Tenant Migration PostgreSQL Integration had passed; Backend Tests was still running. Do not treat those earlier results as proof for the latest head.


## 12. Platform Admin Central route/data-access trace — 2026-12-31

- Current source route declarations by router: core `admin.routes.js` 30; `plans.routes.js` 18; `brand.routes.js` 13. These are current source counts, superseding earlier route inventory counts.
- Core admin router applies `auth` and `requirePlatformAdmin` at router scope before route handlers. Its Central raw-query façade wraps each query/execute operation in `withPlatformAdminRLS`.
- Plan administration routes apply `auth` plus `requirePlatformAdmin` explicitly to administrative endpoints. Public plan listing/calculation/promo validation are separate from admin mutations. Plan service Central access is routed through `withPlatformAdminRLS`; route files do not call Central Prisma delegates/raw methods directly.
- Brand/document routes distinguish public read-only theme/marketing/brand lookups, authenticated tenant onboarding/document operations, and Platform Admin-only document review/download actions. The public theme/marketing handlers project only allowlisted fields; tenant onboarding resolves the Central tenant ID from the authenticated identity through `resolveCentralTenantId`, not an arbitrary request-supplied tenant ID.
- The inspected core admin, plans and brand route/service files contained no direct `centralPrisma.$queryRaw`, `$executeRaw` or model-delegate calls outside the scoped helper pattern. This is a static trace, not proof that every asynchronous worker or all other modules obey the same pattern.
- Remaining Platform Admin work: full per-route request/response schema and error-state mapping; mutation-by-mutation audit atomicity; negative auth/tenant-context tests; document object-store side-effect compensation; tenant deletion and provisioning race/retry paths; and cross-check of every route's exact Central/Operational data contract.


## 13. Deployment-level audit continuation — 2026-12-31 (analysis-only)

### Audit boundary and current evidence
- Read-only review was performed against PR #35 branch `audit/platform-admin-and-deployment-readiness-2026-12-31`, source head `a34d87a6d60d62847d9a7370f1bf669ee8741f1b`, including Platform Admin routes/services, tenant registration/recovery, subscription/payment, Central and Operational migration orchestration, backup/restore, domain lifecycle, application startup/readiness, Railway configuration and exact-head GitHub Actions results.
- No application source, test, Prisma schema, SQL migration, workflow, deployment configuration, environment variable, production/customer database, provider, DNS/SSL or infrastructure was changed or operated. This section records findings for a later owner-authorized correction phase.
- Repository source cannot establish the actual Railway service root, dashboard health-check setting, deployed environment values, live PostgreSQL role attributes/grants, provider state, DNS/TLS certificate state, MinIO policy, Redis/ClamAV availability or persistence mounts. Those remain external deployment-verification gates.

### Complete Platform API surface inventory
- The previously recorded counts cover core admin (30), plans (18) and brand/document (13) routers.
- Additional mounted routers contain 13 subscription/payment routes and 5 general platform routes (registration, tenant Super Admin bootstrap recovery, branch-link request and GST lookup). The complete inspected platform router surface is therefore 79 route declarations across five routers. This is a static route inventory; request/response and browser acceptance mapping remains incomplete.

### AUD-CI-001 — Exact-head Backend Tests are failing; two CI assertions/fixtures are stale
**Severity: P1 — PR/release gate; exact-head result confirmed.**
- Exact PR #35 head `a34d87a6d60d62847d9a7370f1bf669ee8741f1b`: Backend Tests run #5391 / ID `52897223548` completed with **failure**. Frontend Build run #2310 / ID `52897223619` passed. Tenant Migration PostgreSQL Integration run #4731 / ID `52897223527` passed.
- Failure 1: `backend/test/migration-manifests.test.js` still asserts 20 Central migrations, while the current Central manifest contains 22.
- Failure 2: `central-rls-policy-upgrade.integration.test.js` expects RLS on `tenant_migration_job_state`, but the upgrade fixture is created through Prisma schema push and the Backend Tests workflow does not apply the owning `20261224213000_tenant_migration_job_state.sql` migration to that fixture before the RLS assertion. That migration itself contains the RLS enablement/policy. This is currently a test-fixture/migration-sequence mismatch, not proof that the migration SQL lacks RLS.
- The Central fresh-install script applies the full manifest, but it does not substitute for the separate upgrade-fixture test. Both failing tests must be reconciled and re-run on the exact new head before any source correction is considered verified. No test was run or modified in this audit-only pass.

### AUD-SEC-004 — Tenant onboarding and company-document APIs lack company-role authorization
**Severity: P1 — tenant confidentiality and configuration authority; source-confirmed.**
- In `brand.routes.js`, onboarding progress/save-step/complete and company-document upload/list/download routes use shared authentication but do not apply a company-admin/HR-admin role or permission guard.
- An authenticated tenant user can submit onboarding step data, explicitly mark steps skipped, update the tenant's Central backup configuration through the backup step, and invoke onboarding completion. Tenant identity is resolved from the authenticated session, so this is not an arbitrary cross-tenant-ID finding; the missing boundary is authorization within the same tenant.
- Company-document upload/list/download is likewise tenant-bound but not role-bound. The supported document categories include sensitive company identity and financial evidence. Short-lived presigned URLs and tenant-prefixed object-key validation are positive controls, but they do not replace role authorization.
- Platform Admin review-download is protected by the Central Platform Admin guard, but the download itself is not recorded as a document-access audit event. Tenant document downloads also lack a dedicated access event. Existing review decisions are audited.
- Required later action: define the permitted company roles/permissions for onboarding, backup settings and document upload/read/download; enforce the policy in middleware/API, and add negative tests for an ordinary Employee plus access-audit coverage. Do not infer the intended role matrix from frontend visibility.

### AUD-SEC-005 — Razorpay webhook is mounted behind the global CSRF gate
**Severity: P1 — payment settlement reliability; source-confirmed middleware-order defect.**
- The application-wide unsafe-method CSRF middleware runs before the platform subscription router. It accepts browser XHR requests or requests carrying the CSRF cookie/token, but there is no exemption for `/api/v1/platform/subscribe/razorpay-webhook`.
- The public Razorpay webhook handler expects provider headers and the raw request body for HMAC verification; provider-to-server webhook delivery does not carry the browser XHR marker or the application's CSRF cookie. The request is therefore rejected before the signature-verifying handler can execute.
- The existing subscription-router test proves route registration and handler presence only; it does not mount the complete server middleware chain and therefore misses this failure.
- Required later action: add a narrowly scoped webhook CSRF bypass while retaining mandatory Razorpay signature/event-ID validation, and add an end-to-end HTTP test through the real middleware order. Do not weaken CSRF protection for other routes.

### AUD-SEC-006 — Tenant Super Admin bootstrap recovery does not meet the approved owner-approval/audit contract
**Severity: P1 — account recovery governance; source-confirmed policy mismatch.**
- `adminBootstrapRecovery.js` is limited to a failed tenant-seed state and correctly sends a one-time token to the registered admin email, hashes the token, checks tenant/company/user/role bindings and consumes the token under a Central transaction.
- However, request and completion do not require approval by the company's authorized owner/alternate authority, and successful password reset/tenant activation does not create a recovery audit event with approver, reason and actor context. The token row records its digest/expiry/consumption but is not a substitute for the approved owner-approval record.
- This flow is not the production first Platform Admin enrollment ceremony and must not be treated as completion of GAP-0005. Keep it separate from normal tenant recovery and the Platform Admin bootstrap requirement.

### AUD-REC-001 — Emergency backup-key recovery policy is not implemented by the production restore runner
**Severity: P1 — disaster-recovery/key-continuity gate.**
- The production recovery runner requires the existing versioned backup encryption keyring to decrypt artifacts. No source path was found for recovering a lost encryption key, restoring an escrowed key or re-enrolling a replacement key under the previously approved emergency key-recovery policy.
- Production recovery approval currently requires two distinct Ed25519 approvers with roles `incident_commander` and `data_owner`. The approved owner policy calls for a previously designated alternate authority (or verified legal representative/legal order in the exceptional case) and dual security-custodian approval. These are not equivalent role/authority contracts; owner confirmation is required before claiming policy compliance.
- The production runner restores to separately named isolated targets and explicitly reports `cutoverPerformed: false`. This is a positive safety boundary, not a completed disaster-recovery cutover. Application-level parity, login, tenant isolation, backup completeness and controlled cutover remain separate recovery-acceptance steps.

### AUD-BACKUP-001 — Shared-schema Free/Trial tenants cannot produce tenant-specific backups
**Severity: P1 — approved backup policy not met for shared tenants; source-confirmed.**
- New Free/Trial managed-cloud tenants use the shared Operational schema under the approved tenant-isolation model.
- `tenantBackupTarget.js` rejects the shared tier even when the shared-tenant backup contract passes, because no reviewed row-level exporter is registered. Whole-database dumps are explicitly prohibited.
- `backupService.runBackup` invokes this guard before producing the artifact, so configuring HRMS, Google Drive or OneDrive as the destination does not make the shared tenant backup run. The daily/weekly/monthly/annual retention tags and 8-year baseline cannot be fulfilled for these tenants until a safe row-level exporter or separately authorized backup architecture exists.
- Keep this fail-closed behavior; do not bypass it with a whole shared-database dump.

### AUD-PA-007 follow-up — Paid storage migration still has no executable worker/cutover path
**Severity: P1 — paid-upgrade lifecycle blocker; existing finding strengthened, no duplicate ID.**
- Current paid checkout and payment verification both reject shared storage until dedicated storage is ready.
- The tenant migration inventory remains inventory-only with `copyAllowed: false`. The job-state service provides enqueue/claim/heartbeat/phase primitives, but repository reference search found its functions used only by its unit and PostgreSQL integration tests; no production worker or Platform Admin route invokes them.
- The state service intentionally does not complete or cut over a migration. No verified row copy, target reconciliation, atomic routing cutover or automated rollback path is connected to the product lifecycle.
- Consequently, a Free/Trial tenant on shared storage cannot complete the approved automated upgrade to a paid dedicated-schema tier through the current application path. Keep AUD-PA-007 and the relevant tenant-migration acceptance gates open.

### AUD-DEPLOY-001 — Readiness probe does not cover critical runtime dependencies or RLS posture
**Severity: P1 — deployment readiness can be overstated.**
- `/ready` checks required JWT/encryption secret presence, a Central `SELECT 1`, and existence of the primary MinIO bucket. It does not check the actual Central runtime role's owner/superuser/BYPASSRLS attributes, Operational tenant connectivity/catalog readiness, Redis/automation worker health, ClamAV, backup bucket/keyring readiness, migration baseline state or other feature-critical dependencies.
- Automation module mounting is wrapped in `safeUse`; a load error logs a warning and skips the module while the readiness response has no module-mount check. Worker startup errors are also logged without a worker-readiness signal.
- Neither checked-in Railway JSON file declares a `healthcheckPath`. A dashboard-level health check may exist, but it is not evidenced by the repository.
- Required later action: define critical versus optional dependencies, expose dependency-specific readiness, fail closed for required modules/roles, and verify the actual Railway health-check configuration. Do not make a database-owner role check by connecting as a superuser; verify the configured runtime role with a separate least-privileged probe.

### AUD-INFRA-001 — Application startup automatically creates/changes MinIO bucket configuration
**Severity: P1 — production infrastructure authorization boundary.**
- Standard server startup calls `minio.ensureBucket()`. That helper creates the bucket when absent and sets its bucket policy. The backup upload path can also create the backup bucket on first use.
- This means a production application deployment can mutate object-storage infrastructure automatically, without a separate owner-approved provisioning step. The readiness probe itself is read-only, but startup is not.
- Required later action: pre-provision buckets and reviewed policies through an explicitly authorized infrastructure step; make normal production startup verify-only, or define an explicit owner-approved bootstrap mode. No bucket was created or changed in this audit.

### AUD-DB-012 — Migration connection-variable contract was inconsistent and Central schema selection was shared

**Severity: P1 — source correction implemented in Batch 218/219; disposable CI verified.**

- The runner now prefers `CENTRAL_DATABASE_DIRECT_URL`, retaining `CENTRAL_DIRECT_URL` only as a compatibility fallback. Operational uses `OPERATIONAL_DIRECT_URL`.
- Central and Operational schema variables are separate. Central baseline is fixed to `public`; Operational requires an explicit schema. The command-line `--schema` is scoped to that invocation.
- Production release requires nonblank direct migration URLs and verifies direct/runtime database-name parity before database changes. The disposable CI suite passed.
- No environment values or deployed credentials were read or changed. Per-customer dedicated-database migration credentials remain separately gated under AUD-DEPLOY-002.

### AUD-DEPLOY-002 — Railway release migrations use tenant runtime database credentials and mutate all ready targets
**Severity: P1 — deployment governance, least privilege and multi-target recovery.**
- The root Railway pre-deploy command invokes `migrate:release` on deployment. The Operational stage discovers every non-deleted Central tenant already marked ready and resolves its database URL through the normal tenant storage resolver, using the tenant's stored/runtime connection credentials or the shared cloud runtime URL. No distinct per-tenant migration credential contract is present in this path.
- Every ready target is migrated serially. Each migration is individually transactional, but the overall Central-plus-many-Operational-target sequence is not atomic: if a later tenant fails, earlier targets and Central migrations remain committed while the new application deployment is blocked. No global rollback or durable Central per-target release result is produced by this orchestration.
- This automatic production DDL behavior requires an explicit owner-approved release window and backward-compatibility/forward-recovery plan. It must not be treated as authorization to change live databases merely because a deployment is initiated.
- Batch 219 adds a read-only preflight before baseline/migration writes: production release rejects ready dedicated-database tenants until a per-target migration credential contract is implemented. Shared/dedicated-schema managed targets use a separate direct migration identity. Cross-target atomicity/recovery remains unresolved; no production database was contacted.

### AUD-PA-014 — Provisioning recovery does not repeat the full Operational catalog preflight
**Severity: P1 — tenant activation safety; source-confirmed recovery gap.**
- Initial tenant registration runs the full Prisma catalog preflight before inserting the Central tenant record.
- The later provisioning-recovery path checks only the presence of the three bootstrap tables (`companies`, `users`, `roles`) plus the existing company, active Super Admin and Central identity relationships. It does not repeat full Prisma catalog parity or verify the target's current Operational migration ledger before marking the tenant ready/active.
- A schema that drifted or became incomplete between initial preflight and delayed recovery could therefore pass the bootstrap-table check and be reactivated without the full registration acceptance contract. Recovery should re-run the full read-only catalog/migration preflight before activation.

### AUD-DNS-001 — Custom-domain SSL lifecycle remains permanently pending in the Platform Admin contract
**Severity: P2 — custom-domain readiness and UI/state consistency.**
- Both customer-DNS verification and Cloudflare TXT provisioning explicitly write `custom_domain_ssl_status = 'pending'` and return `activationAllowed: false`. The inspected route set has no transition that marks SSL as provisioning/active/failed or records `custom_domain_ssl_verified_at`.
- The tenant middleware independently requires verified DNS ownership and an HTTPS request, but does not consume the stored SSL status. The Platform Admin response, however, requires DNS verified plus SSL status active before reporting activation allowed.
- The current code therefore has no in-product SSL readiness evidence path and can show activation disallowed even when an external certificate might already serve HTTPS. The Cloudflare integration currently proves DNS record creation/ownership, not certificate provisioning. Verify the intended ingress/certificate owner and add a durable SSL readiness transition before claiming GAP-0160 complete.

### AUD-PA-015 — External side effects are not consistently reconciled with Central audit/state
**Severity: P2 — cross-system consistency and audit completeness.**
- Tenant notification settings are written to the Operational database before a separate Central Platform Admin audit insert. If the audit insert fails, the Operational mutation remains committed while the API can return an error; no durable outbox/reconciliation record was found.
- Cloudflare DNS records are created externally before Central state/audit is committed. A later Central failure can leave provider state without matching Central state.
- Company-document upload writes the object before Central metadata; it attempts object deletion on failure, but there is no durable orphan-object reconciliation queue if compensation also fails.
- These are distributed side-effect boundaries, not single-database transaction defects. Add durable operation IDs/outbox or explicit reconciliation and test failures between provider/object-store and Central commits. Preserve idempotency and do not assume a database transaction can roll back external state.

### AUD-PLAN-001 — Concurrent Platform plan-catalog writes can overwrite each other
**Severity: P2 — configuration integrity under concurrent Platform Admin edits.**
- Plan, module-pricing, discount and promo mutations use a read-modify-write JSON value in Central platform_settings. The read path does not lock the row (`SELECT ... FOR UPDATE`) or check a version, and the write replaces the whole JSON payload.
- Two concurrent admin updates can read the same prior value and the later write can overwrite the earlier independent change. The individual mutation/audit transaction does not prevent this lost-update race.
- Required later action: serialize per-setting writes with a row lock or optimistic version check and add a two-transaction PostgreSQL concurrency test.

### AUD-DOC-003 — PR #35 description contains stale CI/head claims
**Severity: P2 — owner review evidence integrity.**
- The current PR #35 body still includes an earlier “exact code-head CI” claim of 1,145 passing Backend Tests on abbreviated head `bb7f1b5`, while the audited PR head at the 2026-12-31 checkpoint was `6ffcec03568d250044b0ba130c01724dea22e5e0`. At that exact head, Backend Tests run `52916925483` failed (1,143 passed / 2 failed / 1 skipped); Tenant Migration PostgreSQL Integration run `52916925507` passed; Frontend Build run `52916925480` passed.
- The two Backend Tests failures are the known fixture RLS failure for `tenant_migration_job_state` at `central-rls-policy-upgrade.integration.test.js:214` and the stale manifest count assertion at `migration-manifests.test.js:13` (expected 20, actual 22). They do not prevent the source-level Platform Admin analysis from continuing, and no tests were weakened or changed in this pass.
- The body also contains older “latest audit commit” and migration-count statements from earlier checkpoints. Historical results may remain as history, but they are not clearly separated from exact-head status. This audit document records the discrepancy; the PR body was not changed in this pass.

### Revalidated positive controls and prior findings
- Core Platform Admin routes use router-level authentication plus the Central Platform Admin guard. Current plan-admin and document-review routes use the Central guard; the old tenant role-name bypass pattern was not found in the inspected current route declarations.
- Tenant onboarding resolves the Central tenant ID from authenticated identity rather than accepting an arbitrary tenant ID. The historical subscription target-binding risk is not reproduced in the current self-service handlers; admin-targeted subscription routes use the Central Platform Admin guard.
- Company-document object keys are checked against the tenant prefix before presigning; upload malware scanning fails closed; document review decisions are audited.
- Central Platform Admin audit records have append-only UPDATE/DELETE and TRUNCATE protection in the canonical bootstrap/migration. Transaction-scoped RLS helpers are used for the inspected Central access paths.
- Backup scheduling is invoked by standard server startup and ticks each minute, fixing the previously recorded source-level scheduler activation/non-zero-minute defects. The separate shared-schema exporter blocker above still prevents tenant-specific backups for shared tenants.
- Backup retention schema/configuration uses an 8-year annual baseline and daily/weekly/monthly retention classes in the inspected current source. This is source alignment only, not proof that shared-tenant backups or production restore are operational.

### Existing release blockers retained; no historical issue closed
- AUD-INSTALL-001/002, AUD-BOOT-001, AUD-SEC-002, AUD-PA-007, AUD-DB-007 and AUD-SEC-003 remain open pending their exact acceptance evidence.
- Issue #18 / GAP-0002 and Issue #17 remain open. No historical GAP was closed, superseded or administratively cleared in this analysis pass.
- No production runtime role, customer database, Railway environment, object-storage bucket, Redis, ClamAV, backup artifact, payment provider or live DNS/TLS state was accessed.
- The next phase must complete the remaining Platform Admin API/browser acceptance and the external deployment evidence gates before moving to HRMS module audits. Source correction is intentionally deferred until the owner reviews this consolidated issue record and explicitly authorizes a correction phase.

## 14. Frontend-to-runtime settings and exact-head CI recheck — 2026-12-31 (analysis-only)

### AUD-PA-016 — Platform settings UI persists configuration that is not consumed by the corresponding runtime paths
**Severity: P2 — frontend/backend/database values are connected, but several settings do not control production behavior; source-confirmed.**

- `frontend/src/pages/admin/AdminSettings.jsx` exposes Platform, Theme, Email/SMTP, SMS gateway, GST settings and Security controls. `backend/modules/platform/platformSettingsValidation.js` accepts the corresponding fields, and `backend/modules/platform/admin.routes.js::PUT /settings` persists them into Central `platform_settings`. This proves the form-to-API-to-Central-storage path for allowed fields; it does not prove runtime application.
- **Trial duration mismatch:** the UI exposes `trialDays` values 7, 14 and 30. The tenant registration path in `backend/modules/platform/platform.service.js` does not read the stored Platform settings; it hard-codes 90 days for managed-cloud registration and 14 days for local/external-cloud registration. A saved Platform Admin value therefore does not determine the actual trial period.
- **Security settings are storage-only:** the UI exposes `jwtExpiry`, `maxLoginAttempts` and `rateLimit`. Runtime access-token expiry reads `JWT_ACCESS_EXPIRES` from process environment; login limiting is hard-coded to 5 attempts per 15 minutes in `backend/modules/auth/auth.routes.js`; global limiting is hard-coded to 100 requests per 15 minutes in `backend/server.js`. These runtime paths do not read the Central saved Security section. The UI text does warn that Security values are saved only and runtime enforcement remains deployment-configured, so this is a disclosed non-operative configuration surface rather than evidence of an undisclosed runtime change.
- **Theme settings are not applied by the active frontend path:** the backend exposes a public `GET /platform/theme` projection and a frontend `applyPlatformThemeSettings` utility exists, but repository reference search found no caller of that utility. `ThemeContext` only manages the local light/dark preference and does not fetch the platform theme endpoint. The Settings page also labels Theme values as saved for a future rollout. The persisted palette is therefore not currently demonstrated to affect the active frontend.
- Platform identity fields (`platformName`, `primaryDomain`, `supportEmail`) are also accepted and stored, but no active runtime consumer was found in the inspected paths. Treat them as saved metadata until an actual consumer is evidenced.
- This finding is about existing controls and current behavior only. No new feature or future design is proposed in this analysis pass.

### Exact-head CI recheck — current audit-document commit
- Current audit-document commit checked: `8964e617df15b17ad9965f9ddf686677db6a77f7`.
- Backend Tests run #5392 / ID `52905633070`: **completed failure** — 1,143 passed, 2 failed, 1 skipped.
  1. `backend/test/central-rls-policy-upgrade.integration.test.js:214`: the Central KYC upgrade fixture reports RLS disabled for `tenant_migration_job_state`; the owning migration is not applied to that upgrade fixture before the shared RLS assertion. The separate tenant-migration-worker RLS test passes. This remains a migration-fixture sequence defect, not evidence that the owning migration SQL lacks RLS.
  2. `backend/test/migration-manifests.test.js:13`: expected 20 Central migrations, actual manifest count is 22.
- Tenant Migration PostgreSQL Integration run #4732 / ID `52905633044`: **success**.
- Frontend Build run #2311 / ID `52905633047`: **success**.
- The previous section's run #5391 evidence belongs to the preceding source/audit head and is historical. The current exact-head Backend Tests result is still failing; no green exact-head Backend Tests certification exists.
- No source, test, schema, migration, workflow or deployment configuration was changed in this pass. The only repository change in this continuation is this audit-document addition.

### Platform Admin frontend/API trace status
- Active `frontend/src/App.jsx` route table and `AdminLayout.jsx` navigation were rechecked: the 13 sidebar destinations are registered under the guarded `/admin` route, with the `/admin/clients/new` header action also registered. The inactive duplicate `frontend/src/router/adminRoutes.jsx` is not the active route registry.
- The inspected Admin API helper paths match declarations in the mounted core admin, plans, brand/document and subscription routers for the traced controls. This is a static path comparison, not browser acceptance or proof that every response shape/error/loading state is correct.
- The client-list Delete control intentionally opens a message that permanent deletion is disabled; it does not call the unused delete helpers. The backend permanent-delete handler fails closed pending independent restore verification and approval. This is currently a deliberate disabled operation, not an accidental button-to-route mismatch.
- Remaining Platform Admin verification is still open: complete response-field and error-state comparison for every page/action; browser-level acceptance; database column/default/index/FK/check/trigger/grant/RLS parity beyond the current catalog checks; mutation/audit failure paths; and external deployment evidence. Platform Admin is **not complete**, and HRMS module-by-module analysis has **not yet started**.
## 15. Plan add-on to tenant entitlement and admin-control trace — 2026-12-31 (analysis-only)

### AUD-PA-017 — Field Force and AI add-ons are purchasable/persisted but absent from the tenant module control and capability inventory
**Severity: P1 — commercial entitlement versus deliverable/runtime capability mismatch; source-confirmed.**

- The default plan catalog in `backend/modules/platform/plans.service.js` offers `fieldforce` and `ai` as paid add-ons (and the Free/Pro plans include them in `addon_modules`). `frontend/src/pages/onboarding/PlanSelectionStep.jsx` renders the catalog add-ons as selectable options. `frontend/src/pages/admin/PricingManager.jsx` also exposes pricing entries for both.
- Checkout validates the selected add-ons against the plan catalog in `backend/modules/platform/payment.controller.js` and writes the union of included modules and selected add-ons into Central `tenant_modules`. The free-trial path in `backend/modules/platform/subscription.controller.js` also writes trial entitlements from `buildTrialPlanEntitlements`; that helper includes `fieldforce` and `ai` in the trial module set.
- The tenant module administration path is narrower: `backend/modules/platform/admin.routes.js::ALL_MODULES` and `backend/modules/platform/tenantPricingValidation.js::MODULES` contain the 15 established module names but omit `fieldforce` and `ai`. The GET modules endpoint maps only `ALL_MODULES`, so persisted Field Force/AI entitlements are not returned in the Platform Admin tenant module panel; the PUT path also rejects those names.
- `frontend/src/pages/admin/AdminClientDetail.jsx` module labels/control list likewise omits `fieldforce` and `ai`. `backend/modules/platform/moduleCapabilities.js` does not list either capability. Repository search found no Field Force or AI module route/page implementation, and no `checkModuleEnabled('fieldforce')` or `checkModuleEnabled('ai')` route enforcement/usage.
- `backup_retention_extension` is treated separately in this finding: it is a billing entitlement consumed by backup retention logic, not a normal HRMS module toggle. Its exclusion from the 15-module control list is not counted as the same defect.
- Result: the current catalog can present and accept a paid/trial entitlement that has no evidenced module implementation and cannot be viewed or administered through the tenant module UI. This is a present catalog/entitlement/control mismatch, not a request for a new feature.
- Evidence paths: `backend/modules/platform/plans.service.js`; `frontend/src/pages/onboarding/PlanSelectionStep.jsx`; `frontend/src/pages/admin/PricingManager.jsx`; `backend/modules/platform/payment.controller.js`; `backend/modules/platform/subscription.controller.js`; `backend/modules/platform/subscriptionEntitlements.js`; `backend/modules/platform/admin.routes.js`; `backend/modules/platform/tenantPricingValidation.js`; `frontend/src/pages/admin/AdminClientDetail.jsx`; `backend/modules/platform/moduleCapabilities.js`.

### Database and migration cross-check note
- Central `platform_settings`, `tenant_modules`, `tenant_pricing_configs`, `invoices`, `company_documents`, `company_document_reviews` and `tenant_migration_jobs` were traced against `backend/prisma/central.prisma`, the Central SQL baseline, and their manifest-owned additive migrations. The baseline is not the final schema by itself: for example retention fields/tables, custom-domain lifecycle fields, and migration worker state are supplied by later migrations. No additional confirmed Platform Admin scalar-column mismatch was established in this limited pass; SQL-only `platform_admin_bootstrap_tokens` and migration-created retention tables are accounted for separately.
- The Central manifest currently contains 22 entries while `backend/test/migration-manifests.test.js` still asserts 20; this remains the already-recorded `AUD-CI-001` failure, not a second independent finding.

- No application code, tests, schema, migrations, workflow, configuration or production environment was changed. Only this audit document was extended.
### AUD-PA-018 — Trial duration displayed by plan selection is not the duration applied to the tenant
**Severity: P1 — user-facing commercial term and actual subscription expiry can diverge; source-confirmed.**

- `frontend/src/pages/onboarding/PlanSelectionStep.jsx` displays `currentPlan.trial_days` as the number of days in the free trial (for example, plan catalog defaults include 14 or 30 days).
- `backend/modules/platform/subscriptionEntitlements.js::buildTrialPlanEntitlements` explicitly treats the catalog `trial_days` as eligibility metadata only. `backend/modules/platform/subscription.controller.js::activateTrial` preserves the existing `tenants.plan_expires_at` and does not calculate or extend expiry from the selected plan.
- `backend/modules/platform/platform.service.js::registerTenant` sets the actual initial expiry to 90 days for managed cloud and 14 days for local/external cloud. The Platform Admin `trialDays` setting is also not read by this registration path.
- Therefore the duration displayed during plan selection can differ from the actual registration trial duration, and the Platform Admin Default trial days field does not change that duration. This is a current frontend-to-runtime contract mismatch, not an implementation suggestion.
- Evidence paths: `frontend/src/pages/onboarding/PlanSelectionStep.jsx`; `backend/modules/platform/subscriptionEntitlements.js`; `backend/modules/platform/subscription.controller.js`; `backend/modules/platform/platform.service.js`; `frontend/src/pages/admin/AdminSettings.jsx`.
### AUD-PA-019 — Always-on tenant modules are protected in one admin screen but can be disabled through the billing screen/API
**Severity: P2 — conflicting UI policy and missing server-side invariant; source-confirmed.**

- `frontend/src/pages/admin/AdminClientDetail.jsx` defines `MODULE_ALWAYS_ON = ['employees', 'settings', 'notifications']`; its Modules tab `toggleModule` returns without changing those modules.
- The same tenant detail page embeds `frontend/src/pages/platform/BillingConfigTab.jsx` under Billing & Pricing. That screen renders a checkbox for every module without disabling the three always-on modules and submits all module states to `PATCH /platform/subscribe/admin/subscription/:tenantId`.
- `backend/modules/platform/tenantPricingValidation.js` validates module names against its allowlist and validates `isActive` as a boolean, but does not reject `isActive: false` for employees/settings/notifications. The core `PUT /tenants/:id/modules` handler in `backend/modules/platform/admin.routes.js` similarly validates membership in `ALL_MODULES` but has no server-side always-on restriction.
- Result: the UI communicates an always-on rule in one tab, but the second Platform Admin control and both corresponding API paths permit those modules to be deactivated. This can leave a tenant without essential employee/settings/notification capability and is not prevented by the server contract.
- Evidence paths: `frontend/src/pages/admin/AdminClientDetail.jsx`; `frontend/src/pages/platform/BillingConfigTab.jsx`; `backend/modules/platform/tenantPricingValidation.js`; `backend/modules/platform/admin.routes.js`; `backend/modules/platform/subscription.controller.js`.
### AUD-PA-020 — GST API key is accepted and persisted by the backend but has no matching UI control or runtime consumer
**Severity: P2 — orphaned secret/configuration field; source-confirmed.**

- `backend/modules/platform/platformSettingsValidation.js` includes `gstApiKey` in the allowed `GST settings` payload. `backend/modules/platform/admin.routes.js::PUT /settings` encrypts and persists a supplied value in Central `platform_settings`; the GET handler masks it and adds `hasGstApiKey` when present.
- `frontend/src/pages/admin/AdminSettings.jsx` exposes only `gstScrapeMode` and `gstCacheDays` under GST settings. There is no GST API-key input or UI action to configure this field.
- The active GST lookup route in `backend/modules/platform/platform.routes.js` reads `process.env.GST_API_KEY`; no consumer of the encrypted Central `platform_settings['GST settings'].gstApiKey` value was found.
- Result: an API-only secret can be stored and masked in Central but cannot be managed through the UI and does not feed the active GST runtime integration. It is an orphaned backend setting, not a working configuration path.
- Evidence paths: `backend/modules/platform/platformSettingsValidation.js`; `backend/modules/platform/admin.routes.js`; `frontend/src/pages/admin/AdminSettings.jsx`; `backend/modules/platform/platform.routes.js`.
### AUD-PA-016 additional settings-consumer trace
- **Positive control — Email/SMTP:** unlike the other sections below, `backend/shared/utils/emailService.js::getPlatformSmtpConfig` reads the Central `platform_settings` Email/SMTP row, decrypts the stored password and uses it as the platform fallback (tenant-verified SMTP takes precedence). The Platform SMTP save path is therefore connected to an actual mail runtime consumer.
- **SMS gateway:** the Platform Settings UI labels the API key as a platform fallback, but the active SMS send paths inspected use tenant `notification_config` fields (`sms_provider` and `sms_api_key_enc`). No consumer of the Central `platform_settings['SMS gateway']` values or a platform SMS fallback was found; the saved platform provider/key/sender ID do not currently configure the active SMS send path.
- **GST settings:** `gstScrapeMode` and `gstCacheDays` are loaded from environment defaults and persisted in Central settings, but no active GST runtime consumer of the Central saved values was found. The active GST lookup route reads `process.env.GST_API_KEY`; the stored `gstApiKey` field is separately recorded under `AUD-PA-020` and is not read by that route.
- This narrows the finding: platform SMTP is runtime-connected; SMS fallback, GST scrape/cache settings, trial duration, security values, theme values and platform identity metadata remain non-operative or not evidenced as runtime-connected as described above.
### AUD-PA-019 additional plan-catalog trace
- `frontend/src/pages/admin/PricingManager.jsx::PlanModal` includes `employees` in its editable `ALL_MODULES` checkbox list, so a Platform Admin can remove it from a plan's `included_modules`. `backend/modules/platform/plans.service.js::savePlan` validates only the allowed-module set and included/add-on overlap; it does not require the always-on `employees` entitlement.
- `backend/modules/platform/subscriptionEntitlements.js::buildFreePlanEntitlements` copies `plan.included_modules` directly and does not restore `employees`. Both paid checkout and free-plan activation persist the plan's included modules to `tenant_modules`. Thus the plan editor can create a plan that omits `employees`, while the tenant-level AdminClientDetail UI declares `employees` always-on. This is the same missing server-side invariant, not a separate feature request.
- `PricingManager.jsx::ALL_MODULES` also omits `notifications`, `settings` and `documents` even though the backend plan allowlist accepts them and PlanModal initial state includes them. This is an additional plan-editor coverage discrepancy; no conclusion is made that those three must be editable if they are intentionally fixed core entitlements.
## 16. Central document-review database integrity trace — 2026-12-31 (analysis-only)

### AUD-SEC-007 — Company document review history is described as append-only but the database permits Platform Admin UPDATE/DELETE
**Severity: P2 — database-level audit integrity is weaker than the documented contract; source-confirmed.**

- `backend/db-migrations/20261124_company_document_workflow.sql` labels `company_document_reviews` as “Append-only reviewer audit history”, but installs only an RLS policy with `FOR ALL` for Platform Admin context.
- `backend/db-migrations/20261128_central_rls_policy_completion.sql` recreates the same `FOR ALL` policy. The reviewed DDL contains no `BEFORE UPDATE OR DELETE` immutability trigger for `company_document_reviews`. By contrast, `platform_admin_audit_logs` and `tenant_migration_jobs` have explicit immutable triggers.
- `backend/modules/platform/brand.routes.js` currently inserts review history within the same transaction as the document status update and exposes no review-history update/delete endpoint. That is a positive application-level control, but it does not make the table append-only at the database boundary; any SQL writer operating in Platform Admin context can update/delete the history.
- The schema also has separate FKs from `company_document_reviews.document_id` to `company_documents.id` and `company_document_reviews.tenant_id` to `tenants.id`, but no composite FK proving that the review tenant equals the referenced document's tenant. The current review handler copies `tenant_id` from the locked document row, so the inspected writer preserves the invariant; the database does not independently enforce it.
- Evidence paths: `backend/db-migrations/20261124_company_document_workflow.sql`; `backend/db-migrations/20261128_central_rls_policy_completion.sql`; `backend/prisma/central_schema.sql`; `backend/prisma/central.prisma`; `backend/modules/platform/brand.routes.js`; comparison controls in `backend/db-migrations/20261207_platform_admin_audit_logs.sql` and `backend/db-migrations/20261125_tenant_migration_jobs.sql`.
## 17. Tenant notification settings partial-update trace — 2026-12-31 (analysis-only)

### AUD-PA-023 — Saving email-only configuration resets existing tenant SMS/WhatsApp provider settings
**Severity: P1 — an email-only Platform Admin action can silently disable other notification channels; source-confirmed.**

- `frontend/src/pages/admin/AdminClientDetail.jsx` presents an **Email config** tab. Its `saveSmtp()` payload contains `companyId` and email fields only (`emailHost`, `emailPort`, `emailUser`, `emailPass`, `emailFrom`, `emailSsl`). It does not send `smsProvider`, `smsSenderId`, `smsApiKey`, `waProvider`, `waPhoneId` or `waApiKey`.
- `backend/modules/platform/admin.routes.js::PUT /tenants/:id/notifications` destructures omitted `smsProvider` and `waProvider` with defaults of `'none'`, and always writes `sms_provider`, `sms_sender_id`, `wa_provider` and `wa_phone_id` into the existing `notification_config` row. Thus an email-only save resets configured SMS/WhatsApp providers to `none` and clears their sender/phone identifiers. Encrypted SMS/WhatsApp key columns are not overwritten when the request omits keys, leaving inactive stored secrets behind.
- The same route is also used to create a new config, where the defaults are reasonable; the defect is the update path treating an email-only partial payload as a full replacement for all channels.
- Result: the visible Email config action does not preserve unrelated notification channels. This is a live request-contract mismatch between the frontend payload and backend update semantics.
- Evidence paths: `frontend/src/pages/admin/AdminClientDetail.jsx` (`saveSmtp`); `frontend/src/services/adminApi.js` (`saveNotifications`); `backend/modules/platform/admin.routes.js` (`PUT /tenants/:id/notifications`); Operational `notification_config` model in `backend/prisma/schema.prisma`.
## 18. Tenant self-service billing authorization trace — 2026-12-31 (analysis-only)

### AUD-SEC-008 — Tenant subscription and invoice actions are authenticated but not restricted to an authorized billing role
**Severity: P1 pending owner policy confirmation — high-impact tenant billing operations have no server-side role/permission gate.**

- `backend/modules/platform/subscription.routes.js` applies `authMiddleware` to tenant self-service `/preview`, `/trial`, `/free`, `/order`, `/verify`, `/my-subscription`, `/my-invoices`, `/invoices/:invoiceId/pay` and `/invoices/:invoiceId/verify`. Unlike Platform Admin routes, these handlers do not apply `restrictTo`, `checkPermission`, or a billing-authority middleware.
- `backend/shared/middleware/auth.js` verifies the token and active Central membership and populates `req.user.role`/`permissions`, but does not itself restrict the request to Super Admin or a billing role. `backend/shared/utils/tenantResolver.js::resolveCentralTenantId` binds ordinary users to their own tenant; it does not authorize the billing operation by role.
- The affected actions include viewing tenant invoice/subscription details, activating the Free plan, applying a trial plan, creating a paid subscription order and initiating invoice payment. Tenant binding is present, but role-level billing authorization is not.
- The UI may hide these actions from non-admin roles, but that does not enforce the boundary against direct API calls. Whether all authenticated tenant members are intentionally allowed to manage billing is not established by an owner decision in the inspected project policy. Until that policy is explicit and backed by server-side enforcement, this remains an open access-control blocker.
- Evidence paths: `backend/modules/platform/subscription.routes.js`; `backend/shared/middleware/auth.js`; `backend/shared/utils/tenantResolver.js`; `backend/modules/platform/subscription.controller.js`; `backend/modules/platform/payment.controller.js`.
### AUD-PA-024 — Trial add-on selectors do not change the resulting trial entitlements
**Severity: P2 — onboarding controls are accepted but functionally have no effect on the trial module set; source-confirmed.**

- `frontend/src/pages/onboarding/PlanSelectionStep.jsx` lets the user select/deselect plan add-ons and submits `selectedAddons` to the trial activation endpoint.
- `backend/modules/platform/subscriptionEntitlements.js::buildTrialPlanEntitlements` validates that requested add-ons belong to the selected plan, but then constructs the trial module set from a hard-coded `standardTrialModules` list that already contains all selectable standard add-ons: recruitment, performance, training, expenses, assets, fieldforce and ai. It does not derive trial modules from the selected plan's `included_modules` or use the requested add-ons to change the resulting set.
- `backend/modules/platform/subscription.controller.js::activateTrial` persists that fixed module set to `tenant_modules`. Consequently, toggling any of the standard add-ons in the onboarding UI changes validation input but not the actual trial entitlement set. The only add-on excluded from the trial selector is `backup_retention_extension`, which is intentionally unavailable during trial.
- This is a present no-op UI/API contract, even if the full-featured trial behavior was intentional. The current selection controls do not represent an actual entitlement choice.
- Evidence paths: `frontend/src/pages/onboarding/PlanSelectionStep.jsx`; `backend/modules/platform/subscriptionEntitlements.js`; `backend/modules/platform/subscription.controller.js`.
## 19. Platform Admin analytics response-to-visualization trace — 2026-12-31 (analysis-only)

### AUD-PA-026 — Plan distribution widgets mix total and active counts and omit custom-plan tenants
**Severity: P2 — dashboard/analytics values do not consistently represent the displayed population; source-confirmed.**

- `backend/modules/platform/admin.routes.js::GET /stats` returns both `byPlan` (all non-deleted tenants) and `byPlanActive` (active tenants only), plus a separate `active` total. The distinction is explicit in the SQL response.
- `frontend/src/pages/admin/AdminDashboard.jsx` builds its doughnut and plan rows from `stats.byPlan` (all non-deleted tenants), but places `stats.active` in the chart centre with the label “active”. Suspended tenants are therefore included in the slices while the centre displays only active companies.
- `frontend/src/pages/admin/AdminAnalytics.jsx` computes active paid share using only `starter + pro + enterprise` from `byPlanActive`; the plan catalog supports a `custom` plan, but active custom-plan tenants are omitted from the paid numerator. The fixed plan-distribution chart also only renders Trial/Starter/Pro/Enterprise (and the dashboard chart only Free/Trial/Starter/Pro/Enterprise), so custom or other valid plan slugs are not represented.
- Result: the backend provides distinct and more complete counts, but the UI mixes populations and drops valid plan categories. Dashboard and analytics figures can disagree with the actual active tenant population and plan catalog.
- Evidence paths: `backend/modules/platform/admin.routes.js` (`GET /stats`); `frontend/src/pages/admin/AdminDashboard.jsx`; `frontend/src/pages/admin/AdminAnalytics.jsx`; `backend/modules/platform/plans.service.js` (custom plan catalog entry).
## 20. Public marketing settings read-path trace — 2026-12-31 (analysis-only)

### AUD-PA-027 — Public landing page reads the marketing response at the wrong envelope depth, so saved Platform Admin content is not applied
**Severity: P1 — the admin save path and public runtime read path do not join; source-confirmed.**

- `backend/modules/platform/brand.routes.js::GET /marketing` returns `sendSuccess(res, marketingValues)`, so the Axios response body initially has the standard `{ success, message, data }` envelope.
- `frontend/src/services/api.js` has a response interceptor that unwraps `response.data.data` into `response.data` whenever the backend returns that standard envelope.
- `frontend/src/pages/landing/LandingPage.jsx` nevertheless reads `response.data?.data || {}` from the already-unwrapped Axios response. The resulting marketing state is `{}` rather than the saved marketing values, so the public landing page falls back to built-in headings/CTA/features/testimonials instead of the values saved in Platform Admin.
- `frontend/src/pages/admin/AdminMarketing.jsx` saves those values to the same Central `platform_settings` Marketing row and tells the administrator that changes are shown on the public landing page. The admin write and backend public projection exist, but the active frontend consumer discards the returned payload because of the envelope mismatch.
- Evidence paths: `frontend/src/pages/landing/LandingPage.jsx`; `frontend/src/services/api.js`; `frontend/src/pages/admin/AdminMarketing.jsx`; `backend/modules/platform/brand.routes.js`; `backend/shared/utils/response.js`.

## 21. Tenant login branding response-contract trace — 2026-12-31 (analysis-only)

### AUD-PA-028 — Tenant login discards the branding response after the shared Axios interceptor unwraps it
**Severity: P2 — Platform-managed tenant branding does not reach the active login screen; source-confirmed.**

- `backend/modules/platform/brand.routes.js::GET /brand` returns the tenant branding object through `sendSuccess(res, ...)`, including `primaryColor`, `backgroundColor`, `backgroundUrl`, `logoUrl` and tenant name/subdomain fields.
- `frontend/src/services/api.js` has a response interceptor that replaces `response.data` with `response.data.data` whenever the standard success envelope contains a `data` property.
- The active `frontend/src/pages/auth/SmartLoginPage.jsx` brand lookup nevertheless reads `brandResponse.data?.data || {}` after the interceptor has already unwrapped the payload. The expression therefore resolves to an empty object for a normal successful brand response.
- The login screen then uses default primary/background colors and background image rather than the values returned by the tenant branding API. Company name/logo may still be supplied by the earlier company-selection payload, but the separately fetched theme fields are discarded.
- This is a current public-read response-contract mismatch. It is separate from `AUD-PA-027`, which concerns the public landing-page Marketing payload.
- Evidence paths: `frontend/src/pages/auth/SmartLoginPage.jsx` (brand lookup around the company-selection flow); `frontend/src/services/api.js` (response interceptor); `backend/modules/platform/brand.routes.js` (`GET /brand`).

### Scope checkpoint
- This continuation performed source-only route, request/response, settings-consumer and active frontend read-path analysis. No application source, tests, schema, migrations, workflow, deployment configuration or live environment was changed or operated.
- Platform Admin remains **not complete**. The next analysis work remains the outstanding response-field/error-state and browser acceptance trace, full Central/Operational SQL catalog parity (including defaults, indexes, FK actions, check constraints, triggers, grants and RLS), and the external deployment evidence gates. HRMS module-by-module analysis has not started.


## 22. Provisioning recovery queue terminal-state visibility trace — 2026-12-31 (analysis-only)

### AUD-PA-029 — Provisioning queue excludes retry-exhausted tenants, making its terminal-state UI guard unreachable
**Severity: P2 — Platform Admin cannot review terminal provisioning failures from the recovery queue; source-confirmed.**

- `frontend/src/pages/admin/AdminProvisioningQueue.jsx` renders a Review button whose disabled condition includes `item.provisioning_attempts >= 5` and `item.is_retryable === false`. The screen also displays the attempt count and describes itself as the queue for failed and expired provisioning cases.
- `backend/modules/platform/adminProvisioningQuery.js::buildProvisioningQueueQuery` unconditionally filters `provisioning_attempts < 5`, so no row returned by this API can reach the UI's `>= 5` disabled condition. Its SELECT projection also does not include an `is_retryable` field, so the second client-side condition is never populated by this response.
- The retry service independently enforces the same five-attempt limit and fails closed. The issue is therefore not that the backend allows an extra retry; it is that tenants which have exhausted the retry limit disappear from the Platform Admin recovery queue instead of being visible as terminal/non-retryable cases. No separate terminal-provisioning review queue was found in the inspected Platform Admin routes.
- Evidence paths: `frontend/src/pages/admin/AdminProvisioningQueue.jsx`; `backend/modules/platform/adminProvisioningQuery.js`; `backend/modules/platform/provisioningRecovery.service.js`; `backend/modules/platform/admin.routes.js::GET /provisioning-queue`.

### Scope checkpoint
- This finding is based on static comparison of the active queue UI, API projection and recovery-service retry predicate. No source or test was changed, and no provisioning action or tenant database was accessed.


## 23. External deployment evidence access checkpoint — 2026-12-31 (read-only)

- The connected Railway identity is authenticated, but its visible personal workspace reports **0 accessible projects**. No HRMS Railway project, environment, service, deployment, service root, dashboard health-check setting, shared variables or volume configuration could therefore be inspected through the current connection.
- This is an access/evidence limitation only. It does **not** prove that HRMS has no Railway project or is not deployed under another Railway workspace/account. The actual deployment configuration remains unverified until the owner provides access to the correct workspace/project or an equivalent read-only export.
- No Railway project/service was created, updated, restarted, deployed, or otherwise changed. No environment variables, secrets, database credentials, or customer data were read.


## 24. Tenant migration-preview eligibility control trace — 2026-12-31 (analysis-only)

### AUD-PA-030 — Storage migration inventory action is exposed for tenants the backend rejects
**Severity: P2 — Platform Admin presents an executable action outside its supported tenant-storage scope; source-confirmed.**

- The active `frontend/src/pages/admin/AdminClientDetail.jsx` always includes the Storage tab and renders the “Run migration inventory” button without checking the loaded tenant's `dbMode` or `storageTier`.
- The corresponding `GET /tenants/:id/migration-preview` handler in `backend/modules/platform/admin.routes.js` explicitly accepts only `db_mode === 'cloud'` and `storage_tier === 'shared'`; all other tenant storage modes/tiers receive HTTP 409 with `TENANT_STORAGE_NOT_MIGRATABLE`.
- Therefore external-cloud, local, dedicated-schema and dedicated-database tenants are still shown the action, but the backend rejects it when invoked. The page displays the server error rather than an eligibility state derived from the tenant detail already loaded.
- Evidence paths: `frontend/src/pages/admin/AdminClientDetail.jsx` (Storage tab and migration button); `backend/modules/platform/admin.routes.js::GET /tenants/:id/migration-preview`.

### Scope checkpoint
- This is a frontend action-eligibility versus backend precondition mismatch only. No migration inventory was run against a tenant database, and no source or test was changed.


## 25. Tenant activation UI-to-policy precondition trace — 2026-12-31 (analysis-only)

### AUD-PA-031 — Tenant list exposes Activate for suspended tenants that the backend policy will reject
**Severity: P2 — Platform Admin action availability does not reflect the server's activation preconditions; source-confirmed.**

- `frontend/src/pages/admin/AdminClients.jsx` renders an enabled Activate button for every tenant where `isActive === false`. The button is disabled only while the activation mutation is pending; the list response does not include the storage tier/status or provisioning lease fields needed to evaluate activation eligibility.
- The backend `POST /tenants/:id/activate` calls `assertManualTenantActivationAllowed`, which requires an allowed database mode and classified storage tier, `storage_status = 'ready'`, completed setup, and no active provisioning lease. Failed/unclassified tenants must use the separate guarded recovery workflow.
- The detail page has a partial `canManuallyActivate` check for database mode, storage tier, ready status and setup completion, but its tenant-detail response does not expose the lease token/expiry fields that the backend policy also checks. The list page has no equivalent check at all.
- Consequently, suspended tenants that are not eligible for manual activation still receive an enabled Activate control and return a server conflict when clicked; the visible control does not distinguish manual-activation-eligible tenants from cases that must remain in the provisioning recovery path.
- Evidence paths: `frontend/src/pages/admin/AdminClients.jsx`; `frontend/src/pages/admin/AdminClientDetail.jsx`; `backend/modules/platform/tenantActivationPolicy.js`; `backend/modules/platform/admin.routes.js::POST /tenants/:id/activate`; `backend/modules/platform/adminTenantQuery.js`.

### Scope checkpoint
- The server-side fail-closed activation policy remains intact. This finding records the UI/API precondition mismatch only; no tenant activation or recovery action was invoked.


## 26. Operational-company identity lookup eligibility trace — 2026-12-31 (analysis-only)

### AUD-PA-032 — Identity-candidate lookup button remains enabled while tenant storage is ineligible
**Severity: P2 — Platform Admin offers a lookup action whose backend preconditions are not met; source-confirmed.**

- In `AdminClientDetail.jsx`, the Identity tab shows “Inspect operational companies” whenever no mapping exists and the lookup has not yet been requested. The control is not disabled based on the already-loaded `storageTier`, `storageStatus`, or provisioning lease state.
- The UI text itself states that lookup is available only when storage is classified, ready and has no active provisioning lease. The backend service `operationalCompanyMapping.service.js::loadEligibleTenant` enforces those conditions and returns `TENANT_STORAGE_NOT_READY` when they are not satisfied.
- Thus an unmapped tenant whose storage is failed, unclassified, or under an active provisioning lease still receives an enabled lookup button; invoking it results in a backend rejection rather than an eligibility state reflected by the UI.
- Evidence paths: `frontend/src/pages/admin/AdminClientDetail.jsx` (Identity tab lookup control); `backend/modules/platform/operationalCompanyMapping.service.js::loadEligibleTenant`; `backend/modules/platform/admin.routes.js::GET /tenants/:id/operational-company-candidates`.

### Scope checkpoint
- This finding records the existing UI/backend precondition mismatch. No operational tenant database was opened and no identity mapping was attempted.


## 27. Platform Admin browser acceptance coverage trace — 2026-12-31 (analysis-only)

### AUD-UI-002 — Existing Platform Admin browser test is a route/guard smoke test, not full UI-to-API acceptance
**Severity: P2 — current browser CI success cannot certify every Platform Admin control or data contract.**

- `frontend/test/platformAdmin.browser.test.js` launches the actual Vite frontend and Playwright browser, exercises the two-step login flow, checks that the Platform Admin sidebar renders, visits the Provisioning Queue and Identity Mapping pages, and confirms that a tenant Super Admin is redirected away from `/admin/dashboard`.
- The test intercepts every `**/api/**` request and returns deterministic mock envelopes; for the admin-page context it returns an empty `{ success: true, data: {} }` payload for all API requests. It does not connect the browser to the backend or PostgreSQL.
- It does not visit the remaining Platform Admin pages, exercise tenant detail tabs, plan/pricing/discount/promo forms, domain/SSL actions, document review/download, notification settings, backup-retention holds, or mutation/error/loading states. It therefore cannot validate the response-field and API-to-database mapping for those controls.
- The test is useful evidence for route registration, login guard and two queue-page rendering only. A passing Frontend Build/browser workflow must not be treated as full Platform Admin UI/API/database acceptance.
- Evidence path: `frontend/test/platformAdmin.browser.test.js`; workflow wiring: `.github/workflows/frontend-build.yml`.

### Scope checkpoint
- This is a test-coverage/evidence classification. No tests were edited or executed manually in this analysis pass; the existing CI run is being observed separately.


## 28. Exact-head CI recheck after current Platform Admin analysis continuation — 2026-12-31

- CI was observed on the code-identical audit-document commit `e8a2ca0e6ffa2023cf269cb459346df09d474318`. The later audit-only commit adding `AUD-UI-002` did not have a separate workflow run at the time of this note; no application source changed between these documentation commits.
- **Backend Tests #5411 / run ID `52909531500`: failure** — 1,143 passed, 2 failed, 1 skipped. The two failures are the same existing blockers:
  1. `backend/test/central-rls-policy-upgrade.integration.test.js:214`: the Central KYC upgrade fixture sees RLS disabled on `tenant_migration_job_state` because the owning migration is not applied to that fixture before the shared RLS assertion. The separate tenant-migration-worker RLS test passes.
  2. `backend/test/migration-manifests.test.js:13`: expected 20 Central migrations; actual manifest count is 22.
- **Tenant Migration PostgreSQL Integration #4751 / run ID `52909531589`: success.** Its completed steps include the Platform Admin audit RLS integration and Platform Admin provisioning-queue PostgreSQL integration.
- **Frontend Build #2330 / run ID `52909531530`: success.** Its completed steps include the Playwright frontend/Platform Admin browser test and production frontend build. The browser test coverage boundary is recorded in `AUD-UI-002`; this pass does not certify every Admin screen/action.
- These results do not change the release disposition: Backend Tests is not green on the latest CI-triggering audit head, and the current browser smoke test is not full UI/API/database acceptance. No workflow was manually dispatched or rerun; no source or test was changed.

## 29. Platform Admin audit-log privacy and field-level access trace — 2026-12-31

### AUD-SEC-009 — Platform audit-log API exposes unmasked administrator identifiers and network metadata
**Severity: P1 — sensitive audit-data confidentiality; source-confirmed policy mismatch.**

- The core Platform Admin router applies the authenticated Platform Admin guard at router scope. This limits the endpoint to Platform Admin identities but does not implement field-level masking or exceptional sensitive-context access controls.
- `backend/modules/platform/platformAdminAuditQuery.js::buildPlatformAuditQuery` selects `actor_user_id`, `actor_email`, `ip_address`, `reason` and the complete `metadata` JSON object for every returned event. The paginated `GET /audit-logs` handler returns these rows without a projection/masking layer.
- `frontend/src/pages/admin/AdminAuditLogs.jsx` renders `actor_email`, `actor_user_id` and `ip_address` directly in the audit table. There is no default redaction, per-field authorization, re-authentication step, access reason capture, time-limited reveal state, or audit event for viewing sensitive audit context in the inspected page/API path.
- `backend/modules/platform/platformAdminAudit.js::recordPlatformAdminAudit` records the administrator email, IP address and user-agent, and accepts event metadata as a generic object. The query then exposes the entire metadata object. A complete caller-by-caller metadata sensitivity review remains necessary; this finding does not assert that every current metadata value is secret.
- This conflicts with the owner-approved GAP-0147 / sensitive-log policy: logs must be masked by default, raw secrets and unnecessary sensitive identifiers must not be stored, and exceptional access to separately protected sensitive audit context must require re-authentication, appropriate authorization, a stated reason, time-limited access and a complete access audit trail.
- **Required later action:** define a minimal default audit projection (for example, masked actor identifier and masked/network-coarsened IP where operationally sufficient); classify metadata fields and prevent secrets or unnecessary PII at write time; separate protected sensitive context from ordinary event rows; implement an authorized, re-authenticated, reason-bound, time-limited reveal flow with immutable access auditing. Add API and browser tests proving default masking, denial without re-auth/permission, expiry and access-event recording.
- Existing coverage does not close this gap: `platform-admin-audit-query.test.js` checks page bounds, parameterized filters and cursor validation; `platform-admin-audit.test.js` checks identity/action validation, field length bounds and sample metadata persistence; `platform-admin-audit.integration.test.js` checks RLS visibility. None asserts a masked default response, field-level authorization, re-authentication, reveal expiry, or an access-audit event. The writer test's “safe metadata” label is not backed by a metadata-key/value allowlist assertion.
- The caller trace confirms metadata can contain more than generic changed-field names: the operational-company mapping event records `primaryAdminUserId` and `companyName`; backup retention hold events record a free-text `reason`. This makes caller-level classification and validation necessary before returning the entire JSON object to every Platform Admin.
- This is an analysis finding only. No application code, test, schema, migration, live data or infrastructure was changed for it. It is distinct from AUD-SEC-004's missing document-download access events and AUD-SEC-002's PostgreSQL RLS/runtime-role concern.

### Evidence and verification boundary
- Source files inspected on PR #35 branch `audit/platform-admin-and-deployment-readiness-2026-12-31`: `backend/modules/platform/platformAdminAuditQuery.js`, `backend/modules/platform/admin.routes.js`, `backend/modules/platform/platformAdminAudit.js`, `frontend/src/pages/admin/AdminAuditLogs.jsx`, and `frontend/src/services/adminApi.js`.
- The route's Platform Admin guard is a positive endpoint-level control; it does not satisfy the separately approved field-level sensitive-log policy.
- No production audit records were accessed. No test was run in this pass; the finding is based on direct source-path tracing.

## 30. Provisioning recovery claim, crash auditability and concurrency evidence trace — 2026-12-31

### AUD-PA-033 — Provisioning recovery claim is not audited in the lease-acquisition transaction
**Severity: P2 — recovery-attempt accountability can be lost on abrupt process termination; source-confirmed.**

- `backend/modules/platform/provisioningRecovery.service.js::retryTenantProvisioning` first acquires a recovery lease in a Central transaction. The conditional `UPDATE public.tenants` checks that the tenant is inactive, not deleted, mapped to an Operational company, storage is classified, the prior failed/expired lease is eligible, and `provisioning_attempts < 5`. It atomically changes the state to `provisioning`, writes a new UUID lease token and ten-minute expiry, increments the attempt counter, and returns the tenant routing/bootstrap fields.
- That lease-acquisition transaction does **not** insert a `platform_admin_audit_logs` event and does not persist the authenticated actor or normalized recovery reason with the lease claim.
- A `provisioning.retry` audit event is written later in the activation transaction on success, or in the catch-path failure transaction for handled errors. Both record the actor, reason and outcome.
- If the Node process or host terminates abruptly after the lease is committed but before either outcome transaction executes, JavaScript catch/finally handling is not guaranteed to run. The lease can later expire and the queue can expose the tenant again, but the abandoned attempt has no corresponding audit event identifying who initiated it or why. The attempt counter and timestamps show that an attempt occurred, but do not establish actor/reason accountability.
- Positive controls: lease acquisition is a single conditional SQL update, so simultaneous claims should serialize on the tenant row; activation is separately guarded by the exact lease token and unexpired lease; the success path atomically activates the tenant, activates the Central admin index and writes the success audit event; the failure path only releases the lease when the same token still owns it.
- **Required later action:** persist a distinct `provisioning.retry.started` audit event in the same Central transaction as lease acquisition, including actor, reason, attempt number and a non-secret correlation/lease reference. Preserve a corresponding terminal outcome event (or update a separate attempt record through an auditable state machine) without making the immutable audit log mutable. Add a disposable PostgreSQL concurrency test proving exactly one of two simultaneous claimers obtains the lease, and a crash/lease-expiry test proving the started attempt remains attributable while a subsequent retry uses a new lease.
- This is distinct from AUD-PA-029: that finding concerns retry-exhausted records being excluded from the queue. AUD-PA-033 concerns the audit trail for an attempt that has already been claimed.
- No application source, test, schema, migration, tenant database or infrastructure was changed in this analysis pass.

### Verification and test-coverage boundary
- Inspected `backend/modules/platform/provisioningRecovery.service.js`, `backend/modules/platform/adminProvisioningQuery.js`, `backend/modules/platform/tenantActivationPolicy.js`, `backend/test/provisioning-recovery.service.test.js`, `backend/test/provisioning-recovery.test.js`, `backend/test/provisioning-recovery.audit.test.js`, `backend/test/tenant-provisioning-lease-schema.test.js`, `backend/test/platform-admin-provisioning-query.test.js` and `backend/test/platform-admin-provisioning-query.integration.test.js`.
- Existing recovery-service tests use mocked Central/Operational clients to check bootstrap cardinality, role and identity matching, and activation success. The provisioning-queue PostgreSQL integration uses a temporary table to validate queue filtering/pagination; it does not execute two concurrent recovery claims against the actual lease update.
- The lease schema test verifies migration/schema fields and non-negative attempt count, but not claim concurrency, stale-token fencing or process-crash audit continuity.
- This finding is based on source and test inspection; no recovery action was invoked and no live or customer database was accessed.

## 31. Promo-code deletion and audit-outcome consistency trace — 2026-12-31 (analysis-only)

### AUD-PA-034 — Promo deletion records a successful audit event even when the code does not exist
**Severity: P3 — Platform Admin audit history can assert a deletion that did not occur; source-confirmed.**

- backend/modules/platform/plans.service.js::deletePromoCode reads the promo-code catalog, filters out the requested code, writes the resulting catalog, and returns no indication whether a matching code was present.
- backend/modules/platform/plans.routes.js::DELETE /admin/plans/promos/:code unconditionally records plan.promo.deleted after that service call and returns HTTP success. A request for an unknown code therefore leaves the catalog unchanged but still creates an audit event claiming deletion.
- The mutation is not a false-positive security authorization event; it is an audit-integrity/operational observability defect. Repeated or mistyped delete requests can create indistinguishable deleted events for nonexistent promo codes.
- Required later action: have the service return an explicit deleted/not-found result (or throw a typed not-found error); record the audit event only when exactly one existing promo code is removed; return 404 for an unknown code. Add route/service tests for existing, missing and repeated deletion, asserting that no false audit event is written.
- Existing plan transaction coverage (backend/test/platform-plan-transaction.test.js) verifies that promo mutations reuse the caller transaction, but does not test deletion cardinality or the audit behavior for a missing code.
- This finding is distinct from AUD-PLAN-001 (concurrent read-modify-write lost updates) and concerns the correctness of the deletion outcome/audit event, not catalog concurrency.

### Evidence and verification boundary
- Inspected backend/modules/platform/plans.service.js::deletePromoCode, backend/modules/platform/plans.routes.js::DELETE /admin/plans/promos/:code, backend/test/platform-plan-transaction.test.js and backend/test/platform-admin-authorization.test.js.
- No promo code was created, updated or deleted. No application source or test was changed.

## 32. Automatic billing lifecycle and Platform Admin audit trace — 2026-12-31 (analysis-only)

### AUD-PA-035 — Billing automation suspends and reactivates tenants without durable Platform Admin audit events
**Severity: P2 — an access-affecting tenant lifecycle transition is absent from the central audit history; source-confirmed.**

- backend/modules/platform/billing.cron.js schedules checkOverdueInvoices daily. backend/modules/platform/billing.service.js queries unpaid invoices whose due date has passed, then changes an active tenant to inactive and writes suspended_at plus a suspension_reason naming the invoice.
- The Central update is executed through withPlatformAdminRLS, but the transaction does not call recordPlatformAdminAudit and does not create a system-actor event in platform_admin_audit_logs. The only evidence is the mutable tenant suspension fields and application log output.
- The manual POST /tenants/:id/suspend path in backend/modules/platform/admin.routes.js does write tenant.suspended in the same Central transaction. Thus manual and automated suspension have different audit completeness even though both block tenant access.
- The reverse transition is also automated: backend/modules/platform/payment.controller.js::verifyPayment extends the paid-through date and, when the suspension_reason begins with the automatic unpaid-invoice marker, sets is_active=true and clears suspended_at/suspension_reason. That renewal-payment transaction does not write a tenant.reactivated or equivalent system audit event.
- This makes the central audit timeline incomplete for both access-blocking and access-restoring transitions. Mutable tenant fields and invoice/payment ledgers help reconstruct state but do not provide a single immutable event stream that records the actor type, trigger and exact transition.
- Required later action: record system-originated tenant.suspended and tenant.reactivated events in the same Central transactions as the conditional state transitions, with stable actor types (billing-cron / payment-settlement), invoice/payment references and reason. Only write each event when the update actually changes one tenant row. Add disposable PostgreSQL tests for exactly-once event creation, concurrent cron runs, already-suspended tenants and reactivation only for billing-originated suspensions.
- Existing backend/test/billing-renewal.test.js covers renewal-period calculations and snapshot validation only; it does not exercise checkOverdueInvoices or verify suspension/audit atomicity. The inspected billing service currently has no dedicated integration test for this transition.
- This finding is distinct from AUD-PA-015, which records distributed side-effect reconciliation gaps. AUD-PA-035 concerns a missing immutable Central audit event for a database-native lifecycle transition.

### Evidence and verification boundary
- Inspected backend/modules/platform/billing.cron.js, backend/modules/platform/billing.service.js::checkOverdueInvoices, backend/modules/platform/payment.controller.js::verifyPayment, backend/modules/platform/admin.routes.js::POST /tenants/:id/suspend and backend/test/billing-renewal.test.js.
- No billing cron was executed, no invoice was changed and no tenant was suspended. No application source or test was changed.

## 33. Plan-catalog identity stability and existing tenant reference trace — 2026-12-31 (analysis-only)

### AUD-PA-036 — Editing a plan slug changes the catalog key without reconciling existing tenant references
**Severity: P3 — existing tenant records retain a stale catalog key and lose canonical plan-name resolution; source-confirmed identity-consistency gap.**

- The Platform Admin Pricing Manager exposes the plan slug as an editable field for both new and existing plans. Its edit request sends the complete plan object to PUT /admin/plans/:id.
- backend/modules/platform/plans.service.js::savePlan merges the submitted slug into the existing plan record, validates uniqueness and writes the replacement plan catalog. It does not detect that the slug changed, retain an alias, or reconcile existing public.tenants.plan references.
- Tenant subscription state stores the plan slug as a string (registration initializes plan values, and successful subscription settlement writes snapshot.planSlug to tenants.plan). The catalog and tenant reference therefore form a cross-record identity relationship without a foreign key or coordinated rename operation.
- After a slug rename, existing tenants continue to hold the old slug while the active catalog exposes only the new slug. The inspected tenant-pricing screen displays the raw tenant.plan value and does not resolve a canonical plan name from the catalog. The renewal cron can continue using a matching persisted checkout snapshot, so this finding does not claim existing manual renewal invoices immediately fail; the concrete defect is stale cross-record identity and lack of an alias/reconciliation path for future catalog consumers.
- Required later action: make slugs immutable after creation, or implement an explicit transactional rename workflow that updates all dependent tenant references and any plan-keyed snapshots/records, retains an auditable old-to-new alias and verifies billing/entitlement behavior. Add tests for existing paid tenants, trial selection, renewal snapshots and catalog lookup after rename.
- Existing backend/test/platform-plan-transaction.test.js verifies transaction reuse for plan mutations but does not assert slug immutability or dependent tenant-reference reconciliation.
- This finding is distinct from AUD-PA-018 (trial duration mismatch), AUD-PA-019 (module entitlement controls) and AUD-PLAN-001 (concurrent plan-catalog lost updates).

### Evidence and verification boundary
- Inspected frontend/src/pages/admin/PricingManager.jsx::PlanModal, backend/modules/platform/plans.service.js::savePlan, backend/modules/platform/plans.routes.js::PUT /admin/plans/:id, backend/modules/platform/platform.service.js tenant initialization and backend/modules/platform/payment.controller.js subscription settlement.
- No plan was edited or renamed and no tenant subscription was changed. No application source or test was changed.

## 34. Backup legal-hold enforcement race trace — 2026-12-31 (analysis-only)

### AUD-PA-037 — Backup cleanup checks legal holds only once, leaving a hold-placement/deletion race
**Severity: P2 — an active legal hold can be bypassed by an already-running cleanup pass; source-confirmed concurrency gap.**

- backend/shared/utils/backupService.js::cleanHrmsStorageBackups checks hasActiveBackupRetentionHold once at function entry, then enumerates objects and later deletes eligible expired backups. cleanOldBackups does the same once at entry before listing/deleting Google Drive or OneDrive artifacts.
- Platform Admin can place a hold concurrently through POST /admin/backup-retention/:tenantId/holds in backend/modules/platform/plans.routes.js. Hold placement commits in Central independently from the provider cleanup pass.
- If cleanup reads “no active hold”, then an authorized hold is committed before cleanup reaches a qualifying delete, the running cleanup does not re-check the hold and can still delete the artifact. The initial check protects cleanup runs that start after a hold exists, but it does not fence an in-flight cleanup against a newly committed hold.
- This is a race condition, not a claim that ordinary cleanup ignores holds. It is relevant to the owner-approved legal-hold guarantee because the hold can appear active in the Platform Admin UI while an earlier cleanup pass continues deleting recovery points.
- Required later action: introduce a per-tenant retention-cleanup lease/serialization protocol shared by hold placement/release and cleanup, or re-check/lock hold state at the deletion boundary with a design that closes the check-to-delete race across external providers. Make cleanup abort when a hold is observed and preserve idempotency. Add deterministic concurrency tests that pause cleanup after its initial check, place a hold, resume cleanup and assert no provider deletion occurs.
- Existing backend/test/backup-managed-storage.test.js checks tenant scoping and that deletion is withheld without verified annual archive evidence; backend/test/backup-retention-schema.integration.test.js checks schema constraints/RLS. Neither exercises hold placement racing with an in-progress cleanup, nor do the tests shown assert provider deletion is blocked when a hold is committed after the initial check.
- This finding is distinct from AUD-PA-006/AUD-PA-008 (hold UI/API availability and audit transaction behavior) and AUD-PA-015 (distributed provider-side effect reconciliation). It concerns the runtime enforcement race in the retention cleanup path.

### Evidence and verification boundary
- Inspected backend/shared/utils/backupService.js::hasActiveBackupRetentionHold, cleanHrmsStorageBackups, cleanOldBackups; backend/modules/platform/plans.routes.js hold placement; backend/test/backup-managed-storage.test.js and backend/test/backup-retention-schema.integration.test.js.
- No cleanup job was run, no backup artifact was deleted, no legal hold was placed or released, and no external backup provider was contacted. No application source or test was changed.

## 35. Custom-domain alias normalization and ownership-gate trace — 2026-12-31 (analysis-only)

### AUD-DNS-002 — Double-escaped alias regex can bypass custom-domain readiness for the hrms-prefixed host
**Severity: P2 — custom-domain DNS/HTTPS readiness is not consistently enforced for an alias route; source-confirmed.**

- backend/shared/middleware/tenant.js::isMappedCustomDomainHost attempts to normalize www., hrms. and www.hrms. aliases with regex literals whose source contains a doubled backslash before the dot (for example /^www\\./ and /^hrms\\./). Those expressions match a literal backslash followed by any character rather than the intended literal dot. A direct runtime check confirms the doubled-escaped www pattern does not match www.example.com and leaves the host unchanged.
- The production Central tenant lookup separately supports aliases: it strips www. with a correctly escaped regex and strips hrms. with a startsWith/slice check. Thus requests to www.example.com and hrms.example.com can both retrieve the tenant mapped to example.com.
- After retrieval, enforceCustomDomainReadiness calls isMappedCustomDomainHost. Because its www. and hrms. regexes are double-escaped, the helper fails to normalize either alias, returns null and the readiness function immediately returns true without checking persisted DNS verification or calling verifyTenantDomainRequest. Both supported aliases can therefore route around the custom-domain ownership/HTTPS readiness gate.
- The combined www.hrms. candidate is also double-escaped in the helper, and the production SQL lookup does not normalize that combined alias; it is not established as a supported route by the inspected production path.
- Required later action: correct the regex literals to match literal dots, centralize host-alias normalization so the SQL lookup and readiness gate use the same canonical result, and fail closed whenever a request was resolved through a custom-domain alias but cannot be proven to map to the verified canonical domain. Add integration tests for canonical, www. and hrms. hosts with DNS unverified, verified, and HTTPS not ready states.
- backend/test/tenant-domain-routing.test.js currently tests managed subdomain extraction and exclusion of arbitrary custom hosts; it does not exercise custom-domain alias resolution or the readiness gate.
- This finding is distinct from AUD-DNS-001 (missing SSL lifecycle/readiness provisioning path). AUD-DNS-002 concerns a concrete alias-normalization defect that can bypass the existing DNS/HTTPS gate.

### Evidence and verification boundary
- Inspected backend/shared/middleware/tenant.js::isMappedCustomDomainHost, enforceCustomDomainReadiness and the production tenant lookup, plus backend/test/tenant-domain-routing.test.js.
- No DNS records, tenant mappings, production domains or tenant data were changed. No live routing request was sent. No application source or test was changed.

## 36. Tenant Super Admin bootstrap-recovery approval and audit trace — 2026-12-31 (analysis-only)

### AUD-SEC-010 — Public bootstrap recovery resets a tenant Super Admin using email possession alone, without the approved owner-authority approval or immutable audit event
**Severity: P2 — recovery authority and accountability do not match the owner-approved GAP-0005 policy; source-confirmed.**

- backend/modules/platform/platform.routes.js exposes public, rate-limited POST /admin-bootstrap/request and /admin-bootstrap/complete endpoints. backend/modules/platform/adminBootstrapRecovery.js issues a 20-minute single-use token to the registered admin email after checking a narrow failed-seed state, exact operational company mapping, active Super Admin user/role and inactive Central identity index.
- The completion endpoint accepts the emailed token and a new password, updates the existing Operational Super Admin password, reactivates the tenant and Central identity index, and consumes the token. It does not require a recovery request approved by the company owner/authorized authority, a second authorized approver, or any recorded approval artifact.
- Neither request issuance nor successful completion writes a platform_admin_audit_logs event. The recovery token table records token lifecycle but not the approval authority, approval evidence, stated reason or immutable actor/outcome history.
- The narrow failed-provisioning preconditions, generic response, rate limiting, exact identity checks, 20-minute expiry, one-time token, email delivery and session token-version increment are positive safeguards. They do not replace the explicit owner-authority approval and full audit requirements already approved for GAP-0005 Super Admin recovery.
- Required later action: align this special failed-seed recovery path with the approved GAP-0005 authority model. Require a registered-email proof plus owner/authorized-authority approval before password reset/reactivation, with dual-control or equivalent owner-defined approval evidence, reason, actor, timestamps and immutable audit events for request, approval, issuance, completion and failure. If this bootstrap-only path is intentionally exempt, obtain and record an explicit owner policy exception rather than assuming one.
- Existing backend/test/admin-bootstrap-recovery-postgres.integration.test.js positively tests successful recovery with a short-lived email token, lease blocking, SMTP-failure token revocation, expiry, single-pending-token behavior and one-time completion. It does not test owner-authority approval or Platform Admin audit-event creation. The cardinality/domain tests likewise do not cover the approved recovery authority.
- This finding is distinct from AUD-BOOT-001 (first production Platform Admin enrollment) and AUD-PA-033 (provisioning retry lease-start audit gap). It concerns recovery of an existing tenant Super Admin account through the public failed-seed bootstrap route.

### Evidence and verification boundary
- Inspected backend/modules/platform/adminBootstrapRecovery.js, backend/modules/platform/platform.routes.js, backend/test/admin-bootstrap-recovery-postgres.integration.test.js and HRMS_Blueprint/44_SECURE_ADMIN_BOOTSTRAP_RECOVERY.md; compared behavior against the owner-approved GAP-0005 recovery policy.
- No recovery request was submitted, no token was issued, no password was changed and no tenant was reactivated. No application source or test was changed.

## 37. Public tenant GSTIN cross-reference disclosure trace — 2026-12-31 (analysis-only)

### AUD-SEC-011 — Public GSTIN check exposes registered tenant identities and same-PAN company relationships
**Severity: P2 — public enumeration reveals tenant/customer metadata beyond a minimal registration duplicate check; source-confirmed.**

- backend/modules/platform/platform.routes.js registers GET /gstin-check/:gstin without authentication, company context, permission check or route-specific rate limiter.
- For a valid GSTIN, the handler queries Central tenants and returns the exact match with tenant UUID, company name/legal name, subdomain, GSTIN, PAN, state and city. It also returns every non-deleted tenant sharing the PAN in samePan, with the same identifying fields.
- GSTIN/PAN are not authentication secrets, but the endpoint turns a publicly guessable business identifier into a cross-tenant directory: it reveals which businesses use HRMS, their tenant subdomains and related GST registrations/entities. The response is broader than the minimum “already registered / not registered” result needed to prevent duplicate signup.
- The route has no rate limiter, so automated probing can enumerate known GSTINs and PAN-linked tenants at scale. Public GSTIN lookup/cache is a separate government/business-information workflow; this finding concerns the tenant registry query and its returned HRMS tenancy metadata.
- Required later action: return only a minimal duplicate status and generic next-step message to unauthenticated registration callers. Do not return tenant UUID, subdomain, PAN or full same-PAN tenant list publicly. If branch-link discovery is required, move it behind verified tenant identity and authorized company role, and add rate limits/abuse monitoring to public checks. Add tests asserting no tenant identity fields or cross-tenant list are exposed.
- The inspected handler has no matching route-level authorization or throttling. No test covering public response minimization or GSTIN/PAN tenant enumeration was found in the Platform route tests reviewed.
- This finding is distinct from AUD-SEC-009 (sensitive Platform Admin audit-log fields exposed to Platform Admin users); AUD-SEC-011 is a public endpoint disclosure of tenant registry metadata.

### Evidence and verification boundary
- Inspected backend/modules/platform/platform.routes.js::GET /gstin-check/:gstin and its Central tenant queries.
- No GSTIN was queried against a live service, no customer registry data was accessed and no tenant data was changed. No application source or test was changed.

## 38. Free baseline plan invariant trace — 2026-12-31 (analysis-only)

### AUD-PA-038 — Platform Admin can deactivate, rename or reprice the Free baseline plan and break Free onboarding
**Severity: P1 — a catalog edit can make the Free-plan activation endpoint unavailable for new tenants; source-confirmed.**

- frontend/src/pages/admin/PricingManager.jsx::PlanModal exposes editable slug, Active toggle and base price for every plan, including the Free baseline. The separate plan-card Deactivate button is disabled for slug free, but the Edit modal's Active toggle remains enabled.
- backend/modules/platform/plans.service.js::savePlan validates slug syntax/uniqueness and numeric price but does not preserve the Free plan's required slug, active state, zero-price or non-empty included-modules invariants. It accepts a saved Free record renamed away from free, set inactive, assigned a non-zero base price, or saved with an empty included_modules list.
- backend/modules/platform/subscription.controller.js::activateFreePlan calls plansService.getPlans(), searches for slug === 'free', then buildFreePlanEntitlements. That entitlement builder rejects a missing/inactive Free plan or a Free plan whose base_price_paise is not zero and returns HTTP 503. Because getPlans filters inactive plans by default, deactivating Free also makes it appear missing.
- Therefore a permitted Platform Admin catalog edit can prevent eligible newly registered tenants from selecting/activating the Free plan, despite the UI disabling the separate Deactivate action. This is a server-side invariant gap, not just a confusing control.
- Required later action: enforce the Free baseline invariant in savePlan and the UI: exactly one slug=free, active=true, base_price_paise=0, no paid checkout; prevent slug/price/status edits that violate it. Add service and route tests proving each attempted invalid mutation is rejected and Free activation remains available.
- Existing backend/test/subscription-entitlements.test.js covers the Free entitlement builder's rejection behavior, but it does not prove Platform Admin savePlan rejects a catalog mutation that would make the builder fail. Existing plan transaction tests do not exercise these baseline invariants.
- This finding is distinct from AUD-PA-036 (renaming arbitrary plan slugs leaves existing tenant references stale) and AUD-PA-024 (trial add-on selectors do not alter actual trial entitlements).

### Evidence and verification boundary
- Inspected frontend/src/pages/admin/PricingManager.jsx::PlanModal, backend/modules/platform/plans.service.js::savePlan, backend/modules/platform/subscription.controller.js::activateFreePlan and backend/modules/platform/subscriptionEntitlements.js::buildFreePlanEntitlements.
- No plan catalog was changed and no Free-plan activation was attempted. No application source or test was changed.

## 39. Trial-plan catalog validation and onboarding activation trace — 2026-12-31 (analysis-only)

### AUD-PA-039 — Plan catalog accepts trial-eligible configurations that the trial activation endpoint rejects
**Severity: P2 — Platform Admin can publish a plan that appears trial-eligible but cannot be activated for a tenant; source-confirmed.**

- PricingManager allows an administrator to set Trial eligible=true while leaving Trial days at 0, and also permits a blank base price (stored as null) with Trial eligible still enabled.
- backend/modules/platform/plans.service.js::savePlan accepts trial_days from 0 through 365 and accepts nullable base_price_paise without cross-field validation against is_trial_eligible.
- backend/modules/platform/subscriptionEntitlements.js::buildTrialPlanEntitlements rejects a plan with is_trial_eligible=true if base_price_paise is null or trial_days is less than 1. backend/modules/platform/subscription.controller.js::activateTrial returns a validation error when this builder rejects the selected catalog plan.
- The catalog can therefore advertise an active plan as trial eligible while the same plan cannot pass the server's trial activation rules. This is a configuration-integrity gap distinct from the registration trial duration mismatch already recorded as AUD-PA-018.
- Required later action: enforce cross-field invariants at save time: trial-eligible plans must have a non-null valid base price and trial_days in the supported positive range; alternatively, disable trial eligibility automatically when those fields are absent. Add savePlan and activateTrial contract tests for zero days, null price, valid eligible plan and non-eligible plan.
- Existing entitlement tests verify that malformed plans are rejected at activation time, but do not prove the Platform Admin save path prevents publishing those invalid combinations.
- This finding is distinct from AUD-PA-018 (catalog trial_days does not control the registration trial expiry) and AUD-PA-038 (Free baseline plan invariants).

### Evidence and verification boundary
- Inspected frontend/src/pages/admin/PricingManager.jsx::PlanModal, backend/modules/platform/plans.service.js::savePlan, backend/modules/platform/subscriptionEntitlements.js::buildTrialPlanEntitlements and backend/modules/platform/subscription.controller.js::activateTrial.
- No plan configuration was saved and no trial was activated. No application source or test was changed.

## 40. Plan deactivation versus in-flight paid checkout trace — 2026-12-31 (analysis-only)

### AUD-PA-040 — Deactivating a plan can block settlement of an already-created, subsequently captured subscription payment
**Severity: P1 — a customer can be charged by the gateway while plan activation is rejected; source-confirmed lifecycle race.**

- PricingManager's plan-card confirmation says deactivation hides a plan from new signups while retaining it for existing subscription records. The Platform Admin deactivation route calls plansService.deletePlan, which only sets is_active=false in the plan catalog.
- backend/modules/platform/payment.controller.js::createSubscriptionOrder validates that a plan is active, calculates price and persists an immutable payment_orders metadata snapshot containing planSlug and the selected pricing/entitlement inputs.
- If the Platform Admin deactivates that plan after the order is created but before the tenant's payment is captured/verified, backend/modules/platform/payment.controller.js::verifySubscription reloads only active plans via plansService.getPlans() and rejects the captured order when the snapshot plan is no longer present/active. This check occurs after gateway payment verification confirms the payment is captured.
- The Razorpay webhook delegates settlement to verifySubscription. The captured payment can therefore remain unsettled at the application layer while the plan is inactive; the webhook records failure/retry rather than activating the tenant from the already validated immutable order snapshot. Reactivating the plan may allow a later retry, but that is not guaranteed to happen and does not honor the stated deactivation behavior.
- Required later action: separate “available for new checkout” from “valid for settlement of an already-created order.” Keep the active-plan check at order creation, but settle an existing order from its validated immutable snapshot and captured payment ledger, with current storage/entitlement safety checks. Alternatively, prevent deactivation while any created payment order references the plan. Add an integration test that creates an order, deactivates the plan, captures payment, and proves either safe settlement or an explicit pre-deactivation block.
- Existing payment verification unit tests cover signature and gateway payload matching; the inspected Platform plan transaction tests cover catalog transaction reuse. No test found for plan deactivation racing with a pending subscription order or webhook settlement.
- This finding is distinct from AUD-PA-036 (plan slug identity drift) and AUD-PA-038 (Free baseline plan invariants). It concerns a pending payment-order snapshot becoming un-settleable after a catalog deactivation.

### Evidence and verification boundary
- Inspected frontend/src/pages/admin/PricingManager.jsx::PlansTab, backend/modules/platform/plans.service.js::deletePlan, backend/modules/platform/plans.routes.js plan deactivation route and backend/modules/platform/payment.controller.js::createSubscriptionOrder / verifySubscription.
- No plan was deactivated, no payment order was created, no gateway was contacted and no payment was captured. No application source or test was changed.

## 41. Subscription order entitlement snapshot consistency trace — 2026-12-31 (analysis-only)

### AUD-PA-041 — Pending subscription orders do not snapshot included modules, so later plan edits change paid entitlements at settlement
**Severity: P2 — a catalog edit between order creation and payment settlement can change the modules granted for the captured price; source-confirmed.**

- createSubscriptionOrder persists an immutable order metadata snapshot with planSlug, selectedAddons, billing term, employee count, retention selection and calculated price. It does not persist the plan's included_modules or a complete entitlement snapshot.
- verifySubscription reloads the current active plan from plansService.getPlans() and constructs the tenant module set from the current plan.included_modules plus the order's earlier selectedAddons. It does not compare the current included_modules/addon_modules to the configuration that was used when the order was priced.
- If Platform Admin edits a plan's included_modules while a payment order is pending, a later captured payment can activate a different module set than the customer saw when the order was created. Removing an included module can withhold an expected entitlement; adding one can grant an unpriced entitlement. A removed add-on can still be included from the persisted selectedAddons list because settlement does not revalidate it against the current catalog.
- This is separate from AUD-PA-040: even if the plan remains active and settlement succeeds, the entitlements may drift from the immutable price/selection the customer accepted.
- Required later action: snapshot the complete entitlement contract at order creation (included modules, selected add-ons, entitlement version and any relevant capability flags) and settle exclusively from that validated snapshot; or block plan entitlement edits while pending orders exist. Add tests that mutate included/add-on module lists between order creation and captured-payment settlement and assert deterministic snapshot-consistent entitlements.
- The inspected payment verification tests focus on gateway signature/order identity; no test was found for a plan catalog entitlement edit between createSubscriptionOrder and verifySubscription.

### Evidence and verification boundary
- Inspected backend/modules/platform/payment.controller.js::createSubscriptionOrder and verifySubscription, frontend/src/pages/admin/PricingManager.jsx::PlanModal and backend/modules/platform/plans.service.js::savePlan.
- No plan was edited, no order was created and no payment was settled. No application source or test was changed.

## 42. Tenant custom module price zero-value semantics trace — 2026-12-31 (analysis-only)

### AUD-PA-042 — A valid zero custom module price is silently replaced by the standard price in the Platform Admin billing preview
**Severity: P3 — the displayed estimate is wrong for an explicit zero override; source-confirmed preview defect.**

- The Platform Admin BillingConfigTab custom-price input has min=0 and submits customPricePaise as a number. backend/modules/platform/tenantPricingValidation.js accepts any non-negative safe integer, including 0, and persists it as custom_price_paise.
- backend/modules/platform/subscriptionCalculator.js selects a custom price with `mod.custom_price_paise || standard.price`. Because JavaScript treats numeric zero as falsy, a stored custom price of 0 falls back to the standard module price rather than a zero-price override.
- The UI can therefore save and display a custom price of zero while the server-side preview/current billing calculation shows the standard module price. The inspected renewal invoice path uses the immutable checkout snapshot rather than this calculator, so this finding is limited to the preview path; AUD-PA-043 separately records that tenant-specific edits do not update that renewal snapshot.
- Required later action: distinguish “no custom override” (null/undefined) from an explicit zero by using a nullish check; keep validation semantics aligned and add calculator/API tests for null, zero and positive custom prices, asserting that the displayed preview uses the intended amount.
- Existing backend/test/tenant-pricing-validation.test.js verifies that custom prices are non-negative and accepts positive/null examples; backend/test/subscription-calculator.test.js does not cover a zero custom price.
- This finding is distinct from AUD-PA-017/019 (module capability and entitlement controls) and AUD-PLAN-001 (catalog concurrent update race).

### Evidence and verification boundary
- Inspected frontend/src/pages/platform/BillingConfigTab.jsx, backend/modules/platform/tenantPricingValidation.js, backend/modules/platform/subscriptionCalculator.js, backend/test/tenant-pricing-validation.test.js and backend/test/subscription-calculator.test.js.
- No tenant billing configuration was changed, no preview or invoice was generated and no payment was processed. No application source or test was changed.

## 43. Tenant-specific pricing edits versus renewal invoice calculation trace — 2026-12-31 (analysis-only)

### AUD-PA-043 — Platform Admin tenant billing edits do not update the immutable snapshot used by the renewal invoice cron
**Severity: P1 — the UI can report saved billing changes while the next actual renewal invoice continues using the old checkout price; source-confirmed.**

- The Client Detail BillingConfigTab exposes tenant-specific base price, discounts, bundle rules, module activation and custom module prices, and labels the action “Apply Billing Changes”. Its UI states that final invoices use the tenant's verified billing data.
- backend/modules/platform/subscription.controller.js::updateTenantPricing writes the submitted pricing fields to tenant_pricing_configs and updates tenant_modules. It does not update or replace the embedded __renewalSnapshot stored in discount_module_pct by successful checkout, and does not create a new approved billing snapshot/version.
- backend/modules/platform/billing.service.js::generateMonthlyInvoices calls getRenewalContext and, when a valid __renewalSnapshot exists for the tenant's current plan, calculates the renewal invoice exclusively with calculateMonthlyRenewalFromSnapshot. The edited base_price_paise, discount_base_pct, discount_bundle_pct and custom_price_paise values are not consulted in that branch. If the snapshot is absent/invalid, the fallback reads the latest captured payment-order snapshot, not the just-edited tenant pricing configuration.
- Consequently, Platform Admin can save a changed tenant price/discount and the UI preview can show the new amount, while the next monthly renewal invoice still uses the old captured checkout snapshot. The operation gives a success response and audit event but does not change the billing basis used by the renewal cron.
- This conflicts with the purpose of the tenant-specific billing controls and the owner-approved evidence-based manual billing reconciliation policy (GAP-0079): a verified manual pricing correction needs to become the authoritative versioned snapshot used by subsequent invoice generation.
- Required later action: make pricing edits an explicit versioned billing-reconciliation operation that records supporting evidence/approval and atomically updates the authoritative renewal snapshot used by the invoice cron, or clearly label these controls as preview-only and prevent a false “Apply Billing Changes” success. Add an integration test that settles a checkout, changes tenant pricing as Platform Admin, runs renewal invoice generation in a disposable Central database, and asserts the invoice uses the approved new snapshot.
- Existing billing renewal tests cover snapshot math and invoice generation from captured snapshots, but the inspected tests do not connect Platform Admin pricing edits to the next generated invoice. This is distinct from AUD-PA-042's zero-value custom price calculation bug in the preview path.

### Evidence and verification boundary
- Inspected frontend/src/pages/platform/BillingConfigTab.jsx, backend/modules/platform/subscription.controller.js::updateTenantPricing, backend/modules/platform/plans.service.js::saveSelectionToTenantConfig and backend/modules/platform/billing.service.js::generateMonthlyInvoices.
- No tenant pricing was changed, no renewal cron was run and no invoice was generated. No application source or test was changed.

## 44. Legacy tenant billing-config initialization trace — 2026-12-31 (analysis-only)

### AUD-PA-044 — BillingConfigTab cannot initialize pricing for a tenant with no tenant_pricing_configs row
**Severity: P2 — the Platform Admin reconciliation UI is blocked for legacy/incomplete tenant billing records; source-confirmed conditional gap.**

- backend/modules/platform/subscription.controller.js::getTenantPricing returns HTTP 404 when tenant_pricing_configs.findUnique returns null; it does not provide a safe default draft or an explicit “unconfigured” response.
- frontend/src/pages/platform/BillingConfigTab.jsx waits for billingData.config before rendering the editor. If billingQuery errors, it renders only an error message and Retry control; there is no UI path to submit an initial configuration.
- The mutation endpoint updateTenantPricing can upsert/create tenant_pricing_configs, but the UI cannot reach that mutation for a tenant whose GET request returned 404 because localConfig is never initialized and the Save button is not rendered.
- This leaves a dead end for a tenant that predates pricing snapshot creation or has an incomplete billing configuration. The owner-approved GAP-0079 workflow explicitly requires evidence-based manual reconciliation of historical plan/pricing/add-on/employee-count records and a verified pricing snapshot; such a tenant cannot be reconciled through the current Platform Admin screen unless a pricing row already exists.
- Required later action: return an explicit unconfigured state with tenant identity and safe defaults that require Finance/authorized approval, or add a dedicated initialize/reconcile flow that creates a versioned verified snapshot with supporting evidence. Do not silently apply generic defaults to an existing paid customer. Add UI/API tests for no row, legacy row, initialized row and approval/evidence capture.
- Existing tenant-pricing validation tests cover payload shape and numeric bounds, but no reviewed UI test proves the BillingConfigTab can initialize a tenant without an existing config row.
- This finding is distinct from AUD-PA-043 (saved edits do not update the renewal snapshot used by invoice generation) and AUD-PA-042 (zero custom price is misinterpreted in preview calculation).

### Evidence and verification boundary
- Inspected backend/modules/platform/subscription.controller.js::getTenantPricing / updateTenantPricing and frontend/src/pages/platform/BillingConfigTab.jsx query, error and save states; compared with the owner-approved GAP-0079 reconciliation requirement.
- No tenant pricing row was queried or changed in a live environment. No reconciliation or invoice was performed. No application source or test was changed.

## 45. Tenant module override persistence across subscription settlement trace — 2026-12-31 (analysis-only)

### AUD-PA-045 — Platform Admin tenant-module overrides are overwritten by the next subscription settlement
**Severity: P2 — manually approved tenant entitlements can silently revert during renewal/payment settlement; source-confirmed state-transition mismatch.**

- BillingConfigTab exposes per-tenant module enable/disable and custom-price controls. backend/modules/platform/subscription.controller.js::updateTenantPricing persists these changes to tenant_modules and records tenant.modules.updated in the Platform Admin audit log.
- backend/modules/platform/payment.controller.js::verifySubscription does not reconcile the persisted tenant-specific module overrides. It rebuilds the module list from the current plan.included_modules plus the order snapshot.selectedAddons, upserts those modules as active, then sets every other tenant_modules row inactive.
- A module manually enabled for a tenant but not included in the plan/add-ons is therefore disabled after successful subscription settlement. Conversely, a module manually disabled by Platform Admin but included in the plan is re-enabled. The saved Platform Admin state is not preserved through the next successful checkout/renewal.
- This creates a mismatch between the explicit tenant-level module management UI and the subscription settlement behavior. It can revoke an intended custom entitlement or reactivate a module an administrator intentionally disabled, without a corresponding Platform Admin action or warning.
- Required later action: define precedence between plan entitlements and tenant-specific overrides. Persist overrides as explicit allow/deny records with a versioned effective-entitlement snapshot, and apply that policy during settlement rather than replacing all tenant_modules from catalog defaults. Add integration tests for manually enabled add-ons, manually disabled included modules and renewal settlement.
- Existing payment tests verify gateway settlement and the inspected module capability tests verify catalog capabilities; no test was found proving that tenant-specific module overrides survive payment settlement.
- This finding is distinct from AUD-PA-019 (always-on/free-plan modules can be disabled through current controls) and AUD-PA-043 (tenant pricing edits do not update the renewal pricing snapshot). AUD-PA-045 concerns the subsequent settlement overwriting the module state itself.

### Evidence and verification boundary
- Inspected frontend/src/pages/platform/BillingConfigTab.jsx, backend/modules/platform/subscription.controller.js::updateTenantPricing, backend/modules/platform/payment.controller.js::verifySubscription and the tenant_modules updateMany settlement logic.
- No module entitlement was changed, no subscription was settled and no tenant access was modified. No application source or test was changed.

## 46. Tenant billing-preview workforce basis trace — 2026-12-31 (analysis-only)

### AUD-PA-047 — Platform Admin billing preview uses max_employees as live workforce for per-employee add-ons
**Severity: P2 — estimated monthly pricing can materially diverge from checkout pricing; source-confirmed data-basis mismatch.**

- backend/modules/platform/subscription.controller.js::getTenantPricing sets employeeCount = tenant.max_employees || 0 and passes that value to calculateSubscription for the currentBillingPreview returned to BillingConfigTab.
- The tenant max_employees field is a capacity/legacy limit, not a live workforce count. Registration and Free/Trial entitlement paths can set it to a large unlimited sentinel (999999), while the Platform Admin BillingConfigTab itself labels the preview basis as the Central employee seat limit.
- Per-employee module pricing is real: backend/modules/platform/modulePricing.js defines payroll, compliance and fieldforce as per_employee. By contrast, backend/modules/platform/payment.controller.js::createSubscriptionOrder explicitly counts active, non-deleted employees from the Operational employees table and passes that live headcount to plansService.calculatePrice.
- The Platform Admin “Estimated Monthly Invoice” can therefore use 0, a stale cap, or an unlimited sentinel rather than the same active workforce count used for checkout. For a per-employee add-on, this can produce a materially misleading estimate and make an administrator approve pricing on the wrong basis.
- Required later action: use a verified live active-employee count for the preview, or show separate explicit quantities and calculate with the same pricing basis as checkout. Never substitute max_employees for headcount. Add tests with unlimited sentinel, stale cap and live headcount values and assert parity between Platform Admin preview and checkout calculation.
- Existing pricing preview tests validate arithmetic and input bounds; the inspected route does not query the Operational employee count, and no test proves preview/checkout workforce-basis parity.
- This finding is distinct from AUD-PA-026 (dashboard analytics population mismatch), AUD-PA-042 (zero custom price fallback) and AUD-PA-043 (tenant pricing edits do not update the renewal snapshot).

### Evidence and verification boundary
- Inspected backend/modules/platform/subscription.controller.js::getTenantPricing, backend/modules/platform/payment.controller.js::createSubscriptionOrder, backend/modules/platform/modulePricing.js, frontend/src/pages/platform/BillingConfigTab.jsx and the tenant registration/trial capacity writes.
- No tenant employee data was queried, no billing preview was generated and no checkout was created. No application source or test was changed.

## 47. Manual activation storage-tier versus plan-policy trace — 2026-12-31 (analysis-only)

### AUD-PA-048 — Manual tenant activation accepts shared storage for a paid plan, bypassing the paid storage gate
**Severity: P2 — Platform Admin can reactivate a paid tenant on a storage tier that the paid checkout guard rejects; source-confirmed policy inconsistency.**

- Owner-approved GAP-0004 requires Free/Trial tenants to use shared database/schema, Standard Paid tenants to use separate schemas in the PostgreSQL cluster, and Enterprise/Premium tenants to use dedicated databases.
- backend/modules/platform/tenantActivationPolicy.js::assertManualTenantActivationAllowed validates storage readiness and membership in the broad ALLOWED_STORAGE_TIERS set, which includes shared, dedicated_schema and dedicated_database. It does not inspect tenant.plan or enforce a plan-to-storage-tier mapping.
- backend/modules/platform/admin.routes.js::POST /tenants/:id/activate selects the tenant plan and storage tier, calls assertManualTenantActivationAllowed, then resolves the storage target and activates the tenant. It does not call paidStorageGuard.isPaidStorageReady for paid tenants.
- The paid checkout path does enforce isPaidStorageReady, which rejects shared storage for paid plans. The manual activation policy therefore permits a state that the paid subscription path explicitly refuses. A suspended tenant with plan set to a paid slug, storage_tier='shared', storage_status='ready' and setup complete passes the current activation policy and can be reactivated on shared storage.
- Existing backend/test/tenant-activation-policy.test.js uses a shared-storage fixture and asserts that it is activatable without supplying or testing the tenant plan. This test encodes the broad tier allowance but does not cover the owner-approved plan/tier matrix.
- Required later action: make activation policy plan-aware and reuse the same plan/storage-tier compatibility function as paid checkout. Free/Trial may use shared; Standard Paid must use dedicated_schema; Enterprise/Premium must use dedicated_database (with the approved customer-owned database exceptions). Add tests for every plan/tier pair and ensure the UI disables activation when the tier is incompatible.
- This finding is distinct from AUD-PA-031 (activation control visibility for otherwise ineligible suspended tenants) and AUD-PA-007 (automated paid-tier migration/cutover remains incomplete). AUD-PA-048 is a server-side policy bypass if an incompatible paid/shared state is present.

### Evidence and verification boundary
- Inspected backend/modules/platform/tenantActivationPolicy.js, backend/modules/platform/admin.routes.js::POST /tenants/:id/activate, backend/modules/platform/paidStorageGuard.js and backend/test/tenant-activation-policy.test.js; compared the behavior with the owner-approved GAP-0004 storage matrix.
- No tenant was activated, no storage target was connected and no production data was changed. No application source or test was changed.

## 48. Paid checkout plan/storage-tier matrix trace — 2026-12-31 (analysis-only)

### AUD-PA-049 — Paid storage guard allows the Enterprise plan on dedicated-schema storage
**Severity: P2 — the checkout guard does not fully enforce the owner-approved tenant isolation tier for Enterprise; source-confirmed policy mismatch.**

- Owner-approved GAP-0004 requires Standard Paid tenants to use separate schemas and Enterprise/Premium tenants to use dedicated databases.
- backend/modules/platform/paidStorageGuard.js::isPaidStorageReady checks dedicated_schema first and returns true for any planSlug when db_mode is cloud and schema_name matches the derived tenant schema. The function does not exclude planSlug='enterprise' from this branch.
- The dedicated_database branch checks planSlug === 'enterprise' for managed cloud, but that condition is reached only when storage_tier is dedicated_database. An Enterprise tenant on a valid dedicated_schema therefore passes the paid checkout and settlement storage guard instead of being rejected/migrated to dedicated_database.
- The existing backend/test/paid-subscription-storage-gate.test.js is a source-order assertion that the guard runs before gateway order creation and before activation. It does not test the plan-by-tier matrix, so it cannot catch Enterprise/dedicated_schema acceptance.
- Required later action: encode the plan-to-storage-tier matrix explicitly before the generic tier branches: Free/Trial shared; Standard Paid dedicated_schema; Enterprise/Premium dedicated_database; retain approved customer-owned PostgreSQL exceptions. Add unit tests for every plan/tier combination, including Enterprise on dedicated_schema and Standard on dedicated_database.
- This finding is distinct from AUD-PA-048, which concerns the manual activation endpoint bypassing the plan-aware storage matrix entirely. AUD-PA-049 is a defect in the paid checkout/settlement guard itself.

### Evidence and verification boundary
- Inspected backend/modules/platform/paidStorageGuard.js and backend/test/paid-subscription-storage-gate.test.js; compared the accepted branches with the owner-approved GAP-0004 storage-isolation matrix.
- No checkout was created, no payment gateway was contacted and no tenant storage tier was changed. No application source or test was changed.

## 49. Manual reactivation versus unpaid-invoice suspension trace — 2026-12-31 (analysis-only)

### AUD-PA-050 — Platform Admin can manually reactivate a tenant suspended for unpaid invoices without clearing the debt
**Severity: P2 — manual activation can bypass the automated billing-suspension control; source-confirmed financial-control gap.**

- backend/modules/platform/billing.service.js::checkOverdueInvoices suspends active tenants when an unpaid invoice is past due and stores a suspension_reason beginning “Automatic suspension due to unpaid invoice”.
- backend/modules/platform/admin.routes.js::POST /tenants/:id/activate calls assertManualTenantActivationAllowed, which checks tenant lifecycle/storage readiness but does not inspect suspension_reason or unpaid invoices. It then sets is_active=true and clears suspended_at/suspension_reason unconditionally.
- frontend/src/pages/admin/AdminClients.jsx exposes Activate as a direct mutation with no confirmation dialog, reason field or Finance approval step. This means a Platform Admin can reverse an automatic non-payment suspension without verifying payment or reconciling the outstanding invoice.
- The normal invoice payment path already has a deliberate reactivation rule in payment.controller.js::verifyPayment: it reactivates only when a paid renewal invoice corresponds to a billing-originated suspension. The manual activation route bypasses that payment-based condition.
- Required later action: distinguish billing-originated suspensions from operational/security suspensions. For billing-originated suspensions, require a verified paid invoice or an explicit Finance-authorized override with evidence, reason and immutable audit event; do not clear the suspension marker before the control is satisfied. Add tests for unpaid, paid, non-billing and approved-override cases.
- Existing tenant-activation-policy tests cover storage readiness and provisioning leases only. They do not cover unpaid invoices or suspension-reason policy.
- This finding is distinct from AUD-PA-035 (automatic suspension/reactivation events missing from the central audit timeline) and AUD-PA-048 (plan/storage-tier compatibility missing from manual activation). AUD-PA-050 concerns bypass of the billing hold itself.

### Evidence and verification boundary
- Inspected backend/modules/platform/billing.service.js::checkOverdueInvoices, backend/modules/platform/admin.routes.js::POST /tenants/:id/activate, backend/modules/platform/tenantActivationPolicy.js, backend/modules/platform/payment.controller.js::verifyPayment and frontend/src/pages/admin/AdminClients.jsx.
- No tenant was activated or suspended, no invoice was paid and no billing state was changed. No application source or test was changed.

## 50. Platform SMTP SSRF literal-IP validation trace — 2026-12-31 (analysis-only)

### AUD-SEC-012 — SMTP destination guard can be bypassed with a literal private/reserved IP address
**Severity: P2 — Platform Admin SMTP test/notification transport can be directed at internal IPs despite the DNS lookup guard; source-confirmed validation gap.**

- backend/modules/platform/smtpTransportOptions.js::validateSmtpDestination validates host syntax and port allowlist but does not call net.isIP/isBlockedAddress for a literal IP supplied as the host.
- The shared transport passes createGuardedLookup as Nodemailer's lookup callback. That callback blocks private/reserved addresses only when DNS lookup is invoked. Node's TCP connection path connects directly to an IP literal and does not need to invoke DNS lookup, so a configured destination such as 127.0.0.1, ::1 or a private address can bypass the DNS-level address filter on an allowed SMTP port.
- Platform Admin SMTP test and configured email transports use buildSmtpTransportOptions. The test suite verifies hostname validation, port allowlisting and DNS-level blocking behavior, but does not test literal private/reserved IPv4/IPv6 hosts.
- This weakens the stated deployment-level SSRF protection. A compromised or malicious Platform Admin configuration can cause the server to attempt connections to internal addresses on allowed SMTP ports, even though SMTP_ALLOW_PRIVATE_NETWORKS is not enabled.
- Required later action: reject literal IPs in validateSmtpDestination unless an explicit, separately controlled private-network policy allows them; when allowed, apply isBlockedAddress directly to the literal before constructing the transport. Add tests for loopback, link-local, RFC1918, CGNAT, IPv6 loopback/ULA, public IPv4 and explicitly approved private SMTP endpoints.
- This finding is distinct from the DNS rebinding protection already present in createGuardedLookup; it concerns the path where a literal IP bypasses that lookup entirely.

### Evidence and verification boundary
- Inspected backend/modules/platform/smtpTransportOptions.js, backend/modules/platform/admin.routes.js SMTP test wiring, backend/shared/utils/emailService.js transport wiring and backend/test/platform-smtp-transport.test.js / backend/test/smtp-transport-wiring.test.js.
- No SMTP connection was attempted, no internal host was contacted and no email was sent. No application source or test was changed.

## 51. SMTP STARTTLS downgrade/fallback trace — 2026-12-31 (analysis-only)

### AUD-SEC-013 — SMTP STARTTLS is opportunistic rather than required when implicit TLS is disabled
**Severity: P2 — SMTP credentials and message content may be sent without transport encryption to a server that does not offer STARTTLS; source-confirmed configuration gap.**

- backend/modules/platform/smtpTransportOptions.js::buildSmtpTransportOptions sets secure from the admin's boolean setting and sets tls.rejectUnauthorized=true, but it does not set Nodemailer's requireTLS option.
- For the supported STARTTLS mode (secure=false, commonly port 587), certificate verification applies only if TLS is negotiated. Without requireTLS=true, a server that does not advertise STARTTLS can be used without an encrypted SMTP session, allowing SMTP authentication and message content to travel in cleartext.
- backend/test/platform-smtp-transport.test.js explicitly accepts secure=false but asserts only certificate verification defaults; it does not assert that STARTTLS is mandatory. The shared transport wiring test likewise checks only that rejectUnauthorized is not disabled.
- Required later action: enforce TLS for all non-private SMTP transports by requiring STARTTLS when secure=false, while retaining implicit TLS for secure=true. If a deliberately private plaintext relay is required, make it a separately named, explicit deployment exception rather than an ordinary customer SMTP setting. Add tests proving a server without STARTTLS fails closed.
- This finding is distinct from AUD-SEC-012 (literal private IP bypass of DNS SSRF checks); it concerns transport confidentiality after destination validation.

### Evidence and verification boundary
- Inspected backend/modules/platform/smtpTransportOptions.js and backend/test/platform-smtp-transport.test.js / backend/test/smtp-transport-wiring.test.js.
- No SMTP connection was attempted and no credentials or messages were transmitted. No application source or test was changed.

## 52. Custom-domain plan eligibility UI/API trace — 2026-12-31 (analysis-only)

### AUD-DNS-003 — Custom-domain mapping modal offers Free/Trial tenants despite the page's Starter+ eligibility rule
**Severity: P3 — Platform Admin can create a domain mapping for a plan that the product UI describes as ineligible; source-confirmed eligibility inconsistency.**

- frontend/src/pages/admin/AdminDomains.jsx labels the “Eligible” population as Starter+ and excludes plan='free' and plan='trial' from the withoutDomain count.
- The same page's “Map custom domain” modal populates its company selector from allTenants.filter(t => !t.customDomain), without excluding Free/Trial tenants. A Platform Admin can therefore select a Free or Trial tenant and submit a custom-domain mapping.
- backend/modules/platform/admin.routes.js::PUT /tenants/:id accepts a valid customDomain without checking the tenant plan, so there is no server-side guard to reject the mapping.
- The public marketing feature inventory also describes custom domains as Starter plan+; the UI's summary/eligibility copy and actual modal/API behavior are inconsistent.
- Required later action: centralize custom-domain entitlement eligibility in a server-side plan capability check and use it both for the modal options and the mapping endpoint. Add tests for Free, Trial, Starter, Pro and Enterprise plans, including plan downgrade behavior for an already verified custom domain.
- This finding is distinct from AUD-DNS-001 (SSL lifecycle gap) and AUD-DNS-002 (custom-domain alias readiness bypass); it concerns plan eligibility only.

### Evidence and verification boundary
- Inspected frontend/src/pages/admin/AdminDomains.jsx mapping modal and eligibility count, backend/modules/platform/admin.routes.js::PUT /tenants/:id and the public feature description in frontend/src/pages/admin/AdminMarketing.jsx.
- No tenant domain was mapped or changed and no DNS provider was contacted. No application source or test was changed.

## 53. Custom-domain removal and provider-record cleanup trace — 2026-12-31 (analysis-only)

### AUD-DNS-004 — Removing a Cloudflare-managed custom-domain mapping clears Central state but leaves provider DNS records in place
**Severity: P2 — the platform loses ownership tracking while the external CNAME/TXT records remain active; source-confirmed lifecycle gap.**

- AdminDomains removes a custom domain by calling adminApi.updateTenant(id, { customDomain: null }). The backend PUT /tenants/:id clears custom_domain and resets Central DNS/SSL status fields.
- The removal path does not call Cloudflare, does not delete the TXT ownership challenge or CNAME record, and does not persist a cleanup-pending state. cloudflareDns.service exposes provisioning/upsert behavior but no corresponding record-deletion workflow.
- For domains provisioned through the HRMS-managed Cloudflare integration, the external records therefore remain after the Central mapping is removed. The platform no longer has the mapped domain/provider state needed to show the customer what records remain or safely reconcile a later remap.
- This can leave the customer's hostname pointing to HRMS after the tenant mapping is removed, resulting in a stale route/404 and confusing DNS ownership state. If the domain is later remapped, old records must be reconciled rather than assumed absent. Customer-managed DNS is different: HRMS cannot delete customer-owned records and must provide explicit instructions instead.
- Required later action: add a provider-aware unmap workflow. For HRMS-managed Cloudflare, delete only the exact records previously created and verified as owned by the tenant, then clear Central mapping after confirmed cleanup or retain a visible cleanup-pending state. For customer-managed DNS, show precise customer cleanup instructions and preserve an auditable acknowledgement. Add tests for successful delete, provider failure, stale records and remap.
- This finding is distinct from AUD-PA-015 (provider side effects can diverge from Central state during provisioning) and AUD-DNS-001 (certificate/SSL lifecycle is incomplete). AUD-DNS-004 concerns the reverse/unmap lifecycle specifically.

### Evidence and verification boundary
- Inspected frontend/src/pages/admin/AdminDomains.jsx::removeM, backend/modules/platform/admin.routes.js::PUT /tenants/:id and backend/modules/platform/cloudflareDns.service.js.
- No domain mapping was removed, no Cloudflare API was called and no DNS record was created or deleted. No application source or test was changed.

## 54. Platform Admin source-analysis completion checkpoint — 2026-12-31

- **Source-analysis scope reviewed:** Platform Admin React pages and API helpers; Platform/Admin/Brand/Plans/Subscription routes; tenant lifecycle, provisioning recovery, identity mapping, billing/plan, backup retention, DNS/SSL, document review, audit-log, SMTP and platform-settings services; relevant Central schema/migrations, tests and CI workflows.
- **Additional findings recorded in this continuation:** 23 distinct source-confirmed findings (3 P1, 16 P2, 4 P3), IDs AUD-PA-034 through AUD-PA-050 (excluding unused AUD-PA-046), AUD-DNS-002 through AUD-DNS-004 and AUD-SEC-010 through AUD-SEC-013. Existing findings were cross-checked to avoid duplicate records; AUD-PA-051 was removed as a duplicate of AUD-PA-016.
- **Analysis boundary:** source-level Platform Admin analysis is complete for the inspected repository scope. This is not a release-readiness approval: browser/API end-to-end acceptance, production bootstrap, actual backup restore, customer-owned database connectivity, live Cloudflare/DNS/TLS lifecycle, external-provider behavior and production deployment evidence remain unverified or blocked as recorded above.
- **CI checkpoint:** at head `6ffcec03568d250044b0ba130c01724dea22e5e0`, Frontend Build and Tenant Migration PostgreSQL Integration passed; Backend Tests failed with the two existing failures listed under AUD-DOC-003. No test was disabled or weakened.
- **Change boundary:** this continuation changed only this audit document. No application source, test, schema, migration, workflow, production infrastructure, live database, tenant data, DNS/SSL, payment provider or backup artifact was changed or accessed.
- No HRMS module audit was started. The next work remains within Platform Admin until the owner reviews the findings and separately authorizes remediation/acceptance steps.


### AUD-DB-012 — source correction recorded (Batch 218)

- Corrected the migration runner to prefer the documented `CENTRAL_DATABASE_DIRECT_URL`; the legacy `CENTRAL_DIRECT_URL` and `CENTRAL_DATABASE_URL` fallbacks remain for compatibility.
- Replaced the shared `MIGRATION_SCHEMA` setting with `CENTRAL_MIGRATION_SCHEMA` (Central defaults to `public`) and `OPERATIONAL_MIGRATION_SCHEMA` (required for Operational). The command-line `--schema` is now a target-invocation override.
- Added regression-test source assertions and documented both variables in `backend/.env.example`. Source correction commits: `77bf7e0f3345b934d8640f32ed4c6f5458886692`, `5e3314cd726e27c090fa931d7460bdd0cf25f27e`, `deaf2c4678a8bacbc2f1e48adb884bad4a6f249c`.
- **Verification pending:** tests were not executed; no disposable PostgreSQL endpoint/credentials or local PostgreSQL/Docker runtime are available in this execution environment. The source-level regression assertions are present, but runtime and Railway release-path acceptance remain open. No environment values were read or changed.


## Batch 219 — GAP-0003 code correction and disposable PostgreSQL acceptance (2026-12-31)

**Verified code head:** `0159edb256f50bb0e12a85ce08b50f813f0ac4d6`

### Existing findings corrected in source

- **AUD-INSTALL-002 — Railway clean-install baseline ordering:** the canonical release command now runs Central bootstrap from `prisma/central_schema.sql` and Operational bootstrap from a PostgreSQL baseline generated from the current Prisma schema, then applies the ordered Central (22) and Operational (15) manifests. The baseline DDL is transactionally applied; Operational baseline DDL uses the target schema's transaction-scoped `search_path`.
- **AUD-DB-012 — migration URL/schema contract:** the runner consumes `CENTRAL_DATABASE_DIRECT_URL` first and separates `CENTRAL_MIGRATION_SCHEMA` from `OPERATIONAL_MIGRATION_SCHEMA`. Central is fixed to `public`; Operational requires an explicit schema. Production requires dedicated direct migration URLs and verifies that direct/runtime URLs refer to the same database name before database work.
- **Baseline/adoption safety:** the schema fingerprint now covers table/column/default definitions, constraints, indexes, views/materialized views, partitions, RLS flags/policies, triggers, routines, table/column/sequence/routine ACLs, schema ACLs, default privileges, extensions, sequences and custom types. Populated schemas are never auto-adopted. The explicit adoption path requires the reviewed fingerprint and migration version; baseline ledgers are checked for missing/unknown entries, checksum drift and non-contiguous order.
- **Runner mutation safety:** an unbaselined schema is rejected before the migration runner creates baseline/ledger metadata. Atomic baseline failure rolls back its DDL. Failed migration DDL and ledger insertion roll back together.
- **Release target preflight:** manifest/environment validation and read-only Central tenant-tier preflight run before baseline/migration writes. Ready dedicated-database tenants are rejected in production until a separate per-target migration credential contract exists; the runner does not fall back to customer/runtime credentials. Shared and dedicated-schema managed targets use the Operational direct migration identity.
- `npm run migrate` now delegates to the guarded canonical `npm run migrate:release` sequence. No legacy MSSQL Prisma migration history is invoked.

### Exact-head disposable CI evidence

All four workflows passed on code head `0159edb256f50bb0e12a85ce08b50f813f0ac4d6`:

- Backend Tests — run `53004296183`: **1,165 passed, 0 failed, 1 skipped**.
- Frontend Build — run `53004296205`: success.
- Tenant PostgreSQL Baseline Generation — run `53004296240`: success.
- Tenant Migration PostgreSQL Integration — run `53004296350`: success.

Backend disposable PostgreSQL coverage includes Central/Operational clean bootstrap and repeat-run safety, a forced migration failure proving DDL/ledger rollback, successful migration replay skipping, populated-schema fingerprint mismatch refusal, and successful adoption of a fixture containing RLS, trigger/function, grants, sequence, view and custom type. The Central/Operational manifest/idempotency and Central RLS bootstrap/upgrade fixtures also passed.

### Remaining release boundary

- **AUD-DEPLOY-002 remains open:** dedicated-database/customer-managed targets do not yet have a separate per-target migration-credential contract; production preflight blocks those targets rather than using runtime credentials. Cross-target release atomicity/recovery and a production migration identity/role review remain separate release-governance work.
- Disposable CI is not production acceptance. No production/customer database, live infrastructure, deployment, DNS/SSL, provider, payment, customer-data or destructive operation was accessed or performed. PR #35 remains unmerged.
- No new GAP ID was created. GAP-0003 code correction is complete for the canonical Central and shared/dedicated-schema Operational baseline path; production rollout remains gated as above. GAP-0002 was not started in this batch.


## 31. Batch 220 — GAP-0002 Shift Swap same-company database integrity (2027-01-01)

- Corrected the source-confirmed Shift Swap cross-company reference weakness: shift_swap_requests.company_id is now part of the foreign keys to requester employee, target employee, requester shift and target shift.
- Added shifts @@unique([company_id, id]) and corresponding compound Prisma relations.
- Added the idempotent, fail-closed Operational migration 20270101000000_shift_swap_company_integrity.sql. It only adds missing named constraints; existing mismatched references prevent migration completion.
- Registered the migration and added static manifest assertions. The Operational manifest now contains 16 ordered migrations.
- This is a bounded referential-integrity correction, not an RLS/runtime-role implementation. GAP-0002 / Issue #18 remains P0/open until the 91-model ownership matrix, all data paths, Operational RLS, restricted runtime-role behavior and adversarial disposable PostgreSQL evidence are complete.
- Tests, Prisma validation/generation, build and CI were not run manually in this batch. No database, production/customer environment or live infrastructure was accessed.


## 32. Batch 221 — GAP-0002 Attendance regularization company ownership (2027-01-01)

- Corrected the scalar-only `regularization_requests.employee_id` ownership gap by adding a required `company_id` and a composite FK to `employees(company_id, id)`.
- The additive Operational migration derives existing company ownership only from the referenced employee; it fails closed for orphaned or inconsistent rows and does not rewrite employee references. It is compatible with clean-install baselines generated from the current Prisma schema.
- Updated Attendance service create/list/approve/reject paths and the notification lookup to constrain both the request company and the employee binding. Compare-and-set writes now include `company_id`.
- Added/updated static and PostgreSQL integration regression coverage and advanced the Operational manifest count to 17.
- Source commit: `26c5b8454bbf016a8337a8e03b582878f2ba0f48`; test follow-up: `95251f3cbef76d1d3aabee9ed9ba7742bcc30d39`.
- GAP-0002 / Issue #18 remains OPEN / P0. This is a bounded relational-integrity fix only; the full 91-model access-path matrix, Operational RLS, restricted runtime role and adversarial two-company database proof remain outstanding. No production/customer database, live migration or deployment was used.

- Follow-up commit `32b765155f95e1b8532cbd11ecd4009455978822` also scopes the regularization duplicate-pending lookup by `company_id` and updates its regression assertion.

- Final regression follow-up commit `029038cc98348b5c78dca61011ff34bf09faf45a` aligns the compare-and-set test with the company-bound lookup and asserts `company_id` in the approval write.


## 33. Batch 222 — GAP-0002 Leave Encashment company ownership (2027-01-01)

- Added `company_id` and composite FKs from leave encashments to `employees(company_id,id)` and `leave_types(company_id,id)`; added a composite payslip FK to `payslips(id,employee_id)` to prevent cross-employee payslip linkage.
- Added Operational migration `20270101010000_leave_encashment_company_integrity.sql` (manifest count 18). It backfills company ownership from the employee, rejects orphaned or cross-company leave-type references and orphaned/cross-employee payslip links, then enforces required ownership and indexes/constraints.
- Updated Payroll process, reprocess and delete operations to scope encashment reads/writes by company; retained explicit ownership checks and parent locks as defense in depth.
- Updated disposable PostgreSQL integration tests, Operational model ownership inventory and the 91-model verification matrix. The model is now classified as Direct company_id but remains NEEDS_RECHECK.
- Source commit: `89442bb149ed34ac820546c37347ce9881979c63`. GAP-0002 / Issue #18 remains OPEN / P0; RLS/runtime-role and full access-path proof remain outstanding. No production/customer DB, migration execution, deployment or manual workflow dispatch was performed.

- Batch 222 follow-up commit `a5bb820c17d84466c6055e08ea958b85efcf8840` reconciles the tenant-migration model manifest, physical Prisma relation manifest (81 Operational relations), scope snapshot, and compound-reference evidence. `regularization_requests` and `leave_encashments` are now classified as direct company-scoped models in the executable migration inventory; both remain NEEDS_RECHECK.

- Clean-baseline constraint-name alignment: Prisma relation `map` values now match the custom constraint names used by the Shift Swap, Regularization and Leave Encashment Operational migrations. This keeps clean-install baseline constraints and migration guards consistent and avoids duplicate FKs. Schema blob pins were refreshed; exact-head automated validation is still pending.

### Batch 224 — GAP-0002 TDS declaration company ownership correction (2027-01-01)

- Added mandatory `company_id` to `tds_declarations`, the composite Prisma relation/FK to `employees(company_id, id)`, and the additive Operational migration `20270101020000_tds_declaration_company_integrity.sql` (manifest count 20). Existing orphaned or cross-company employee references fail closed; company ownership is backfilled only from the referenced Employee.
- TDS self-service reads, existing-row lookup, update, return lookup and create now carry the authenticated `company_id` in addition to the validated active Employee. Added positive create/update unit assertions and a migration idempotency CI step.
- Reconciled tenant-migration model scope, Prisma relation and logical-reference manifests, model inventory tests and the 91-model matrix. TDS is Direct company_id / NEEDS_RECHECK. Matrix counts: 44 direct / 36 inherited / 11 unlinked; executable tenant model scope: 44 direct / 40 dependent / 1 keyed / 3 global-reference / 2 retained-shared / 1 root; Operational Prisma relation count: 84.
- Batch 223 regression follow-ups: Shift Swap's clean-baseline unique index guard now uses `CREATE UNIQUE INDEX IF NOT EXISTS`; attendance regularization and payroll bonus regression assertions were aligned with company-bound predicates; migration counts were corrected; the multi-hop leave-encashment fixture now includes `company_id`; the manual-accrual assertion uses the IST year to avoid UTC/IST year-boundary drift.
- Exact-head automatic CI is running/queued on `00dccf13b2f4eddbedc1f549a0d204a7586c8849`: Backend Tests #5638, Frontend Build #2557, Tenant PostgreSQL Baseline Generation #1463, Tenant Migration PostgreSQL Integration #4979. Do not claim success until all four complete on the exact final HEAD.
- GAP-0002 remains OPEN / P0. `tds_declarations` remains NEEDS_RECHECK, not VERIFIED. Operational RLS and runtime-role architecture remain unapproved; do not implement them. No production/customer database, migration execution, deployment or infrastructure action was performed.
- Next candidate: active `expense_claims` ownership boundary. Keep `fnf_settlements` dormant/unmounted unless a mounted caller is established. Continue GAP-0002 only; do not advance to GAP-0102.

### Batch 224 follow-up — clean-baseline index naming and CI checkpoint

- The TDS composite index now has an explicit Prisma `map: "tds_declarations_company_employee_idx"` matching the additive SQL migration. The model/relation manifest schema blob pins were refreshed; clean Prisma baselines and migration replay therefore use the same index name without creating an equivalent duplicate index.
- Latest code commit: `0e99d9dd8662e3048ab5b918742f5ef20ecfb6a4`; documentation/pin commit: `abcfa2cb1b4dfe7b2ed83d303630a4dc9edd9334`. Automatic exact-code-head CI was queued at last poll: Backend Tests #5642, Frontend Build #2561, Tenant Migration PostgreSQL Integration #4983, Tenant PostgreSQL Baseline Generation #1467. Older runs on code head `00dccf13b2f4eddbedc1f549a0d204a7586c8849` had Frontend Build and Baseline Generation pass, while Backend Tests and Tenant Migration Integration were still running; those are not final-head certification.
- Continue GAP-0002 only. The next active employee-owned scalar candidate is `expense_claims`; inspect its mounted reader/writer and payslip linkage before changing schema. `fnf_settlements` remains dormant/unmounted in the available source evidence. Do not implement RLS/runtime-role design without owner approval, and do not run production/customer migrations or deployments.

### Batch 224 route-inventory correction — FnF is active, not dormant

- Correction to the preceding note that called `fnf_settlements` dormant/unmounted: the current branch's `backend/modules/employees/employees.routes.js` mounts GET preview and POST finalize/approve/payment routes (lines 271–274) to `employees.exit.controller`, which calls `employees.exit.service`. The older Phase 72 disposition is superseded by this current route evidence.
- `fnf_settlements` is an active Employee Exit/Payroll data path. It is the next GAP-0002 ownership correction after TDS; bind the settlement's company and employee, its Exit to the same employee, and optional Payslip to the same employee. Update all mounted service paths, asset FnF recovery lookup, PostgreSQL integration fixtures, model/relation manifests and handover.
- `expense_claims` remains a later active candidate. Do not mark FnF dormant or skip it based on the older audit note. GAP-0002 remains OPEN/P0; no RLS/runtime-role architecture approval is inferred.

### Batch 225 — GAP-0002 active Employee Exit / FnF ownership correction (2027-01-01)

- Reconciled the active route tree: `employees.routes.js` mounts FnF preview, finalize, approve and payment endpoints to `employees.exit.controller` / `employees.exit.service`. The earlier Phase 72 dormant disposition is superseded.
- Added mandatory `company_id` to `fnf_settlements`; composite PostgreSQL/Prisma constraints bind (1) settlement company + employee to `employees(company_id,id)`, (2) settlement exit + employee to `employee_exits(id,employee_id)`, and (3) optional payslip + employee to `payslips(id,employee_id)`. Added mapped unique/index names and the additive migration `20270101023000_fnf_settlement_company_integrity.sql` (Operational manifest count 21). Migration fails closed for orphaned or cross-employee legacy references.
- Updated mounted Employee Exit service settlement lookup, create, approve and payment CAS predicates to include authenticated company; updated the asset FnF recovery lookup and the legacy lifecycle helper's settlement read/write paths. Existing separation-of-duties and state-transition rules remain intact.
- Reworked restricted-role PostgreSQL integration coverage: DB rejects cross-company employee/exit settlement and foreign-employee payslip linkage; same-company create → approve → pay remains exercised. Updated unit tests, asset recovery tests, migration manifest assertions and a CI double-apply idempotency step.
- Reconciled tenant migration model, schema-relation and multi-hop reference manifests. `fnf_settlements` is Direct company_id / NEEDS_RECHECK. Current 91-model matrix: 45 direct / 36 inherited / 10 unlinked; executable model-scope counts: 45 direct / 39 dependent / 1 keyed / 3 global-reference / 2 retained-shared / 1 root; Operational Prisma relation count: 87.
- Exact code commit `d51f683dc9f9fe38fd6525eea090c09606538bcf` has automatic CI queued at last poll: Backend Tests #5668, Frontend Build #2587, Tenant PostgreSQL Baseline Generation #1493, Tenant Migration PostgreSQL Integration #5009. No pass/fail conclusion yet. Earlier TDS Backend Tests failure was a compliance integration fixture missing the newly required `company_id`; the fixture now supplies the employee's Company B ID and is included in this exact-code-head CI.
- GAP-0002 remains OPEN / P0; no model is promoted to VERIFIED. Operational RLS/runtime-role architecture remains unapproved. No production/customer DB, migration execution, deployment or infrastructure action was performed.
- Next active scalar-only candidate after FnF is `expense_claims`; inspect all mounted service and receipt/reimbursement paths, including optional payslip pairing. Continue GAP-0002 only; do not switch to GAP-0102.

### Batch 226 — GAP-0002 Expense Claim company ownership correction (2027-01-01)

- Added mandatory `company_id` to `expense_claims`; composite PostgreSQL/Prisma FK binds (company_id, employee_id) to `employees(company_id,id)`, and optional (payslip_id, employee_id) to `payslips(id,employee_id)`. Added mapped indexes and additive migration `20270101030000_expense_claim_company_integrity.sql` (Operational manifest count 22). Existing orphaned/cross-company employee or cross-employee payslip references fail closed.
- Updated mounted expense list/detail/create/approve/reject/delete and receipt-ownership paths to include the authenticated company in database predicates. Claim item operations remain behind the company-validated parent claim.
- Added PostgreSQL integration assertions that direct cross-company claim inserts and foreign-employee payslip links are rejected; updated model/relation/reference manifests, inventory tests and 91-model matrix. `expense_claims` is Direct company_id / NEEDS_RECHECK. Current matrix: 46 direct / 36 inherited / 9 unlinked; executable scope counts: 46 direct / 38 dependent / 1 keyed / 3 global-reference / 2 retained-shared / 1 root; Operational Prisma relation count: 89.
- The prior Batch 225 exact-head CI had Frontend Build, Tenant PostgreSQL Baseline Generation and Tenant Migration PostgreSQL Integration pass; Backend Tests failed because the synthetic multi-hop fixture omitted new direct `company_id` columns on `fnf_settlements` and `expense_claims`. The fixture now supplies both columns and the correct company ID in commit `a7426714a23fd2857105ca36e5386ed0d9de3409`. A fresh exact-head CI result is not yet available; do not claim Backend Tests passed.
- GAP-0002 remains OPEN / P0; these models remain NEEDS_RECHECK, not VERIFIED. RLS/runtime-role architecture remains unapproved. No production/customer DB, migration execution, deployment or infrastructure action was performed.
- Next candidate is not selected yet: inspect the remaining unlinked employee-related models and prove their mounted call paths before changing them. Continue GAP-0002 only; do not switch to GAP-0102.

### Batch 226 verification checkpoint — exact code head passed

- Exact code commit `a7426714a23fd2857105ca36e5386ed0d9de3409` passed all four automatic workflows:
  - Backend Tests — run #5685, success.
  - Frontend Build — run #2604, success.
  - Tenant PostgreSQL Baseline Generation — run #1510, success.
  - Tenant Migration PostgreSQL Integration — run #5026, success.
- Backend Tests included the full Operational clean-install baseline/manifest verification, idempotency replay of the TDS, FnF and Expense Claim migrations, and the backend test suite. Tenant Migration PostgreSQL Integration passed with the direct company columns in the synthetic multi-hop fixtures.
- Documentation-only commits after `a7426714...` do not change the tested code. Do not treat this as production migration or deployment approval.

### Batch 226 — GAP-0002 Expense Claim company ownership correction (2027-01-01)

- Added mandatory `company_id` to `expense_claims`; Prisma/PostgreSQL composite FK binds (`company_id`, `employee_id`) to `employees(company_id,id)`. Optional (`payslip_id`, `employee_id`) is bound to `payslips(id,employee_id)`. Mapped names and supporting indexes are aligned.
- Added additive migration `20270101030000_expense_claim_company_integrity.sql`; it backfills from the employee, fails closed on orphaned or mismatched employee/payslip references, then enforces NOT NULL and composite FKs. Operational migration manifest now contains 23 migrations.
- Updated mounted Expense service list/detail/create/approve/reject/delete/receipt ownership paths to include authenticated company_id. HR-scoped lists now filter claims by company and visible employee IDs; claim create persists company_id; status transitions use conditional company-bound writes. Existing item-level claim ownership checks and receipt validation remain in place.
- Added restricted-role PostgreSQL integration assertions for cross-company Employee and foreign-employee Payslip rejection, while retaining existing same-company positive controls, receipt validation, employee visibility, claim-item substitution and approval/rejection checks. Migration manifest tests and CI double-apply idempotency step include the new migration.
- Updated tenant model-scope, Prisma relation and multi-hop reference manifests and the 91-model verification matrix. `expense_claims` remains NEEDS_RECHECK, not VERIFIED. Matrix: 47 direct / 35 inherited / 9 unlinked; executable scope manifest: 47 direct / 37 dependent / 1 keyed / 3 global-reference / 2 retained-shared / 1 root; Operational Prisma relation count 89.
- Exact PR head `a14f66d16c0e25a583018ae313d20d50e60aec4f` has all four automatic CI workflows successful: Backend Tests #?; Frontend Build; Tenant PostgreSQL Baseline Generation; Tenant Migration PostgreSQL Integration. This head includes the Batch 226 Expense changes and later same-branch schema/manifest reconciliation. No failing or pending workflow was reported at this exact head.
- GAP-0002 remains OPEN / P0. No model is promoted to VERIFIED. RLS/runtime-role architecture remains unapproved. No production/customer DB, migration execution, deployment or infrastructure action was performed.
- Next in-scope candidates remain under GAP-0002; inspect the current schema and mounted paths before selecting the next scalar-reference model. Continue this GAP only; do not switch to GAP-0102.

### CI checkpoint clarification for Batch 226

- The four CI workflows were confirmed successful on code head `a14f66d16c0e25a583018ae313d20d50e60aec4f`: Backend Tests, Frontend Build, Tenant PostgreSQL Baseline Generation and Tenant Migration PostgreSQL Integration.
- The subsequent documentation-only handover commits move PR #35 to `f5358d95b565f34692a33488b981431dff2d32bc`. Automatic workflows for this newer exact PR head are queued/in progress at the current checkpoint; do not treat the earlier green result as final-head certification.

### Batch 227 — GAP-0002 Employee Salary company-integrity correction (2027-01-01)

- Added mandatory `company_id` to `employee_salaries`. Prisma/PostgreSQL composite FKs bind (`company_id`, `employee_id`) to `employees(company_id,id)` and (`company_id`, `salary_structure_id`) to `salary_structures(company_id,id)`. Added the mapped composite unique index on Salary Structures and mapped FK/index names aligned with the additive SQL migration.
- Added `20270101040000_employee_salary_company_integrity.sql`; it backfills company ownership from Employee, fails closed for orphaned Employee/Salary Structure references and cross-company pairings, then enforces NOT NULL, composite indexes and both FKs. Operational migration manifest count is now 24.
- Updated Payroll salary assignment/read/count/update/delete/LOP lookup paths, Employee lifecycle salary-revision close/create paths, and Attendance overtime salary lookup to persist/filter the authenticated company_id. Existing salary structure and Employee ownership checks remain defense in depth.
- Updated PostgreSQL integration fixtures and adversarial cases: cross-company salary/structure links now fail at the DB boundary; same-company promotion salary revision and normal payroll/attendance paths remain covered. Updated salary structure unit predicates, model ownership inventory, migration/relation/multi-hop manifests, migration-count tests and CI migration double-apply idempotency.
- 91-model matrix now records 48 direct / 34 inherited / 9 unlinked; executable model scope manifest: 48 direct / 36 dependent / 1 keyed / 3 global-reference / 2 retained-shared / 1 root; Operational Prisma relation count 91. `employee_salaries` remains NEEDS_RECHECK, not VERIFIED. No model has been promoted to VERIFIED.
- Exact PR #35 head `a1e021bd8db446a479213f76107e9e03b7d345df`: all four automatic CI workflows passed — Backend Tests run 5744, Frontend Build run 2663, Tenant PostgreSQL Baseline Generation run 1569, Tenant Migration PostgreSQL Integration run 5085. This head includes the Batch 227 schema, migration, service, test and manifest corrections.
- GAP-0002 remains OPEN / P0. RLS/runtime-role architecture remains unapproved. Only disposable CI PostgreSQL databases were used; no production/customer database migration, deployment or infrastructure action was performed.
- Continue GAP-0002 only. Next candidate selection must follow a fresh scan of remaining active model paths; do not switch to GAP-0102.

### Batch 228 — GAP-0002 Leave Balance and Leave Application ownership correction (2027-01-01)

- Added mandatory `company_id` to `leave_balances` and `leave_applications`. Composite Prisma/PostgreSQL FKs bind each row's company + employee and company + leave type to the same-company parent. Leave Applications additionally bind optional (`leave_type_id`, `policy_version_id`) to a version belonging to that exact Leave Type.
- Added additive migration `20270101050000_leave_balance_application_company_integrity.sql`. It backfills company_id from Employee, fails closed for orphan/cross-company Employee or Leave Type references and policy-version/leave-type mismatch, then enforces NOT NULL, indexes and five composite FKs. Operational migration manifest count is now 25.
- Updated Leave service dashboard/list/calendar/apply/approve/reject/cancel/correct/read/accrual/balance adjustment paths to include company_id. Updated Attendance comp-off accrual, Payroll leave deductions and Employee Exit/FnF leave balance reads. Existing employee/leave-type parent locks and policy snapshot checks remain.
- Updated PostgreSQL fixtures and tests for direct DB rejection of cross-company Employee/Leave Type links and cross-Leave-Type policy snapshots; retained same-company leave lifecycle, manual accrual, transactional rollback, dashboard isolation and attendance/FnF/Payroll controls. Updated migration inventory, Prisma relation inventory, compound reference manifest, 91-model matrix and migration idempotency CI step.
- Matrix: 50 direct / 32 inherited / 9 unlinked. Executable model scope manifest: 50 direct / 34 dependent / 1 keyed / 3 global-reference / 2 retained-shared / 1 root. Operational Prisma relation count 96. `leave_balances` and `leave_applications` remain NEEDS_RECHECK, not VERIFIED; `leave_policy_versions` remains inherited and NEEDS_RECHECK.
- Exact PR #35 code head `6a98e7a102a597aabae628f9f07e8f3f57fd1604`: all four automatic CI workflows passed — Backend Tests #5774, Frontend Build #2693, Tenant PostgreSQL Baseline Generation #1599, Tenant Migration PostgreSQL Integration #5115. This exact head includes Batch 228 schema, migration, service, fixtures, manifest and test changes.
- GAP-0002 remains OPEN / P0. RLS/runtime-role architecture remains unapproved. Only disposable CI PostgreSQL databases were used; no production/customer database migration, deployment or infrastructure action was performed.
- Continue GAP-0002 only. Re-scan remaining active scalar/reference paths before selecting the next correction; do not switch to GAP-0102.
