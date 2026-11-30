# Cycle 01 — Phase 82 operational reference audit: company, employee, attendance and leave

**Date:** 2026-11-30  
**Repository:** `Krinki-dev/HRMS`  
**Working branch:** `architecture/postgres-tenant-isolation`  
**Scope:** First operational-domain reference tranche across Prisma declarations and mounted Employee, Attendance, Leave and Settings service paths. Static source/schema inspection only.

## 1. Executive result

- Re-fetched the operational Prisma schema and confirmed it declares 82 models.
- Reviewed relation fields/actions and current writers/readers for company, branch, department, designation, employee, user, employee-shift, attendance, leave-type, leave-balance, leave-application and onboarding-draft references.
- Revalidated **GAP-0046 P1**, **GAP-0094 P2**, and **GAP-0118 P2** against current source.
- No new gap ID assigned; no canonical gap closed.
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
