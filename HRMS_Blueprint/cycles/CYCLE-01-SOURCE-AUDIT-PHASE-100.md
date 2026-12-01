# Cycle 01 — Phase 100: P1/P2 Settings and Attendance RBAC policy consistency review

**Date:** 2026-12-01  
**Repository:** Krinki-dev/HRMS  
**Branch:** architecture/postgres-tenant-isolation  
**Scope:** Static route, permission middleware, role-template and test review for Settings reads and Attendance/Settings administration. No tests or requests executed.

## 1. Executive result

Phase 100 re-fetched Settings and Attendance route trees, Settings service, permission middleware, role templates and current backend tests. GAP-0073 (P1) and GAP-0087 (P2) were refined.

The current source has inconsistent authorization policy for organization-wide shifts and holidays: Attendance routes use Attendance module permission checks, while canonical Settings routes additionally require setup completion and an admin role. Settings department/designation/branch GET routes have no permission middleware at all, although their service queries are company-scoped.

No new canonical finding was created and no finding was closed.

## 2. GAP-0073 — Attendance versus Settings administration policy

Attendance routes apply attendance create/edit/delete permissions to shift and holiday mutations. They do not add the setup-complete or admin-role guard used by the Settings routes for the same organization-wide configuration. Settings uses a separate requireAdminRole allowlist (company_admin, hr_manager, super_admin). The generic permission middleware has a different ADMIN_ROLES list, and the seeded roles use display labels such as HR Admin, Manager, HR Manager and Employee.

This creates policy drift: the same shift/holiday operation can be authorized differently depending on which route family is called, and role labels/permission bypasses are not normalized.

**Acceptance:** obtain an owner-approved role policy for organization-wide shift/holiday management; align route guards, setup-complete checks, role labels, permission middleware bypasses and admin allowlist. Add route tests for each built-in/custom role across create/update/delete/load operations.

## 3. GAP-0087 — Settings reference-data reads lack permission guard

The Settings routes mount GET /departments, GET /designations and GET /branches without can('view') or another authorization middleware. Their services do filter by authenticated companyId, so this is not evidence of a cross-company data leak; it is a missing Settings permission gate for authenticated users within the same company.

**Acceptance:** add settings.view to all three routes or record an explicit owner-approved exception. Test no permission, view-only, edit and admin roles; verify denial occurs before the service query and company predicates remain present.

## 4. Test evidence

The existing settings-shift-assignment-ownership.test.js covers company ownership and transaction behavior for shift assignment. It does not test the role policy across Attendance and Settings route families. No dedicated Settings reference-data read permission test was found.

Tests were inspected, not run.

## 5. Safety

No application source, test, Prisma schema, SQL or migration file was changed. Only audit documentation was updated. No tests, server boot, HTTP/browser request, database/catalog operation, SQL execution, migration, deployment, provider call, payment, credential access or destructive operation occurred. main remains untouched; copyAllowed=false.

**Phase 100 conclusion:** route-level RBAC policy consistency remains unresolved for organization-wide settings and reference-data reads. Full audit and release readiness remain In Progress.
