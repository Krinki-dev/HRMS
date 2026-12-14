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

**Disposition:** GAP-0139 is partially remediated. Do not close until the latest exact-head CI passes and operational retry/lease monitoring is reviewed. No migration has been applied to any customer or production tenant.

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

A further PostgreSQL concurrency test for simultaneous publication calls was added at code/test commit `8cfd72d5f3171717bc328eac5325586e2ce05cc6`. Its exact-head CI was running when this report was authored. Do not claim the new concurrency test passed until GitHub Actions reports success on that exact commit.

## 4. Remaining release gates

- Payroll is not production signed off: provider-side idempotency/ambiguous SMTP acceptance remains an explicit at-least-once limitation; runtime delivery monitoring and retry UX are not yet complete.
- Attendance is not production signed off: role taxonomy reconciliation, legacy route inventory/compatibility and full Employee → Attendance → Leave → Payroll E2E remain open.
- Shared Operational database two-company relational integrity and remaining cross-module release gates remain open.
- No production/customer data, production migration, deployment, payment or real email delivery was performed. Protected `main` remains untouched.
