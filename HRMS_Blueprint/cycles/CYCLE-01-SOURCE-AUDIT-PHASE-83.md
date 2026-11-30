# Cycle 01 — Phase 83 Compliance and Automation reference audit

**Date:** 2026-11-30  
**Repository:** `Krinki-dev/HRMS`  
**Working branch:** `architecture/postgres-tenant-isolation`  
**Scope:** Reconcile active Compliance and Automation routes/services, their employee/payroll/task references, and schema-only compliance-file references. Static source and schema inspection only.

## 1. Executive result

- Re-fetched Compliance routes, controllers and service, Automation module index, root task router, nested KYC routes, nested Management routes and worker queue.
- Confirmed the Automation module mounts three active task-related surfaces: root `automation.routes`, nested `kyc/kyc.routes`, and nested `management/management.routes`. The Management router repeats the same task authorization and cancellation weaknesses as the root router.
- Revalidated **GAP-0086 P2**, **GAP-0088 P1**, **GAP-0089 P1**, **GAP-0090 P1**, and **GAP-0113 P1**. No new canonical gap ID assigned; no canonical finding closed.
- Compliance's active payslip summary paths consistently scope the parent payroll run by company, but their child payslip queries use `payroll_run_id` alone. This is a further active manifestation of GAP-0086.
- `compliance_files` is present in Prisma and historical blueprint flows, but no active backend writer/reader was found in the reviewed current backend search results. Treat it as a dormant/schema-only reference until a supported file-storage workflow is implemented and mounted; do not invent live records or migration work for it.
- No tests, runtime requests, SQL execution, database operations or migration were performed.

## 2. Automation route topology and authorization

### Active mount chain

- `backend/server.js` uses `safeUse('/api/v1/automation', './modules/automation/index')`.
- `backend/modules/automation/index.js` mounts:
  - `/` → `automation.routes.js`
  - `/kyc` → `kyc/kyc.routes.js`
  - `/management` → `management/management.routes.js`
  - `/gst` → `gst/gst.routes.js`

### GAP-0088 P1 — task confidentiality and authorization

- Root `automation.routes.js` and nested `management/management.routes.js` both apply authentication but do not apply an HR/module permission or task-creator check to task list/detail/input endpoints.
- Both list handlers scope tasks to `req.user.companyId`, but their formatter returns `resultData` and task logs. Both detail handlers return full task data including captcha image.
- Both routers expose captcha, OTP, confirm and refresh-captcha input handlers. These handlers check that the task belongs to the authenticated company and that its status is expected, but do not verify the actor is HR/authorized creator.
- The task result can contain KYC identity data; captcha/OTP and review actions are sensitive workflow controls, not ordinary company-wide task metadata.
- **Disposition:** Open, source-confirmed and expanded to include both mounted router surfaces. Company predicate is a positive control but does not replace actor authorization or data minimization.
- **Acceptance:** Central task policy applied consistently to both routers; deny ordinary employee; permit explicitly authorized HR/creator; minimize list/detail fields; protect captcha/OTP/review inputs; audit reads and state-changing actions; test both URL prefixes.

### GAP-0089 P1 — cancellation is unscoped in both mounted task routers

- Root `automation.routes.js::POST /task/:taskId/cancel` updates `automation_tasks` using task ID alone.
- Nested `management/management.routes.js::POST /task/:taskId/cancel` repeats the same ID-only update.
- Neither handler first resolves a task by authenticated company nor checks creator/authorized role, nor conditions the mutation on an allowed active status.
- **Disposition:** Open, source-confirmed; evidence expanded to both mounted routes.
- **Acceptance:** Single atomic conditional update by task ID + company ID + authorized actor/role + allowed active status; foreign-company, unrelated-actor, completed and already-cancelled attempts must not mutate state.

### GAP-0113 P1 — worker datasource propagation

- Root KYC and nested KYC start paths attempt to read `req.db._datasources?.db?.url`, then fall back to environment URLs.
- `automation.queue.js` constructs a second Prisma client from the supplied URL. If absent, task status/log/screenshot helpers become no-ops; worker code may use its schema-default client path.
- Worker task status/input operations use task ID without company predicate.
- **Disposition:** Open, source-confirmed datasource propagation defect; actual fallback behavior in a deployed configuration remains untested.
- **Acceptance:** Carry an explicit trusted datasource descriptor from the resolver that created `req.db`; remove Prisma private-internal inspection and global/default fallback; reject missing descriptors; company-bind worker task operations; test shared schema and dedicated storage configurations.

## 3. Compliance payroll reference reconciliation

### GAP-0086 P2 — payslip child reads omit employee-company predicate

Compliance service uses a company-scoped payroll run as the parent, but the following child queries filter payslips by run ID without independently requiring the payslip employee to belong to the authenticated company:

- `dashboard`: payslip aggregate for payroll statistics.
- `pfSummary`: payslips for PF/ECR generation.
- `esiSummary`: payslips for ESI summary/challan.
- `ptSummary`: payslips for PT summary/challan.
- `tdsSummary`: payslips for TDS summary.
- `lwfSummary`: payslips for LWF summary.

The `generateForm16` path is a positive control: it filters payslips through `employee.company_id = companyId` and excludes deleted employees.

**Disposition:** Open, source-confirmed. This is the same canonical payslip/run/employee relationship gap, not a new finding.

**Acceptance:** Add `employee: { company_id: companyId, deleted_at: null }` or an equivalent proven company-owned join to every payslip child query and aggregate; two-company corrupted-child fixture must never affect summaries, generated statutory output or employee details. Keep parent run scoping.

### TDS declaration self-service

- Mounted GET/POST `/tds/declaration` handlers derive employee ID from authenticated `req.user.employeeId`; the client does not supply the employee ID.
- Service reads/writes `tds_declarations` by employee ID + financial year. There is no explicit company predicate at this child table boundary.
- This is not assigned a new gap because the employee identity binding is part of the existing user↔employee/company integrity contract (GAP-0046). Acceptance must prove `req.user.employeeId` resolves to a non-deleted employee whose `company_id` equals the authenticated operational company before accessing declarations.

### Other Compliance controls observed

- Filing list, calendar, ensure and mark-filed paths scope `compliance_filings` by company ID.
- UAN updates include both employee ID and authenticated company ID.
- Form 16 payslip query explicitly scopes through the employee's company.
- PT slabs and LWF rules have no company ID and are treated as shared statutory reference data, not tenant-owned records.

## 4. Compliance file storage — schema-only status

- Prisma declares `compliance_files` with `company_id` and optional `filing_id`; no Prisma relation to `compliance_filings` is declared.
- Current backend search found no active service/controller writer or reader for this table. Historical blueprint flows describe MinIO persistence and retrieval, but those documents do not establish current implementation.
- **Disposition:** Dormant/schema-only reference, not a confirmed live route or active data-copy path. Before enabling file persistence, validate filing ID + company ID together and use a server-controlled storage object key; signed download URLs must be authorized against the same company/filing.
- No new canonical gap ID assigned. Confirm product launch scope before classifying this as a delivery blocker.

## 5. Acceptance and release gates

1. Two-company automation fixtures for both root and `/management` prefixes; ordinary employee denied task list/detail/captcha/OTP/confirm/cancel; authorized HR/creator allowed within company only.
2. Verify no KYC result, decrypted identity, captcha image, OTP or review payload is returned to unauthorized actors; audit permitted access.
3. Exercise task cancellation concurrently with worker status updates; ensure company/actor/status conditional update is atomic and terminal states cannot be overwritten.
4. Run Compliance summaries against a deliberately mismatched payslip/run/employee fixture; no foreign employee contributes to dashboard, PF, ESI, PT, TDS or LWF output.
5. Verify TDS declaration self-service rejects absent, deleted or company-mismatched employee binding.
6. Keep compliance_files marked schema-only until a real mounted workflow and storage lifecycle are evidenced; any future file operation must validate filing/company pair.
7. All PostgreSQL behavior tests run only in disposable environments after canonical operational PostgreSQL baseline approval. GAP-0003 P0 remains a hard gate.

## 6. Verification and safety

- Sources: `backend/server.js`; `backend/modules/automation/index.js`; `automation.routes.js`; `kyc/kyc.routes.js`; `management/management.routes.js`; `automation.queue.js`; `compliance.routes.js`; `compliance.controller.js`; `compliance.service.js`; `backend/prisma/schema.prisma`.
- No tests, Prisma validation/generation, runtime HTTP, SQL parsing/execution, DB/catalog query, migration, backup/restore, deployment, payment/provider, credential or destructive operation.
- No application source/test/schema/SQL changed. Documentation-only checkpoint; `main` untouched.
- No new canonical gap ID assigned and no existing finding closed. `copyAllowed=false`.

**Next:** Complete the remaining operational model/reference rows and route inventory, then reconcile all 121 canonical findings against the current source and exact-head acceptance suite. Keep implementation blocked until the PostgreSQL baseline and owner decisions are independently verified.


## Addendum — Phase 83/84 cross-module identity dependency and shift-reader coverage

### GAP-0094 P2 — Attendance and Leave both read employee shift without shift-company predicate

- Attendance `checkIn` loads `employee_shifts` by employee ID/effective date and includes `shift` without `shift.company_id = companyId`.
- Leave `calculateDays` independently loads the employee's shift by employee ID and includes `shift` without validating the shift's company.
- Settings assignment writer validates the selected employee IDs under the authenticated company and verifies the shift under that company; this is a positive write-path control, not proof of clean historic data or safe direct DB writes.
- **Disposition:** Existing GAP-0094 remains Open; acceptance must exercise both Attendance check-in and Leave working-day calculation against a deliberately mismatched employee_shift/shift fixture. No additional gap ID.

### GAP-0046 P1 — authenticated employee self-service relies on user↔employee company equality

- Payroll `GET /my-payslips` and `GET /my-payslips/:month/:year` derive employee ID from `req.user.employeeId` and query payslips by employee ID, publication and deletion status. They do not independently resolve the employee under `req.user.companyId`.
- Compliance TDS declaration GET/POST similarly derive employee ID from the token; service queries declarations by employee ID + financial year.
- Attendance today/check-in/check-out and Leave self-service validate employee ID + company through `requireCompanyEmployee` or an equivalent company-scoped employee lookup before use.
- The Payroll and TDS self-service paths therefore depend on the canonical identity invariant that the authenticated user’s employee_id references an active employee whose company_id equals the authenticated operational company. This is the existing GAP-0046 identity/relational integrity contract, not a separate finding.
- **Acceptance:** Login/token issue must reject or repair no user/employee company mismatch; Payroll and TDS endpoints must explicitly verify the employee binding under company before returning data or writing declarations; test a token/user row whose employee_id points to another company, missing employee, deleted employee and no employee binding.

No new canonical gap ID assigned. These dependencies strengthen GAP-0046 and GAP-0094 acceptance coverage.
