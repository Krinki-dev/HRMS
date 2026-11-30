# Cycle 01 — Phase 42 Source Audit: Compliance, Automation and Central KYC

**Date:** 2026-11-30  
**Branch:** architecture/postgres-tenant-isolation  
**Scope:** Compliance service/controller/routes/integration test; Automation task routes/index/queue; KYC route handlers and Central KYC helpers.  
**Method:** Static source and route registration inspection. No tests were executed, no code changed, and no database, migration, deployment or production data was touched.

## 1. Findings summary

| Finding | Priority | Status | Summary |
|---|---:|---|---|
| GAP-0086 strengthened | P2 | Open — conditional relational-integrity exposure | Compliance PF/ESI/PT/TDS/LWF summaries and dashboard also fetch payslips by company-owned run ID without independently filtering employee.company_id |
| GAP-0088 | P1 | Open | Automation task list/detail and task input routes are mounted behind authentication only; they lack HR/permission/creator authorization and return result_data/logs/captcha for all tasks in the company |
| GAP-0089 | P1 | Open | Automation task cancel updates by task ID only, without company_id or task ownership predicate |
| GAP-0090 | P1 | Open | KYC verify-contact endpoints have no HR-role check and provide a mobile/email hash verification oracle to any authenticated user in the Central tenant |
| GAP-0091 | P1 | Open | KYC link checks Central tenant ownership of the KYC record but does not verify supplied employeeId belongs to the authenticated operational company |

## 2. Compliance review

**Reviewed**
- backend/modules/compliance/compliance.service.js
- backend/modules/compliance/compliance.controller.js
- backend/modules/compliance/compliance.routes.js
- backend/test/compliance-integration.test.js

Positive controls:
- Compliance filings, missing-UAN list, UAN update and mark-filed paths bind companyId.
- Payroll-run lookups in dashboard, PF, ESI, PT, TDS and LWF summaries include company_id. This is the earlier fixed cross-company run-selection defect.
- Form 16 query explicitly filters employee.company_id.
- TDS declaration endpoints use req.user.employeeId for self-service; they do not accept arbitrary employee IDs from request body/path.
- PT slabs and LWF rules are global reference tables and are read-only in this service.

### GAP-0086 strengthened — payslip child rows rely on run ownership without employee-company predicate

The compliance dashboard resolves a payroll run by companyId and aggregates payslips by payroll_run_id only. PF, ESI, PT, TDS and LWF summary methods likewise resolve a company-owned run, then query payslips by payroll_run_id and include employee fields (including UAN, ESI IP and PAN in relevant outputs) without adding employee.company_id = companyId. Reports payroll summary has the same pattern.

The integration test compliance-integration.test.js proves the prior bug where payroll run lookup omitted company_id; it creates one run per company with correctly matched employees. It does not create a deliberately mismatched payslip (Company A run + Company B employee) and therefore does not prove the child relationship is same-company under inconsistent data.

This is a conditional data-integrity exposure, not evidence that normal payroll generation currently creates mismatched rows. Required remediation: add employee relation company predicate to every payslip read; validate employee/company consistency during payroll generation; add a negative mismatched-parent fixture test; assess composite FK strategy under the canonical PostgreSQL migration plan.

## 3. Automation task authorization

**Reviewed**
- backend/server.js
- backend/modules/automation/index.js
- backend/modules/automation/automation.routes.js
- backend/modules/automation/automation.queue.js
- backend/modules/automation/kyc/kyc.routes.js

The standard server mounts /api/v1/automation through automation/index.js. That index mounts automation.routes.js at the root before the /kyc subrouter. The root automation route file itself includes KYC endpoints plus task endpoints.

### GAP-0088 (P1) — Task result endpoints have no HR/permission/creator restriction

automation.routes.js applies router.use(auth), but does not apply checkModuleEnabled or a task-specific permission policy. KYC start/duplicate/read operations individually check an HR role allowlist. In contrast:
- GET /tasks filters only by company_id and returns fmtTask(t, false).
- GET /task/:taskId filters by task id + company_id and returns fmtTask(task, true).
- fmtTask includes resultData whenever result_data exists; it also returns task logs. The full detail form additionally returns captchaImage.
- POST /task/:taskId/captcha, /otp, /confirm and /refresh-captcha validate company_id and status but do not validate HR role, task creator or an explicit automation permission.

Thus any authenticated user in the same company can list task outputs/logs and inspect or interact with tasks, including Aadhaar KYC task results created by HR, unless a separate authorization layer outside the inspected route is added. No such layer is present in the inspected server/index/router chain.

Required remediation: require HR/appropriate automation permission for KYC task list/detail/input routes, or enforce strict triggered_by ownership for non-HR users; minimize returned result_data/logs; add tests for employee-vs-HR and same-company different-user access.

### GAP-0089 (P1) — Task cancellation is not company-scoped

POST /task/:taskId/cancel calls automation_tasks.update({ where: { id: taskId } }) directly. Unlike task detail/captcha/OTP/confirm/refresh routes, it does not first resolve task with company_id and does not constrain update by company_id or triggered_by. Any authenticated user with a task ID may cancel a task in another company in shared public storage.

Required remediation: resolve task by id + authenticated companyId and verify task ownership/HR authority; perform update with a company-bound predicate; add cross-company ID-tampering and same-company non-owner tests.

## 4. Central KYC access and company linkage

**Reviewed**
- backend/modules/automation/automation.routes.js
- backend/modules/automation/kyc/kyc.routes.js
- backend/shared/utils/centralDb.js

The KYC record lookups use immutable Central tenant UUID via withTenantRLS, which correctly prevents cross-Central-tenant record lookup. However, the approved product model allows multiple operational companies under one Central workspace, so Central tenant scope alone does not prove active-company authorization.

### GAP-0090 (P1) — KYC contact verification has no HR role guard

Both the root automation KYC route and KYC subrouter define POST /kyc/:kycId/verify-contact. The handler resolves the KYC record within the Central tenant, compares caller-supplied mobile/email against stored hashes and returns boolean verification results. Unlike adjacent KYC read/start/link endpoints, it does not check the HR role allowlist. Since the entire automation router is authenticated, any signed-in user in the Central tenant can use a known KYC ID as a contact-match oracle.

Required remediation: apply HR/explicit KYC permission guard; ensure the route is not exposed through an alternate registration; rate-limit and audit access; add non-HR denial tests.

### GAP-0091 (P1) — KYC linking does not validate employee's operational company

The KYC link handlers check HR role, resolve KYC record by Central tenantId and then call linkKycToEmployee(tenantId, kycId, employeeId). The Central helper updates central_kyc_records.employee_id under tenant_id + KYC id, but neither route nor helper validates that employeeId exists in req.user.companyId. In a workspace with multiple legal companies, an HR user authorized for Company A could submit a Company B employee UUID and link the Central KYC record to that employee.

Required remediation: before Central link, resolve the operational employee with id + req.user.companyId + active/non-deleted state; bind company context into the audit record; reject foreign IDs; add same-Central-tenant/different-company negative tests. Consider persisting operational company_id alongside the employee link in the Central record or a normalized tenant-company mapping if this relationship must remain auditable.

## 5. Test evidence and limits

- compliance-integration.test.js is a real PostgreSQL integration test (not mocked) and documents the historical run-selection data leak. It is environment-gated by COMPLIANCE_TEST_TENANT_DATABASE_URL and may skip if unset.
- The test file was inspected only; it was not executed in this audit session.
- No dedicated automation task cross-company/role test was located in the inspected paths.
- Runtime role, task-worker and Central DB behavior were not exercised.

## 6. Reviewed blob SHAs

| File | Blob SHA |
|---|---|
| backend/modules/compliance/compliance.service.js | 4e914e8fcdcbc2043c8bac2695f7ce7b22a7f52b |
| backend/modules/compliance/compliance.controller.js | 5866217fe794424514e3570063e5bb8f2658ae5c |
| backend/modules/compliance/compliance.routes.js | ff820d673f9e210a63a3739290818328a0968220 |
| backend/test/compliance-integration.test.js | 930849771c06321b8e3fdb9b8ae0258f69fda27f |
| backend/modules/automation/index.js | 3cbdc27fe387779101889f6b3aba75e271d08344 |
| backend/modules/automation/automation.routes.js | 8a1d3599a6149e26edbaa358cab4d5363d87689d |
| backend/modules/automation/automation.queue.js | 9700bdc0027b995014f42166bcba923e47f2b5a1 |
| backend/modules/automation/kyc/kyc.routes.js | 9597a8b15c50ad807fbb6534b036690f4d7f3202 |
| backend/shared/utils/centralDb.js | 2726b37a02a9b7948434c768d451ed50d6eb4397 |

## 7. Status

- Compliance: partial review; previous company-scoped payroll run fix confirmed in source and integration test; conditional payslip/employee relational integrity remains.
- Automation/KYC: four P1 source-confirmed authorization/ownership gaps added; no code fixes made.
- HRMS-D-004 and full analysis remain In Progress.
- No app code, test execution, DB, DDL, migration, deployment, payment, credentials or customer data changed; main untouched.
