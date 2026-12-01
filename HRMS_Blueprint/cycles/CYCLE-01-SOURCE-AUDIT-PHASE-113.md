# Cycle 01 — Phase 113: Performance appraisal and goal-weightage concurrency audit

**Date:** 2026-12-01 (Asia/Kolkata)  
**Repository:** `Krinki-dev/HRMS`  
**Branch:** `architecture/postgres-tenant-isolation`  
**Scope:** Reconcile Performance company-scope controls and inspect uniqueness, concurrency and state-transition integrity for goals and appraisals. Static source/schema/test-inventory review only.

## 1. Executive result

- Existing GAP-0025 is retained for its historical company-ownership mutation defects. Current inspected Performance service has positive company guards on cycle/employee reads and selected goal/appraisal writes. The inspected ownership test covers selected cross-company rejection cases, but it does not prove complete authorization, race safety or lifecycle correctness. No closure is recommended.
- **GAP-0133 P2 added:** Self and manager appraisal submissions use read-then-create/update logic without a database uniqueness constraint on `(employee_id, cycle_id, type)` or an atomic upsert. Concurrent first submissions can create duplicate appraisal rows; concurrent resubmissions can overwrite each other's data.
- **GAP-0134 P2 added:** Goal creation reads existing weightage, sums it in application code, then inserts separately. Concurrent requests can both pass the 100% check and create combined goal weightage above 100%. The Prisma model has no database constraint enforcing the aggregate.
- Existing `performance-tenant-ownership.test.js` covers selected company/cycle ownership cases, not duplicate appraisal or weightage concurrency. No Performance frontend service file was found at the guessed `frontend/src/services/performanceApi.js` path; UI/API route completeness remains outside this focused pass.
- No tests were executed.

## 2. Evidence

| File | Blob SHA | Observation |
|---|---|---|
| `backend/modules/performance/performance.routes.js` | `7e537ecd4f2f8b1b4293ccd2c75c4e6e027fa241` | Auth and module gate are present; goal/self-appraisal routes use authentication-only middleware and rely on service employee identity scoping. |
| `backend/modules/performance/performance.controller.js` | `67944d101fcc33aab383a564cab9e73b73a8ca32` | Passes authenticated company and employee/user identity into service methods. |
| `backend/modules/performance/performance.service.js` | `8e3cef15dff7e8335532cc608009314e785c699a` | Goal weightage is read/summed before separate create; self/manager appraisal use findFirst then update-or-create. |
| `backend/prisma/schema.prisma` | `39fb35175b4daa6767d1575bc6f8eef8e3449066` | `performance_goals` has no aggregate weightage constraint; `appraisals` has no unique key on employee/cycle/type. |
| `backend/test/performance-tenant-ownership.test.js` | `de3c6fed0d97f30ea1ed288eedac7220e640d3bd` | Selected company/cycle negative tests; no concurrency or uniqueness coverage. |

## 3. GAP-0133 — P2 — Concurrent appraisal submissions can create duplicate records

**Status:** Open — source/schema race window confirmed; no runtime concurrency reproduction performed.

### Finding

Both `submitSelfAppraisal` and `submitManagerAppraisal` first query for an existing row matching employee, active cycle and appraisal type. If none is found, they create a new row; if one is found, they update it. The Prisma `appraisals` model declares no unique constraint on `(employee_id, cycle_id, type)`.

Two concurrent first submissions can both observe no row and both create, resulting in duplicate self or manager appraisals for the same employee/cycle/type. Repeated concurrent submissions can also race updates and cause last-writer-wins loss of ratings/comments.

### Required remediation and acceptance

- Add a database-enforced unique constraint on `(employee_id, cycle_id, type)` after deduplicating any existing data and confirming type-domain rules.
- Use an atomic upsert or handle unique-conflict retry with deterministic update semantics.
- Define whether resubmission is allowed after submitted/finalized state; enforce explicit state transitions and prevent edits after finalization unless policy permits.
- Disposable PostgreSQL tests with a concurrency barrier: two simultaneous first self submissions yield one row; two manager submissions yield one row; concurrent resubmission behavior is deterministic; finalized appraisal cannot be silently overwritten.

## 4. GAP-0134 — P2 — Concurrent goal creation can exceed 100% cycle weightage

**Status:** Open — source-confirmed check/insert race; no runtime concurrency reproduction performed.

### Finding

`createGoal` reads all existing goals for the employee and cycle, sums their weightage, compares the requested new weightage against 100%, and then performs a separate create. There is no transaction/lock or database-level aggregate enforcement. Two concurrent requests can both read the same prior sum and both pass, while their combined inserts exceed 100%.

The `performance_goals` Prisma model has no unique or other database constraint that can enforce the aggregate sum. The current ownership tests do not cover this race.

### Required remediation and acceptance

- Serialize weightage allocation per employee/cycle using a suitable transaction/locking or maintained aggregate design; ensure concurrent writes cannot exceed the policy cap.
- Validate weightage bounds and reject non-finite/negative values as part of the same atomic operation.
- Define how edits to an existing goal recalculate remaining available weightage.
- Disposable PostgreSQL test: seed 80% existing weightage, issue two concurrent 15% creates; exactly one succeeds and total remains ≤100%. Add concurrent update/delete cases and invalid numeric boundary tests.

## 5. Existing GAP-0025 disposition

- Current service includes company/cycle/employee checks in inspected methods; `performance-tenant-ownership.test.js` has six focused negative tests.
- This does not establish complete object-level authorization, manager/reporting-line policy, atomic appraisal state transitions, goal-weightage invariants, browser workflows or exact-head integration execution.
- Retain GAP-0025 until the entire module contract and acceptance suite is verified. GAP-0133 and GAP-0134 are separate integrity mechanisms and are not duplicates of the historical ownership finding.

## 6. Verification boundary

- Static route/controller/service/schema/test-inventory inspection only.
- No tests, browser, HTTP, DB/catalog, SQL/migration, deployment or customer-data operations.
- No application source, tests, Prisma schema or SQL changed.
- Documentation-only audit; `main` untouched; `inventoryOnly = true`; `copyAllowed = false`.
- Performance remains Not Assessed pending integration/concurrency tests and full UI/API coverage.
