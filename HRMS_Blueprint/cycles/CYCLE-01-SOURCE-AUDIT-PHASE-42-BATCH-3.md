# Cycle 01 — Phase 42 Source Audit: Organization, Settings and Roles

**Date:** 2026-11-30  
**Branch:** architecture/postgres-tenant-isolation  
**Scope:** Settings service/controller/routes, Roles service/controller/routes, employee exit helper reachability.  
**Method:** Static source and route-tree inspection only. No application code, tests, database, migration or deployment changed.

## 1. Findings summary

| Area | Disposition |
|---|---|
| Settings company profile | Company reads/writes use authenticated operational companyId; no direct cross-company issue confirmed in inspected path |
| Holidays | CRUD queries bind companyId; route writes require setup completion, admin-role allowlist and Settings permission |
| Shifts | CRUD binds companyId; assignment transaction validates shift, every employee and existing cross-company active assignment |
| Departments/designations/branches | CRUD service queries bind companyId; GET routes omit Settings view permission middleware (GAP-0087) |
| Roles | Tenant role CRUD binds companyId; role assignment validates both target user company and role company/global-system classification |
| Employee exit/FnF | employee-exit helper has company-blind employeeId-only queries but no import/caller or server route found; dormant helper hazard only |

## 2. GAP-0087 (P2) — Organization reference GET routes omit Settings view permission

**Reviewed**
- backend/modules/settings/settings.service.js
- backend/modules/settings/settings.controller.js
- backend/modules/settings/settings.routes.js

The Settings router applies authentication globally. Most GET routes such as company, holidays and shifts also apply checkPermission('settings','view'). However these three routes are registered without that permission middleware:
- GET /departments
- GET /designations
- GET /branches

The service methods themselves correctly filter by authenticated companyId and active/non-deleted state. This is therefore not a cross-company data leak in the inspected query path; it is a route-level authorization-policy inconsistency. Any authenticated user reaching these routes can list their company's organizational reference data even if their Settings view permission is false.

**Required remediation**
- Add the same Settings view permission guard to all three GET routes.
- Add route tests asserting requests without settings.view are rejected and authorized requests see only their company rows.
- Review other Settings GET routes for consistent policy and intentional employee self-service exceptions.

## 3. Positive ownership controls observed

### Company profile
- getCompany resolves companies.id against authenticated companyId and excludes deleted rows.
- updateCompany writes only to companies.id = authenticated companyId.

### Holidays
- list/add/load/update/delete all include company_id in their read/duplicate/update lookup predicates.
- Writes use authenticated companyId, not a client-supplied company identifier.
- Route mutations require setup completion, admin-role allowlist and Settings action permission.

### Shifts
- list/create/update/delete are company-scoped.
- assignShift runs in a Prisma transaction, resolves active company-owned shift, validates the entire employee ID set as active/non-deleted members of companyId, and rejects if any existing active assignment points to a shift owned by another company before writes.
- This aligns with the earlier Phase 34–36 GAP-0072 fix; do not regress it.

### Departments, designations and branches
- List and mutation services filter by companyId; update/delete first resolve the row by id + companyId.
- Delete checks employee counts before soft deletion.
- The issue found here is the missing route permission guard on the three list endpoints, not the service ownership predicates.

### Roles
- list returns tenant-owned roles plus explicitly classified system roles.
- create writes company_id from the authenticated context.
- update/remove first resolve id + company_id and protect system roles.
- assignRole validates target role as tenant-owned or system role, then validates target user by id + company_id before assignment.
- Role permission payloads are accepted from the caller and persisted as supplied. Existing GAP-0073 concerns role-template and Attendance/Settings permission drift remain relevant; this batch does not certify a server-side permission policy allowlist.

## 4. Dormant employee exit helper

backend/modules/employees/employees.exit.service.js contains initiateExit, calculateFnF and processSettlement. These methods accept employeeId but no companyId and use employee-only lookups/writes. However code search found no caller/import, and backend/server.js has no employee-exit route registration. Treat this as unmounted legacy helper, not a currently reachable HTTP vulnerability. If it is revived, add companyId to every method, validate employee and exit parent ownership, validate user rows by company, and make all reads/writes transactional.

## 5. Reviewed file blob SHAs

| File | Blob SHA |
|---|---|
| backend/modules/settings/settings.service.js | f67cfa9f879deadb7faeff15dc4b76df69e6d9c1 |
| backend/modules/settings/settings.controller.js | 0314241bdf8d7e15162ecf2f1db24ada9103f8e3 |
| backend/modules/settings/settings.routes.js | 69f580c1b85e0f20dba2b0361a3a93202aa0e1d1 |
| backend/modules/roles/roles.service.js | 0f0a7075f8699dbfeae8396eb6b73b59525d8878 |
| backend/modules/roles/roles.controller.js | 20cd03bc36462f593e7d6fca24ac15c2d14b05f4 |
| backend/modules/roles/roles.routes.js | 84d5259df5d2aa4614be80c8ab840e534b1327bf |
| backend/modules/employees/employees.exit.service.js | e57a363ee3021841fbcbae54f49146c5ddd8ef6d |
| backend/server.js | 681496f2a86b4ca6ed7d17eb5c91ecae6a63b06c |

## 6. Status

- Organization/Settings/Roles: partially reviewed; GAP-0087 remains open.
- Employee exit helper: dormant/unmounted in inspected standard server tree.
- Full 82-model query-path audit and full module sign-off remain incomplete.
- No app code, tests, DB, DDL, migration, deployment, payment or customer data changed; main untouched.
