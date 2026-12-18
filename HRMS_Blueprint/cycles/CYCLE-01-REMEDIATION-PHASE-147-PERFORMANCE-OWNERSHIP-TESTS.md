# CYCLE-01 REMEDIATION PHASE 147 — PERFORMANCE CYCLE AND GOAL OWNERSHIP TESTS

**Date:** 2026-12-18  
**Repository:** Krinki-dev/HRMS  
**Branch:** fix/role-tenant-isolation-ci  
**PR:** #24 (open; not merged)  
**Verified code/test head:** `c0f3554d13cfe308f1a2156094bec033de2ed1d8`

## Changes

- `closeCycle` continues to resolve the cycle through `requireCompanyCycle(db, companyId, id)`, then performs a conditional `updateMany` with both cycle ID and company ID. A zero-row write returns `CYCLE_NOT_FOUND`.
- `approveGoal` verifies the approver is active, non-deleted and in the authenticated company; resolves the goal through a company-owned cycle; verifies the goal employee is active and belongs to the same company; then performs a conditional company-scoped `updateMany`.
- Both methods preserve their existing API response shape by fetching the updated row after the guarded write.
- Existing `finalizeAppraisal` continues to resolve the appraisal through a company-owned cycle and verifies the employee belongs to the same company before mutation.

## Regression tests

Added to `backend/test/performance-tenant-ownership.test.js`:

- Foreign-company cycle close performs no write.
- Foreign-company goal approval performs no write.
- Goal approval refuses a foreign-company employee before write.
- Existing foreign-company appraisal finalization test remains.

## Verification

At code/test head `c0f3554d13cfe308f1a2156094bec033de2ed1d8`:

- Backend Tests run `50206497768`: **817 passed, 0 failed, 0 skipped**.
- No frontend or migration files changed in this batch. Frontend Build and Tenant Migration PostgreSQL Integration both passed at preceding branch head `40516c41414941dca8e846ba9120e324c14968bd`.

## Disposition

GAP-0025 is fixed at source and backend-test verified. Authenticated API E2E for cycle close and goal approval remains follow-up evidence. No production/customer data, database, migration or deployment was accessed.
