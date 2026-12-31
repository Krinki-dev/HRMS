# HRMS database migrations

> **Current release-readiness notice (2026-12-31):** The executable manifests contain 22 Central migrations and 15 Operational migrations. `npm run migrate:release` validates both manifests, bootstraps only empty Central/Operational schemas from their canonical baselines, records the baseline fingerprint, applies the ordered migration manifests, and then migrates ready tenant targets. A populated schema without an approved baseline record is refused; no automatic adoption or reset occurs. Runtime-role/RLS privilege review, per-customer migration credentials, cross-target release recovery and production acceptance remain separate release gates. Follow `HRMS_Blueprint/46_PLATFORM_ADMIN_AND_DEPLOYMENT_READINESS_AUDIT.md` for current evidence.


## Automated empty-schema bootstrap and baseline adoption

The release command is now:

`npm run migrate:release`

It performs the following in order:

1. Validate both ordered migration manifests and every referenced SQL file. In production, require dedicated Central and Operational migration URLs and the explicit Operational schema before opening a database connection.
2. Run the read-only `scripts/preflight-operational-targets.js` against Central. It blocks unknown storage tiers and any ready dedicated-database tenant before schema changes begin.
3. Run `scripts/bootstrap-empty-postgres.js --target=central`. On an empty Central `public` schema, apply the canonical `prisma/central_schema.sql` atomically, compute the full catalog fingerprint, record baseline version `baseline`, and apply the 22 Central manifest migrations.
4. Run `scripts/bootstrap-empty-postgres.js --target=operational`. On an empty target schema, generate the PostgreSQL relational baseline from `prisma/schema.prisma`, apply it under that schema's `search_path`, record the baseline fingerprint, and apply the 15 Operational manifest migrations.
5. Run the ready-tenant Operational orchestrator. Shared and dedicated-schema managed targets use `OPERATIONAL_DIRECT_URL` (or the development-only `DEV_TENANT_DIRECT_URL`); the direct URL must point to the same database as the resolved runtime URL. Production release preflight rejects ready `dedicated_database` targets until a separate per-target migration-credential contract is implemented. The orchestrator also fails closed if called directly with a dedicated-database target in production; it does not fall back to customer/runtime credentials.

For both Central and Operational bootstrap targets, the script inspects the target catalog first. If there is no baseline ledger and user-owned relations, routines, types or other schema objects already exist, it stops with `MIGRATION_BOOTSTRAP_REFUSES_NON_EMPTY_SCHEMA`. Extension-owned objects are excluded from this empty-schema check. The script never drops or resets a schema. Existing baseline records and ledgers are checked for valid fingerprints, known migration names, checksum drift and out-of-order history before migrations resume.

The fingerprint covers tables/columns/defaults, constraints, indexes, views/materialized views, partition relationships, RLS flags/policies, triggers, routines, table/column/sequence/routine grants, schema ACLs, default privileges, extensions, sequences and custom types.
### Existing populated schema adoption

A populated schema without a baseline record is deliberately not bootstrapped or auto-adopted. Use the migration runner only after independent catalog review:

- Read the current catalog fingerprint with `node scripts/migration-runner.js --target=central --print-fingerprint` or the corresponding Operational target and explicit schema.
- Compare the fingerprint and full SQL/security-object inventory with the approved baseline artifact and intended migration version.
- Only then invoke `--adopt-baseline` with a unique `--baseline-id`, the reviewed `--baseline-version` (or `baseline`), the exact `--expected-fingerprint`, and `--adopted-by`.
- Never infer that a schema is compatible merely because Prisma models can query it. Never bypass fingerprint checks or adopt an unknown/populated schema automatically.

If a migration fails after baseline adoption, completed migration entries remain transactionally recorded and a subsequent release attempt can safely resume after the cause is corrected. The canonical baseline is applied inside one transaction. If any baseline statement fails, the whole baseline transaction is rolled back and no baseline record is written; the schema is not dropped or reset.

### Migration connection variables

- Central: `CENTRAL_DATABASE_DIRECT_URL` (preferred); the canonical Central baseline is fixed to `public`.
- Operational: `OPERATIONAL_DIRECT_URL` and `OPERATIONAL_MIGRATION_SCHEMA` are the deployed migration identity/schema. `DEV_TENANT_DIRECT_URL` and `DEV_TENANT_DATABASE_URL` remain development fallbacks only.
- Do not reuse a superuser credential as an application runtime identity. Configure separate migration and runtime roles, with only the DDL privileges needed by the release process.

The clean-install and repeat-run path is exercised by Backend Tests against separate disposable PostgreSQL databases. A separate PostgreSQL integration step injects a migration failure and verifies that DDL and ledger writes roll back together, then confirms successful migration commit and checksum-based replay skipping. Passing CI is not authorization to run migrations against a production or customer database.


The project has **two database roles**. Never point a migration at the wrong one:

- **Platform / Central database** — `CENTRAL_DATABASE_URL`; contains tenant registry, platform onboarding, subscription/billing ledgers, platform settings and company-document metadata.
- **Tenant operational database** — `DEV_TENANT_DATABASE_URL` in development, or the tenant-specific connection resolved by the tenant middleware; contains employees, attendance, leave, payroll and other HRMS operational tables.

## Current central platform upgrade

Preferred single-file upgrade for the platform database:

`20261125_central_platform_schema_upgrade.sql`

It additively ensures:
- tenant storage lifecycle fields and onboarding progress;
- Razorpay payment-order and webhook idempotency tables;
- company document metadata and review history;
- billing event log;
- relevant indexes and tenant/document row-level security policies.

It does **not** create or alter employee, attendance, leave or payroll tables. It does not move tenant data or provision databases.

### Before running (Supabase trial or self-hosted PostgreSQL production)

1. Confirm the target is the **Central / Platform PostgreSQL database** (the database whose schema contains `public.tenants` and `public.invoices`). Do not point this file at a tenant operational database.
2. Confirm the PostgreSQL major version and required extensions are supported, and verify that a recent backup can actually be restored. For self-hosted production, take a `pg_dump` backup and test restore into a separate database; do not rely only on a backup job's success status.
3. Run the complete file once using a controlled migration connection with DDL privileges. Supabase SQL Editor is suitable for a trial project; self-hosted production should use the secured `CENTRAL_DATABASE_URL` and `psql` from the deployment/migration host.
4. Check that the final verification query returns all six table flags and all six column flags as `true`.
5. Regenerate the central Prisma client from `backend/`: `npx prisma generate --schema=prisma/central.prisma`.

For PowerShell / psql from the repository root:
`psql "$env:CENTRAL_DATABASE_URL" -v ON_ERROR_STOP=1 -f backend/db-migrations/20261125_central_platform_schema_upgrade.sql`

For Linux / self-hosted production:
`psql "$CENTRAL_DATABASE_URL" -v ON_ERROR_STOP=1 -f backend/db-migrations/20261125_central_platform_schema_upgrade.sql`

Keep database URLs and passwords in the server's secret manager or protected environment variables. Never paste credentials into chat, source control, logs, or screenshots.

## Important: diagnostic file is not a migration

`20261124_tenant_storage_inventory.sql` is **read-only diagnostic SQL**. It starts a read-only transaction and rolls it back. It only reports existing tenant storage metadata and routing. It does not add columns or change data. Do not treat it as a schema upgrade.

## Historical / component migrations

The earlier files `20261124_payment_order_ledger.sql`, `20261124_tenant_onboarding_progress.sql`, `20261124_tenant_storage_lifecycle.sql`, and `20261124_company_document_workflow.sql` are retained as component-level history. If you run the consolidated upgrade above, **do not separately rerun those component migrations** unless you are deliberately repairing a partial deployment after reviewing the database state. The consolidated file is designed to be safely re-run.

`20260606_rls_and_function_fix.sql` and `20260813_gst_canonical_columns_and_backup_config.sql` are separate earlier central-database hardening/compatibility migrations. Do not rerun the RLS file blindly: its original policy creation statements are not fully idempotent. Review current policy state first.

## Tenant operational schema

The tenant Prisma schema is `backend/prisma/schema.prisma` and targets PostgreSQL via `DEV_TENANT_DATABASE_URL`. The repository currently contains a legacy migration directory whose name includes spaces and whose `migration_lock.toml` says `provider = "mssql"`; its initial SQL is SQL Server syntax. It is **not a valid PostgreSQL migration history** and must not be run against Supabase PostgreSQL.

Before creating tenant PostgreSQL migration SQL, establish the current tenant database schema and generate a PostgreSQL migration/baseline from the current tenant Prisma schema. Never use `migrate reset` on a database that may contain data. This tenant-schema work is separate from the central platform upgrade above.

## Security notes

- The application must set `app.current_tenant` inside the same transaction as tenant-scoped central queries; platform-admin operations must use the platform-admin RLS context.
- PostgreSQL table owners, superusers, BYPASSRLS roles, and privileged managed-service roles can bypass ordinary RLS. Keep database credentials server-side and use least-privilege roles where practical.
- Company document bytes belong in private object storage, not in PostgreSQL. Uploads should remain disabled until private storage and malware scanning are configured.


## Tenant storage router rollout gate (2026-11-25)

The backend tenant middleware, authentication DB lookup, platform-admin tenant DB access and new tenant registration now use the audited PostgreSQL storage resolver. It fails closed for rows whose `storage_tier` / `storage_status` are missing, legacy, pending, provisioning or failed.

**Do not deploy this router against an unclassified Central database.** The consolidated upgrade adds the lifecycle columns with `legacy_unclassified` defaults; it deliberately does not guess where existing tenant data lives.

After the Central upgrade and backup verification:

1. Run `20261125_tenant_storage_classification_preview.sql` as a read-only review. It reports candidate tiers and the current-vs-expected schema without showing connection strings or changing data.
2. Verify each tenant's actual database, schema, tables, row ownership and backup/restore status. Existing registrations may still use `tenant_<subdomain>`; do not mark those tenants ready as UUID-derived schemas or `public` until data has been safely reconciled.
3. Managed-cloud Free/Trial registrations now target the shared `public` schema. Customer-managed `local` and `external_cloud` PostgreSQL registrations target a dedicated database with no schema override and require the HRMS PostgreSQL tables to exist before registration.
4. The paid managed-cloud transition from shared `public` to a UUID-derived dedicated schema still requires a separately tested data-migration/provisioning workflow. Do not mark a paid tenant's storage ready in a dedicated schema until all tenant-owned rows and foreign-key relationships have been migrated and verified.
5. Existing legacy tenants remain blocked by the resolver until explicitly classified and verified. No automatic legacy classification, schema cloning, data movement, production migration or deployment has been performed from this code work.

The registration path records new tenant storage as `provisioning`, seeds the operational company/role/admin records, and only then marks storage `ready` and the tenant active. If seeding fails, the tenant remains inactive and its storage remains non-ready for manual recovery.


## Central KYC tenant-isolation migration

Apply `20261125_central_kyc_tenant_isolation.sql` only after a verified Central DB backup and a reviewed migration window. It adds `tenant_id`, replaces global Aadhaar-hash uniqueness with `(tenant_id, aadhaar_hash)` uniqueness, and allows Central RLS access only to the owning tenant or platform admins.

Existing rows are intentionally left with `tenant_id IS NULL`. They are not visible to tenant-scoped KYC routes after this migration. Do not backfill by guessing from Aadhaar hashes, email, phone or task IDs. A separate evidence-based ownership reconciliation is required before any legacy KYC row is assigned to a tenant.


Shared `public` schema tenant backups are also a release blocker: the current backup target resolver intentionally refuses to dump a shared schema as an individual tenant backup. Never remove that guard or deliver a whole-public-schema dump to one customer. A tenant-filtered relational backup/restore or platform-wide protected backup design must be implemented first.

Dedicated customer-managed PostgreSQL databases and Enterprise managed-cloud dedicated databases can be backed up as whole databases without a schema override. Shared managed-cloud `public` schema backups remain blocked pending tenant-filtered export/restore.


KYC employee links use an optional `employee_id` UUID in the Central KYC table. The referenced employee lives in the tenant operational database, so the Central table intentionally has no foreign key across databases. Apply `20261125_central_kyc_employee_link.sql` after the KYC tenant-isolation migration and before enabling the KYC-to-employee link endpoint. The endpoint now fails visibly if the row is not updated; it no longer reports success when the column is absent.


## Paid tenant migration inventory audit

Apply `20261125_tenant_migration_jobs.sql` to the Central PostgreSQL database before enabling the Platform Admin **Storage migration** inventory endpoint. The migration creates an append-only inventory audit table protected by the platform-admin RLS claim. The same table is included in `backend/prisma/central_schema.sql` for fresh installations.

The current endpoint records only a read-only source inventory and blocker snapshot. It does not create a destination schema, copy tenant data, change storage metadata, or activate a subscription. Do not apply this migration to production without the normal backup, review, and approval process.


## Tenant provisioning recovery lease metadata

Apply `20261126_tenant_provisioning_leases.sql` to the **Central / Platform PostgreSQL database only** after a verified backup. The migration adds an opaque lease token, lease expiry, and a non-negative provisioning-attempt counter to `public.tenants`. It is additive and safe to re-run. Do not run this migration against a tenant operational database.

Initial signup now creates a 30-minute lease and guards both failed-state recording and final tenant/admin-index activation with the exact lease token. The application expects these columns to exist before this code is deployed. The current implementation does **not** yet retry or reclaim expired/failed registrations. A future recovery path must verify ownership, compare the stored database target, detect an already-committed operational seed, and claim atomically before resuming.


## Customer-managed PostgreSQL network boundary

Public signup for `local` and `external_cloud` PostgreSQL targets is disabled unless `CUSTOMER_DATABASE_CONNECTIONS_ENABLED=true` is explicitly configured. Keep it unset in every environment until the application host's outbound firewall/network policy has been verified to block loopback, link-local, cloud metadata endpoints, and unauthorized private infrastructure. A URL scheme check or one-time DNS lookup is not sufficient protection against SSRF or DNS rebinding. This application flag is an operational gate only; it does not replace network egress controls. Managed-cloud signup is not affected.


## Central RLS policy completion (2026-11-28 — prepared, not executed)

New migration artifact: `20261128_central_rls_policy_completion.sql`.

- Completes RLS policy coverage for all 17 Central Prisma models, including `backup_config`, `tenant_db_config`, `payment_webhook_events` and `billing_events`.
- Tenant-owned Central rows, including `central_kyc_records`, require `app.current_tenant` or the explicit platform-admin context. KYC legacy rows with `tenant_id IS NULL` are visible only to platform admins. Global ledgers/settings and platform review tables remain platform-admin-only.
- The same policy set is included in `backend/prisma/central_schema.sql` for fresh installs. KYC uniqueness is `(tenant_id, aadhaar_hash)` in Prisma, fresh bootstrap and the 2026-11-25 tenant-isolation migration; global Aadhaar uniqueness is not used.
- `backend/shared/utils/rlsContext.js` documents the table-to-context matrix.
- The migration deliberately does not use `FORCE ROW LEVEL SECURITY`. Before rollout, verify the actual Central application role is not a table owner, superuser or `BYPASSRLS`; the table owner can bypass ordinary RLS.
- Review legacy Settings DB-config routes before applying the policy. Those old endpoints currently create a direct Prisma client and do not set tenant RLS context; they must be migrated to the approved tenant context or disabled first.
- Verify `payment_webhook_events` and `billing_events` retention/operations and ensure only the platform service uses the platform-admin context.
- CI applies the 2026-11-25 KYC tenant-policy migration followed by this completion migration to a disposable PostgreSQL database and exercises tenant A/B isolation, tenant CRUD, legacy NULL-tenant visibility and platform-admin access.
- These migrations have **not** been executed against any live Supabase, self-hosted production, or customer database. Do not run them until a verified backup, catalog preflight, application-role review and explicit owner approval are complete.


## Self-hosted PostgreSQL production baseline

The intended production database engine is standard PostgreSQL on the customer's or operator's self-hosted server. Supabase is an optional trial/integration environment, not a production runtime dependency.

- Keep the Central database and tenant operational databases logically separate. Use separate database roles and credentials; never reuse a superuser credential in the application.
- Use TLS for remote connections, a least-privilege runtime role, a separate migration role, firewall allowlists, and a private network/VPN where practical.
- Configure connection pooling deliberately (for example, PgBouncer) and size pool limits across all Node.js processes. Do not assume Supabase pooler behavior or environment variables exist on self-hosted PostgreSQL.
- Configure automated encrypted backups, off-server retention, restore drills, disk/connection monitoring, PostgreSQL log rotation, patching, and a documented recovery objective before production launch.
- Keep all tenant routing fail-closed. Do not classify legacy rows or mark a tenant `ready` until its actual database/schema and data ownership have been verified.
- Standard PostgreSQL compatibility is the application target. Supabase Auth, Storage, Edge Functions, or other Supabase-only services must not be required by the production HRMS runtime unless separately approved and replaced/planned for self-hosting.

## Payroll publication delivery ledger migration — 2026-12-15

`20261215_payroll_publication_delivery_ledger.sql` adds durable per-payslip email delivery state. It is designed for at-least-once SMTP delivery with conditional row claims, random claim tokens and a five-minute lease; it does not claim exactly-once delivery.
Company/run ownership is enforced by a composite FK `(company_id, payroll_run_id) → payroll_runs(company_id, id)`. Payslip/run ownership is enforced by `(payroll_run_id, payslip_id) → payslips(payroll_run_id, id)`. The migration preflights existing mismatched references and fails closed, is idempotent, and adds indexes/status checks.
The application marks the payroll run and payslips published in one transaction, then attempts email delivery from the ledger. Failed or expired-lease deliveries can be retried through the dedicated authorized retry route; already-sent payslips are not resent during normal retry. Missing email is recorded as skipped and can be retried if an address is later added.
CI applies the migration twice and runs an isolated PostgreSQL test for same-company success, cross-company run/payslip rejection, unique payslip delivery and status constraints. Do not run against production/customer databases until canonical baseline, populated-data, role and backup reviews are approved.
## Candidate onboarding and conversion relational-integrity migration — 2026-12-15
`20261210_candidate_employee_conversion.sql` adds the candidate self-service onboarding invitation, consent and private-document tables and strengthens company-scoped relationships across the Recruitment → Employee conversion flow.
It adds/replaces composite foreign keys for:
- `job_postings(company_id, requisition_id)` → `job_requisitions(company_id, id)`;
- `candidates(company_id, job_id)` → `job_postings(company_id, id)`;
- `candidates(company_id, converted_employee_id)` → `employees(company_id, id)`;
- candidate onboarding invitations, consents and documents back to their company-owned candidate/invite;
- candidate documents to the converted company-owned employee.
The migration preflights existing cross-company references and fails closed before applying the composite constraints. It is idempotent and is applied twice in CI; the isolated PostgreSQL migration integration test verifies same-company references succeed and cross-company references are rejected.
Candidate ZIP uploads require explicit versioned consent, use ClamAV scanning, reject unsafe/encrypted/oversized archives, and store files in private MinIO. Final document metadata persistence locks invitation, candidate and active consent, then rechecks document count and storage quota under the candidate lock. Failed finalization cleans up uploaded objects.
Do not run this migration on production/customer databases until the canonical Operational PostgreSQL baseline, populated-data preflight, migration/runtime roles, backup/restore plan and retention policy are reviewed and approved. No production/customer migration was performed.

## PostgreSQL leave lifecycle integrity migrations — 2026-12-15
The following tenant-operational PostgreSQL migrations support atomic leave reservation and attendance restoration. They are additive/idempotent and must be reviewed against the canonical operational PostgreSQL baseline before any production or customer rollout.
1. `20261214_employee_leave_locks.sql` — creates one mutex row per employee. The foreign key is company-scoped (`company_id, employee_id` → `employees(company_id, id)`); it creates the required composite unique index on employees if absent.
2. `20261214_leave_attendance_provenance.sql` — adds `attendance.leave_application_id` and `pre_leave_status`, plus a composite `(employee_id, leave_application_id)` foreign key to `(employee_id, id)` on the leave application. This prevents attendance from referencing another employee's leave and allows cancellation to restore pre-existing attendance or remove only rows created by leave approval.
3. `20261214_leave_overlap_exclusion.sql` — installs/uses PostgreSQL `btree_gist` and adds an exclusion constraint preventing overlapping active leave date ranges for one employee. Rejected and cancelled applications are excluded.
4. `20261216_employee_shifts_soft_delete.sql` — adds the nullable `employee_shifts.deleted_at` column used by leave working-day calculations to ignore soft-deleted shift assignments.
CI applies the migrations twice to a disposable PostgreSQL database and separately tests each migration in an isolated schema. The lifecycle integration test covers concurrent reservation, balance limits, single-winner approval/rejection/cancellation, attendance provenance and rollback.
Do not execute these migrations against live tenant data until:
- the canonical PostgreSQL operational baseline and supported schema topology have been verified;
- existing overlapping active leave rows have been inventoried and resolved;
- the application role and migration role have been reviewed;
- backups and restore procedures are verified; and
- explicit owner approval is recorded.
No production/customer database migration has been performed.


## PR #6 identity/privacy imports — review and execution boundary

The following files are imported for source review and disposable-CI validation. They are **not approval to execute migrations against production or customer databases**.

- `20261210_add_aadhaar_verification_requested_flag.sql` adds only `employees.aadhaar_verification_requested`. This is a request/preference flag, not proof of Aadhaar verification.
- `20261210_remove_legacy_hr_aadhaar_draft_data.sql` clears legacy draft Aadhaar hashes and removes only the `aadhaarRaw` property from valid JSON step-one payloads. It aborts the transaction if any draft payload is malformed so that data is not silently discarded.
- `20261216_candidate_verification_rls_policies.sql` applies tenant-scoped RLS to candidate verification sessions and append-only consent events. Apply only after `20261210_candidate_verification_sessions.sql` has created both tables.

The operational PostgreSQL migration baseline and tenant deployment path remain unresolved. Before applying either tenant migration, establish the canonical PostgreSQL baseline, confirm the target tenant schema, take and verify a restorable backup, and complete a reviewed upgrade test. Do not use the legacy SQL Server migration directory or run `prisma migrate reset` against any database with data.

### Aadhaar identifier secret

New Aadhaar lookup identifiers use versioned tenant-scoped HMAC. Configure `AADHAAR_HMAC_KEY` as a dedicated random secret of at least 32 bytes in the secret manager for each environment. Do not reuse `ENCRYPTION_KEY`, do not commit the real value, and do not rotate it without a planned key-version/rehash process. Legacy SHA-256 rows are upgraded lazily only when a tenant-scoped lookup is performed and the HMAC secret is available.

### UIDAI portal automation release gate

HR-operated UIDAI browser automation, OTP/CAPTCHA input routes, the duplicate KYC route tree and the KYC worker are hard-disabled. They must remain disabled until legal/employer eligibility, UIDAI service-provider role, trusted XML signature verification and compliance release approval are documented. Candidates must interact with UIDAI themselves; HRMS must not collect their OTP or CAPTCHA.

## Employee photo consent and legacy-photo storage migration — 2026-12-22

These changes target **one tenant operational PostgreSQL database at a time**. They do not target the Central / Platform database.

### Consent-history schema

Migration: `20261222_employee_photo_consent.sql`

- Creates `public.employee_photo_consents` with company-scoped employee ownership, versioned notice, consent/withdrawal timestamps, actor and request metadata.
- Ensures the composite employee key needed by the foreign key exists.
- Adds the company/employee history and active-lookup indexes.
- Adds a partial unique index so an employee can have only one active consent at a time.
- The SQL is additive and re-runnable. It does not backfill consent, infer consent from an existing photo, delete existing photos, or change any Central tables.
- The Prisma model is `employee_photo_consents` in `backend/prisma/schema.prisma`. The partial unique index is intentionally SQL-managed because Prisma schema syntax does not represent partial unique indexes.

### Apply command (explicitly gated)

Set `EMPLOYEE_PHOTO_MIGRATION_DIRECT_URL` to the direct migration connection for the selected tenant operational database. Do not use `CENTRAL_DATABASE_URL` or a pooler URL.

From `backend/`:

```powershell
npm run migrate:employee-photo-consent
npm run migrate:employee-photo-consent -- --apply --confirm-database <EXACT_DATABASE_NAME>
```

The first command is a no-connect preview. The second command requires both `--apply` and an exact database-name confirmation. Before applying, confirm the target tenant, take and verify a restorable backup, review the current operational schema and use a migration-capable role. The SQL itself aborts if `public.employees(company_id, id)` cannot support the company-scoped foreign key. This command was added as code only; it has not been executed against any database.

### Legacy local-photo copy utility

The employee photo upload path now stores new photos in private MinIO. Existing local paths can be copied with:

```powershell
npm run migrate:employee-photos -- --company-id <COMPANY_ID>
npm run migrate:employee-photos -- --company-id <COMPANY_ID> --apply --confirm-company-id <COMPANY_ID>
```

Set `EMPLOYEE_PHOTO_MIGRATION_DATABASE_URL` to the selected tenant operational database. The default is dry-run; apply requires an exact company-ID confirmation. The utility:
- processes only active, non-deleted employees belonging to the supplied company;
- skips employees without an active, explicit photo consent record;
- accepts only the existing employee-photo filename convention and JPEG, PNG, WebP or GIF signatures;
- strips supported image metadata and scans the sanitized bytes with ClamAV before MinIO upload;
- locks and re-reads the employee row, rechecks active consent, and updates only if the original local path is unchanged;
- removes a newly uploaded object if the database reference update fails; and
- never deletes the original local file. Source cleanup requires a separate approved retention/deletion policy and is deliberately not automated.

Run this utility once per tenant database with the corresponding tenant's local upload directory available on the migration host. It is not a cross-tenant discovery tool and does not connect to Central to enumerate tenants. No historical photo has been copied by this source-code change.

### Consent and visibility rules

- Existing photos are not treated as consent. Photo reads and new photo writes require an active employee-originated consent record.
- Consent withdrawal removes the employee photo reference and attempts private-object or validated legacy-file deletion; consent history remains.
- Historical photos without consent remain in place but are not served and are skipped by the migration utility until the employee grants consent.
- No photo-retention duration has been invented. Automated age-based deletion of photos or consent history remains blocked pending an approved retention schedule.

### Execution boundary

The repository's existing tenant Prisma migration history is a legacy SQL Server baseline and is not a valid PostgreSQL migration baseline. Do not place this operational SQL in the legacy `backend/prisma/migrations     11223` directory and do not use `prisma migrate reset`. This feature migration is maintained under `backend/db-migrations` and is applied only with the guarded tenant-operational command above, after baseline/backup/role review. No database execution, tests, CI, runtime verification, deployment or customer-data movement was performed for this change.


## Tenant migration worker lease state (2026-12-24)

`20261224213000_tenant_migration_job_state.sql` adds mutable worker phase/lease state beside the immutable `tenant_migration_jobs` inventory audit row. It is a **Central / Platform PostgreSQL migration only**. The same table and Platform Admin RLS policy are included in `backend/prisma/central_schema.sql` for fresh installs, and the Prisma model is in `backend/prisma/central.prisma`.

- The immutable parent row remains the source inventory/blocker snapshot; retries and heartbeats update only the one-to-one state row.
- A job can be queued only when the parent inventory explicitly has `copyAllowed=true`, status `inventory_only`, and an empty blocker list. Current previews still report `copyAllowed=false`, so no current job can be enqueued.
- Worker leases use a random one-time token; only its SHA-256 digest is stored. Claims use `FOR UPDATE SKIP LOCKED`, leases expire, and another worker can reclaim an expired `copying`/`verifying` job.
- Worker transitions stop at `cutover_ready` and release the lease. This code does not perform copy, cutover, completion or rollback; those require a separately approved engine and owner action.
- The lease service is not wired to a background worker or public route. No production migration or job execution has been performed.

Before applying the migration to any Central database, verify a restorable backup, the exact Central target, migration role and RLS application role. Do not run it against a tenant operational database.


## Owner-approved release migration policy (2026-12-27)

The owner selected **Option A**: database migrations are versioned and run as a release step before the new application version receives traffic. A migration failure must stop the release; application instances must not run DDL as part of ordinary server startup.

### Release-stage separation now in source

- Both Railway configuration files run the existing Central schema migration script through `deploy.preDeployCommand`.
- Their `startCommand` now starts only `server.js`; it does not execute migrations on every application instance/restart.
- The backend `Procfile` declares the same script as a one-time `release` process and keeps the `web` process migration-free.
- `backend/test/migration-release-stage.test.js` protects these configuration boundaries.

### Important implementation boundary

This is the first release-lifecycle correction, **not completion of the full Option A migration system**. The current `apply_canonical_schema_migration.js` still applies one legacy Central SQL file; it is not yet a complete immutable migration ledger for every Central and tenant Operational migration. The Operational Prisma baseline remains review-only because the generated relational schema does not include the complete RLS/policy/function/trigger/grant security bootstrap. Do not treat it as a deployable fresh-install or populated-database upgrade.

The old `backend/db-migrations` directory contains Central, tenant-operational, diagnostic and historical files. It must not be swept into one automatic batch. Each future migration must declare its target (Central or Operational), use an immutable timestamped version, be checksum-tracked, and have disposable PostgreSQL clean-install/upgrade coverage. Operational migrations must be applied to the correct tenant database(s), not to the Central database.

For an existing installation, the release process must first establish schema equivalence and migration history. A baseline may be adopted only after a verified backup and an explicit comparison proves that the database already contains the baseline's effects. Never mark a migration applied merely to bypass a failure. Rollback planning must use a tested forward fix or verified restore; generic down-SQL is not assumed safe.

No database was migrated and no deployment was performed as part of this code change.


## Operational Finance-approved asset recovery

`operational/20261227090000_asset_fnf_recovery_finance_approval.sql` adds Finance review
metadata to returned asset allocations and an approved-recovery snapshot to Full & Final.
Existing flagged amounts are moved to pending review, never auto-approved. The migration
targets one Operational PostgreSQL schema only and must not be run against Central.
It is not automatically executed by the current release hook.


## Versioned release migration runner (code groundwork)

`backend/scripts/migration-runner.js` is the checksum-tracked runner for separate
Central and Operational streams. It requires an explicit target, selects a target-specific
direct URL, requires an explicit Operational schema, takes a PostgreSQL advisory lock,
records successful migrations in a target-specific ledger, executes each SQL file and its
ledger entry in one transaction, skips identical checksums, and aborts on checksum drift.

- Central: `backend/db-migrations/central/manifest.json` currently contains 20 ordered entries. The manifest is the executable allowlist; inspect it and the exact SQL files rather than relying on the older single-file migration notes above.
  The runner refuses an empty stream.
- Operational: `backend/db-migrations/operational/manifest.json` currently contains 15 ordered entries. The release orchestrator applies this stream to ready tenant storage targets, deduplicating shared database/schema targets and applying dedicated targets separately.
- Local command: `MIGRATION_SCHEMA=public node scripts/migration-runner.js --target=operational`.

The runner is wired into Railway's pre-deploy/Procfile release command. Central history, complete
Operational RLS/security bootstrap, populated-installation baseline adoption, and
per-tenant migration orchestration are still release blockers. No database was accessed
or modified by adding this code.


## Per-tenant Operational release orchestration (code groundwork)

`backend/scripts/migrate-all-operational.js` enumerates Central tenants whose storage
status is `ready`, resolves each through the existing audited tenant storage resolver,
removes Prisma-only schema URL parameters for the PostgreSQL driver, and deduplicates
identical database/schema targets. Shared public-schema tenants are migrated once;
dedicated schemas/databases receive separate migration histories. The runner is
sequential and aborts on the first target failure while closing the connection pool.

The orchestrator is invoked by the current `migrate:release` command used by Railway's pre-deploy/Procfile release hook. It only visits tenants already marked `ready`; it does not create the initial Operational baseline or provision an empty schema. Both Central and Operational targets still require approved baseline adoption before the runner applies manifest migrations. Customer-managed DB modes remain subject to the existing disabled-by-default network policy and allowlist. No live Central or tenant database was accessed.


## Migration stream manifests

The `central/manifest.json` and `operational/manifest.json` files are the explicit
ordered allowlists for executable migrations. They reference the existing root-level SQL
files by relative path; source SQL is not duplicated. Read-only inventory/preview scripts
are excluded. The broad consolidated Central upgrade file is retained as legacy reference
and excluded from the chain because it overlaps granular Central migrations. The loader
normalizes only an outer BEGIN/COMMIT wrapper so the runner can atomically commit SQL and
its checksum ledger row together; nested transaction control remains rejected.


## Mandatory baseline adoption gate

The runner refuses to execute any migration until the target schema has an explicit
baseline-adoption record. First run `node scripts/migration-runner.js --target=operational
--schema=public --print-fingerprint` and compare the fingerprint with the independently
reviewed canonical baseline artifact. Only after exact equivalence is established may an
operator run `--adopt-baseline --baseline-id=<approved-id>
--baseline-version=<last-known-applied-migration-or-baseline>
--expected-fingerprint=<sha256> --adopted-by=<reviewer>`. The baseline version must be
`baseline` for a schema before the first manifest migration, or the exact final migration
name whose post-migration catalog fingerprint was reviewed. The runner records checksums
for every migration through that version so it will not replay old SQL against an existing schema. The same process applies to
Central. This records the fingerprint and reviewer; it does not change application tables.

A changed/unknown schema must not be adopted by guessing. The fingerprint covers tables,
columns, constraints, indexes, RLS policies/flags, triggers, routines, table grants and enum
labels. Migration ledger/baseline metadata tables are excluded from the fingerprint. No
baseline has been adopted in this repository or against a live database.


Schema fingerprints normalize the target schema identifier to a stable placeholder, so
equivalent dedicated tenant schemas can be compared against the same reviewed baseline
without treating their schema names as structural differences.


All Operational manifest SQL must be schema-relative: use unqualified table/index/function
names and let the runner's transaction-local `search_path` select the target tenant schema.
Explicit `public.` qualifiers are prohibited in Operational migrations because they would
bypass dedicated tenant schemas. Central migrations remain explicitly Central/public.


## Exact-head disposable CI evidence

At source head `027d8b8474a9ab44a182d4ce29cd8093cd09d1de`, Backend Tests passed 1,087/1,087
with no failures/skips; Frontend Build, Tenant Migration PostgreSQL Integration and Tenant
PostgreSQL Baseline Generation passed. The Finance asset-recovery, employee-photo-consent
and refresh-token replay SQL migrations each ran twice successfully in disposable PostgreSQL.
This is not evidence of a production/customer migration or baseline adoption.


## GAP-0073 — effective-dated Leave policy and approved one-day Shift Swap

Two additive tenant Operational PostgreSQL migrations are registered in
`operational/manifest.json`:

- `20261229110000_shift_swap_requests.sql` creates peer-accepted, manager-approved one-day shift swap requests and per-employee/date shift overrides.
- `20261229113000_leave_policy_versions.sql` snapshots existing Leave policies, links historical leave applications where a matching policy date exists, and adds immutable effective-dated policy versions for new applications.

Both migrations must be applied only through the existing checksum-tracked Operational release process, after the documented baseline adoption and per-tenant migration gates have been satisfied. They have **not** been executed against any database. Attendance calculations now consult an approved shift override before the standing roster; leave-day calculations use the swapped shift's week-off rules. No production data or migration state was changed by this source work.
