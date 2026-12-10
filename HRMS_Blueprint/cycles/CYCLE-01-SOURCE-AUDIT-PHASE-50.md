# Cycle 01 — Phase 50 Source Audit: Operational Scalar References (Recruitment and Training)

**Date:** 2026-11-30  
**Branch:** `architecture/postgres-tenant-isolation`  
**Scope:** Schema-led scan of scalar ID-like fields without Prisma relation declarations, followed by focused route → controller → service traces for Recruitment requisition organization references and Training trainer/target-department references.  
**Method:** Static source inspection only. No tests, HTTP requests, database access, or data changes.

## 1. Executive result

The 82-model operational Prisma schema contains a broad set of scalar ID-like fields that do not participate in a declared Prisma `@relation`. A syntax-based scan identified 29 candidate models. This is a discovery aid, not proof that all 29 fields are relational references: some may intentionally store external IDs, opaque record identifiers, or dormant values. This batch traced two mounted write paths and identified two company-integrity gaps:

- **GAP-0104 (P1) — Recruitment requisitions accept foreign-company department/designation/branch IDs.** The mounted create/update APIs pass client-supplied organization IDs into a company-owned requisition without validating that each referenced row belongs to the authenticated company. Candidate conversion later copies requisition department/designation IDs into a new employee record under the current company, potentially creating a cross-company employee-to-organization reference.
- **GAP-0105 (P2) — Training creation accepts foreign-company trainer and target-department IDs.** The mounted training create API writes `trainer_employee_id` and `target_dept_id` without validating that the employee and department belong to the authenticated company. These fields are scalar and have no declared Prisma relations.

## 2. Schema-led candidate discovery

The operational schema contains 82 models. A simple scan for scalar fields ending in `_id`/ `Id` that are not listed as fields in a local Prisma `@relation(fields: [...])` declaration produced 29 candidate models:

- `departments`: `head_id`
- `employees`: `central_kyc_id`
- `temp_auth_tokens`: `user_id`
- `employee_shifts`: `employee_id`
- `regularization_requests`: `employee_id`
- `compoff_records`: `employee_id`
- `leave_encashments`: `employee_id`, `leave_type_id`, `payslip_id`
- `payroll_bonuses`: `payroll_run_id`, `employee_id`
- `fnf_settlements`: `employee_id`, `exit_id`, `payslip_id`
- `tds_declarations`: `employee_id`
- `compliance_files`: `filing_id`
- `job_requisitions`: `department_id`, `designation_id`, `branch_id`
- `interview_feedback`: `interviewer_id`
- `performance_goals`: `employee_id`
- `appraisals`: `employee_id`
- `trainings`: `trainer_employee_id`, `target_dept_id`
- `training_nominations`: `employee_id`
- `training_attendance`: `employee_id`
- `training_feedback`: `employee_id`
- `training_certificates`: `employee_id`
- `assets`: `branch_id`
- `asset_allocations`: `employee_id`
- `expense_claims`: `employee_id`, `payslip_id`
- `notification_config`: `sms_sender_id`, `wa_phone_id`
- `backup_config`: `gdrive_folder_id`, `onedrive_tenant_id`
- `audit_logs`: `user_id`, `record_id`
- `sync_conflict_logs`: `record_id`
- `announcement_reads`: `user_id`
- `survey_responses`: `employee_id`

This list must be reviewed against actual service semantics. It is not an expected-reference manifest and must not be fed directly into migration SQL. Existing findings such as GAP-0094 (employee_shifts) and GAP-0102 (migration inventory coverage) remain separate and open.

## 3. GAP-0104 (P1) — Recruitment requisition organization references are not company-validated

**Status:** Open — mounted write path confirmed; no exploit or runtime test performed.

### Evidence

- `job_requisitions` has direct `company_id`, but `department_id`, `designation_id`, and `branch_id` are scalar columns without declared Prisma relations.
- `recruitment.routes.js` mounts POST/PUT requisition routes behind Recruitment create/edit permissions.
- `recruitment.controller.js` resolves the authenticated operational company and passes the request body to the service.
- `recruitment.service.js:createRequisition` writes caller-supplied `departmentId`, `designationId`, and `branchId` directly, without querying `departments`, `designations`, or `branches` under the same company.
- `updateRequisition` similarly accepts caller-supplied department/designation IDs without ownership validation.
- `convertToEmployee` copies the requisition's `department_id` and `designation_id` into a new `employees` row whose `company_id` is the current company. The conversion path does not revalidate those organization references.

### Impact

A caller with Recruitment create/edit permission can associate a requisition with organization rows belonging to another operational company if they know or obtain those IDs. Candidate conversion can propagate those foreign references into a new employee record. This can create inconsistent company ownership and expose foreign organization labels wherever employee/requisition views resolve those IDs.

### Required correction

- Validate every non-null department/designation/branch ID against the corresponding table with `company_id = authenticatedCompanyId`, active state and non-deleted state before create/update.
- Revalidate requisition organization references during candidate conversion before creating the employee.
- Use a transaction for employee creation, candidate stage/history update and requisition filled-count update; preserve company predicates on all writes.
- Add two-company negative tests for each organization ID and a conversion regression test proving a mismatched requisition cannot create an employee.
- Consider composite same-company database constraints where the schema design supports them; do not assume application checks alone certify migration integrity.

## 4. GAP-0105 (P2) — Training creation does not validate trainer/department ownership

**Status:** Open — mounted create path confirmed; no exploit or runtime test performed.

### Evidence

- `trainings` has direct `company_id`, but `trainer_employee_id` and `target_dept_id` are scalar fields without declared Prisma relations.
- `training.routes.js` mounts POST `/trainings` behind authentication, module enablement and `training.create` permission.
- `training.controller.js` resolves the authenticated operational company and passes the request body to `training.service.create`.
- `training.service.js:create` writes `data.trainerEmpId` and `data.targetDeptId` directly; it does not verify the trainer employee or target department belongs to the same company.
- The training detail/list payload retains these IDs; no relation-level constraint prevents mismatched ownership.

### Impact

A user with Training create permission can store a trainer employee ID or target department ID belonging to another operational company, creating cross-company references in an otherwise company-owned training record. The inspected code does not establish that the mismatch currently exposes full employee or department records, so this is classified as a data-integrity boundary gap rather than a confirmed data-disclosure event.

### Required correction

- If `trainer_employee_id` is supplied, require an active, non-deleted employee with both matching ID and authenticated company ID.
- If `target_dept_id` is supplied, require an active, non-deleted department with matching ID and company ID.
- Reject invalid, missing, or foreign IDs before creating the training.
- Add two-company tests for foreign trainer and foreign target department IDs, plus valid same-company cases.

## 5. Positive and out-of-scope observations

- Training nomination paths already validate each nominated employee against the authenticated company; preserve those checks.
- Recruitment requisition lookup and status mutations generally select the requisition by both ID and company ID before updating it; this does not validate the scalar organization references carried by that requisition.
- This batch did not certify the remaining 27 candidate models or all query paths for the two inspected modules.
- The earlier GAP-0046 employee direct-create/update parent-reference issue remains separate; GAP-0104 concerns the Recruitment requisition write and candidate-conversion path.

## 6. Evidence and scope limits

Source blob SHAs at the audited branch head:
- `backend/prisma/schema.prisma`: `39fb35175b4daa6767d1575bc6f8eef8e3449066`
- `backend/modules/recruitment/recruitment.service.js`: `434d38de4b783ec5aee21c845e5117dd1d09d3f2`
- `backend/modules/recruitment/recruitment.controller.js`: `405dd6bdac73f371e05564309d71720de2bac2f3`
- `backend/modules/recruitment/recruitment.routes.js`: `29bf8fbf994019e6dc97c68e17008d7717a7cdcd`
- `backend/modules/training/training.service.js`: `92df2cc033b0be83889ee1f4a42438599ee6ce03`
- `backend/modules/training/training.controller.js`: `c35f996c4e25fbf44cc7e4c2f327b55ce00ef815`
- `backend/modules/training/training.routes.js`: `b6cf54913ca6a7c2a4f0d095bb39e8f9185b484a`

No tests were executed. No application code, database, SQL/DDL, migration, deployment, payment, credentials, or customer data were changed. `main` was not modified. The full 82-model query-path audit, expected-reference manifest, and task-level implementation-plan verification remain In Progress.
