# Cycle 01 — Phase 94: P1 workflow ownership, authorization and atomicity revalidation

**Date:** 2026-12-01  
**Repository:** `Krinki-dev/HRMS`  
**Branch:** `architecture/postgres-tenant-isolation`  
**Scope:** Static source/test review for selected P1 findings covering Performance, Assets, Payroll, Expenses, Automation, Recruitment and Leave. No test execution or runtime/database operation.

## 1. Executive result

Phase 94 re-fetched current service, controller, route and test source for nine selected P1 findings. It refined the matrix dispositions and acceptance criteria for GAP-0025, GAP-0027, GAP-0081, GAP-0083, GAP-0088, GAP-0089, GAP-0104, GAP-0106 and GAP-0121, and separately recorded GAP-0122's Leave lifecycle atomicity defect.

No new canonical GAP ID was created and no finding was closed. The source-to-test review remains static; the tests were inspected, not run.

## 2. Current source findings

### GAP-0025 — Performance cycle/goal/appraisal company ownership

The current service resolves:
- cycle close through `requireCompanyCycle(db, companyId, id)`;
- goal approval through an active approver in the company and a goal whose cycle belongs to the company;
- appraisal finalization through an appraisal whose cycle belongs to the company.

The earlier source-level missing-parent validation is therefore addressed in the reviewed methods. Existing `performance-tenant-ownership.test.js` includes a negative appraisal-finalization test, but does not directly cover foreign cycle close or foreign goal approval.

**Disposition:** Fixed at source — Awaiting focused regression verification. Do not close until the missing tests and exact-head E2E/CI evidence are captured.

### GAP-0027 — Asset return allocation employee binding

`returnAsset` validates the asset by `asset_id + company_id`, but retrieves the active allocation using only `asset_id`. It does not independently verify that the allocation's employee remains in the same company or is active. It then updates allocation and asset status as separate writes.

The existing Assets ownership suite tests rejection of a foreign asset, not a deliberately mismatched allocation/employee relation.

**Required proof:** reject foreign, deleted and inconsistent employee/allocation relations; add two-company negative tests and make allocation return plus asset-state transition atomic.

### GAP-0081 — Payroll salary structure ownership

`setEmployeeSalary` validates the target employee against the authenticated company, then closes the current salary record and creates a new record using caller-supplied `salary_structure_id` without resolving that structure's company or active state. The close and create are also separate writes.

**Required proof:** validate structure by ID + company + non-deleted state before any mutation; perform old-record close and new-record create in one transaction; test foreign/deleted structure and injected failure.

### GAP-0083 — Expense claim item membership and atomic approval

`approveClaim` correctly resolves the claim through its employee's company. However, when the caller supplies `approveItems`, each item is updated by `itemId` alone; it is not constrained by `claim_id`. Item writes and final claim status update are separate operations. A foreign claim's item ID could therefore be altered while approving another claim in the same tenant database, and partial failures can leave inconsistent totals/status.

**Required proof:** bind every item mutation to the selected claim, validate the exact submitted item set, bound approved amounts, use a transaction and conditional pending→approved transition, and test cross-claim item IDs, replay/concurrency and injected failure.

### GAP-0088 — Automation task visibility and sensitive result access

Both the root automation router and `/management` sub-router use authentication and company-scoped task queries, but the reviewed task list/detail/input routes do not enforce HR role, creator or assignee authorization. Task formatting can expose `resultData`, logs and captcha images to any authenticated user in the company. The HR allowlist in the root router is applied to KYC endpoints, not the generic task routes.

**Required proof:** owner-approved role/creator/assignee policy; company + actor-scoped reads and input actions; minimize/redact sensitive result data and captcha; audit access; test HR, creator, ordinary employee and foreign-company users on both mounts.

### GAP-0089 — Automation task cancellation

Both root and management cancellation handlers update `automation_tasks` by task ID alone. Unlike the other task handlers, cancellation does not first check company ownership; it also has no actor authorization, allowed-state predicate or conditional affected-row check.

**Required proof:** conditional update scoped by task ID, authenticated company, authorized actor/role and cancellable state; test foreign-company ID, unauthorized actor, terminal state and concurrent/replayed cancellation.

### GAP-0104 — Recruitment requisition reference ownership

`createRequisition` and `updateRequisition` persist caller-supplied department, designation and branch IDs without verifying active same-company ownership. Candidate conversion later copies department/designation from the job's requisition, so an invalid reference can propagate into employee creation.

**Required proof:** validate every non-null reference by ID + company + active state before create/update; test foreign/deleted IDs and conversion propagation.

### GAP-0106 — Payroll processing atomicity

`processRun` reads a company-owned payroll run, then independently deletes old payslips, creates replacement payslips, updates payroll-run totals/status and marks leave encashments paid. There is no transaction or conditional claim of an allowed run state; concurrent calls or mid-flight failure can produce partial or duplicated payroll state.

**Required proof:** one database transaction for the complete processing unit, conditional state transition/claim and idempotent retry; inject failure at every write and test concurrent process calls plus payslip/encashment/run invariants.

### GAP-0121 — Recruitment candidate job ownership

`addCandidate` writes caller-supplied `jobId` directly to `candidates.job_id` without resolving the job posting's company, deleted state or open status. Candidate list/detail are company-scoped, but create does not prove the referenced job belongs to that company.

**Required proof:** require a non-deleted, open job posting owned by the authenticated company before create; test foreign, missing and closed jobs and verify conversion uses only a validated job/requisition chain.

### GAP-0122 — Leave lifecycle atomicity and balance concurrency

Leave apply creates the application and then separately increments pending balance. Approve/reject/cancel perform status, balance and attendance changes as independent writes (some with `Promise.all`). The balance check and pending reservation are not an atomic guarded operation, allowing concurrent applications to overdraw a balance; failures can desynchronize application state, balances and attendance.

**Required proof:** transactional lifecycle with conditional state transitions; atomic balance reservation/guard; attendance updates in the same transaction; concurrency, replay and fault-injection tests for application/balance/attendance invariants.

## 3. Test evidence reviewed

- `performance-tenant-ownership.test.js` contains negative tests for cross-company appraisal finalization and selected goal/cycle ownership, but not foreign cycle close or goal approval.
- `assets-tenant-ownership.test.js` checks foreign asset rejection and foreign employee allocation; it does not test an active allocation whose employee-company relation is corrupt/mismatched.
- `ownership-regression.test.js` covers selected Employee, Payroll, Attendance and Training ownership paths, but does not exercise salary-structure assignment, expense claim item membership, payroll process atomicity or Leave lifecycle concurrency.
- No dedicated Expenses claim approval, Recruitment reference ownership, or Automation task actor/cancellation ownership test was found in the current backend test inventory.

These are coverage observations, not claims that no incidental assertions exist elsewhere. No tests were run in this phase.

## 4. Matrix and phase disposition

The matrix now records current source behavior, test coverage classification and finding-specific acceptance actions for the selected findings. GAP-0025 is marked Fixed at source — Awaiting focused regression verification; the other reviewed findings remain Open.

No finding was closed and no new ID was created.

## 5. Safety

No application source, test, Prisma schema, SQL or migration file was changed. No tests were executed; no server boot, HTTP/browser request, database/catalog query, SQL execution, migration, backup/restore, deployment, payment/provider call, credential access or destructive operation occurred. Only audit documentation was updated. `main` remains untouched; `copyAllowed=false`.

**Phase 94 conclusion:** selected P1 workflow ownership and data-integrity gaps are now tied to current source and test evidence. Full audit and release readiness remain In Progress.
