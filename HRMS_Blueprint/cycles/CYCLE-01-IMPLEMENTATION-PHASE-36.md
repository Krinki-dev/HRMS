# Cycle 01 Phase 36 — Company-safe shift assignment and frontend contract repair

**Date:** 2026-11-30 (Asia/Kolkata)  
**Task:** HRMS-D-004 / GAP-0071 / GAP-0072  
**Status:** Source changes committed; exact-head CI verified

## 1. Changes

### Settings shift assignment ownership

The canonical Settings shift assignment service now:
- Deduplicates employee IDs and rejects an empty list or invalid effective date.
- Runs validation and writes in a Prisma transaction.
- Verifies the selected shift belongs to the authenticated company, is active and is not soft-deleted.
- Loads every requested employee with id IN requested IDs, company_id = authenticated company, status = active and deleted_at = null.
- Rejects the entire request if even one requested employee is missing or belongs to another company; no partial writes occur.
- Checks existing open assignments for inconsistent cross-company shift ownership and fails closed.
- Only after validation, closes prior effective assignments and creates the new employee_shifts rows inside the same transaction.

### ShiftAssignmentPage frontend contract

- Shift list now loads from the canonical GET /settings/shifts route.
- Assignment now posts to POST /settings/shifts/:shiftId/assign using employeeIds and effectiveFrom.
- UI now displays schema/service-backed shift fields: name, start_time, end_time, total_hours, late_grace_mins, early_leave_mins and employeeCount. It no longer expects nonexistent shift_name, break_duration_mins, is_break_paid or is_overnight.

## 2. Tests

Added settings-shift-assignment-ownership.test.js covering:
- Foreign-company employee rejection before writes.
- Mixed valid/foreign IDs are all-or-nothing.
- Duplicate IDs are deduplicated.
- Valid multi-employee assignment uses one transaction.
- Existing cross-company assignment conflict fails closed.
- Foreign/inactive/unavailable shift and empty list rejection.

## 3. Verification

Verified on source head 32573389b9e1a5cfee00d24a54ff4dade179aa08:
- Backend Tests: **296 passed, 0 failed, 0 skipped** — run 46314175038.
- Tenant Migration PostgreSQL Integration: **1 passed** — run 46314175021.
- Frontend Build: **passed** — run 46314175073.

## 4. Remaining work

- GAP-0072: **Fixed — exact-head CI verified**.
- GAP-0071: **Partially addressed**. ShiftAssignmentPage now uses the canonical Settings endpoint and schema-backed fields. Duplicate Attendance routes still reference missing Attendance service methods for updateShift, deleteShift and loadNationalHolidays. The canonical Settings equivalents exist; audit all callers before removing or forwarding the legacy duplicate routes.
- HRMS-D-004 remains In Progress. This increment does not complete the wider operational query, worker, export, WebSocket, composite-FK or Central app-role/catalog audit.
- No DDL or migration was created/executed. No production DB, deployment or customer-data operation occurred. main untouched.
