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
- Attendance check-in/check-out and Leave working-day calculation now constrain the related shift to the authenticated company and active (not deleted) shift rows; invalid shift queries are no longer silently swallowed.
- Controllers map duplicate approval attempts to a conflict/duplicate response rather than a generic server error.
- Attendance bulk-mark and Leave manual-accrual audit writes now use schema-declared `new_values` instead of the nonexistent `meta` field; Attendance returns an explicit auditLogged result.

Tests added/updated:

- `backend/test/attendance-tenant-ownership.test.js`: rejection ownership test now exercises the transaction wrapper; approval transaction ordering and already-decided behavior are covered.
- `backend/test/attendance-approval-atomicity.test.js`: covers comp-off accrual in the approval transaction, duplicate approval protection, and unsupported overtime type rejection.
- `backend/test/attendance-regularization-schema-contract.test.js`: disposable PostgreSQL failure-injection rollback, concurrent regularization/overtime replay (one winner, one comp-off credit), and foreign-company shift reader isolation.
- `backend/test/leave-company-scope.test.js`: effective-date/company-scoped shift selection and schema-backed leave audit fields.

**Disposition:** Source changes, unit regressions, disposable PostgreSQL rollback injection, concurrent replay tests and foreign-shift isolation test passed exact-head CI. GAP-0123 is Fixed for these scoped approval flows; broader Attendance legacy route/role policy and full HR workflow E2E remain open.

## 2. Payroll — GAP-0138

Implemented in source:

- Manual payslip edits now run in a Serializable Prisma transaction.
- LOP input is validated as a finite value between zero and working days, with up to two decimal places; invalid LOP is rejected before writes.
- Manual earnings, deductions and TDS inputs must be non-negative safe integers (whole paise).
- The salary record effective for the payroll month is reloaded with a same-company, active salary-structure predicate.
- A LOP edit recalculates paid days, salary proration (Basic, HRA, DA, TA, Special Allowance), gross, employee/employer PF and ESI, PT, total deductions and net salary.
- Payroll-run employee count, gross (including other earnings), deductions and net aggregates are recalculated from all run payslips in the same transaction.
- API validation errors are mapped to client validation/not-found responses.
- Payroll run processing now conditionally claims a draft run inside the Serializable transaction; concurrent processors cannot both process the same draft, and reprocessing an already processed run is rejected.
- Approved leave encashments are marked paid only when a payslip was generated, and their `payslip_id` is set in the same transaction.
- Payroll payslip lists, monthly/bank-transfer/statutory reports, update aggregates, deletion and publication now constrain child payslips to employees in the authenticated company. Compliance dashboard aggregates and PF/ESI/PT/TDS/LWF reports apply the same employee-company predicate.
- Payslip email copy now says the PDF is attached only when a PDF buffer is actually supplied; otherwise it directs the employee to the HRMS portal.

Tests added:

- `backend/test/payroll-lop-recalculation.test.js`: verifies proration and statutory arithmetic, parent run aggregate reconciliation, invalid LOP rejection before writes, and integer-paise amount validation.
- `backend/test/payroll-integration.test.js`: disposable PostgreSQL coverage for salary-structure ownership, LOP recalculation/aggregate reconciliation, encashment-to-payslip linkage, concurrent processRun single-winner behavior, and foreign-company payslip readers/publication.
- `backend/test/compliance-integration.test.js`: malformed foreign-employee payslips linked to a company run are excluded from compliance aggregates and reports.

**Disposition:** GAP-0106, GAP-0107, GAP-0138, GAP-0081 and GAP-0086 source remediations and their disposable PostgreSQL acceptance tests passed exact-head CI. GAP-0145 email-copy mismatch is also corrected. GAP-0139 publication delivery idempotency remains Open; Payroll is not production signed off. Salary calculations retain existing PF/ESI override semantics and statutory ceiling helpers; no new statutory policy was invented.

## 3. Existing release gates not closed by this phase

- Employee module is implemented with verification/P1 remediation still in progress; it is not production signed off.
- Payroll remains not signed off. GAP-0106 transaction atomicity, GAP-0081 salary-structure ownership, GAP-0086 report/compliance child-reader scoping, GAP-0107 encashment-to-payslip traceability, GAP-0139 publication idempotency and GAP-0145 PDF/email mismatch remain separate work items.
- Attendance broader shared Operational schema tenant-isolation proof, Attendance bulk-mark audit metadata issue (GAP-0112), Attendance API/legacy route contract (GAP-0071), and Leave atomicity (GAP-0122) remain outside this phase.
- CI must be checked against the final exact branch head before any readiness claim.

## 4. Exact-head verification result

All five GitHub Actions checks passed on code/test commit `4373e3519c08544b53de68b58515cc5a5e3b8793`:

- Backend Tests: **514 passed, 0 failed, 0 skipped**.
- Frontend Build: **passed**.
- Tenant Migration PostgreSQL Integration: **passed**.
- Tenant PostgreSQL Baseline Generation: **passed**.
- Infrastructure Compose Validation: **passed**.

The Backend Tests job includes disposable PostgreSQL coverage for Attendance approval rollback/concurrency and foreign-company shift isolation; Payroll processRun rollback/concurrency, salary-structure ownership, LOP recalculation, encashment linkage and foreign payslip isolation; and Compliance child-reader isolation.

**Remaining release gates:** Attendance still has separate open legacy route/role-policy and full HR workflow E2E items. Payroll publication delivery idempotency (GAP-0139) remains open. Shared Operational database two-company relational integrity and other cross-module release gates are not covered by this phase. Neither module is production signed off solely by this CI result.

No production/customer data was accessed or changed; no production migration was applied; no deployment occurred; `main` remains untouched.
