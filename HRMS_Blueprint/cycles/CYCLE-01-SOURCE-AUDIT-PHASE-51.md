# Cycle 01 — Phase 51 Source Audit: Attendance/Leave Employee References and Payroll/FnF Lifecycle

**Date:** 2026-11-30  
**Branch:** `architecture/postgres-tenant-isolation`  
**Scope:** Static route → controller → service and schema review for regularization requests, overtime-to-comp-off, leave encashment, payroll bonuses/payslip processing, and employee exit/FnF helpers. Also rechecked employee-shift lookups and company scoping in the reviewed attendance/leave paths.  
**Method:** Source inspection and GitHub code search only. No tests, HTTP requests, database access, payroll execution, or data changes.

## 1. Executive result

This batch found one material payroll data-integrity issue and several important scope/positive-control clarifications:

- **GAP-0106 (P1) — Payroll run processing replaces payslips through multiple non-transactional writes.** `processRun` deletes existing payslips, creates replacements, updates run totals/status, and marks leave encashments paid as separate operations without a transaction. A failure after deletion or during later writes can leave a run with missing/partial payslips or inconsistent run/encashment state. This is a source-confirmed failure-mode risk; no failure was induced.
- **GAP-0107 (P2) — Payroll consumes approved leave encashments but does not persist their payslip linkage.** Processing selects encashment rows with `payslip_id: null`, includes their amounts in employee `other_earnings`, and marks them paid, but does not set `payslip_id` to the generated payslip. The schema has a nullable `payslip_id` field, so the resulting payroll-to-encashment audit trail is not recorded. The leave encashment creation service is currently fail-closed (`ENCASHMENT_POLICY_REQUIRED`); therefore this applies to any pre-existing/legacy rows, not a newly verified public encashment workflow.
- No new cross-company exploit was confirmed in the regularization approval/rejection, overtime approval, or payroll bonus create/remove paths reviewed. Each validates employee ownership through the active company before its sensitive write.
- `compoff_records` is a schema-only/dormant model in the searched code paths. Current overtime approval grants comp-off by incrementing a company-owned leave balance using the company's `CO` leave type; it does not write `compoff_records`.
- The employee exit/FnF service remains unmounted/unreferenced in executable code search and contains company-blind ID-only methods. It must not be wired into live routes until company context and ownership validation are added.
- Employee-shift lookups remain subject to GAP-0094: shift/employee ownership is not represented by a complete declared relation, and the Attendance/Leave lookup predicates do not independently constrain the shift by company in every reviewed query.

## 2. GAP-0106 (P1) — Payroll processing is not an atomic replacement

**Status:** Open — source-confirmed multi-write failure mode; no runtime failure induced.

### Evidence

In `backend/modules/payroll/payroll.service.js:processRun`:

1. The run is first loaded by both `id` and authenticated `company_id`.
2. Company employees and attendance are selected using company ownership predicates.
3. Approved encashments are selected only for IDs in the company employee list.
4. Bonuses are selected by `payroll_run_id`; the mounted add-bonus service validates both run company and employee company before creating a bonus.
5. The method then executes, separately:
   - `payslips.deleteMany({ where: { payroll_run_id: runId } })`
   - `payslips.createMany({ data: payslips })`
   - `payroll_runs.update({ where: { id: runId }, ... status: 'processed' })`
   - `leave_encashments.updateMany({ where: { id: ... }, data: { status: 'paid' } })`

The method does not wrap these operations in `db.$transaction`. The delete occurs before replacement rows and run totals are committed.

### Impact

A database error, process termination, or connection failure between operations can leave existing payslips deleted without a complete replacement, leave new payslips paired with stale run totals/status, or leave encashment rows in a state inconsistent with the payroll run. Payroll is financially sensitive; partial processing must not be accepted as a valid outcome.

### Required correction

- Move the entire payroll processing state transition into one Prisma transaction (or a rigorously staged/idempotent transaction design).
- Re-read and validate run state inside the transaction; prevent concurrent processing of the same run using a conditional state transition/lock strategy.
- Replace payslips, update run totals/status, and mark consumed encashments in the same atomic unit.
- Add fault-injection tests for failures after delete, during createMany, during run update, and during encashment update; verify the prior state is fully preserved on rollback.
- Add concurrent process-run tests and reprocessing tests for draft/processed/locked/published states.
- Preserve the company predicates and verify every bonus row's employee belongs to the same company as its payroll run before it is included in payroll calculations, as a defense against malformed legacy/imported scalar references.

## 3. GAP-0107 (P2) — Consumed leave encashments are not linked to generated payslips

**Status:** Open — source-confirmed traceability gap for any existing eligible rows; creation workflow remains fail-closed.

### Evidence

- Prisma `leave_encashments` includes nullable `payslip_id`.
- `processRun` selects eligible rows where status is `approved`, `add_to_payroll` is true, and `payslip_id` is null.
- Amounts are aggregated by employee and included in that employee's `other_earnings`.
- After payslip creation, rows are updated only to `status: 'paid'`; no `payslip_id` is assigned.
- `leaveService.encashLeave` currently throws `ENCASHMENT_POLICY_REQUIRED` and does not create new encashments.

### Impact

For any eligible legacy/pre-existing encashment, the system marks the amount paid but does not retain a direct reference to the payslip that included it. This weakens payroll reconciliation and auditability. No existing records were inspected, so the presence or number of affected records is Unknown / Not Verified.

### Required correction

- During atomic payroll processing, map each consumed encashment to the employee's generated payslip and persist its `payslip_id` together with its paid status.
- Enforce one-time consumption and reject/skip any encashment already linked to a payslip.
- Add tests for multiple encashments per employee, repeated payroll processing, rollback, and missing employee/payslip mappings.
- Keep the encashment creation path fail-closed until the owner-approved valuation policy exists; do not introduce a client-supplied rate.

## 4. Attendance and Leave reference findings

### Regularization

- Submit path validates the employee by `id + company_id + deleted_at: null` before creating a request.
- Pending list uses parameterized tagged SQL and joins the employee table with `e.company_id = authenticatedCompanyId` and `e.deleted_at IS NULL`.
- Approve/reject first load a request by ID/status, then verify its employee belongs to the authenticated company before changing attendance/request state. The route applies `attendance.edit` to approve/reject; self-service submit is authenticated.
- Approval performs attendance upsert and request status update with `Promise.all`, not a transaction. This is a separate partial-update reliability concern; it is not a cross-company bypass because employee ownership is checked before writes. Consider including it in the transaction design/tests for regularization decisions.

### Overtime → comp-off

- Overtime approval loads the attendance record through its employee relation constrained by company.
- The comp-off leave type is selected with `company_id`, code `CO`, and non-deleted predicate.
- The resulting leave balance key is based on the employee and company-owned leave type. This path does not write the `compoff_records` model.
- The `compoff_records` schema model has only scalar `employee_id` and no company field or declared employee relation. Code search found no executable usage beyond schema/migration/design references in the inspected repository results. Treat it as dormant/legacy until complete import/writer coverage proves otherwise; do not assume it is a live ledger.

### Leave encashment

- The route is mounted behind authentication, module enablement, setup-complete and `leave.create` permission.
- The service currently fails closed with `ENCASHMENT_POLICY_REQUIRED`; it does not trust a client-supplied per-day rate or create a row.
- Payroll still has a consumer for approved, unlinked encashment rows, so legacy/pre-existing row handling and payslip linkage remain important.

### Leave balances and types

- Leave application validates the employee belongs to the authenticated company and validates leave type with `id + company_id + active + not-deleted`.
- Balance reads include employee company predicates. The leave balance table has employee and leave-type relations, but no database composite same-company constraint; application paths validate the relevant company ownership. Migration inventory must continue to classify this logical ownership relationship.

## 5. Payroll bonuses and salary structure references

- Bonus creation is mounted behind payroll create permission and validates payroll run by `id + company_id`, then employee by `id + company_id + deleted_at: null`.
- Bonus removal validates the run company, bonus membership in the run, and the bonus employee company before deletion.
- `payroll_bonuses` contains scalar `payroll_run_id` and `employee_id` without declared Prisma relations or company_id. This is a candidate logical same-company relation for the expected-reference manifest; the normal mounted writer validates both parents, but the database schema does not enforce the pairing.
- Salary structure cross-company validation remains open under GAP-0081. `setEmployeeSalary` validates the employee but writes the supplied `salary_structure_id` without verifying it belongs to the same company before closing prior salary history and creating a new row.

## 6. Employee exit / FnF

- `backend/modules/employees/employees.exit.service.js` contains `initiateExit`, `calculateFnF`, and `processSettlement` methods.
- The methods accept employee IDs without company context; several queries use ID-only `findUnique`/`update` and FnF settlement creation takes `employee_id` and `exit_id` as scalar values.
- GitHub code search found the method names only in this helper file; no executable route/controller/service caller was found in the searched repository results. Treat as dormant/unwired, not as an active HTTP vulnerability.
- Before wiring: require companyId, validate employee and exit record by company-owned employee relation, validate settlement payload fields/amounts, and keep settlement, employee termination, user disablement and exit completion in one transaction. Do not trust caller-supplied employee/exit IDs without ownership checks.

## 7. Employee-shift follow-up

- Attendance and Leave lookups continue to query `employee_shifts` by employee ID/date/effective range and include the related shift, but the query does not independently enforce `shift.company_id = authenticatedCompanyId`.
- The schema has no declared employee relation on `employee_shifts`; Phase 43 GAP-0094 already records this incomplete relational boundary.
- Settings assignment writer validates the selected employees by company and checks existing assignment shift company, a positive normal-writer control. This does not replace defensive read predicates or migration inventory checks.

## 8. Evidence and scope limits

Source blob SHAs at the audited branch head:
- `backend/modules/attendance/attendance.service.js`: `85731d1ae50931f10ae51cf85987c58f9c7c4983`
- `backend/modules/attendance/attendance.controller.js`: `6e31fc1d8cda74b3776ce320752fb6b21742d4a8`
- `backend/modules/attendance/attendance.routes.js`: `b6249dfca2f6dbeb547a4d040f382478fd2c68df`
- `backend/modules/leave/leave.service.js`: `7b7355f78d3693b26ca5fe38d4c115a13a2fc3ab`
- `backend/modules/leave/leave.routes.js`: `89b145462448ce9788c24301e4e7476e1b2a037c`
- `backend/modules/payroll/payroll.service.js`: `f8c6d63b7a6a` (not recorded by tool output in this batch; refresh exact blob SHA before relying on it)
- `backend/modules/payroll/payroll.controller.js`: `8b38cb52af9782766a363971e387df3060fab65f`
- `backend/modules/payroll/payroll.routes.js`: `5426fe5692d9df9a767504b140b27d83dd11ac2c`
- `backend/modules/employees/employees.exit.service.js`: `e57a363ee3021841fbcbae54f49146c5ddd8ef6d`
- `backend/prisma/schema.prisma`: `39fb35175b4daa6767d1575bc6f8eef8e3449066`

No tests were executed. No application code, database, SQL/DDL, migration, deployment, payment, credentials, or customer data were changed. `main` was not modified. The complete operational scalar-reference ledger and task-level implementation-plan verification remain In Progress.
