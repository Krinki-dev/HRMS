# CYCLE-01 REMEDIATION PHASE 148 — TRAINING LIFECYCLE OWNERSHIP WRITES

**Date:** 2026-12-18  
**Repository:** Krinki-dev/HRMS  
**Branch:** fix/role-tenant-isolation-ci  
**PR:** #24 (open; not merged)  
**Implementation head:** `37693eec26d7a6f958d8e807a3f60c75952140f3`

## Changes

- Training update now performs its final mutation with `id + company_id + deleted_at IS NULL` and checks the affected-row count inside a transaction.
- Training deletion now uses a company-bound conditional `updateMany` rather than an ID-only update.
- Nomination batches now run in a transaction after validating the company-owned Training and the complete set of Employee IDs. A foreign/missing Employee aborts before any nomination is written.
- Attendance marking now runs in one transaction, validates the company-owned Training and all Employee IDs, binds existing attendance updates to `id + training_id + employee_id`, and binds the Training completion transition to `id + company_id + deleted_at IS NULL`.
- Feedback submission now runs in a transaction, validates the company-owned Training and Employee, and binds an existing feedback update to `id + training_id + employee_id`.
- Existing read-side feedback filtering and nomination/attendance count filtering remain in place.

## Regression coverage added/extended

- Unit tests cover conditional Training deletion, foreign Employee nomination rejection, foreign Employee attendance rejection, foreign Employee feedback rejection, and a zero-row company-bound Training update.
- Restricted-role PostgreSQL integration now covers foreign-company Training update/delete rejection, foreign Employee feedback submission rejection, same-company Training update, same-company attendance marking and completion, and same-company feedback update.
- Existing two-company integration coverage continues to test foreign nomination, nomination removal, attendance and feedback-reader isolation.

## Verification status

- The source and test changes are committed on the PR branch at the implementation head above.
- **Exact-head CI is pending / not yet reported.** No Backend Tests, Frontend Build or Tenant Migration PostgreSQL Integration result is claimed for this head.
- Authenticated HTTP/API E2E remains outstanding.
- GAP-0026 must remain open until exact-head CI, the restricted-role PostgreSQL suite and relevant authenticated API checks pass.
- `training_certificates` remains NOT_ASSESSED; this phase does not establish its active consumer, lifecycle or ownership disposition.
- This is selected Training lifecycle evidence, not full Training module certification and not completion of Issue #18's 87-model isolation audit.

## Safety boundary

No production/customer database, storage, migration, deployment or live provider operation was used. PR #24 remains unmerged; Issue #18 remains OPEN P0.
