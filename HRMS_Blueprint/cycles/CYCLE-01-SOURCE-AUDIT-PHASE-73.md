# Cycle 01 — Phase 73 source audit: Payroll and Expenses scalar-reference reconciliation

**Date:** 2026-11-30  
**Repository:** Krinki-dev/HRMS  
**Branch:** architecture/postgres-tenant-isolation  
**Starting HEAD:** 697adcd3144b7a55276857ba7f15f05cdef973ef  
**Scope:** Mounted Payroll and Expenses routes/controllers/services, scalar employee/run/claim/item references, upload controls and related existing risk revalidation. Static source review only.

## 1. Executive result

- Verified the working branch was identical to the Phase 72 final handoff HEAD before starting.
- No new gap ID assigned in this phase. Existing findings remain sufficient to track the source-confirmed defects and incomplete ownership invariants.
- **GAP-0046 P1 revalidated:** expense claim creation uses the authenticated token's `employeeId` but the service does not receive or verify authenticated `companyId`; Payroll salary assignment validates the employee's company but does not validate that the supplied `salary_structure_id` belongs to the same company before creating `employee_salaries`.
- **GAP-0083 P1 revalidated:** expense approval scopes the parent claim to the company but updates caller-supplied item IDs by item ID alone, without proving each item belongs to the approved claim. Multi-write approval remains non-transactional.
- **GAP-0028 P1 revalidated:** Expenses upload uses Multer memory storage with no size limit or file filter, and upload service does not invoke ClamAV. The mounted `/upload` route has auth/module middleware but no explicit Expenses permission guard; whether receipt upload should be available to all authenticated module users requires owner confirmation.
- **GAP-0102 P2 revalidated:** Payroll bonus, payslip, salary and leave-encashment references remain scalar logical relationships whose same-company invariants are not uniformly enforced by database constraints or every query path.
- **GAP-0106 P1 revalidated:** Payroll run processing still performs multi-step payslip/encashment/run writes without one encompassing transaction.
- **GAP-0107 P2 revalidated:** consumed leave encashments are marked paid but are not linked to the generated payslip.
- Positive controls: Payroll run lookups use `id + company_id`; bonus creation validates both run and employee company; bonus removal validates run and employee company; payslip read/update routes generally bind run and employee company; salary-structure CRUD is company-scoped; Expenses approval/rejection parent claim lookup uses employee.company_id.
- No runtime exploit, database corruption or production impact is claimed.

## 2. Payroll reference trace

### 2.1 Positive ownership checks

- `getRun`, `processRun`, `lockRun`, `publishRun`, `deleteRun`, `listPayslips`, `getPayslip`, `updatePayslip`, `addBonus` and `removeBonus` first resolve the payroll run with `id + company_id`.
- `listPayslips`, `getPayslip` and `updatePayslip` include employee-company filtering on the dependent payslip lookup.
- `addBonus` verifies the payroll run belongs to company and verifies the selected employee belongs to the same company before creating the bonus.
- `removeBonus` verifies the run, bonus-to-run relationship and employee company before deleting.
- Salary structure list/create/update/delete use company_id predicates.
- `getEmployeeSalary` first validates the employee by `id + company_id`.

### 2.2 Revalidated scalar-reference gaps

- `setEmployeeSalary` validates `data.employee_id` against company_id but does not resolve `data.salary_structure_id` against `salary_structures.company_id` before creating the employee salary row. A single-column FK proves existence, not same-company ownership. This is tracked under GAP-0046/GAP-0102.
- `getEmployeeSalary` then includes the related salary structure without independently filtering the structure by company. The parent employee is company-scoped, but corrupted cross-company salary_structure_id data could cause a foreign structure to be included.
- Payroll run processing reads `payroll_bonuses` by `payroll_run_id` only and maps amounts by employee_id. The writer validates both parent domains, but the read does not independently assert bonus.employee_id belongs to the payroll run company. Retain a corrupted-reference negative test under GAP-0102.
- Compliance and payroll reporting select a company-owned payroll run and then read payslips by payroll_run_id. The run is scoped; dependent employee/company equality still needs a database integrity and corruption test under GAP-0046/GAP-0102.
- Payroll processing updates/creates payslips, consumes leave encashments and updates run state in multiple operations without an encompassing transaction (GAP-0106). A partial failure can leave mixed payroll state.
- Consumed leave encashments are marked paid after processing but the generated payslip ID is not persisted on the encashment (GAP-0107).

## 3. Expenses reference trace

### 3.1 Positive ownership checks

- Claim list and pending approval paths scope claims through the employee relation's company_id.
- Claim detail uses the authenticated employee ID or a company-owned employee relation.
- Approval and rejection first load the claim through `employee.company_id = companyId`.
- Expense policy list/create/update are scoped by company_id.
- Expense decision notification helper resolves the employee through `id + company_id` before notifying.

### 3.2 Revalidated scalar-reference gaps

- `createClaim(db, employeeId, data)` inserts `expense_claims.employee_id` from the authenticated token but accepts no companyId and does not re-read/validate that employee belongs to the authenticated company. GAP-0046 remains open.
- `approveClaim` verifies the parent claim belongs to company, but each caller-supplied `approveItems[].itemId` is updated by item ID only. It does not verify `expense_items.claim_id === claimId`. A caller can supply an item ID belonging to another claim; GAP-0083 remains open.
- The item updates and claim status/approved amount writes are not wrapped in one transaction; a mid-loop failure can leave partially approved items with an unapproved or inconsistent claim. GAP-0083 remains open.
- `deleteClaim` deletes claim items and then the claim in separate writes; include failure/atomicity behavior in expense lifecycle tests.
- The upload service stores a receipt object using companyId, but does not associate it with a claim/item in this path. Route policy and upload controls need explicit review.

## 4. Upload route and permission notes

- `expenses.routes.js` uses `multer.memoryStorage()` without a `limits` object or `fileFilter`. The upload route does not call a ClamAV scanner before storage. This revalidates GAP-0028 P1.
- `POST /upload` inherits `router.use(auth)` and `checkModuleEnabled('expenses')`, but unlike claim/policy routes it has no explicit `checkPermission('expenses', ...)` guard. Confirm whether upload should require Employees/Expenses create permission or a dedicated receipt-upload capability; do not assume the intended policy.
- Upload endpoint accepts a file and stores it in a company-specific path, but does not bind the upload to an owned claim/item or return a durable claim association. Define the intended lifecycle before implementation.
- Required controls: strict size/count limits, server-side MIME and file-signature validation, allowed extension policy, ClamAV fail-closed scanning, private object storage, authorized download, orphan cleanup, and claim/item association in a transaction.

## 5. Expected-reference ledger delta

| Reference | Active writer/reader evidence | Classification / blocker |
|---|---|---|
| expense_claims.employee_id | Mounted create/list/detail/delete/approval routes; create writes token employeeId without company validation | Active employee-owned row; GAP-0046 |
| expense_items.claim_id | Nested create and approval/delete paths | Active claim child; caller-supplied approval item IDs must be checked against claim_id — GAP-0083 |
| expense_items.approved_by / expense_claims.approved_by | Approver actor from authenticated req.user.id | Actor identity must be verified as active authorized user in same company; add actor audit tests |
| payroll_bonuses.payroll_run_id + employee_id | Active add/remove/process/report paths | Two parent domains must resolve to same company; writer checks both, process reader only checks run — GAP-0102 |
| employee_salaries.employee_id + salary_structure_id | Active get/set salary routes | Employee company checked; salary structure company not checked on assignment — GAP-0046/GAP-0102 |
| payslips.payroll_run_id + employee_id | Active process/list/read/update/report paths | Both parent domains must belong to same company; single-column relations do not enforce equality — GAP-0046/GAP-0102 |
| leave_encashments.employee_id + leave_type_id + payslip_id | Payroll processing consumes encashments | Employee/company and leave type ownership; payslip link absent after consumption — GAP-0107 |
| expense receipt object key | Active upload route/service | Company-scoped storage path but not linked to claim/item; upload safety GAP-0028 |

This is a Phase 73 delta, not a complete migration-ready manifest. Do not enable inventory copy while any reference is unverified or any active writer can create a cross-company relationship.

## 6. Verification and safety

- Starting HEAD verified identical to `697adcd3144b7a55276857ba7f15f05cdef973ef`.
- Read current Payroll and Expenses route/controller/service files from the selected branch.
- No tests, runtime requests, database queries, Prisma validation, SQL/DDL/migrations, backup/restore, deployment, payment/provider calls, credential changes or destructive operations.
- No application source/test/schema/SQL changes. Documentation only. `main` untouched.
- GAP-0028, GAP-0046, GAP-0083, GAP-0102, GAP-0106 and GAP-0107 remain open. No existing finding closed and no new gap ID assigned.
- Next: reconcile Recruitment requisition references, Training, Assets and Attendance; complete the expected-reference manifest and independent migration-ready roadmap verification. Keep `copyAllowed: false` and application implementation blocked.


---

## Erratum — Phase 77 gap cross-reference correction (2026-11-30)

- The salary_structure_id validation issue described in Phase 73 is the specific existing **GAP-0081 P1** finding; GAP-0046 is the broader same-company integrity umbrella and GAP-0102 is the expected-reference inventory gap.
- Payroll Reports/Compliance queries that select payslips by payroll_run_id without independently filtering employee.company_id are tracked under **GAP-0086 P2**. This is distinct from GAP-0102's manifest completeness.
- No new gap was created in Phase 73; the findings map to existing canonical IDs.
