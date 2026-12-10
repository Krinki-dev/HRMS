# Cycle 01 — Phase 85 complete Prisma reference-field inventory

**Date:** 2026-11-30  
**Repository:** `Krinki-dev/HRMS`  
**Working branch:** `architecture/postgres-tenant-isolation`  
**Scope:** Deterministically enumerate Prisma model relation fields, relation targets, FK field/reference pairs and declared referential actions, plus ID-like scalar fields without relation declarations across both current Prisma schemas. Static schema parsing only.

## 1. Result

- Operational schema: **82 model declarations**; 44 models have declared relation fields; 76 models have ID-like scalar candidates without a matching relation field.
- Central schema: **17 model declarations**; 9 models have declared relation fields; 14 models have ID-like scalar candidates without a matching relation field.
- The full field inventory is appended to `38_EXPECTED_REFERENCE_MANIFEST_DRAFT.md`.
- This is a schema declaration inventory, not proof of physical PostgreSQL constraints, deployed schema state, same-company ownership or active route use.
- The schema files were parsed as text; Prisma validate/generate and database catalog inspection were not run.

## 2. Identity-domain cautions

- Operational `companies.id` and Central `tenants.id` are separate UUID domains.
- Central `central_user_index.company_id` is declared as a relation to `tenants.id`; despite the field name it is not an operational `companies.id`.
- Central `central_kyc_records.employee_id` refers to an operational employee identifier across databases and has no cross-database Prisma relation.
- ID-like fields such as `reviewer_id`, `gateway_order_id`, `object_key`, `folder_id` and external-provider IDs are candidates requiring classification, not automatically relational FKs.
- A Prisma relation on a single parent ID does not prove the parent belongs to the same operational company or Central tenant. Composite ownership constraints and application validation must be separately evidenced.

## 3. Key observations for later reconciliation

- Several models have declared relations to Employee/Company-owned parents but do not encode same-company equality in the relation itself; GAP-0046 remains open.
- Multiple models contain ID-like scalar fields with no declared Prisma relation, including employee-shift employee_id, performance employee_id, training employee_id/trainer_employee_id/target_dept_id, asset branch_id/asset allocation employee_id, leave-encashment employee/type/payslip references, payroll bonus employee/run references, compliance file filing_id, and various actor/external IDs.
- Central models contain both true tenant relations and ID-like fields that are not tenant foreign keys. In particular, do not treat Central company_id names as operational company IDs without inspecting their declared relation and migration.
- Physical DDL, constraint validation state, migration order and deployed schema parity remain blocked by GAP-0003 P0 for the operational database and require catalog evidence in disposable PostgreSQL.

## 4. Safety

- No app source, test, Prisma schema, SQL or migration file changed.
- No Prisma validation/generation, SQL parsing/execution, database/catalog query, migration, backup/restore, deployment, provider/payment, credential or destructive operation was performed.
- Documentation-only checkpoint; `main` untouched; `copyAllowed=false`.

## 5. Complete schema field inventory

### Operational schema (82 models)

| Model | Declared Prisma relation fields (relation target, FK columns, actions) | ID-like scalar candidates without a relation field |
|---|---|---|
| `branches` | `company→companies (company_id→id; delete=Restrict; update=Cascade)` | `company_id` |
| `departments` | `company→companies (company_id→id; delete=Restrict; update=Cascade)`; `parent→departments (parent_id→id; delete=Restrict; update=Cascade)`; `children→departments (implicit→implicit; delete=default; update=default)` | `company_id`, `parent_id?`, `head_id?` |
| `designations` | `company→companies (company_id→id; delete=Restrict; update=Cascade)` | `company_id` |
| `employees` | `company→companies (company_id→id; delete=Restrict; update=Cascade)`; `branch→branches (branch_id→id; delete=Restrict; update=Cascade)`; `department→departments (department_id→id; delete=Restrict; update=Cascade)`; `designation→designations (designation_id→id; delete=Restrict; update=Cascade)`; `manager→employees (reporting_to→id; delete=Restrict; update=Cascade)`; `direct_reports→employees (implicit→implicit; delete=default; update=default)` | `company_id`, `branch_id?`, `department_id?`, `designation_id?`, `central_kyc_id?` |
| `employee_documents` | `employee→employees (employee_id→id; delete=Restrict; update=Cascade)` | `employee_id` |
| `employee_bank_accounts` | `employee→employees (employee_id→id; delete=Restrict; update=Cascade)` | `employee_id` |
| `users` | `company→companies (company_id→id; delete=Restrict; update=Cascade)`; `employee→employees (employee_id→id; delete=Restrict; update=Cascade)`; `role→roles (role_id→id; delete=Restrict; update=Cascade)` | `company_id`, `employee_id?`, `role_id` |
| `roles` | — | `company_id?` |
| `password_resets` | `user→users (user_id→id; delete=Restrict; update=Cascade)` | `user_id` |
| `token_blacklist` | `user→users (user_id→id; delete=Restrict; update=Cascade)` | `user_id` |
| `temp_auth_tokens` | — | `user_id` |
| `shifts` | `company→companies (company_id→id; delete=Restrict; update=Cascade)` | `company_id` |
| `employee_shifts` | `shift→shifts (shift_id→id; delete=Restrict; update=Cascade)` | `employee_id`, `shift_id` |
| `holidays` | `company→companies (company_id→id; delete=Restrict; update=Cascade)` | `company_id` |
| `attendance` | `employee→employees (employee_id→id; delete=Restrict; update=Cascade)` | `employee_id` |
| `regularization_requests` | — | `employee_id` |
| `compoff_records` | — | `employee_id` |
| `leave_types` | — | `company_id` |
| `leave_balances` | `employee→employees (employee_id→id; delete=Restrict; update=Cascade)`; `leave_type→leave_types (leave_type_id→id; delete=Restrict; update=Cascade)` | `employee_id`, `leave_type_id` |
| `leave_applications` | `employee→employees (employee_id→id; delete=Restrict; update=Cascade)`; `leave_type→leave_types (leave_type_id→id; delete=Restrict; update=Cascade)` | `employee_id`, `leave_type_id` |
| `leave_encashments` | — | `employee_id`, `leave_type_id`, `payslip_id?` |
| `salary_structures` | — | `company_id` |
| `employee_salaries` | `employee→employees (employee_id→id; delete=Restrict; update=Cascade)`; `salary_structure→salary_structures (salary_structure_id→id; delete=Restrict; update=Cascade)` | `employee_id`, `salary_structure_id` |
| `payroll_runs` | — | `company_id` |
| `payslips` | `payroll_run→payroll_runs (payroll_run_id→id; delete=Restrict; update=Cascade)`; `employee→employees (employee_id→id; delete=Restrict; update=Cascade)` | `payroll_run_id`, `employee_id` |
| `payroll_bonuses` | — | `payroll_run_id`, `employee_id` |
| `employee_transfers` | `employee→employees (employee_id→id; delete=Restrict; update=Cascade)` | `employee_id` |
| `employee_exits` | `employee→employees (employee_id→id; delete=Restrict; update=Cascade)` | `employee_id` |
| `exit_checklist_items` | `exit→employee_exits (exit_id→id; delete=Restrict; update=Cascade)` | `exit_id` |
| `fnf_settlements` | — | `employee_id`, `exit_id`, `payslip_id?` |
| `tds_declarations` | — | `employee_id` |
| `compliance_filings` | — | `company_id` |
| `compliance_files` | — | `company_id`, `filing_id?` |
| `job_requisitions` | — | `company_id`, `department_id?`, `designation_id?`, `branch_id?` |
| `job_postings` | `requisition→job_requisitions (requisition_id→id; delete=Restrict; update=Cascade)` | `requisition_id`, `company_id` |
| `candidates` | `job→job_postings (job_id→id; delete=Restrict; update=Cascade)` | `company_id`, `job_id` |
| `candidate_stage_history` | `candidate→candidates (candidate_id→id; delete=Restrict; update=Cascade)` | `candidate_id` |
| `interviews` | `candidate→candidates (candidate_id→id; delete=Restrict; update=Cascade)` | `candidate_id` |
| `interview_feedback` | `interview→interviews (interview_id→id; delete=Restrict; update=Cascade)` | `interview_id`, `interviewer_id` |
| `offers` | `candidate→candidates (candidate_id→id; delete=Restrict; update=Cascade)` | `candidate_id` |
| `appraisal_cycles` | — | `company_id` |
| `performance_goals` | `cycle→appraisal_cycles (cycle_id→id; delete=Restrict; update=Cascade)` | `employee_id`, `cycle_id` |
| `appraisals` | `cycle→appraisal_cycles (cycle_id→id; delete=Restrict; update=Cascade)` | `employee_id`, `cycle_id` |
| `trainings` | — | `company_id`, `trainer_employee_id?`, `target_dept_id?` |
| `training_nominations` | `training→trainings (training_id→id; delete=Restrict; update=Cascade)` | `training_id`, `employee_id` |
| `training_attendance` | `training→trainings (training_id→id; delete=Restrict; update=Cascade)` | `training_id`, `employee_id` |
| `training_feedback` | `training→trainings (training_id→id; delete=Restrict; update=Cascade)` | `training_id`, `employee_id` |
| `training_certificates` | `training→trainings (training_id→id; delete=Restrict; update=Cascade)` | `training_id`, `employee_id` |
| `assets` | — | `company_id`, `branch_id?` |
| `asset_allocations` | `asset→assets (asset_id→id; delete=Restrict; update=Cascade)` | `asset_id`, `employee_id` |
| `expense_claims` | — | `employee_id`, `payslip_id?` |
| `expense_items` | `claim→expense_claims (claim_id→id; delete=Restrict; update=Cascade)` | `claim_id` |
| `expense_policies` | — | `company_id` |
| `automation_tasks` | — | `company_id` |
| `automation_logs` | `task→automation_tasks (task_id→id; delete=Restrict; update=Cascade)` | `task_id` |
| `automation_screenshots` | `task→automation_tasks (task_id→id; delete=Restrict; update=Cascade)` | `task_id` |
| `automation_credentials` | — | `company_id` |
| `automation_schedules` | — | `company_id` |
| `notification_config` | — | `company_id`, `sms_sender_id?`, `wa_phone_id?` |
| `accounting_integrations` | — | `company_id` |
| `backup_config` | — | `company_id`, `gdrive_folder_id?`, `onedrive_tenant_id?` |
| `tenant_db_config` | — | `company_id` |
| `tenant_branding` | — | `company_id` |
| `audit_logs` | — | `company_id?`, `user_id?`, `record_id?` |
| `sync_conflict_logs` | — | `record_id` |
| `temp_exports` | — | `company_id` |
| `announcements` | — | `company_id` |
| `announcement_reads` | `announcement→announcements (announcement_id→id; delete=Restrict; update=Cascade)` | `announcement_id`, `user_id` |
| `surveys` | — | `company_id` |
| `survey_questions` | `survey→surveys (survey_id→id; delete=Restrict; update=Cascade)` | `survey_id` |
| `survey_responses` | `survey→surveys (survey_id→id; delete=Restrict; update=Cascade)` | `survey_id`, `employee_id?` |
| `employee_addresses` | `employee→employees (employee_id→id; delete=Restrict; update=Cascade)` | `employee_id` |
| `employee_education` | `employee→employees (employee_id→id; delete=Restrict; update=Cascade)` | `employee_id` |
| `employee_family` | `employee→employees (employee_id→id; delete=Restrict; update=Cascade)` | `employee_id` |
| `employee_prev_employment` | `employee→employees (employee_id→id; delete=Restrict; update=Cascade)` | `employee_id` |
| `employee_onboarding_draft` | `employee→employees (employee_id→id; delete=Restrict; update=Cascade)` | `company_id`, `employee_id?` |

### Central schema (17 models)

| Model | Declared Prisma relation fields (relation target, FK columns, actions) | ID-like scalar candidates without a relation field |
|---|---|---|
| `backup_config` | — | `company_id`, `gdrive_folder_id?`, `onedrive_tenant_id?` |
| `tenant_db_config` | — | `company_id` |
| `tenant_modules` | `tenant→tenants (tenant_id→id; delete=Cascade; update=default)` | `tenant_id` |
| `central_user_index` | `tenant→tenants (company_id→id; delete=Cascade; update=default)` | `company_id`, `user_id?` |
| `tenant_branch_links` | `tenant→tenants (tenant_id→id; delete=Cascade; update=default)` | `tenant_id` |
| `central_kyc_records` | — | `tenant_id?`, `employee_id?`, `task_id?` |
| `tenant_pricing_configs` | `tenant→tenants (tenant_id→id; delete=Cascade; update=default)` | `tenant_id` |
| `invoices` | `tenant→tenants (tenant_id→id; delete=Cascade; update=default)` | `tenant_id`, `payment_id?` |
| `payment_orders` | — | `tenant_id`, `invoice_id?`, `gateway_order_id`, `gateway_payment_id?` |
| `payment_webhook_events` | — | `gateway_event_id` |
| `billing_events` | `tenant→tenants (tenant_id→id; delete=SetNull; update=default)` | `tenant_id?`, `reference_id?` |
| `company_documents` | `tenant→tenants (tenant_id→id; delete=Cascade; update=default)` | `tenant_id`, `object_key`, `reviewer_id?` |
| `company_document_reviews` | `document→company_documents (document_id→id; delete=Cascade; update=default)`; `tenant→tenants (tenant_id→id; delete=Cascade; update=default)` | `document_id`, `tenant_id`, `reviewer_id?` |
| `tenant_migration_jobs` | `tenant→tenants (tenant_id→id; delete=Cascade; update=default)` | `tenant_id` |


**Next:** Reconcile each ID-like scalar candidate against mounted routes/services/workers and physical migration DDL; classify as same-company FK, cross-database reference, actor/external key, dormant field or unresolved reference. Do not authorize data copy until that ledger and the PostgreSQL baseline are verified.
