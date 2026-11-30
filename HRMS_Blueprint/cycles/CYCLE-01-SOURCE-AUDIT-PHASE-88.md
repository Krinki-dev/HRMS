# Cycle 01 — Phase 88 Leave and Attendance state-transition atomicity audit

**Date:** 2026-11-30  
**Repository:** `Krinki-dev/HRMS`  
**Working branch:** `architecture/postgres-tenant-isolation`  
**Scope:** Reconcile Leave application/balance/attendance state transitions and Attendance regularization/overtime approval writes. Static source inspection only.

## 1. Executive result

- Re-fetched current Leave and Attendance services/controllers/routes and master risk register.
- Found **GAP-0122 P1**: Leave application creation and approval/rejection/cancellation update application state, leave balances and (for approval) attendance in separate operations, not one database transaction.
- Found **GAP-0123 P2**: Attendance regularization approval and overtime-to-comp-off approval split related writes across separate operations without a transaction.
- Both findings are current-source defects; no runtime failure or data inconsistency was reproduced.
- Existing company/employee validation controls remain present. These findings concern atomicity, idempotency and concurrent state transitions, not a newly demonstrated cross-company access path.
- No tests, database, SQL or migration were run.

## 2. New GAP-0122 P1 — Leave application and entitlement state transitions are not atomic

### Current source evidence

- `leaveService.apply` validates employee, leave dates, overlap, company-owned active leave type and available balance. It then:
  1. creates a pending `leave_applications` row;
  2. separately calls `_updateBalance(... pendingDelta: days)`.
  These are sequential operations outside a transaction. If the balance update fails, a pending application remains without its pending entitlement reservation.
- `approveLeave` resolves a pending application through the employee's authenticated company and manager/HR predicate, then uses `Promise.all` for:
  1. updating application status to approved;
  2. decrementing pending and incrementing used balance;
  3. marking attendance as on-leave.
  These are independent writes, not one transaction.
- `rejectLeave` uses `Promise.all` for application status and pending-balance reversal.
- `cancelLeave` uses `Promise.all` for cancellation status and pending/used balance reversal.
- The read-before-write checks are not a concurrency-safe state transition. Concurrent approval/cancellation/retry can race between reading the current status and writing the new status/balance deltas. No conditional status update or transaction-level serialization is evident in these service methods.

### Impact

A database error, process interruption or concurrent request can leave application status, leave balance and attendance inconsistent. Examples include:
- pending application exists but pending balance was not reserved;
- application marked approved while balance or attendance update failed;
- application rejected/cancelled while balance remains pending/used;
- concurrent state transitions apply balance deltas more than once.

No such production incident is asserted; these are failure modes implied by the current write sequence.

### Required remediation

- Perform application creation + balance reservation in one transaction.
- Perform approval/rejection/cancellation + balance deltas + attendance changes in one transaction.
- Use a conditional state transition from the expected prior status (e.g. pending) and verify exactly one row changed before applying balance deltas.
- Prevent duplicate/replayed approvals and cancellations from applying entitlement deltas more than once.
- Define transaction isolation/locking strategy for concurrent applications against the same leave balance so two overlapping requests cannot both spend the same available balance.
- Keep company-scoped employee and leave-type predicates inside the transaction.

### Acceptance tests

1. Fault-inject failure after application insert and before balance reservation; assert no application or balance mutation commits.
2. Fault-inject each approval/rejection/cancellation write; assert application, balance and attendance all roll back.
3. Concurrently approve and cancel the same application; exactly one legal state transition and one balance delta may commit.
4. Concurrent applications against a balance just sufficient for one request; at most one succeeds.
5. Replay approval/rejection/cancellation; no duplicate balance delta.
6. Verify two-company isolation remains intact for employee and leave type.
7. Run only against disposable PostgreSQL after canonical baseline approval; do not use production data.

## 3. New GAP-0123 P2 — Attendance regularization and overtime approval are not atomic

### Current source evidence

- `attendanceService.approveRegularization` first fetches a pending request by ID/status, then verifies the linked employee belongs to authenticated company. It then uses `Promise.all` for:
  1. attendance upsert with regularized check-in/out;
  2. regularization request status/approver update.
  These writes are not enclosed in a transaction or conditional state transition.
- `attendanceService.approveOvertime` first resolves attendance through `employee.company_id = companyId`, then updates attendance overtime status. If type is `comp_off`, it separately upserts the company-owned CO leave balance. These writes are not enclosed in a transaction.
- Regularization submit validates the employee under company before creating the request; pending list uses parameterized SQL joining employees and filtering company + non-deleted state; approve/reject revalidate employee company. These are positive tenant controls.
- Overtime pending/read and approval lookup scope attendance through employee company; comp-off leave type lookup scopes company. These positive predicates do not guarantee atomicity.

### Impact

If one write succeeds and the next fails, the request/attendance state or overtime approval/leave entitlement can diverge. Repeated or concurrent approval can also apply a comp-off accrual more than once unless the state transition is guarded atomically.

### Required remediation

- Wrap attendance upsert + regularization status transition in one transaction; condition the request update on pending status and ensure one winner.
- Wrap overtime status update + comp-off balance upsert in one transaction.
- Add idempotency/conditional transition protection so retries cannot double-credit comp-off.
- Preserve company predicates for employee, attendance and leave type within the transaction.

### Acceptance tests

1. Fault-inject between regularized attendance write and request status update; assert full rollback.
2. Concurrently approve the same regularization request; exactly one transition.
3. Fault-inject between overtime status update and comp-off balance upsert; assert full rollback.
4. Replay/concurrently approve overtime as comp-off; only one accrual is applied.
5. Two-company foreign employee/request IDs remain rejected.

## 4. Existing tenant controls retained

- Leave apply validates employee and leave type under company.
- Leave approval/rejection resolves the application through an employee belonging to company and manager reporting relationship where applicable.
- Attendance regularization submit/approve/reject validates employee company; pending list uses a parameterized join to employees.
- Overtime approval scopes attendance through employee company and resolves the CO leave type by company.
- These controls are not a substitute for atomic writes and concurrency-safe state transitions.

## 5. Verification and safety

- Sources: `backend/modules/leave/leave.service.js`; `leave.controller.js`; `leave.routes.js`; `backend/modules/attendance/attendance.service.js`; `attendance.controller.js`; `attendance.routes.js`; `backend/prisma/schema.prisma`.
- No tests, runtime HTTP, Prisma validation/generation, SQL parsing/execution, DB/catalog query, migration, backup/restore, deployment, payment/provider, credential or destructive operation.
- No app source/test/schema/SQL changed. Documentation-only checkpoint; `main` untouched.
- **New canonical findings:** GAP-0122 P1 and GAP-0123 P2. No existing finding closed. `copyAllowed=false`.

**Next:** Continue remaining operational scalar reference review, then independently reconcile all 123 canonical findings and add transaction fault-injection/concurrency acceptance gates to the dependency-ordered roadmap.
