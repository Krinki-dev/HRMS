# Cycle 01 Phase 121 — Employee Exit / Full & Final branch reconciliation review

**Date:** 2026-12-15  
**Repository:** Krinki-dev/HRMS  
**Reviewed branch:** `feature/employee-lifecycle-exit-fnf`  
**Base reviewed:** `main` at `5c1a6c1c338ded30162e5920ed19b109a61213aa`  
**Disposition:** Do not merge this branch. Its useful exit/FnF capability is already present on main in a safer form, while the branch contains regressions.

## 1. Branch divergence

GitHub compare reports the branch as 17 commits ahead and 227 behind main, with six files in its changed-file set. The branch is not a safe whole-branch merge candidate.

## 2. What main already contains

At the reviewed main head, these paths already exist:
- `backend/modules/employees/employees.exit.controller.js`
- `backend/modules/employees/employees.exit.service.js`
- `backend/modules/employees/employees.routes.js`
- `backend/db-migrations/20261210_employee_fnf_approval_payment.sql`
- `backend/test/employee-exit-fnf.test.js`

The mainline implementation already exposes exit initiation, checklist, FnF preview, draft finalization, approval and payment recording. It includes the approval/payment controls and migration.

## 3. Regressions found on the old feature branch

### A. Separation of duties removed

Mainline `employees.exit.service.js` has `assertSeparationOfDuties`:
- a settlement creator cannot approve their own settlement;
- neither the creator nor the approver can record the payment;
- missing actor identity is rejected.

The feature branch removes these checks from both approval and payment. This is a financial-control regression and is not acceptable.

### B. Conditional state-transition guards weakened

Mainline uses conditional `updateMany` claims with expected prior status and verifies `count === 1` for approval and payment. The feature branch replaces those claims with unconditional `update` after a read. The transaction isolation level alone is not a substitute for an explicit state-transition guard and documented conflict mapping.

### C. Route authorization weakened

Mainline routes require the Payroll module and Payroll permissions for FnF preview/finalization/approval/payment. The feature branch routes these operations using only `employees.edit`. That broadens access and bypasses the intended Payroll entitlement/permission boundary.

### D. Migration idempotency weakened

Mainline migration guards creation of `fnf_settlements_status_check` using a named idempotent block. The feature-branch migration unconditionally adds the same check constraint, so rerunning it fails with a duplicate-constraint error. Mainline also retains the duplicate-settlement preflight and safe `legacy_review` treatment for historical rows.

### E. Tests are less complete

The feature-branch test file covers money arithmetic and company-scoped lookup helpers but omits explicit separation-of-duties, single-winner approval/payment, route permission, and migration repeatability assertions that are present or should be added to mainline acceptance.

## 4. Recommendation

- Keep `feature/employee-lifecycle-exit-fnf` out of any merge queue.
- Do not cherry-pick its service or migration changes.
- Treat current main as the source of truth for the exit/FnF implementation.
- If additional FnF work is needed, extend mainline with tests for SoD, state-transition races, role/permission enforcement and duplicate payment attempts; do not revive the weaker branch implementation.

## 5. Safety

No branch was deleted. No PR was merged. No production/customer database was accessed or changed.
