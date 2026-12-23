# Phase 143 — Operational Tenant Isolation Reconciliation

**Date:** 2026-12-16  
**Target:** Issue #18 — P0: Prove tenant isolation for the shared Operational PostgreSQL schema  
**Status:** IN PROGRESS — NOT CLOSED  
**Working ref:** PR #24 — `fix/role-tenant-isolation-ci` → `main`  
**Database scope:** Disposable CI PostgreSQL only. No customer/production database was queried, migrated, or changed.

## 1. Frozen enforcement decision

The current frozen Operational design does **not** select Operational PostgreSQL RLS. Tenant database/schema routing is separate from company isolation inside a shared Operational `public` schema. Company isolation is enforced at the application/service boundary using the authenticated company identity, mandatory company-scoped predicates, parent-record ownership validation, and transactions for multi-step writes.

Central database RLS is a separate control and is not evidence that the shared Operational schema is isolated.

The company identity is taken from the signed access-token claim (`req.user.companyId`), not from arbitrary request body/query/header values. A non-platform authenticated user without a company identity now fails closed in `backend/shared/middleware/auth.js`. All authenticated Operational route groups then run `requireCompanyContext` after authentication. The guard verifies the signed company identity against an active Operational `users` row and verifies the user's role is either system-wide or owned by that same company; it overwrites the employee ID from the current database row. It blocks platform administrators who have not explicitly selected a company or do not have a valid Operational membership. Candidate self-service routes are a separate signed-session flow and resolve company ownership from the Central candidate session. Platform-admin Central operations remain a separate path.

Because Operational RLS is not selected, a no-op Operational session/RLS middleware is not an isolation control and is not counted as proof. The proof must come from complete company scoping and real two-company tests.

## 2. Current Prisma model inventory

The earlier Phase 142 source audit counted 82 Operational models. The current `backend/prisma/schema.prisma` contains **87**. Five models were added after that inventory:

- `employee_leave_locks`
- `payroll_publication_deliveries`
- `candidate_onboarding_invites`
- `candidate_onboarding_consents`
- `candidate_documents`

Current static classification (each model appears in exactly one category):

| Ownership shape | Count | Meaning |
|---|---:|---|
| Direct `company_id` | 38 | Row carries its own company scope. |
| Parent relation only | 34 | Ownership must be inherited and validated through the owning parent (Employee, Candidate, Cycle, Training, Asset, Claim, Task, User, etc.). A single-column foreign key alone does not prove same-company ownership. |
| No direct company field or Prisma relation | 15 | Root/global/legacy or scalar parent references. Each requires explicit service validation or a documented global/unused disposition. |
| **Total** | **87** | Static schema inventory; not by itself an isolation proof. |

### 2.1 Direct `company_id` models (38)

`branches`, `departments`, `designations`, `employees`, `employee_leave_locks`, `users`, `roles`, `shifts`, `holidays`, `leave_types`, `salary_structures`, `payroll_runs`, `payroll_publication_deliveries`, `compliance_filings`, `compliance_files`, `job_requisitions`, `job_postings`, `candidates`, `candidate_onboarding_invites`, `candidate_onboarding_consents`, `candidate_documents`, `appraisal_cycles`, `trainings`, `assets`, `expense_policies`, `automation_tasks`, `automation_credentials`, `automation_schedules`, `notification_config`, `accounting_integrations`, `backup_config`, `tenant_db_config`, `tenant_branding`, `audit_logs`, `temp_exports`, `announcements`, `surveys`, `employee_onboarding_draft`.

### 2.2 Parent-relation models (34)

`employee_documents`, `employee_bank_accounts`, `password_resets`, `token_blacklist`, `employee_shifts`, `attendance`, `leave_balances`, `leave_applications`, `employee_salaries`, `payslips`, `employee_transfers`, `employee_exits`, `exit_checklist_items`, `candidate_stage_history`, `interviews`, `interview_feedback`, `offers`, `performance_goals`, `appraisals`, `training_nominations`, `training_attendance`, `training_feedback`, `training_certificates`, `asset_allocations`, `expense_items`, `automation_logs`, `automation_screenshots`, `announcement_reads`, `survey_questions`, `survey_responses`, `employee_addresses`, `employee_education`, `employee_family`, `employee_prev_employment`.

The `surveys` direct-company model and its `survey_questions` / `survey_responses` children have no active module consumer in current code search; treat the family as legacy/unused pending owner confirmation, not as permission to drop it.

### 2.3 No direct company field or Prisma relation (15)

| Model | Ownership disposition / required control |
|---|---|
| `companies` | Root company record; its primary `id` is the company identity. |
| `otp_store` | Authentication support/legacy table; confirm key namespace and active runtime consumer before relying on it. |
| `temp_auth_tokens` | Scalar `user_id`; no active module consumer found in current code search. Treat as legacy until confirmed unused and separately retired. |
| `regularization_requests` | Scalar `employee_id`; Attendance service must resolve the Employee under authenticated `company_id` before read/write. |
| `compoff_records` | Scalar `employee_id`; no active module consumer found in current code search. Treat as legacy pending owner confirmation. |
| `leave_encashments` | Scalar `employee_id`; Payroll selects eligible employees under the authenticated company before processing. |
| `payroll_bonuses` | Scalar `employee_id` and `payroll_run_id`; Payroll validates the run and employee against the same company. |
| `fnf_settlements` | Scalar Employee/Exit references; Employee Exit service validates the company-owned Exit and Employee before processing. |
| `tds_declarations` | Scalar `employee_id`; Compliance now verifies Employee `id + company_id + active state` before self-service read/write. |
| `pt_slabs` | Global statutory reference data; no tenant-owned employee data. |
| `lwf_rules` | Global statutory reference data; no tenant-owned employee data. |
| `expense_claims` | Scalar `employee_id`; Expenses now verifies Employee `id + company_id + active state` before read/write. |
| `portal_urls` | No active module consumer found in current code search; legacy/global configuration pending owner confirmation. |
| `sync_conflict_logs` | No active module consumer found in current code search; legacy/global table pending owner confirmation. |
| `system_logs` | No active module consumer found in current code search; legacy/global table pending owner confirmation. |

The no-consumer findings are repository-search results, not permission to drop tables. No table or column has been removed.

## 3. Source changes made on main during this P0 work

- Backend CI now runs Payroll and Compliance PostgreSQL integration suites using the restricted `hrms_operational_app` role instead of the database owner.
- Auth rejects non-platform authenticated users when the signed token has no Operational company identity.
- Dashboard statistics now scope employee, attendance, leave, requisition, birthday and activity queries to the authenticated company. Audit actors are loaded through company-scoped User and Employee lookups rather than an invalid unscoped relation include.
- Reports payroll and attendance summaries now scope child payslips/attendance through company-owned Employees. Invalid `payroll_runs.deleted_at` and `attendance.company_id/deleted_at` filters were removed; attendance late counts use the schema field `late_arrival`.
- Expenses validates Employee company ownership for claim create/detail/approval/rejection/deletion, scopes claim lists to company employees, and binds every item approval to both `item_id` and `claim_id`.
- Compliance scopes PT/TDS/LWF and dashboard payslip aggregation to company-owned Employees. TDS self-service validates the signed Employee and company before reading/writing declarations.
- Performance filters goals/appraisals by Employee IDs belonging to the authenticated company, and validates Employee ownership before goal approval/appraisal finalization.
- Training nomination lists now filter scalar Employee references against active Employees in the authenticated company; nomination, removal and attendance writes validate the same company.
- Assets validates the allocated Employee belongs to the asset's company before return/settlement actions.
- Automation task update/log/screenshot/poll operations now require both task ID and company ID. Worker execution fails closed if tenant DB URL or company context is absent; it no longer falls back to a default Prisma database. HR task controls also require HR role and company-scoped updates.
- Both KYC employee-link route variants validate the Employee against the authenticated company before linking.
- Audit Log list/detail/export now filter by company and hydrate User/Employee actors through company-scoped lookups; the prior unscoped list and invalid relation includes were removed.
- Announcement audience creation validates every target User belongs to the company; read markers validate the announcement `id + company_id`.
- `requireCompanyContext` is applied after authentication to all authenticated Operational routers, including nested Automation/KYC and Management routes. Candidate public onboarding/verification routes remain separate and use signed candidate sessions.

## 4. Restricted-role PostgreSQL tests added

The following new integration suites use `OPERATIONAL_RESTRICTED_TEST_DATABASE_URL` (restricted `hrms_operational_app`, not owner/superuser/BYPASSRLS):

- `dashboard-company-ownership.integration.test.js`
- `reports` payroll and attendance ownership assertions in `compliance-integration.test.js` and `dashboard-company-ownership.integration.test.js`
- `performance-company-ownership.integration.test.js`
- `assets-company-ownership.integration.test.js`
- `expenses-company-ownership.integration.test.js`
- `automation-task-company-ownership.integration.test.js`
- `training-company-ownership.integration.test.js`
- `operational-auth-company-membership.integration.test.js`
- `audit-company-ownership.integration.test.js`
- `notifications-company-ownership.integration.test.js`

Additional static/unit guards:

- `operational-model-ownership-inventory.test.js` fails if the schema model set or ownership classification changes without updating the inventory.
- `auth-company-context.test.js` verifies missing company identity fails closed and signed company identity is preserved.
- `operational-route-company-context.test.js` verifies every authenticated Operational router executes the company-context guard after authentication.

The existing Payroll and Compliance integration tests were switched to the restricted role. At checkpoint commit `771cae560a0146ef1e46c1e3e625bc635253633f`, CI completed successfully: **671 Backend tests passed, 0 failed, 0 skipped**; Tenant Migration PostgreSQL Integration and Supabase Preview passed. Subsequent additions (active user/role membership verification, Audit/Notification and Training coverage) require a fresh exact-head CI run before recording a current pass. This remains evidence for a selected module subset, not proof for every model and path.

## 5. Remaining P0 closure gates

Issue #18 remains OPEN until all of these are complete:

1. Reconcile all 87 models against every mounted API, service method, controller, nested child reference, worker, queue, import, export, report and raw SQL path. Reuse prior Phase 1–142 audits; only revalidate changed/current source and uncovered paths.
2. Verify every parent-only/scalar child write checks that the referenced Employee/User/Candidate/Task/Asset/Claim/Run/Exit belongs to the authenticated company. Add composite database constraints where the current schema can safely support them; where not, prove service validation and document the limitation.
3. Verify all raw SQL and background workers carry the same authenticated company context. Confirm there is no fallback to an unscoped/default Operational client.
4. Run adversarial Company A / Company B tests under the restricted application role for every module and all critical read/write/export paths, including foreign IDs supplied through path/body/query and missing company context. Tests must not be skipped in required CI.
5. Reconcile global/legacy tables with an owner and documented usage decision. Do not delete them as part of this issue without a separate migration and retention review.
6. Update the final 87-model × API/service/job coverage matrix and only then close Issue #18.

No Operational RLS policy was added. No production/customer database migration was executed. The current tests prove only the modules explicitly covered above; they do not yet prove complete isolation for all 87 models.

## Follow-up verification — PR #24

The follow-up implementation on the isolated branch `fix/role-tenant-isolation-ci` extends the Phase 143 reconciliation with selected source fixes and restricted-role PostgreSQL proofs. The verified code head is `b90f6d516229e8a9899254d98dbfe437a28c8d07`.

### Added or strengthened coverage

- Role assignment error-contract assertions now match the service's opaque not-found errors.
- Employee onboarding draft employee links: foreign-company rejection and same-company success.
- Employee nested bank-account and document operations: foreign-company create/read/update/delete rejection.
- Attendance regularization: company-scoped list, submit, approve and reject.
- Payroll: deliberately corrupted foreign-company bonus and leave-encashment scalar references do not enter another company's payroll.
- Training: trainer employee and target department must belong to the authenticated company.
- Assets: asset creation validates an active same-company branch; existing return test validates both asset and allocated employee ownership.
- Recruitment: requisition department/designation/branch references are validated on create/update and again before approval/posting; interview, feedback, offer and interviewer references are company-scoped.
- PostgreSQL advisory-lock queries used by Employee and Recruitment now return a text-cast result so Prisma can deserialize them.

### Exact-head verification

- Backend Tests: run **3663**, **706 passed, 0 failed, 0 skipped**.
- Tenant Migration PostgreSQL Integration: run **3004**, **passed**.
- The new two-company integration suites in Backend Tests used `OPERATIONAL_RESTRICTED_TEST_DATABASE_URL` (restricted Operational application role). The separate Tenant Migration PostgreSQL Integration workflow also passed. No production/customer database or migration was used.

### Remaining P0 work

Issue #18 remains **OPEN**. This follow-up does not certify the full 87-model × mounted API/service/worker/raw-SQL/import/export matrix. Remaining work includes complete path proof for every unlinked model, parent-only child paths outside the Employee nested set covered above, all raw SQL and background/import/export consumers, missing/forged company context, and adversarial coverage of every mounted Operational path. PR #24 is not merged; the verified code head is pending review/merge.

### Disposition of the 15 models without direct `company_id` or a declared Prisma relation

- `companies`: root tenant/company identity table; not a company-owned child record.
- `otp_store`: active auth path; key is built from tenant ID + operational company ID + normalized email (`buildOtpIdentifier`).
- `regularization_requests`: active attendance path; ownership is resolved through the employee. PR #24 adds two-company restricted-role list/submit/approve/reject coverage.
- `leave_applications` and `leave_balances` are parent-only employee records with a second `leave_type_id` reference. PR #24 scopes all reviewed read/decision paths through both the company-owned employee and company-owned leave type, and validates leave-type ownership before balance writes; restricted-role PostgreSQL tests seed corrupted foreign leave-type rows and verify reads/approvals/cancellations/balance mutations fail closed.
- `leave_encashments`: active payroll input; PR #24 validates both employee and leave-type ownership during processing, reprocessing and run deletion. Restricted-role PostgreSQL fixtures prove foreign employee rows remain untouched, foreign leave types fail closed, and a foreign encashment linked to a company-owned payslip cannot be reset.
- `payroll_bonuses`: active payroll input; writes validate run and employee company, while processing and deletion now fail closed if a run contains a bonus for a foreign-company employee. Restricted-role PostgreSQL fixtures verify foreign bonus rows are not processed or deleted.
- `fnf_settlements`: active employee-exit path; PR #24 now verifies settlement `employee_id` matches the company-scoped exit employee, and scopes salary-structure and leave-type inputs to the same company. A restricted-role PostgreSQL test covers corrupted settlement, salary and leave references.
- `tds_declarations`: active compliance path; access is resolved through a company-scoped employee; existing Compliance PostgreSQL coverage remains.
- `expense_claims`: active expenses path; claims are resolved through company-scoped employee ownership; existing Expenses PostgreSQL coverage remains.
- `pt_slabs` and `lwf_rules`: shared statutory reference catalogues keyed by state; intentionally global, not tenant-owned operational records.
- `temp_auth_tokens`, `compoff_records`, `portal_urls`, `sync_conflict_logs`, and `system_logs`: no active mounted backend consumer was found in the reviewed repository paths; treat as dormant/unmounted until a consumer is introduced. Any future activation must define ownership and company scoping first.

This is a source-level disposition, not a substitute for the full model × route/job matrix. The global and dormant classifications must be revisited if new consumers are added.

## 8. Dashboard company-scope follow-up (GAP-0130)

- Revalidated `backend/modules/dashboard/dashboard.routes.js`: total employee and birthday reads constrain `company_id`, active status and `deleted_at`; attendance joins through the employee's authenticated company; requisitions constrain direct `company_id`.
- Hardened approved and pending leave counts to require both the employee and the related leave type to belong to the authenticated company. This excludes legacy/corrupt leave applications whose employee belongs to Company A but whose `leave_type_id` points to Company B.
- Extended `backend/test/dashboard-company-ownership.integration.test.js` with two-company PostgreSQL fixtures, including deliberately corrupted Company A employee → Company B leave-type references for both approved and pending applications. The test asserts they do not inflate Company A's dashboard counts.
- Exact code/test head `b90f6d516229e8a9899254d98dbfe437a28c8d07`: Backend Tests run 3663 **706/706, zero skips**; Tenant Migration PostgreSQL Integration run 3004 **passed**.
- GAP-0130 is fixed for the reviewed mounted Dashboard statistics/activity paths in PR #24, pending merge. This does not establish the full Issue #18 matrix or certify unrelated dashboard frontend wiring (GAP-0131 remains separate).

## Follow-up batch — 2026-12-16 (PR #24)

The next focused review added three guardrails on the isolated PR branch:

1. **Mounted-router inventory:** backend/test/operational-route-company-context.test.js now derives mounted route modules from server.js and the nested Automation router, then requires each route to appear in the company-context guard inventory or an explicit platform/public-session exemption. This prevents a newly mounted Operational router from silently escaping the guard test.
2. **User-to-Employee company binding:** requireCompanyContext now verifies any non-null users.employee_id resolves to a non-deleted Employee whose company_id equals the authenticated Operational company. A foreign Employee link fails closed with HTTP 403; users without an Employee link remain valid. The restricted-role two-company integration test includes both the corrupted foreign-link rejection and the no-Employee admin case.
3. **Automation worker database routing:** the Aadhaar KYC task route no longer falls back to DEV_TENANT_DATABASE_URL. It requires the database URL from the already-resolved tenant Prisma client and returns HTTP 503 before creating a task if that URL is unavailable. A unit test verifies the queue rejects missing company/database context and the route has no generic development-database fallback.

### Exact-head verification

- Code/test head: 9322ae3b1086f14693ac307703a2b469fb7b0cd8
- Backend Tests run 3672: **709 passed, 0 failed, 0 skipped**.
- Tenant Migration PostgreSQL Integration run 3013: **passed**.
- The router-inventory test also passed on its earlier isolated checkpoint (Backend Tests run 3668: 707 passed, 0 failed, 0 skipped).
- PR #24 remains open and unmerged. Issue #18 remains OPEN: the complete 87-model × mounted API/service/worker/raw-SQL/import/export matrix and its full adversarial coverage are not yet complete.
- No production/customer database, migration, deployment, or live provider operation was touched.

## Follow-up batch — 2026-12-16: raw SQL, imports/exports and scalar references

### Source review completed in this batch

- Operational raw SQL reviewed in Attendance, Employee, Recruitment and Leave:
  - Attendance pending regularizations use a parameterized join from regularization_requests to employees and filter employees.company_id plus deleted_at.
  - Employee code allocation uses a transaction advisory lock keyed by company and selects existing employee codes with company_id.
  - Recruitment candidate conversion uses a transaction advisory lock keyed by company and computes the next employee code with WHERE company_id = bound company ID.
  - Leave balance reservation locks the employee_leave_locks row by both employee_id and company_id.
- No unsafe/raw unparameterized Operational query was found in those reviewed service paths. This is a focused source review, not a claim that every script, migration or generated SQL statement has been certified.
- Employee CSV export obtains its data through exportList with company_id. Bulk import receives companyId from the authenticated controller, resolves department/designation/branch names from company-scoped maps, and calls the company-scoped Employee create service. XLSX preview is non-persistent and explicitly does not commit rows.
- OTP storage is an active exception among the unlinked models: auth builds its identifier from immutable tenant ID + operational company ID + normalized email, and requires all three values before writing or verifying an OTP.
- The 15-model inventory remains unchanged. The source review reconfirmed regularization_requests is employee-owned and company-filtered; compoff_records, temp_auth_tokens, portal_urls, sync_conflict_logs and system_logs have no active mounted consumer in the reviewed paths; pt_slabs/lwf_rules are global statutory reference data. Dormant/global status is not permission to delete or allow tenant writes.
- Payroll processing selects encashments only for employees from the company-scoped employee set, then explicitly validates both Employee and leave-type company ownership. Payroll bonus processing validates Employee ownership after resolving the company-owned run.
- GST lookup is intentionally outside the Operational company-isolation matrix: it uses the Central public GST registry and is separately recorded as GAP-0150 for public-route rate/cost/task-lifecycle controls. No GST public-access policy was changed in this batch.

### Two additional defensive fixes/tests

1. Attendance regularization approval now includes the already company-validated employee_id in its conditional status update. If a request's employee reference changes between validation and approval, the compare-and-set affects zero rows and attendance is not written.
2. Added a restricted-role PostgreSQL fixture that deliberately connects a Company A employee to a Company B shift. Attendance check-in ignores the foreign shift timing, and Leave day calculation ignores the foreign shift week-offs. Both readers already had company predicates; this batch adds the missing corrupted-data acceptance proof.

### Exact-head verification

- Code/test head: d2a109a31a7bd5605542d7d93b0a43064f7a5de6
- Backend Tests run 3677: **713 passed, 0 failed, 0 skipped**.
- Tenant Migration PostgreSQL Integration run 3018: **passed**.
- The new regularization compare-and-set unit test and the corrupted cross-company Employee Shift PostgreSQL test both passed in the exact-head Backend Tests run.
- No production/customer database, migration, deployment, live provider operation or customer data was touched.

### Closure boundary

GAP-0094 is fixed for the reviewed Attendance and Leave shift-reader paths: both require the related shift to belong to the authenticated company, and the deliberate corrupted-reference PostgreSQL test now proves the behavior under the restricted application role. The schema still has scalar employee_id/shift_id references rather than a composite same-company FK; no DDL change was made.

Issue #18 remains **OPEN**. The source review and tests above close only selected paths. The full 87-model × mounted API/service/worker/raw-SQL/import/export matrix, every parent-only child path, and adversarial tests for every critical read/write/export path remain incomplete.


## Follow-up batch — 2026-12-16: parent-owned Training and Asset child readers

### Source-confirmed findings and fixes

1. **Training feedback reader**
   - `backend/modules/training/training.service.js#get` loaded `training_feedback` through the company-owned Training parent but returned every feedback row without checking the scalar `employee_id`.
   - Because `training_feedback` declares a relation to `trainings` only, the Training FK did not prove that the feedback author belonged to the same company.
   - The detail reader now includes feedback employee IDs in its company-scoped Employee lookup, filters feedback to those employees, and returns the validated Employee projection. This also prevents foreign employee feedback comments/ratings from being returned for a corrupted cross-company reference.
   - Added `backend/test/training-tenant-ownership.test.js` regression coverage with one Company A and one Company B feedback row.

2. **Asset allocation reader**
   - `backend/modules/assets/assets.service.js#get` and `list` loaded allocations through a company-owned Asset but retained allocation rows whose scalar `employee_id` belonged to another company. Those rows include employee-linked fields such as FnF deduction details.
   - Both readers now retain only allocations whose employee was independently resolved under the authenticated company. The detail response attaches only that validated Employee.
   - Added `backend/test/assets-tenant-ownership.test.js` regression coverage proving a corrupted foreign-employee allocation (including a distinct deduction amount) is omitted.

### Verification status and limits

- Code and unit-test changes were committed to PR #24 branch `fix/role-tenant-isolation-ci`.
- Code/test head verified in CI: `ec6107d715ed1c97931c0157fd2c386738d43ab7` (documentation commits are included in the same head).
- Exact latest code/test head `ec6107d715ed1c97931c0157fd2c386738d43ab7`: Backend Tests run 3682 **715 passed, 0 failed, 0 skipped**; Tenant Migration PostgreSQL Integration run 3023 **passed**. Both new Training and Asset reader regression tests passed in this exact-head Backend Tests run. Supabase Preview was skipped because the branch is not associated with a Supabase preview branch.
- The new regression tests are mock/service-level tests. They do not replace a restricted-role PostgreSQL corruption fixture for Training feedback or Asset allocations; those two adversarial database proofs remain outstanding.
- PR #24 remains open and unmerged. Issue #18 remains OPEN P0; the complete 87-model × mounted API/service/worker/raw-SQL/import/export matrix remains incomplete.
- No production/customer database, migration, deployment or live provider operation was touched.


## Follow-up batch — 2026-12-16: parent-owned child readers and atomic Expense decisions

### Findings and code changes

1. **Training feedback (`training_feedback.employee_id`, scalar-only):** the company-owned Training parent did not prove the feedback author belonged to that company. `training.service#get` now resolves all referenced Employees under the same company and filters feedback by that ownership. Same-company historical feedback is retained even when the Employee is soft-deleted; nomination and attendance display continues to exclude soft-deleted Employees. Added unit and dedicated restricted-role PostgreSQL corruption tests.
2. **Asset allocations (`asset_allocations.employee_id`, scalar-only):** Asset detail/list now independently resolve allocation Employees under the authenticated company and hide foreign-Employee allocation rows and linked FnF deduction metadata. Extended the restricted-role PostgreSQL fixture to exercise both detail and list reads against a deliberately mismatched Company A Asset → Company B Employee allocation.
3. **Recruitment interview feedback (`interview_feedback.interviewer_id`, scalar-only):** `getInterview`, `listInterviews`, and `getCandidate` now filter nested feedback by users belonging to the authenticated company. The read filter intentionally retains historical feedback by inactive same-company users. Added unit coverage for Interview and Candidate detail plus a restricted-role PostgreSQL fixture with a Company B user attached to a Company A interview's feedback.
4. **Expense claim approval/rejection (`expense_items.claim_id` child ownership):** approval now validates the entire submitted item-ID set against the target claim before writes, updates item rows with both item ID and claim ID, and performs item + claim changes in one transaction. The final claim transition is a compare-and-set bound to the previously validated employee ID and `pending` status. Rejection uses the same employee/status-bound conditional transition. Controller maps foreign item IDs to 404 and stale/non-pending decisions to 409. Added a restricted-role PostgreSQL mixed-valid/foreign-item test proving all writes roll back.

### Exact-head verification

- Exact code/test head: `34e820c00d33afaa4ac01e2c90b6146957a90ca9`.
- Backend Tests run 3694: **722 passed, 0 failed, 0 skipped**.
- Tenant Migration PostgreSQL Integration run 3035: **passed**.
- New/extended restricted-role PostgreSQL tests for Training feedback, Asset allocation readers, Recruitment feedback readers and Expense item approval rollback passed in Backend Tests.
- An intermediate run (3693) exposed one stale mock assertion after the Training reader was changed to preserve same-company soft-deleted feedback. The assertion was corrected; exact-head run 3694 is green.

### Scope boundary

These are selected parent-owned reader/writer paths, not full module certification. `GAP-0002` / Issue #18 remains OPEN P0 until the complete 87-model × mounted API/service/worker/raw-SQL/import/export matrix, missing/forged context cases and all critical adversarial paths are reconciled. PR #24 remains open and unmerged. No production/customer database, migration, deployment or live provider operation was touched.


## Follow-up batch — 2026-12-17: Payroll salary ownership and employee parent projections

### Source findings and fixes

1. **Payroll Salary Structure ownership**
   - Payroll run processing now validates each active Employee Salary's related Salary Structure belongs to the authenticated company and is not soft-deleted before calculating payslips.
   - Manual payslip LOP recalculation performs the same ownership validation before salary calculations or writes.
   - Employee lifecycle promotion validates the current Salary Structure ownership before closing salary history or creating a new salary/transfer record. The invalid `is_active` filter was also removed from a Salary Structure lookup because that field is not present on the Prisma model.
   - Added unit and restricted-role PostgreSQL regression coverage for corrupted Company A Employee Salary → Company B Salary Structure references. Rejection is asserted to happen before salary, designation, transfer or payslip mutation.

2. **Employee nested parent references**
   - Employee read projections now carry parent `company_id` for Department, Designation, Branch, Manager and Login User references, and suppress mismatched nested records.
   - Employee export projections were updated to select the parent company IDs too, preventing valid same-company parent records from being accidentally suppressed by the formatter.

3. **Compliance missing-UAN reader**
   - `complianceService.missingUAN` previously returned a company-owned Employee's Department name without independently checking the Department company.
   - It now selects the Department company ID and suppresses the nested Department if it does not match the requested company.
   - Added a two-company restricted-role PostgreSQL fixture with a Company A Employee deliberately pointing to a Company B Department.

4. **Payroll payslip readers**
   - `listPayslips`, `getPayslip` and `monthlyReport` now independently validate nested Department/Designation company IDs before returning those projections.
   - Added a restricted-role PostgreSQL fixture with a Company A employee deliberately assigned to a Company B Department; all three readers must retain the valid payslip but return the foreign Department as null.

### Exact-head verification

- Exact code/test head: `5373b0f677aeedf30170f217ec3917aeda366632`.
- Backend Tests run 3712: **728 passed, 0 failed, 0 skipped**.
- Tenant Migration PostgreSQL Integration run 3053: **passed**.
- The Compliance and Payroll regression fixtures ran in the Backend Tests workflow against the CI PostgreSQL setup. No production/customer database, migration, deployment or live provider operation was used.

### Additional uncovered nested-parent read paths

A follow-on source scan found additional employee-to-organization projections that still need the same deliberate corrupted-reference review and, where confirmed, sanitization/tests:

- Attendance dashboard records, unmarked employee lists and monthly summary projections include Employee Department (and in one reader Designation) without selecting/validating the parent company.
- Reports attendance and payroll summaries include Employee Department names without independently validating the Department company.
- Leave pending-approval and leave-report projections include Employee Department names without independently validating the Department company.
- Performance appraisal list projections include Employee Department names without independently validating the Department company.

These are recorded as open audit work, not treated as fixed by the Employee service formatter or by the Payroll/Compliance changes above. The schema still uses single-column Employee parent references and does not enforce same-company parent ownership with composite foreign keys.

### Scope boundary

Issue #18 remains **OPEN P0**. Exact-head CI proves the listed regressions only; it does not certify the full 87-model × mounted API/service/worker/raw-SQL/import/export matrix. PR #24 remains open and unmerged. No production/customer database, migration, deployment or live provider operation was touched.


## Follow-up batch — 2026-12-17: nested Employee → Department read projections

### Source fixes

The follow-on scan identified company-owned Employee records whose optional Department relation could still point at another company's Department in legacy/corrupt data. The Employee row was scoped, but nested Department names were not independently checked.

- **Attendance:** dashboard attendance records, not-marked employee rows, unmarked list and monthly report now select Department company ownership and suppress foreign Department projections. The formatted dashboard response emits null for a suppressed Department.
- **Reports:** monthly attendance and payroll summaries now select Department company ownership and suppress foreign Department projections. When a Department filter is supplied, the filter additionally requires that Department to belong to the authenticated company.
- **Leave:** pending approvals and leave reports now select Department company ownership and suppress foreign Department projections.
- **Performance:** team appraisal results now select Department company ownership and suppress a foreign Department projection.
- Earlier Payroll and Compliance fixes remain in place; this batch completes the nested Department/Designation projections found by the current source scan in those reviewed modules.

### Regression evidence

- Added `backend/test/nested-parent-read-ownership.test.js` for fast service/controller regression coverage.
- Added `backend/test/nested-parent-read-ownership.integration.test.js`, which creates two companies under the restricted Operational application role and deliberately corrupts Company A Employee → Company B Department. It exercises Attendance dashboard/unmarked/monthly readers, Leave pending/report readers, Performance team appraisals, and both Reports endpoints against PostgreSQL.
- Exact code/test head: `23565952e079583e1a4bdb59f325a8df98ecefbe`.
- Backend Tests run 3721: **737 passed, 0 failed, 0 skipped**.
- Tenant Migration PostgreSQL Integration run 3062: **passed**.
- No production/customer database, production migration, deployment or live provider operation was used.

### Remaining scope boundary

The fixes and new restricted-role fixture close only the reviewed nested Employee → Department/Designation read projections. They do not prove all parent-owned scalar references or all 87 Prisma models. The complete 87-model × mounted API/service/worker/raw-SQL/import/export matrix, all remaining child ownership paths and the global/dormant model disposition remain open. Issue #18 remains **OPEN P0**; PR #24 remains open and unmerged.


## Follow-up batch — 2026-12-17: authentication and notification relation ownership

### Source findings and fixes

1. **Authentication Employee/Role references:** password login loaded a user's Employee and Role relations without checking that either belonged to the user's authenticated Operational company. OTP login, refresh-token renewal and one-time-token exchange repeated the same unscoped relation loading. A corrupt Company A User → Company B Employee/Role could therefore affect login payload identity, signed employee ID, role name/permissions or session renewal before the normal Operational request guard ran.
   - Added `authService.hasValidCompanyRelations(user)` to reject a user whose loaded Role or linked Employee belongs to another company.
   - Applied the fail-closed check to password login, OTP login, refresh-token renewal and OTT exchange. Existing deleted/terminated Employee checks remain in place.
   - Added auth company-selection regression assertions for the relation checks and all four entry/session paths.

2. **Role-assignment notification references:** notification stakeholder selection loaded Role and Employee relations without independent company validation; role assignment lookup also fetched the Role by ID alone.
   - Stakeholder selection now accepts only company-owned Roles and no longer loads unused Employee relations.
   - Role-assignment notification resolves the target Role by ID + company ID and resolves the target Employee by ID + company ID before using the employee name. A foreign Employee reference falls back to the account email rather than exposing foreign employee data.
   - Added `backend/test/event-notifier-company-ownership.integration.test.js`, using the restricted Operational application role and deliberately corrupted Company A User → Company B Employee and Company B Role references. The test stubs outbound email to prevent provider activity and asserts the notification content/audience remain company-scoped.

### Exact-head verification

- Exact code/test head: `3d5e0a7cb89f1db2a3675c636cc865ea67740162`.
- Backend Tests run 3729: **739 passed, 0 failed, 0 skipped**.
- Tenant Migration PostgreSQL Integration run 3070: **passed**.
- No production/customer database, production migration, deployment or live provider operation was used.

### Scope boundary

These checks close the reviewed auth/notification relation paths only. They do not certify every user/role/employee relation or the full 87-model × mounted API/service/worker/raw-SQL/import/export matrix. Issue #18 remains **OPEN P0** and PR #24 remains open and unmerged.


## Follow-up batch — 2026-12-17: Role catalogue, assignment and notification ownership

### Source findings and fixes

- The Roles catalogue previously included any `is_system` role regardless of company. Role assignment used the same broad predicate, so a Company A administrator could be offered/assigned a Company B role if that foreign role was marked system.
- Role user counts used an unfiltered relation count, allowing users from another company with a corrupted `role_id` reference to affect the visible Company A count. Role removal also used an unfiltered count, allowing foreign-company users to block a Company's role lifecycle.
- The service now includes only company-owned roles plus explicitly global system roles (`company_id IS NULL AND is_system = true`). Role assignment uses the same rule. User counts are grouped through `users.company_id = authenticated company`, and role removal counts users only within the role-owning company.
- Authentication's company-relation validator now allows only a role owned by the user's company or an explicitly global system role; deleted roles and foreign-company Employee references fail closed.
- Notification stakeholder selection follows the same company/global-system rule. Role-assignment notifications do not dispatch if the target Role is not owned by the company or explicitly global, and target Employee names are resolved only through company-scoped Employee lookups.

### Regression evidence

- Added `backend/test/roles-company-ownership.test.js` for Role list, assignment, global-role exception, user counts and removal.
- Extended `backend/test/roles-company-ownership.integration.test.js` with restricted-role PostgreSQL fixtures proving foreign company system roles are excluded, global system roles remain available, foreign users do not inflate role counts or block role removal, and cross-company role assignment is rejected.
- Extended `backend/test/event-notifier-company-ownership.integration.test.js` to prove a foreign-company system Role does not qualify as a stakeholder or produce a role-assignment alert. Outbound email is stubbed.
- Exact code/test head: `38ed4ae5d1884ecf277af9956e4612562a58fc3a`.
- Backend Tests run 3739: **743 passed, 0 failed, 0 skipped**.
- Tenant Migration PostgreSQL Integration run 3080: **passed**.
- No production/customer database, production migration, deployment or live provider operation was used.

### Scope boundary

These changes close the reviewed Role catalogue/assignment/count/notification paths only. They do not certify every role/user reference or the complete 87-model × mounted API/service/worker/raw-SQL/import/export matrix. Issue #18 remains **OPEN P0**; PR #24 remains open and unmerged.


## Follow-up batch — 2026-12-17: onboarding scalar references and candidate consent ownership

### Employee onboarding draft (`employee_onboarding_draft.employee_id`)

- Revalidated the existing `saveStep` guard: a supplied Employee ID is resolved using `id + authenticated company_id + non-deleted state + allowed active employment status` before the draft is updated. The draft itself is scoped by `id + company_id`.
- Hardened `getDraft` and `listDrafts` so a corrupted foreign-company/deleted Employee reference is returned as `employeeId: null`, not as a foreign identifier.
- Hardened `completeDraft` to validate any linked Employee against the draft company before completion and to fail closed when the draft or linked Employee is not owned by that company. Completion remains repeatable for a valid draft.
- Extended `employee-nested-company-ownership.integration.test.js` under the restricted Operational application role: a Company A draft is deliberately corrupted to reference a Company B Employee; detail/list hide the reference, completion rejects, a foreign Employee cannot be saved, and a same-company Employee can be linked.
- Extended `employee-nested-ownership.test.js` with service-level read/completion regression coverage.
- GAP-0118 is fixed for the reviewed draft save/read/complete paths in this PR branch, pending merge. The scalar FK still does not enforce company equality at the database level.

### Candidate onboarding consent (`candidate_onboarding_consents`)

- Source review confirmed public invite resolution validates the invite token, candidate existence/deletion state and `invite.company_id === candidate.company_id`.
- All candidate-onboarding raw SQL row locks reviewed in `candidate-onboarding.service.js` are parameterized and bind the invite/company; document finalization also locks the candidate by `id + company_id` and consent by invite/company/candidate.
- Hardened the latest-consent reader to filter by `invite_id + company_id + candidate_id`.
- Hardened consent withdrawal to update only rows matching `invite_id + company_id + candidate_id + method + active-withdrawal state`.
- Added unit assertions for the consent read and withdrawal predicates. The candidate verification service's Central raw SQL paths were also source-reviewed: tenant-scoped operations include `tenant_id`; issue/revoke paths additionally bind the company and resolve the Operational Candidate/Employee by `id + company_id` before writing.
- GST raw SQL was classified separately: `central_gst_records` is an intentionally shared Central public registry, not a tenant-owned Operational model. It is not counted as evidence for Operational company isolation.

### Exact-head verification

- Exact code/test head: `665fe0123105d8bc49c33b7c45bfa5c744a5e28a`.
- Backend Tests run 3752: **745 passed, 0 failed, 0 skipped**.
- Tenant Migration PostgreSQL Integration run 3093: **passed**.
- The new corrupted Employee onboarding draft integration fixture ran under `OPERATIONAL_RESTRICTED_TEST_DATABASE_URL`. No production/customer database, production migration, deployment or live provider operation was used.

### Scope boundary

The above closes selected onboarding scalar-reference paths only. It does not certify every parent-owned scalar reference or the complete 87-model × mounted API/service/worker/raw-SQL/import/export matrix. Issue #18 remains **OPEN P0**; PR #24 remains open and unmerged.


## Follow-up batch — 2026-12-17: Automation worker datasource propagation (GAP-0113)

### Source finding and remediation

- Both mounted KYC start routes previously attempted to recover the tenant database URL through Prisma's undocumented `req.db._datasources` internals. The nested route additionally fell back to `DATABASE_URL` and `DEV_TENANT_DATABASE_URL`; the root route used an environment fallback in its earlier implementation.
- The in-process queue then created a second Prisma client from the recovered URL. This meant the worker did not necessarily use the same classified tenant database handle that tenant middleware had already resolved for the request.
- Removed all URL extraction, global/default environment fallbacks and second-client construction from the queue path. Both KYC routes now pass the already-resolved `req.db` handle into `enqueue`; `runWorker` validates that handle and uses it directly. The worker and failure handler share the same client, and queue task updates continue to require both `task_id` and authenticated `company_id`.
- The queue no longer disconnects this client because it is the middleware's process-cached tenant client, not a queue-owned connection. The existing in-process queue retains the reference until the job completes.
- The UIDAI automation release gate remains disabled; no external UIDAI portal action was enabled or executed.

### Regression evidence

- Updated `backend/test/automation-worker-company-context.test.js` to reject missing DB/company context, reject URL-only payloads, assert both mounted KYC routes pass `req.db` without private Prisma/environment access, and verify `runWorker` supplies the exact same DB object to the worker and company-scoped update helper.
- Existing restricted-role PostgreSQL coverage in `backend/test/automation-task-company-ownership.integration.test.js` continues to prove that task status, logs and screenshot writes reject another company's task ID.
- Exact code/test head: `c806d0ebaf25ac8e995348d57601886ad69425e3`.
- Backend Tests run 3768 retry: **747 passed, 0 failed, 0 skipped**.
- Tenant Migration PostgreSQL Integration run 3109: **passed**.
- The first run of Backend Tests on the same code head had one unrelated payroll reprocessing failure (`RUN_ALREADY_PROCESSING`); rerunning only that failed job passed all 747 tests. No payroll code was changed for the retry.

### GAP-0113 disposition and limits

- The source-confirmed private-datasource/fallback/second-client defect is fixed for the current in-process KYC queue path and verified by CI. The worker now uses the same middleware-resolved Operational client by object identity rather than attempting to reconstruct a connection string.
- Deployment-level runtime tests for each supported storage topology and multi-process worker architecture were not performed. The queue is still process-local; this change does not turn it into a durable distributed queue.
- Issue #18 remains **OPEN P0**. This selected worker fix does not certify the complete 87-model × mounted API/service/worker/raw-SQL/import/export matrix. PR #24 remains open and unmerged. No production/customer database, production migration, deployment or live provider operation was used.


## Follow-up batch — 2026-12-17: Department aggregate ownership

### Finding and remediation

- `settings.listDepartments` previously returned Prisma's unfiltered `_count.employees`; a corrupted Company B Employee → Company A Department scalar reference could inflate Company A's displayed headcount.
- `settings.deleteDepartment` used the same unfiltered relation count to decide whether a Company A Department had employees. A foreign Company's corrupted reference could therefore block Company A from retiring its own Department.
- Replaced both relation counts with explicit employee queries scoped by `employees.company_id = authenticated company_id`. Department listing groups employee counts by department ID only within the authenticated company; deletion counts only same-company employees.

### Regression evidence

- Added `backend/test/settings-department-count-ownership.test.js` for scoped list counts, foreign-reference-safe deletion and preservation of the same-company `HAS_EMPLOYEES` guard.
- Extended `backend/test/settings-company-ownership.integration.test.js` under the restricted Operational application role: a Company B Employee is deliberately linked to a Company A Department; Company A sees a zero employee count and can soft-delete its Department without affecting the foreign Employee.
- Exact code/test head: `85252e3be138a2a3151cf64b6c8166a947516386`.
- Backend Tests run 3774: **750 passed, 0 failed, 0 skipped**.
- Tenant Migration PostgreSQL Integration run 3115: **passed**.

### Scope boundary

This closes the reviewed Department aggregate/count paths only. Other aggregate projections and the complete 87-model × mounted API/service/worker/raw-SQL/import/export matrix still require reconciliation. Issue #18 remains **OPEN P0**; PR #24 remains open and unmerged. No production/customer database, production migration or deployment was used.


## Follow-up batch — 2026-12-17: Training and Payroll aggregate ownership

### Training nomination and attendance counts

- `trainingService.list` previously returned unfiltered relation counts for nominations and attendance. The child tables hold scalar `employee_id` values without an Employee relation, so a corrupted Company B employee reference on a Company A training row could affect Company A's displayed totals.
- The list now resolves Employee IDs belonging to the authenticated company and groups nominations/attendance only for those employee IDs and the returned company-owned training IDs. Empty training/employee sets short-circuit to zero counts.
- Added `backend/test/training-list-count-ownership.test.js` and extended `training-company-ownership.integration.test.js` under the restricted Operational application role with Company A and Company B nomination/attendance rows. Company A's list counts only Company A's rows.

### Payroll salary-structure counts

- `payrollService.listSalaryStructures` previously used an unfiltered `_count.employee_salaries` relation count. A foreign Employee salary row corrupted to reference Company A's Salary Structure could inflate Company A's structure count.
- The list now groups employee salary rows by structure only where the related Employee belongs to the authenticated company.
- Added `backend/test/payroll-salary-structure-count-ownership.test.js` and restricted-role PostgreSQL fixture `payroll-salary-structure-count-ownership.integration.test.js` with a Company B Employee salary deliberately referencing Company A's Salary Structure. Company A's displayed count excludes that row.

### Exact-head verification

- Exact code/test head: `c148807f8644ef978266d6543f89d1c45c88ae11`.
- Backend Tests run 3782: **754 passed, 0 failed, 0 skipped**.
- Tenant Migration PostgreSQL Integration run 3123: **passed**.
- These are selected aggregate projection fixes, not full module or tenant-isolation certification. Issue #18 remains **OPEN P0**; PR #24 remains open and unmerged. No production/customer database, migration or deployment was used.


## Follow-up batch — 2026-12-17: Shift, Designation and Branch aggregate ownership

### Findings and remediation

- Settings Shift lists and deletion checks previously used unfiltered `employee_shifts` relation counts. Because `employee_shifts.employee_id` is a scalar without an Employee relation, a Company B assignment to a Company A Shift could inflate the displayed employee count or block Company A from retiring the Shift.
- Designation and Branch lists/deletion checks used unfiltered Employee relation counts. Corrupted Company B Employee → Company A Designation/Branch scalar references could similarly affect Company A's aggregate totals and lifecycle operations.
- Added company-aware aggregation helpers. Shift counts now group active assignment rows only for Employee IDs belonging to the authenticated company; Designation and Branch counts group Employees by the relevant scalar field with `employees.company_id = authenticated company_id`. Delete guards use the same company predicate.
- Department counts were already hardened in the preceding batch using the same company-filtered pattern.

### Regression evidence

- Added `backend/test/settings-org-reference-count-ownership.test.js` for company-scoped Shift, Designation and Branch counts and delete guards.
- Extended `backend/test/settings-company-ownership.integration.test.js` under the restricted Operational application role: Company B Employee references to Company A Department, Designation and Branch, plus a Company B Employee Shift assignment to Company A Shift, do not affect Company A counts or prevent Company A soft-deletion.
- Exact code/test head: `fe875ca1551bd640c465e8eb66749c6c88f9e390`.
- Backend Tests run 3788: **760 passed, 0 failed, 0 skipped**.
- Tenant Migration PostgreSQL Integration run 3129: **passed**.

### Scope boundary

These changes close the reviewed Settings aggregate/count paths only. They do not certify every parent-owned scalar reference or the complete 87-model × mounted API/service/worker/raw-SQL/import/export matrix. Issue #18 remains **OPEN P0**; PR #24 remains open and unmerged. No production/customer database, migration or deployment was used.


## Follow-up batch — 2026-12-17: Employee document object-key ownership

### Source finding and remediation

- MinIO employee-document uploads use the object-key layout `${companyId}/employee-documents/${uuid}${extension}` via `minio.buildObjectName`.
- `employees.getDocumentFile` validated that the requested Employee and document belonged together, but `downloadDocument` then passed `document.file_url` directly to `minioClient.getObject`. It did not verify the object key's company prefix. A corrupted Company A document row pointing at a Company B object key could therefore cause a cross-company object read.
- `addDocument` also accepted a caller-supplied `fileUrl` without validating its ownership prefix, and `getDocuments` returned raw `file_url` values.
- Added `validateEmployeeDocumentObjectKey(companyId, objectKey)`. Document creation now rejects a non-empty key outside the authenticated company's `employee-documents` prefix with a controlled 400. Document metadata reads redact invalid keys to `null`; employee response formatting also suppresses invalid keys. The download controller returns 404 for a missing/foreign key before calling MinIO.
- Existing uploads created by `minio.uploadFile(companyId, 'employee-documents', ...)` continue to satisfy the required prefix. Legacy rows with non-prefixed `file_url` values now have the URL redacted and cannot be downloaded until separately reconciled; no bulk data migration/backfill was run.

### Regression evidence

- Extended `backend/test/employee-document-security.test.js` to test valid/foreign key classification, prove the actual download handler does not call MinIO for a foreign key, reject foreign keys at creation, and redact foreign keys from document metadata.
- Updated the restricted-role `employee-nested-company-ownership.integration.test.js` fixture to use the actual company-owned MinIO key format.
- Exact code/test head: `7f36e921b305f1140738c2445799a81a637e93b7`.
- Backend Tests run 3801: **764 passed, 0 failed, 0 skipped**.
- Tenant Migration PostgreSQL Integration run 3142: **passed**.
- No real MinIO object, production/customer storage, production database, migration or deployment was accessed.

### Scope boundary

This closes the reviewed Employee Document object-key ownership paths only. Candidate-document paths already enforce their company prefix; other storage domains and legacy object-key reconciliation remain separate work. Issue #18 remains **OPEN P0**; PR #24 remains open and unmerged.


## Follow-up batch — 2026-12-17: Central company-document tenant object-key ownership

### Source finding and remediation

- Central `company_documents` rows are tenant-scoped and the upload path stores MinIO object keys under `${tenantId}/company-documents/`.
- The tenant-facing company-document download previously selected a row through tenant RLS and then generated a presigned URL from `object_key` without verifying the key prefix. A corrupted row could therefore point to another tenant's object.
- The platform-admin review-download path intentionally crosses tenant boundaries for authorized platform administrators, but it also trusted the row's raw `object_key` without checking that the key matched the row's own `tenant_id`.
- Added `validateTenantCompanyDocumentObjectKey(tenantId, objectKey)`. Tenant-facing download validates against the authenticated/resolved tenant ID; platform-admin review download now selects the row's `tenant_id` and validates against that row value before presigning. Invalid/missing keys return 404.

### Regression evidence

- Added `backend/test/platform-company-document-storage-ownership.test.js` for valid/foreign key classification and source-order assertions proving both download routes validate ownership before `minio.getPresignedUrl`; the platform-admin query must select `tenant_id`.
- Exact code/test head: `b2721be2abdc4cd367db77da53f000a72758257a`.
- Backend Tests run 3808: **767 passed, 0 failed, 0 skipped**.
- Tenant Migration PostgreSQL Integration run 3149: **passed**.
- No real MinIO object, production/customer storage, production database, migration or deployment was accessed.

### Scope boundary

This closes the reviewed Central company-document object-key paths only. Other storage domains and the complete 87-model × mounted API/service/worker/raw-SQL/import/export matrix remain to be reconciled. Issue #18 remains **OPEN P0**; PR #24 remains open and unmerged.


## Employee photo private-read correction — GAP-0037 P1 (2026-12-18)

### Verified code/test head — 2026-12-18

- Added `GET /api/v1/employees/:id/photo` behind the existing authentication and company-context middleware plus `employees.view` permission.
- The service resolves only a non-deleted Employee belonging to the authenticated company, accepts only the legacy `/uploads/employees/` reference shape and a filename bound to that Employee ID, rejects path traversal/non-matching names, and confirms the target is a regular file.
- The API returns private/no-store responses with `X-Content-Type-Options: nosniff` and revalidates the stored image signature before serving it. Path review found the employee photo directory resolves to repository-root `uploads/employees`, while `server.js` mounts `backend/uploads`; these are distinct paths, so the source does not prove the current static mount serves employee photos. A static deny was not retained because it could block unrelated backend upload assets; runtime symlink/mount verification remains required.
- Employee list/detail, auth payload and Leave avatar payloads now expose the authenticated API endpoint rather than the disk path. The shared Avatar component fetches it through the authenticated Axios client, revokes object URLs on cleanup, and falls back to initials when access or loading fails.
- Added contract and service-behavior tests covering route permission/context, company/deleted-employee lookup, traversal rejection, the photo/static-root path distinction, API photo URLs, image signatures, malware-scan ordering and avatar fallback/cleanup.

- Exact code/test head `1eb90d23bd6bc52bb334fb49992f8e239747833e`: Backend Tests run `50204405249` — **806 passed, 0 failed, 0 skipped**; Frontend Build run `50204405271` — **passed**; Tenant Migration PostgreSQL Integration run `50204405279` — **passed**.
- PR #24 remains open and unmerged. No production/customer storage, database, migration or deployment was accessed.

### Remaining GAP-0037 work — still OPEN

- Storage remains local disk; this change is not the planned private MinIO/object-storage migration and includes no file migration or customer data movement.
- Upload now validates JPEG/PNG/WebP/GIF file signatures against the declared MIME type, scans the bounded file with the existing fail-closed ClamAV service before the Employee record is updated, and removes the staged disk file on validation/scan/database failure. The upload remains local-disk storage; metadata stripping, explicit employee consent, consent withdrawal/revocation and their adversarial tests remain outstanding.
- Do not mark GAP-0037 closed until the remaining upload/privacy controls are implemented and exact-head CI plus relevant runtime tests pass. No production/customer storage, database, migration or deployment was accessed.


## Follow-up batch — 2026-12-17: KYC worker datasource propagation guard

### Source correction

- The in-process KYC queue now receives the exact Operational Prisma client already resolved and attached by tenant middleware. The root Automation route and nested KYC route pass `db: req.db`; neither route reads Prisma's private `_datasources` property or falls back to `DATABASE_URL` / `DEV_TENANT_DATABASE_URL`.
- The queue no longer creates a second Prisma client from a recovered URL. `runWorker` requires a database handle exposing the Operational automation-task delegate and an authenticated `companyId`, then supplies that same client through worker helpers. Failure handling also reuses the same middleware-owned client; it does not disconnect a client it does not own.
- The nested route now checks for the resolved Operational DB before creating a task, preventing an orphaned task when request tenant context is unavailable.
- Worker task status updates, input polling and task existence checks retain both `id` and `company_id` predicates. Log and screenshot helpers first require a task owned by that company. The separate restricted-role PostgreSQL test continues to reject a foreign task ID for status, log and screenshot writes.
- UIDAI portal automation remains disabled by its explicit release gate; no live UIDAI operation was attempted.

### Regression and CI evidence

- `backend/test/automation-worker-company-context.test.js` now covers URL-only queue payload rejection, both mounted route handoffs, nested-route fail-closed ordering, worker rejection without the resolved DB, exact DB object identity and company-scoped helper calls.
- Exact code/test head: `54b28ae6cac397672d833eecd73297c1d56dcd8e`.
- Backend Tests run `49968840900`: **768 passed, 0 failed, 0 skipped**.
- Tenant Migration PostgreSQL Integration run `49968840950`: **passed**.
- These CI runs used disposable test databases. No production/customer database, migration, deployment, customer storage or live provider operation was used.

### Scope boundary

GAP-0113's source-confirmed datasource-propagation defect is fixed for the current process-local queue implementation. Runtime verification across shared-schema, dedicated-schema, dedicated-database, external-cloud and customer-local deployment topologies remains outstanding, as does durable multi-process queue/restart behavior. This does not close Issue #18 or certify the full 87-model × mounted API/service/worker/raw-SQL/import/export matrix. Issue #18 remains **OPEN P0**; PR #24 remains open and unmerged.


## Follow-up batch — 2026-12-17: Payroll salary-structure lifecycle ownership

### Source correction

- `listSalaryStructures` already counted salary assignments through company-owned Employees. The adjacent `updateSalaryStructure` and `deleteSalaryStructure` guards counted every `employee_salaries` row by `salary_structure_id` alone.
- A corrupted Company B Employee → Company A Salary Structure reference could therefore make Company A's structure appear in use and block Company A from updating or soft-deleting its own structure. This was a lifecycle/aggregate ownership inconsistency; it did not establish a cross-company read of the salary row.
- Both lifecycle counts now use the same Employee relation predicate as the list count: `employee.company_id = authenticated company_id`. The existing `setEmployeeSalary` guard continues to reject foreign/deleted structures before closing current salary history; salary reads also filter the related structure by company and active state.

### Regression and CI evidence

- Extended `backend/test/payroll-salary-structure-count-ownership.test.js` to assert company-scoped update and delete count predicates.
- Extended `backend/test/payroll-salary-structure-count-ownership.integration.test.js` under the restricted Operational PostgreSQL application role. A Company B Employee is deliberately assigned Company A structures; those foreign assignments do not inflate Company A's count, block Company A's structure update or block its soft-delete. The same fixture retains a positive control proving Company A's own assignment is counted.
- Exact code/test head: `4ad8537f91c1d88faea6146cf915ff37455b4e08`.
- Backend Tests run `49969766338`: **770 passed, 0 failed, 0 skipped**.
- Tenant Migration PostgreSQL Integration run `49969766467`: **passed**.
- No production/customer database, migration, deployment or live provider operation was used.

### Scope boundary

This closes the reviewed Payroll Salary Structure list/update/delete ownership-count paths and retains the separate salary assignment/process/LOP checks. It does not certify every Payroll endpoint or the full 87-model × mounted API/service/worker/raw-SQL/import/export matrix. Issue #18 remains **OPEN P0**; PR #24 remains open and unmerged.

## Follow-up batch — 2026-12-17: provisioning recovery company-bound admin lookup

- A focused raw-SQL scan found that `provisioningRecovery.service.js` looked up an active tenant administrator by email alone. The service later compared the returned user to the immutable `operational_company_id`, so the path failed closed rather than activating the wrong user; however, a same-email user in another company could make a valid recovery ambiguous, and a soft-deleted row was not explicitly excluded.
- The lookup now binds `company_id = tenantRows.operational_company_id` and requires `deleted_at IS NULL`, in addition to the normalized email and active-state predicates.
- The unit regression fixture includes (a) a same-email active administrator in another company and (b) a same-company soft-deleted administrator. It asserts that only the active, non-deleted administrator belonging to the immutable operational company is eligible.
- Exact code/test head: `88fe7891bbc4233d721f8cec838e0713fbc19612`.
- Backend Tests run `49970459350`: **770 passed, 0 failed, 0 skipped**.
- Tenant Migration PostgreSQL Integration run `49970459370`: **passed**.
- This is a bounded Platform Admin provisioning-recovery correction, not full provisioning lifecycle/topology certification and not closure of Issue #18. No production/customer database, migration, deployment or live provider operation was used.

## Follow-up batch — 2026-12-17: query-boundary hardening and expanded PostgreSQL evidence

### Query-boundary corrections

- **`regularization_requests` (unlinked model):** approval and rejection now resolve the request through an Employee join constrained by authenticated `company_id` and non-deleted Employee status. The decision notifier uses the same company-bound join. This avoids loading a foreign request before a later ownership check.
- **`expense_claims` (unlinked model):** detail, approval and rejection now resolve claim ownership through `expense_claims.employee_id -> employees.id` with `employees.company_id` and `deleted_at IS NULL` before loading claim items. Employee self-delete validates the Employee/company pair before reading the claim.
- **`fnf_settlements` (unlinked model):** settlement lookup now binds both `exit_id` and `employee_id`. If an exit has a settlement but it belongs to another employee, a count-only existence check fails closed without loading the foreign settlement payload.
- **Provisioning recovery:** active administrator lookup now binds `company_id = operational_company_id` and excludes soft-deleted users, preventing a same-email administrator in another company from making recovery ambiguous.
- **Employee organization references:** the existing create/update guard is now exercised under the restricted Operational PostgreSQL role for foreign department, designation, branch and reporting-manager IDs, self-manager rejection, and a same-company positive control.
- **Payroll and Compliance readers/publication:** the integration fixture deliberately attaches a Company B employee's payslip to a Company A payroll run. Payroll monthly/bank/PF/ESI reports, Compliance PF/ESI/PT/TDS/LWF summaries and Form 16, payslip self-access, publication email recipients, publication flags and delivery-ledger rows are checked not to expose or publish that foreign payslip.
- **`compliance_filings` (direct company model):** restricted-role integration now verifies company-scoped listing and that Company A cannot mark Company B's filing as filed.

### Verification evidence

- Tested code/test head: `95d2b21c70701486b6d03952e163b5b30ba25795`.
- Backend Tests run `49973687928` (run #3852): **776 passed, 0 failed, 0 skipped**.
- Tenant Migration PostgreSQL Integration run `49973687904` (run #3193): **passed**.
- The CI workflow provisions `hrms_operational_app` and points `OPERATIONAL_RESTRICTED_TEST_DATABASE_URL`, `PAYROLL_TEST_TENANT_DATABASE_URL` and `COMPLIANCE_TEST_TENANT_DATABASE_URL` at that restricted role. The new employee, expense, payroll publication and compliance filing fixtures therefore exercise real PostgreSQL using the restricted Operational role.
- No production/customer database, production migration, deployment or live email provider operation was used; email sending is stubbed in the publication test.

### 87-model tracking status

- Added `HRMS_Blueprint/cycles/CYCLE-01-87-MODEL-VERIFICATION-MATRIX.md` with all 87 Operational Prisma models and their direct/inherited/unlinked classifications.
- Current matrix: **70 NEEDS_RECHECK, 17 NOT_ASSESSED, 0 VERIFIED**. This is intentional: selected-path tests are evidence, not proof that every mounted API, worker, raw SQL, import/export and mutation path for a model is complete.
- Issue #18 remains **OPEN**. The remaining 70 rows need full path mapping and adversarial coverage; the 17 unassessed models need owner-confirmed global/legacy/tenant-local disposition. This follow-up batch does not close the P0 audit.

## Follow-up checkpoint — 2026-12-17: workbook path and unassessed-table disposition scan

- Added a restricted-role PostgreSQL test for Employee workbook import/export. It rejects a Company B department reference during Company A import, accepts Company A department/designation/branch references, and confirms Company A export excludes Company B employees.
- Ran a targeted backend consumer search for all 17 `NOT_ASSESSED` models. Fifteen Operational tables had no active backend consumer found in the indexed source scan. The two duplicate Operational tables `backup_config` and `tenant_db_config` have active Central counterparts; current code uses the Central Prisma client/RLS, not the Operational copies. These tables remain NOT_ASSESSED pending owner confirmation; no deletion/deprecation is authorized by this scan.
- Latest tested code/test head: `b1ce039b0c832364f6dffa85d9c05ae788ba0ad3`.
- Backend Tests run `49974643785` (#3856): **777 passed, 0 failed, 0 skipped**.
- Tenant Migration PostgreSQL Integration run `49974643631` (#3197): **passed**.
- The 87-model matrix remains **70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED**. The 70 active/partially evidenced rows still require full route/service/worker/raw-SQL/import/export closure. Issue #18 remains OPEN.

## Follow-up batch — 2026-12-17: shift corruption, soft-delete and payroll bonus ownership

### Employee shift ownership

- Attendance check-in/check-out and comp-off shift lookup now exclude soft-deleted `employee_shifts` assignments as well as requiring the related Shift's `company_id` to match the authenticated company.
- Leave working-day calculation already required both `employee_shifts.deleted_at IS NULL` and `shift.company_id = companyId`.
- Settings shift replacement now reads and closes only non-deleted active assignments; a stale soft-deleted row can no longer block or be rewritten as an active assignment.
- Added `backend/test/employee-shift-company-ownership.integration.test.js`, running against the restricted non-owner Operational PostgreSQL role. It deliberately links a Company A employee to a Company B shift with an effective date covering both the current attendance day and the leave test date. It verifies the foreign shift's all-days-off policy, midnight start time and one-hour scheduled duration do not affect Company A Leave calculation or Attendance check-in/check-out.
- Attendance unit contracts now assert both company ownership and soft-delete predicates. Settings shift assignment unit tests assert deleted rows are excluded from lookup and update.

### Payroll bonus ownership

- `removeBonus` no longer attempts an undeclared Prisma Employee relation on `payroll_bonuses`. It reads only `id` and `employee_id`, validates the employee under authenticated `company_id`, then deletes the bonus.
- Payroll processing and run deletion now select only bonus identifiers for the ownership preflight; amounts/notes are not loaded before validation.
- Previous/linked leave encashment preflight reads only identifiers and ownership fields before validation, not sensitive amounts or notes.
- Added restricted-role PostgreSQL positive/negative controls for bonus creation and deletion. A deliberately foreign bonus fixture is removed at the end of its subtest so later payroll reprocessing tests remain isolated.

### Exact-head verification

- Tested code/test head: `4c965c20c6a1454cb21c50078ddb8592c03c78c5`.
- Backend Tests run `49983403201` (#3876): **783 passed, 0 failed, 0 skipped**.
- Tenant Migration PostgreSQL Integration run `49983403177` (#3217): **passed**.
- No production/customer database, production migration, deployment or live email provider was used. PostgreSQL CI uses disposable test databases and the restricted Operational application role.
- The 87-model matrix remains **70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED**. Issue #18 remains OPEN; this batch closes only the reviewed shift-reader gap and expands selected payroll evidence, not the full 87-model audit.

## Payroll shift soft-delete follow-up — 2026-12-17

- Payroll `processRun` also consumes `employee_shifts`; its working-day query now filters `deleted_at: null` in addition to company-scoping the related Shift.
- The real PostgreSQL payroll integration fixture adds a later-effective soft-deleted all-days-off assignment for an employee who has an active six-day shift. Payroll continues to use the active shift, proving the stale deleted assignment does not change paid/working-day calculations.
- Exact tested head: `8cb0fdc2a185cab37755884fec35b48f40447d1d`.
- Backend Tests run `49983887039` (#3882): **783 passed, 0 failed, 0 skipped**.
- Tenant Migration PostgreSQL Integration run `49983887042` (#3223): **passed**.
- 87-model status unchanged: **70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED**; Issue #18 remains OPEN.


## Follow-up tranche — Training, Assets, Audit and Recruitment parent references (2026-12-17)

- Reconciled stale Phase 50/52/82/124 findings against current source. Training create now validates optional trainer Employee and target Department by authenticated company and active/non-deleted state in the creation transaction. Added focused foreign/inactive/positive tests.
- Asset create validates the optional Branch by authenticated company and active/non-deleted state in a transaction. Asset return resolves the active allocation Employee under the same company before writes. Added foreign-branch, valid-branch and corrupted foreign-allocation no-write regressions. Asset return transaction/concurrency proof remains open.
- Audit list/count now builds filters through a dedicated helper with unconditional company_id, reused by both count and list; actor hydration, export and detail are also company-scoped. Added query-builder tests for tenant binding, filter composition and sensitive-event exclusion. Route-level two-company pagination/API proof remains pending.
- Recruitment requisition create/update validate all supplied/inherited Department, Designation and Branch references by company, active state and soft-delete status within a transaction; candidate conversion revalidates inherited references. Added create/update positive and negative regression tests; restricted-role DB proof remains pending.
- Exact code/test head c56dbea1f13ae045d73711b5ee7a84c4dbf9ccef: Backend Tests run 50029000751 (#3898), **797 passed, 0 failed, 0 skipped**; Tenant Migration PostgreSQL Integration run 50029000784 (#3239), **passed**.
- GAP-0104, GAP-0105, GAP-0084 and GAP-0108 are recorded as source-fixed with selected regression evidence, but remain NOT CLOSED pending restricted-role/API/DB-level evidence. GAP-0027 remains open for asset lifecycle atomicity/concurrency.
- The 87-model inventory remains 70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED. Issue #18 remains OPEN P0; PR #24 remains open and unmerged. No production/customer database, migration or deployment was used.


## Restricted-role verification correction — 2026-12-17

- Added restricted Operational PostgreSQL integration coverage for Training trainer/target-department and Asset branch references. Foreign company IDs are rejected and same-company IDs succeed under the non-owner application role.
- Exact verified PR head 4f1b6df1f045481ec8a218835a48cdb2f5c1aea0: Backend Tests run 50029760149 (#3903) **800 passed, 0 failed, 0 skipped**; Tenant Migration PostgreSQL Integration run 50029760289 (#3244) **passed**.
- The first Backend Tests attempt at this documentation head hit an unrelated payroll-publication fixture ALREADY_EXISTS collision; rerunning the same job passed. No test failures remained in the verified rerun.
- Recruitment requisition validation and Audit list query helper have focused unit coverage, but restricted-role Recruitment DB proof and route-level Audit pagination API proof are still pending. No 87-model status promotion; Issue #18 remains OPEN.


## Audit pagination correction and verification — 2026-12-17

- Expanded the restricted-role two-company audit integration test to validate count, first-page ordering, cursor continuation, second-page non-duplication, export and foreign detail rejection.
- The test exposed a real cursor bug: the list query did not skip the cursor row. Added skip: 1 when a cursor is present and deterministic created_at/id ordering.
- Exact verified code/test head bc8cf3e06435f5243e8b0975cd86154a554e3986: Backend Tests run 50031192564 (#3910), **800 passed, 0 failed, 0 skipped**; Tenant Migration PostgreSQL Integration run 50031192479 (#3251), **passed**.
- Issue #18 remains OPEN P0; PR #24 remains open and unmerged. No production/customer database, migration or deployment was used.

## Employee photo consent implementation — GAP-0037 follow-up (2026-12-22)

- Added an additive Operational Prisma model and SQL migration for employee photo-consent history. Consent records are company/employee scoped, record notice version, consent time, actor, IP and user-agent metadata, and retain withdrawn history. A partial unique index permits only one active consent per employee.
- Added employee-self-only consent grant and withdrawal endpoints. A linked employee session must match the target employee; HR/admin sessions cannot grant or withdraw consent on an employee's behalf.
- Photo upload now fails closed unless an active employee consent record exists. The consent check is performed while holding the employee row lock in the same transaction as the photo reference update, preventing a concurrent withdrawal from being bypassed by an upload already in flight.
- Withdrawal revokes the active consent, clears the employee photo reference, and attempts deletion of the associated private MinIO object or a validated legacy local photo. Consent history is retained and the action is audit logged.
- Migration file: `backend/db-migrations/20261222_employee_photo_consent.sql`. It is additive and has not been applied to any database.
- No tests, CI, deployment, database migration execution, customer data movement or post-change verification were run, per operator instruction.

### GAP-0037 remains OPEN

The backend consent/withdrawal controls are now implemented, but the issue cannot be marked complete. The employee-facing consent notice/UI has not yet been integrated; a documented retention schedule and automated retention/deletion workflow are still undefined; legacy local photos have not been migrated to private object storage or reconciled; and no exact-head CI/runtime evidence is available. Existing legacy photo reads remain for continuity. Do not infer that the migration has been applied or that the controls have been verified in a running environment.

## Employee photo consent UI and enforcement follow-up — GAP-0037 (2026-12-22)

- Added a self-only consent-status endpoint. It returns only the authenticated employee's active consent state and is marked private/no-store.
- Added the employee self-service profile notice and explicit grant/withdraw controls. The notice explains optional photo use in the employee profile, visibility to company users with employee-profile access, withdrawal, photo removal, and retention of the consent decision in audit history.
- Added frontend API methods for status/grant/withdraw and enabled GIF in the profile-photo file picker to match the backend's accepted formats.
- Tightened the photo-reference transaction: it now checks for an active consent row while holding the employee row lock and refuses the photo update with HTTP 403 when consent is absent. This closes the backend enforcement gap where the prior upload path did not yet enforce the recorded consent.
- Updated the existing employee-photo audit section only; no new audit or GAP was opened.
- Source commits: `1fc42942` (consent check/status service), `40f97613` (controller), `ee927aae` (route), `cb0910cb` (frontend API), `d5f66a39` (employee profile UI).

### Remaining GAP-0037 blockers

- No approved photo-retention period or deletion schedule exists. Do not invent one; product/legal owner decision is required before implementing automated expiry/deletion.
- Historical local-disk photos have not been copied to MinIO. No approved migration/copy plan or execution authorization exists; existing legacy reads remain for continuity.
- The additive consent migration remains unapplied. No tests, CI, runtime verification, deployment, production/customer DB access, or historical photo movement was performed, per operator instruction.
- GAP-0037 remains OPEN pending those decisions and later testing/runtime evidence.

## GAP-0037 coding completion tranche — SQL and legacy storage migration preparation (2026-12-22)

- Hardened the consent SQL migration with a tenant-operational schema preflight, conditional company-scoped employee unique-key support, re-runnable foreign-key/check-constraint creation, history/active lookup indexes and the SQL-managed partial unique active-consent index.
- Aligned the Prisma consent model's active-lookup index with the company-scoped runtime query. The partial unique index remains SQL-managed.
- Added an explicit tenant-operational SQL migration runner. It defaults to a no-connect preview and requires `--apply` plus exact database-name confirmation before executing the migration against `EMPLOYEE_PHOTO_MIGRATION_DIRECT_URL`. It does not use Central DB credentials.
- Added a consent-aware legacy photo copy utility. It is dry-run by default, requires company ID confirmation for apply, processes only one supplied company in the selected operational DB, skips employees without active consent, validates file paths/signatures, strips metadata, scans with ClamAV, copies to private MinIO, rechecks employee row ownership/path and active consent under a row lock, and never deletes source files.
- Existing photo reads now fail closed when there is no active employee consent. Existing historical photos are not treated as proof of consent.
- Added npm commands and environment placeholders for the two guarded migration utilities. Documented target DB separation, execution preconditions, commands, no-delete behavior and the existing legacy SQL Server Prisma migration-history limitation in `backend/db-migrations/README.md`.
- Relevant source commits: `179b4e47` (photo read consent gate), `4405d75c` (Prisma index), `6e970f8a` (SQL migration), `84e27385` / `1dd63b16` (legacy photo migration utility), `3180498d` (guarded SQL runner), `d223d833` (npm commands), `22625825` (environment example), `ffd1e305` (migration runbook).

### Remaining non-coding / execution gates

- No approved photo-retention duration exists. Age-based deletion of original local files, MinIO photos or consent-history records is not implemented; an owner-approved retention schedule is required.
- The SQL migration and legacy-photo copy utility have been prepared but **not executed**. They require a selected tenant operational database, verified restorable backup, reviewed PostgreSQL operational schema/role and an approved migration window.
- Employees without active consent are deliberately skipped by the legacy-copy utility; their historical local photos remain stored but are not served until consent is granted.
- No tests, CI, runtime verification, deployment or customer-data movement was performed, per operator instruction. GAP-0037 remains OPEN pending the retention decision and controlled migration execution, followed by the separately deferred verification phase.
