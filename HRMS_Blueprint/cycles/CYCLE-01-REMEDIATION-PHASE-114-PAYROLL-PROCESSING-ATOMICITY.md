# Cycle 01 Phase 114 — Payroll processing atomicity remediation

**Date:** 2026-12-14  
**Branch:** `feature/employee-joining-onboarding`  
**Canonical finding:** GAP-0106 (P1)  
**Disposition:** Source remediation committed; exact-head PostgreSQL CI verification pending. Do not close the gap yet.

## 1. Finding

The previous `payrollService.processRun` flow read payroll inputs, then separately deleted existing payslips, created replacements, updated payroll-run totals/status and marked approved leave encashments paid. A failure between these writes could leave a run with missing/partial payslips, stale totals or encashments marked paid without the corresponding completed payroll result.

## 2. Source remediation

- Moved run lookup, employee/salary/attendance/holiday/bonus/encashment reads, calculation, old-payslip deletion, replacement payslip insertion, payroll-run totals/status update and encashment status update into one Prisma interactive transaction.
- Set transaction isolation to PostgreSQL `Serializable` so concurrent conflicting processing attempts fail rather than silently committing inconsistent snapshots.
- Kept the run lookup and payroll-run update constrained by both `runId` and authenticated `companyId`.
- Restricted the final encashment status update to the selected employee ID set for that company.
- Added a disposable PostgreSQL integration subtest that injects a failure into replacement payslip insertion after the previous rows are deleted in-transaction, then verifies the previous payslip and draft run totals/status remain unchanged after rollback.

## 3. Verification

- The existing Payroll integration test already seeds two companies in one tenant database and verifies Company A payroll excludes Company B employees, salary-effective-date selection, LOP proration, PF/ESI ceilings and run lifecycle.
- CI workflow uses the dedicated non-owner `hrms_operational_app` database role for payroll and compliance integration.
- New exact-head CI for commit `94617f9d4a8d85410d0c0d4516e550a73b037293` is queued at report creation time.
- No payroll calculation formula changes were intended in this phase; the scope is transaction atomicity and rollback behavior.

## 4. Remaining Payroll work

- GAP-0138 P1: manual LOP edits must recalculate paid days, prorated earnings, gross, PF/ESI, net and parent run aggregates consistently.
- GAP-0081 P1: salary structure must be company-owned and active before salary-history mutation; salary-history reads need defensive same-company relation checks.
- GAP-0086 P2: Reports/Compliance/publication readers need independent employee-company child filtering even after company-owned run lookup.
- GAP-0107 P2: leave encashment must retain payslip traceability; current process only marks it paid and does not set `payslip_id`.
- GAP-0139 P2: publication must be idempotent and use durable delivery state to avoid repeat email sends.
- GAP-0145 P2: publication email copy claims a payslip attachment but the caller supplies no PDF buffer; either attach a correctly scoped PDF or correct the copy.
- Additional acceptance: authenticated route/permission matrix, concurrency tests, manual correction, statutory edge cases, salary revisions, rollback/retry, employee recipient binding and export/report reconciliation.

## 5. Safety and release

No production/customer database, salary data, bank data, payment provider, email provider, migration or deployment was accessed or changed. PR #7 remains Draft; `main` untouched. GAP-0106 remains Open until exact-head CI and repeat/concurrent processing acceptance pass.

## 6. Additional Payroll P1 remediation — salary structure ownership (GAP-0081)

- `setEmployeeSalary` now validates the target Employee Master and the selected salary structure against the authenticated `companyId`; salary structures with `deleted_at` set are rejected.
- Validation, closing the previous salary-history row and inserting the new salary row now execute in one Serializable Prisma transaction.
- Added `backend/test/payroll-salary-structure-ownership.test.js` for foreign employee rejection, foreign/deleted structure rejection before mutation, and successful same-company history write.
- Added a controller mapping for `SALARY_STRUCTURE_NOT_FOUND` so a foreign/deleted structure returns 404 rather than a generic server error.
- Salary-history reads now fetch the current salary structure separately using `id + authenticated company_id + deleted_at IS NULL`; a foreign/deleted relation is returned as null rather than exposed. Added a regression test for this read boundary.
- GAP-0081 remains open pending exact-head CI and authenticated API/PostgreSQL verification.
