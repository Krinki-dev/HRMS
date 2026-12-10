# Cycle 01 Phase 34 — Attendance module schema and route/service contract audit

**Date:** 2026-11-30 (Asia/Kolkata)  
**Task:** HRMS-D-004 — operational query/schema ownership audit  
**Status:** Attendance source audit slice completed; broader D-004 remains In Progress

## 1. Scope reviewed

- backend/prisma/schema.prisma: regularization_requests, employee_shifts, shifts, holidays, leave_balances, attendance.
- backend/modules/attendance/attendance.service.js (full 592-line service).
- backend/modules/attendance/attendance.controller.js and attendance.routes.js.
- backend/modules/notifications/event-notifier.service.js regularization notification path.
- backend/test/attendance-tenant-ownership.test.js.
- frontend/src/pages/attendance/ShiftAssignmentPage.jsx and frontend/src/services/attendanceLeaveApi.js.

## 2. Confirmed findings

### GAP-0070 (P1) — Attendance service/notification Prisma schema contract drift

The service and notifier used fields/relations that do not exist in the generated operational Prisma schema. This causes Prisma validation failures on affected operations and/or silently disables shift selection where the error was swallowed.

Confirmed mismatches:
- regularization_requests declares no company_id and no employee relation. Its time fields are requested_checkin and requested_checkout; source used company_id, include.employee, requested_check_in and requested_check_out.
- employee_shifts declares effective_from / effective_to, but no deleted_at; check-in/out used the undeclared filter.
- shifts declares late_grace_mins / early_leave_mins; source used late_grace_minutes / early_grace_minutes.
- holidays requires year and declares recurring_yearly / applicable_branches; source wrote undeclared is_recurring / branch_id and omitted year.
- leave_balances declares no company_id; overtime comp-off creation supplied it.
- notifyRegularizationDecision repeated the unsupported company_id and employee relation assumptions.

Existing unit tests used permissive mocks and in one case asserted the unsupported company_id query. They did not validate the generated Prisma schema and therefore gave false confidence for these paths.

### GAP-0071 (P1) — Duplicate Attendance endpoint and frontend contract drift

- Attendance controller invokes svc.updateShift, svc.deleteShift and svc.loadNationalHolidays, but those methods are absent from attendance.service.js. The canonical equivalents do exist in settings.service.js and are mounted under /settings; this is a broken duplicate/legacy path, not a missing product capability across the whole backend.
- ShiftAssignmentPage.jsx calls POST /attendance/shifts/assign, which is not mounted. The canonical route is POST /settings/shifts/:id/assign.
- ShiftAssignmentPage.jsx reads shift_name, break_duration_mins, is_break_paid and is_overnight; the canonical Settings service returns the Prisma-backed name, start_time, end_time, late_grace_mins, early_leave_mins, total_hours, parsed week_offs and employeeCount fields.
- Phase 36 aligns the page with the canonical Settings API; duplicate Attendance endpoint cleanup remains separate until all callers are inventoried.

### GAP-0072 (P1) — Shift assignment lacks employee company-ownership validation

- settings.service.assignShift verifies that the selected shift belongs to companyId, but before the fix it did not verify that each employeeId belongs to the same company.
- employee_shifts has no company_id and no employee relation; employee_id is a scalar and the only Prisma relation is to shifts. Consequently the service could create or close assignments for an employee from another company if a caller supplied that employee UUID.
- Phase 36 adds an employee lookup constrained by company_id, active status and deleted_at, validates the entire requested ID set before writes, checks for inconsistent existing cross-company assignments, and performs assignment writes inside a transaction.
- This is a source-confirmed authorization gap. No production exploitation or customer-data impact has been established.

## 3. Phase 35 remediation initiated

A separate independently verified code-only plan was created:
- CYCLE-01-PLAN-PHASE-35.md
- CYCLE-01-PLAN-VERIFICATION-PHASE-35.md

Source changes committed on the working branch:
- 88657ec128af59a3822ba76fa0c500f3c8d82096 — regularization schema fields and company ownership resolution.
- 93fd2154bcea97b99c5b14b9575e42c282a4b034 — notification employee ownership resolution.
- a7156868742ec95b6c17dd17e23e3e38af92cfa0 — effective-dated shift lookup, declared shift/holiday fields and comp-off balance payload.
- Regression tests: 790241d2d148fb10098e39875c51f4503bea63d3, 5318387748db7b392348c35ebf28a3d6e3c6924d, 9d9b767d3fd57b3d990d260b25aa8e7149790397, c8676f08e31262a24e53e2db129f967988eeb4bf.

The pending regularization list now uses a parameterized PostgreSQL join to the employee table, constrained by the authenticated company, rather than an undeclared Prisma relation. Approval/rejection and notification resolve the request employee against the authenticated company before mutation/dispatch.

## 4. Verification status at report creation

- Static source re-fetch confirms the old unsupported regularization relation/field names, shift deleted_at, old grace-period names, holiday fields and comp-off company_id were removed from the affected service paths.
- Added schema-contract unit tests for regularization submit/list/approve/reject, notification ownership, effective shift lookup, shift creation, holiday creation and comp-off creation.
- Added a disposable PostgreSQL CI integration test that executes the pending-regularization SQL join against the generated tenant schema.
- Exact-head Backend Tests and Tenant Migration PostgreSQL Integration for c8676f08e31262a24e53e2db129f967988eeb4bf were in progress at report creation. Do not claim them passed until their final conclusions are fetched.
- Frontend source was not changed by Phase 35; its build remains tied to the latest frontend source commit/run, not the current backend-only head.

## 5. Remaining work and project status

- GAP-0070: code correction committed; exact-head CI and PostgreSQL SQL-join execution are pending.
- GAP-0071: Open. Design/implement the missing shift update/delete, shift assignment and national-holiday behavior; reconcile frontend shift response fields with the actual schema. Do not invent holiday calendars or assignment-history semantics.
- HRMS-D-004 remains In Progress. This Attendance slice does not close the 82-model operational query audit, workers, reports/exports, WebSockets, composite same-company FK feasibility, Central deployed-role ownership/BYPASSRLS or live catalog verification.
- GAP-0068 remains Open/Blocked on Central multi-company membership mapping and trusted legacy backfill.
- HRMS-D-005 remains Blocked on the canonical PostgreSQL migration baseline. No DDL was created or executed.

## 6. Safety

No production database was connected. No SQL/DDL/migration was applied. No deployment, payment, credential change, destructive action or customer-data mutation occurred. main remains untouched.


---

## 7. Verification addendum — Phase 35/36 exact-head CI (2026-11-30)

The follow-on source corrections and regression tests were verified on head 32573389b9e1a5cfee00d24a54ff4dade179aa08:
- Backend Tests: 296 passed, 0 failed, 0 skipped (run 46314175038).
- Tenant Migration PostgreSQL Integration: 1 passed (run 46314175021).
- Frontend Build: passed (run 46314175073).

GAP-0070 is now Fixed — exact-head CI verified. GAP-0072 is now Fixed — exact-head CI verified. GAP-0071 is partially addressed by switching ShiftAssignmentPage to the canonical Settings API; duplicate Attendance endpoints still require caller inventory and cleanup. The current source-level Attendance audit is therefore not a complete Attendance module sign-off, and HRMS-D-004 remains In Progress.
