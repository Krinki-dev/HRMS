# Operational 91-Model Verification Matrix

**Repository:** `Krinki-dev/HRMS`  
**Branch:** `audit/platform-admin-and-deployment-readiness-2026-12-31`  
**Inventory source:** `backend/prisma/schema.prisma`; `backend/modules/platform/tenantMigrationModelManifest.js`; `backend/modules/platform/tenantMigrationSchemaReferenceManifest.js`  
**Current scope:** Operational Prisma schema; 91 models. This matrix is a tracking ledger, not a claim that all 91 models have passed end-to-end verification.

## Status definitions

- **VERIFIED** — all identified mounted API/service/worker/raw-SQL/import/export paths for the model have evidence, including relevant two-company negative and positive controls.
- **NEEDS_RECHECK** — selected code paths or tests exist, but full path inventory, alternate access paths, or all adversarial cases remain incomplete.
- **NOT_ASSESSED** — no active Operational consumer/test evidence was established in this pass, or the model appears legacy/global and its owner/disposition is not yet confirmed.

No model is marked **VERIFIED** at this checkpoint. The current schema inventory includes `employee_photo_consents` and the three GAP-0073 models (`shift_swap_requests`, `employee_shift_overrides`, `leave_policy_versions`), bringing the current ledger to 91 models; historical checkpoints below retain their original dated counts. Existing selected tests are retained as evidence and should be reused; they must not be rerun without a code or evidence reason.

## Inventory totals

| Ownership classification | Count |
|---|---:|
| Direct `company_id` | 48 |
| Inherited via Prisma relation | 34 |
| No direct company ID or Prisma relation | 9 |
| **Total** | **91** |
| NEEDS_RECHECK | 74 |
| NOT_ASSESSED | 17 |
| VERIFIED | 0 |

## Model ledger

| Model | Schema ownership | Status | Existing evidence / next verification |
|---|---|---|---|
| `branches` | Direct company_id | NEEDS_RECHECK | Settings company-ownership integration; employee organization-reference restricted-role integration |
| `departments` | Direct company_id | NEEDS_RECHECK | Settings company-ownership integration; employee organization-reference restricted-role integration |
| `designations` | Direct company_id | NEEDS_RECHECK | Settings company-ownership integration; employee organization-reference restricted-role integration |
| `employees` | Direct company_id | NEEDS_RECHECK | Employee nested/company-ownership integration; onboarding and organization-reference checks; restricted-role workbook import/export (foreign reference rejected, same-company positive control, export excludes foreign employee); soft-delete now closes the current shift assignment in the same transaction. Full model path inventory remains open |
| `employee_leave_locks` | Direct company_id | NEEDS_RECHECK | Leave application now checks the company-owned mutex row exists after `FOR UPDATE`; mismatched company metadata fails closed. Attendance regularization schema/unit/restricted-role integration remains |
| `users` | Direct company_id | NEEDS_RECHECK | Operational auth membership; live role/permission resolution now comes from the selected Operational DB before route permission checks; role assignment locks and conditionally updates the same-company active user, and its response excludes password hashes, 2FA secrets and token-version state. Password-reset workspace, OTP namespace, blacklist and full auth path inventory remain open |
| `roles` | Direct company_id | NEEDS_RECHECK | Company-owned role update/delete and destination-role assignment now serialize through row locks; writes remain conditional on company and active state. Global system-role disposition and full auth/role path inventory remain open |
| `shifts` | Direct company_id | NEEDS_RECHECK | Settings company-ownership integration; attendance/leave shift reader paths; assignment now locks the same-company active Shift `FOR SHARE`, and deletion locks it `FOR UPDATE` before checking active assignments. Employee soft-delete closes its current assignment; counts exclude soft-deleted Employees. Full reader/writer/catalog proof remains open |
| `shift_swap_requests` | Direct company_id | NEEDS_RECHECK | GAP-0073 peer-accepted/manager-approved one-day swap. Company, requester/target employees and both shifts are required to share the same Operational company; source compound ownership checks are now inventoried. No database/catalog verification has been run |
| `holidays` | Direct company_id | NEEDS_RECHECK | Settings company-ownership integration; attendance/leave shift reader paths |
| `leave_types` | Direct company_id | NEEDS_RECHECK | Leave application now locks the active same-company type `FOR SHARE`; approval/rejection/cancellation lock the same-company type; update/delete serialize under `FOR UPDATE` and repeat company/non-deleted predicates. Prior restricted-role two-company foreign-reference coverage remains historical; create/list/accrual and full CRUD/path inventory remain to be reconciled before model verification |
| `leave_policy_versions` | Inherited via Prisma relation | NEEDS_RECHECK | GAP-0073 immutable effective-dated policy snapshots inherit ownership through the company-owned Leave Type; Leave Applications retain the linked policy version. Full database/catalog proof remains open |
| `salary_structures` | Direct company_id | NEEDS_RECHECK | Payroll integration; salary-structure ownership; payroll publication restricted-role PostgreSQL suite; payroll/compliance report isolation |
| `payroll_runs` | Direct company_id | NEEDS_RECHECK | Payroll integration; salary-structure ownership; payroll publication restricted-role PostgreSQL suite; payroll/compliance report isolation |
| `payroll_publication_deliveries` | Direct company_id | NEEDS_RECHECK | Payroll integration; salary-structure ownership; payroll publication restricted-role PostgreSQL suite; payroll/compliance report isolation |
| `compliance_filings` | Direct company_id | NEEDS_RECHECK | Compliance restricted-role PostgreSQL integration (PF/ESI/PT/TDS/LWF, Form 16, TDS self-service) |
| `compliance_files` | Direct company_id | NOT_ASSESSED | Phase 83/87 source review found no active mounted reader/writer in the standard Compliance routes; blueprint ECR/challan references are not implementation evidence. Confirm owner and whether the Operational table is legacy or deferred before activation |
| `job_requisitions` | Direct company_id | NEEDS_RECHECK | Candidate/recruitment company-ownership integration; onboarding/conversion checks |
| `job_postings` | Direct company_id | NEEDS_RECHECK | Candidate/recruitment company-ownership integration; onboarding/conversion checks |
| `candidates` | Direct company_id | NEEDS_RECHECK | Candidate/recruitment company-ownership integration; onboarding/conversion checks |
| `candidate_onboarding_invites` | Direct company_id | NEEDS_RECHECK | Candidate/recruitment company-ownership integration; onboarding/conversion checks |
| `candidate_onboarding_consents` | Direct company_id | NEEDS_RECHECK | Candidate/recruitment company-ownership integration; onboarding/conversion checks |
| `candidate_documents` | Direct company_id | NEEDS_RECHECK | Candidate/recruitment company-ownership integration; onboarding/conversion checks |
| `appraisal_cycles` | Direct company_id | NEEDS_RECHECK | Performance company-ownership restricted-role integration |
| `trainings` | Direct company_id | NEEDS_RECHECK | Training company-ownership restricted-role integration; trainer/department reference checks |
| `assets` | Direct company_id | NEEDS_RECHECK | Assets company-ownership restricted-role integration; allocation employee/asset ownership checks |
| `expense_policies` | Direct company_id | NEEDS_RECHECK | Expenses company-ownership restricted-role integration; claim lookup SQL ownership regression test |
| `automation_tasks` | Direct company_id | NEEDS_RECHECK | Existing restricted-role task/log/screenshot integration and worker ownership checks; root + nested Management writes share `taskOwnership.updateCompanyTask` (`id + company_id` conditional write). Child log/screenshot inserts lock the parent with `SELECT ... FOR SHARE` and revalidate `id + company_id` inside the same transaction; focused unit tests passed 5/5 and the restricted-role reassignment integration test passed on exact PR head `b82e053691c7b8671b2381e05a990f420e07ebf5` (Backend run `50237435809`, 838 passed/0 failed/0 skipped). Other 87-model/query-path inventory remains open |
| `automation_credentials` | Direct company_id | NOT_ASSESSED | Current mounted KYC task/worker path uses tenant-bound automation tasks and does not establish an active Operational credentials CRUD/consumer path; references are in blueprint flows only. Confirm owner, secret lifecycle and encryption contract before activation |
| `automation_schedules` | Direct company_id | NOT_ASSESSED | No active mounted scheduled-automation reader/writer was established in the reviewed route/worker tree; blueprint scheduling references are not implementation evidence. Confirm owner and lifecycle before activation |
| `notification_config` | Direct company_id | NEEDS_RECHECK | Mounted tenant config save/test writes use `updateMany(id + company_id)` and fail closed without company context; 7 unit tests + restricted-role two-company PostgreSQL reassignment test passed at exact CI head `beb90c50370affa7ac4b6de5c47478a981573b78` (Backend run #4001, 838/838, zero skips). Platform Admin tenant notification handlers remain separate GAP-0103 work and prevent model-level verification |
| `accounting_integrations` | Direct company_id | NOT_ASSESSED | Phase 87 source search found only Prisma/blueprint references and no active backend service/controller use. Treat as deferred/schema-only until an owner and mounted integration lifecycle are approved |
| `backup_config` | Direct company_id | NOT_ASSESSED | The Operational Prisma copy is a legacy/dormant duplicate: active backup execution and tenant-deletion readiness use the separate Central Prisma `backup_config` under platform-admin RLS; no Operational CRUD consumer was found. Do not conflate the two identity domains |
| `tenant_db_config` | Direct company_id | NOT_ASSESSED | Legacy Settings GET/PUT/test endpoints now return HTTP 410 `LEGACY_DB_CONFIG_DISABLED`; no direct DB connection is attempted. Central retains a legacy RLS-protected table reference, but active storage routing uses Central tenant provisioning fields |
| `tenant_branding` | Direct company_id | NOT_ASSESSED | Phase 87 source search found only Operational Prisma/blueprint references and no active Operational CRUD. Do not confuse this dormant copy with branding fields/routes on the Central tenant record |
| `audit_logs` | Direct company_id | NEEDS_RECHECK | Audit company-ownership integration |
| `temp_exports` | Direct company_id | NOT_ASSESSED | Phase 87 rechecked Reports mounts: only monthly attendance and payroll summary routes are active; no temp-export writer, signed-download reader, expiry or cleanup lifecycle was found |
| `announcements` | Direct company_id | NEEDS_RECHECK | Notifications company-ownership integration; notification config service source review |
| `surveys` | Direct company_id | NOT_ASSESSED | GAP-0093 / Phase 87: no mounted Communication route or survey service; client paths are placeholders. Keep dormant/unwired until product scope and company/audience authorization are approved |
| `employee_onboarding_draft` | Direct company_id | NEEDS_RECHECK | Draft rows remain directly company-scoped; linked Employee detail/list/save/completion now take a transaction-held parent `FOR SHARE` lock with the existing status policy preserved (save: active/probation/notice; detail/completion: active; list: non-deleted same-company). Foreign linked Employee IDs remain hidden; invalid links fail closed. Unit and restricted-role two-company integration coverage passed at PR #27 head `cbc9841eb58650768bc6a7b9a71978607dd2accf` (Backend #4218: 881/881, 0 failed/skipped; Tenant Migration #3559 passed). Full draft lifecycle, expiry/cleanup workers and 87-model lifecycle remain open |
| `employee_photo_consents` | Direct company_id | NEEDS_RECHECK | Company-owned consent grant/withdrawal records gate employee profile-photo upload and reads; verify withdrawal cleanup, retention/deletion, consent audit and legacy-photo migration end to end before any status promotion |
| `employee_documents` | Inherited via Prisma relation | NEEDS_RECHECK | List/create/verify/file lookup/delete now hold the same-company non-deleted Employee `FOR SHARE` lock in the child operation transaction; child deletion is conditional on `id + employee_id + deleted_at`. Creation connects the verified Employee relation and supplies schema-required string defaults. Unit and restricted-role two-company child-ID/positive-control tests passed at PR #26 head `815320f2162b5abead7cf83d3bfada5c3cfe8d71` (Backend #4213: 881/881, 0 failed/skipped; Tenant Migration #3554 passed). Full model lifecycle and candidate-onboarding document paths remain open |
| `employee_bank_accounts` | Inherited via Prisma relation | NEEDS_RECHECK | Read/create/update/delete now hold the same-company non-deleted Employee `FOR SHARE` lock; the advisory transaction lock still serializes primary-account changes. Update/delete use conditional `id + employee_id + deleted_at` writes and fail closed on zero rows. Unit and restricted-role two-company child-ID/positive-control tests passed at PR #26 head `815320f2162b5abead7cf83d3bfada5c3cfe8d71` (Backend #4213: 881/881, 0 failed/skipped; Tenant Migration #3554 passed). Full model lifecycle remains open |
| `password_resets` | Inherited via Prisma relation | NEEDS_RECHECK | Operational auth membership; roles ownership; password-reset workspace and OTP namespace source checks |
| `token_blacklist` | Inherited via Prisma relation | NEEDS_RECHECK | Operational auth membership; roles ownership; password-reset workspace and OTP namespace source checks |
| `employee_shifts` | Inherited via Prisma relation | NEEDS_RECHECK | Shift assignment now locks the company-owned Shift `FOR SHARE` and active Employee parents `FOR SHARE`; Shift deletion locks the Shift `FOR UPDATE`; Employee soft-delete closes the current assignment. Attendance check-in/out, bulk marking, edits, Leave working-day and Payroll processing readers constrain related shifts to the authenticated company and exclude soft-deleted assignments. Prior restricted-role two-company corruption evidence remains historical; full route/writer/catalog proof remains open |
| `employee_shift_overrides` | Inherited via Prisma relation | NEEDS_RECHECK | GAP-0073 date-only override inherits ownership through Employee and is cross-checked against Shift and source Shift Swap request; it never replaces the standing roster. Full database/catalog proof remains open |
| `attendance` | Inherited via Prisma relation | NEEDS_RECHECK | Check-in/out, bulk marking, record edits, regularization decisions and overtime approval now hold a company-scoped Employee `FOR SHARE` lock; overtime rejects foreign/deleted/ambiguous salary assignments and locks comp-off Leave Type before balance accrual. Full route and restricted-role lifecycle proof remains open |
| `leave_balances` | Inherited via Prisma relation | NEEDS_RECHECK | Leave mutations lock the same-company Employee parent; comp-off accrual additionally locks the same-company Leave Type before balance changes. Full accrual/adjustment and regularization lifecycle evidence remains |
| `leave_applications` | Inherited via Prisma relation | NEEDS_RECHECK | Apply/approve/reject/cancel now hold the parent same-company Employee row `FOR SHARE` through child and balance mutations; full leave lifecycle and attendance regularization path evidence remains |
| `employee_salaries` | Direct company_id | NEEDS_RECHECK | Batch 227 adds composite same-company Employee and Salary Structure FKs; Payroll, Attendance and Employee lifecycle writes/reads bind company_id. Full lifecycle and catalog proof remain open | Attendance overtime approval now validates all overlapping salary rows and fails closed on foreign/deleted Salary Structures or ambiguous overlaps; payroll lifecycle and restricted-role coverage remain open |
| `payslips` | Direct company_id | NEEDS_RECHECK | Batch 227 adds composite Payroll Run and Employee FKs; payroll, compliance, report and self-service reads bind to company. Full catalog proof remains open |
| `employee_transfers` | Inherited via Prisma relation | NEEDS_RECHECK | Employee nested/company-ownership integration; onboarding and employee organization-reference checks |
| `employee_exits` | Inherited via Prisma relation | NEEDS_RECHECK | Employee exit/FnF unit and restricted-role corruption tests; settlement employee-bound lookup |
| `exit_checklist_items` | Inherited via Prisma relation | NEEDS_RECHECK | Employee exit/FnF unit and restricted-role corruption tests; settlement employee-bound lookup |
| `candidate_stage_history` | Inherited via Prisma relation | NEEDS_RECHECK | Candidate/recruitment company-ownership integration; onboarding/conversion checks |
| `interviews` | Inherited via Prisma relation | NEEDS_RECHECK | Candidate/recruitment company-ownership integration; onboarding/conversion checks |
| `interview_feedback` | Inherited via Prisma relation | NEEDS_RECHECK | Candidate/recruitment company-ownership integration; onboarding/conversion checks |
| `offers` | Inherited via Prisma relation | NEEDS_RECHECK | Candidate/recruitment company-ownership integration; onboarding/conversion checks |
| `performance_goals` | Inherited via Prisma relation | NEEDS_RECHECK | Performance company-ownership restricted-role integration |
| `appraisals` | Inherited via Prisma relation | NEEDS_RECHECK | Performance company-ownership restricted-role integration |
| `training_nominations` | Inherited via Prisma relation | NEEDS_RECHECK | Training company-ownership restricted-role integration; trainer/department reference checks |
| `training_attendance` | Inherited via Prisma relation | NEEDS_RECHECK | Training company-ownership restricted-role integration; trainer/department reference checks |
| `training_feedback` | Inherited via Prisma relation | NEEDS_RECHECK | Training company-ownership restricted-role integration; trainer/department reference checks |
| `training_certificates` | Inherited via Prisma relation | NOT_ASSESSED | Phase 131 and current Training route/service review found no certificate issue/list/download lifecycle; GAP-0026 retains certificate lifecycle assessment as an explicit residual |
| `asset_allocations` | Inherited via Prisma relation | NEEDS_RECHECK | Assets company-ownership restricted-role integration; allocation employee/asset ownership checks |
| `expense_items` | Inherited via Prisma relation | NEEDS_RECHECK | Expenses company-ownership restricted-role integration; claim lookup SQL ownership regression test |
| `automation_logs` | Inherited via Prisma relation | NEEDS_RECHECK | Parent `automation_tasks` is revalidated and held `FOR SHARE` in the same transaction as child insertion; unit and restricted-role reassignment PostgreSQL integration passed on exact PR head `b82e053691c7b8671b2381e05a990f420e07ebf5` (Backend run `50237435809`, 838 passed/0 failed/0 skipped) |
| `automation_screenshots` | Inherited via Prisma relation | NEEDS_RECHECK | Parent `automation_tasks` is revalidated and held `FOR SHARE` in the same transaction as child insertion after screenshot capture; unit and restricted-role reassignment PostgreSQL integration passed on exact PR head `b82e053691c7b8671b2381e05a990f420e07ebf5` (Backend run `50237435809`, 838 passed/0 failed/0 skipped) |
| `announcement_reads` | Inherited via Prisma relation | NEEDS_RECHECK | Notifications company-ownership integration; notification config service source review |
| `survey_questions` | Inherited via Prisma relation | NOT_ASSESSED | GAP-0093 / Phase 87: no mounted Communication/survey service; schema and blueprint references only. No active question CRUD or tenant-scoped parent lifecycle is established |
| `survey_responses` | Inherited via Prisma relation | NOT_ASSESSED | GAP-0093 / Phase 87: no mounted Communication/survey service; schema and blueprint references only. No active response writer/reader or authenticated employee binding is established |
| `employee_addresses` | Inherited via Prisma relation | NEEDS_RECHECK | Address list/upsert/copy-local-to-permanent hold the company/status/deleted-state-filtered Employee `FOR SHARE` lock for the complete transaction; update repeats child `id + employee_id + deleted_at` predicates. Unit and restricted-role two-company integration evidence passed in PR #25 exact head `929b8cc63c8717255279e99eedccae8cbc9a1047` (Backend run #4204: 873/873, 0 failed/skipped). Other inherited child-resource paths and full model lifecycle remain open |
| `employee_education` | Inherited via Prisma relation | NEEDS_RECHECK | List/create/update/delete/bulk-replace now hold the active same-company Employee `FOR SHARE` lock through the child operation; update/delete require exactly one child row matching `id + employee_id + deleted_at`. Unit lock/child-ID tests and restricted-role two-company substitution/positive-control integration passed at PR #25 head `929b8cc63c8717255279e99eedccae8cbc9a1047` (Backend #4204: 873/873, 0 failed/skipped). Full model lifecycle and organization-reference inventory remain open |
| `employee_family` | Inherited via Prisma relation | NEEDS_RECHECK | Family/nominee list/create/update/delete/nominee-check/bulk-replace now hold the active same-company Employee `FOR SHARE` lock through the operation; child update/delete are conditional and fail closed on zero rows. Unit and restricted-role two-company child-ID substitution/positive-control tests passed at PR #25 head `929b8cc63c8717255279e99eedccae8cbc9a1047` (Backend #4204: 873/873, 0 failed/skipped). Full model lifecycle remains open |
| `employee_prev_employment` | Inherited via Prisma relation | NEEDS_RECHECK | List/create/update/delete/bulk-replace now hold the active same-company Employee `FOR SHARE` lock through the child operation; update/delete require exactly one child row matching `id + employee_id + deleted_at`. Unit and restricted-role two-company substitution/positive-control tests passed at PR #25 head `929b8cc63c8717255279e99eedccae8cbc9a1047` (Backend #4204: 873/873, 0 failed/skipped). Full model lifecycle remains open |
| `companies` | No direct company_id or Prisma relation | NEEDS_RECHECK | Tenant root/company identity lookups; used as company fixture across restricted-role suites |
| `otp_store` | No direct company_id or Prisma relation | NEEDS_RECHECK | Operational auth membership; roles ownership; password-reset workspace and OTP namespace source checks |
| `temp_auth_tokens` | No direct company_id or Prisma relation | NOT_ASSESSED | Current Operational auth consumer search found no active use; active token/reset flows use the separately inventoried OTP, password-reset and blacklist models. Treat as legacy until owner/lifecycle is confirmed |
| `regularization_requests` | Direct company_id | NEEDS_RECHECK | Batch 221 adds required company ownership and composite Employee FK; Attendance/notification paths bind the request company; full route and restricted-role lifecycle proof remains open |
| `compoff_records` | No direct company_id or Prisma relation | NOT_ASSESSED | Phase 60 found no mounted Comp-Off route/service in Attendance, Leave or Employee modules; blueprint grant/expiry flows are not implemented lifecycle evidence |
| `leave_encashments` | Direct company_id | NEEDS_RECHECK | Batch 222 adds composite employee and leave-type ownership plus employee-bound payslip FK; Payroll service predicates updated; full lifecycle, RLS and catalog/runtime-role proof remain open |
| `payroll_bonuses` | Direct company_id | NEEDS_RECHECK | Batch 223 adds required company_id and composite same-company payroll-run and employee FKs; payroll process/add/remove/delete paths bind to company ownership. Full lifecycle, restricted-role and catalog/runtime-role proof remain open |
| `fnf_settlements` | Direct company_id | NEEDS_RECHECK | Batch 225 adds composite Employee, Exit/Employee and optional Payslip/Employee FKs; mounted preview/finalize/approve/payment paths are company-bound. Full lifecycle and catalog proof remain open |
| `tds_declarations` | Direct company_id | NEEDS_RECHECK | Batch 224 adds company ownership and a composite Employee FK; TDS self-service reads/writes bind to authenticated company. Full compliance lifecycle and catalog/RLS proof remain open |
| `pt_slabs` | No direct company_id or Prisma relation | NEEDS_RECHECK | Global statutory reference data; tenant-owned write path not identified; global read/disposition still needs confirmation |
| `lwf_rules` | No direct company_id or Prisma relation | NEEDS_RECHECK | Global statutory reference data; tenant-owned write path not identified; global read/disposition still needs confirmation |
| `expense_claims` | Direct company_id | NEEDS_RECHECK | Batch 226 adds composite Employee and optional same-employee Payslip FKs; mounted list/detail/create/approve/reject/delete/receipt paths bind to company. Full lifecycle and catalog proof remain open |
| `portal_urls` | No direct company_id or Prisma relation | NOT_ASSESSED | No active module consumer found in current source search; appears to be a global portal catalog candidate. Admin-only mutation and owner confirmation are required before any activation |
| `sync_conflict_logs` | No direct company_id or Prisma relation | NOT_ASSESSED | Phase 87 found no active sync module or backend reader/writer; schema/blueprint references only. No tenant/entity ownership contract exists for its polymorphic record_id |
| `system_logs` | No direct company_id or Prisma relation | NOT_ASSESSED | No active Operational model consumer found in current source search; application logging uses the logger path rather than a proven tenant-scoped system_logs lifecycle. Keep unassessed until a concrete consumer/owner is identified |

## Known query-boundary corrections in progress

- `regularization_requests`: approval, rejection and notification lookups now join Employee and bind `company_id` before reading the request. The restricted-role integration suite exercises foreign-company denial and same-company approval/rejection.
- `expense_claims`: detail/approve/reject first resolve ownership by joining Employee with the authenticated company before loading claim items. Delete validates the employee before claim lookup.
- `fnf_settlements`: lookup binds both `exit_id` and `employee_id`; if an exit has a settlement owned by another employee, a count-only existence check fails closed without loading the foreign settlement payload.
- Provisioning recovery: administrator lookup binds the immutable operational company ID and excludes soft-deleted administrators.
- Payroll and Compliance report readers: current code binds Employee company; the payroll/compliance integration fixtures include intentionally inconsistent payslip-to-run links.
- Employee create/update: current service validates department, designation, branch and reporting-manager references against the authenticated company; a restricted-role integration test now covers foreign-reference rejection and same-company positive control.

## Global completion gates

Issue #18 remains open until every model row has:
1. All mounted routes/controllers and service methods identified, including read, write, nested, list, detail, report, export and delete paths.
2. Every background worker, scheduled job, raw SQL statement and import/export path identified.
3. Direct or inherited ownership proven at the query/write boundary; unlinked models given an explicit, owner-confirmed global/legacy/tenant-local disposition.
4. Two-company PostgreSQL negative tests for reads and writes, plus same-company positive controls.
5. Corruption tests for scalar references and child rows that can point at a foreign employee, parent or payroll run.
6. Actual PostgreSQL constraints, indexes, foreign keys, grants and role behavior checked against the live migration state.
7. Test evidence recorded with commit SHA, workflow run, pass/fail/skip counts and exact suite names.

**Important:** Static Prisma classification is not tenant-isolation proof. A passing selected-module suite does not close the 87-model audit.

## Latest CI checkpoint — 2026-12-17

- Tested code/test head: `95d2b21c70701486b6d03952e163b5b30ba25795`.
- Backend Tests run `49973687928` (#3852): **776 passed, 0 failed, 0 skipped**.
- Tenant Migration PostgreSQL Integration run `49973687904` (#3193): **passed**.
- CI uses the restricted `hrms_operational_app` role for the Operational ownership, payroll and compliance integration database URLs.
- The follow-up batch added/expanded PostgreSQL evidence for employee organization references, regularization request decisions, expense claim reads, payroll/compliance report readers, payroll publication delivery and compliance filing ownership; it also hardened FnF settlement and provisioning recovery lookup boundaries.
- The 87-model status counts remain **70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED**. No model is promoted to VERIFIED solely because the full backend suite passes: the suite includes many non-isolation tests and the remaining model-by-model route/worker/import/export inventory is still incomplete.

## NOT_ASSESSED disposition scan — 2026-12-17

A targeted repository-wide backend consumer search was run for each of the 17 NOT_ASSESSED models:

- **15 Operational tables with no active backend consumer found in the indexed source scan:** `compliance_files`, `automation_credentials`, `automation_schedules`, `accounting_integrations`, `tenant_branding`, `temp_exports`, `surveys`, `training_certificates`, `survey_questions`, `survey_responses`, `temp_auth_tokens`, `compoff_records`, `portal_urls`, `sync_conflict_logs`, `system_logs`.
- **2 Operational schema duplicates with a separate active Central counterpart:** `backup_config` and `tenant_db_config`. Current backup/configuration code uses the Central Prisma client and Central RLS; the Operational copies had no active consumer in the scan. The legacy Operational DB-config route is disabled.

These remain **NOT_ASSESSED**, not automatically classified as safe or deleted. The next action is owner confirmation of whether each is legacy, reserved for a future module, or intended as shared/global data. Dynamic access, generated SQL and deployment-only consumers must be ruled out before any deprecation.

## Latest test checkpoint — 2026-12-17

- Tested code/test head: `b1ce039b0c832364f6dffa85d9c05ae788ba0ad3`.
- Backend Tests run `49974643785` (#3856): **777 passed, 0 failed, 0 skipped**.
- Tenant Migration PostgreSQL Integration run `49974643631` (#3197): **passed**.
- The latest additional test covers employee workbook import/export under the restricted Operational role: foreign-company department name is rejected, same-company department/designation/branch import succeeds, and export excludes the foreign employee.

## Latest exact-head CI checkpoint — 2026-12-17

- PR #24 tested head: `4c965c20c6a1454cb21c50078ddb8592c03c78c5`.
- Backend Tests run `49983403201` (#3876): **783 passed, 0 failed, 0 skipped**.
- Tenant Migration PostgreSQL Integration run `49983403177` (#3217): **passed**.
- Restricted Operational-role PostgreSQL corruption test verifies Company A's employee linked to Company B's shift does not consume the foreign shift's policy in Leave calculation, Attendance check-in or check-out.
- Attendance and Leave shift readers now constrain both the assignment to `deleted_at IS NULL` and the related Shift to the authenticated `company_id`; Settings replacement ignores soft-deleted assignments.
- Payroll bonus add/remove tests include foreign-company negative and same-company positive controls. Payroll reprocessing test fixtures clean up their deliberate corruption before subsequent subtests.
- These tests are selected path evidence. The ledger remains **70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED**; Issue #18 remains open.

## Latest Payroll soft-delete checkpoint — 2026-12-17

- Tested code/test head: `8cb0fdc2a185cab37755884fec35b48f40447d1d`.
- Backend Tests run `49983887039` (#3882): **783 passed, 0 failed, 0 skipped**.
- Tenant Migration PostgreSQL Integration run `49983887042` (#3223): **passed**.
- Payroll processing now excludes soft-deleted employee shift assignments. The real PostgreSQL payroll fixture adds a later-effective, soft-deleted all-days-off assignment for an employee with a valid active shift; payroll still uses the active shift's working-day policy.
- The 87-model status remains **70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED**. Issue #18 remains OPEN.


## Follow-up source review and exact-head CI recheck — 2026-12-17

- Source head reviewed: `fb9a345f13158e9d9701a998322e24278d9aab75`.
- Re-read the mounted Attendance dashboard/list/unmarked and shift readers; monthly Attendance and Payroll report controllers; Leave dashboard, calendar, list, pending approvals and decision paths; and Performance dashboard, team goal/appraisal, approval and finalization paths.
- Reviewed report readers bind Attendance/Payslip rows through Employees in the authenticated company. The report department projection checks the related Department company before returning its name. Performance dashboard/team readers constrain child rows to active employee IDs from the authenticated company; the restricted-role two-company corruption suite is `performance-company-ownership.integration.test.js`. Leave list/approval readers bind both Employee company and Leave Type company; the pending-approval manager path additionally binds the reporting line.
- Initial raw-SQL discovery/review pass: Attendance regularization reads join `regularization_requests` to Employees and require `e.company_id` plus active Employee state; Recruitment employee-code allocation filters Employees by `company_id`; Employee advisory-lock SQL only serializes an Employee key and does not read tenant data. The other matched Central metadata/provisioning SQL sites are separate from Operational tenant data and use the Central RLS/platform-admin wrappers where inspected. This is a targeted source pass, not a claim that every dynamic/raw SQL site has been exhausted.
- No new cross-company data exposure was established in these reviewed paths. Soft-deleted Employee visibility and full manager authorization policy remain separate review questions; they are not silently promoted to verified here.
- Exact-head Backend Tests run `49984319555` (#3886): **783 passed, 0 failed, 0 skipped**; job `154072642512`. The job created disposable Central/Operational PostgreSQL databases, created the restricted Operational application role, ran the backend suite, and all workflow steps completed successfully.
- Exact-head Tenant Migration PostgreSQL Integration run `49984319562` (#3227): **success**.
- This recheck changes no model status. Inventory remains **70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED**; Issue #18 remains OPEN and PR #24 remains unmerged. No production/customer database or deployment was used.


## Performance cycle mutation regression — 2026-12-17

- Code/test head: `cec9c928b44018c49906acbade2ec4242d3a615c`.
- Extended `backend/test/performance-company-ownership.integration.test.js` with a Company B appraisal cycle. Under the restricted Operational application role, Company A attempts to update, activate and close that foreign cycle; all three operations must fail before mutation, the Company B cycle name/status must remain unchanged, and Company A's active cycle must remain active.
- Backend Tests run `49994776204` (#3888): **784 passed, 0 failed, 0 skipped**.
- Tenant Migration PostgreSQL Integration run `49994776073` (#3229): **passed**.
- The 87-model ledger remains **70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED**. This adds selected restricted-role evidence for the `appraisal_cycles`, `performance_goals` and `appraisals` paths; it does not complete the Performance module lifecycle or Issue #18. PR #24 remains open/unmerged. No production/customer database or deployment was used.


**Schema parity guard (2026-12-18):** `backend/test/operational-model-ownership-inventory.test.js` now asserts that the matrix contains every Operational Prisma model exactly once, with the ownership classification matching the schema. This prevents inventory drift; it is not itself isolation proof.


## Exact PR-head CI revalidation — 2026-12-18

- PR #24 head `7ea66754761dfc63e84179786308a644b8c073a2` passed Backend Tests run `50222558977` (#3976): **825 passed, 0 failed, 0 skipped**; Frontend Build run `50222558990` (#936): **passed**, including browser tests and production build; Tenant Migration PostgreSQL Integration run `50222559057` (#3317): **passed**.
- The Backend job created disposable Central and Operational PostgreSQL databases and a restricted `hrms_operational_app` role; role setup and test steps completed successfully.
- These are exact-head suite results, not model-level closure evidence. **Status remains 70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED**. Do not promote rows based only on aggregate CI or schema-parity tests.


## Automation child-write ownership race follow-up — 2026-12-18

- `automation_logs` and `automation_screenshots` child creation now occurs inside an interactive Prisma transaction after `SELECT ... FOR SHARE` confirms the parent task matches both `id` and authenticated `company_id`. The lock remains held through the child insert, so a concurrent `company_id` reassignment cannot pass between ownership validation and insertion.
- Screenshot capture remains outside the transaction to avoid holding a database row lock during browser I/O; ownership is rechecked under lock immediately before persistence.
- Added five focused unit regressions; isolated Node test execution passed **5/5**. Added a restricted-role PostgreSQL test that reassigns the task after screenshot preflight and asserts neither stale-company screenshot nor log is persisted.
- Code/test head `2afc53dae592b310afdaf4b6a0cce0bd43a3b2ea`; exact CI head `b7b0fdcc700fb68a016d7b89f0ea7073e12c6e75`. All later commits are documentation-only and do not change code or tests.
- **Exact PR-head CI:** Backend Tests run `50236138275` (#3985) **830 passed, 0 failed, 0 skipped**; the log confirms the new child-write unit tests and restricted-role PostgreSQL reassignment integration test executed and passed. Frontend Build run `50236138379` (#945) **passed**; Tenant Migration PostgreSQL Integration run `50236138326` (#3326) **passed**.
- This does not change any model disposition: **70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED**. GAP-0002 / Issue #18 remains OPEN P0.


## Exact PR-head CI checkpoint — 2026-12-18 (documentation reconciliation)

- Exact PR head: `b82e053691c7b8671b2381e05a990f420e07ebf5`.
- Backend Tests run `50237435809` (#4004): **838 passed, 0 failed, 0 skipped**. The job created disposable Central and Operational PostgreSQL databases, created the restricted `hrms_operational_app` role, applied the listed idempotency migrations, and completed the backend suite successfully.
- Frontend Build run `50237435683` (#964): **success**.
- Tenant Migration PostgreSQL Integration run `50237435583` (#3345): **success**.
- This exact-head run confirms the newly added Automation parent-lock/reassignment integration test is no longer pending. It does not complete all route/service/worker/raw-SQL/import/export paths or the database catalog audit. Keep the model ledger at **70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED**; GAP-0002 / Issue #18 remains OPEN P0.


## Dormant / legacy Operational-model source reconciliation — 2026-12-18

The following NOT_ASSESSED rows were rechecked against the existing Phase 60, 83, 87, 121 and 131 source evidence and the current PR branch. This is a consumer/disposition reconciliation, **not** an isolation pass and not permission to activate these models:

- `backup_config`: active backup configuration is the separate Central Prisma model, accessed through Central RLS; the duplicate Operational model has no established active consumer. The Central table must not be confused with the Operational copy.
- `tenant_db_config`: legacy Settings GET/PUT/test endpoints are explicitly disabled with HTTP 410; the active tenant-storage resolver uses Central tenant provisioning fields. The Central legacy table reference remains governed by Central RLS.
- `tenant_branding`, `accounting_integrations`, `temp_exports`, `sync_conflict_logs`, `system_logs`, `portal_urls`, `automation_credentials`, `automation_schedules`, `temp_auth_tokens`, `compliance_files`, `compoff_records`, `training_certificates` and survey tables: no active Operational consumer/lifecycle was established by the referenced source reviews; blueprint and Prisma presence alone is not proof of runtime behavior.
- `surveys`, `survey_questions`, `survey_responses` remain associated with GAP-0093 (unwired Communication feature); `training_certificates` remains an explicit residual under GAP-0026; no duplicate GAP IDs are created.
- These rows remain **NOT_ASSESSED** pending owner-approved lifecycle disposition and, where applicable, future activation. No status was promoted to VERIFIED. Inventory remains 70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED.

