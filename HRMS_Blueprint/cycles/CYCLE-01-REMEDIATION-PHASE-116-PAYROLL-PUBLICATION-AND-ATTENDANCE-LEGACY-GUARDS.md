# Cycle 01 Remediation Phase 116 — Payroll publication delivery and Attendance legacy route hardening

**Date:** 2026-12-14  
**Branch:** `feature/employee-joining-onboarding`  
**PR:** #7 (Draft)  
**Scope:** Payroll payslip email delivery idempotency/retry ledger; Attendance legacy shift/holiday route authorization and missing handler delegation.  
**Safety:** No production/customer database, migration, deployment, payment, or real email delivery was performed.

## 1. Payroll publication delivery ledger — GAP-0139

Implemented:

- Added Prisma model `payroll_publication_deliveries` and additive tenant migration `backend/db-migrations/20261214_payroll_publication_delivery_ledger.sql`.
- One unique ledger row per payslip records company/run/payslip IDs, recipient email, status, attempt count, claim token, lease expiry, sent timestamp and last error.
- `publishRun` publishes payslips and creates missing delivery ledger rows in a Serializable transaction before attempting external email delivery.
- Each delivery is claimed with a conditional update and a random claim token. Concurrent publish calls cannot both claim the same pending row; active claims are protected by a five-minute lease.
- Sent rows are not resent on normal subsequent Publish calls. Failed rows can be retried by calling Publish again. Expired sending leases can be reclaimed after a worker crash.
- Employees without an email are recorded as skipped. If an email is added later, a subsequent Publish call makes that delivery eligible.
- SMTP-not-configured responses are recorded as failed/retryable rather than incorrectly marked sent.
- The API response reports sent/failed/skipped/already-sent/in-progress counts; controller wording reflects partial failures.
- Added PostgreSQL migration integration test that creates the ledger in an isolated schema, runs the migration twice, and verifies columns, indexes and foreign keys.
- Added disposable PostgreSQL Payroll integration coverage for retry after one transient email failure, no resend of successful deliveries, one ledger row per payslip, and concurrent Publish calls claiming each email only once.

**Delivery guarantee:** This is durable, retry-safe **at-least-once** delivery, not mathematically exactly-once SMTP delivery. If the SMTP server accepts an email and the process crashes before the database records `sent`, a later lease recovery can send a duplicate. Eliminating that final ambiguity requires provider-side idempotency or an outbox/provider reconciliation mechanism. This limitation is documented in the migration README.

**Disposition:** GAP-0139 is partially remediated and the retry/concurrent-claim behavior is verified by exact-head CI and disposable PostgreSQL. Keep the gap Open until provider-side idempotency or explicit acceptance of the documented at-least-once SMTP crash window, plus operational retry/lease monitoring, is addressed. No migration has been applied to any customer or production tenant.

## 2. Attendance legacy shift/holiday route hardening — GAP-0071 / GAP-0073

Implemented:

- Extracted the existing canonical Settings administrator-role guard into `backend/shared/middleware/requireSettingsAdminRole.js`; Settings routes now use the same shared middleware.
- Legacy Attendance shift/holiday write routes now require setup completion, the same Settings administrator-role allowlist, and the relevant Attendance permission.
- Legacy Attendance update-shift, delete-shift and load-national-holidays controller handlers now delegate to the canonical Settings service methods rather than calling missing Attendance service methods.
- Added tests for role allowlist behavior, denial of Manager/ordinary employee roles, required middleware on all legacy write routes, and controller delegation to canonical service methods.

**Disposition:** GAP-0071 narrowed but remains Open until all duplicate legacy read/create/delete business logic and API caller compatibility are reconciled. GAP-0073 partially remediated: legacy writes now match canonical Settings role/setup policy, but seeded role labels, role templates, permission bypass names and deployed token role values still need one coherent role-taxonomy decision and runtime verification. No live exploit is asserted.

## 3. Verification

Previously verified code commit `96102a9e55c3b92f6b41616f6fbddddeaa2cb0fd` passed all five CI checks:

- Backend Tests: **517 passed, 0 failed, 1 skipped**.
- Frontend Build: passed.
- Tenant Migration PostgreSQL Integration: passed.
- Tenant PostgreSQL Baseline Generation: passed, including the new isolated-schema delivery migration idempotency test.
- Infrastructure Compose Validation: passed.

The PostgreSQL concurrency test for simultaneous publication calls passed on code/test commit `29ff65aa0c991ec98b4b5b849a5704ca06b3e7c4`. Exact-head CI passed all five checks:

- Backend Tests: **518 passed, 0 failed, 1 skipped**.
- Frontend Build: passed.
- Tenant Migration PostgreSQL Integration: passed.
- Tenant PostgreSQL Baseline Generation, including isolated-schema delivery migration idempotency: passed.
- Infrastructure Compose Validation: passed.

The first CI attempt had one unrelated Central bootstrap test deadlock (PostgreSQL `40P01`); only the failed backend job was re-run, and the retry passed. The Payroll concurrent publication and Attendance legacy guard tests passed in the successful run.

## 4. Remaining release gates

- Payroll is not production signed off: provider-side idempotency/ambiguous SMTP acceptance remains an explicit at-least-once limitation; runtime delivery monitoring and retry UX are not yet complete.
- Attendance is not production signed off: role taxonomy reconciliation, legacy route inventory/compatibility and full Employee → Attendance → Leave → Payroll E2E remain open.
- Shared Operational database two-company relational integrity and remaining cross-module release gates remain open.
- No production/customer data, production migration, deployment, payment or real email delivery was performed. Protected `main` remains untouched.


## 5. Phase 116 follow-up — role taxonomy and shift week-off compatibility

After the previously verified commit, source review found two remaining integration inconsistencies and added a focused follow-up:

- `requireSettingsAdminRole` now normalizes JWT role labels (`HR Admin`, `HR Manager`, `Super Admin`, and canonical underscore slugs) before allowlist evaluation. The ordinary `Manager`, Employee and Recruiter roles remain denied. Trusted platform-admin context is also accepted.
- Canonical Settings shift/holiday routes now use the same Attendance permission keys as the legacy Attendance aliases, while retaining setup-complete and HR-admin role guards. This avoids granting broad Settings/database-configuration permissions merely to manage attendance shifts and holidays.
- Leave day calculation now accepts both named week-off values (e.g. `saturday`, `sunday`) and numeric weekday values (`0`–`6`) emitted by canonical Settings shift forms. This prevents Saturday/Sunday from being incorrectly counted as leave days when a shift stores numeric week-offs.
- Added/updated regression coverage in `attendance-legacy-admin-guard.test.js` and `leave-company-scope.test.js`.

**Follow-up code head:** `657ce472b872586bdf4e10f5785c1a5cad6d2f72` (role normalization). The subsequent Leave week-off test commit is `1031d10f80bb74900832b5fb2e58f7a54d7a3221`; the role-normalization correction is at the follow-up head above. Exact-head CI for the follow-up is pending. Do not treat these follow-up changes as verified until all five checks pass on the exact latest branch head.


## 6. Follow-up exact-head verification closeout

The Attendance role/permission and Leave week-off follow-up passed all five CI workflows on code/test commit `657ce472b872586bdf4e10f5785c1a5cad6d2f72`:

- Backend Tests: **519 passed, 0 failed, 1 skipped**. The single skip is the optional duplicate migration test in the general backend job because that job does not set `BASELINE_TEST_DATABASE_URL`; the dedicated Tenant PostgreSQL Baseline workflow runs that test separately.
- Frontend Build: passed.
- Tenant Migration PostgreSQL Integration: passed.
- Tenant PostgreSQL Baseline Generation: passed; the payroll publication delivery migration ran twice in an isolated PostgreSQL schema and its test reported **1 passed, 0 failed**.
- Infrastructure Compose Validation: passed.

The exact verified code/test commit is `657ce472b872586bdf4e10f5785c1a5cad6d2f72`. Subsequent commits `85efb11f9db2ff0ebed9d793be7482358ea7ce89`, `fc7eebcdfdde4a78426549d528eb95750c5e6f27` and `20373c92a23fe6f173375db558672b051d8edaee` update documentation only; no executable source changed after the verified code/test commit.

GAP-0073 remains Open pending deployed JWT/runtime verification and broader role-taxonomy reconciliation. GAP-0071 remains Open pending complete legacy API compatibility/caller inventory. Numeric Settings week-off compatibility is code/test verified; it does not sign off the entire Leave/Attendance workflow.
