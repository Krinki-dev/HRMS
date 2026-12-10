# Cycle 01 — Phase 42 Source Audit: Operational ownership batch 1

**Date:** 2026-11-30 (Asia/Kolkata)  
**Repository:** Krinki-dev/HRMS  
**Branch:** architecture/postgres-tenant-isolation  
**Scope:** Attendance, Leave, Payroll, Recruitment and Training service/controller/route ownership paths.  
**Method:** Static source and test-file inspection. No app code changed; no tests were executed; no runtime HTTP, browser E2E, database, migration, deployment or production operation was performed.

## 1. Limits

For each module, reviewed service queries, controller argument construction, route middleware and available ownership regression tests. Compared relevant Prisma relationships with the Phase 30 82-model inventory. This is a bounded module batch, not completion of HRMS-D-004. Unit-test files are evidence of test intent, not proof that tests pass.

## 2. Module disposition

| Module | Current source evidence | Remaining issue |
|---|---|---|
| Attendance | Employee and attendance operations generally validate authenticated company; pending regularization uses parameterized SQL joining employee and filtering company | employee_shifts lookup does not bind related shift to company; GAP-0071/GAP-0073 remain open |
| Leave | Controller passes req.db/companyId; self-service and manager/HR operations validate employee/company; GET / has leave.view permission; scope tests exist | GAP-0022 and GAP-0023 source claims appear superseded; CI/E2E still needed |
| Payroll | Runs are company-bound; payslip queries filter employee company; bonus create/delete validate run and employee | setEmployeeSalary does not validate salary_structure_id belongs to same company (GAP-0081) |
| Recruitment | Requisition/job/candidate paths mostly bind company; interview scheduling and offer creation validate candidate | interview detail/update/cancel/feedback and offer accept/decline omit company scope; feedback route uses auth only (GAP-0024) |
| Training | Current service validates training company and employee company for nomination, attendance and feedback; tests cover cross-company cases | GAP-0026's older statement is stale relative to current source; CI/E2E needed |

## 3. Attendance

Reviewed:
- backend/modules/attendance/attendance.service.js
- backend/modules/attendance/attendance.controller.js
- backend/modules/attendance/attendance.routes.js
- backend/test/attendance-tenant-ownership.test.js

Check-in/check-out first resolve employee by id + company_id. Attendance reads and mutations are resolved through company-owned employees. Pending regularization listing uses parameterized raw SQL joining regularization_requests to employees, applying the company predicate and excluding deleted employees. Approval/rejection verify request employee ownership before update.

Follow-up: check-in/check-out query employee_shifts by employee_id and effective dates, then include shift without a shift.company_id predicate. The employee is validated first and a separate Settings assignment path has company checks, so this is an integrity/query-path follow-up, not a proven exploit. Audit every writer and enforce same-company shift association defensively. GAP-0071 legacy/duplicate shift and holiday API and GAP-0073 permission-policy drift remain open.

## 4. Leave

Reviewed:
- backend/modules/leave/leave.service.js
- backend/modules/leave/leave.controller.js
- backend/modules/leave/leave.routes.js
- backend/test/leave-company-scope.test.js
- backend/test/leave-tenant-ownership.test.js

Controller passes req.db and authenticated req.user.companyId. Self-service uses authenticated req.user.employeeId; service verifies employee/company. HR-only dashboard selection is role-gated and still receives service ownership validation. Manager approvals bind employee to company and reporting_to manager identity. GET / includes checkPermission('leave','view'). Tests cover direct-report scope, route permission and cross-company identifiers.

Disposition:
- GAP-0022: current route source has leave.view and a route assertion exists. Update to **Fixed — Awaiting CI/E2E verification**.
- GAP-0023: current controller passes req.db; self-service uses authenticated employee identity; HR selection is role-gated; service checks company. Update to **Fixed — Awaiting CI/E2E verification**.
This does not sign off Leave: accrual, encashment, reports, notifications and exports remain to be reviewed.

## 5. Payroll

Reviewed:
- backend/modules/payroll/payroll.service.js
- backend/modules/payroll/payroll.controller.js
- backend/modules/payroll/payroll.routes.js
- backend/test/ownership-regression.test.js

Payroll run operations first resolve run by id + company_id. Employee population and attendance aggregation are company-filtered. Payslip retrieval/update resolve the company-owned run and filter employee relation by company. Bonus create/delete validate run and employee. Existing regression tests cover payslip retrieval/run ownership, employee-company filtering, bonus create/delete and controller DB argument wiring.

### GAP-0081 (P1) — Salary assignment accepts a salary structure ID without company validation

setEmployeeSalary(db, companyId, data) validates data.employee_id against companyId but does not resolve data.salary_structure_id with company_id = companyId before creating employee_salaries. salary_structures is company-owned; employee_salaries references it by ID only. In shared public storage, a caller able to supply another company's structure ID may create a cross-company parent association if that ID is known.

Required remediation: validate the structure by ID, company_id and active/deleted state before closing existing salary rows or creating the new row; perform validation and writes transactionally; add negative tests proving no existing salary row is closed on rejection. No code fix was made in this audit.

Additional integrity note: report/publish paths scope child payslips by a company-owned payroll_run_id after validating the run, relying on correct child-parent consistency. Prisma does not enforce a composite same-company FK between payslip employee and payroll run. Keep this in the broader D-004/D-005 relational-integrity review.

## 6. Recruitment

Reviewed:
- backend/modules/recruitment/recruitment.service.js
- backend/modules/recruitment/recruitment.controller.js
- backend/modules/recruitment/recruitment.routes.js

Requisition/job/candidate list/detail/mutation paths generally apply company filters or company-owned parent checks. Interview listing filters through candidate.company_id. Interview scheduling and offer creation validate candidate against companyId.

### GAP-0024 strengthened — Interview and offer object authorization incomplete (P1 / Open)

- getInterview(db,id) queries by ID only; controller does not resolve/pass companyId.
- updateInterview(db,id,data) and cancelInterview(db,id) update by ID only; controller does not resolve/pass companyId.
- submitFeedback(db,interviewId,interviewerId,data) finds feedback by interview ID + current user ID but does not verify interview candidate company or that the user is an assigned interviewer.
- POST /interviews/:id/feedback route uses auth only; it does not apply recruitment module permission middleware.
- acceptOffer(db,id) and declineOffer(db,id) fetch/update by ID only; controller does not pass companyId.
- Other interview/offer routes have action permissions, but permission middleware does not replace object-level company authorization.
- No recruitment-specific ownership test was found in inspected test paths. This is a source-confirmed authorization coverage gap; runtime exploitability was not tested.

Required remediation: pass authenticated companyId through interview/feedback/offer controllers and services; resolve each object through candidate.company_id; verify interviewer assignment; apply explicit feedback permission; add cross-company ID-tampering and unassigned-interviewer tests for get/update/cancel/feedback/accept/decline.

## 7. Training

Reviewed:
- backend/modules/training/training.service.js
- backend/modules/training/training.controller.js
- backend/modules/training/training.routes.js
- backend/test/training-tenant-ownership.test.js

Training list/detail/update/delete bind training to companyId. Nomination/list/attendance/feedback first resolve training under companyId. Employee IDs for nomination, attendance and feedback are independently checked against companyId before child writes. Employee training history validates employee and filters parent training by companyId. Dedicated tests cover foreign-company deletion, nomination, attendance, feedback and history.

GAP-0026's older statement that Training operations ignore companyId is no longer accurate for the inspected current service/controller. Update to **Fixed — Awaiting CI/E2E verification**, not Production Ready. Tests were inspected but not executed; authenticated E2E and background/report paths remain unverified.

## 8. Cross-module conclusions and next work

1. Many primary paths use direct company predicates, but child rows without company_id depend on validated parent ownership and relational consistency.
2. A child-ID query without resolving its company-owned parent is not safe merely because auth/module middleware ran.
3. Recruitment interview/offer methods are the clearest remaining object-level authorization gap in this batch.
4. Payroll salary assignment has a company-boundary risk through an unvalidated parent ID.
5. Attendance employee-shift and Payroll payslip/run relationships need integrity controls in addition to service filters.
6. Test-file presence is not a test result.

Five modules were partially traced. 82-model query-path certification is **not complete**. HRMS-D-004 remains **In Progress**; full project analysis remains **Incomplete**. Next batch: Employees, Organization, Assets, Expenses, Performance, Documents, Notifications and Reports, followed by workers, raw SQL, exports, WebSockets and platform-admin routes. No app code, SQL/DDL, migration, DB, deployment, payment, customer data or infrastructure changed. main untouched.

## 9. Reviewed blob SHAs

| File | Blob SHA |
|---|---|
| attendance.service.js | 85731d1ae50931f10ae51cf85987c58f9c7c4983 |
| attendance.controller.js | 98ed2570e1d8b6ea86b9deafca6d0ddebef9d18f |
| attendance.routes.js | b6249dfca2f6dbeb547a4d040f382478fd2c68df |
| leave.service.js | 7b7355f78d3693b26ca5fe38d4c115a13a2fc3ab |
| leave.controller.js | 6e31fc1d8cda74b3776ce320752fb6b21742d4a8 |
| leave.routes.js | 89b145462448ce9788c24301e4e7476e1b2a037c |
| payroll.service.js | 33328b0977fd4959cbacc0435dc1ff9499f49600 |
| payroll.controller.js | 8b38cb52af9782766a363971e387df3060fab65f |
| payroll.routes.js | 5426fe5692d9df9a767504b140b27d83dd11ac2c |
| recruitment.service.js | 434d38de4b783ec5aee21c845e5117dd1d09d3f2 |
| recruitment.controller.js | 405dd6bdac73f371e05564309d71720de2bac2f3 |
| recruitment.routes.js | 29bf8fbf994019e6dc97c68e17008d7717a7cdcd |
| training.service.js | 92df2cc033b0be83889ee1f4a42438599ee6ce03 |
| training.controller.js | c35f996c4e25fbf44cc7e4c2f327b55ce00ef815 |
| training.routes.js | b6cf54913ca6a7c2a4f0d095bb39e8f9185b484a |
| attendance-tenant-ownership.test.js | ec4cfa5440321996ad563eed18103d639ad8be2e |
| training-tenant-ownership.test.js | 3ccf2376582899a26b01693c86052876181e2696 |
| leave-company-scope.test.js | fc2aeadd408be49e7ae104b3f1d0dcb32dcc3a95 |
| leave-tenant-ownership.test.js | f04be7d8e63a19f2131117c5e323e75d789d1c91 |
| ownership-regression.test.js | 779096d14539fb0f5883026c7a4375af223a7863 |
