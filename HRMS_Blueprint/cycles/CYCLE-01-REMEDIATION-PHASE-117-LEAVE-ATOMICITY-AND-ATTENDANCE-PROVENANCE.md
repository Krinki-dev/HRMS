# Cycle 01 Remediation Phase 117 — Leave atomicity and attendance provenance

**Date:** 2026-12-14  
**Branch:** `feature/employee-joining-onboarding`  
**PR:** #7 (Draft)  
**Scope:** GAP-0122 — atomic leave application, approval, rejection and cancellation; payroll-consistent attendance marking and cancellation restoration.  
**Safety:** No production/customer database migration, deployment, or real employee data operation was performed.

## 1. Source remediation

- Leave application creation and pending-balance reservation now run in one Prisma Serializable transaction.
- Leave approval conditionally claims a pending application, moves pending balance to used balance, and writes attendance leave marks in the same Serializable transaction.
- Leave rejection conditionally claims pending state and releases reserved balance in the same transaction.
- Leave cancellation conditionally claims the current pending/approved state, reverses the matching balance movement, and restores attendance state for approved future leave in the same transaction.
- Duplicate decisions and PostgreSQL serialization conflicts map to HTTP 409 responses rather than generic server errors.
- Cancelled/rejected applications no longer block later overlapping leave applications.
- Leave working dates are derived from the same-company effective shift and company holidays. Both named week-offs and numeric weekday values are supported.
- Full-day leave writes `on_leave`; half-day leave writes `half_day`, preserving Payroll's 0.5-day attendance calculation.
- Attendance rows affected by a leave application store `leave_application_id` and `pre_leave_status`. Cancellation restores a pre-existing attendance status or removes a row created solely by that leave. Attendance-write failures are no longer swallowed.

## 2. Tenant migration

New additive tenant migration: `backend/db-migrations/20261214_leave_attendance_provenance.sql`.

- Adds nullable `attendance.leave_application_id` and `attendance.pre_leave_status`.
- Adds an FK to `leave_applications(id)` and an index for leave-linked attendance restoration.
- Matching Prisma relation is in `backend/prisma/schema.prisma`.
- Migration is documented in `backend/db-migrations/README.md` and the baseline workflow runs it twice in an isolated PostgreSQL schema.

Apply only to tenant operational PostgreSQL databases after the canonical tenant baseline and backup verification. Never apply to Central / Platform DB. No customer/production database was migrated by this code change.

## 3. Regression coverage

New disposable PostgreSQL integration test: `backend/test/leave-transactional-lifecycle.integration.test.js`.

Covers:
- Application creation + balance reservation.
- Concurrent overlapping applications: one winner and one reservation.
- Concurrent approval: one winner, one balance credit and one attendance mark.
- Rejection and pending cancellation release reserved balance.
- Approved cancellation restores an existing attendance status or removes leave-created attendance.
- Half-day leave writes the half-day status consumed by Payroll.
- Injected attendance-write failure rolls back approval status and balance movement.

New isolated-schema migration test: `backend/test/leave-attendance-provenance-migration.test.js`; applies the migration twice and verifies columns, index and FK.

## 4. Verification status

**Verified code/test head:** `ec8d0d4bd21a7cfe486b9e949c6425a2aad9ae7c`. Backend Tests, Frontend Build and Tenant Migration PostgreSQL Integration passed on this exact head. The PostgreSQL lifecycle integration now covers rollback at every dependent write boundary, concurrent balance reservation, concurrent approval/cancellation and repeated state transitions. Historical pending checkpoints below are superseded by this exact-head verification.

Remaining release acceptance: authenticated HTTP workflow from leave submission through manager/HR approval, cancellation, attendance views and Payroll run; verify actual deployed role/tenant contexts and the tenant migration rollout under the approved release process. These are release/production checks, not a blocker to the code-level transactional GAP closure. No production sign-off is implied.

## 5. Release boundaries

- No production/customer database migration or deployment.
- No real email, payment, or payroll bank transfer.
- Protected `main` untouched; work remains on `fix/role-tenant-isolation-ci` / PR #24 (unmerged).


## 6. Concurrency lock hardening follow-up

- The first PostgreSQL concurrency run demonstrated that the advisory-lock implementation did not serialize the concurrent reservation scenario reliably. It was removed rather than accepted.
- Added the explicit `employee_leave_locks` model and tenant migration `20261214_employee_leave_locks.sql`. Each leave application upserts the employee's unique mutex row inside the same transaction before overlap and balance checks. The row's unique key and atomic upsert serialize concurrent applications; a rejected overlapping request rolls its mutex version increment back with the transaction.
- Added `backend/test/employee-leave-locks-migration.test.js` and wired the migration test into the PostgreSQL baseline workflow. The lifecycle integration test asserts one application, one pending-balance reservation and the committed mutex version.
- Historical checkpoint `c317e6a09c8298524c568b4358243845b3826936` was superseded by the verified code/test head recorded in Section 8.


## 7. Database-level overlap invariant

- Added tenant migration `20261214_leave_overlap_exclusion.sql`, which enables `btree_gist` and adds a PostgreSQL GiST exclusion constraint over employee ID and inclusive leave date range for active statuses.
- The constraint is the final defense against overlapping active leave applications, including concurrent requests and alternate writers. Rejected/cancelled records do not block future applications.
- The application maps SQLSTATE `23P01` / the named exclusion violation to `OVERLAPPING_LEAVE` (HTTP 409).
- Added `backend/test/leave-overlap-exclusion-migration.test.js` to verify idempotency, overlap rejection, non-overlap acceptance, and rejected/cancelled exceptions.
- The lifecycle integration test also covers concurrent non-overlapping requests against a one-day balance to verify the employee mutex prevents over-reservation.
- Historical checkpoint `87ef1d6650384aadf4c26eab647a05f7244cbe25` was superseded by the verified code/test head recorded in Section 8.


## 8. Exact-head verification update — 2026-12-19

- **GAP-0122 code/CI acceptance CLOSED** on `ec8d0d4bd21a7cfe486b9e949c6425a2aad9ae7c`.
- Backend Tests run `50428021952` (#4032): **854 passed, 0 failed, 0 skipped**. The leave lifecycle PostgreSQL integration passed all 13 subtests, including fault-injection rollback for application reservation, approval balance/attendance writes, rejection/cancellation balance release, and approved-cancellation attendance restoration; concurrent overlap, balance reservation, approval and cancellation are single-winner.
- Frontend Build run `50428022063` (#992) and Tenant Migration PostgreSQL Integration run `50428022018` (#3373) both passed.
- Production/customer database, tenant migration rollout and live payroll operation were not performed. Authenticated HTTP E2E and deployment/role validation remain release gates.
