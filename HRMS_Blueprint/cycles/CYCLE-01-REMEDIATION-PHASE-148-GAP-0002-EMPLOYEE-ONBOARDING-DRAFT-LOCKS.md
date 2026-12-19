# Cycle 01 — Remediation Phase 148: GAP-0002 Employee onboarding-draft parent locks

**Date:** 2026-12-19  
**Repository:** `Krinki-dev/HRMS`  
**Branch:** `fix/gap-0002-onboarding-draft-locks-2026-12-19`  
**Pull request:** [#27](https://github.com/Krinki-dev/HRMS/pull/27)  
**Exact code/test head:** `cbc9841eb58650768bc6a7b9a71978607dd2accf`  
**Scope:** Employee links in onboarding drafts. This is a focused GAP-0002 continuation, not a full 87-model audit.

## Impact and assumptions

Onboarding drafts have a direct `company_id`, but may also reference an Employee. A same-company check on the Employee performed separately from the draft read/write does not keep the linked Employee's ownership stable if a concurrent administrative/data-repair/migration operation changes the Employee's company, status or deleted state.

- The draft's authenticated company comes from `req.user.companyId`; every draft query continues to include `company_id`.
- Existing status semantics are preserved: saveStep accepts active/probation/notice; getDraft and completeDraft require active; listDrafts exposes a linked employee ID only for a same-company, non-deleted Employee regardless of status.
- Linked Employee IDs are not trusted merely because they are stored on a company-scoped draft.

## Correction

- Added a transaction-bound `SELECT ... FOR SHARE` Employee parent lock filtered by `id + company_id + deleted_at IS NULL` and the operation's existing status policy.
- `getDraft`, `listDrafts`, `saveStep` and `completeDraft` now run their draft query and linked Employee ownership lock in one transaction.
- `listDrafts` locks linked Employee IDs in sorted order to reduce lock-order deadlocks when one company has several active drafts.
- Foreign/deleted linked employee IDs remain redacted as `null` in detail/list; save/completion fail closed if the linked Employee is not owned by the draft company.
- Draft completion now updates the draft within the same Serializable transaction as the linked Employee lock.

## Regression evidence

- Unit tests verify SQL predicates, status policy, lock ordering, foreign/inactive link rejection, hidden foreign IDs and fail-closed completion.
- Existing restricted-role two-company PostgreSQL integration verifies a Company A draft corrupted to reference a Company B Employee does not expose that employee ID and cannot be completed; same-company links remain accepted.
- Backend Tests run **50479483554** (#4218): **881 passed, 0 failed, 0 skipped**.
- Tenant Migration PostgreSQL Integration run **50479483769** (#3559): **passed**.
- No production/customer database, live migration or deployment was used.

## Disposition and limits

- `employee_onboarding_draft` remains **NEEDS_RECHECK**. The reviewed linked-Employee paths have focused evidence; expiry/cleanup workers, every lifecycle transition, imports/exports and all other mounted paths still require reconciliation.
- GAP-0002 / Issue #18 remains **OPEN P0**. The global matrix remains **70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED**.
- PR #24 merged at `949518599b8df39bfb8fa7e0352b776e4ce8a2e8`; PR #25 merged at `1705d718f1af3c5aa500581c7cea2ec3b2700492`; PR #26 merged at `60cd665e4c17c833b667ed6aecafc934ee540f38`; PR #27 remains open pending final-head review and merge.
- GAP-0004 remains on hold and was not touched.
