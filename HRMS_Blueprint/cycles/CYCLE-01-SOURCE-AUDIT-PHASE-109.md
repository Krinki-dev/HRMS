# Cycle 01 — Phase 109: Leave and Attendance transaction-integrity revalidation

**Date:** 2026-12-01 (Asia/Kolkata)  
**Repository:** `Krinki-dev/HRMS`  
**Branch:** `architecture/postgres-tenant-isolation`  
**Scope:** Revalidate GAP-0122 and GAP-0123 against current Leave/Attendance services, route authorization and focused tests. Static source/test-inventory review only.

## 1. Executive result

- **GAP-0122 P1 remains Open:** Leave application, approval, rejection and cancellation still coordinate application status, balance deltas and attendance through separate database operations. There is no encompassing transaction or conditional prior-state transition.
- **GAP-0123 P2 remains Open:** Attendance regularization approval and overtime/comp-off approval still perform multiple writes without a transaction or atomic pending-state claim.
- Existing company/employee authorization predicates remain present in the reviewed service paths and route permission gates. This phase does not identify a new cross-company disclosure path; the unresolved risk is consistency, idempotency and concurrency.
- The current source gives stronger concrete evidence for replay: overtime approval does not require `ot_status: 'pending'` in its initial lookup, and every successful comp-off approval increments accrued balance. A repeated approval can therefore add comp-off more than once.
- No new GAP ID and no closure. No tests were executed.

## 2. Exact source and test evidence

| File | Blob SHA | Evidence |
|---|---|---|
| `backend/modules/leave/leave.service.js` | `7b7355f78d3693b26ca5fe38d4c115a13a2fc3ab` | Apply checks overlap/balance, creates application, then separately reserves pending balance. Approve/reject/cancel use independent Promise.all writes for status and balance; approval also writes attendance. `_updateBalance` is a separate upsert. |
| `backend/modules/attendance/attendance.service.js` | `85731d1ae50931f10ae51cf85987c58f9c7c4983` | Regularization approval uses Promise.all for attendance upsert + request update. Overtime approval loads attendance without pending-status predicate, updates status, then separately increments comp-off balance. |
| `backend/modules/leave/leave.routes.js` | fetched at Phase 109 | Leave approve/reject routes require setup-complete + leave.edit; apply/cancel require setup-complete. |
| `backend/modules/attendance/attendance.routes.js` | fetched at Phase 109 | Regularization and overtime approval routes require attendance.edit; module/auth middleware is applied to the router. |
| `backend/test/leave-tenant-ownership.test.js` | `f04be7d8e63a19f2131117c5e323e75d789d1c91` | Covers employee/company ownership, leave list permission and balance scoping; no transaction/fault-injection/concurrency/replay tests. |
| `backend/test/attendance-regularization-schema-contract.test.js` | `f0535af62591f2991476ccea52a5e5f500e6c9f7` | Covers declared schema fields, pending-list company join and foreign employee rejection. Approval mocks assert write arguments but not transaction/atomicity; overtime mock asserts comp-off upsert shape only. |
| `backend/test/attendance-tenant-ownership.test.js` | `ec4cfa5440321996ad563eed18103d639ad8be2e` | Covers employee/company ownership for check-in/out, bulk mark and regularization submission/rejection; no concurrent approval or comp-off replay test. |

## 3. GAP-0122 — P1 — Leave application and entitlement transitions are not atomic

**Status:** Open — current source reconfirmed.

### Current behavior

1. `apply` checks employee/company, leave type, overlap and available balance; creates a pending application; then separately calls `_updateBalance` to reserve pending days. A failure between the two writes leaves an application without its balance reservation. Concurrent requests can both pass overlap/available-balance reads before either creates/reserves.
2. `approveLeave` reads a pending application, then uses Promise.all for application status update, pending-to-used balance delta and attendance-on-leave writes. No transaction joins them; update is by application ID without a conditional `status = pending` predicate.
3. `rejectLeave` similarly combines status and pending-balance reversal through Promise.all after a separate pending read.
4. `cancelLeave` reads the application and status, then separately updates cancellation state and pending/used balance. The update is by ID and does not condition on the previously read status.
5. `_updateBalance` uses an upsert with atomic increments, but that does not make the application status + balance + attendance workflow atomic or prevent duplicate deltas after two callers both pass the prior-state read.

### Required acceptance

- Transactionally combine application creation + pending reservation.
- Transactionally combine approval/rejection/cancellation state transition + balance delta + attendance mutation.
- Use compare-and-set/conditional state updates from the expected prior status and require exactly one row to transition before applying deltas.
- Serialize or lock balance reservation so two overlapping applications cannot both spend the same available entitlement.
- Fault-inject every write boundary; test concurrent apply, approve-vs-cancel, duplicate approve/reject/cancel and exact one-time balance deltas.
- Preserve company-scoped employee and leave-type checks within the transaction.

## 4. GAP-0123 — P2 — Attendance regularization and overtime approval are not atomic

**Status:** Open — current source reconfirmed and replay condition sharpened.

### Current behavior

- `approveRegularization` reads a pending request by ID/status, validates the linked employee under company, then uses Promise.all for attendance upsert and request status update. The status update is by ID only, with no pending-state compare-and-set.
- `rejectRegularization` reads pending status and validates employee company, then updates by request ID only. Concurrent approve/reject can both pass the initial read.
- `approveOvertime` finds attendance by ID and employee company but does not require `ot_status = pending`; it updates overtime status, then separately looks up the company's CO leave type and upserts accrued comp-off balance.
- A repeated or concurrent `comp_off` approval can increment the balance again because the current lookup does not restrict to pending and the accrual upsert increments on each call.
- No transaction links attendance/request state to the balance mutation.

### Required acceptance

- Regularization: transactionally claim pending request with a conditional update; require one winner; update attendance in the same transaction.
- Rejection: use a conditional pending-state transition to prevent approve/reject races.
- Overtime: require pending state in the atomic claim; transactionally update attendance status and apply comp-off accrual exactly once.
- Fault-inject between every write; run concurrent approve/reject and repeated comp-off approval; assert exactly one legal transition and one accrual.
- Preserve employee/company and leave-type/company predicates.

## 5. Positive controls and test limitations

- Leave apply validates employee/company and company-owned active leave type; overlap query joins through employee company.
- Leave approval/rejection predicates include employee company and manager reporting relationship where applicable.
- Attendance regularization validates the linked employee/company before writes; pending list uses a parameterized company join.
- Overtime lookup scopes through employee company; CO leave type lookup scopes by company.
- These controls do not establish transaction atomicity or idempotency.
- Existing tests are ownership/schema-contract mocks. No transaction fault injection, concurrency barrier, replay test or end-to-end approval flow was identified in the inspected files. No tests were executed.

## 6. Audit status and safety boundary

- GAP-0122 P1 and GAP-0123 P2 remain Open; no new GAP ID and no canonical finding closed.
- Static source/test-inventory inspection only. No HTTP requests, tests, database/catalog access, SQL/migration, payroll/leave mutation, deployment, payment/provider or customer-data operation.
- No application source, test, Prisma schema or SQL file changed. Documentation-only audit; protected `main` untouched; `copyAllowed=false`.

**Phase 109 conclusion:** Leave and Attendance have company-ownership controls in the reviewed paths, but related business-state writes remain non-atomic. The most actionable repeat-credit case is overtime comp-off approval, which lacks a pending-state guard before incrementing accrued balance. Keep GAP-0122/0123 open until disposable-PostgreSQL fault-injection and concurrency acceptance passes.
