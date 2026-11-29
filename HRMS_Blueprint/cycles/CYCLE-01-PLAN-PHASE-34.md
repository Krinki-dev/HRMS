# Cycle 01 Phase 34 — Attendance regularization schema-contract audit

**Date:** 2026-11-30 (Asia/Kolkata)  
**Task:** HRMS-D-004 — operational ownership/query audit  
**Scope:** source and Prisma-schema audit only; no code, DDL or database changes

## Objective

Trace Attendance regularization from Prisma model through service, controller, notification and tests. Verify that every Prisma query field/relation exists in the generated operational schema and that company ownership is enforced through a trusted employee-to-company check.

## Source scope

- `backend/prisma/schema.prisma` — `regularization_requests` and `employees` models.
- `backend/modules/attendance/attendance.service.js` — submit, pending list, approve and reject.
- `backend/modules/attendance/attendance.controller.js` and routes.
- `backend/modules/notifications/event-notifier.service.js` — regularization decision notification.
- `backend/test/attendance-tenant-ownership.test.js` and related attendance ownership tests.

## Required analysis

1. Enumerate fields and relations declared on `regularization_requests`.
2. Compare every service/notifier Prisma argument with that model.
3. Check whether each write/read verifies `employee_id` belongs to authenticated `companyId`.
4. Determine whether current tests exercise the actual Prisma schema contract or only mock the query arguments.
5. Record exact failure paths, severity, safe remediation and required tests.

## Acceptance criteria

- Confirmed schema/service mismatches are recorded with source evidence.
- Do not infer a database column from a Prisma query argument.
- No email/body-supplied company ID is trusted.
- Proposed remediation must be possible with the current schema unless it explicitly requests D-005 migration work.
- Keep HRMS-D-004 In Progress until all modules, workers, reports/exports, raw SQL and Central role/catalog evidence are audited.
- No DDL, migration, production DB connection, deployment, payment, deletion or customer-data mutation.

## Initial source evidence

- Prisma `regularization_requests` model declares `id`, `employee_id`, date/time, reason, status and audit timestamps; it declares neither `company_id` nor an `employee` relation.
- Attendance service uses `company_id` in regularization create/find filters and includes `employee` in the pending query.
- Notification service also filters by `company_id` and includes `employee`.
- Existing test mocks assert a `company_id` filter without validating the generated Prisma model, so they do not detect the mismatch.

## Safety

Audit only. No application code or schema is changed in Phase 34. Any code remediation must be separately planned, reviewed and tested. The D-005 migration baseline remains blocked; do not create DDL as a shortcut.
