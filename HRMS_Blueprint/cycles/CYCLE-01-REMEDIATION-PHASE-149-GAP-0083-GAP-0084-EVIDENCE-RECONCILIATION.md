# Cycle 01 — Remediation Phase 149: GAP-0083 and GAP-0084 evidence reconciliation

**Date:** 2026-12-19  
**Repository:** `Krinki-dev/HRMS`  
**Branch:** `fix/gap-0083-expense-approval-atomicity-2026-12-19`  
**Pull request:** pending creation after documentation reconciliation  
**Evidence head:** `a4f3aa79fe20ab07669ceb01bae6423583698451`

## GAP-0083 — Expense approval item/claim binding (P1)

Current `backend/modules/expenses/expenses.service.js` already contains the required source correction:
- Claim ownership is resolved by a SQL join from `expense_claims` to `employees`, constrained by `claim.id + employee.company_id + employee.deleted_at IS NULL`.
- The loaded claim is bound to the resolved `employee_id`.
- When `approveItems` is supplied, duplicate IDs are rejected and the complete supplied ID set is checked against `expense_items.id IN (...) + claim_id` before any mutation.
- Each item write is conditional on `id + claim_id`; zero affected rows reject the operation.
- Item decisions and the claim transition occur in one Prisma transaction. The final claim update is a compare-and-set on `id + employee_id + status='pending'`; stale decisions fail and roll back item changes.
- Rejection uses the same company-owned employee binding and pending-state compare-and-set.

**Integration evidence:** `backend/test/expenses-company-ownership.integration.test.js` includes foreign-company item-ID tampering and a mixed valid/foreign item list. The latter asserts both item records and the parent claim remain unchanged after rejection.

## GAP-0084 — Asset branch ownership (P2)

Current `backend/modules/assets/assets.service.js` validates a supplied branch before asset creation using `branches.id + company_id + is_active=true + deleted_at IS NULL`; an invalid/foreign branch fails closed before insert.

**Integration evidence:** `backend/test/assets-company-ownership.integration.test.js` proves a foreign-company branch is rejected and an active same-company branch is accepted.

## Exact-head verification

PR #27 exact head `a4f3aa79fe20ab07669ceb01bae6423583698451` includes the current expense/asset source and integration tests:
- Backend Tests run #4221: **881 passed, 0 failed, 0 skipped**.
- Tenant Migration PostgreSQL Integration run #3562: **passed**.
- The named expense and asset ownership subtests executed and passed in the backend log.

## Disposition

- GAP-0083 and GAP-0084 are **FIXED** for the reviewed source paths and evidence above.
- This is an evidence/register reconciliation only; no source code was changed for these two findings in this phase.
- GAP-0002 / Issue #18 remains **OPEN P0** at 70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED. These two GAP dispositions do not close the 87-model audit.
- PR #24, #25, #26 and #27 have been merged; the current working branch is based on the latest `main` after PR #27.
- GAP-0004 remains on hold. No production/customer database, live migration or deployment was used.
