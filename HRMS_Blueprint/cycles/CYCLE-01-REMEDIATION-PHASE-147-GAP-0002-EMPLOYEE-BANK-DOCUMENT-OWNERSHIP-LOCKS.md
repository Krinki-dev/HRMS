# Cycle 01 — Remediation Phase 147: GAP-0002 Employee bank/document ownership locks

**Date:** 2026-12-19  
**Repository:** `Krinki-dev/HRMS`  
**Branch:** `fix/gap-0002-next-batch-2026-12-19`  
**Pull request:** [#26](https://github.com/Krinki-dev/HRMS/pull/26)  
**Exact code/test head:** `815320f2162b5abead7cf83d3bfada5c3cfe8d71`  
**Scope:** Employee bank-account and employee-document child resources. This is a focused GAP-0002 continuation, not a full 87-model audit.

## Impact and threat model

`employee_bank_accounts` and `employee_documents` inherit company ownership through `employee_id`; neither child table has its own `company_id`. The service previously performed parent lookups separately from several child reads/writes, so a concurrent company reassignment or soft deletion could invalidate the preflight result before the child operation completed. Bank update/delete also needed the child ownership predicate on the final mutation, not only the initial lookup.

**Assumptions**
- `companyId` is sourced from authenticated `req.user.companyId`; it is not accepted from request body/query as an authority.
- Existing bank/document business rules continue to permit non-deleted employees regardless of active/terminated status; the new parent lock preserves the existing non-deleted predicate rather than introducing a new status restriction.
- Concurrent administrative/data-repair/migration reassignment is in scope for defensive locking.
- A child UUID must belong to the exact Employee UUID supplied by the route.

## Correction

- Added a transaction-bound parent Employee `FOR SHARE` lock filtered by `id + company_id + deleted_at IS NULL`.
- Bank-account list/create/update/delete paths hold the parent lock for the complete child operation. Existing advisory transaction lock remains in place to serialize primary-account changes.
- Bank update/delete mutations now use `id + employee_id + deleted_at IS NULL` and require exactly one affected row.
- Employee document list/create/verify/file lookup/delete paths hold the same parent lock inside the operation transaction.
- Document deletion is conditional on `id + employee_id + deleted_at IS NULL` and fails closed on zero affected rows.
- Document creation now explicitly connects the already-validated Employee relation and supplies schema-required non-null string fields with empty-string defaults when optional form values are absent.

## Regression evidence

- Unit tests verify parent lock ordering/predicates, primary-account serialization, conditional bank writes, document read/write locking, verification audit sequencing and missing-parent denial.
- Restricted-role two-company PostgreSQL integration verifies foreign-parent denial, foreign bank/document child-ID substitution denial, unchanged Company B records and same-company Company A positive controls.
- Backend Tests run **50478827452** (#4213): **881 passed, 0 failed, 0 skipped**. New bank/document ownership tests executed and passed.
- Tenant Migration PostgreSQL Integration run **50478827488** (#3554): **passed**.
- An earlier run exposed three test issues: two legacy document-security mocks lacked transaction support; one integration assertion supplied a foreign object URL and therefore reached storage validation before the parent check; and the positive document-create path exposed the missing Prisma Employee relation connection. Those were corrected. A separate payroll test also failed once with `RUN_ALREADY_PROCESSING`; the final exact-head run above passed the entire backend suite with zero failures.

## Disposition and limits

- `employee_bank_accounts` and `employee_documents` remain **NEEDS_RECHECK**, not VERIFIED. The reviewed nested operations have focused evidence, but the complete model lifecycle, imports/exports and all mounted paths remain to be reconciled.
- GAP-0002 / Issue #18 remains **OPEN P0**. The global matrix remains **70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED**.
- GAP-0082 is fixed for the reviewed nested Employee paths; that does not close GAP-0002.
- PR #25 merged into `main` at `1705d718f1af3c5aa500581c7cea2ec3b2700492`; PR #26 remains open pending final exact-head review and merge.
- No production/customer database, live migration, deployment, provider operation or destructive action was used.
- GAP-0004 remains on hold and was not touched.
