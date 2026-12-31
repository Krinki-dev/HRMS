# APP-01 — HRMS Operational 88-Model Audit Register

**Canonical audit workspace:** APP-01  
**Repository:** `Krinki-dev/HRMS`  
**Working branch:** `fix/gap-batch-0094-0112-2026-12-21`  
**Pull request:** #33 (single active PR for this remediation stream)  
**Audit date:** 2026-12-23  
**Purpose:** Keep every finding, error, observation, evidence item, remediation, and pending verification for the 88 Operational Prisma models in one continuously updated register. Do not create parallel per-model audit reports; add new findings and results here.

## 1. Executive status

| Measure | Current value | Interpretation |
|---|---:|---|
| Operational models in inventory | 88 | Complete schema/manifest/matrix row count |
| NEEDS_RECHECK | 71 | Ownership/path evidence is incomplete; not a declaration that every row is defective |
| NOT_ASSESSED | 17 | No accepted ownership disposition yet |
| VERIFIED | 0 | No model currently meets the full verification bar |
| P0 focus | GAP-0002 | Full model × API/service/worker/raw SQL/import/export tenant-isolation audit remains open |

**Important:** Passing schema/manifest/matrix parity proves inventory consistency only. It does not prove tenant isolation, actor authorization, lifecycle correctness, production readiness, or absence of data leakage.

## 2. All 88 Operational models — canonical inventory

The following 88 rows are copied from the current verification matrix. Keep each model's status and evidence updated here whenever the audit advances.

| Model | Ownership classification | Audit status | Errors, observations, required evidence / disposition |
|---|---|---|---|
| `branches` | Direct company_id | NEEDS_RECHECK | Settings company-ownership integration; employee organization-reference restricted-role integration |
| `departments` | Direct company_id | NEEDS_RECHECK | Settings company-ownership integration; employee organization-reference restricted-role integration |
| `designations` | Direct company_id | NEEDS_RECHECK | Settings company-ownership integration; employee organization-reference restricted-role integration |
| `employees` | Direct company_id | NEEDS_RECHECK | Employee nested/company-ownership integration; onboarding and organization-reference checks; restricted-role workbook import/export (foreign reference rejected, same-company positive control, export excludes foreign employee); soft-delete now closes the current shift assignment in the same transaction. Full model path inventory remains open |
| `employee_leave_locks` | Direct company_id | NEEDS_RECHECK | Leave application now checks the company-owned mutex row exists after `FOR UPDATE`; mismatched company metadata fails closed. Attendance regularization schema/unit/restricted-role integration remains |
| `users` | Direct company_id | NEEDS_RECHECK | Operational auth membership; live role/permission resolution now comes from the selected Operational DB before route permission checks; role assignment locks and conditionally updates the same-company active user, and its response excludes password hashes, 2FA secrets and token-version state. Password-reset workspace, OTP namespace, blacklist and full auth path inventory remain open |
| `roles` | Direct company_id | NEEDS_RECHECK | Company-owned role update/delete and destination-role assignment now serialize through row locks; writes remain conditional on company and active state. Global system-role disposition and full auth/role path inventory remain open |
| `shifts` | Direct company_id | NEEDS_RECHECK | Settings company-ownership integration; attendance/leave shift reader paths; assignment now locks the same-company active Shift `FOR SHARE`, and deletion locks it `FOR UPDATE` before checking active assignments. Employee soft-delete closes its current assignment; counts exclude soft-deleted Employees. Full reader/writer/catalog proof remains open |
| `holidays` | Direct company_id | NEEDS_RECHECK | Settings company-ownership integration; attendance/leave shift reader paths |
| `leave_types` | Direct company_id | NEEDS_RECHECK | Leave application now locks the active same-company type `FOR SHARE`; approval/rejection/cancellation lock the same-company type; update/delete serialize under `FOR UPDATE` and repeat company/non-deleted predicates. Prior restricted-role two-company foreign-reference coverage remains historical; create/list/accrual and full CRUD/path inventory remain to be reconciled before model verification |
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
| `attendance` | Inherited via Prisma relation | NEEDS_RECHECK | Check-in/out, bulk marking, record edits, regularization decisions and overtime approval now hold a company-scoped Employee `FOR SHARE` lock; overtime rejects foreign/deleted/ambiguous salary assignments and locks comp-off Leave Type before balance accrual. Full route and restricted-role lifecycle proof remains open |
| `leave_balances` | Inherited via Prisma relation | NEEDS_RECHECK | Leave mutations lock the same-company Employee parent; comp-off accrual additionally locks the same-company Leave Type before balance changes. Full accrual/adjustment and regularization lifecycle evidence remains |
| `leave_applications` | Inherited via Prisma relation | NEEDS_RECHECK | Apply/approve/reject/cancel now hold the parent same-company Employee row `FOR SHARE` through child and balance mutations; full leave lifecycle and attendance regularization path evidence remains |
| `employee_salaries` | Inherited via Prisma relation | NEEDS_RECHECK | Attendance overtime approval now validates all overlapping salary rows and fails closed on foreign/deleted Salary Structures or ambiguous overlaps; payroll lifecycle and restricted-role coverage remain open |
| `payslips` | Inherited via Prisma relation | NEEDS_RECHECK | Payroll integration; salary-structure ownership; payroll publication restricted-role PostgreSQL suite; payroll/compliance report isolation |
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
| `regularization_requests` | No direct company_id or Prisma relation | NEEDS_RECHECK | Company ownership is joined through Employee; submit/approve/reject now hold the company-scoped Employee `FOR SHARE` lock through request writes. Full route and restricted-role lifecycle proof remains open |
| `compoff_records` | No direct company_id or Prisma relation | NOT_ASSESSED | Phase 60 found no mounted Comp-Off route/service in Attendance, Leave or Employee modules; blueprint grant/expiry flows are not implemented lifecycle evidence |
| `leave_encashments` | No direct company_id or Prisma relation | NEEDS_RECHECK | Payroll integration covers foreign employee/leave-type references, payslip linking, reprocessing and cross-company corruption; process/delete preflight now reads identifiers only before ownership validation; full lifecycle and catalog proof remains open |
| `payroll_bonuses` | No direct company_id or Prisma relation | NEEDS_RECHECK | Payroll integration exercises foreign bonus rejection during processing and run deletion; add/remove bonus paths validate employee company; restricted-role positive/negative bonus create/delete tests pass at the latest CI checkpoint |
| `fnf_settlements` | No direct company_id or Prisma relation | NEEDS_RECHECK | Employee exit/FnF unit and restricted-role corruption tests; settlement employee-bound lookup |
| `tds_declarations` | No direct company_id or Prisma relation | NEEDS_RECHECK | Compliance restricted-role PostgreSQL integration (PF/ESI/PT/TDS/LWF, Form 16, TDS self-service) |
| `pt_slabs` | No direct company_id or Prisma relation | NEEDS_RECHECK | Global statutory reference data; tenant-owned write path not identified; global read/disposition still needs confirmation |
| `lwf_rules` | No direct company_id or Prisma relation | NEEDS_RECHECK | Global statutory reference data; tenant-owned write path not identified; global read/disposition still needs confirmation |
| `expense_claims` | No direct company_id or Prisma relation | NEEDS_RECHECK | Expenses company-ownership restricted-role integration; claim lookup SQL ownership regression test |
| `portal_urls` | No direct company_id or Prisma relation | NOT_ASSESSED | No active module consumer found in current source search; appears to be a global portal catalog candidate. Admin-only mutation and owner confirmation are required before any activation |
| `sync_conflict_logs` | No direct company_id or Prisma relation | NOT_ASSESSED | Phase 87 found no active sync module or backend reader/writer; schema/blueprint references only. No tenant/entity ownership contract exists for its polymorphic record_id |
| `system_logs` | No direct company_id or Prisma relation | NOT_ASSESSED | No active Operational model consumer found in current source search; application logging uses the logger path rather than a proven tenant-scoped system_logs lifecycle. Keep unassessed until a concrete consumer/owner is identified |

## 3. Latest CI failure register

**Latest run:** Backend Tests #4487 on head `85fbd0cba3b855997d5a895edd2ea1ca3faf3197` — **FAILED: 8 / 893 tests** (885 passed, 0 skipped). This run was completed before the latest fixture corrections below.
- Frontend Build #1413 — PASS
- Tenant Migration PostgreSQL Integration #3828 — PASS
- Tenant PostgreSQL Baseline Generation #619 — PASS

The previous Backend Tests #4478 on head `d9996030ac2d2c3f1a4c95384019cc6611a2de91` had 36 failures. The subsequent corrections cleared 28 of those 36 in automatic CI; 8 remained on #4487.

### 3.1 Remaining failures from Backend Tests #4487

1. Attendance — overtime comp-off creates leave balance using only declared fields
2. Attendance — comp-off accrual is proportional to overtime hours and shift length
3. Settings — shift assignment rejects a foreign employee before any assignment write
4. Settings — mixed-company employee selection is all-or-nothing
5. Settings — valid shift assignment deduplicates IDs and writes inside one transaction
6. Settings — shift assignment refuses to overwrite an existing cross-company assignment
7. Settings — shift assignment rejects an unavailable or foreign-company shift before employee lookup
8. Settings — shift assignment refuses an effective date before the active assignment began

**Latest failure classification:** the two attendance tests exposed a missing Leave Type lock response in the shared raw-query mock; the six Settings tests exposed missing Shift/Employee parent-lock responses in the assignment fixture. These are test-contract/fixture gaps identified from the failure output, not yet confirmed source defects. Updated those mocks to model the SQL lock results and the fail-closed parent lookup. Fresh automatic CI is required.

### 3.2 Previous 36-failure observations

Backend Tests #4478 on head `d9996030ac2d2c3f1a4c95384019cc6611a2de91` failed 36 tests. The detailed list and root-cause classification are retained below as historical evidence; 28 were cleared by fixture/source corrections before run #4487.

### 3.3 Exact failing test observations (run #4478)

1. Attendance — overtime comp-off approval claims attendance and credits balance in one transaction
2. Attendance — concurrent overtime approval that loses the conditional claim returns an already-decided conflict and cannot credit comp-off twice
3. Attendance — regularization approval compare-and-set retains the company-validated employee binding
4. Attendance — regularization submission uses only Prisma fields declared by the model
5. Attendance — approval uses the schema-declared requested_checkin and requested_checkout fields
6. Attendance — check-in selects the effective employee shift using declared fields
7. Attendance — check-out selects the effective employee shift using declared fields
8. Attendance — overtime comp-off creates leave balance using only declared fields
9. Attendance — comp-off accrual is proportional to overtime hours and shift length
10. Attendance — paid overtime approval requires a configured salary structure multiplier
11. Attendance — paid overtime approval fails when no multiplier is configured
12. Attendance — check-in scopes the effective shift to the authenticated company and does not persist location or IP
13. Attendance — check-out scopes the effective shift to the authenticated company
14. Attendance — manual attendance time correction recalculates overtime and resets prior approval
15. Attendance — bulk attendance marking calculates shift overtime and resets approval state
16. Attendance — regularization rejection performs company-bound lookup and compare-and-set in one transaction
17. Attendance — regularization submission uses a Serializable transaction for duplicate protection
18. Attendance — regularization submission fails closed when a concurrent duplicate is detected
19. Attendance — bulk attendance keeps saved records but explicitly reports an audit write failure
20. Employees — soft deleting an employee also disables their login in the same transaction
21. Leave — leave type deletion refuses a record owned by another company
22. Leave — leave type update repeats id and company ownership in the conditional write
23. Leave — leave type delete repeats id and company ownership in the conditional write
24. Leave — leave type deletion scopes the conditional mutation to the company
25. Settings — shift and holiday operations are scoped to the authenticated company
26. Settings — department list counts only employees belonging to the authenticated company
27. Settings — shift list counts only active assignments belonging to company employees
28. Settings — foreign employee shift assignment cannot block company shift deletion
29. Settings — designation list counts only employees belonging to the authenticated company
30. Settings — branch list counts only employees belonging to the authenticated company
31. Settings — shift assignment rejects a foreign employee before any assignment write
32. Settings — mixed-company employee selection is all-or-nothing
33. Settings — valid shift assignment deduplicates IDs and writes inside one transaction
34. Settings — shift assignment refuses to overwrite an existing cross-company assignment
35. Settings — shift assignment rejects an unavailable or foreign-company shift before employee lookup
36. Settings — shift assignment refuses an effective date before the active assignment began

### 3.4 Root-cause classification from run #4478

| Area | Count | Observation | Action recorded |
|---|---:|---|---|
| Attendance / regularization / overtime | 19 | New transaction-held Employee and Leave Type row locks require realistic `$queryRaw` mocks. Existing tests also need to preserve separate SQL capture for the regularization ownership join; bulk marking now executes per Employee in a transaction; overtime salary lookup now uses `findMany` and validates structure ownership. | Updated transaction/row-lock fixtures and salary mock contracts. Awaiting fresh automatic CI. |
| Employee lifecycle | 1 | Employee soft-delete now closes the active `employee_shifts` row; prior fixture did not provide the delegate. | Added the shift-history closure mock/assertion. Awaiting fresh automatic CI. |
| Leave Type lifecycle | 4 | Leave Type update/delete now use transaction-bound `FOR UPDATE` and conditional writes with `deleted_at: null`; old mocks lacked transaction/raw-query contracts and expected outdated predicates. | Updated leave transaction fixtures and ownership assertions. Awaiting fresh automatic CI. |
| Settings / Shift ownership | 12 | New Shift/Employee row locks require raw-query mocks; employee count queries now exclude soft-deleted Employees. CI exposed a real stale variable reference (`shift.id`) in Shift deletion. | Fixed the stale reference to use the validated locked `id`; updated lock and active-count fixtures. Awaiting fresh automatic CI. |

**Interpretation rule:** A failed unit test is an error signal, not automatically a production defect. Classify each failure as (a) source defect, (b) stale/incomplete test fixture or contract, (c) environment/infrastructure, or (d) unresolved. Do not suppress a failure or mark it resolved without evidence.

## 4. Source and fixture corrections currently awaiting fresh CI

After Backend Tests #4487, corrected the remaining two fixture groups:
- Attendance shared raw-query helper now returns the locked Leave Type row for `FROM leave_types` as well as the Employee row.
- Shift assignment fixtures now model the company-scoped Shift `FOR SHARE` lock and deterministic same-company Employee `FOR SHARE` locks, including the foreign-Employee rejection before the Prisma collection lookup.

The source-level stale Shift deletion reference was corrected before #4487 and is now present as `where: { id, company_id: companyId, deleted_at: null }`.


The following remediation batches are committed on the single PR #33 branch:

- **Batch 70 — Employee / Shift:** same-company Shift and Employee parent locks; Shift deletion serialization; soft-delete closes the active assignment; active counts exclude deleted Employees.
- **Batch 71 — Leave mutations:** Employee parent lock through application/approval/rejection/cancellation; leave mutex ownership fails closed.
- **Batch 72 — Leave Type:** Leave Type policy row locks; transactional update and soft-delete.
- **Batch 73 — Attendance:** Employee parent locks through check-in/out, bulk marking, edits, regularization and overtime; salary relation validation; comp-off Leave Type lock.

Follow-up corrections after CI #4478:
- Fixed the stale Shift variable reference in `settings.service.js`.
- Updated attendance row-lock mocks, regularization query mocks, overtime salary mocks, employee shift-history mock, Leave Type transaction mocks and Settings active-count assertions.
- These changes are **not yet validated by a new CI run**.

## 5. Audit severity and finding lifecycle

Use one finding entry per distinct root cause, not one duplicate entry per symptom.

| Severity | Meaning | Required disposition |
|---|---|---|
| P0 | Cross-tenant data exposure, tenant-boundary bypass, critical tenant lifecycle/control-plane failure | Block merge/release until fixed or explicitly risk-accepted |
| P1 | High-impact authorization, data integrity, privacy or payroll/security defect | Fix before release; document any accepted exception |
| P2 | Material functional/control weakness with bounded impact | Remediate and verify before the affected module is enabled |
| P3 | Lower-impact defect, incomplete validation, maintainability or operational observation | Track, prioritize and verify |

Each new finding must include: finding ID, model(s), source path(s), API/worker/import/export entry point, actor/role, tenant boundary, reproduction/evidence, severity, root cause, fix commit/PR, test evidence, residual risk, and status.

Allowed statuses: `OPEN`, `FIX_IN_PROGRESS`, `FIXED_AWAITING_CI`, `CI_PASS_AWAITING_REVIEW`, `VERIFIED`, `NOT_ASSESSED`, `ACCEPTED_WITH_RISK`, `NOT_APPLICABLE_WITH_EVIDENCE`.

## 6. Merge gate and operating rules

1. PR #33 is the only active PR/branch for this current remediation batch. Keep modifications in this same PR until it is merged.
2. Do not merge while required CI is failing or pending. Merge only after fresh required workflows pass and the current diff is reconciled.
3. Do not touch `main` directly. Do not create parallel audit files or duplicate remediation PRs.
4. Do not run production database/catalog operations, migrations, deployments or destructive operations without separate explicit authorization.
5. The owner-authorized testing scope remains narrow: correct the relevant P3/test fixture contracts and perform the static 88-model inventory assertion after the failures are cleared. Any broader test activity requires separate authorization. Automatic GitHub CI may run on push; record it as automatic CI, not a manually executed test.
6. Do not mark any model VERIFIED based only on a passing aggregate CI run or static inventory parity.
7. Every future model audit observation, error, correction, CI result and residual risk must be appended or reconciled in **APP-01 only**. Keep the 88-row inventory synchronized with the canonical verification matrix and GAP Register.

## 7. Current release decision

**PR #33: NOT READY TO MERGE** — latest Backend Tests #4487 failed 8/893 tests (885 passed). The remaining two fixture groups have since been corrected; fresh automatic CI is required before merge.

**GAP-0002: OPEN P0.**  
**Model inventory: 71 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED.**

## Current-scope addendum — GAP-0002 Batches 224–225

This document's 88-model inventory and PR #33 metadata are a historical 2026-12-23 checkpoint. The current canonical 91-model verification ledger is `HRMS_Blueprint/cycles/CYCLE-01-87-MODEL-VERIFICATION-MATRIX.md`.

- Batch 224: `tds_declarations` now has direct `company_id` ownership and a composite Employee FK.
- Batch 225: `fnf_settlements` now has direct `company_id` ownership and composite Employee, Exit/Employee and optional Payslip/Employee FKs. Current mounted FnF routes are active; the older Phase 72 dormant disposition is superseded.
- Both models remain NEEDS_RECHECK, not VERIFIED, pending exact-head CI, complete lifecycle/access-path evidence and PostgreSQL catalog/runtime-role proof.

### GAP-0002 update — Batch 226 (2027-01-01)

The historical 88-model checkpoint above is superseded by the current 91-model matrix. `expense_claims` now has direct `company_id` ownership, a composite Employee FK and a composite optional Payslip/Employee FK. It remains NEEDS_RECHECK pending exact-head CI and complete catalog/access-path evidence.
