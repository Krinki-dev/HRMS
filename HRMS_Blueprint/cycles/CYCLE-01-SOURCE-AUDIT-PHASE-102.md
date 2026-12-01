# Cycle 01 — Phase 102: P1 legacy HR API and frontend route-contract revalidation

**Date:** 2026-12-01  
**Repository:** Krinki-dev/HRMS  
**Branch:** architecture/postgres-tenant-isolation  
**Scope:** Static frontend route/API and backend mount comparison for legacy HR pages and ESS nested routes. No build or browser tests executed.

## 1. Executive result

Phase 102 re-fetched five legacy HR pages, HR navigation, App route trees, API client, backend server route mounts, frontend package scripts and CI workflow. GAP-0015, GAP-0016 and GAP-0017 were refined.

No new finding was created and no finding was closed. The current source confirms:
- five legacy HR pages call /hr/* endpoints but no /hr router is mounted;
- tenant-domain HR navigation targets /leave while the tenant-domain route tree declares /leaves;
- ESS declares absolute child paths /leave-apply and /payslips beneath /ess;
- frontend package scripts provide build only, and frontend CI runs npm run build without browser E2E.

## 2. GAP-0015 — Legacy HR API contract

The current legacy pages issue:
- HRDashboard: GET /hr/stats
- HREmployees: GET/POST/DELETE /hr/employees
- HRAttendance: GET /hr/attendance
- HRLeaves: GET/PATCH /hr/leaves and approve/reject
- HRPayroll: GET /hr/payroll and POST /hr/payroll/run

The standard server mounts module routes under /api/v1/employees, /attendance, /leave, /payroll and /dashboard; no /hr router is mounted. The pages also show a generic "Backend not connected" state when these calls fail.

**Acceptance:** either migrate the legacy pages to supported module API contracts or create a deliberate compatibility router with the same auth, tenant/company and permission guarantees. Add route-contract tests for every page action; do not leave visible UI routes wired to non-existent endpoints.

## 3. GAP-0016 — Tenant-domain Leave path mismatch

The tenant-domain App route tree mounts HR pages under HRAppLayout and declares /leaves for HRLeaves. HRLayout navigation and HRDashboard cards/actions point to /leave. The /leave routes shown in App.jsx belong to the separate platform-root AppLayout tree, not the tenant-domain tree.

**Acceptance:** choose one canonical tenant-domain path and align all sidebar/dashboard/action links. Add route-map tests for each visible navigation item, direct deep link and refresh on a tenant host.

## 4. GAP-0017 — ESS absolute nested paths

App.jsx declares parent route /ess with children:
- index and dashboard (relative);
- /leave-apply and /payslips (absolute paths outside the parent prefix).

These absolute paths do not express the intended /ess/leave-apply and /ess/payslips nested URLs and may violate React Router's absolute-child path invariant. No frontend route tests or browser E2E suite were found in the package scripts/workflow.

**Acceptance:** use relative child paths leave-apply and payslips (or intentionally declare separate top-level routes); add React Router tests for /ess, /ess/dashboard, leave apply, payslips, direct URL/refresh and unknown routes.

## 5. Test/CI evidence

frontend/package.json has dev/build/preview scripts and no test script. frontend-build.yml installs dependencies and runs npm run build only. A production bundle build does not prove route resolution, API contract, authentication, tenant routing or user journey correctness.

No build or browser test was run in this phase.

## 6. Safety

No application source, test, package manifest, Prisma schema, SQL or migration file was changed. Only audit documentation was updated. No build, server boot, HTTP/browser request, database operation, migration, deployment, payment/provider call, credential access or destructive operation occurred. main remains untouched; copyAllowed=false.

**Phase 102 conclusion:** legacy HR API integration and frontend route correctness remain release acceptance gaps. Full audit and release readiness remain In Progress.
