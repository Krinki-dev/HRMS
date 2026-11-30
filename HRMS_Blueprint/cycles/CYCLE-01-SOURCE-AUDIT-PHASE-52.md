# Cycle 01 — Phase 52 source audit: remaining scalar references and mounted paths

**Date:** 2026-11-30  
**Repository:** `Krinki-dev/HRMS`  
**Branch:** `architecture/postgres-tenant-isolation`  
**Starting audited head:** `281751c2bb73fb513e478ab58b5ac3c199af31a1`  
**Scope:** Read-only static source audit. No application source changes, tests, DB access, SQL/DDL, migrations, deployments, payments, credentials, destructive actions, or customer data operations.

## 1. Executive result

Phase 52 inspected the employee organizational-reference write paths, expense-claim paths and their route permissions, compliance filing paths and compliance-file schema, audit-log routes, notification controller/service versus actual route mounting, backup scheduler/storage helpers, operational Prisma scalar-reference models, and the tenant migration inventory.

**New confirmed finding:** GAP-0108 P1 — the mounted audit-log list and count query omits the authenticated operational `company_id`. The export and single-record endpoints in the same router do include company ownership predicates. In a workspace with multiple legal companies, the list endpoint therefore has no explicit company boundary and may return records for other companies sharing the operational data scope.

**Revalidated existing finding:** GAP-0046 P1 — employee create/update accepts department, designation, branch and reporting-manager IDs without validating that each referenced record belongs to the authenticated company. Bulk import uses company-filtered lookup maps; that does not protect direct API writes.

**Not added as vulnerabilities:** notification mark-read controller/service code is present, but the standard server's mounted notification router does not mount that controller; no active HTTP route to the helper was found in the inspected route tree. Survey routes/module were not present in the standard backend module tree or server route mounts. Expense detail currently exposes any same-company claim to users with `expenses.view`; whether this is intentional HR visibility or an authorization mistake requires the approved permission/role policy before severity can be assigned.

**Existing inventory limitation:** GAP-0102 remains open. The migration inventory classifies ownership from `company_id` columns and declared foreign keys; scalar logical references without such FKs are not checked by that process. The inventory remains read-only and explicitly sets `copyAllowed: false`.

## 2. Source evidence and path trace

### 2.1 Employee department/designation/branch/reporting manager — GAP-0046 revalidated

Files inspected:
- `backend/server.js` — employee route mount.
- `backend/modules/employees/employees.routes.js` — auth, module and permission guards.
- `backend/modules/employees/employees.controller.js` — request identity to service call.
- `backend/modules/employees/employees.service.js` — create, update and bulk import.
- `backend/prisma/schema.prisma` — employee and parent models.

The server mounts `/api/v1/employees`. The routes apply authentication and employee module checks. Create and update require the respective create/edit permission. The controller derives the company argument from `req.user.companyId`, not from the request body.

The service writes the request-provided `departmentId`, `designationId`, `branchId` and `reportingTo` into `department_id`, `designation_id`, `branch_id` and `reporting_to`. Update first verifies that the employee being edited belongs to the company, but then accepts replacement parent IDs without a matching parent-company lookup.

The Prisma schema declares ordinary ID relations from employees to branches, departments, designations and the reporting employee. These relations require the referenced ID to exist; the declarations do not enforce that the referenced row has the same `company_id` as the employee.

Positive control: bulk import reads departments/designations/branches using `company_id` and non-deleted predicates, constructs its maps from those results, and uses the maps for imported employee creation. Company-filtered reference-list and manager-list readers were also inspected. These positive controls do not validate direct create/update payloads.

**Assessment:** Active, mounted write-path gap. Preserve GAP-0046; do not create a duplicate ID. Verify active/non-deleted parent rows and same-company ownership for all four references in the future implementation plan. For reporting manager also prevent self-reference and cycles, with company and employee-status validation. No code changed.

### 2.2 Expense claims and payslip references

Files inspected:
- `backend/modules/expenses/expenses.routes.js`
- `backend/modules/expenses/expenses.controller.js`
- `backend/modules/expenses/expenses.service.js`
- `backend/modules/payroll/payroll.service.js`
- `backend/prisma/schema.prisma`

The server mounts `/api/v1/expenses`. The routes require authentication and module enablement. Claim creation uses the employee ID from authenticated user context; the client does not choose the claim's employee ID. Claim deletion checks that the claim belongs to that employee and is still pending. Approval/rejection look up the employee through the active company before writing the decision.

The list service scopes claims by the employee's company; `mine=true` additionally scopes to the authenticated employee. The detail query uses an OR between the caller's employee ID and employee.company_id. Consequently, a user with `expenses.view` can read other claims in the same company. This is company-bounded, but the source route does not express a separate reviewer permission for detail. **Unknown / Not Verified:** whether company-wide claim visibility is an approved HR role rule or too broad for all `expenses.view` users. Confirm with the authoritative role/permission matrix before recording a vulnerability.

The schema contains nullable `expense_claims.payslip_id`, but the inspected payroll service path shows payslips created from payroll runs and no complete expense-reimbursement consumer/link writer was verified in this batch. The narrow search found no assignment of a generated payslip ID to an expense claim. **Unknown / Not Verified:** whether this field is dormant legacy, intended future behavior, or consumed in another uninspected path. No new gap created.

Receipt upload writes files to an object path scoped by the supplied authenticated company ID. Upload route permission semantics and storage retrieval/deletion were not certified by this batch.

### 2.3 Compliance files and filings

Files inspected:
- `backend/modules/compliance/compliance.routes.js`
- `backend/modules/compliance/compliance.controller.js`
- `backend/modules/compliance/compliance.service.js`
- `backend/server.js`
- `backend/prisma/schema.prisma`

The server mounts `/api/v1/compliance`. The mounted routes include filing list, mark-filed and ensure operations. The service scopes filing reads/creates and the mark-filed lookup by `company_id`; the update follows a prior same-company lookup.

The operational schema contains `compliance_files` with `company_id` and nullable scalar `filing_id`, but no Prisma relation declaration is present for `filing_id`. No `compliance_files` read/write call or file-upload route was found in the inspected compliance module/service/controller route chain. The current compliance module exposes `file_url` from filing rows but not a compliance-file CRUD path.

**Classification:** filing paths inspected are company-scoped; `compliance_files` remains a scalar-reference inventory candidate with no active writer/reader identified in the inspected module. Treat as dormant/unwired or unknown, not as an active exploitable finding. Do not add a gap until a mounted consumer is found.

### 2.4 Audit log user and record references — GAP-0108 added

Files inspected:
- `backend/server.js`
- `backend/modules/audit/audit.routes.js`
- `backend/prisma/schema.prisma`

The server conditionally mounts the audit router at `/api/v1/audit-logs` using `safeUse`; the route is active if the module loads. Router-level authentication applies. The root list requires `settings.view`.

The root list constructs filters from query inputs (module, action, user ID, record ID, date and search) but does not add `company_id: req.user.companyId`. Both the count and list queries consume this unscoped filter. By comparison, `GET /export` adds `company_id: companyId`, and `GET /:id` uses both record ID and authenticated company ID.

The schema's `audit_logs.company_id` is nullable and `user_id` and `record_id` are scalar values, not declared relation-backed ownership paths. Multiple helper writers were not exhaustively traced in this batch; the main employee service writer does set company ID and authenticated actor ID. Other/system writers may create null company or user references and need separate inventory.

**Assessment:** Confirmed active company-isolation defect in the mounted list/count read. Add `company_id = req.user.companyId` as an invariant in the filter, preserving optional query filters and sensitive-field rules. Define an explicit, separately authorized platform-wide audit endpoint only if cross-company audit access is required. Validate that user filters cannot bypass company scope. Add two-company tests for list, count, pagination, export and detail.

### 2.5 Announcements, announcement reads and surveys

Files inspected:
- `backend/modules/notifications/notifications.routes.js`
- `backend/modules/notifications/notifications.controller.js`
- `backend/modules/notifications/notifications.service.js`
- `backend/server.js`
- `backend/prisma/schema.prisma`
- backend module directory listing.

The standard server mounts `notifications.routes.js` at `/api/v1/notifications`. This actual router contains notification configuration and test-send handlers; it does not import or mount `notifications.controller.js`. The separate controller includes list/read/send handlers, and its service has a `markRead` helper that upserts `announcement_reads` by announcement ID and user ID without company/audience lookup. However, no mounted route connecting this controller/helper was found in the inspected standard server. Therefore, do **not** report the helper as an active HTTP vulnerability from this evidence. Keep the helper flagged for mandatory ownership/audience validation before it is wired or called by a new route.

The service's announcement list and unread-count methods are company-filtered and audience-aware. The schema links announcement_reads to announcements by announcement ID but stores no company ID itself; company/audience integrity depends on validating the parent announcement and actor at the write boundary.

The schema contains `surveys` and `survey_responses`, with scalar `employee_id` and survey FK. No surveys module directory or survey route mount was found in the standard backend module list/server. This is a schema-only/unwired candidate in this scope. Communication wiring was already marked absent under GAP-0093 in earlier phases; revalidate when implementation wiring changes.

### 2.6 Notification and backup external provider identifiers

Notification config GET/PUT routes and their config service query/create/update using authenticated `company_id`. Provider-specific strings such as SMS sender ID, WhatsApp phone ID, and provider selection are external configuration values, not references to operational company rows. Their provider-side ownership/credential validity cannot be proven from local scalar fields alone; live provider validation was not attempted.

Backup configuration schema holds external identifiers such as Google Drive folder ID, Microsoft tenant ID and OneDrive folder path. Backup helper `runBackup` reads backup config by the supplied company ID but then resolves Central `tenants.id = companyId`. The scheduler similarly passes `backup_config.company_id` to `runBackup`. This requires special caution because the approved architecture explicitly separates Central tenant ID from operational company ID.

Prior Phase 44 source review found the backup scheduler is not activated in the standard server startup and reads `backup_time` although current Central schema exposes `schedule_time`/schedule. In this batch, standard server mount/startup was rechecked; no backup route or activation was identified. Therefore the companyId-to-tenantId mismatch is recorded as a dormant helper-path concern under prior backup/scheduler risks, not a newly confirmed active route. Do not activate or reuse the scheduler until the ID mapping, company selection, storage target and schedule field are reconciled. The helper's `getSafeBackupTarget` check and storage-target resolution remain positive safety controls; no backup was executed and no external provider was contacted.

### 2.7 Operational Prisma models and migration-inventory coverage

Files inspected:
- `backend/prisma/schema.prisma`
- `backend/modules/platform/tenantMigrationInventory.js`

The focused schema review verified the following scalar candidates:
- `employees.branch_id`, `department_id`, `designation_id`, `reporting_to`
- `expense_claims.employee_id` and nullable `payslip_id`
- `compliance_files.company_id` and nullable `filing_id`
- `audit_logs.company_id`, `user_id`, `record_id`
- `announcement_reads.announcement_id`, `user_id`
- `surveys.company_id` and `survey_responses.survey_id`, `employee_id`
- `backup_config.company_id` plus external provider IDs/paths.

The migration inventory builds its direct ownership set from operational `company_id` columns, with `companies.id` handled as the operational company root. It discovers dependent paths from declared foreign keys and performs cross-tenant checks only over validated declared foreign keys where the relevant direct-company columns exist. Scalar logical references without declared FKs are not automatically verified by this algorithm. The inventory still reports `inventoryOnly: true` and `copyAllowed: false`; no inventory was run and no database was connected.

This confirms GAP-0102's scope and adds concrete reference examples to the audit ledger, but does not prove any existing bad row. A reviewed expected-reference manifest and per-reference same-company queries remain required before any migration/copy can be considered.

## 3. New/updated risk register entries

### GAP-0108 — P1 — Audit-log list missing company ownership predicate

**Status:** Open; source-confirmed in mounted route.  
**Evidence:** `backend/modules/audit/audit.routes.js`, root GET list/count at lines 38–76 builds a filter without `company_id`; export at 111–125 and detail at 169–175 include company scope. Server mount at `backend/server.js` line 161.  
**Impact:** A user with `settings.view` may retrieve audit entries belonging to other legal companies in the same operational data scope.  
**Required fix (future implementation plan):** Make authenticated company scope unconditional in list/count; verify cursor and all optional predicates compose with it; retain explicitly separate platform-only path if required. Add two-company tests for list/count/page/export/detail and role permissions. No fix implemented.

### GAP-0046 — P1 — Employee parent references

Revalidated. Direct create/update accepts external department/designation/branch/reporting-manager IDs without company validation. Existing ID retained; see §2.1.

### GAP-0102 — P2 — Migration inventory scalar-reference coverage

Revalidated. Declared-FK traversal cannot certify the scalar references listed in §2.7. Existing inventory remains no-copy. No change to current fail-closed behavior.

### Expense detail visibility — policy decision pending

The same-company detail OR condition and broad `expenses.view` route guard make same-company claims visible to all holders of that permission. This may be intentional for HR. Do not assign a new gap or severity until the authoritative role/permission matrix and business policy are inspected.

### Notification mark-read helper — dormant/unwired

The helper itself lacks company/audience validation, but its controller is not mounted by the standard notification routes. Require validation before any future wiring. No active endpoint finding assigned.

## 4. Remaining Unknown / Not Verified

1. Expense detail visibility versus intended role matrix; expense upload permission and complete retrieval/deletion paths.
2. Complete expense-to-payslip consumer/writer chain; whether nullable `payslip_id` is dormant.
3. Any non-standard/external consumer of `compliance_files`; no mounted compliance CRUD path found in inspected scope.
4. Notification controller usage outside the standard server route tree; helper remains unmounted there.
5. Survey routes or consumers outside the inspected repository module/server tree; no standard route found.
6. All audit-log writers and null-company/system actor behavior; this batch inspected the primary employee writer and list/export/detail reads.
7. Backup runtime activation outside `backend/server.js`, Central-to-operational company/tenant ID mapping, and provider account folder ownership. No backup run or provider call was attempted.
8. Full 82-model operational query-path certification and reviewed scalar expected-reference manifest.
9. Tests, runtime behavior, production database state, deployed configuration and exact production deployment commit.
10. Current CI remains Not Verified: exact starting commit returned no combined status entries and no commit-associated PR workflow runs. No tests were executed in this session.

## 5. Verification and safety record

- Branch/head checked at start: `architecture/postgres-tenant-isolation` / `281751c2bb73fb513e478ab58b5ac3c199af31a1`.
- `main` not modified.
- Only static GitHub source reads performed.
- No application code edited.
- No tests executed.
- No production or local DB operation, SQL/DDL, migration, deployment, payment, credential, destructive operation or customer-data access.
- No provider API or external backup executed.
- Owner decisions retained without reinterpretation.
- Full source audit and task-level implementation plans remain In Progress; implementation remains blocked.

## 6. Next audit batch

Continue with the unreviewed scalar/reference and operational query paths:
1. Search every writer/reader of `expense_claims.payslip_id`, verify payroll reimbursement inclusion, amount calculations, duplicate/re-run behavior and company scope.
2. Trace all `audit_logs` writers, including null-company system events and Central/platform writers; verify company assignment and platform-only access.
3. Search all imports/references of notification controller/service and determine whether any nonstandard route mounts `markRead`; if wired, validate parent announcement company and audience.
4. Inventory scalar-only logical references across all 82 models and compare with the migration inventory, preserving copy=false.
5. Trace backup scheduler startup in every entry point, confirm approved ID mapping, and do not activate scheduler or contact providers.
6. Continue remaining payroll/compliance operational reads and actual test coverage review.
7. Keep all unmounted/schema-only references marked dormant or Unknown / Not Verified.

Do not implement until the full source audit and independent task-level implementation plans are verified.
