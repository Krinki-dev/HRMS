# Expected Reference Manifest — Draft / Not Migration Ready

**Last reconciled:** 2026-12-21  
**Repository:** Krinki-dev/HRMS  
**Working branch:** `fix/gap-batch-0094-0112-2026-12-21` (PR #33)  
**Status:** DRAFT — static source ledger only; not an authorization to migrate or copy data  
**Baseline report:** `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-68.md`  
**Coverage deltas:** Phases 69–75, Phase 143, and Batch 31 / current-schema reconciliation  
**Current safety state:** `inventoryOnly = true`; `copyAllowed = false`

## 1. Purpose and hard safety rules

This document consolidates the initial Phase 68 expected-reference ledger with active writer/reader evidence found in Phases 69–75. It is deliberately a draft because several fields remain unclassified, dormant callers have not been established, some DDL is migration-dependent, and no live PostgreSQL catalog was inspected.

Mandatory identity rules:

- Central `tenants.id` is a Central database tenant UUID.
- Operational `companies.id` is a tenant-database company UUID.
- They are different identity domains and must never be substituted for one another.
- Every same-company logical reference must be validated against the authenticated operational `company_id`; a single-column FK proves only parent existence.
- Cross-database references (for example Central KYC to operational employees) have no physical FK and require explicit two-sided identity checks.
- JSON/string ID collections, polymorphic IDs and actor references are not automatically safe because a field is called `id`, `user_id` or `company_id`.
- Dormant/schema-only references remain distinct from active route/service paths. Do not invent product behavior.
- **Do not enable tenant copy or migration.** The inventory implementation always returns `copyAllowed: false`; this manifest is not complete or approved.

## 2. Schema inventory count correction

The Phase 68/70 historical snapshot contained **82 Operational model declarations**; its 83 count was an overcount caused by matching the scalar field named `model` inside `assets`. The current working-branch backend/prisma/schema.prisma contains **87 model declarations**. Phase 143 reconciles the five later additions: employee_leave_locks, payroll_publication_deliveries, candidate_onboarding_invites, candidate_onboarding_consents, and candidate_documents. The Central schema's historical inventory contains 17 model declarations. Do not use the old 82 count as the current Operational baseline.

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
| announcements.company_id, announcement_reads.announcement_id, user_id | Company scalar + announcement relation; user scalar | Reader must belong to announcement company and satisfy audience rules; read helper previously found dormant/unmounted (GAP-0085); communication/survey feature wiring remains open (GAP-0093). |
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



## 3. Active writer/reader evidence added in Phases 69–75

| Model / field(s) | Active path evidence | Classification / current blocker |
|---|---|---|
| employee_addresses.employee_id | Mounted Employee nested address list/upsert/copy-local routes; controller accepts employee UUID from path; service reads/writes by employee_id only | Dependent employee child; parent must be validated against authenticated company — GAP-0082 |
| employee_education.employee_id | Mounted nested list/create/update/delete/bulk routes; service filters by employee_id only | Dependent employee child; cross-company read/write risk — GAP-0082 |
| employee_family.employee_id | Mounted nested list/create/update/delete/bulk/nominee-check routes; service filters by employee_id only | Sensitive dependent employee child; cross-company read/write risk — GAP-0082 |
| employee_prev_employment.employee_id | Mounted nested list/create/update/delete/bulk routes; service filters by employee_id only | Dependent employee child; cross-company read/write risk — GAP-0082 |
| employee_onboarding_draft.employee_id | Mounted save-step accepts request-body employeeId; service scopes draft by company but writes employee_id without employee company check | Direct company-owned draft with optional same-company employee reference; GAP-0118 |
| expense_claims.employee_id | Mounted createClaim writes authenticated token employeeId; service does not receive companyId or validate employee ownership | Active employee reference; GAP-0046 |
| expense_items.claim_id | Nested claim create/approval/delete; approval accepts caller itemId list | Child must belong to the claim being approved; GAP-0083 |
| employee_salaries.employee_id + salary_structure_id | Active Payroll salary read/write; employee checked by company, supplied structure ID not checked by company | Both parents must belong to same company; GAP-0081/GAP-0046/GAP-0102 |
| payroll_bonuses.payroll_run_id + employee_id | Active bonus add/remove/process; add/remove validate both domains, process reader selects by run ID only | Run and employee must belong to same company; GAP-0102 |
| payslips.payroll_run_id + employee_id | Active Payroll and Compliance readers/writers; several queries start from scoped run but rely on child linkage | Run and employee must belong to same company; GAP-0086/GAP-0046/GAP-0102 |
| leave_encashments.employee_id + leave_type_id + payslip_id | Active payroll consumption path | Validate employee/leave type company; consumed record still lacks generated payslip link — GAP-0107 |
| job_requisitions.department_id + designation_id + branch_id | Mounted Recruitment create/update copies request references; conversion propagates department/designation to employee | Same-company parent validation missing — GAP-0104/GAP-0102 |
| interviews.interviewer_ids / interview_feedback.interviewer_id | Mounted scheduling accepts opaque interviewer ID list; feedback service does not prove assignment or company | Actor collection and interviewer ownership require validation — GAP-0024 |
| interviews / offers service handlers | Mounted controller omits req.db for six service calls requiring db first | Static argument mismatch; also requires candidate/company scope after wiring — GAP-0114 |
| trainings.trainer_employee_id + target_dept_id | Mounted Training create copies request fields | Same-company trainer/department validation missing — GAP-0105 |
| assets.branch_id | Mounted Asset create copies request branch ID | Same-company active branch validation missing — GAP-0084 |
| asset_allocations.asset_id + employee_id | Allocate validates both; return scopes asset but not active allocation employee company | Return path must independently validate allocation employee — GAP-0027 |
| employee_shifts.employee_id + shift_id | Attendance check-in/check-out resolve assignment by employee and effective dates, then consume included shift | Explicit shift.company_id predicate required — GAP-0094 |
| audit_logs.meta | Attendance bulkMark attempts to write nonexistent Prisma field and swallows error | Invalid audit writer; use actual old_values/new_values contract — GAP-0112 |
| tenant_migration_jobs trigger DDL | Dedicated Central migration and fresh-install Central SQL contain malformed lone-dollar PL/pgSQL body delimiter | SQL artifact blocker; fix and clean-PostgreSQL test — GAP-0115 |
| tenant Prisma client cache | Request middleware caches client per full URL with no bound/eviction/shutdown cleanup | Connection lifecycle/capacity risk — GAP-0116 |
| KYC queue datasource | KYC routes read private Prisma _datasources URL and fallback to global env URL; worker creates another/default client | Must pass explicit resolved tenant datasource descriptor — GAP-0113 |

## 4. Active route, dormant and owner-decision classifications

| Reference family | Current status | Treatment |
|---|---|---|
| Employee nested address/education/family/previous employment | Active mounted routes | GAP-0082; block implementation until parent company checks and negative tests exist |
| Employee onboarding draft employee_id | Active mounted save-step writer | GAP-0118; block migration copy until employee company check exists |
| Employee update requests | Active mounted routes; target employee and audit log company-scoped | Positive sample; retain transaction/concurrency tests |
| TDS declarations | Active self-service; employeeId comes from JWT; service does not re-check employee company | Depends on users.employee_id/company_id integrity — GAP-0046 |
| Notification event recipients | Active internal event-notifier; user/employee lookups company-scoped and WebSocket validates tenant/company | Positive sample; preserve identity checks |
| Legacy notification feed / announcement read controller | Not mounted in standard server route tree | Dormant/opaque; do not treat as active public endpoint until wired |
| Employee exit / FnF | Service file exists; no mounted caller established in inspected Employee route/controller | Dormant/schema-only pending caller evidence |
| Compliance file CRUD | No active mounted route established | Dormant/schema-only pending caller evidence |
| Surveys and audience lists | No active mounted route established | Dormant/opaque JSON IDs pending product and caller confirmation |
| Central reviewer/uploader and migration-job actors | UUID/email actor fields lack one stable cross-domain actor contract | Owner decision required; do not invent actor UUID schema |
| GST public access and anonymous tenant attribution | Public GST route contract requires owner decision | Keep public/authenticated behavior explicit; do not infer from current route state |

## 5. Migration inventory capability and limitations

Source review of `backend/modules/platform/tenantMigrationInventory.js` and its tests confirms:

- Inventory is read-only and returns `inventoryOnly: true` and `copyAllowed: false` unconditionally.
- Direct ownership is inferred from a table's `company_id` column; dependent ownership is inferred only through validated PostgreSQL FK paths.
- Ambiguous and unclassified tables block readiness.
- Dependent counts report orphan and nullable-reference rows.
- Cross-tenant FK checks compare direct company-owned child and parent tables when both expose company_id (or parent is companies).
- Unvalidated FKs and cross-schema FKs block readiness.
- The inventory does not consume this manifest as an executable allowlist.
- Scalar references without physical FKs, JSON/string ID collections, polymorphic record IDs and cross-database links cannot be proven by the FK graph alone.
- A single-column FK does not prove same-company equality for two valid parent rows.
- Schema version, extension, index, unique-key and checksum comparison is not yet a complete source-to-destination gate.
- The PostgreSQL integration test is conditional on `TENANT_MIGRATION_TEST_DATABASE_URL`; no test or CI execution was performed in this audit.

Therefore this manifest must be used as a manual review/acceptance checklist until a reviewed implementation enforces it. No copy or provisioning operation is authorized.

## 6. Required manifest fields before approval

Every reference must ultimately record:

1. Model and field(s).
2. Identity domain: Central tenant, operational company, employee, user/actor, global/system, cross-database or opaque collection.
3. Physical SQL FK: constraint name, child/parent columns, validation state, deferrability and delete/update action.
4. Prisma relation: present/absent and whether single-column or composite.
5. Active writers and readers: route, controller, service, worker, cron, queue and direct script.
6. Company/tenant ownership predicate on every read/write path.
7. Actor authorization and target ownership rule.
8. Data lifecycle: active, deprecated, dormant, schema-only, opaque or owner decision required.
9. Inventory treatment: direct, dependent, ambiguous, unclassified, cross-schema or cross-database.
10. Migration blocker and required negative/positive acceptance tests.
11. Owner-approved exemption, if any, with rationale and expiry/review point.
12. Copy decision. Default remains `false`.

## 7. Approval gate

This draft is **not migration-ready**. Before any implementation/copy:
- complete source writer/reader coverage for every operational and Central model;
- compare all physical SQL DDL against both Prisma schemas and every ordered migration;
- resolve all active cross-company references and all new gaps;
- obtain owner decisions for ambiguous/dormant/cross-database actor and reference semantics;
- correct GAP-0115 SQL syntax and validate in disposable PostgreSQL;
- implement GAP-0113 explicit worker datasource propagation and GAP-0116 bounded Prisma client lifecycle;
- implement GAP-0082 and GAP-0118 same-company employee checks;
- prove source/destination schema version, constraints, checksums, row counts, FK validity and backup/restore;
- independently review the final roadmap and acceptance suite.

**Until every gate is met: `copyAllowed: false`; no application implementation, migration, production DB write or deployment.**


## 8. Duplicate and overlap dispositions — Phase 77

- GAP-0117 is **Superseded** as a duplicate of canonical GAP-0082. The Phase 72 report is retained as supplemental evidence only.
- GAP-0041 is a duplicate of canonical GAP-0003 and is marked Superseded in the master risk register.
- GAP-0030 is Superseded / Not a defect under the approved architecture (operational business tables use tenant DB/schema routing and company_id filters; Central RLS is separate).
- GAP-0033 is Superseded at source level because matching company-document routes now exist; runtime storage/review verification remains separate.
- GAP-0053 is consolidated under GAP-0035; GAP-0054 under GAP-0034; GAP-0059 is the residual of GAP-0032. GAP-0052 expands the GAP-0006 backup/restore scope.
- GAP-0104 (Recruitment requisition writer validation) is distinct from GAP-0102 (manifest completeness); both remain open.
- GAP-0081 (Payroll salary-structure company validation) is distinct from GAP-0046's broader integrity umbrella; both remain open.
- GAP-0086 (Reports/Compliance payslip read scope) is distinct from GAP-0102's manifest completeness; both remain open.
- GAP-0093 (communication/survey feature wiring) is distinct from GAP-0085 (dormant announcement-read helper); both remain open/dormant as classified.


## 9. Phase 78 inventory diagnostic delta

| Diagnostic | Active source/test evidence | Classification / blocker |
|---|---|---|
| dependent inventory orphan_rows vs nullable_reference_rows | `buildDependentInventoryQuery()` counts joined root key NULL as orphan while separately counting child FK NULL; integration fixture expects both for the same nullable attendance row | Diagnostic categories overlap; correct orphan predicate and disjoint tests — GAP-0119 |

- A NULL child FK is counted as both orphan and nullable in the current implementation/test fixture. Orphan should represent a non-NULL reference whose parent/root cannot be resolved; nullable references remain a separate category with an explicit blocker policy.
- GAP-0119 is an inventory diagnostic precision issue. Inventory remains fail-closed and `copyAllowed: false`; no copy capability is enabled.


---

## Phase 79 — Central reference reconciliation tranche (2026-11-30)

This tranche is static evidence only; it does not convert this draft into a copy allowlist.

| Reference | Physical DDL | Prisma | Required treatment / acceptance |
|---|---|---|---|
| `central_user_index.company_id` | FK to Central `tenants.id`, CASCADE | Relation to tenants | Despite the column name, this is a Central tenant UUID; login lookup must map it separately to operational company identity. |
| `backup_config.company_id`, `tenant_db_config.company_id` | FKs to Central `tenants.id`, CASCADE | Scalar only | Central tenant UUID; keep distinct from operational `companies.id`; verify RLS and helper callers. |
| `tenant_modules.tenant_id`, `tenant_branch_links.tenant_id`, `tenant_pricing_configs.tenant_id`, `invoices.tenant_id` | FKs to Central `tenants.id`, CASCADE | Relations to tenants | Tenant-owned Central rows; require positive and cross-tenant negative tests. |
| `payment_orders.tenant_id`, `invoice_id` | FKs to tenants and invoices, both RESTRICT | Scalar only | SQL proves existence, not invoice/order tenant equality; verify writer derives tenant from trusted order context and add cross-tenant invoice/order negative test. |
| `payment_webhook_events` | No tenant FK; unique gateway/event ID | No tenant relation | Global provider inbox; tenant binding must come from a matched server-created order and verified settlement. |
| `billing_events.tenant_id` | Nullable FK to tenants, SET NULL | Optional relation | NULL/global rows remain platform-only under RLS; test tenant vs platform-admin visibility. |
| `company_documents.tenant_id` | FK to tenants, CASCADE | Relation | Central metadata only; object storage authorization is a separate boundary. |
| `company_document_reviews.document_id`, `tenant_id` | Separate FKs to documents and tenants, both CASCADE | Two separate relations | No composite FK enforces tenant/document equality. Current writer's locked-document tenant propagation is an application invariant; add negative mismatch test. |
| `tenant_migration_jobs.tenant_id` | FK to tenants, CASCADE | Relation | Platform-admin-only RLS and immutable audit behavior require PostgreSQL verification after GAP-0115 correction. |
| `central_kyc_records.tenant_id` | Nullable column added by KYC isolation migration; no FK | Scalar only | Preserve legacy NULL; never infer ownership from Aadhaar hash/task ID. |
| `central_kyc_records.employee_id` | No FK by design | Scalar only | Cross-database operational employee UUID; link/unlink must validate tenant + operational company + employee binding. |

**Install/upgrade order recorded for roadmap:** Central bootstrap; existing-install platform upgrade (requires tenants + invoices); KYC tenant isolation; migration-job table; provisioning lease metadata; Central RLS completion last, after verified backup, role ownership/BYPASSRLS review and legacy direct-DB-config path review. The fresh bootstrap and existing-install additive chain are not interchangeable and need one checksummed migration manifest.

**Operational blocker:** 82 operational Prisma models still cannot be fully reconciled to a canonical PostgreSQL DDL baseline because the checked-in legacy operational migration history is MSSQL. GAP-0003 P0 remains a hard gate. Phase 79 is still in progress; unresolved references remain copy blockers. `copyAllowed=false`.


## Phase 81 — Central KYC RLS and active Automation reference delta

| Reference / boundary | Current source evidence | Classification / acceptance |
|---|---|---|
| KYC record CRUD via `centralDb.js` | `withTenantRLS` sets `app.current_tenant`; helper queries/writes tenant_id | Requires tenant policy to match intended tenant HR access. Fresh bootstrap currently only platform-admin policy; test actual helper in PostgreSQL. |
| KYC RLS fresh vs upgrade | KYC additive migration creates `central_kyc_records_tenant_policy`; final RLS migration does not drop it; bootstrap omits it | Policy semantics diverge by install path due permissive OR composition. GAP-0120 P1; owner decision and catalog parity gate required. |
| Automation task list/detail | Mounted root Automation router; task rows scoped by company but no HR/creator check; formatter includes resultData | GAP-0088 P1; minimize result payload and authorize role/creator. |
| Automation task cancellation | Mounted cancel update filters by task ID only | GAP-0089 P1; conditional company + actor + active-status update. |
| KYC verify-contact | Both root and nested mounted routes have auth but no HR/permission check | GAP-0090 P1; KYC permission, audit, rate limit and negative tests. |
| KYC employee link | Both handlers verify Central KYC tenant only; employee UUID is written cross-database without operational company check | GAP-0091 P1; validate employee ID + req.user.companyId + active state. |
| KYC worker datasource | Start routes use undocumented Prisma _datasources getter and global URL fallbacks; worker may instantiate default client | GAP-0113 P1; explicit resolver-bound datasource descriptor, company-bound task access, multi-tenant worker tests. |


## Phase 81 — platform identity and audit-log reference delta

| Boundary | Current source evidence | Classification / acceptance |
|---|---|---|
| Platform admin authority | `admin.routes.js::superAdmin` accepts role claim; auth signs role name; tenant role service accepts arbitrary names and permits same-company assignment | GAP-0095 P1. Central `is_platform_admin` must be sole platform authority; reserve role name and test tenant role create/rename/self-assign/re-login denial. |
| Subscription admin tenant selection | `subscription.routes.js` allows Admin and super_admin; controller uses URL tenantId as withTenantRLS context without comparing authenticated tenant | GAP-0100 P1. Tenant self-service must derive own tenant; cross-tenant admin must require Central platform-admin authority. |
| OTT tenant switch | Authenticated create trusts body userId/subdomain/accessToken; unauthenticated exchange resolves user by ID in request DB and falls back to supplied token; Map is process-local | GAP-0111 P1. Bind principal + target membership + tenant/company and use atomic distributed one-time consumption. |
| Audit log list/count | Mounted list/count query omits company_id while export includes it | GAP-0108 P1. Enforce unconditional company predicate in list/count/cursor and two-company tests. |


## Phase 81 — Employee export, branch-link and billing reference delta

| Boundary | Current source evidence | Classification / acceptance |
|---|---|---|
| Employee CSV export | `employees.routes.js` requires employees.view; controller exports personal fields | GAP-0096 P1. Require employees.export and sensitive-column policy. |
| Employee CSV serialization | CSV escape helper quotes/doubles quotes but does not neutralize formula-leading/control-prefixed values | GAP-0097 P2. Spreadsheet-safe encoding and formula injection regression tests. |
| WebSocket tickets | `wsTicket.js` module-local Map, 15s TTL; upgrade consumes local ticket | GAP-0098 P2. Shared atomic one-time store or documented single-replica affinity; cross-replica tests. |
| Public branch-link request | `platform.routes.js` accepts body targetTenantId without auth; service checks PAN equality only | GAP-0099 P2. Prove requester authority over target tenant, not only PAN match. |
| Initial paid activation expiry | `payment.controller.js` uses Date.setMonth; renewal helper clamps calendar month ends | GAP-0101 P2. Unify calendar policy and test month-end/leap-year/timezone boundaries. |
| Billing event tenant attribution | Invalid-signature logger call sites omit tenantId; helper defaults to NULL | GAP-0110 P2. Pass server-resolved tenant ID where available; keep true global events distinct. |


## 10. Phase 81 Central KYC / RLS reference delta

| Reference | Active source evidence | Classification / blocker |
|---|---|---|
| central_kyc_records.tenant_id | Central KYC lookup/create/upsert/link helpers scope by Central tenant UUID | Central tenant root; not an operational company root |
| central_kyc_records.employee_id | `linkKycToEmployee(tenantId, kycId, employeeId)` writes supplied UUID into Central record without querying operational employee | Cross-database operational employee reference; no physical FK/company proof — canonical GAP-0091 |
| central_kyc_records RLS context | SQL policy is platform-admin-only; centralDb KYC helpers use withTenantRLS (app.current_tenant only) | Policy/helper context mismatch; runtime behavior depends on restricted app role vs owner/BYPASSRLS — GAP-0047 |
| KYC record detail / duplicate check | Authenticated HR-role routes return decrypted tenant-level KYC fields; no operational company filter on central record | Company-level access policy within a multi-company Central tenant requires owner decision; track under GAP-0088/GAP-0091 |
| KYC verify-contact | Both effective route handlers lack HR role check; centralDb SELECT omits the hash fields expected by handler | Authorization/route contract defect remains; contact-match oracle is not currently substantiated — GAP-0090 |

- The Central RLS parity test checks source text in the migration and bootstrap, not live database roles or policy behavior.
- `central_kyc_records` is documented as platform-admin-only in the RLS policy. Tenant KYC helpers currently use `withTenantRLS`; this must be resolved before claiming Central RLS is effective.
- GAP-0109 is Superseded duplicate of canonical GAP-0091.


## Phase 82 — operational core references: company, employee, attendance and leave

| Reference | Prisma relation / physical proof status | Active source invariant / gap |
|---|---|---|
| `employees.company_id` | FK to companies in Prisma; PostgreSQL physical DDL remains unverified under GAP-0003 | Primary operational ownership anchor. |
| `employees.branch_id`, `department_id`, `designation_id`, `reporting_to` | Independent single-column relations; no composite company-parent constraints | Employee create/update accept IDs without same-company parent lookup; GAP-0046 P1. |
| `users.company_id`, `employee_id` | Independent company and employee relations | Require employee.company_id equals user.company_id; acceptance dependency under GAP-0046. |
| `employee_shifts.employee_id`, `shift_id` | employee_id scalar; shift_id relation only | Settings writer validates; Attendance reader does not filter shift.company_id; GAP-0094 P2. |
| `attendance.employee_id` | Employee relation; unique employee/date | Readers/writers generally scope through employee.company_id; physical PostgreSQL DDL pending GAP-0003. |
| `leave_types.company_id` | Scalar only; no Prisma Company relation | Service scopes by company; represent as logical reference and add DB baseline FK or explicit invariant. |
| `leave_balances`, `leave_applications` employee/type IDs | Independent Employee and LeaveType relations | Apply service validates both under company; no composite same-company FK; add two-company negative tests. |
| `employee_onboarding_draft.employee_id` | Optional Employee relation; draft company_id scalar | saveDraftStep writes caller employeeId without company validation; GAP-0118 P2. |

Phase 82 is static source/schema inspection. No PostgreSQL physical FK action/validation claim is made until a canonical PostgreSQL migration baseline exists (GAP-0003 P0). `copyAllowed=false`.


## Phase 82 — Payroll and Recruitment reference delta

| Reference | Current Prisma / source evidence | Classification / acceptance |
|---|---|---|
| `employee_salaries.salary_structure_id` | Independent relation to salary_structures; setEmployeeSalary validates employee but not structure company | GAP-0081 P1. Validate structure company/active state before salary history mutation. |
| `payslips.payroll_run_id` + `employee_id` | Separate FKs to run and employee; report queries often scope by run ID only | GAP-0086 P2. Add employee.company_id predicate and cross-company mismatch tests. |
| Payroll processing writes | Separate deleteMany/createMany/run update/encashment paid update | GAP-0106 P1. Atomic transaction, run lock/concurrency and fault-injection rollback. |
| Leave encashment paid state | Paid rows may retain payslip_id NULL | GAP-0107 P2. Persist exact generated payslip link and reconcile legacy rows. |
| Requisition organization refs | Body department/designation/branch IDs accepted without company lookup; conversion copies dept/designation | GAP-0104 P1. Validate all same-company parents at create/update/convert. |
| Candidate `job_id` | FK to job_postings.id only; candidate and job_posting company_id are independent; createCandidate does not validate job company | GAP-0121 P1. Validate job ID + company on write/read/convert; add two-company tests. |
| Interview detail | Service getInterview and related mutations use ID-only lookup at service boundary | GAP-0024 P1. Scope interview through candidate.company_id for all detail/mutation/feedback actions. |


## Phase 82 — Training, Assets, Expenses and Compliance reference delta

| Reference | Current source evidence | Classification / acceptance |
|---|---|---|
| `trainings.trainer_employee_id`, `target_dept_id` | create writes body IDs with authenticated company_id but no same-company lookup; Prisma scalars | GAP-0105 P2. Validate trainer employee and target department under company + active state. |
| `assets.branch_id` | create writes body branchId; Prisma has no Branch relation for assets.branch_id | GAP-0084 P2. Validate branch ID + company + active state. |
| `expense_items.itemId` during approval | Claim is company-scoped but item update filters only by item ID; no claim_id predicate | GAP-0083 P1. Prove item belongs to selected claim, transact item + claim updates, rollback tests. |
| Expense claim employee display reload | Claims are company-scoped; employee re-fetch by IDs omits company_id | GAP-0083 defense-in-depth. Add company predicate for corrupted rows. |
| Compliance/Payroll report payslips | Run scoped by company; child payslips fetched by run ID without employee company predicate | GAP-0086 P2. Add employee.company_id predicate and cross-company fixture. |


## Phase 82 — nested Employee and Performance reference delta

| Boundary | Current source evidence | Classification / acceptance |
|---|---|---|
| Employee addresses / education / family / previous employment | Mounted nested routes pass URL employee ID to controllers; controllers call child services without resolving parent employee under req.user.companyId; child queries use employee_id only | GAP-0082 P1. Central parent guard before every read/write/bulk/replace; two-company foreign-ID tests. |
| Performance goals/appraisals | Service uses requireCompanyEmployee + requireCompanyCycle; team queries scope by cycle company and filter employee display rows by company | Positive control; retain corruption fixture for independent employee/cycle references; no new gap assigned. |


## Phase 83 — Compliance and Automation reference delta

| Reference / route | Current source evidence | Classification / acceptance |
|---|---|---|
| Compliance dashboard and statutory summaries | Company-scoped payroll run, but payslip aggregate/child reads use payroll_run_id only in dashboard, PF, ESI, PT, TDS and LWF | GAP-0086 P2. Add employee.company_id + deleted_at predicate to each child query/aggregate; two-company corrupted-child tests. |
| Form 16 | Payslip query filters through employee.company_id and deleted_at | Positive control; preserve. |
| TDS declaration self-service | Controller derives employeeId from authenticated req.user.employeeId; service queries by employee_id + FY only | Dependency under GAP-0046: validate employee is active/non-deleted and company matches authenticated operational company. |
| Automation root task routes | Mounted via server.js → automation/index.js; auth only for task list/detail/input; task data includes resultData/logs/captcha | GAP-0088 P1. Apply HR/creator authorization and sensitive output minimization. |
| Automation Management task routes | Mounted at /automation/management; duplicates list/detail/input/cancel handlers with same auth gaps | GAP-0088 P1 and GAP-0089 P1 evidence expansion; apply identical centralized policy. |
| Automation cancel | Root and Management cancel both update by task ID only | GAP-0089 P1. Atomic ID + company + actor + allowed status predicate. |
| KYC worker datasource | Start routes inspect Prisma private _datasources and fall back to env URL; worker uses task-ID-only operations | GAP-0113 P1. Resolver-bound datasource descriptor and company-bound task context. |
| `compliance_files` | Prisma schema + historical flow docs; no active backend service/controller writer/reader found | Dormant/schema-only. Before activation, validate filing_id + company_id and secure object storage. |
| PT slabs / LWF rules | No company_id; global statutory reference tables | Shared reference data, not tenant-owned rows. |


## Phase 84 — Employee self-service identity binding and shift readers

| Route / reference | Current source evidence | Classification / acceptance |
|---|---|---|
| Payroll `GET /my-payslips`, `GET /my-payslips/:month/:year` | Derives employee ID from req.user.employeeId and filters payslips by employee_id only; no explicit employee.company_id lookup | GAP-0046 dependency. Verify employee exists, is active/non-deleted and company_id equals authenticated operational company before reading payslips. |
| Compliance TDS declaration GET/POST | Derives employee ID from req.user.employeeId; service queries declarations by employee_id + financial year | GAP-0046 dependency. Validate employee/company binding before read/write. |
| Attendance check-in shift lookup | Reads employee_shifts by employee/effective date and includes shift without shift.company_id | GAP-0094. Validate shift belongs to same company; corrupted-row fixture. |
| Leave working-day shift lookup | `calculateDays` reads employee_shifts by employee ID and includes shift without shift.company_id | GAP-0094. Validate shift belongs to same company; corrupted-row fixture. |
| Attendance today/check-in/check-out | Validates employee ID + authenticated company before attendance read/write | Positive control. |
| Leave apply/cancel/balance/self applications | Uses `requireCompanyEmployee` and/or employee relation company predicate; leave type is company-scoped during apply | Positive control; retain two-company negative tests and DB integrity gate. |


## Phase 85 — full Prisma declaration inventory

The following table is a deterministic text inventory of all Prisma relation fields and ID-like scalar candidates from the current operational and Central schema files. It is not proof of deployed DDL, same-company ownership or active use. The detailed full table is maintained in `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-85.md`.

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


## Phase 86 — Employee document, bank-account and Settings writer references

| Reference | Current source evidence | Classification / acceptance |
|---|---|---|
| `employee_documents.employee_id` | Mounted document list/create/delete; service validates parent employee by ID + authenticated company; delete scopes document by document ID + employee ID | Active and company-validated. Keep two-company tests; no company_id on child table. |
| `employee_bank_accounts.employee_id` | Mounted sensitive read + edit CRUD; service validates parent employee by ID + company and child by bank ID + employee ID; employee detail masks account number | Active and company-validated. Preserve sensitive permission, encryption/masking and two-company tests. |
| Employee update request | Audit log writes company_id; list/approve/reject resolve request by company; employee update uses id + company | Active and company-scoped in reviewed paths. Verify HR approval permission and payload minimization. |
| Settings branch/department/designation/holiday | Service reads/updates by id + company; create stamps company_id | Active positive writer/reader controls. |
| Settings shift assignment | Transaction validates active shift + company, active employee IDs + company, and existing assignment shift company before replacement | Positive writer control; does not replace GAP-0094 reader predicates. |
| Employee exit/FnF service | Service file exists; no mounted route/controller/import found; methods accept employee ID without company argument | Dormant/unwired. Do not expose until service contract and all child references are company-bound and authorized. |


## Phase 87 — Communication, Reports and dormant system references

| Reference / route | Current source evidence | Classification / acceptance |
|---|---|---|
| Notification config | Two mounted routers provide company-scoped config/test endpoints only | Active config feature; not announcement delivery/read API. |
| Announcement controller/service | Controller has list/unread/markRead/markAllRead/send, but no standard server mount imports it; markRead helper itself lacks company/audience check | GAP-0085 P3 dormant hazard; require company + audience + expiry validation before wiring. |
| Communication/Survey APIs | No /api/v1/communication server mount; current /announcements frontend route is placeholder; schema/docs only | GAP-0093 P2 not wired/not verified. Owner must defer/hide or approve full company/audience-scoped implementation. |
| Reports | Mounted routes only monthly attendance and payroll summary; no temp_exports workflow found | Active summaries only; do not assume scheduled/file exports. |
| `temp_exports` | Prisma + docs only; no active backend writer/reader or signed URL route found | Schema-only/dormant. Before activation, bind company + owner + object key + expiry + cleanup + audit. |
| `accounting_integrations` | Prisma + docs only; no active backend service/controller use found | Schema-only/dormant; accounting integration not verified. |
| `sync_conflict_logs` | Prisma + docs only; no active sync engine/route found | Schema-only/dormant; sync conflict workflow not verified. |
| Operational `tenant_branding` | Prisma + docs only; no active operational CRUD found; Central tenant branding fields/routes are a distinct identity domain | Schema-only/dormant; do not conflate with Central tenants. |


## Phase 88 — Leave and Attendance transaction references

| Workflow | Current write sequence | Classification / acceptance |
|---|---|---|
| Leave apply | Create leave_applications then separately update pending leave_balances | GAP-0122 P1. Single transaction; concurrent balance reservation test. |
| Leave approve | Promise.all application status + pending/used balance delta + attendance on-leave | GAP-0122 P1. Transaction + conditional pending→approved transition; fault injection/concurrency/replay tests. |
| Leave reject/cancel | Promise.all application status + balance delta | GAP-0122 P1. Transaction + conditional prior-state transition; rollback/idempotency tests. |
| Attendance regularization approve | Promise.all attendance upsert + request status update | GAP-0123 P2. Transaction + conditional pending-state transition. |
| Attendance overtime→comp-off | Update attendance OT status then separately upsert company-owned CO leave balance | GAP-0123 P2. Transaction + idempotent accrual guard. |


## Phase 89 — Authentication identity and session references

| Reference / path | Current source evidence | Classification / acceptance |
|---|---|---|
| Central platform-admin lookup | `isPlatformAdmin(userId)` and auth middleware query central_user_index by user_id only; central schema unique key is email + company_id, not global user_id | GAP-0124 P1. Bind lookup to signed centralTenantId + tenant-local user ID or global principal; duplicate UUID A/B negative tests. |
| Logout refresh blacklist | Logout inserts token hash into token_blacklist | Write exists; refresh enforcement missing. |
| Refresh token validation/rotation | Refresh verifies JWT and issues replacement; does not check blacklist or revoke/consume presented token | GAP-0125 P1. Atomic one-time rotation, replay detection, logout enforcement and fail-closed storage behavior. |
| Password reset token | Reads used=false/unexpired, updates password, then marks used in separate write | GAP-0126 P2. Conditional one-time consume + password update in one transaction; concurrent replay tests. |
| OTP identity | OTP identifier includes Central tenant + operational company + normalized email + purpose | Positive tenant-scoping control; retain tests. |


## Phase 90 — Authentication and platform identity references

| Reference / path | Current source evidence | Classification / acceptance |
|---|---|---|
| Central platform-admin identity | `auth.service.js::isPlatformAdmin` and `auth.js` middleware query Central `central_user_index` by tenant-local `user_id` only; `central.prisma` does not make `user_id` globally unique | GAP-0124 P1. Bind to signed Central tenant + tenant-local user ID or global principal; duplicate UUID A/B tests across login, OTP, refresh and middleware. |
| Platform admin route guard | `platform/admin.routes.js::superAdmin` accepts `req.user.role === 'super_admin'` as an alternative to Central platform-admin flag | GAP-0095 P1. Central flag sole authority; reserve role name and test tenant role create/rename/self-assign/re-login across platform-only routers. |
| Refresh token revocation | Logout writes `token_blacklist`; refresh does not consult it or consume old token during rotation | GAP-0125 P1. Atomic rotation/replay detection, logout enforcement and fail-closed revocation storage. |
| Password reset consumption | Reset handler reads unused token, updates password, then marks used in separate operations | GAP-0126 P2. Conditional one-time consume + password update transaction; concurrent replay and rollback tests. |
| OTP identity | Shared operational OTP identifier includes Central tenant + operational company + normalized email; send/verify use same helper | Positive control. Keep source/helper tests; execute exact-head tests and PostgreSQL/HTTP concurrency/E2E before sign-off. |
| Unused platform-admin email helper | `isPlatformAdminByEmail` queries email alone; current repository search found no caller | Unused unsafe helper; remove or require explicit Central tenant if ever activated. Not a separate reachable finding in this phase. |


## Phase 108 — Authentication session, reset and OTP lifecycle references

| Reference / path | Current source evidence | Classification / acceptance |
|---|---|---|
| Platform-admin lookup | `auth.service.js::isPlatformAdmin(userId)` and `auth.js` middleware query `central_user_index` by user_id only; signed centralTenantId is not included | GAP-0124 P1 remains Open. Duplicate operational UUID across Central tenants must not inherit another tenant's admin flag; bind composite tenant + user or global principal. |
| Refresh/logout | Logout inserts token hash but catches insert errors; refresh does not query blacklist or revoke/consume presented token; `token_blacklist.token_hash` is indexed but not unique | GAP-0125 P1 remains Open. Logout/replay/concurrent refresh must be denied with atomic token-family rotation and fail-closed revocation storage. |
| Password reset | Reset route reads unused/unexpired token, updates password, then marks used separately | GAP-0126 P2 remains Open. Conditional one-time consume and password update in one transaction; concurrent replay and rollback tests. |
| OTP verification | `verifyOtp` reads latest unexpired row, checks hash, then deletes separately; failed-attempt counter is read then set | GAP-0127 P1 new. Atomic conditional consume with exactly-one-row result; atomic attempt count; concurrent correct verification yields exactly one login session. |
| Existing focused tests | `auth-refresh-tenant-binding.test.js`, `auth-middleware.test.js`, `password-reset-workspace.test.js`, `otp-tenant-isolation.test.js` | Current coverage is partial: tenant binding, one-tenant Central lookup, reset workspace selection and OTP identifier namespacing. No refresh replay, reset concurrency, OTP concurrency or multi-tenant duplicate UUID acceptance. |


## Phase 109 — Leave and Attendance transaction references

| Workflow / path | Current source evidence | Classification / acceptance |
|---|---|---|
| Leave apply | `leave.service.js::apply` validates employee/type/overlap/balance, creates pending application, then separately calls `_updateBalance` | GAP-0122 P1. Application + reservation in one transaction; serialize balance reservation; concurrent overlap/available-balance test. |
| Leave approve/reject/cancel | Status update, balance deltas and (approval) attendance writes are independent operations; state read precedes ID-only update | GAP-0122 P1. Transaction + conditional expected-state update + exactly-once deltas; fault injection and approve/cancel/replay concurrency. |
| Attendance regularization | Approval uses Promise.all for attendance upsert and request status update; reject reads pending then updates by ID | GAP-0123 P2. Conditional pending-state claim and transaction; concurrent approve/reject and rollback tests. |
| Attendance overtime / comp-off | Approval query lacks `ot_status = pending`; status update is separate from leave-balance accrual increment | GAP-0123 P2. Atomic pending claim + status + exactly-once comp-off accrual; repeated/concurrent approval tests. |
| Existing tests | `leave-tenant-ownership.test.js`, `attendance-regularization-schema-contract.test.js`, `attendance-tenant-ownership.test.js` | Ownership/schema coverage only. No transaction fault injection, concurrent state transition, replay or exactly-once accrual acceptance found in inspected suites. |

---

## 10. Current-branch Operational schema delta — 2026-12-21

**Evidence basis:** current working-branch backend/prisma/schema.prisma (87 model declarations; blob b8e822ecca1947786cf07513f20e67835e2415f9), Phase 143 source reconciliation, and Batch 31 source review. Static schema/source reconciliation only; no live catalog was queried and no tenant inventory was executed.

The five models added after the historical 82-model manifest snapshot are now explicitly represented:

| Model | Direct scope / relation shape | Logical-reference and migration treatment | Current source evidence / residual |
|---|---|---|---|
| employee_leave_locks | Direct company_id; composite relation (company_id, employee_id) → employees(company_id, id); unique (company_id, employee_id) | Direct company-owned mutex row. Employee reference is structurally company-bound, not merely a single-column Employee FK. Preserve the composite key when reconciling SQL DDL. | Leave lifecycle uses a transaction-held mutex row; Phase 143 records raw lock lookup by both employee_id and company_id. Full model/path matrix remains open. |
| payroll_publication_deliveries | Direct company_id; composite relation (company_id, payroll_run_id) → payroll_runs(company_id, id); relation (payroll_run_id, payslip_id) → payslips(payroll_run_id, id); unique (payroll_run_id, payslip_id) and globally unique payslip_id | Direct company-owned delivery ledger. Run and payslip must remain the same payroll-run pair; company scope must be retained on every claim/status transition. Do not reduce composite relations to independent scalar existence checks. | Payroll service uses company-bound delivery claim/status updates in the reviewed path. Model remains NEEDS_RECHECK in the 87-model matrix; do not infer full lifecycle certification. |
| candidate_onboarding_invites | Direct company_id; composite relation (company_id, candidate_id) → candidates(company_id, id); unique (company_id, id); token_hash unique | Direct company-owned invite. Candidate identity must be resolved within the same company. created_by is a scalar actor reference, not automatically an Employee or User FK; classify actor semantics separately. | Candidate onboarding flow is token-authenticated and company-bound in the reviewed service path. Actor lifecycle and every worker/reader path still require reconciliation. |
| candidate_onboarding_consents | Direct company_id; composite relations to Candidate (company_id, candidate_id) and Invite (company_id, invite_id) | Consent is directly company-owned and both parent references must resolve to the same company. Invite/candidate pairing is a separate invariant; two individually valid references are not sufficient unless they identify the same candidate/invite pair. | Consent writes are tied to invite/candidate context in the reviewed candidate-onboarding flow. Preserve withdrawn/append-only lifecycle semantics; full reader and worker coverage remains open. |
| candidate_documents | Direct company_id; composite relations to Candidate (company_id, candidate_id), Invite (company_id, invite_id), and optional Employee (company_id, employee_id); object_key unique | Direct company-owned document metadata. Candidate, invite, and optional converted Employee must share the same company. object_key is an opaque storage locator, not an ownership identity. | Candidate document persistence rechecks invite/candidate/consent under transaction/row-lock boundaries in the reviewed path. Storage-object authorization and all read/download/cleanup consumers remain separate checks. |

### 10.1 Current model-count and coverage checkpoint

Phase 143's static ownership-shape reconciliation classifies the 87 models as 38 direct company_id models, 34 parent-relation models, and 15 models with no direct company field or Prisma relation (root/global/legacy/scalar references). These are mutually exclusive schema-shape buckets, not a verified isolation result and not a complete expected-reference manifest. The existing 87-model matrix remains 70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED. The five models above are not promoted to VERIFIED by this document update.

### 10.2 Explicit inventory implementation boundary

Current backend/modules/platform/tenantMigrationInventory.js still derives direct ownership from company_id and dependent ownership from validated PostgreSQL FK edges. It does not load this document as an executable manifest, and it does not run manifest-defined checks for scalar logical references, JSON/string ID collections, polymorphic IDs, actor references, or cross-database links. A validated single-column FK also does not prove same-company equality. This addendum improves schema/reference documentation only; it does not make inventory migration-ready.

### 10.3 GAP-0102 status after this tranche

**OPEN — partially reconciled; not code-fixed and not migration-ready.** The current 87-model count and five later-added model relationships are now reflected here. Remaining work includes:

1. Complete a structured, machine-readable expected-reference manifest for all Operational and Central models, including explicit global/legacy/opaque/cross-database exemptions and their evidence.
2. Reconcile every manifest entry against current physical PostgreSQL constraints/catalog evidence; schema declarations alone are insufficient.
3. Trace active readers/writers for every candidate relationship across routes, services, workers, raw SQL, imports, exports and cleanup jobs.
4. Implement manifest-driven, identifier-safe, parameterized inventory checks only after the manifest and ownership semantics are reviewed; keep unknown/unvalidated entries as blockers.
5. Preserve inventoryOnly: true and copyAllowed: false until the full relationship ledger and required acceptance evidence are complete.

No application source, Prisma schema, SQL, migration, database, test file, workflow, deployment, or production data was changed or accessed in this tranche. No tests were run.
---

## 11. Batch 33 — executable same-schema logical-reference inventory tranche (2026-12-21)

**Code status:** bounded source correction committed; not tested and not GAP-0102 closure. Application changes:

- `backend/modules/platform/tenantMigrationReferenceManifest.js` — explicit allowlisted logical-reference entries plus explicit deferred reference records. The manifest does not infer relationships from `_id` naming.
- `backend/modules/platform/tenantMigrationModelManifest.js` — static 87-model Operational ledger (38 direct / 34 dependent / 15 schema-unlinked/root; 70 NEEDS_RECHECK / 17 NOT_ASSESSED) and current 20-model Central identity-domain ledger.
- `backend/modules/platform/tenantMigrationSchemaReferenceManifest.js` — 66 owning-side Operational Prisma relations and 10 Central Prisma relations, generated from current schema declarations for physical-catalog reconciliation.
- `backend/modules/platform/tenantMigrationInventory.js` — `buildLogicalReferenceQuery()` builds schema-qualified, identifier-quoted and parameterized LEFT JOIN checks. `inspectTenantMigration()` now evaluates each applicable manifest entry for the resolved Operational company and reports missing-parent rows, cross-company parent rows and nullable references separately.

### 11.1 Currently executable direct-company entries

| Child field | Expected parent | Ownership invariant |
|---|---|---|
| employees.branch_id | branches.id | Both rows belong to resolved company |
| employees.department_id | departments.id | Both rows belong to resolved company |
| employees.designation_id | designations.id | Both rows belong to resolved company |
| employees.reporting_to | employees.id | Manager belongs to same company |
| departments.parent_id | departments.id | Parent department belongs to same company |
| users.employee_id | employees.id | Linked employee belongs to user company |
| job_requisitions.department_id | departments.id | Both rows belong to same company |
| job_requisitions.designation_id | designations.id | Both rows belong to same company |
| job_requisitions.branch_id | branches.id | Both rows belong to same company |
| trainings.trainer_employee_id | employees.id | Trainer belongs to training company |
| trainings.target_dept_id | departments.id | Department belongs to training company |
| assets.branch_id | branches.id | Branch belongs to asset company |

All 12 entries are nullable in the current schema. Null values are reported separately and are not treated as missing-parent violations. A non-null reference with no parent is a missing-reference violation; a parent with a different or NULL company owner is a cross-company violation. The query uses only fixed manifest identifiers and `$1` for the resolved company UUID.


### 11.2 Currently executable compound / parent-owned entries

| Child model | Tenant anchor | Additional same-company parent checks |
|---|---|---|
| employee_shifts | shifts via shift_id | employees via employee_id |
| leave_balances | employees via employee_id | leave_types via leave_type_id |
| leave_applications | employees via employee_id | leave_types via leave_type_id |
| employee_salaries | employees via employee_id | salary_structures via salary_structure_id |
| payslips | payroll_runs via payroll_run_id | employees via employee_id |
| payroll_bonuses | payroll_runs via payroll_run_id | employees via employee_id |
| leave_encashments | employees via employee_id | leave_types via leave_type_id; optional payslip pairing remains deferred |
| training_nominations | trainings via training_id | employees via employee_id |
| training_attendance | trainings via training_id | employees via employee_id |
| training_feedback | trainings via training_id | employees via employee_id |
| training_certificates | trainings via training_id | employees via employee_id (dormant/schema-only lifecycle) |
| asset_allocations | assets via asset_id | employees via employee_id |
| announcement_reads | announcements via announcement_id | users via user_id |
| survey_responses | surveys via survey_id | optional employees via employee_id |
| performance_goals | appraisal_cycles via cycle_id | employees via employee_id |
| appraisals | appraisal_cycles via cycle_id | employees via employee_id |

The compound query builder joins every declared parent from the child row and anchors the scan to the designated direct-company parent. It reports missing required references, cross-company parents and NULL references separately. This expands the executable same-schema subset to **28 mappings: 12 direct-company child mappings and 16 compound mappings**. It still does not prove that any physical FK exists or is validated; runtime catalog data is required for that distinction.

### 11.3 Deferred references and hard boundaries

The executable module also exports an explicit **31-entry deferred-reference ledger** for actor references, unassignable single-parent orphan cases, employee/payslip pairing, opaque JSON/string collections, polymorphic IDs, dormant references and cross-database Central/Operational links. These are returned as inventory blockers, not silently ignored or guessed. The current executable tranche does not yet cover every candidate field in Sections 3–4; remaining items must be added only after their ownership path, actor domain and active/dormant lifecycle are reviewed.

Runtime output adds `logicalReferenceManifestEntries`, `logicalReferenceChecks`, `logicalReferenceUnresolvedCount`, `logicalReferenceViolationCount`, `deferredLogicalReferenceCount`, `logicalReferences`, `compoundLogicalReferences`, `logicalReferenceUnresolved` and `deferredLogicalReferences`. It also compares the 66 expected Operational Prisma owning-side relations with the source catalog and reports missing, unresolved, unvalidated, cross-schema and unexpected physical foreign keys. The 10 Central relation declarations are exposed as static-only metadata. Missing tables/columns in the live source schema are reported as unresolved; no automatic repair is attempted.

### 11.4 Safety and remaining GAP-0102 work

- `inventoryOnly: true` and `copyAllowed: false` remain hard-coded.
- No database/catalog query, inventory invocation, SQL execution, DDL, migration, copy, test, workflow, deployment or production operation was run for this code correction.
- The current 28-entry executable subset plus 31 deferred entries is not yet a complete 87-model Operational plus 20-model Central reference manifest. Remaining work includes scalar/actor fields not yet explicitly enumerated, multi-hop ownership beyond the current compound joins, Central same-tenant rules, cross-database links, JSON/string collections and physical catalog reconciliation.
- Existing model matrix remains 70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED. This tranche does not change any model to VERIFIED.
- GAP-0102 remains OPEN. This is a source-code correction awaiting owner-authorized verification; it is not migration-ready and does not authorize data copy.
### 11.5 Full model inventory reconciliation

`tenantMigrationModelManifest.js` now carries all **87 Operational model names** and their inherited expected ownership shape/status from the current 87-model matrix, plus all **20 current Central model names** and their separate identity-domain disposition. `inspectTenantMigration()` compares discovered source tables with the 87-model Operational ledger and reports missing expected models, unlisted source tables, ownership-shape mismatches and the 17 NOT_ASSESSED models as blockers. The Central list is static only: the Operational tenant inventory never opens or queries the Central database, and the response explicitly reports `centralModelsQueried: 0`.

This is model-name and expected-scope reconciliation, not route/service/worker coverage proof. The 87-model matrix remains 70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED. The Central 20-model classifications are static reference-domain notes; physical constraints, RLS policy, reader/writer paths and actor/cross-database consistency still need a separate Central audit.

### 11.6 Static schema-name reconciliation (source-only)

After the model-ledger integration, the current Operational Prisma source was compared by model declaration name with the machine-readable Operational ledger: **87/87 exact matches; no missing or extra names**. The current Central Prisma source was compared with the Central ledger: **20/20 exact matches; no missing or extra names**. This is a static file-to-file comparison only; it is not a database catalog check, test run, runtime inventory invocation or verification of deployed schema parity.

### 11.7 Prisma relation-to-catalog reconciliation

`tenantMigrationSchemaReferenceManifest.js` contains **66 Operational owning-side Prisma relation declarations** and **10 Central owning-side relation declarations**. Static parsing of the current Prisma files found exactly 66 and 10 `@relation(fields: [...])` declarations respectively; the manifest counts match both source files. `inspectTenantMigration()` now compares the 66 Operational expectations against `pg_constraint` results when the inventory is invoked, matching child table, parent table and ordered child/parent column arrays. It reports missing constraints, absent source tables, NOT VALID constraints, cross-schema resolutions and physical FKs not represented in Prisma. Central's 10 declarations are not queried by this Operational tool.

This code prepares the catalog comparison but does not provide catalog evidence until a separately authorized inventory execution against a disposable/approved PostgreSQL source. No such execution was performed in this tranche.

### 11.8 Explicit per-model disposition metadata

The Operational model manifest now carries the current matrix's per-model disposition note alongside its expected schema ownership shape and `NEEDS_RECHECK` / `NOT_ASSESSED` status. This preserves the rationale for global statutory catalogs, dormant/unmounted models, legacy duplicate configuration tables, actor identity references and unresolved ownership paths in machine-readable form. The Central model manifest likewise carries an explicit domain/disposition note for each of its 20 models, including the separate Central tenant UUID domain, global provider/reference records, platform-global tables and cross-database Operational employee/candidate references. These notes are source-review classifications, not proof of live catalog state or authorization to copy data.
