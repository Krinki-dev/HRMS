# Cycle 01 — Source Audit Phase 37: Attendance legacy endpoint consumer inventory

**Date:** 2026-11-30 (Asia/Kolkata)  
**Workstream:** HRMS-D-004 / GAP-0071  
**Branch:** `architecture/postgres-tenant-isolation`  
**Protected branch:** `main` — untouched  
**Audit disposition:** Caller inventory partially completed; no source-code changes in this phase.

## 1. Objective

Continue GAP-0071 by identifying current first-party frontend consumers of the duplicate Attendance shift/holiday endpoints and compare them with the canonical Settings routes. Do not remove or redirect legacy endpoints until their consumers and compatibility requirements are sufficiently established.

## 2. Exact source evidence inspected

- `frontend/src/App.jsx`: the `/attendance/shifts` route renders `ShiftAssignmentPage`.
- `frontend/src/pages/attendance/ShiftAssignmentPage.jsx`: current branch version calls:
  - `GET /settings/shifts`
  - `POST /settings/shifts/:id/assign`
  It no longer calls `/attendance/shifts` or the old `/attendance/shifts/assign` path.
- `frontend/src/pages/settings/SettingsPage.jsx`: current settings UI calls the canonical `/settings/holidays`, `/settings/holidays/load-national`, `/settings/shifts` and corresponding update/delete routes.
- `frontend/src/pages/attendance/AttendanceDashboardPage.jsx`: its imports from `attendanceLeaveApi.js` use only `dashboard`, `getToday`, `getUnmarked`, `checkIn`, `checkOut` and `bulkMark`. No shift or holiday helper is called in this page.
- `frontend/src/services/attendanceLeaveApi.js`: still exports legacy shift and holiday helpers pointing at `/attendance/shifts` and `/attendance/holidays`. Export presence alone does not prove a live caller.
- `backend/modules/attendance/attendance.routes.js`: still mounts Attendance shift and holiday routes, including PUT/DELETE shift and POST national-holiday loading.
- `backend/modules/attendance/attendance.controller.js`: delegates these handlers to `svc.updateShift`, `svc.deleteShift` and `svc.loadNationalHolidays`.
- `backend/modules/attendance/attendance.service.js`: exports `getShifts`, `createShift`, `getHolidays`, `addHoliday` and `deleteHoliday`; it does **not** define `updateShift`, `deleteShift` or `loadNationalHolidays`.
- `backend/modules/settings/settings.routes.js`, `settings.controller.js` and `settings.service.js`: provide the canonical shift/holiday CRUD and national-holiday loading handlers. Shift assignment is exposed at `POST /settings/shifts/:id/assign`.

## 3. Findings

### GAP-0071 — narrowed, still Open

1. The current first-party shift assignment screen has been moved to the canonical Settings endpoints.
2. The current first-party Settings screen uses canonical Settings shift and holiday routes.
3. The inspected Attendance dashboard calls only attendance-record operations through `attendanceLeaveApi.js`; it does not call shift or holiday helpers.
4. The old `attendanceLeaveApi.js` still exports shift/holiday helpers. A complete repository-wide caller inventory is not proven by the files inspected in this phase; therefore, these exports and server routes must not yet be deleted.
5. The legacy Attendance route handlers for update shift, delete shift and load national holidays are currently wired to missing service methods. These operations will fail if invoked. Equivalent canonical Settings operations exist.
6. The remaining legacy Attendance shift/holiday endpoints duplicate functionality and create two competing API contracts. They should be handled in a planned compatibility change after a complete call-site search and any external-client compatibility decision.

**Risk:** dead or stale client helpers may silently continue to direct future code toward broken duplicate routes; existing external consumers, if any, could also depend on the old paths.

## 4. Recommended disposition

- Keep GAP-0071 **Open**.
- Do not delete the legacy route group or helper exports yet.
- Finish a repository-wide search on the working branch for imports/calls of every shift/holiday helper and direct `/attendance/shifts` or `/attendance/holidays` URL.
- Check route documentation, tests, integration clients and any published API contract for external dependencies.
- Then choose one deliberate outcome:
  1. preserve a compatibility adapter that delegates to the Settings service while enforcing the same authentication, permission, setup and company-ownership checks; or
  2. deprecate and remove the duplicate routes/helpers in a versioned cleanup with migration notes.
- Do not create a second business-logic implementation in Attendance.
- Add route-level tests proving the chosen contract, including cross-company rejection and role/permission enforcement.

## 5. Verification and boundaries

- This was a source-only audit; no application source, database schema, migration, deployment or customer data was changed.
- Branch-specific source was fetched directly from `architecture/postgres-tenant-isolation`. GitHub code search results were not treated as proof of branch consumers because the code-search endpoint indexes the default branch.
- The docs checkpoint `8c963c8e5b057307440a6a735796a1aac8aa317f` has successful Backend Tests and Tenant Migration PostgreSQL Integration runs: `46314386450` and `46314386447`. The earlier source head `32573389b9e1a5cfee00d24a54ff4dade179aa08` also had Backend Tests 296/296, migration integration 1/1 and frontend build success as recorded in Phase 36.
- These CI results do not close GAP-0071; there is no dedicated acceptance test for the legacy route contract yet.
- No production database, DDL, migration, deployment, payment or destructive operation was performed. `main` remains untouched.

## 6. Next exact tasks

1. Complete branch-wide frontend and backend consumer inventory for the legacy Attendance shift/holiday API helpers and paths.
2. Inspect API docs/tests and decide whether backward compatibility is required.
3. Implement one canonical compatibility/deprecation strategy and add route-level tests only after the inventory is complete.
4. Resume the broader HRMS-D-004 query-by-query ownership audit across the remaining modules, jobs, reports, exports and WebSockets.
5. Keep D-005 blocked until the canonical PostgreSQL migration baseline is independently verified.
