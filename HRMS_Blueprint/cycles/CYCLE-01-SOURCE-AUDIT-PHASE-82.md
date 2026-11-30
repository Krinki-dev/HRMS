# Cycle 01 — Phase 82 operational reference audit: company, employee, attendance and leave

**Date:** 2026-11-30  
**Repository:** `Krinki-dev/HRMS`  
**Working branch:** `architecture/postgres-tenant-isolation`  
**Scope:** First operational-domain reference tranche across Prisma declarations and mounted Employee, Attendance, Leave and Settings service paths. Static source/schema inspection only.

## 1. Executive result

- Re-fetched the operational Prisma schema and confirmed it declares 82 models.
- Reviewed relation fields/actions and current writers/readers for company, branch, department, designation, employee, user, employee-shift, attendance, leave-type, leave-balance, leave-application and onboarding-draft references.
- Revalidated **GAP-0046 P1**, **GAP-0094 P2**, and **GAP-0118 P2** against current source.
- Added **GAP-0121 P1** for candidate.job_id cross-company reference validation; no other new gap ID assigned and no canonical gap closed.
- The checked-in operational migration history remains MSSQL rather than a PostgreSQL baseline (GAP-0003 P0); therefore the table below records Prisma relation intent and current application invariants, not verified PostgreSQL physical constraints.

## 2. Core operational reference matrix

| Model / reference | Prisma declaration | Current writer / reader evidence | Identity and status |
|---|---|---|---|
| `companies.id` | Root model / primary key | Tenant storage resolver selects operational database/schema; route services scope company-owned rows by authenticated company ID | Operational legal-company UUID; distinct from Central tenant UUID. |
| `branches.company_id` | FK to `companies.id`, RESTRICT | Settings branch CRUD uses authenticated company ID | Direct company ownership. |
| `departments.company_id` | FK to `companies.id`, RESTRICT; self-parent FK is only `parent_id -> departments.id` | Settings CRUD scopes department by company; employee create/update accepts `departmentId` without validating parent company | Parent hierarchy's same-company relationship is not enforced by declared relation. |
| `designations.company_id` | FK to `companies.id`, RESTRICT | Settings CRUD scopes designation; Employee create/update accepts request designation ID without same-company lookup | Direct company ownership; Employee parent assignment remains GAP-0046. |
| `employees.company_id` | FK to `companies.id`, RESTRICT; unique `(company_id, employee_code)` | Employee create stamps authenticated company ID; list/detail/export use company filters | Primary employee ownership anchor. |
| `employees.branch_id`, `department_id`, `designation_id` | Three independent optional FKs to parent IDs; no composite `(company_id, parent_id)` constraints | `employees.service.create/update` writes body-supplied IDs without resolving each parent under the same company | Cross-company parent link is physically possible if the referenced row exists; GAP-0046 P1 remains Open. |
| `employees.reporting_to` | Self-relation to `employees.id`; no composite same-company constraint | Employee create/update accepts request value; no same-company active manager validation in these service methods | Cross-company manager link is possible absent application validation; GAP-0046 P1. |
| `users.company_id`, `employee_id` | Independent FKs to company and optional employee; no composite equality constraint | Auth flows resolve company membership; token signing binds user company; employee-company equality is not independently guaranteed by the schema | Require user.employee.company_id = user.company_id; retain GAP-0046 acceptance coverage. |
| `employee_shifts.employee_id`, `shift_id` | `shift_id` FK to `shifts.id`; `employee_id` scalar with index and no Employee relation/company_id | Settings assignment writer checks selected employees in company and verifies existing shift company; Attendance check-in later looks up assignment by employee/effective dates and includes shift without company predicate | Write-path validation is positive; read-path defensive ownership check remains GAP-0094 P2. |
| `attendance.employee_id` | FK to `employees.id`; unique `(employee_id,date)`; no direct company_id | Attendance list/dashboard/update/bulk paths generally scope via `employee.company_id`; check-in/out first validate employee under company | Employee relation is the ownership path; PostgreSQL enforcement still unverified. |
| `leave_types.company_id` | Scalar company_id; no declared relation to `companies` | Leave type create/list/update/delete uses authenticated company ID | Logical company reference; absent physical Prisma relation must be represented in manifest. |
| `leave_balances.employee_id`, `leave_type_id` | Independent FKs to Employee and LeaveType; no composite same-company relation | Leave apply validates employee by company and leave type by company before creating application/balance updates; accrual loops company-filtered employees and leave types | Application-level tenant/company invariant; direct DB writes and corrupt pre-existing rows remain unproven. |
| `leave_applications.employee_id`, `leave_type_id` | Independent FKs to Employee and LeaveType; no composite same-company relation | Apply validates employee and leave type company; approvals query through employee company predicate | Application-level invariant; require cross-company negative tests for both references. |
| `employee_onboarding_draft.company_id`, `employee_id` | Company ID scalar; optional employee relation is a single FK to `employees.id` | `saveDraftStep` accepts body employeeId and writes it while filtering draft by company_id only | Foreign-company employee may be linked to a draft; GAP-0118 P2 remains Open. |

## 3. Source revalidation

### GAP-0046 P1 — employee parent and relational integrity

- Current `employees.service.create` writes caller-provided `departmentId`, `designationId`, `branchId` and `reportingTo` directly.
- Current `employees.service.update` similarly updates these references from request data; it first scopes the employee being changed by company, but does not establish same-company ownership of each new parent reference.
- Prisma declares independent single-column relations for employee→branch, department, designation and manager. It does not declare composite company-scoped foreign keys.
- **Disposition:** Open, source-confirmed. Acceptance: same-company active parents succeed; foreign-company, missing, deleted/inactive parents fail for create and update; user↔employee company equality is also verified.

### GAP-0094 P2 — employee shift assignment integrity

- Prisma `employee_shifts.employee_id` is scalar with an index; only `shift_id` has a declared relation.
- Settings assignment path does validate selected active employees under company and checks existing assignment's shift.company_id before replacing it. This is a positive writer control.
- Attendance check-in resolves the current assignment by employee_id/effective dates and includes shift, but does not add `shift.company_id = companyId` to the reader predicate.
- **Disposition:** Open, source-confirmed defensive read-integrity gap. Acceptance: reader verifies employee and shift company equality; foreign-company shift assignment fixture cannot influence attendance; preserve settings writer checks.

### GAP-0118 P2 — onboarding draft employee reference company validation

- `employees.extended.controller.js::saveDraftStep` forwards body-supplied `employeeId`.
- `employees.extended.service.js::draftService.saveStep` verifies the draft belongs to the authenticated company, then writes `employee_id` without looking up the employee under the same company.
- **Disposition:** Open, source-confirmed. Acceptance: validate employee ID + authenticated company + active state before setting; foreign, missing and deleted employees fail; test both existing and newly-created drafts.

## 4. Positive scope controls observed

- Attendance list/dashboard queries use `employee: { company_id: companyId }`; check-in/out validate the employee under company before writing.
- Leave apply first validates employee ownership and then validates the selected leave type with `company_id = companyId`; approvals query through the employee's company.
- Settings shift assignment writer validates all target employees under company and checks existing shift ownership before assignment.
- These controls reduce current route exposure but do not substitute for a PostgreSQL baseline, composite relational constraints or two-company integration tests.

## 5. Migration / physical DDL limitation

- Operational Prisma schema is PostgreSQL and contains 82 models.
- Phase 80 already revalidated that the only checked-in operational Prisma migration directory has a whitespace suffix, its lock provider is MSSQL and the initial migration SQL uses SQL Server syntax. No canonical PostgreSQL operational migration history is established.
- Accordingly, this tranche cannot claim exact physical PostgreSQL FK existence, delete action, validation state or migration order for the operational domain. GAP-0003 P0 remains a hard gate.
- Any proposed composite FK or column change must be designed against a reviewed PostgreSQL baseline and real data profiling; do not run the legacy MSSQL migration files.

## 6. Acceptance suite and blockers

1. Two-company fixture in one shared PostgreSQL schema; seed company A/B with branches, departments, designations, employees, managers, users, shifts, leave types and balances.
2. Employee create/update rejects branch/department/designation/manager IDs from company B while acting as A; test missing, deleted and inactive parent IDs.
3. User↔employee company equality negative test; cross-company employee relation must not authenticate or expose an employee profile.
4. Shift assignment writer and Attendance reader both reject/ignore employee A + shift B; include stale/corrupt assignment fixture.
5. Leave apply rejects company B leave type for employee A; verify leave balances and applications never connect cross-company employee/type pairs.
6. Onboarding draft step save rejects employee B when draft belongs to A; test existing draft and replay/update paths.
7. Reconcile each logical reference with a canonical PostgreSQL FK or explicitly documented application invariant; update manifest and inventory blocker policy.
8. Keep migration inventory read-only: `inventoryOnly=true`, `copyAllowed=false`.

## 7. Verification and safety

- Sources: `backend/prisma/schema.prisma`; `employees.service.js`; `employees.extended.service.js`; `employees.extended.controller.js`; `employees.routes.js`; `attendance.service.js`; `attendance.controller.js`; `leave.service.js`; `settings.service.js`.
- No Prisma validation/generation, test execution, SQL parser, database/catalog query, migration, backup/restore, deployment, payment/provider call, credential change or destructive operation was performed.
- No application source/test/schema/SQL was changed. Documentation-only checkpoint; `main` untouched.
- No new gap ID assigned and no canonical gap closed. `copyAllowed=false`.

**Next:** Continue operational reference reconciliation in Payroll, Recruitment, Performance, Training, Assets, Expenses, Compliance, Automation and nested Employee resources; then normalize all P0/P1/P2 findings against the 120-row matrix and complete the final dependency-ordered roadmap.


---

## Addendum — Phase 82 Payroll and Recruitment reference tranche

### Payroll references and current source status

| Reference | Current source evidence | Disposition |
|---|---|---|
| Employee salary → salary structure | `payroll.service.js::setEmployeeSalary` validates employee by company, then writes caller-supplied `salary_structure_id` without validating structure company/active state | GAP-0081 P1 remains Open. Validate structure under company before closing any existing salary row; transact validation + history write. |
| Payroll run → payslips → employee | `processRun` scopes payroll run by company and employees by company; `monthlyReport` / `bankTransferReport` / statutory reports resolve run by company then fetch payslips by run ID alone | GAP-0086 P2 remains Open. Child payslip queries need defensive employee.company_id predicate and mismatch fixtures. |
| Payroll process lifecycle | `processRun` deletes prior payslips, creates replacements, updates run totals/status and marks encashments paid in separate operations without a single transaction | GAP-0106 P1 remains Open. Atomic transaction, run concurrency/state protection, fault-injection rollback and idempotent retry tests required. |
| Leave encashment → payslip | Process consumes approved encashments with `payslip_id: null`, adds amount to payslip earnings, then marks encashments paid without persisting generated payslip ID | GAP-0107 P2 remains Open; impact conditional on legacy/pre-existing rows because current encashment creation fails closed. Persist generated payslip linkage and reconcile paid-but-unlinked history. |
| Payroll bonus → run + employee | `addBonus` and `removeBonus` validate run company and employee company before write/delete | Positive control; no new gap assigned. |

### Recruitment references and current source status

- **GAP-0104 P1 revalidated:** `createRequisition` writes body-supplied `departmentId`, `designationId` and `branchId`; `updateRequisition` writes department/designation IDs without resolving those parents under the same company. Candidate conversion copies requisition department/designation IDs into a company-owned Employee without revalidation. Existing gap remains Open.
- **GAP-0024 P1 revalidated:** `getInterview(db,id)` and interview detail/update/cancel service paths use interview ID without company predicate at service boundary; candidate relation must be scoped to authenticated company. Existing finding remains Open.
- **New GAP-0121 P1 — candidate job posting company mismatch:** Prisma declares `candidates.job_id -> job_postings.id` as a single-column FK, while both models carry independent `company_id` fields and no composite company/job constraint. Mounted `POST /candidates` accepts `data.jobId`; `addCandidate` writes it with the authenticated `company_id` without first validating that the job posting belongs to the same company. Candidate list/detail includes the linked job and requisition. A company A candidate can therefore be linked to company B's posting, causing cross-company relation leakage and potentially copying foreign requisition organization IDs during candidate conversion.
  - **Acceptance:** require active job posting with `id = jobId AND company_id = authenticated companyId` before candidate create; enforce same-company relation on reads/conversion; add two-company negative tests for create, list/detail and convert. Consider a composite unique/index + FK design only after PostgreSQL baseline and data review.
- **Disposition:** GAP-0121 is new and Open; no runtime exploit executed. No other new gap ID assigned in this addendum.

## Phase 82 tranche acceptance delta

1. Payroll two-company fixture proves salary structure, payslip employee and payroll run references cannot cross company boundaries; processRun rollback/fault injection proves all-or-nothing behavior.
2. Encashment tests prove every paid encashment links to the exact generated payslip and duplicate processing cannot double-pay.
3. Recruitment two-company fixture proves requisition parent IDs, candidate job posting, interview detail and candidate conversion remain within company; foreign IDs fail closed.
4. All tests must execute against a disposable PostgreSQL schema only after the canonical PostgreSQL migration baseline is approved. GAP-0003 P0 remains a hard gate; no current data copy/implementation authorization.


---

## Addendum — Phase 82 Training, Assets, Expenses and Compliance reference tranche

### GAP-0105 P2 — training trainer/target-department references lack same-company validation

- Mounted Training create path writes authenticated `company_id` but copies body-supplied `trainerEmpId` to `trainer_employee_id` and `targetDeptId` to `target_dept_id` without resolving either under the same company.
- Prisma declares these as scalar references, not local relations to Employee/Department. Later nomination and attendance writers do validate training and employee under company; `get` also filters employee display data by company.
- **Disposition:** Open, source-confirmed. Validate trainer employee + department ID + company + active/non-deleted state at create/update; add two-company negative tests. Keep existing nomination/attendance checks.

### GAP-0084 P2 — asset branch reference lacks same-company validation

- Mounted asset create writes `company_id` from authenticated context and body-supplied `branchId` directly to `assets.branch_id`.
- Prisma assets model declares no branch relation for this scalar field; create does not query branch by ID + company. Asset read/allocation paths scope the asset by company and employee allocation validates employee company.
- **Disposition:** Open, source-confirmed. Validate optional branch ID under company and active state; add foreign/missing/deleted branch tests.

### GAP-0083 P1 — expense approval item IDs are not bound to selected claim

- `approveClaim` first resolves the claim through `employee.company_id = companyId`, then for each caller-supplied `approveItems[].itemId` executes `expense_items.update({ where: { id: itemId } })` without `claim_id = claimId` or checking membership in `claim.items`.
- This also performs multiple item writes and the claim status/amount update outside a single transaction. A mixed list can partially mutate rows before failure.
- `listClaims` re-fetches employee display records by ID only after selecting company-scoped claims; add company predicate as defense in depth for corrupted legacy rows.
- **Disposition:** Open, source-confirmed. Validate all item IDs belong to selected claim; update by item ID + claim_id; calculate totals from persisted items; transactionally update items and claim; add mixed valid/foreign-claim item tests and rollback/fault-injection tests.

### GAP-0086 P2 — Compliance/Payroll reports fetch payslips by run ID without employee company predicate

- Existing report source revalidation remains consistent: reports resolve payroll run by company, then child payslip reads use `payroll_run_id` without constraining `employee.company_id`.
- **Disposition:** Open. Require company predicate in every report child query and corrupted cross-company payslip fixture.

No additional gap ID was assigned in this addendum. Training nomination/attendance and asset allocation employee checks are positive controls, but they do not replace validation of the optional trainer/department/branch references. No tests/runtime/DB/SQL/payment/provider operations were performed.


---

## Addendum — Phase 82 Performance and nested Employee resources

### GAP-0082 P1 — nested Employee child resources lack parent ownership guard

- Mounted `employees.routes.js` routes `/:id/addresses/*`, `/:id/education/*`, `/:id/family/*` and `/:id/prev-employment/*` through the extended controller after authentication and employees.view/edit permission checks.
- The permission middleware does not prove the URL employee ID belongs to `req.user.companyId`.
- `employees.extended.controller.js` passes `req.params.id` to child services without first resolving `employees.findFirst({id, company_id:req.user.companyId})`. Example: `getAddresses` calls `addressService.getAll(req.db, req.params.id)`; `upsertAddress` and `copyLocalAddress` do the same. `employees.extended.service.js` child methods query/update by employee_id only. The same pattern exists for education, family/nominee and previous-employment methods.
- **Disposition:** Open, source-confirmed. Centralize a parent employee ownership guard and apply it before every child read/write/bulk/replace operation; test foreign employee IDs across all child-resource families and both read/write verbs. Existing parent Employee detail scoping is not inherited by nested routes.

### Performance module — positive source controls, no new gap assigned

- `performance.service.js` uses `requireCompanyEmployee` and `requireCompanyCycle` before goal create/update and self/manager appraisal operations; cycle selection is company-scoped.
- Team goals/appraisals filter by cycle company and re-fetch employee display rows under company before returning employee identity. Finalize/approve paths verify cycle/company and approver company.
- Prisma child relations are still separate employee/cycle references without composite same-company constraints; retain two-company corruption fixtures in the full acceptance suite. No new source defect was confirmed in this limited Performance pass.

No additional gap ID was assigned. GAP-0082 remains Open. No tests/runtime/DB/SQL/migration operations were performed.
