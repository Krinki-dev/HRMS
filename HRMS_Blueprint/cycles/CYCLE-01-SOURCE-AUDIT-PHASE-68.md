# Cycle 01 — Phase 68 source audit: expected-reference ledger (initial classification)

**Date:** 2026-11-30  
**Repository:** Krinki-dev/HRMS  
**Branch:** architecture/postgres-tenant-isolation  
**Starting HEAD:** a48983668002bbaab1aa58801bb485eab87a9870  
**Scope:** Static comparison of operational and Central Prisma models, Central SQL baseline and relevant additive migrations. This is an initial expected-reference ledger, not a complete migration-ready manifest.

## 1. Executive result

- Verified branch HEAD was identical to the Phase 67 handoff HEAD before starting.
- Enumerated the branch tree: 528 blobs, recursive tree not truncated.
- Parsed backend/prisma/schema.prisma (83 models) and backend/prisma/central.prisma (17 models); compared key declarations with backend/prisma/central_schema.sql and Central additive migrations.
- Confirmed operational company IDs and Central tenant IDs are distinct identity domains. Central central_user_index.company_id, Central backup_config.company_id, and Central tenant_db_config.company_id are foreign-keyed to tenants.id, despite the company_id column name. Treat those as Central tenant UUIDs, not operational companies.id.
- The operational schema contains numerous scalar logical references that do not have Prisma relation declarations. Some are intentionally cross-database, some are global/system IDs, some may be dormant, and some require same-company validation. Do not infer that all are defects or active relationships.
- The inventory algorithm follows real declared PostgreSQL FK edges and direct company_id roots. It cannot independently prove scalar references without FK edges or enforce same-company equality where a single-column FK only proves that a parent row exists.
- Existing GAP-0102 remains open; no new gap ID assigned. No application code, schema, SQL or migration changed.

## 2. Identity domains — mandatory ledger convention

| Identifier | Domain | Meaning / rule |
|---|---|---|
| tenants.id | Central DB | Platform tenant UUID. Used for Central tenant RLS, plans, billing, storage metadata and tenant lifecycle. |
| companies.id | Operational DB/schema | Legal/operational company UUID. Used for HR employees, branches, departments, payroll and company-owned rows. |
| users.id | Operational DB/schema | Tenant operational login user UUID. Must be joined to its operational company and, where applicable, employee. |
| employees.id | Operational DB/schema | Employee UUID. Must be validated against the authenticated operational company_id for employee-scoped operations. |
| central_kyc_records.id | Central DB | Central KYC record UUID. employee_id is an operational employee UUID and intentionally has no cross-database FK. |
| central_user_index.company_id | Central DB | Despite its name, its Prisma relation and SQL FK point to tenants.id. It is not companies.id. |
| Central backup_config.company_id, tenant_db_config.company_id | Central DB | SQL baseline FKs point to tenants.id; treat as Central tenant UUIDs until schema/API names are safely clarified. |

A Central tenant may contain more than one operational company in the approved multi-company model. A tenant UUID must never be used as a fallback operational company UUID.

## 3. Operational reference ledger — candidate classifications

The following table records scalar/reference candidates found in the operational Prisma schema. “Prisma relation” means the schema declares an ORM relation; it does not, by itself, prove same-company ownership. Where no relation is declared, the item must be reconciled against actual DDL, active code paths, migration inventory and owner-approved product scope.

| Model / field(s) | Current schema signal | Required ownership / treatment |
|---|---|---|
| branches.company_id, departments.company_id, designations.company_id, shifts.company_id, holidays.company_id | Prisma relation to operational companies.id | Direct company-owned roots; migration inventory can scope by company_id. |
| employees.company_id | Prisma relation to operational company | Direct root. |
| employees.branch_id, department_id, designation_id | Single-column Prisma relations; no composite (id, company_id) relation | Parent must belong to same operational company; GAP-0046 covers create/update validation. |
| employees.reporting_to | Self relation to employees by ID | Manager must be in same company; include deleted/inactive policy and cycles in acceptance tests. |
| departments.parent_id | Self relation by ID | Parent department must be same company; schema FK alone does not enforce matching company_id. |
| departments.head_id | Scalar only in Prisma | Confirm whether it is an employee UUID; if so validate same-company employee. Do not infer from field name alone. |
| employees.central_kyc_id | Scalar operational field, Central KYC relationship is cross-database | Explicitly classify as Central KYC record UUID; validate tenant and operational employee/company binding in link/unlink flows. GAP-0109 remains open. |
| users.company_id, users.employee_id, users.role_id | Relations to company, employee and role; employee_id unique | Validate linked employee company equals user company; role may be tenant-scoped or global (roles.company_id nullable). |
| password_resets.user_id, token_blacklist.user_id | Prisma relation to operational users | Same tenant database; user lifecycle and token revocation tests. |
| temp_auth_tokens.user_id | Scalar only in Prisma | Expected operational user reference; confirm DDL and token lifecycle constraints. |
| employee_documents.employee_id, employee_bank_accounts.employee_id, employee_addresses.employee_id, employee_education.employee_id, employee_family.employee_id, employee_prev_employment.employee_id | Prisma employee relations | Dependent rows inherit company through employee; service reads/writes must bind parent employee to authenticated company. |
| employee_shifts.employee_id | Scalar only; shift_id has Prisma relation | Employee and shift must both belong to same company; GAP-0094 concerns attendance shift resolution. |
| regularization_requests.employee_id, compoff_records.employee_id | Scalar only | Employee ownership and any approver/grantor IDs require explicit validation; active writer/reader status must be confirmed. |
| leave_balances.employee_id, leave_applications.employee_id | Prisma employee relation; leave_type_id relation | Leave type is company-owned; ensure employee and leave type company match. |
| leave_encashments.employee_id, leave_type_id, payslip_id | Scalar only | Validate employee, leave type and optional payslip are same-company; GAP-0107 covers missing payslip linkage for consumed encashments. |
| employee_salaries.employee_id, salary_structure_id | Prisma relations | Both employee and salary structure must be same-company; structure model is company-owned. |
| payroll_runs.company_id | Direct company root | Payroll run is scoped to operational company. |
| payslips.payroll_run_id, employee_id | Prisma relations | Must ensure referenced payroll run company equals employee company; a pair of single-column FKs does not enforce that invariant. |
| payroll_bonuses.payroll_run_id, employee_id | Scalar only | Must bind run and employee to same company; active writer/reader and DDL constraints require confirmation. |
| employee_transfers.employee_id, employee_exits.employee_id, exit_checklist_items.exit_id | Prisma relations | Dependent records inherit company through employee/exit; verify nested reads and writes. |
| fnf_settlements.employee_id, exit_id, payslip_id | Scalar only | All references must resolve to the same employee/company; module appears dormant/unwired in prior route inventory, so classify as schema candidate until active caller is established. |
| tds_declarations.employee_id | Scalar only | Employee ownership must be same-company; mounted TDS declaration route needs service-level review. |
| compliance_filings.company_id | Direct company root | Company-scoped filing. |
| compliance_files.company_id, filing_id | Scalar only; no Prisma relation | Filing must belong to same company; prior source review did not establish active compliance-file CRUD. |
| job_requisitions.company_id, department_id, designation_id, branch_id | Company root plus scalar references | Each selected department/designation/branch must belong to same company; include inactive/deleted policy. |
| job_postings.requisition_id, company_id | Prisma relation to requisition plus duplicated company scalar | Enforce posting company equals requisition company. |
| candidates.job_id, company_id | Prisma relation to job posting plus duplicated company scalar | Enforce candidate company equals job posting/requisition company. |
| candidate_stage_history.candidate_id, interviews.candidate_id, offers.candidate_id, interview_feedback.interview_id | Prisma relations | Dependent ownership inherits candidate/interview; actor/interviewer IDs still require separate validation. |
| interviews.interviewer_ids | JSON/string list, not relational | Treat as opaque ID collection until format and active usage are verified; validate every referenced user/employee/company if operational. |
| interview_feedback.interviewer_id | Scalar only | Must resolve to an authorized interviewer assigned to the same-company interview; GAP-0024 remains open. |
| performance_goals.employee_id, appraisals.employee_id | Scalar only; cycle_id has Prisma relation | Validate employee and cycle belong to same company. |
| trainings.company_id, trainer_employee_id, target_dept_id | Company root plus scalar references | Trainer employee and target department must belong to same company; GAP-0105 remains open. |
| training_nominations, training_attendance, training_feedback, training_certificates: training_id, employee_id | Training relation exists; employee field is scalar | Both training and employee must belong to same company. Prior Phase 58 found positive service checks for selected nomination/attendance/feedback paths; verify every lifecycle path separately. |
| assets.company_id, branch_id | Company root plus scalar branch reference | Branch must belong to same company; GAP-0084 remains open. |
| asset_allocations.asset_id, employee_id, allocated_by | Asset relation only; employee and actor scalar | Asset and employee same company; allocator actor must be authorized. Return/allocation ownership GAP-0027 remains open. |
| expense_claims.employee_id, payslip_id | Scalar only | Employee must belong to company; optional payslip must belong to same employee/company. GAP-0046 and GAP-0107 remain open. |
| expense_items.claim_id | Prisma relation | Item must remain within company-owned claim; approval item-to-claim membership GAP-0083 remains open. |
| automation_tasks.company_id | Direct company root | Direct scope. |
| automation_logs.task_id, automation_screenshots.task_id | Prisma relation to task | Dependent scope inherits task company; task actor and payload authorization still need review. |
| automation_credentials.company_id, automation_schedules.company_id | Scalar company references | Must be bound to operational company; confirm DB constraints and active paths. |
| notification_config, accounting_integrations, backup_config, tenant_db_config, tenant_branding: company_id | Scalar unique company ID in operational schema | Confirm actual database target and helper usage. Backup config/helper mismatches remain GAP-0050/GAP-0052/GAP-0006; scheduler lifecycle GAP-0076. |
| audit_logs.company_id, user_id, record_id | Scalar fields | company_id is ownership; user_id actor and record_id polymorphic target need explicit scope/type contract. GAP-0108 and GAP-0112 remain open. |
| sync_conflict_logs.record_id | Scalar polymorphic record ID | Requires entity type + tenant/company ownership contract before it can be migrated safely. |
| announcements.company_id, announcement_reads.announcement_id, user_id | Company scalar + announcement relation; user scalar | Reader must belong to announcement company and satisfy audience rules; read helper previously found dormant/unmounted (GAP-0085). |
| announcements.audience_ids, surveys.audience_ids | Opaque JSON/string lists | Explicitly classify encoding and every referenced user/employee/dept/role ID; never infer ownership from names or contents. |
| surveys.company_id, survey_questions.survey_id, survey_responses.survey_id, employee_id | Company root, survey relation; employee scalar | Survey and employee must share company; active route/writer status remains unconfirmed. |
| employee_onboarding_draft.company_id, employee_id | Company scalar and optional Prisma employee relation | Employee, when present, must belong to draft company. |

This table is a review ledger, not an assertion that every listed field has a live writer, a physical FK, or a confirmed product requirement. Dormant/schema-only and opaque references remain explicitly unclassified until source caller evidence and owner scope are complete.

## 4. Central reference ledger and schema alignment

| Central model / field | Observed relationship | Required treatment |
|---|---|---|
| tenant_modules.tenant_id, tenant_branch_links.tenant_id, tenant_pricing_configs.tenant_id, invoices.tenant_id, billing_events.tenant_id, company_documents.tenant_id, company_document_reviews.tenant_id, tenant_migration_jobs.tenant_id | Prisma relations to tenants.id; matching SQL FKs in inspected baseline/additive DDL | Central tenant UUID; use Central RLS and authorization independently. |
| central_user_index.company_id | Prisma relation named tenant and SQL FK to tenants.id | Misleading column name; semantically Central tenant ID. Preserve until a reviewed rename migration and all callers are prepared. |
| Central backup_config.company_id, tenant_db_config.company_id | SQL baseline FKs to tenants.id; Prisma schema has scalar field and no relation declaration | Semantically Central tenant ID; reconcile model relations and existing backup/config helper naming under GAP-0103/GAP-0050/GAP-0052/GAP-0006. |
| central_kyc_records.tenant_id | Nullable Central tenant UUID; RLS policy scopes it; no FK in inspected additive migration | Legacy null rows are intentionally retained; never backfill ownership from Aadhaar hash/task ID. |
| central_kyc_records.employee_id | Operational employee UUID; explicitly documented as cross-database with no FK | Must be validated against operational employee + company before link; GAP-0109 remains open. |
| payment_orders.tenant_id, invoice_id | SQL FKs to Central tenants and invoices; Prisma tenant/invoice scalar fields, no Prisma relation declarations | DB-level existence constraints are present in inspected DDL; service must additionally verify invoice tenant equals order tenant. |
| payment_webhook_events gateway/event IDs | Unique (gateway, gateway_event_id); no tenant relation by design | Global provider inbox; tenant identity is established through matched server-created order and verified settlement, not request-supplied tenant. |
| company_documents.tenant_id | Prisma relation and SQL FK to Central tenant | Central tenant-owned metadata. |
| company_document_reviews.document_id, tenant_id | Separate Prisma relations and separate SQL FKs; no composite FK enforces review tenant equals document tenant | Current route copies tenant_id from locked document row in one platform-admin transaction. Keep as explicit invariant; add DB-level composite protection only after reviewed migration/unique-key design. |
| Central document reviewer_id, uploaded_by | UUID scalar actor references; no declared user relation in Central Prisma | Define stable Central actor identity contract; do not assume operational user UUID is interchangeable with Central user identity. |
| tenant_migration_jobs.tenant_id | Prisma relation and SQL FK; immutable audit rows; actor currently requested_by_email | Stable actor UUID/principal remains owner decision; do not invent identity schema. |

## 5. Important schema/migration observations

1. **KYC uniqueness is intentionally migration-dependent.** backend/prisma/central_schema.sql baseline still declares central_kyc_records.aadhaar_hash globally UNIQUE. 20261125_central_kyc_tenant_isolation.sql drops the old global unique constraint and creates (tenant_id, aadhaar_hash) uniqueness. backend/prisma/central.prisma models the composite unique. The final Central schema is therefore the baseline plus the ordered tenant-isolation migration; running only the old baseline does not match the Prisma model.
2. **Central payment order relations differ between Prisma and SQL.** The inspected SQL DDL declares FKs from payment_orders.tenant_id to tenants.id and invoice_id to invoices.id; Prisma represents both as scalar fields without relation properties. This is not by itself a missing database FK, but Prisma navigation/relational validation does not model the same graph. Retain in schema alignment checklist.
3. **Single-column FK is not same-company integrity.** Operational employee branch/department/designation, payslip employee/payroll run, requisition/job/candidate, and Central document review tenant/document pairs need equality checks across their ownership roots. A row existing is not proof it belongs to the same company/tenant.
4. **The operational Prisma schema is not accompanied by a conventional checked-in backend/prisma/migrations history in the enumerated tree.** The repo instead contains selected standalone SQL scripts. The exact authoritative provisioning sequence and drift-control policy must be established before migration execution or claiming schema reproducibility.
5. The read-only tenant migration inventory classifies direct rows by company_id and indirect rows through declared FK edges. Scalar references, JSON/string ID collections, polymorphic record IDs and cross-database links require the explicit expected-reference manifest and dedicated validation; otherwise copyAllowed must remain false.

## 6. Existing risks and owner decisions

- **GAP-0102 P2 remains Open:** expected-reference manifest and scalar logical-reference migration checks are incomplete.
- **GAP-0046 P1 remains Open:** employee organization references need same-company validation.
- **GAP-0103 P2 remains Open:** Central tenant vs operational company identity is conflated in tenant notification/config paths.
- **GAP-0105 P2 remains Open:** training trainer/department references need same-company validation.
- **GAP-0107 P2 remains Open:** consumed leave encashment linkage to payslip is missing.
- **GAP-0109 P1 remains Open:** KYC employee link lacks operational company validation.
- **GAP-0024 P1, GAP-0027 P1, GAP-0083 P1, GAP-0084 P2, GAP-0094 P1, GAP-0108 P1, GAP-0112 P2 and GAP-0113 P1** remain open as previously recorded.
- Owner decisions still required: GST public-access contract; stable Central actor identity for document/migration audit; classification of schema-only modules (FnF, surveys, comp-off, training certificates, compliance files); product requirements for expense reimbursement and offline/hybrid synchronization.
- No existing risk was closed and no new numbered risk assigned in Phase 68.

## 7. Verification and safety

- Starting branch HEAD verified identical to a48983668002bbaab1aa58801bb485eab87a9870.
- Recursive tree: 528 blobs, not truncated.
- Read operational and Central Prisma schemas, Central SQL baseline, KYC tenant-isolation migration, Central platform schema upgrade, tenant migration inventory implementation, and paid-tenant migration inventory.
- Static source/schema comparison only. No Prisma validation, schema diff, database catalog query, tests, CI, tenant inventory run, or runtime verification.
- No app source, schema, SQL or migration changed. No DB access, migrations, backups, deployment, payment/provider calls, credentials or destructive operations. main untouched.
- Next: complete source-side writer/reader reconciliation for candidate scalar refs; compare all SQL DDL and migration scripts with both Prisma schemas; then reconcile datasource lifecycle and finalize a migration-ready expected-reference manifest with explicit approved exemptions. Application implementation remains blocked pending completion and independent verification of the audit and roadmap.


---

## Erratum — Phase 76 operational Prisma model count correction (2026-11-30)

The Phase 68 executive result stated that `backend/prisma/schema.prisma` contained 83 models. That count was incorrect. A declaration-level recount of the current file finds **82 model declarations**. The previous line-based count also matched the scalar field `model` inside `model assets`, producing 83 matches. Central Prisma remains 17 model declarations. Phase 70's count of 82 operational models is correct. This is a documentation/count correction only; no schema file was changed.
