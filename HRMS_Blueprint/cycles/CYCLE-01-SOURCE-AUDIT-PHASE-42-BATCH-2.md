# Cycle 01 — Phase 42 Source Audit: Operational ownership batch 2

**Date:** 2026-11-30  
**Repository:** Krinki-dev/HRMS  
**Branch:** architecture/postgres-tenant-isolation  
**Scope:** Employees (extended personal data), Assets, Expenses, Performance, Notifications and Reports.  
**Method:** Static inspection of source, routes, controllers, Prisma models and targeted test-path lookups. No application code changed. No test command, HTTP runtime test, E2E, DB query, migration, deployment or production operation was run.

## 1. Executive summary

This batch traced six additional module areas. Four actionable ownership/integrity gaps were confirmed in the inspected code and one route-registration uncertainty was retained explicitly.

| Finding | Priority | Status | Summary |
|---|---:|---|---|
| GAP-0082 | P1 | Open | Employee extended address/education/family/previous-employment endpoints use URL employee ID without company ownership validation |
| GAP-0083 | P1 | Open | Expense claim approval updates client-supplied expense item IDs without proving each item belongs to the company-scoped claim |
| GAP-0084 | P2 | Open | Asset creation accepts branchId without validating that the branch belongs to the authenticated company |
| GAP-0085 | P3 | Dormant code hazard — not mounted in standard server route tree | Notification markRead lacks company/audience validation, but current server.js mounts notifications.routes.js (settings/config only), not notifications.controller.js; no current HTTP exposure found |
| GAP-0086 | P2 | Open | Payroll report loads payslips by company-owned run ID only and does not independently constrain the employee relation to the same company; schema has no composite same-company FK for this relationship |

## 2. Employees — GAP-0082 (P1)

**Reviewed**
- \`backend/modules/employees/employees.routes.js\`
- \`backend/modules/employees/employees.extended.controller.js\`
- \`backend/modules/employees/employees.extended.service.js\`
- \`backend/modules/employees/employees.controller.js\`
- \`backend/modules/employees/employees.service.js\`

The main employee service generally validates the parent employee with \`id + company_id\` before accessing bank accounts and documents. The extended service uses a different pattern: address, education, family and previous-employment methods query child records by \`employee_id\` only. The extended controller passes \`req.params.id\` directly to those services and does not first resolve that employee against \`req.user.companyId\`.

The employee router has global authentication and module enablement, and each extended route has an employees permission check. Those checks establish authenticated access and module permission, but do not prove that the URL employee belongs to the active company. A user with the applicable permission may be able to substitute a foreign employee UUID and read or mutate the associated child records in shared operational storage.

Affected route families include:
- \`/:id/addresses/:type\` (read/write/copy-local)
- \`/:id/education\` and education bulk/update/delete
- \`/:id/family\`, nominee check and family bulk/update/delete
- \`/:id/prev-employment\` and previous-employment bulk/update/delete

**Required remediation**
1. Add a shared company-owned employee resolver/middleware and apply it to every route using \`req.params.id\`, or make every extended service accept companyId and validate parent ownership itself.
2. Ensure bulk replacement checks parent ownership before any child update/delete/create.
3. In onboarding draft saveStep, validate any body-supplied employeeId against companyId before associating it with the draft.
4. Add negative tests for foreign employee IDs on every read/write/bulk endpoint; assert no child query/write happens after ownership failure.

No runtime exploit was attempted. Treat as a source-confirmed missing ownership guard and P1 until fixed and tested.

## 3. Expenses — GAP-0083 (P1)

**Reviewed**
- \`backend/modules/expenses/expenses.service.js\`
- \`backend/modules/expenses/expenses.controller.js\`
- \`backend/modules/expenses/expenses.routes.js\`
- Prisma models \`expense_claims\` and \`expense_items\`

\`approveClaim\` first resolves the claim through \`claim.employee.company_id = companyId\` and includes its items. However, when \`approveItems\` is supplied, it iterates the client-provided \`itemId\` values and calls \`expense_items.update({ where: { id: ai.itemId } })\`. It does not prove that each supplied item belongs to the already-authorized claim. The schema relates an item to a claim through \`claim_id\`, but the service update does not include that parent key.

**Impact:** a caller permitted to approve a valid claim could submit a different expense item ID and mutate that other claim's item approval fields, including an item belonging to another company in shared public storage, if the ID is known.

**Required remediation**
- Validate the full set of supplied item IDs against the already-loaded \`claim.items\` before any write.
- Scope each update by both item ID and \`claim_id\`; reject foreign/unknown IDs.
- Execute item and claim approval writes in one transaction so partial approval cannot occur.
- Add cross-claim and cross-company item-ID tampering tests, including a mixed valid/foreign item list with zero writes on rejection.

The current route requires expenses.edit for approval. That permission does not replace child-object ownership validation.

A further review of employees.exit.service.js found company-blind employee_exits/FnF methods (initiateExit, calculateFnF, processSettlement) that use employeeId only. GitHub code search found no import/caller, and backend/server.js has no exit route. Treat this as an unmounted legacy helper, not a confirmed reachable endpoint; any future wiring must pass companyId and validate the employee, exit, settlement and login rows before writes.

## 4. Assets — GAP-0084 (P2)

**Reviewed**
- \`backend/modules/assets/assets.service.js\`
- \`backend/modules/assets/assets.controller.js\`
- \`backend/modules/assets/assets.routes.js\`
- Prisma models \`assets\` and \`branches\`

Asset list/get/update/remove and allocation operations generally bind the asset to companyId; allocation also validates the employee belongs to the company. However, \`create\` writes \`branch_id: data.branchId || null\` without resolving the branch under companyId. The Prisma \`assets.branch_id\` field is a scalar without a declared Branch relation/composite FK, while \`branches\` has its own \`company_id\`.

**Impact:** an asset can be created with a branch identifier owned by another company (or a nonexistent branch), producing cross-company or orphaned organizational metadata.

**Required remediation:** validate a supplied branchId against \`branches.id + company_id + active/deleted state\` before asset creation; reject invalid references; add negative tests. Also assess branch reassignment if that capability is later added.

## 5. Notifications — GAP-0085 (P2 / route exposure unverified)

**Reviewed**
- \`backend/modules/notifications/notifications.service.js\`
- \`backend/modules/notifications/notifications.controller.js\`
- \`backend/modules/notifications/notifications.routes.js\`
- \`backend/modules/notifications/notification.routes.js\`
- Prisma models \`announcements\` and \`announcement_reads\`

List, unreadCount and markAllRead filter announcements by companyId and user audience. In contrast, \`markRead(db, notificationId, userId)\` directly upserts \`announcement_reads\` using only announcement ID + user ID. The controller calls it with \`req.params.id\` and \`req.user.id\`, without passing companyId or verifying the announcement belongs to the active company and is visible to that user.

**Impact if later mounted:** a user who knows another company's announcement ID may create/update a read receipt against that announcement. This is an integrity/isolation defect; the handler does not itself return announcement content.

**Route disposition:** current backend/server.js mounts /api/v1/notifications to notifications.routes.js, which contains settings/configuration endpoints and does not import notifications.controller.js. The markRead controller/service is therefore not reachable through the inspected standard server route tree. Keep as a dormant-code hazard (P3), not a currently reachable HTTP vulnerability. Recheck all route mounts before enabling it.

**Required remediation:** pass companyId; resolve announcement by ID + companyId + audience visibility before upsert; ensure markRead is mounted only behind auth and appropriate route policy; add foreign-company and unauthorized-audience tests.

## 6. Payroll report — GAP-0086 (P2; conditional relational-integrity exposure)

**Reviewed**
- \`backend/modules/reports/reports.controller.js\`
- \`backend/modules/reports/reports.routes.js\`
- \`backend/modules/payroll/payroll.service.js\`
- Prisma models \`payroll_runs\` and \`payslips\`

The report resolves a payroll run with \`company_id = companyId\`, then queries payslips using only \`payroll_run_id = run.id\` and includes employee identity/contact/department fields. It does not add an employee-company predicate. The schema stores \`payslips.employee_id\` and \`payroll_run_id\` as separate references and does not declare a composite same-company constraint. The same general parent-run reliance exists in payroll report paths.

**Impact:** if an inconsistent payslip row links a company-A payroll run to a company-B employee, the report can include that employee's information. This is a conditional data-integrity exposure, not proof that normal payroll creation currently creates such rows.

**Required remediation:** add employee-company relation predicate to report reads and review all payslip/run queries; validate same-company employee membership during payroll generation; add a database-level composite integrity strategy where feasible under the canonical PostgreSQL migration design; add negative fixture tests with mismatched run/employee companies.

## 7. Performance review disposition

Reviewed performance service/controller/routes and Prisma appraisal models. The primary methods inspected generally validate:
- active company employee before self-service goals/appraisals,
- appraisal cycle by companyId,
- goal/appraisal through company-owned cycle,
- approver/manager user by companyId,
- employee lists returned to team views by companyId.

No new direct cross-company query defect was confirmed in this partial pass. This is not a complete Performance module sign-off; business authorization (e.g. whether a manager may appraise a particular employee) and full route/test coverage remain to be reviewed.

## 8. Reports and operational boundaries

Monthly attendance summary filters attendance by companyId and its route requires reports.view. Payroll summary resolves the run by companyId and route requires reports.view, but the payslip employee relation needs the defensive company predicate described in GAP-0086.

No application source was changed. No tests were executed. No SQL/DDL, migration, DB, deployment, payment, credentials, customer data or infrastructure were touched. \`main\` remains untouched.

## 9. Reviewed blob SHAs

| File | Blob SHA |
|---|---|
| \`backend/modules/employees/employees.service.js\` | \`1ba30c3b9e438998a74c0865f9dabe31b6412fad\` |
| \`backend/modules/employees/employees.controller.js\` | \`9177cfaf8439dca730fb299a575f8863cfefc7de\` |
| \`backend/modules/employees/employees.routes.js\` | \`e778d21fa4b368fa3dd387b27e19b56c13c166c6\` |
| \`backend/modules/employees/employees.extended.service.js\` | \`e2cb9bb6ab93753294fdaf22b6265aa7748b2300\` |
| \`backend/modules/employees/employees.extended.controller.js\` | \`0169bcbc94a13fa34c543027c286a0e9b13303bb\` |
| \`backend/modules/assets/assets.service.js\` | \`8d1b2dfd29dfa301c052687b3f9e330145ed5a07\` |
| \`backend/modules/assets/assets.controller.js\` | \`0d160d6d98cf5fcafc358f2cd86ee2b84a26093b\` |
| \`backend/modules/assets/assets.routes.js\` | \`9cdc158f353b949524a2afc47a9cda68e7774620\` |
| \`backend/modules/expenses/expenses.service.js\` | \`075d2922f0d83ea572994eb62cf516a80b182ccc\` |
| \`backend/modules/expenses/expenses.controller.js\` | \`9891eb69e204cf2381e3225e5a5d85749840ffa0\` |
| \`backend/modules/expenses/expenses.routes.js\` | \`ab1630796fe0c29505c88057c2a9010b1aa0efc6\` |
| \`backend/modules/performance/performance.service.js\` | \`8e3cef15dff7e8335532cc608009314e785c699a\` |
| \`backend/modules/performance/performance.controller.js\` | \`67944d101fcc33aab383a564cab9e73b73a8ca32\` |
| \`backend/modules/performance/performance.routes.js\` | \`7e537ecd4f2f8b1b4293ccd2c75c4e6e027fa241\` |
| \`backend/modules/notifications/notifications.service.js\` | \`4231cfd50440492e3af451d3759bbcb5bde20378\` |
| \`backend/modules/notifications/notifications.controller.js\` | \`fd28c8a15e28d6b35f256431e2f7cf7f56a175a9\` |
| \`backend/modules/notifications/notifications.routes.js\` | \`ef0555fd5e9f7702777276e04411d5858a6ab9d0\` |
| \`backend/modules/notifications/notification.routes.js\` | \`67c42ce109d88ac8286a73808ce7d1a186dddd37\` |
| \`backend/modules/reports/reports.controller.js\` | \`972228fd71f362761cb08b2182a4067a54e41f67\` |
| \`backend/modules/reports/reports.routes.js\` | \`4cc0ec5173eb7fb35a030cdcddda7f063030ed47\` |
| \`backend/prisma/schema.prisma\` | \`SCHEMA_FETCHED_ON_BRANCH; blob SHA recorded in source audit tool response\` |
