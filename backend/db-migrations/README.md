# HRMS database migrations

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


## Active leave overlap exclusion (2026-12-14)

New tenant operational migration: `20261214_leave_overlap_exclusion.sql`.

- Enables PostgreSQL `btree_gist` and adds an exclusion constraint on employee identity plus inclusive leave-date range, restricted to active statuses (anything other than `rejected` or `cancelled`).
- This is the final database-level guard against overlapping active leave applications, including concurrent requests and alternate API writers. The application maps the named exclusion violation to a client conflict.
- Before production rollout, run a read-only duplicate-range inventory. Resolve any existing overlapping active applications before applying the constraint; do not delete or auto-cancel historical leave records.
- Apply only to tenant operational PostgreSQL databases after `leave_applications` exists. Never apply to the Central / Platform database. The migration test applies it twice and verifies active overlap rejection plus rejected/cancelled exceptions.

## Employee leave reservation mutex (2026-12-14)

New tenant operational migration: `20261214_employee_leave_locks.sql`.

- Creates one internal mutex row per employee. Leave applications upsert this row inside the same transaction before checking overlapping applications and available balance.
- The row update serializes concurrent reservations for one employee without changing the employee profile's `updated_at`.
- The table has an FK to `employees(id)` and a company index. It contains no personal data beyond employee/company identifiers and a lock version.
- Apply only to tenant operational PostgreSQL databases after `employees` exists. Never apply to the Central / Platform database.
- The Prisma model `employee_leave_locks` is included in `backend/prisma/schema.prisma`; the baseline workflow tests this SQL migration twice in an isolated PostgreSQL schema.

## Leave attendance provenance (2026-12-14)

New tenant operational migration: `20261214_leave_attendance_provenance.sql`.

- Adds nullable `attendance.leave_application_id` and `attendance.pre_leave_status` columns plus a foreign key/index.
- Approved leave attendance marks retain the prior status and owning leave application. Cancelling an approved future leave can therefore restore the previous attendance state, or remove an attendance row created solely for that leave.
- Apply only to tenant operational PostgreSQL databases after `leave_applications` and `attendance` exist. Never apply to the Central / Platform database.
- The matching Prisma relation is included in `backend/prisma/schema.prisma`; regenerate the Prisma client after schema changes.
- No production/customer database has been migrated by this code change. The baseline workflow tests this SQL migration twice in an isolated PostgreSQL schema.

## Payroll publication delivery ledger (2026-12-14)

New tenant operational migration: `20261214_payroll_publication_delivery_ledger.sql`.

- Adds one durable delivery record per payslip, with recipient, status, attempt count, claim token, lease expiry, sent timestamp and bounded error text.
- Apply only to a tenant operational PostgreSQL database after the canonical tenant baseline and the `payroll_runs` / `payslips` tables exist. Never apply it to the Central / Platform database.
- The matching Prisma model is `payroll_publication_deliveries` in `backend/prisma/schema.prisma`; regenerate the Prisma client after schema changes.
- Publication is at-least-once around an ambiguous SMTP/network crash window: normal retries do not resend rows marked sent, concurrent workers use a conditional lease claim, and expired sending leases can be retried. SMTP acceptance followed by a process crash before recording `sent` can still produce a duplicate on retry; exactly-once delivery cannot be guaranteed by the database ledger alone.
- No migration has been applied to a customer or production database by this code change. Verify backup/restore and tenant-specific rollout before deployment.



## Candidate-controlled recruitment onboarding

`20261210_candidate_employee_conversion.sql` adds the candidate-to-employee relation, candidate onboarding invitation/consent tables, and private candidate document metadata. It targets the **tenant operational PostgreSQL database**, not the Central database.

**Do not run this migration against the legacy SQL Server migration history.** The tenant PostgreSQL baseline and live schema must first be established and reconciled. Validate the migration on a disposable PostgreSQL database matching the canonical tenant schema, regenerate the tenant Prisma client, and run the exact-head backend tests before any deployment.

The candidate portal uses a short-lived bearer token sent in the Authorization header; only its SHA-256 hash is stored. ZIP uploads require candidate consent, bounded archive extraction, PDF/JPEG/PNG magic-byte checks, fail-closed ClamAV scanning, and private MinIO storage. Web automation is only a saved method choice until approved websites, exact fields, and a separate consent notice are configured.
