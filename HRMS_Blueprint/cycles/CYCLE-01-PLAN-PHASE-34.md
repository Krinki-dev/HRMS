# Cycle 01 Phase 34 — Attendance module schema and route/service contract audit

**Date:** 2026-11-30 (Asia/Kolkata)  
**Task:** HRMS-D-004 — operational ownership/query audit  
**Scope:** source and Prisma-schema audit only; no code, DDL or database changes

## Objective

Trace the Attendance module from Prisma models through service, controller, routes, notifications and frontend API usage. Verify that every Prisma field/relation exists, every controller method has a service implementation, every frontend API path is mounted, and company ownership is enforced through a trusted employee-to-company check.

## Source scope

- `backend/prisma/schema.prisma` — `regularization_requests` and `employees` models.
- `backend/modules/attendance/attendance.service.js` — submit, pending list, approve and reject.
- `backend/modules/attendance/attendance.controller.js` and routes.
- `backend/modules/notifications/event-notifier.service.js` — regularization decision notification.
- `backend/test/attendance-tenant-ownership.test.js` and related attendance ownership tests.
- `frontend/src/pages/attendance/ShiftAssignmentPage.jsx` and `frontend/src/services/attendanceLeaveApi.js`.

## Required analysis

1. Enumerate fields and relations declared on `regularization_requests`.
2. Compare regularization, shift, holiday and comp-off service arguments with the declared Prisma fields and relations.
3. Compare every attendance controller method with service exports and every frontend attendance API path with mounted routes.
4. Check whether each read/write verifies employee ownership against authenticated `companyId`.
5. Determine whether current tests exercise the actual Prisma schema contract or only mock query arguments.
6. Record exact failure paths, severity, safe remediation and required tests.

## Acceptance criteria

- Confirmed schema/service mismatches are recorded with source evidence.
- Do not infer a database column from a Prisma query argument.
- No email/body-supplied company ID is trusted.
- Proposed remediation must be possible with the current schema unless it explicitly requests D-005 migration work.
- Keep HRMS-D-004 In Progress until all modules, workers, reports/exports, raw SQL and Central role/catalog evidence are audited.
- No DDL, migration, production DB connection, deployment, payment, deletion or customer-data mutation.

## Initial source evidence

- Prisma `regularization_requests` has no `company_id` or employee relation and declares `requested_checkin` / `requested_checkout`; service/notifier use unsupported fields, relation includes and underscore variants.
- `employee_shifts` has no `deleted_at`; check-in/out query it with that unsupported filter. `shifts` declares `late_grace_mins` / `early_leave_mins`, while service writes/reads `late_grace_minutes` / `early_grace_minutes`.
- `holidays` requires `year` and declares `recurring_yearly` / `applicable_branches`; service writes unsupported `is_recurring` / `branch_id` and omits required `year`.
- `leave_balances` has no `company_id`; Attendance overtime comp-off upsert includes it in create data.
- Controller calls `svc.updateShift`, `svc.deleteShift` and `svc.loadNationalHolidays`, but those methods are absent from `attendance.service.js`. Frontend ShiftAssignmentPage calls `POST /attendance/shifts/assign`, but no matching route is mounted.
- Existing mocks assert unsupported arguments and do not validate the generated Prisma model, so they do not detect these contract failures.

## Safety

Audit only. No application code or schema is changed in Phase 34. Any code remediation must be separately planned, reviewed and tested. The D-005 migration baseline remains blocked; do not create DDL as a shortcut.
