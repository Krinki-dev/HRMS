# Cycle 01 — Phase 43 Source Audit: Employee-Owned Child Records and Relational Integrity

**Date:** 2026-11-30  
**Branch:** `architecture/postgres-tenant-isolation`  
**Scope:** Static review of the current operational Prisma schema and focused service/query traces for Attendance, Leave, Payroll, Performance, Training, Assets and Expenses.  
**Method:** Source/schema inspection only. No tests were executed. No application code, database, SQL/DDL, migration, deployment, payment, credentials or customer data were changed.

## 1. Executive result

The current operational Prisma schema contains **82 models**. A static field scan found **31 models with an `employee_id` field**; this is a schema inventory, not proof that every read/write path has been certified.

The child-record model generally omits `company_id` and depends on a company-owned employee, company-owned parent, or both. Several service paths do validate those parents before writes. However, the schema does not consistently enforce that an employee and the referenced company-owned parent belong to the same company. Query filters therefore remain important even after a parent lookup.

### Focused findings

| Area | Source observation | Disposition |
|---|---|---|
| Attendance / Leave shifts | `employee_shifts` has scalar `employee_id` and a Prisma relation only to `shifts`; it has no declared employee relation or `company_id`. Attendance check-in and Leave day calculation query by employee ID/effective date and include the shift without a company predicate on the shift. | **GAP-0094 (P2)** — defensive same-company integrity gap; no evidence that a foreign-company assignment is currently created by the standard Settings writer |
| Leave balances | Employee self-dashboard validates the employee first, but its initial `leave_balances` query filters by employee ID/year and includes `leave_type` without a company predicate. `_updateBalance` accepts `companyId` but does not use it to validate the employee or leave type before upsert. Other reviewed paths validate company-owned leave type/employee before creating or applying leave. | Conditional follow-up under **GAP-0046**; not a confirmed cross-company exploit |
| Payroll salary history | `getEmployeeSalary` validates the employee's company, then loads salary rows by employee ID and includes `salary_structure` without checking its company. `setEmployeeSalary` does not validate the submitted salary structure before closing the current salary row and creating the next one. | **GAP-0081 strengthened**: reject foreign/inactive structure before any history mutation; read paths should defensively scope the included structure |
| Performance | Employee-facing goal/appraisal methods validate the employee and company-owned cycle. Team/report methods scope by company-owned cycle, then separately fetch employee details by company. The child tables have scalar employee/cycle references, not a same-company composite constraint. | Conditional relational-integrity follow-up under **GAP-0046**; no normal-flow cross-company write was established in this pass |
| Training | Nomination, attendance and feedback write paths resolve the company-owned training and validate all referenced employees against companyId. Employee training history filters through company-owned training. | Positive source evidence; no module sign-off and no test execution |
| Assets | Allocation validates both company-owned asset and active employee before insert. Employee allocation listing filters through company-owned asset. Return resolves the asset under companyId before loading its allocation. | Positive source evidence; GAP-0084 branch reference validation remains open |
| Expenses | Claim list scopes claims through employee.company_id. It then reloads employee summaries by the resulting employee IDs without a second company predicate. Approval's client-supplied item IDs remain unbound to the authorized claim (GAP-0083). | Defensive employee relation filter is recommended; GAP-0083 remains the actionable P1 |

## 2. GAP-0094 — Employee shift association is not company-bound at read time

**Severity:** P2  
**Status:** Open — defensive relational-integrity gap; runtime exploitability/data state not verified.

### Evidence

- `backend/prisma/schema.prisma` declares `employee_shifts.employee_id` and `shift_id` as scalar fields. The only Prisma relation declared on this model is `shift -> shifts`; there is no declared relation to `employees` and no `company_id` column.
- `backend/modules/attendance/attendance.service.js` validates the authenticated employee against `company_id` before check-in/check-out. It then loads the effective `employee_shifts` row using employee ID/date and includes `shift`, without constraining `shift.company_id`.
- `backend/modules/leave/leave.service.js` similarly loads the employee shift by employee ID and includes the shift while calculating working days, without a shift-company predicate.
- Phase 36 previously reviewed the standard Settings shift-assignment writer and recorded validation of the requested employees and company-owned shift in one transaction. This positive writer path does not prove that every legacy/import/direct-write row is valid.

### Impact and required work

If an inconsistent `employee_shifts` row references a shift owned by another company, attendance late-arrival calculation and leave working-day calculation can consume the foreign shift's schedule/grace configuration. This is not evidence of a current cross-company assignment or personal-data disclosure.

Before implementation:
1. Add a company-bound employee-shift resolver that validates the employee and the related shift under the same company.
2. Review every writer, importer, legacy endpoint and background job that can create/update `employee_shifts`.
3. Add negative tests with two companies and a deliberately mismatched employee/shift association.
4. Evaluate a database-enforced same-company relationship in the canonical PostgreSQL migration plan; do not add ad-hoc production DDL.

## 3. Employee-owned model inventory — static schema classification

The 31 models with an `employee_id` field are:

| Group | Models |
|---|---|
| Employee profile / access | `employee_documents`, `employee_bank_accounts`, `users`, `employee_addresses`, `employee_education`, `employee_family`, `employee_prev_employment`, `employee_onboarding_draft` |
| Attendance / Leave | `employee_shifts`, `attendance`, `regularization_requests`, `compoff_records`, `leave_balances`, `leave_applications`, `leave_encashments` |
| Payroll / separation / compliance | `employee_salaries`, `payslips`, `payroll_bonuses`, `employee_transfers`, `employee_exits`, `fnf_settlements`, `tds_declarations` |
| Performance / Training | `performance_goals`, `appraisals`, `training_nominations`, `training_attendance`, `training_feedback`, `training_certificates` |
| Assets / Expenses / Surveys | `asset_allocations`, `expense_claims`, `survey_responses` |

This is a first-pass field inventory. It does not certify route reachability, every service method, raw SQL, workers, exports, report queries or existing database rows. Models without a direct `employee_id` can still contain employee data through parent/user ownership or indirect relations.

## 4. Cross-cutting relational-integrity follow-ups

These observations strengthen existing findings and should be consolidated into the D-004/D-005 work rather than treated as proof of an exploit:

- **GAP-0046:** add `employee_shifts`, `leave_balances` ↔ `leave_types`, `employee_salaries` ↔ `salary_structures`, performance child ↔ employee/cycle, and expense child ↔ claim/employee relationships to the same-company parent/child integrity review. Existing service validations reduce normal-flow risk but do not establish database-level same-company integrity.
- **GAP-0081:** in addition to validating `salary_structure_id` before writes, validate the structure's company on salary-history reads and assess existing mismatched associations before any migration.
- **GAP-0083:** preserve the required item-to-claim binding and transaction; additionally constrain employee summary reloads to the authenticated company as defense in depth.
- **GAP-0086:** keep the employee-company predicate on payslip reads and add a deliberately mismatched payroll-run/employee fixture to the integration suite.

## 5. Test and verification limits

- The service and test files were inspected only; **no tests were run**.
- No live PostgreSQL catalog, data rows, constraints, DB role or query plans were inspected.
- No route-level authenticated two-company E2E was run.
- The standard Settings shift assignment source was reviewed in the prior Phase 36 report; all other potential writers/importers/workers remain subject to the full query-path audit.
- No application source code changed. `main` remains untouched.

## 6. Reviewed source blob SHAs

| File | Blob SHA |
|---|---|
| `backend/prisma/schema.prisma` | `39fb35175b4daa6767d1575bc6f8eef8e3449066` |
| `backend/modules/attendance/attendance.service.js` | `85731d1ae50931f10ae51cf85987c58f9c7c4983` |
| `backend/modules/leave/leave.service.js` | `7b7355f78d3693b26ca5fe38d4c115a13a2fc3ab` |
| `backend/modules/payroll/payroll.service.js` | `33328b0977fd4959cbacc0435dc1ff9499f49600` |
| `backend/modules/performance/performance.service.js` | `8e3cef15dff7e8335532cc608009314e785c699a` |
| `backend/modules/training/training.service.js` | `92df2cc033b0be83889ee1f4a42438599ee6ce03` |
| `backend/modules/assets/assets.service.js` | `8d1b2dfd29dfa301c052687b3f9e330145ed5a07` |
| `backend/modules/expenses/expenses.service.js` | `075d2922f0d83ea572994eb62cf516a80b182ccc` |

## 7. Status

- The 82-model ownership/query ledger is **still incomplete**; this pass inventories 31 employee_id models and reviews only selected service paths.
- HRMS-D-004 remains **In Progress**. The full source audit and implementation-plan re-verification remain incomplete.
- Next: continue the remaining model/query trace, then audit raw SQL, scheduled/background workers, imports/exports, WebSockets and platform-admin paths. Do not begin application implementation until the audit and task-level plan verification are complete.
