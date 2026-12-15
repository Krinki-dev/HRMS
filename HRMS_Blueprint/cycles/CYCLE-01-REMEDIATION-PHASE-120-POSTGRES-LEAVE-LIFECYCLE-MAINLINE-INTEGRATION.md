# Cycle 01 Phase 120 — PostgreSQL leave lifecycle mainline integration

**Date:** 2026-12-15  
**Repository:** Krinki-dev/HRMS  
**Integration branch:** integration/hrms-mainline-2026-12-15 (created from current main)  
**Draft PR:** #13 — PostgreSQL leave lifecycle atomicity  
**Status:** Employee-bound attendance provenance hardening is verified by exact-source-head backend and tenant PostgreSQL CI. Release gates remain open.

## 1. Why a main-based integration branch was created

The old employee-joining branch is substantially diverged from main. A whole-branch merge would overwrite newer Employee, Payroll, Attendance and Recruitment code already merged to main. This slice is therefore ported independently from a fresh main-based branch.

A key preservation decision: main's existing leave-day calculation includes effective-dated employee shift assignments and branch-specific holiday applicability. The older feature-branch leave-day helper did not preserve all of that behavior. The integration keeps main's semantics and extracts them into a shared working-date helper for both calculation and attendance marking.

## 2. Changes in this slice

- Added a company-scoped employee leave mutex model. Its composite foreign key binds (company_id, employee_id) to the employee; the schema declares the composite unique key needed by Prisma.
- Wrapped leave application, overlap checks, balance reservation and application creation in one transaction. Concurrent applications serialize on the employee mutex row.
- Added an idempotent PostgreSQL exclusion migration using btree_gist to reject overlapping active leave ranges at the database boundary.
- Made approval and rejection single-winner transactions. Made cancellation atomically update application status, balances and attendance.
- Added attendance provenance fields so approved leave records the originating application and prior attendance status. Cancellation restores the previous status or deletes only rows created by leave approval.
- Enforced attendance provenance at the database boundary with a composite `(employee_id, leave_application_id)` foreign key to `(employee_id, id)` on leave applications. The migration test verifies PostgreSQL rejects an attendance row linked to another employee's leave.
- Added migration tests and a PostgreSQL leave lifecycle integration suite covering concurrency, balance reservation, approval/rejection/cancellation, attendance restoration and rollback.
- Wired BASELINE_TEST_DATABASE_URL into backend CI so the four baseline migration tests run rather than silently skip.

## 3. Migrations

- `20261214_employee_leave_locks.sql`
- `20261214_leave_attendance_provenance.sql`
- `20261214_leave_overlap_exclusion.sql`

The migration README documents ordering and rollout preconditions. All migrations must be reviewed against the canonical PostgreSQL operational baseline and populated-data inventory before deployment.

## 4. Verification

The initial PR CI run caught a Prisma one-to-one composite relation declaration issue. The schema now declares the required composite unique key on employee_leave_locks(company_id, employee_id), and the migration creates that index idempotently.

The lifecycle test dates were also aligned to working weekdays under main's existing Saturday/Sunday default week-off behavior; the older branch's Saturday-working assumption was not carried over.

Exact-head PR validation on `e0663e558ed777157f1423e976c8bf5fc2e11e74` passed:
- Backend Tests: **525 passed, 0 failed, 0 skipped** (run `49437087390`).
- Tenant Migration PostgreSQL Integration: passed (run `49437087401`).
- Prisma client generation, Central/tenant schema push, and all three leave migrations applied twice successfully within the backend job.
- No frontend source files changed in this slice; frontend build was not triggered by this PR.

A further integrity hardening changed the attendance provenance FK to the employee-scoped composite `(employee_id, leave_application_id)` relation, added a PostgreSQL test that rejects cross-employee attendance links, and added the matching Prisma unique key. The first run exposed a malformed conditional SQL block; that was replaced with an idempotent drop/recreate of the named composite constraint. Corrected exact-source-head CI on `eb428b9ca994340bd7cec00e4da9e13997330eb7` passed:
- Backend Tests: **525 passed, 0 failed, 0 skipped** (run `49437572313`).
- Tenant Migration PostgreSQL Integration: passed (run `49437572290`).
- Both leave-attendance provenance migration applications succeeded, and the PostgreSQL integration test rejected a cross-employee attendance link.

Documentation-only commits follow that verified source head; the current PR head is `0fdc3270a28c8ff9708c3281707456d21b6b8930`.

The integration branch is 27 commits ahead and 0 behind main; GitHub reports the draft PR mergeable. Keep it Draft until exact-head CI, operational migration baseline, populated-data preflight and P0 tenant-isolation gates are reviewed.

## 5. Remaining release gates

- Shared Operational public-schema tenant isolation remains open.
- Canonical PostgreSQL operational baseline and upgrade-path review remain open.
- Tenant storage lifecycle remains open.
- Review existing overlapping leave rows before applying the exclusion constraint.
- Verify the migration role can install/use btree_gist and the runtime role is least-privileged.
- No production/customer database migration or deployment was performed.
