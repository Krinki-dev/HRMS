# Cycle 01 Phase 35 — Attendance regularization schema-contract correction

**Date:** 2026-11-30 (Asia/Kolkata)  
**Task:** HRMS-D-004 / GAP-0070  
**Scope:** application code and regression tests only; no DDL or migration

## Objective

Correct Attendance regularization service and notification code so all Prisma arguments match the existing `regularization_requests` model, while every operation proves the request's employee belongs to the authenticated company.

## Confirmed contract

The Attendance service must follow the current operational Prisma schema exactly. This increment is limited to code-only alignment:
- `regularization_requests`: no `company_id` or employee relation; fields are `requested_checkin` and `requested_checkout`.
- `employee_shifts`: no `deleted_at`; use `effective_from` and `effective_to` for active assignment selection.
- `shifts`: grace fields are `late_grace_mins` and `early_leave_mins`.
- `holidays`: requires `year` and uses `recurring_yearly` / `applicable_branches`, not `is_recurring` / `branch_id`.
- `leave_balances`: no `company_id` field.

Do not add fields or relations in this code-only increment.

## Required changes

1. Submission: validate employee by `id + company_id + deleted_at`; query duplicate request by `employee_id + date + status`; create only fields declared by the Prisma model.
2. Pending list: use a parameterized PostgreSQL join between `regularization_requests.employee_id` and `employees.id`, constrained by `employees.company_id` and `employees.deleted_at`; select employee display fields explicitly. Do not load other companies' request rows or use an undeclared Prisma relation.
3. Approval/rejection: load request by ID/status, then verify its `employee_id` belongs to the authenticated company before any attendance or request mutation. Foreign-company request must fail closed as NOT_FOUND.
4. Notification: load request by ID, independently resolve its employee under `company_id`, and do not use unsupported `company_id` or `include.employee` Prisma arguments.
5. Update existing attendance ownership tests that incorrectly assume `regularization_requests.company_id` exists. Add positive and negative contract tests.
6. Correct shift lookup/create fields to match `employee_shifts` and `shifts`; apply effective-date filtering instead of an undeclared `deleted_at` filter.
7. Correct holiday creation to supply the required year and use the declared recurring/branch fields.
8. Remove the undeclared `company_id` from overtime comp-off `leave_balances` create data after verifying the attendance employee and company leave type.
6. Keep writes consistent and ensure the request status cannot be changed if employee ownership validation fails. Do not broaden access to fix the schema mismatch.

## Acceptance criteria

- No Prisma query/create payload for `regularization_requests` contains undeclared `company_id`; no query includes an undeclared `employee` relation; field names match the schema.
- `employee_shifts` queries use only declared fields and effective dates; shift writes/reads use declared grace fields.
- Holiday creation uses declared fields and supplies required `year`.
- Comp-off balance creation contains only declared `leave_balances` fields.
- All company-scoped operations resolve employee ownership from the `employees` model.
- Cross-company submission, pending-list, approval, rejection and notification cases fail closed or return no result.
- Positive regularization submit/list/approve/reject, shift creation/lookup, holiday creation and comp-off tests exercise schema-valid payloads and company ownership.
- Node backend suite and exact-head CI pass; frontend build is checked if frontend files change.
- No schema, migration, production DB, deployment or customer-data action occurs.

## Explicit exclusions

- Adding a `company_id` column or employee relation.
- Composite foreign keys or other DDL.
- Reworking regularization workflow policy beyond the ownership/schema contract.
- Claiming authenticated production E2E or production readiness from unit/CI tests alone.

## Dependencies

- Phase 34 source audit and independent verification.
- Current operational Prisma schema as the source of truth.
- HRMS-D-005 canonical migration baseline remains separate and blocked.
