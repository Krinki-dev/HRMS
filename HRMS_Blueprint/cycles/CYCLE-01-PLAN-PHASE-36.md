# Cycle 01 Phase 36 — Company-safe shift assignment and frontend contract repair

**Date:** 2026-11-30 (Asia/Kolkata)  
**Task:** HRMS-D-004 — operational query/ownership audit  
**Gaps:** GAP-0071 and GAP-0072  
**Scope:** Settings shift-assignment service, canonical Settings route, ShiftAssignmentPage contract and regression tests; no DDL

## Objective

Make the existing shift-assignment workflow use its canonical Settings endpoint and prevent a company administrator from assigning a shift to employees belonging to another operational company.

## Confirmed source contract

- Canonical endpoint: POST /settings/shifts/:id/assign.
- Settings service has assignShift(db, companyId, shiftId, { employeeIds, effectiveFrom }).
- Current assignShift validates the shift belongs to companyId but does not validate employeeIds against employees.company_id before changing employee_shifts.
- employee_shifts has employee_id, shift_id, effective_from and effective_to; it has no employee relation and no company_id.
- ShiftAssignmentPage currently calls POST /attendance/shifts/assign, which is not mounted, and expects shift_name / break_duration_mins / is_break_paid / is_overnight, which do not match the Settings service's shift response or current Prisma model.

## Required changes

1. In Settings service, validate the selected shift is active and belongs to companyId.
2. Normalize employeeIds to unique IDs and reject an empty list.
3. Inside a Prisma transaction, load all requested employees with id IN employeeIds, company_id = companyId, deleted_at = null and active status. If any requested employee is missing or outside the company, reject the entire request before writes.
4. Only after all employee IDs pass, update prior effective assignments and create the new effective-dated employee_shifts rows in the same transaction. Preserve history; do not rewrite employee or attendance records.
5. Update ShiftAssignmentPage to GET /settings/shifts and POST /settings/shifts/:shiftId/assign with the existing request contract.
6. Render only fields returned by the canonical Settings service and present in the Prisma shifts model (name, start_time, end_time, total_hours, late_grace_mins, early_leave_mins, week_offs, employeeCount).
7. Add positive, foreign-company, mixed-company, duplicate-ID and invalid-shift tests. Verify no employee_shifts write occurs when any employee is unauthorized.
8. Audit but do not delete the duplicate /attendance/shifts endpoints until all callers are inventoried; their missing controller-service methods remain a separate cleanup item.

## Acceptance criteria

- No shift assignment can reference an employee outside the authenticated company.
- Mixed valid/foreign employee input is all-or-nothing; no partial assignment.
- Shift lookup and employee ownership checks happen in the same transaction as assignment writes.
- Existing effective assignment history is retained.
- Frontend uses the mounted canonical Settings route and valid response fields.
- Backend tests and frontend build pass on the resulting exact source head.
- No schema, migration, production DB, deployment or customer-data operation occurs.

## Safety

No DDL or FK is added. The existing employee_shifts model lacks an employee FK; this phase enforces company ownership in the application transaction and records the remaining composite-FK/schema-baseline review under D-004/D-005.
