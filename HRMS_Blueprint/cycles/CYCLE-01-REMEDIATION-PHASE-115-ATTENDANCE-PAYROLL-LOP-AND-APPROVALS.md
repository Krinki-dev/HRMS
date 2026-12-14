# Cycle 01 Remediation Phase 115 — Attendance approvals and Payroll LOP recalculation

**Date:** 2026-12-14  
**Branch:** `feature/employee-joining-onboarding`  
**PR:** #7 (Draft)  
**Scope:** Employee Attendance approval integrity and Payroll manual LOP recalculation.  
**Safety:** No production/customer database, migration, deployment, payment, email delivery, or protected `main` branch operation was performed.

## 1. Attendance — GAP-0123

Implemented in source:

- Regularization approval now uses one Prisma interactive transaction at Serializable isolation.
- The pending request is claimed with a conditional `updateMany(where: { id, status: 'pending' })`; attendance is upserted only when exactly one pending request was claimed.
- Regularization rejection now uses the same transactional, conditional pending-state transition.
- Overtime approval now requires an eligible pending overtime record, conditionally claims `ot_status = 'pending'`, and commits status/type plus any comp-off balance accrual in one Serializable transaction.
- Replayed/concurrent approval attempts fail with `ALREADY_DECIDED` instead of crediting comp-off again.
- Overtime API contract remains `pay | comp_off`; unsupported values fail closed.
- Attendance check-in/check-out shift lookups now constrain the related shift to the authenticated company and active (not deleted) shift rows.
- Controllers map duplicate approval attempts to a conflict/duplicate response rather than a generic server error.

Tests added/updated:

- `backend/test/attendance-tenant-ownership.test.js`: rejection ownership test now exercises the transaction wrapper; approval transaction ordering and already-decided behavior are covered.
- `backend/test/attendance-approval-atomicity.test.js`: covers comp-off accrual in the approval transaction, duplicate approval protection, and unsupported overtime type rejection.

**Disposition:** Source changes and regression tests committed. GAP-0123 remains Open until exact-head CI passes and disposable PostgreSQL concurrency/failure-injection acceptance is completed. The current tests do not claim to prove a live two-company PostgreSQL deployment.

## 2. Payroll — GAP-0138

Implemented in source:

- Manual payslip edits now run in a Serializable Prisma transaction.
- LOP input is validated as a finite value between zero and working days, with up to two decimal places; invalid LOP is rejected before writes.
- Manual earnings, deductions and TDS inputs must be non-negative safe integers (whole paise).
- The salary record effective for the payroll month is reloaded with a same-company, active salary-structure predicate.
- A LOP edit recalculates paid days, salary proration (Basic, HRA, DA, TA, Special Allowance), gross, employee/employer PF and ESI, PT, total deductions and net salary.
- Payroll-run employee count, gross (including other earnings), deductions and net aggregates are recalculated from all run payslips in the same transaction.
- API validation errors are mapped to client validation/not-found responses.

Tests added:

- `backend/test/payroll-lop-recalculation.test.js`: verifies proration and statutory arithmetic, parent run aggregate reconciliation, invalid LOP rejection before writes, and integer-paise amount validation.

**Disposition:** Source changes and regression tests committed. GAP-0138 remains Open until exact-head CI and real disposable PostgreSQL integration acceptance pass. Salary calculation rules retain the existing payroll engine's PF/ESI override semantics and statutory ceiling helpers; no new statutory policy was invented.

## 3. Existing release gates not closed by this phase

- Employee module is implemented with verification/P1 remediation still in progress; it is not production signed off.
- Payroll remains not signed off. GAP-0106 transaction atomicity, GAP-0081 salary-structure ownership, GAP-0086 report/compliance child-reader scoping, GAP-0107 encashment-to-payslip traceability, GAP-0139 publication idempotency and GAP-0145 PDF/email mismatch remain separate work items.
- Attendance broader shared Operational schema tenant-isolation proof, Attendance bulk-mark audit metadata issue (GAP-0112), Attendance API/legacy route contract (GAP-0071), and Leave atomicity (GAP-0122) remain outside this phase.
- CI must be checked against the final exact branch head before any readiness claim.

## 4. Exact-head verification result

All five GitHub Actions checks passed on code/test commit `31590b58adc14d3bd30384b6480885e70790ea11`:

- Backend Tests: **503 passed, 0 failed, 0 skipped**.
- Frontend Build: **passed**.
- Tenant Migration PostgreSQL Integration: **passed**.
- Tenant PostgreSQL Baseline Generation: **passed**.
- Infrastructure Compose Validation: **passed**.

The Backend Tests job ran the new manual-LOP PostgreSQL integration subtest against the disposable PostgreSQL tenant database as part of the 503 passing tests. The attendance approval and audit regression tests also passed. Documentation-only updates may follow this verified code/test commit; no executable changes were made after it.

**Remaining acceptance limits:** Attendance approval transaction concurrency/failure injection still needs a dedicated disposable PostgreSQL test. Full two-company Operational tenant isolation, all Attendance/Leave integrations, Payroll report/compliance child scoping, leave encashment traceability and publication idempotency remain separate gates.

No production/customer data was accessed or changed; no production migration was applied; no deployment occurred; `main` remains untouched.
