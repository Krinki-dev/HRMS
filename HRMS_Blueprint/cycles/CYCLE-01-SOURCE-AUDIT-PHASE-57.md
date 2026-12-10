# Cycle 01 — Phase 57 source audit: scalar-reference lifecycle follow-up

**Date:** 2026-11-30  
**Repository:** `Krinki-dev/HRMS`  
**Branch:** `architecture/postgres-tenant-isolation`  
**Starting head:** `130208aa1a80b70a35cd5628b8afdbd6e1a9e646`  
**Scope:** Follow selected Phase 50 scalar-reference candidates through mounted writers/readers, including employee shifts, leave encashments, payroll bonuses, FnF settlements, compliance filings/files and recruitment interview feedback.

## 1. Executive result

No new gap ID was assigned. This batch revalidated existing **GAP-0024 P1**, **GAP-0094 P1**, **GAP-0106 P1**, **GAP-0107 P2**, and **GAP-0102 P2**. Several schema candidates are either already covered by known findings or do not have an active mounted writer/reader in the inspected route tree.

## 2. Findings revalidated

### GAP-0024 P1 — Recruitment interview and feedback ownership / authorization

- Mounted recruitment routes apply module permission checks to interview list/get/schedule/update/cancel, but the feedback POST route is registered with authentication only.
- The feedback controller passes `req.params.id` and `req.user.id` to the service. The service looks up `interview_feedback` by `interview_id` and `interviewer_id`, then creates/updates without resolving the interview through a candidate belonging to the authenticated company or checking that the actor is an assigned interviewer.
- `interviewer_ids` is stored as JSON on the interview; the inspected feedback path does not validate assignment against it.
- This is already represented by GAP-0024; no duplicate gap added. Required acceptance remains: company-scoped interview ownership, recruitment permission, assigned-interviewer check (or approved HR override), and two-company/unauthorized-interviewer tests.

### GAP-0094 P1 — Employee shift assignment read ownership

- Settings assignment writer validates target shift under `company_id`, validates all employees under the same company, and checks existing active assignments' joined shift company before closing/replacing them.
- Attendance check-in/check-out validates the employee under the authenticated company, then reads `employee_shifts` by employee ID and effective dates, including the shift, without an explicit shift-company predicate in that read.
- Because the assignment table has scalar ownership boundaries and the attendance read assumes the employee-shift link is already consistent, the reader still depends on writer integrity and database constraints. This remains GAP-0094; do not duplicate it.
- Required acceptance: company-consistent employee/shift assignment invariant, corruption/foreign-shift negative test, and attendance must fail closed rather than use a foreign shift.

### GAP-0106 P1 and GAP-0107 P2 — Payroll lifecycle

- Payroll selects approved leave encashments for employees from the authenticated company's employee list, with `add_to_payroll = true` and `payslip_id = null`; it adds those amounts to earnings and later marks the selected encashment IDs paid.
- The selected encashment rows are not linked to the generated payslip, confirming GAP-0107.
- Payroll processing performs multiple writes without one encompassing transaction, confirming GAP-0106. This batch did not execute fault injection or concurrency tests.
- Payroll bonuses are read by payroll-run ID after the service resolves the run under company scope; create/delete paths also resolve run and employee under company scope in the inspected methods. This is a positive control for those selected paths, not full payroll certification.

## 3. Dormant or not-established candidates

- `employees.exit.service.js` contains employee-exit and FnF writers, including `fnf_settlements`, but the inspected standard `employees.routes.js` does not mount a route to this service and the prior caller search found no active reference. It remains dormant/unwired and must not be activated until every method carries authenticated company context and validates employee/exit ownership. No active runtime defect was assigned from dormant code alone.
- `compliance_files.filing_id` remains a scalar candidate. The mounted compliance routes operate on `compliance_filings`; the inspected service lists/updates filings with company predicates. No mounted compliance-file CRUD route or active writer for `compliance_files` was found in this batch. Do not treat the field as an active broken reference without finding its writer/reader.
- `interview_feedback.interviewer_id` is active and its ownership/assignment defect is included in GAP-0024.
- `leave_encashments.payslip_id` is active and remains GAP-0107.
- `payroll_bonuses.payroll_run_id` and `employee_id` selected paths were company-anchored through the run and employee checks in the inspected service methods; broader read-path coverage remains pending.

## 4. Expected-reference ledger progress

The 29 Phase 50 candidates are now divided conceptually into:
- **Source-confirmed active and tracked:** recruitment interview feedback (GAP-0024), employee shifts (GAP-0094), leave encashment payslip link (GAP-0107), employee organization parents (GAP-0046), KYC employee link (GAP-0109), training references (GAP-0105), recruitment requisition references (GAP-0104).
- **Inspected selected paths with positive controls:** payroll bonuses; leave encashment selection by company-owned employee IDs; compliance filing access by company.
- **Dormant/unwired or active writer not established:** FnF service and compliance file CRUD.
- **Not yet fully traced:** remaining candidates and every reader/writer path, including external/opaque IDs.

This is not yet a complete expected-reference ledger. The model/field semantics, all writers, all readers, same-company invariant, DB constraint and test evidence must be recorded for every candidate before the ledger can be certified or used to inform migration design.

## 5. Tests and verification

- Inspected recruitment route/controller/service and operational Prisma model definitions for interviews/feedback.
- Inspected employee-exit service and standard employee route mounting.
- Inspected compliance route/service filing handlers.
- Inspected settings shift assignment and attendance shift lookup paths.
- Inspected payroll encashment/bonus processing paths.
- No tests were executed. No runtime requests, DB operations, SQL/DDL, migrations, deployment, payments, credentials or customer data were touched.

## 6. Carry-forward

- GAP-0024 P1 — Recruitment interview ownership and assigned-interviewer authorization.
- GAP-0094 P1 — Employee shift assignment read ownership.
- GAP-0106 P1 — Payroll processing atomicity.
- GAP-0107 P2 — Leave encashment payslip traceability.
- GAP-0102 P2 — Scalar-reference inventory does not certify unmodeled logical references.
- GAP-0104 P1, GAP-0105 P2, GAP-0109 P1, GAP-0046 P1 and GAP-0110 P2 remain open as recorded in the master register.

## 7. Next batch

1. Finish remaining scalar candidates: department head, employee central KYC ID, temporary auth token user, comp-off records, TDS declarations, training nominations/attendance/feedback/certificates, asset branch/allocations, expense claim employee/payslip, notification provider IDs, backup provider IDs, audit user/record IDs, announcement-read user, survey employee and sync-conflict record IDs.
2. Continue full route-by-route platform admin authorization review and reconcile GAP-0095/GAP-0100 against a frozen trusted-admin contract.
3. Complete remaining backend audit-writer inventory, then cross-check frontend/API/route/module coverage before declaring source audit complete.
4. Draft the project-wide improvement plan only after the remaining audit evidence and owner decisions are reconciled; independently verify it before implementation.

**Safety:** Documentation-only audit. No application code changed. No tests executed. No database or production operation performed. `main` untouched.
