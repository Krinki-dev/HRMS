'use strict';

// Snapshot sources: Operational Prisma schema + ownership verification matrix and current Central
// Prisma schema. New models are added here before they can be considered inventory-ready. This is a static completeness ledger, not runtime verification.
const OPERATIONAL_MODEL_MANIFEST = Object.freeze([
  {
    name: "branches",
    expectedScope: "direct",
    status: "NEEDS_RECHECK",
    disposition: "Settings company-ownership integration; employee organization-reference restricted-role integration"
  },
  {
    name: "departments",
    expectedScope: "direct",
    status: "NEEDS_RECHECK",
    disposition: "Settings company-ownership integration; employee organization-reference restricted-role integration"
  },
  {
    name: "designations",
    expectedScope: "direct",
    status: "NEEDS_RECHECK",
    disposition: "Settings company-ownership integration; employee organization-reference restricted-role integration"
  },
  {
    name: "employees",
    expectedScope: "direct",
    status: "NEEDS_RECHECK",
    disposition: "Employee nested/company-ownership integration; onboarding and organization-reference checks; restricted-role workbook import/export (foreign reference rejected, same-company positive control, export excludes foreign employee); Additional 2026-12-26 coverage: employee-service-ownership.test.js covers row-lock ordering, date chronology, terminal lifecycle/login/restore; hrms-gap-regression-contracts.test.js covers approved nested profile sections. Model remains NEEDS_RECHECK pending full two-company lifecycle suite."
  },
  {
    name: "employee_leave_locks",
    expectedScope: "direct",
    status: "NEEDS_RECHECK",
    disposition: "Leave transactional lifecycle; attendance regularization schema/unit/restricted-role integration"
  },
  {
    name: "users",
    expectedScope: "direct",
    status: "NEEDS_RECHECK",
    disposition: "Operational auth membership; roles ownership; password-reset workspace and OTP namespace source checks; Additional 2026-12-26 coverage: auth-company-selection.test.js asserts authenticated Employee must be non-deleted and active/probation/notice across password, OTP and refresh; tenant registration seeds explicit Employee role. Model remains NEEDS_RECHECK pending full user↔employee mutation/worker audit."
  },
  {
    name: "roles",
    expectedScope: "direct",
    status: "NEEDS_RECHECK",
    disposition: "Operational auth membership; roles ownership; password-reset workspace and OTP namespace source checks; Additional 2026-12-26 coverage: new tenant registration seeds the canonical least-privilege Employee system role; createLogin fails closed without it. Auth/registration contract tests added. Model remains NEEDS_RECHECK pending complete role CRUD and two-company integration."
  },
  {
    name: "shift_swap_requests",
    expectedScope: "direct",
    status: "NEEDS_RECHECK",
    disposition: "GAP-0073 peer-accepted/manager-approved one-day swap requests; direct company_id plus requester/target employee and shift references must all resolve within the same Operational company."
  },
  {
    name: "shifts",
    expectedScope: "direct",
    status: "NEEDS_RECHECK",
    disposition: "Settings company-ownership integration; attendance/leave shift reader paths; Additional 2026-12-26 coverage: hrms-gap-regression-contracts.test.js verifies Attendance update/delete wrappers pass companyId and shiftId in canonical Settings service order. Model remains NEEDS_RECHECK pending full Settings/Attendance role and two-company integration."
  },
  {
    name: "employee_shift_overrides",
    expectedScope: "direct",
    status: "NEEDS_RECHECK",
    disposition: "Batch 229: direct company_id plus composite Employee, Shift and source Shift Swap Request FKs; Shift Swap override creation and Attendance/Leave readers bind company_id. Legacy override employee/shift mapping fails closed; runtime mapping remains service-validated"
  },
  {
    name: "holidays",
    expectedScope: "direct",
    status: "NEEDS_RECHECK",
    disposition: "Settings company-ownership integration; attendance/leave shift reader paths"
  },
  {
    name: "leave_policy_versions",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK",
    disposition: "GAP-0073 immutable effective-dated policy snapshot; ownership is inherited from the referenced company-owned leave_type. Leave applications retain their linked policy_version_id."
  },
  {
    name: "leave_types",
    expectedScope: "direct",
    status: "NEEDS_RECHECK",
    disposition: "Leave application/balance reads and decisions have restricted-role two-company foreign-reference coverage; update/delete use conditional id + authenticated company_id writes. Unit and restricted-role PostgreSQL tests passed at exact code/test head `accb5a73a36845eb3da7275fd7bedb9d73656ab7` (Backend #4079: 857/857, zero skips; Tenant Migration #3420 passed). Create/list/accrual and full CRUD/path inventory remain to be reconciled before model verification"
  },
  {
    name: "salary_structures",
    expectedScope: "direct",
    status: "NEEDS_RECHECK",
    disposition: "Payroll integration; salary-structure ownership; payroll publication restricted-role PostgreSQL suite; payroll/compliance report isolation"
  },
  {
    name: "payroll_runs",
    expectedScope: "direct",
    status: "NEEDS_RECHECK",
    disposition: "Payroll integration; salary-structure ownership; payroll publication restricted-role PostgreSQL suite; payroll/compliance report isolation"
  },
  {
    name: "payroll_publication_deliveries",
    expectedScope: "direct",
    status: "NEEDS_RECHECK",
    disposition: "Payroll integration; salary-structure ownership; payroll publication restricted-role PostgreSQL suite; payroll/compliance report isolation"
  },
  {
    name: "compliance_filings",
    expectedScope: "direct",
    status: "NEEDS_RECHECK",
    disposition: "Compliance restricted-role PostgreSQL integration (PF/ESI/PT/TDS/LWF, Form 16, TDS self-service)"
  },
  {
    name: "compliance_files",
    expectedScope: "direct",
    status: "NOT_ASSESSED",
    disposition: "Phase 83/87 source review found no active mounted reader/writer in the standard Compliance routes; blueprint ECR/challan references are not implementation evidence. Confirm owner and whether the Operational table is legacy or deferred before activation"
  },
  {
    name: "job_requisitions",
    expectedScope: "direct",
    status: "NEEDS_RECHECK",
    disposition: "Candidate/recruitment company-ownership integration; onboarding/conversion checks"
  },
  {
    name: "job_postings",
    expectedScope: "direct",
    status: "NEEDS_RECHECK",
    disposition: "Candidate/recruitment company-ownership integration; onboarding/conversion checks"
  },
  {
    name: "candidates",
    expectedScope: "direct",
    status: "NEEDS_RECHECK",
    disposition: "Candidate/recruitment company-ownership integration; onboarding/conversion checks"
  },
  {
    name: "candidate_onboarding_invites",
    expectedScope: "direct",
    status: "NEEDS_RECHECK",
    disposition: "Candidate/recruitment company-ownership integration; onboarding/conversion checks"
  },
  {
    name: "candidate_onboarding_consents",
    expectedScope: "direct",
    status: "NEEDS_RECHECK",
    disposition: "Candidate/recruitment company-ownership integration; onboarding/conversion checks"
  },
  {
    name: "candidate_documents",
    expectedScope: "direct",
    status: "NEEDS_RECHECK",
    disposition: "Candidate/recruitment company-ownership integration; onboarding/conversion checks"
  },
  {
    name: "appraisal_cycles",
    expectedScope: "direct",
    status: "NEEDS_RECHECK",
    disposition: "Performance company-ownership restricted-role integration"
  },
  {
    name: "trainings",
    expectedScope: "direct",
    status: "NEEDS_RECHECK",
    disposition: "Training company-ownership restricted-role integration; trainer/department reference checks"
  },
  {
    name: "assets",
    expectedScope: "direct",
    status: "NEEDS_RECHECK",
    disposition: "Assets company-ownership restricted-role integration; allocation employee/asset ownership checks"
  },
  {
    name: "expense_policies",
    expectedScope: "direct",
    status: "NEEDS_RECHECK",
    disposition: "Batch 226: direct company_id plus composite Employee and optional same-employee Payslip FKs; mounted list/detail/create/approve/reject/delete/receipt paths bind to company. Full lifecycle and catalog proof remain open"
  },
  {
    name: "automation_tasks",
    expectedScope: "direct",
    status: "NEEDS_RECHECK",
    disposition: "Existing restricted-role task/log/screenshot integration and worker ownership checks; root + nested Management writes share `taskOwnership.updateCompanyTask` (`id + company_id` conditional write). Child log/screenshot inserts lock the parent with `SELECT ... FOR SHARE` and revalidate `id + company_id` inside the same transaction; focused unit tests passed 5/5 and the restricted-role reassignment integration test passed on exact PR head `b82e053691c7b8671b2381e05a990f420e07ebf5` (Backend run `50237435809`, 838 passed/0 failed/0 skipped). Other 91-model/query-path inventory remains open"
  },
  {
    name: "automation_credentials",
    expectedScope: "direct",
    status: "NOT_ASSESSED",
    disposition: "Current mounted KYC task/worker path uses tenant-bound automation tasks and does not establish an active Operational credentials CRUD/consumer path; references are in blueprint flows only. Confirm owner, secret lifecycle and encryption contract before activation"
  },
  {
    name: "automation_schedules",
    expectedScope: "direct",
    status: "NOT_ASSESSED",
    disposition: "No active mounted scheduled-automation reader/writer was established in the reviewed route/worker tree; blueprint scheduling references are not implementation evidence. Confirm owner and lifecycle before activation"
  },
  {
    name: "notification_config",
    expectedScope: "direct",
    status: "NEEDS_RECHECK",
    disposition: "Mounted tenant config save/test writes use `updateMany(id + company_id)` and fail closed without company context; 7 unit tests + restricted-role two-company PostgreSQL reassignment test passed at exact CI head `beb90c50370affa7ac4b6de5c47478a981573b78` (Backend run #4001, 838/838, zero skips). Platform Admin tenant notification handlers remain separate GAP-0103 work and prevent model-level verification"
  },
  {
    name: "accounting_integrations",
    expectedScope: "direct",
    status: "NOT_ASSESSED",
    disposition: "Phase 87 source search found only Prisma/blueprint references and no active backend service/controller use. Treat as deferred/schema-only until an owner and mounted integration lifecycle are approved"
  },
  {
    name: "backup_config",
    expectedScope: "direct",
    status: "NOT_ASSESSED",
    disposition: "The Operational Prisma copy is a legacy/dormant duplicate: active backup execution and tenant-deletion readiness use the separate Central Prisma `backup_config` under platform-admin RLS; no Operational CRUD consumer was found. Do not conflate the two identity domains"
  },
  {
    name: "tenant_db_config",
    expectedScope: "direct",
    status: "NOT_ASSESSED",
    disposition: "Legacy Settings GET/PUT/test endpoints now return HTTP 410 `LEGACY_DB_CONFIG_DISABLED`; no direct DB connection is attempted. Central retains a legacy RLS-protected table reference, but active storage routing uses Central tenant provisioning fields"
  },
  {
    name: "tenant_branding",
    expectedScope: "direct",
    status: "NOT_ASSESSED",
    disposition: "Phase 87 source search found only Operational Prisma/blueprint references and no active Operational CRUD. Do not confuse this dormant copy with branding fields/routes on the Central tenant record"
  },
  {
    name: "audit_logs",
    expectedScope: "direct",
    status: "NEEDS_RECHECK",
    disposition: "Audit company-ownership integration"
  },
  {
    name: "temp_exports",
    expectedScope: "direct",
    status: "NOT_ASSESSED",
    disposition: "Phase 87 rechecked Reports mounts: only monthly attendance and payroll summary routes are active; no temp-export writer, signed-download reader, expiry or cleanup lifecycle was found"
  },
  {
    name: "announcements",
    expectedScope: "direct",
    status: "NEEDS_RECHECK",
    disposition: "Notifications company-ownership integration; notification config service source review"
  },
  {
    name: "surveys",
    expectedScope: "direct",
    status: "NOT_ASSESSED",
    disposition: "GAP-0093 / Phase 87: no mounted Communication route or survey service; client paths are placeholders. Keep dormant/unwired until product scope and company/audience authorization are approved"
  },
  {
    name: "employee_onboarding_draft",
    expectedScope: "direct",
    status: "NEEDS_RECHECK",
    disposition: "Draft rows remain directly company-scoped; linked Employee detail/list/save/completion now take a transaction-held parent `FOR SHARE` lock with the existing status policy preserved (save: active/probation/notice; detail/completion: active; list: non-deleted same-company). Foreign linked Employee IDs remain hidden; invalid links fail closed. Unit and restricted-role two-company integration coverage passed at PR #27 head `cbc9841eb58650768bc6a7b9a71978607dd2accf` (Backend #4218: 881/881, 0 failed/skipped; Tenant Migration #3559 passed). Full draft lifecycle, expiry/cleanup workers and 91-model lifecycle remain open"
  },
  {
    name: "employee_photo_consents",
    expectedScope: "direct",
    status: "NEEDS_RECHECK",
    disposition: "Company-owned consent grant/withdrawal records gate employee profile-photo upload and reads; employeeDocumentValidation.js strips JPEG APP1/APP13/COM, PNG eXIf/text, WebP EXIF/XMP and GIF comment/XMP metadata before storage; new employee-photo-metadata-stripping.test.js covers all four formats and malformed/oversized rejection. Verify withdrawal cleanup, retention/deletion, consent audit and legacy-photo migration end to end before any status promotion"
  },
  {
    name: "employee_documents",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK",
    disposition: "List/create/verify/file lookup/delete now hold the same-company non-deleted Employee `FOR SHARE` lock in the child operation transaction; child deletion is conditional on `id + employee_id + deleted_at`. Creation connects the verified Employee relation and supplies schema-required string defaults. Unit and restricted-role two-company child-ID/positive-control tests passed at PR #26 head `815320f2162b5abead7cf83d3bfada5c3cfe8d71` (Backend #4213: 881/881, 0 failed/skipped; Tenant Migration #3554 passed). Full model lifecycle and candidate-onboarding document paths remain open"
  },
  {
    name: "employee_bank_accounts",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK",
    disposition: "Read/create/update/delete now hold the same-company non-deleted Employee `FOR SHARE` lock; the advisory transaction lock still serializes primary-account changes. Update/delete use conditional `id + employee_id + deleted_at` writes and fail closed on zero rows. Unit and restricted-role two-company child-ID/positive-control tests passed at PR #26 head `815320f2162b5abead7cf83d3bfada5c3cfe8d71` (Backend #4213: 881/881, 0 failed/skipped; Tenant Migration #3554 passed). Full model lifecycle remains open; Additional 2026-12-26 coverage: employee-sensitive-read.test.js asserts audited list output is masked and contains no raw/ciphertext account_number; unmask audit failure is fail-closed. Model remains NEEDS_RECHECK pending two-company API integration."
  },
  {
    name: "password_resets",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK",
    disposition: "Operational auth membership; roles ownership; password-reset workspace and OTP namespace source checks"
  },
  {
    name: "token_blacklist",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK",
    disposition: "Operational auth membership; roles ownership; password-reset workspace and OTP namespace source checks"
  },
  {
    name: "employee_shifts",
    expectedScope: "direct",
    status: "NEEDS_RECHECK",
    disposition: "Batch 229: direct company_id plus composite same-company Employee and Shift FKs; Settings create/update, Employee closure and Attendance/Leave/Payroll readers bind company_id. Full lifecycle and catalog proof remain open"
  },
  {
    name: "attendance",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK",
    disposition: "Leave transactional lifecycle; attendance regularization schema/unit/restricted-role integration; Additional 2026-12-26 coverage: attendance-list-date-range.test.js verifies inclusive from/to filtering and company/employee scoping; hrms-gap-regression-contracts.test.js verifies shift wrapper argument order. Model remains NEEDS_RECHECK pending complete attendance reader/writer and restricted-role integration."
  },
  {
    name: "leave_balances",
    expectedScope: "direct",
    status: "NEEDS_RECHECK",
    disposition: "Batch 228: direct company_id plus composite same-company Employee and Leave Type FKs; Leave dashboard, accrual, balance adjustment, Payroll, FnF and comp-off paths persist/filter company_id. Full lifecycle and catalog proof remain open"
  },
  {
    name: "leave_applications",
    expectedScope: "direct",
    status: "NEEDS_RECHECK",
    disposition: "Batch 228: direct company_id plus composite Employee, Leave Type and same-Leave-Type policy-version FKs; apply/approve/reject/cancel/correct and Payroll/Leave reader paths bind company_id. Full lifecycle and catalog proof remain open"
  },
  {
    name: "employee_salaries",
    expectedScope: "direct",
    status: "NEEDS_RECHECK",
    disposition: "Batch 227: direct company_id plus composite same-company Employee and Salary Structure FKs; Payroll, Attendance and Employee lifecycle paths now persist/filter company_id. Full lifecycle and catalog proof remain open"
  },
  {
    name: "payslips",
    expectedScope: "direct",
    status: "NEEDS_RECHECK",
    disposition: "Payroll integration; salary-structure ownership; payroll publication restricted-role PostgreSQL suite; payroll/compliance report isolation"
  },
  {
    name: "employee_transfers",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK",
    disposition: "Employee nested/company-ownership integration; onboarding and employee organization-reference checks"
  },
  {
    name: "employee_exits",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK",
    disposition: "Employee exit/FnF unit and restricted-role corruption tests; settlement employee-bound lookup; Additional 2026-12-26 coverage: employee-service-ownership.test.js rejects restore when any exit record exists and prevents terminal-state reactivation; exit service rejects last-working date before joining. Model remains NEEDS_RECHECK pending full F&F lifecycle and asset recovery semantics."
  },
  {
    name: "exit_checklist_items",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK",
    disposition: "Batch 225: direct company_id plus composite Employee, Exit/Employee and optional Payslip/Employee FKs; mounted Employee Exit preview/finalize/approve/payment routes and asset FnF lookup bind to company. Full lifecycle, catalog and runtime-role proof remain open"
  },
  {
    name: "candidate_stage_history",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK",
    disposition: "Candidate/recruitment company-ownership integration; onboarding/conversion checks"
  },
  {
    name: "interviews",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK",
    disposition: "Candidate/recruitment company-ownership integration; onboarding/conversion checks"
  },
  {
    name: "interview_feedback",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK",
    disposition: "Candidate/recruitment company-ownership integration; onboarding/conversion checks"
  },
  {
    name: "offers",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK",
    disposition: "Candidate/recruitment company-ownership integration; onboarding/conversion checks"
  },
  {
    name: "performance_goals",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK",
    disposition: "Performance company-ownership restricted-role integration"
  },
  {
    name: "appraisals",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK",
    disposition: "Performance company-ownership restricted-role integration"
  },
  {
    name: "training_nominations",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK",
    disposition: "Training company-ownership restricted-role integration; trainer/department reference checks"
  },
  {
    name: "training_attendance",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK",
    disposition: "Training company-ownership restricted-role integration; trainer/department reference checks"
  },
  {
    name: "training_feedback",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK",
    disposition: "Training company-ownership restricted-role integration; trainer/department reference checks"
  },
  {
    name: "training_certificates",
    expectedScope: "dependent",
    status: "NOT_ASSESSED",
    disposition: "Phase 131 and current Training route/service review found no certificate issue/list/download lifecycle; GAP-0026 retains certificate lifecycle assessment as an explicit residual"
  },
  {
    name: "asset_allocations",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK",
    disposition: "Assets company-ownership restricted-role integration; allocation employee/asset ownership checks"
  },
  {
    name: "expense_items",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK",
    disposition: "Expenses company-ownership restricted-role integration; claim lookup SQL ownership regression test"
  },
  {
    name: "automation_logs",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK",
    disposition: "Parent `automation_tasks` is revalidated and held `FOR SHARE` in the same transaction as child insertion; unit and restricted-role reassignment PostgreSQL integration passed on exact PR head `b82e053691c7b8671b2381e05a990f420e07ebf5` (Backend run `50237435809`, 838 passed/0 failed/0 skipped)"
  },
  {
    name: "automation_screenshots",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK",
    disposition: "Parent `automation_tasks` is revalidated and held `FOR SHARE` in the same transaction as child insertion after screenshot capture; unit and restricted-role reassignment PostgreSQL integration passed on exact PR head `b82e053691c7b8671b2381e05a990f420e07ebf5` (Backend run `50237435809`, 838 passed/0 failed/0 skipped)"
  },
  {
    name: "announcement_reads",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK",
    disposition: "Notifications company-ownership integration; notification config service source review"
  },
  {
    name: "survey_questions",
    expectedScope: "dependent",
    status: "NOT_ASSESSED",
    disposition: "GAP-0093 / Phase 87: no mounted Communication/survey service; schema and blueprint references only. No active question CRUD or tenant-scoped parent lifecycle is established"
  },
  {
    name: "survey_responses",
    expectedScope: "dependent",
    status: "NOT_ASSESSED",
    disposition: "GAP-0093 / Phase 87: no mounted Communication/survey service; schema and blueprint references only. No active response writer/reader or authenticated employee binding is established"
  },
  {
    name: "employee_addresses",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK",
    disposition: "Address list/upsert/copy-local-to-permanent hold the company/status/deleted-state-filtered Employee `FOR SHARE` lock for the complete transaction; update repeats child `id + employee_id + deleted_at` predicates. Unit and restricted-role two-company integration evidence passed in PR #25 exact head `929b8cc63c8717255279e99eedccae8cbc9a1047` (Backend run #4204: 873/873, 0 failed/skipped). Other inherited child-resource paths and full model lifecycle remain open; Additional 2026-12-26 coverage: hrms-gap-regression-contracts.test.js exercises address upsert inside approved profile-request transaction. Model remains NEEDS_RECHECK pending two-company child-ID substitution tests for all address endpoints."
  },
  {
    name: "employee_education",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK",
    disposition: "List/create/update/delete/bulk-replace now hold the active same-company Employee `FOR SHARE` lock through the child operation; update/delete require exactly one child row matching `id + employee_id + deleted_at`. Unit lock/child-ID tests and restricted-role two-company substitution/positive-control integration passed at PR #25 head `929b8cc63c8717255279e99eedccae8cbc9a1047` (Backend #4204: 873/873, 0 failed/skipped). Full model lifecycle and organization-reference inventory remain open; Additional 2026-12-26 coverage: hrms-gap-regression-contracts.test.js exercises education replacement inside approved profile-request transaction. Model remains NEEDS_RECHECK pending two-company child-ID substitution tests for all education endpoints."
  },
  {
    name: "employee_family",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK",
    disposition: "Family/nominee list/create/update/delete/nominee-check/bulk-replace now hold the active same-company Employee `FOR SHARE` lock through the operation; child update/delete are conditional and fail closed on zero rows. Unit and restricted-role two-company child-ID substitution/positive-control tests passed at PR #25 head `929b8cc63c8717255279e99eedccae8cbc9a1047` (Backend #4204: 873/873, 0 failed/skipped). Full model lifecycle remains open; Additional 2026-12-26 coverage: hrms-gap-regression-contracts.test.js exercises family replacement while omitting Aadhaar fields from self-service profile requests. Model remains NEEDS_RECHECK pending two-company child-ID substitution and sensitive-field integration tests."
  },
  {
    name: "employee_prev_employment",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK",
    disposition: "List/create/update/delete/bulk-replace now hold the active same-company Employee `FOR SHARE` lock through the child operation; update/delete require exactly one child row matching `id + employee_id + deleted_at`. Unit and restricted-role two-company substitution/positive-control tests passed at PR #25 head `929b8cc63c8717255279e99eedccae8cbc9a1047` (Backend #4204: 873/873, 0 failed/skipped). Full model lifecycle remains open; Additional 2026-12-26 coverage: hrms-gap-regression-contracts.test.js exercises previous-employment replacement inside approved profile-request transaction. Model remains NEEDS_RECHECK pending two-company child-ID substitution tests for all experience endpoints."
  },
  {
    name: "companies",
    expectedScope: "root",
    status: "NEEDS_RECHECK",
    disposition: "Tenant root/company identity lookups; used as company fixture across restricted-role suites"
  },
  {
    name: "otp_store",
    expectedScope: "direct",
    status: "NEEDS_RECHECK",
    disposition: "Batch 230: explicit tenant_id + company_id, company FK and tenant/company/identifier/purpose index; OTP create, verify, attempt increment and consume predicates bind both ownership columns. Legacy namespace backfill fails closed on malformed or orphaned records. Full restricted-role runtime RLS and auth lifecycle proof remain open"
  },
  {
    name: "temp_auth_tokens",
    expectedScope: "dependent",
    status: "NOT_ASSESSED",
    disposition: "Current Operational auth consumer search found no active use; active token/reset flows use the separately inventoried OTP, password-reset and blacklist models. Treat as legacy until owner/lifecycle is confirmed"
  },
  {
    name: "regularization_requests",
    expectedScope: "direct",
    status: "NEEDS_RECHECK",
    disposition: "Batch 221: direct company_id plus composite Employee FK; Attendance/notification lifecycle and restricted-role verification remain open"
  },
  {
    name: "compoff_records",
    expectedScope: "dependent",
    status: "NOT_ASSESSED",
    disposition: "Phase 60 found no mounted Comp-Off route/service in Attendance, Leave or Employee modules; blueprint grant/expiry flows are not implemented lifecycle evidence"
  },
  {
    name: "leave_encashments",
    expectedScope: "direct",
    status: "NEEDS_RECHECK",
    disposition: "Batch 222: direct company_id plus composite same-company Employee and Leave Type FKs and employee-bound Payslip FK; full payroll lifecycle, RLS and catalog proof remain open"
  },
  {
    name: "payroll_bonuses",
    expectedScope: "direct",
    status: "NEEDS_RECHECK",
    disposition: "Batch 223: direct company_id plus composite same-company payroll-run and employee FKs; payroll process/add/remove/delete paths bind to the company. Full lifecycle, restricted-role and catalog/runtime-role proof remain open"
  },
  {
    name: "fnf_settlements",
    expectedScope: "direct",
    status: "NEEDS_RECHECK",
    disposition: "Employee exit/FnF unit and restricted-role corruption tests; settlement employee-bound lookup"
  },
  {
    name: "tds_declarations",
    expectedScope: "direct",
    status: "NEEDS_RECHECK",
    disposition: "Compliance restricted-role PostgreSQL integration (PF/ESI/PT/TDS/LWF, Form 16, TDS self-service); Additional 2026-12-26 coverage: compliance-tds-declaration-ownership.test.js verifies GET/POST require active non-deleted employee in authenticated company and perform no child access/write for foreign or terminal employees. Model remains NEEDS_RECHECK pending full compliance integration."
  },
  {
    name: "pt_slabs",
    expectedScope: "global_reference",
    status: "NEEDS_RECHECK",
    disposition: "Global statutory reference data; tenant-owned write path not identified; global read/disposition still needs confirmation"
  },
  {
    name: "lwf_rules",
    expectedScope: "global_reference",
    status: "NEEDS_RECHECK",
    disposition: "Global statutory reference data; tenant-owned write path not identified; global read/disposition still needs confirmation"
  },
  {
    name: "expense_claims",
    expectedScope: "direct",
    status: "NEEDS_RECHECK",
    disposition: "Expenses company-ownership restricted-role integration; claim lookup SQL ownership regression test"
  },
  {
    name: "portal_urls",
    expectedScope: "global_reference",
    status: "NOT_ASSESSED",
    disposition: "No active module consumer found in current source search; appears to be a global portal catalog candidate. Admin-only mutation and owner confirmation are required before any activation"
  },
  {
    name: "sync_conflict_logs",
    expectedScope: "retained_shared",
    status: "NOT_ASSESSED",
    disposition: "Phase 87 found no active sync module or backend reader/writer; schema/blueprint references only. No tenant/entity ownership contract exists for its polymorphic record_id"
  },
  {
    name: "system_logs",
    expectedScope: "retained_shared",
    status: "NOT_ASSESSED",
    disposition: "No active Operational model consumer found in current source search; application logging uses the logger path rather than a proven tenant-scoped system_logs lifecycle. Keep unassessed until a concrete consumer/owner is identified"
  }
]);

const CENTRAL_MODEL_MANIFEST = Object.freeze([
  {
    name: "tenants",
    expectedScope: "tenant_root",
    disposition: "Central tenant UUID root for platform tenant lifecycle and RLS.",
    queryableByOperationalInventory: false
  },
  {
    name: "backup_config",
    expectedScope: "tenant_owned_legacy_config",
    disposition: "Central tenant-scoped backup configuration; do not confuse company_id with Operational companies.id.",
    queryableByOperationalInventory: false
  },
  {
    name: "tenant_db_config",
    expectedScope: "tenant_owned_legacy_config",
    disposition: "Central tenant-scoped legacy database configuration; active storage routing uses tenant provisioning metadata.",
    queryableByOperationalInventory: false
  },
  {
    name: "tenant_modules",
    expectedScope: "tenant_owned",
    disposition: "Tenant-scoped module entitlement rows.",
    queryableByOperationalInventory: false
  },
  {
    name: "central_user_index",
    expectedScope: "tenant_owned_identity_index",
    disposition: "company_id is semantically Central tenants.id, despite its column name.",
    queryableByOperationalInventory: false
  },
  {
    name: "tenant_branch_links",
    expectedScope: "tenant_owned",
    disposition: "Tenant-scoped branch GST registration/request metadata.",
    queryableByOperationalInventory: false
  },
  {
    name: "central_kyc_records",
    expectedScope: "tenant_owned_nullable_cross_database_employee",
    disposition: "tenant_id is nullable and legacy null rows remain unassigned; employee_id is an Operational UUID with no cross-database FK.",
    queryableByOperationalInventory: false
  },
  {
    name: "central_gst_records",
    expectedScope: "global_gstin_reference",
    disposition: "Global GSTIN lookup/reference record; not tenant-owned operational data.",
    queryableByOperationalInventory: false
  },
  {
    name: "platform_settings",
    expectedScope: "platform_global",
    disposition: "Platform-wide settings; not tenant-owned.",
    queryableByOperationalInventory: false
  },
  {
    name: "platform_admin_audit_logs",
    expectedScope: "platform_global_actor_reference",
    disposition: "Platform-level audit log; actor_user_id and target_id need explicit Central identity/entity semantics.",
    queryableByOperationalInventory: false
  },
  {
    name: "tenant_pricing_configs",
    expectedScope: "tenant_owned",
    disposition: "Tenant-scoped pricing configuration.",
    queryableByOperationalInventory: false
  },
  {
    name: "invoices",
    expectedScope: "tenant_owned",
    disposition: "Tenant-scoped billing invoices.",
    queryableByOperationalInventory: false
  },
  {
    name: "payment_orders",
    expectedScope: "tenant_owned_invoice_pair",
    disposition: "Tenant-owned order; invoice_id must resolve to an invoice for the same Central tenant.",
    queryableByOperationalInventory: false
  },
  {
    name: "payment_webhook_events",
    expectedScope: "global_provider_inbox",
    disposition: "Global provider event inbox; tenant is resolved through the matched server-created order.",
    queryableByOperationalInventory: false
  },
  {
    name: "billing_events",
    expectedScope: "tenant_owned",
    disposition: "Tenant-scoped billing event ledger.",
    queryableByOperationalInventory: false
  },
  {
    name: "company_documents",
    expectedScope: "tenant_owned",
    disposition: "Tenant-scoped company-document metadata.",
    queryableByOperationalInventory: false
  },
  {
    name: "company_document_reviews",
    expectedScope: "tenant_owned_document_tenant_pair",
    disposition: "Review tenant_id must match the referenced document tenant; two separate FKs do not enforce equality.",
    queryableByOperationalInventory: false
  },
  {
    name: "tenant_migration_jobs",
    expectedScope: "tenant_owned_actor_email",
    disposition: "Tenant-scoped migration audit job; requested_by_email is an actor label, not stable actor identity.",
    queryableByOperationalInventory: false
  },
  {
    name: "backup_retention_holds",
    expectedScope: "tenant_owned",
    disposition: "Tenant-scoped legal hold/release state; keep in Central and never copy into an Operational tenant schema.",
    queryableByOperationalInventory: false
  },
  {
    name: "backup_retention_archive_evidence",
    expectedScope: "tenant_owned",
    disposition: "Tenant/year/provider archive verification evidence; keep in Central and preserve with backup recovery metadata.",
    queryableByOperationalInventory: false
  },
  {
    name: "tenant_migration_job_state",
    expectedScope: "tenant_owned_job_state",
    disposition: "Central worker lease and phase state keyed by tenant_migration_jobs.id; retain in Central with its parent job.",
    queryableByOperationalInventory: false
  },
  {
    name: "candidate_verification_sessions",
    expectedScope: "tenant_owned_company_scoped_candidate_or_employee",
    disposition: "Carries Central tenant_id and Operational company_id plus optional cross-database candidate/employee IDs and actor UUID; enforce both identity domains.",
    queryableByOperationalInventory: false
  },
  {
    name: "candidate_verification_consent_events",
    expectedScope: "tenant_owned_session_event_candidate_or_employee",
    disposition: "Consent event must bind to same-tenant session and consistent candidate/employee subject; no cross-database FK.",
    queryableByOperationalInventory: false
  }
]);

const MODEL_MANIFEST_SNAPSHOT = Object.freeze({
  operationalSchemaBlob: '570a1083e0a60f8a94fbf121d9371dbd5c9e1be7',
  operationalMatrixBlob: '682bac3411b549f21b917d60487322fa0297fcff',
  centralSchemaBlob: 'cca53fdc36cf9fe845fe902d17bd495e44d3b23d',
  operationalModelCount: 91,
  centralModelCount: 23,
  operationalScopeCounts: Object.freeze({ direct: 53, dependent: 32, keyed: 0, global_reference: 3, retained_shared: 2, root: 1 }),
  operationalStatusCounts: Object.freeze({ NEEDS_RECHECK: 74, NOT_ASSESSED: 17 }),
});

module.exports = { OPERATIONAL_MODEL_MANIFEST, CENTRAL_MODEL_MANIFEST, MODEL_MANIFEST_SNAPSHOT };
