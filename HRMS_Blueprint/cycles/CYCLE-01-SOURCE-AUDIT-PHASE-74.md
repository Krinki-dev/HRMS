# Cycle 01 — Phase 74 source audit: Recruitment, Training, Assets and Attendance references

**Date:** 2026-11-30  
**Repository:** Krinki-dev/HRMS  
**Branch:** architecture/postgres-tenant-isolation  
**Starting HEAD:** f2a4c1f45a2cc7943737103a4c4e8ba34ddcdd6e  
**Scope:** Mounted Recruitment, Training, Assets and Attendance route/controller/service traces; same-company scalar references, actor/target ownership and previously recorded gaps. Static source review only.

## 1. Executive result

- Verified the working branch was identical to the Phase 73 final handoff HEAD before this phase.
- No new gap ID assigned. Existing findings cover the source-confirmed risks; this phase revalidates them and updates the expected-reference delta.
- **GAP-0102 P2 revalidated:** Recruitment requisition creation writes department_id, designation_id and branch_id without validating that each parent belongs to the same company. Candidate conversion copies requisition department/designation into a new employee, so invalid references can propagate.
- **GAP-0114 P1 revalidated:** six Recruitment interview/offer controller methods still omit request-scoped `req.db` when calling service methods that require `db` first. Their intended service methods also lack consistent company/object scope; correcting only the argument mismatch is insufficient.
- **GAP-0024 P1 revalidated:** interview feedback service looks up/creates feedback by interview_id + interviewer_id but does not establish that the interview belongs to the caller's company or that the caller is assigned to that interview.
- **GAP-0105 P2 revalidated:** Training creation copies trainer_employee_id and target_dept_id without same-company validation. Nomination, attendance and feedback paths do validate training and employee ownership in inspected methods.
- **GAP-0084 P2 revalidated:** Asset creation copies caller branchId without same-company active-branch validation.
- **GAP-0027 P1 revalidated:** Asset return scopes the asset to company but finds/updates active allocation by asset_id only; it does not independently verify the allocation employee belongs to the same company.
- **GAP-0094 P1 revalidated:** Attendance check-in/check-out resolve employee-shift assignment by employee_id/effective dates but do not assert the included shift belongs to the authenticated company.
- **GAP-0112 P2 revalidated:** Attendance bulkMark still writes nonexistent `audit_logs.meta` and swallows the error; audit event is silently lost.
- Positive controls: Recruitment postJob validates requisition company; candidate creation validates job company; Training nomination/attendance/feedback validate selected employee and training company; Asset allocation validates both asset and employee company; Attendance regularization list joins through employees with company predicate.
- No existing risk closed. No tests/runtime operations were performed.

## 2. Recruitment reference trace

### 2.1 Requisition and employee conversion

- `createRequisition` writes `company_id` from authenticated context but copies `department_id`, `designation_id` and `branch_id` directly from request data without parent ownership lookups.
- `updateRequisition` scopes the requisition by id + company, but accepts new department_id and designation_id without same-company validation.
- `postJob` validates the requisition by id + company + approved status; positive control.
- Candidate creation validates job posting by company before writing candidate; positive control.
- `convertToEmployee` loads candidate by id + company and copies requisition department_id/designation_id into the new employee. If the requisition was created/updated with foreign references, those invalid references propagate.
- GAP-0102 remains the migration/expected-reference ledger issue; include these writer paths and parent equality checks in its acceptance tests.

### 2.2 Interviews, feedback and offers

- Interview list scopes through `candidate.company_id`; schedule validates candidate by id + company; positive controls.
- `getInterview`, `updateInterview`, `cancelInterview`, `submitFeedback`, `acceptOffer` and `declineOffer` controller methods still call service functions without passing `req.db`, although service signatures require `db` first (GAP-0114). Static argument mismatch; no runtime request executed.
- If argument wiring is corrected, service methods still need explicit company/object scope:
  - interview detail/update/cancel should scope through candidate.company_id;
  - feedback must verify interview company and assigned interviewer identity;
  - offer accept/decline must scope through candidate.company_id.
- `interviewer_ids` is a JSON/string ID collection; every listed interviewer needs a stable user/employee identity contract and same-company assignment validation (GAP-0024).
- Do not claim the broken controller calls prove successful unauthorized access; the current static argument mismatch is itself a runtime blocker. The authorization weaknesses in service signatures remain required remediation after argument wiring.

## 3. Training reference trace

- `create` writes company_id but copies `trainer_employee_id` and `target_dept_id` without verifying that the trainer employee and target department belong to the same company (GAP-0105).
- `get` scopes training by company and filters nomination/attendance employee IDs through employees.company_id; positive read control.
- `nominate` scopes training and validates every selected employee by company before writing nomination rows.
- `removeNomination` scopes training and employee before deleting.
- `markAttendance` scopes training and validates selected employees by company before upsert; feedback submission scopes training and employee.
- Training update currently changes descriptive/status fields but does not update trainer_employee_id or target_dept_id; if those fields become editable, they must use the same company checks.
- Training certificate IDs and any schema-only fields remain expected-reference candidates until active route/caller evidence is established.

## 4. Assets reference trace

- `create` writes company_id but copies branch_id from request without an active same-company branch lookup (GAP-0084).
- `get` scopes asset by company and filters allocation employee details through employees.company_id; foreign employee details are omitted, a positive output-minimization control.
- `allocate` validates asset by company and employee by id + company before creating allocation; positive control.
- `returnAsset` validates asset by id + company but loads the active allocation by asset_id + returned_at only and updates by allocation id. It does not independently validate `alloc.employee_id` against company_id before recording return/deduction fields (GAP-0027).
- `byEmployee` validates employee by id + company and filters allocations through asset.company_id; positive control.
- Asset delete checks active allocation by asset ID only after validating asset company; this can block deletion if corrupted foreign allocation exists, but no separate disclosure/mutation path was established.

## 5. Attendance reference trace

- Check-in/check-out first validate employee by id + company; however, active `employee_shifts` lookup uses employee_id and effective date only, includes the shift and consumes its times without asserting `shift.company_id = companyId` (GAP-0094).
- Attendance list, dashboard, updateRecord, overtime and monthly report use employee.company_id predicates or company-scoped employee lookups.
- Regularization pending list uses a parameterized SQL join to employees and filters `e.company_id = companyId`; positive control.
- Approve/reject regularization resolves the request employee through id + company before updating.
- `bulkMark` validates every employee by id + company before attendance upsert, but its audit writer sends `meta` to the audit_logs model, whose fields are old_values/new_values; the failure is swallowed (GAP-0112).
- Overtime approval scopes attendance through employee.company_id and resolves comp-off leave type through company_id. The resulting employee/leave-type relationship still needs a same-company corruption test under GAP-0046/GAP-0102.

## 6. Expected-reference ledger delta

| Reference | Active writer/reader evidence | Classification / blocker |
|---|---|---|
| job_requisitions.department_id / designation_id / branch_id | Mounted create/update; candidate conversion copies department/designation | Active same-company references; request values not validated — GAP-0102 |
| job_postings.requisition_id + company_id | Mounted postJob validates requisition by id + company | Positive writer; DB equality constraint still needs confirmation |
| candidates.job_id + company_id | Mounted candidate create validates job by company | Positive writer; DB equality constraint still needs confirmation |
| interviews.candidate_id | Mounted list/detail/update/cancel/feedback; controller arg mismatch on detail/update/cancel/feedback | Active dependent relation; scope via candidate.company_id — GAP-0114 |
| interviews.interviewer_ids | Mounted scheduling accepts JSON/string ID list | Opaque actor ID collection; assigned-interviewer company/authorization checks — GAP-0024 |
| interview_feedback.interview_id + interviewer_id | Active feedback service writer/reader | Both interview ownership and assigned interviewer must be checked — GAP-0024 |
| offers.candidate_id | Active offer creation validates candidate company; accept/decline unscoped service methods and controller arg mismatch | Dependent candidate reference; scope by candidate.company_id — GAP-0114 |
| trainings.trainer_employee_id + target_dept_id | Mounted training create writes values directly | Active same-company references missing writer validation — GAP-0105 |
| training_nominations / training_attendance / training_feedback.employee_id | Mounted writers validate training and employee company | Positive service checks in inspected paths; retain lifecycle/corruption tests |
| assets.branch_id | Mounted asset create copies request value | Active same-company branch reference missing validation — GAP-0084 |
| asset_allocations.asset_id + employee_id | Allocate validates both parents; return checks asset but not allocation employee company | Active dependent reference; return integrity test — GAP-0027 |
| employee_shifts.employee_id + shift_id | Check-in/check-out query assignment by employee only and use included shift | Active dependent relation; require shift.company_id equality — GAP-0094 |
| audit_logs.meta | Attendance bulkMark attempts write to nonexistent field | Invalid audit writer; event swallowed — GAP-0112 |

This is a Phase 74 delta, not a complete migration-ready manifest. Keep inventory copy disabled until each active writer/reader and same-company invariant is verified.

## 7. Verification and safety

- Starting HEAD verified identical to `f2a4c1f45a2cc7943737103a4c4e8ba34ddcdd6e`.
- Read current Recruitment, Training, Assets and Attendance route/controller/service files from the selected branch.
- No tests, runtime requests, database queries, Prisma validation, SQL/DDL/migrations, backup/restore, deployment, payments/provider calls, credentials or destructive operations.
- No application source/test/schema/SQL changes. Documentation only. `main` untouched.
- GAP-0024, GAP-0027, GAP-0084, GAP-0094, GAP-0102, GAP-0105, GAP-0112 and GAP-0114 remain open. No existing finding closed; no new gap ID assigned.
- Next: finish remaining active scalar-reference coverage, consolidate the expected-reference manifest, and independently verify the migration-ready roadmap. Keep `copyAllowed: false` and application implementation blocked.


---

## Erratum — Phase 77 gap cross-reference correction (2026-11-30)

Recruitment requisition create/update validation of department_id, designation_id and branch_id is tracked specifically under **GAP-0104 P1**. GAP-0102 remains the broader expected-reference/migration-manifest gap. These are related but distinct work items; both remain open.
