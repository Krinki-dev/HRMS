# Cycle 01 — Remediation Phase 146: GAP-0002 Employee nested profile ownership locks

**Date:** 2026-12-19  
**Repository:** `Krinki-dev/HRMS`  
**Branch:** `fix/open-gaps-batch-2026-12-19`  
**Pull request:** [#25](https://github.com/Krinki-dev/HRMS/pull/25)  
**Exact code/test head:** `929b8cc63c8717255279e99eedccae8cbc9a1047`  
**Scope:** Employee education, family/nominee and previous-employment child-resource ownership. This is a focused GAP-0002 continuation, not a full 87-model audit.

## Impact and threat model

The Employee nested resources inherit ownership through `employee_id`; their child tables do not independently carry the authenticated `company_id`. A user with the relevant Employees permission and knowledge of an employee or child UUID could target nested resources. The existing parent check alone did not keep the parent ownership state stable for the entire child operation, leaving a race if an administrative repair, migration or other concurrent writer changed the Employee's company/status/deleted state after the preflight read.

**Assumptions**
- `companyId` comes from authenticated `req.user.companyId` after auth and `requireCompanyContext`; request body, query and URL values cannot override it.
- Only active, non-deleted employees are valid parents for these routes.
- Concurrent administrative/data-repair/migration reassignment is within the defensive threat model even though it is not a normal tenant route.
- The child ID must belong to the exact Employee ID in the URL; matching a child UUID alone is insufficient.

## Correction

- Added a shared transaction helper that selects the parent Employee by `id + company_id + status='active' + deleted_at IS NULL FOR SHARE`.
- Applied the lock to education, family/nominee and previous-employment list, create, update, delete and bulk-replacement paths; nominee-total reads are also performed under the lock.
- Child updates/deletes use `id + employee_id + deleted_at IS NULL` and require exactly one affected row, returning opaque `NOT_FOUND` otherwise.
- Bulk replacement retains one Serializable transaction and holds the parent lock for the complete soft-delete/reinsert sequence.
- Address operations already used the same transaction-held parent lock and remain covered by the nested-resource suite.

## Regression evidence

- Unit tests verify parent lock order/predicates, reject foreign parents before child access, reject missing/foreign child IDs, and preserve atomic bulk-replacement behavior.
- Restricted-role two-company PostgreSQL integration verifies foreign-parent denial, child-ID substitution denial across employees, unchanged Company B child rows, and positive Company A operations.
- Backend Tests run **50477465012** (#4204): **873 passed, 0 failed, 0 skipped**. The new nested lock and child-substitution subtests executed and passed.
- Tenant Migration PostgreSQL Integration run **50477465022** (#3545): **passed**. No migration was applied to a customer or production database.
- An earlier run exposed five outdated bulk-test mocks that lacked the new `$queryRaw` parent-lock method. The mocks were corrected; the final exact-head run above is green.

## Disposition and limits

- `employee_addresses`, `employee_education`, `employee_family` and `employee_prev_employment` remain **NEEDS_RECHECK**, not VERIFIED. This batch proves the scoped nested paths only.
- GAP-0002 / Issue #18 remains **OPEN P0**. The global matrix remains **70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED**; remaining models, API/service/worker/raw-SQL/import/export paths, and all 17 NOT_ASSESSED dispositions still require evidence.
- GAP-0082 is fixed for the reviewed nested Employee paths, but that does not close GAP-0002.
- PR #24 is already merged into `main` at `949518599b8df39bfb8fa7e0352b776e4ce8a2e8`; PR #25 remains open pending final diff/check review and merge authorization sequence.
- No production/customer database, live migration, deployment, external provider or destructive operation was used.
- GAP-0004 remains on hold and was not touched.
