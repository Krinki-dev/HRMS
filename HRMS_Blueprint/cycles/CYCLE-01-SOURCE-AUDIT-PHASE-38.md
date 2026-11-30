# Cycle 01 — Source Audit Phase 38: Attendance/Settings authorization contract

**Date:** 2026-11-30 (Asia/Kolkata)  
**Workstream:** HRMS-D-004 / Attendance authorization / GAP-0071  
**Branch:** `architecture/postgres-tenant-isolation`  
**Disposition:** Source-confirmed authorization contract drift; no code changes.

## 1. Objective

While tracing the legacy Attendance shift/holiday routes, compare their permission checks with the canonical Settings routes and the actual role names/permission templates supplied by the repository.

## 2. Source evidence

- `backend/modules/attendance/attendance.routes.js` protects shift/holiday writes with `checkPermission('attendance', 'create'|'edit'|'delete')`. It does not apply `requireAdminRole` or `requireSetupComplete`.
- `backend/modules/settings/settings.routes.js` protects shift/holiday writes with `requireSetupComplete`, `requireAdminRole` and `checkPermission('settings', ...)`.
- `backend/modules/settings/settings.routes.js` defines `requireAdminRole` as the exact strings `company_admin`, `hr_manager`, `super_admin`.
- `backend/modules/auth/auth.service.js` places `user.role?.name` directly into the access-token and user payload role field; it does not normalize these names to the allowlist values in the inspected functions.
- `backend/prisma/seed.js` seeds the role names `Super Admin`, `HR Admin`, `HR Manager`, `Manager`, `Employee` and `Accountant`. The seeded `HR_ADMIN_PERMISSIONS` grants attendance view/create/edit but denies settings permissions. The seeded `ALL_PERMISSIONS` gives Super Admin full settings permissions.
- `backend/shared/middleware/permission.js` has a separate hard-coded admin bypass list: `super_admin`, `admin`, `hr_admin`, `Super Admin`, `Admin`. This list does not match the Settings route allowlist or all seeded role labels.
- `backend/modules/roles/roles.service.js` also exposes a Manager template with attendance create/edit enabled and settings permissions disabled. This differs from the seeded `MANAGER_PERMISSIONS`, which sets attendance create/edit false. Role defaults therefore differ between template and seed paths.
- `backend/modules/attendance/attendance.service.js` implements `createShift` and `addHoliday`; the corresponding legacy Attendance routes can reach these write methods for callers who pass the attendance permission check.
- The inspected tests `attendance-tenant-ownership.test.js` and `settings-shift-assignment-ownership.test.js` cover service ownership/transaction behavior, not route-level role allowlist parity or setup-complete enforcement.

## 3. Finding

### GAP-0073 (P1) — Attendance vs Settings shift/holiday authorization contract drift

The duplicate Attendance write routes and canonical Settings write routes enforce materially different authorization contracts.

- A user with `attendance.create` can reach legacy `POST /attendance/shifts` and `POST /attendance/holidays`, while the equivalent Settings operations require an explicit Settings admin role, setup completion and Settings permission.
- The Manager template in roles.service grants attendance create/edit while settings is disabled; the seed Manager permission set differs. This means effective access may depend on whether a role was seeded or created from the role template.
- Default seeded role labels such as `Super Admin`, `HR Admin` and `HR Manager` do not match the Settings route allowlist strings. Since auth payload construction uses the role name directly, the exact allowlist comparison can reject these seeded role names. The permission middleware's admin bypass list is also different.
- This is a confirmed source-level policy inconsistency. Runtime impact for each production role assignment and the exact intended policy must still be verified before claiming a specific live account is affected.

**Impact:** company-wide shift/holiday configuration can be governed differently depending on which duplicate endpoint is called; some expected admin role names may be blocked from canonical Settings management, while users granted attendance write permissions may reach the legacy route. Setup-incomplete tenants are also treated differently by the two route groups.

## 4. Required remediation design (do not implement in this audit phase)

1. Define one canonical role identifier strategy (stable role keys, not display labels) and use it consistently in JWT claims, auth payloads, permission middleware and route guards.
2. Define the exact business policy for shift/holiday administration. Enforce it once in shared middleware or a reusable policy function on every route that can mutate these resources.
3. Decide whether setup-complete gating is required for all such writes and apply consistently.
4. Resolve the mismatch between roles.service templates and prisma/seed.js permission sets; add parity tests for seeded roles and generated templates.
5. Prefer one canonical Settings service/route implementation. Legacy Attendance endpoints should either delegate through the same policy and service or be formally deprecated after consumer inventory.
6. Add route-level tests for Super Admin, HR Admin, HR Manager, Manager (seeded and template-created), Employee and custom roles, including positive and negative cases.

## 5. Status and safety

- Add GAP-0073 as **Open / In Analysis**, severity P1.
- GAP-0071 remains Open; Phase 37 consumer findings still apply.
- No application source, test, database schema, migration, deployment or customer data was changed.
- No live tenant role assignments or production database were inspected. This is a source audit, not proof of a live exploit.
- Keep `main` untouched; no DDL or migration.

## 6. Next exact tasks

1. Confirm how the role-management UI obtains and persists templates, and whether role labels/keys are normalized elsewhere.
2. Inspect all call sites for shift/holiday APIs and establish the intended admin role matrix with route-level tests.
3. Consolidate the duplicate Attendance routes under one authorization policy and one service implementation after the full caller inventory.
4. Continue HRMS-D-004 ownership audit beyond Attendance.


## Verification addendum — role templates are consumed by the UI

Further exact-head inspection confirms the template path is live in the first-party role-management UI:

- `frontend/src/pages/settings/RolesPage.jsx` reads `res.data.templates`, displays each template, and copies the selected template's `permissions` into the create form.
- `backend/modules/roles/roles.routes.js` mounts the authenticated `GET /roles` and `POST /roles` endpoints behind `checkPermission('settings', ...)`.
- `backend/modules/roles/roles.controller.js` returns `svc.getTemplates()` from the list endpoint and passes submitted permissions to `svc.create`.
- `backend/modules/roles/roles.service.js` persists the submitted permissions JSON without applying a policy allowlist.
- Therefore, the Manager template's `attendance.create=true` can be selected and persisted through the actual UI. That role does not receive Settings permissions in the template, but it passes the legacy Attendance `POST /shifts` and `POST /holidays` permission checks. Those service methods exist and can write company-wide configuration.
- The seeded roles are named `Super Admin`, `HR Admin` and `HR Manager`, while Settings `requireAdminRole` checks `company_admin`, `hr_manager`, `super_admin`. Auth token role values use `user.role.name` directly. This makes the mismatch concrete for the seeded role-name path: those display names do not equal the allowlist identifiers. HR Admin/HR Manager seeded permissions also set Settings permissions false.

This addendum upgrades confidence in the source-level finding: the template route is demonstrably consumed and persisted, so a Manager role created from the UI can reach legacy shift/holiday writes despite being denied by the canonical Settings policy. Runtime tests are still needed to prove the full HTTP request path and verify the deployed role data. Do not describe this as a live production exploit without runtime evidence.
