# Cycle 01 — Phase 72 source audit: employee nested-resource ownership and remaining scalar references

**Date:** 2026-11-30  
**Repository:** Krinki-dev/HRMS  
**Branch:** architecture/postgres-tenant-isolation  
**Starting HEAD:** 5ffe05dcb3d0cddb23b3682d7fc6ec8bd7a4f6ae  
**Scope:** Active Employee extended-resource route/controller/service trace, selected Compliance and Notifications reference paths, and reconciliation against the Phase 68 expected-reference ledger. Static source review only.

## 1. Executive result

- Verified the working branch was identical to the Phase 71 final handoff HEAD before starting.
- **New GAP-0117 P1:** mounted Employee extended-resource routes accept an employee UUID in the URL and call address, education, family and previous-employment services without passing or validating the authenticated `companyId`. Those services query or mutate child rows by `employee_id` only. In shared operational `public` storage, a user with the relevant Employees permission who knows another company's employee UUID can read or alter that employee's nested records. This is a cross-company / potentially cross-tenant object-ownership defect; no runtime exploit was executed.
- Affected mounted groups include address GET/PUT/copy-local; education GET/POST/PUT/DELETE/bulk; family GET/POST/PUT/DELETE/bulk and nominee-check; previous-employment GET/POST/PUT/DELETE/bulk.
- The affected family reader returns family data including relationship, date of birth, dependency/nominee details, disability status and a masked Aadhaar suffix. The issue is therefore sensitive HR data exposure as well as unauthorized mutation.
- **GAP-0009 P1 remains open** for the full RBAC/object ownership audit. **GAP-0046 P1 remains open** for same-company integrity across employee-owned references and child relations. GAP-0117 is a concrete active route/service defect, not a closure or replacement of those broader risks.
- Compliance `updateUAN` correctly includes both employee ID and authenticated company ID in the update predicate. Several compliance payroll reads are rooted by a company-scoped payroll run, but dependent payslips are selected by `payroll_run_id` only; same-company equality remains an integrity/ledger acceptance item under GAP-0046/GAP-0102.
- The in-app `notifications.controller` is not mounted by the standard server route tree. `notifications.service.create` is called by the active event-notifier service with internally derived company-scoped recipients; do not classify the controller's request-body userIds as an active public API. The service's audience IDs remain opaque logical references to classify and test.
- `employees.exit.service.js` is not wired by the inspected mounted Employee route/controller; FnF remains a schema/dormant candidate, not a new active-route finding.
- No existing risk closed. No tests or runtime requests were executed.

## 2. GAP-0117 — mounted Employee nested-resource endpoints lack parent employee company ownership

- **Priority:** P1
- **Status:** Open — source-confirmed static ownership gap; runtime not executed
- **Module:** Employees / addresses, education, family and previous employment
- **Evidence:**
  - `backend/modules/employees/employees.routes.js`: mounted nested routes at lines 217-298, guarded by authentication, Employees module enablement and Employees view/edit permission.
  - `backend/modules/employees/employees.extended.controller.js`: handlers pass `req.params.id` directly to services at lines 132-150 and 166-290; they do not pass `req.user.companyId` or perform a parent employee lookup.
  - `backend/modules/employees/employees.extended.service.js`: address methods around lines 188-240; education around 249-335; family around 338-450; previous employment around 455-545. Queries and writes use `employee_id: employeeId` without validating that the employee belongs to the authenticated company.
- **Finding:** The parent employee ID is supplied by the request path. The route middleware checks the caller's module/permission, but no object-level ownership check binds that employee ID to `req.user.companyId`. The services accept only `db, employeeId, ...`; reads filter child rows by that employee ID, and create methods insert child rows with it. Update/delete methods constrain the child row to the supplied employee ID but do not prove that the employee belongs to the caller's company.
- **Affected operations:**
  - Addresses: list and upsert, including copy-local-to-permanent.
  - Education: list, create, update, soft-delete and bulk replace.
  - Family: list, create, update, soft-delete, bulk replace and nominee-total check.
  - Previous employment: list, create, update, soft-delete and bulk replace.
- **Impact:** In shared operational schema deployments, the child row lookup is not isolated by company. A caller with the required Employees permission and knowledge of a foreign employee UUID may access or mutate that employee's nested data. This remains relevant to multi-company Paid tenants sharing one dedicated schema as well. No exploit was executed and no production data was accessed.
- **Required fix direction:** Pass authenticated `companyId` to every nested service and resolve the parent employee using `id + company_id` before any child read/write. Apply the ownership predicate in the same transaction as the child operation where practical. For updates/deletes, bind both the parent employee and child row; return 404 for a foreign/nonexistent parent or child. Do not trust a client-supplied company ID.
- **Acceptance tests:** two-company same-schema fixture; attempt every affected GET/POST/PUT/DELETE/bulk/nominee-check operation with a foreign employee UUID; assert no data returned, no child row inserted/updated/deleted and a consistent 404/403 response; verify same-company operations work; verify child row IDs cannot be substituted across employees; include shared Free/Trial public schema and Paid multi-company dedicated schema.

## 3. Other active reference-path checks

### 3.1 Employee draft vs nested employee child resources

- Draft operations in `employees.extended.service.js` generally include `company_id` in their where clauses and `createDraft` records the authenticated creator. The draft-to-employee association still needs a full lifecycle check at completion; do not infer all draft transitions are safe from the scoped read alone.
- The nested child-resource services listed in GAP-0117 do not receive companyId and are not covered by the draft scoping.

### 3.2 Compliance

- Mounted Compliance routes apply authentication and module enablement; most summary methods receive `req.user.companyId`.
- `updateUAN` updates with `where: { id: u.employeeId, company_id: companyId }`, a positive control.
- PF/ESI/PT/TDS summaries first select a payroll run by company/month/year, then read payslips by `payroll_run_id` only. The run is company-scoped, but the dependent employee/company equality is not reasserted on the child query. This depends on the payroll-run/payslip integrity invariant and remains within GAP-0046/GAP-0102 acceptance work.
- TDS self-service declarations use the authenticated token's employeeId. Confirm token issuance and employee/company membership remain bound; do not substitute request-body employee IDs.

### 3.3 Notifications

- Standard server mounts `notifications.routes.js` for notification configuration and `notification.routes.js` under config. The inspected `notifications.controller.js` (feed/list/send/mark-read) is not imported by those route files or mounted directly in `server.js`; its request-body `userIds` handler is therefore not treated as an active public endpoint.
- `notifications.service.create` is used by `event-notifier.service.js`; inspected recipients are derived from company-filtered active users/employees or the current authenticated user. WebSocket delivery additionally checks tenant and company identity.
- `announcements.audience_ids` and `announcement_reads.user_id` remain logical/opaque reference candidates in the Phase 68 ledger. Confirm canonical serialization, ownership and whether dormant feed routes will ever be re-mounted before migration classification.

### 3.4 Dormant Employee exit / FnF

- `employees.exit.service.js` contains employeeId-only reads/writes for exits and FnF, but no active mount/caller was established in the inspected Employee route/controller. Keep `fnf_settlements` as dormant/schema-only pending caller proof; do not count it as an active exploitable route based on file existence alone.

## 4. Expected-reference ledger delta

| Reference | Active source evidence | Phase 72 classification |
|---|---|---|
| employee_addresses.employee_id | Mounted address GET/PUT/copy-local routes; service reads/writes by employee_id only | Active dependent child; parent employee must be company-scoped — GAP-0117 |
| employee_education.employee_id | Mounted list/create/update/delete/bulk routes; service reads/writes by employee_id only | Active dependent child; parent employee must be company-scoped — GAP-0117 |
| employee_family.employee_id | Mounted list/create/update/delete/bulk/nominee-check routes; service reads/writes by employee_id only | Active sensitive dependent child; parent employee must be company-scoped — GAP-0117 |
| employee_prev_employment.employee_id | Mounted list/create/update/delete/bulk routes; service reads/writes by employee_id only | Active dependent child; parent employee must be company-scoped — GAP-0117 |
| compliance_filings.company_id | Mounted Compliance service creates and reads by company_id | Direct company root; positive scope sample |
| payroll_runs.company_id → payslips.payroll_run_id / employee_id | Mounted Compliance summary scopes run by company then reads payslips by run ID | Dependent reference; same-company employee/run equality remains GAP-0046/GAP-0102 |
| announcements.audience_ids | Service stores JSON string of user IDs; active event-notifier callers derive recipients from company-scoped lookups | Opaque ID collection with active internal writers; no active public feed controller route established |
| announcement_reads.user_id / announcement_id | Feed service helpers exist but their controller is not mounted in standard server tree | Dormant route candidate until mounted caller is established |
| employee_exits.employee_id / fnf_settlements.employee_id | Service file exists but no mounted caller established | Dormant/schema-only candidate |

This is a Phase 72 delta, not a complete migration-ready manifest. All scalar, JSON, polymorphic and cross-database references remain subject to full source/DDL verification before any migration copy is enabled.

## 5. Verification and safety

- Starting HEAD verified identical to `5ffe05dcb3d0cddb23b3682d7fc6ec8bd7a4f6ae`.
- Read the Phase 68 initial ledger and current Employee route/controller/service, Compliance and Notifications source from the selected branch.
- No tests, runtime requests, DB queries, Prisma validation, SQL/DDL/migrations, backup/restore, deployment, payments/provider calls, credentials or destructive operations.
- No application source/test/schema/SQL changes. Documentation only. `main` untouched.
- GAP-0117 added; GAP-0009, GAP-0046 and GAP-0102 remain open. No existing finding closed.
- Next: review the remaining active scalar-reference writers/readers, especially Payroll and Expenses dependent rows, Recruitment requisition organization references and Training/Assets/Attendance actor and parent IDs. Update the expected-reference manifest with active/inactive evidence and explicit migration blockers. Keep `copyAllowed: false` and application implementation blocked until the full audit and final roadmap are independently verified.


---

## Erratum — Phase 77 duplicate finding correction (2026-11-30)

The Employee nested-resource ownership issue documented in this report is the same defect already recorded as **GAP-0082** in Phase 42. GAP-0082 is the canonical P1 finding. The Phase 72 assignment of GAP-0117 was a duplicate; the master risk register now marks GAP-0117 Superseded. Keep this report as additional source evidence and acceptance detail, but do not count GAP-0117 as a separate active remediation item.
