# Cycle 01 — Source Audit Phase 40: Backup scheduler activation and schedule precision

**Date:** 2026-11-30 (Asia/Kolkata)  
**Workstream:** Backup/recovery / GAP-0006 / GAP-0035 / GAP-0074 / GAP-0075  
**Branch at audit start:** `architecture/postgres-tenant-isolation`  
**Source head:** `e9953447c885e29adf2d2a507720faca23957bba`  
**Disposition:** Source-only audit; documentation update only. No application code, database, infrastructure or cloud-provider changes.

## 1. Scope and evidence inspected

- `backend/package.json`
- `backend/server.js`
- `backend/shared/utils/backupService.js`
- `backend/modules/platform/billing.cron.js`
- `backend/modules/automation/automation.queue.js`
- `backend/modules/automation/index.js`
- Repository tree at source head `e9953447c885e29adf2d2a507720faca23957bba`

## 2. GAP-0076 (P1) — backup scheduler is not started by the standard backend process

**Status: Open — source-confirmed application-bootstrap omission; deployment-level scheduler remains unverified.**

Evidence:

1. `backend/package.json` declares `server.js` as the main entry point and the production `start` script as `node server.js`.
2. `backend/shared/utils/backupService.js` defines and exports `scheduleAll()`.
3. The inspected `backend/server.js` startup path explicitly starts the automation worker and billing cron scheduler, but it does not import or call `backupService.scheduleAll()`.
4. The repository tree contains no separately named backup worker or backup scheduler entry point. This does not rule out an external platform scheduler or infrastructure-managed backup process.

Conclusion: the repository's standard `npm start` backend process does not activate this application-level backup scheduler. Do not claim that customer-configured backups are being scheduled by this code path. Verify deployment-level scheduling and infrastructure backups separately before making a customer-facing backup promise.

## 3. GAP-0077 (P1) — configured backup times are only matched at minute zero

**Status: Open — source-confirmed scheduler logic defect; runtime behavior not exercised.**

Evidence:

- `scheduleAll()` registers cron expression `0 * * * *`, so its callback runs at minute 00 of each hour.
- The callback calculates the current IST hour and minute, formats `HH:mm`, and starts a backup only when `config.backup_time === currentTime`.
- Therefore configurations such as `02:30`, `09:15` or `18:45` can never match this hourly callback. Only configured times whose minute component is `00` can match.
- The scheduler invokes `runBackup()` asynchronously and does not await each run; error handling is attached per tenant.

This defect remains latent while `scheduleAll()` is not wired into the standard server bootstrap, but it must be corrected and tested before the scheduler is enabled.

## 4. Relationship to existing backup findings

- **GAP-0006:** the tenant-specific guard correctly refuses shared public-schema storage; a separate tenant-aware shared-schema backup/restore design is still required.
- **GAP-0035:** the inspected dump path compresses SQL output but does not apply application-layer authenticated encryption before upload.
- **GAP-0074:** OneDrive app-only client-credentials flow still uses delegated-only `/me/drive` endpoints.
- **GAP-0075:** Syntern-managed backup coverage, retention, encryption and restore evidence remain unverified in the inspected application provider path.
- Permanent tenant deletion remains fail-closed at `RESTORE_VERIFICATION_REQUIRED`. Do not remove this gate.

## 5. Required next work

1. Verify whether the deployment platform has a separately configured backup schedule or infrastructure-managed backup service. Treat absence of repository bootstrap as a confirmed source finding, not proof that no external backup exists.
2. Design a dedicated backup worker/scheduler lifecycle with single-instance/leader or distributed-lock protection, health reporting, missed-run handling and idempotency before enabling it.
3. Replace the hourly exact-string comparison with a tested schedule/time-zone strategy that honors all supported configured times and daylight/time-zone assumptions.
4. Add deterministic unit tests for schedule parsing, due-run selection, duplicate/missed-run handling and scheduler startup registration.
5. Only after those gates, plan an implementation change. Do not activate an untested scheduler in production.
6. Continue the shared-schema export/restore, artifact encryption/key custody, OneDrive auth/resource path, Syntern-managed backup evidence and restore-drill work from Phase 39.

## 6. Verification and safety

At the audit source head `e9953447c885e29adf2d2a507720faca23957bba`, GitHub Actions reported:
- Backend Tests run `46327509480`: success.
- Tenant Migration PostgreSQL Integration run `46327509588`: success.

These are exact-head CI results, not scheduler runtime tests or restore verification. No Frontend Build was required for this source-only audit. No test was run manually in this audit.

No production DB, cloud drive, customer data, SQL, DDL, migration, deployment, payment or credential was accessed or changed. No application code was changed. `main` remains untouched.


## 7. GAP-0078 (P1) — Railway deployment executes a Central SQL script on every start with non-atomic, non-fatal handling

**Status: Open — source-confirmed deployment configuration and runner behavior; no deployment was triggered or inspected at runtime.**

Evidence:

1. `railway.json` sets `deploy.startCommand` to `cd backend && node scripts/apply_canonical_schema_migration.js && node server.js`. The SQL runner therefore executes before the normal server process on each Railway start/deploy using this configuration.
2. `backend/scripts/apply_canonical_schema_migration.js` reads `backend/db-migrations/20260813_gst_canonical_columns_and_backup_config.sql`.
3. Outside CI, the script replaces `CENTRAL_DATABASE_URL` with `CENTRAL_DIRECT_URL` when the latter is set. This selects the direct Central database URL for the script.
4. The runner splits the SQL file and calls `centralPrisma.$executeRawUnsafe(statement)` separately for each statement. It does not wrap the full statement sequence in an explicit Prisma interactive/batch transaction. The SQL file itself contains `BEGIN` and `COMMIT`, but separate Prisma calls do not guarantee that both transaction commands and all statements use the same pooled connection. Atomicity is therefore not established by this runner.
5. The runner catches migration errors, logs that the migration failed, and resolves without rethrowing; the chained server start can therefore continue after a partial or failed migration.
6. The SQL file is a legacy Central GST/backup-config compatibility script. It is not the canonical PostgreSQL tenant operational migration baseline required by D-005.

Impact and boundary:

- A Railway start can attempt Central DB DDL/data backfill automatically, without an explicit deployment-time approval gate in the checked-in command.
- Partial application and startup-after-failure are possible concerns; no live database state or actual Railway execution was inspected.
- This finding does not prove that a migration failed or that production data was damaged.
- Do not execute the runner or trigger a deployment during this audit.

Required remediation plan:

1. Remove schema mutation from the ordinary application start command; deployment should start the server only after a separately approved migration stage has completed.
2. Use an explicit migration ledger/checkpoint and one-connection transaction for migrations that support transactional execution; make non-transactional operations explicit and resumable.
3. Fail the deployment when a required migration fails; do not silently start against an unknown schema state.
4. Separate Central compatibility migrations from tenant operational migration baseline work. Keep D-005 blocked until the tenant PostgreSQL baseline is independently verified.
5. Add tests for statement splitting, transaction/connection semantics, migration ordering, partial-failure behavior and deployment gating.

No Railway deployment or SQL was executed. The finding is source/configuration evidence only.
