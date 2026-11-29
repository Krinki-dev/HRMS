# Cycle 01 Phase 35 — Attendance Prisma schema-contract correction

**Date:** 2026-11-30 (Asia/Kolkata)  
**Task:** HRMS-D-004 / GAP-0070  
**Status:** Fixed in source; exact-head CI verified

## 1. Changes

Aligned Attendance service and notification queries with the existing operational Prisma schema without adding columns or relations.

- Regularization submission now validates the employee by id + company_id + active/deleted state, queries duplicates by employee_id/date/status, and writes the schema-declared requested_checkin / requested_checkout fields only.
- Pending regularizations use a parameterized PostgreSQL join from regularization_requests.employee_id to employees.id, constrained by employees.company_id and deleted_at. This avoids the undeclared Prisma employee relation and prevents cross-company requests from being returned.
- Approval/rejection first resolve the request, then verify its employee belongs to the authenticated company before any attendance/request mutation.
- Regularization notification resolves the employee against company_id before looking up the user or dispatching a notification.
- Shift lookups now use employee_shifts.effective_from/effective_to, and read declared shifts.late_grace_mins / early_leave_mins.
- Shift creation writes late_grace_mins / early_leave_mins.
- Holiday creation supplies required year and uses recurring_yearly / applicable_branches.
- Overtime comp-off leave_balances creation no longer supplies nonexistent company_id.

## 2. Regression coverage

- Updated the previous regularization rejection test, which incorrectly asserted company_id on regularization_requests.
- Added positive schema-contract tests for submission, pending list, approval, shift lookup/create, holiday create and comp-off creation.
- Added negative cross-company tests for approval, rejection and notification.
- Added a PostgreSQL-backed CI test that executes the pending regularization join against the generated tenant schema.

## 3. Verification

Verified on source head 32573389b9e1a5cfee00d24a54ff4dade179aa08 (this head also includes the Phase 36 shift assignment/UI changes):
- Backend Tests: **296 passed, 0 failed, 0 skipped** — run 46314175038.
- Tenant Migration PostgreSQL Integration: **1 passed** — run 46314175021.
- Frontend Build: **passed** — run 46314175073.
- The PostgreSQL-backed pending-regularization SQL test ran as part of the backend suite; zero tests were skipped.

The backend workflow also ran Prisma client generation and pushed both Central and tenant test schemas before running tests.

## 4. Status

- GAP-0070: **Fixed — exact-head CI verified**.
- HRMS-D-004 remains In Progress; this closes only the Attendance schema-contract sub-scope.
- No DDL, migration, production DB, deployment, payment or customer-data operation occurred. main untouched.
