# Cycle 01 — Source Audit Phase 126: Shared bulk-operation contracts and Attendance / Leave / Payroll

Date: 2026-12-01
Branch: architecture/postgres-tenant-isolation
Mode: Static service/controller/route/test-inventory review
Protected main: untouched
Application source/tests/schema/SQL: unchanged

## Scope
Review the shared import/export utility and mounted bulk/transition paths in Attendance, Leave and Payroll. Compare partial-success semantics, validation, transaction boundaries, company ownership and route permissions. This phase is a focused audit of active service paths, not a runtime certification.

## Evidence inspected
| Artifact | SHA |
|---|---|
| backend/shared/import-export/workbookSchema.js | c76958df61d2eb2d626dfd82985ddce5b36f69bc |
| backend/modules/attendance/attendance.service.js | 85731d1ae50931f10ae51cf85987c58f9c7c4983 |
| backend/modules/attendance/attendance.controller.js | 98ed2570e1d8b6ea86b9deafca6d0ddebef9d18f |
| backend/modules/attendance/attendance.routes.js | b6249dfca2f6dbeb547a4d040f382478fd2c68df |
| backend/modules/leave/leave.service.js | 7b7355f78d3693b26ca5fe38d4c115a13a2fc3ab |
| backend/modules/leave/leave.routes.js | 89b145462448ce9788c24301e4e7476e1b2a037c |
| backend/modules/payroll/payroll.service.js | 33328b0977fd4959cbacc0435dc1ff9499f49600 |
| backend/modules/payroll/payroll.controller.js | 8b38cb52af9782766a363971e387df3060fab65f |
| backend/modules/payroll/payroll.routes.js | 5426fe5692d9df9a767504b140b27d83dd11ac2c |
| backend/test/attendance-tenant-ownership.test.js | attendance ownership test reviewed on branch |
| backend/test/leave-tenant-ownership.test.js | f04be7d8e63a19f2131117c5e323e75d789d1c91 |
| backend/test/payroll-integration.test.js | 1da32ce4a4cf8bac7e2c05c4cc6dda900beb82dd |
| HRMS_Blueprint/37_MASTER_GAP_AND_RISK_REGISTER.md | current branch master register |

## Bulk-operation contract matrix

| Operation | Behavior observed | Company validation | Transaction / disposition |
|---|---|---|---|
| Employee JSON bulk import | Per-row success/failure result | Company-scoped organization lookup maps; employee create uses companyId | Per-row partial success is explicit and intentional |
| Attendance bulk mark | Per-row `saved` count and `errors[]` | Each employee is resolved by id + company_id + not deleted | Per-row partial success is explicit; no all-or-nothing promise established |
| Compliance UAN batch | Overall success or generic 500 | Each employee update includes id + company_id | Sequential writes, no transaction; new GAP-0142 |
| Leave apply/approve/reject/cancel | Single operation response | Employee/application/leave type company checks in selected paths | Multi-record balance/status/attendance writes remain non-atomic; GAP-0122 |
| Payroll process run | One processed result | Run and employee set are company-scoped | Payslip delete/create, run totals/status and encashment status writes are not one transaction; GAP-0106 |

The static workbook validator resolves worksheet references and rejects malformed references/duplicate IDs/formula objects. No active standard XLSX import/export route was established in the Employee route tree (Phase 125); do not treat the utility as a production import workflow.

## Revalidated findings — no new GAP IDs

### Attendance
- `bulkMark` explicitly accumulates per-employee errors and successful upserts, so row-level partial success is an exposed response contract, unlike Compliance UAN's all-or-error response. It company-validates each employee before writing.
- The subsequent audit log attempts to write `audit_logs.meta` and swallows any error; this remains **GAP-0112**, not a new issue.
- Route permissions: list/dashboard/unmarked use attendance.view; bulk-mark uses attendance.create; record update and approval actions use attendance.edit. Self-service today/check-in/check-out/regularization submission are authenticated but not permission-gated, consistent with employee self-service intent. This is a source review, not an RBAC policy sign-off.
- Attendance regularization approval and overtime comp-off accrual remain multi-write/non-atomic under **GAP-0123**.
- Employee-shift readers in Attendance still do not independently constrain included shift.company_id; **GAP-0094** remains open.

### Leave
- Leave apply validates the employee and leave type under company, but application creation and pending-balance reservation are separate writes.
- Approve/reject/cancel perform application status, balance deltas and (for approval) attendance updates as independent parallel writes. A failure can leave the application state and balances/attendance inconsistent; **GAP-0122** remains open.
- Leave route permission split includes leave.view for general lists/calendar/reports and leave.edit for approvals; self-service application/cancel paths use authenticated employee context. Leave shift-day calculation still includes an employee shift without explicit shift.company_id validation; **GAP-0094**.
- Leave accrual loops over company-owned employees/types but performs independent balance upserts; this is not assigned a new finding in this pass because no precise failure contract or duplicate risk beyond current scope was established.

### Payroll
- processRun resolves a company-owned run and company-owned active employee list. It then deletes existing payslips, creates replacements, updates run totals/status, and marks encashments paid as separate operations. This remains **GAP-0106 P1**; rollback/failure-injection coverage is required.
- Salary structure relation reads/writes remain subject to **GAP-0081**: setEmployeeSalary does not independently validate supplied salary_structure_id against company ownership; getEmployeeSalary includes salary_structure without company predicate.
- Payroll self-payslip routes use authenticated employeeId but do not independently validate that linked employee is active and belongs to authenticated company; canonical user↔employee/company invariant remains under **GAP-0046**.
- Payroll route permission coverage for run create/process/lock/publish, payslip edit, bonus and salary-structure mutation uses create/edit/delete guards. Self-payslip reads are authenticated self-service routes.
- Payroll report child-reader issue remains **GAP-0086**. Manual LOP recalculation and repeated publication remain **GAP-0138/GAP-0139**.

## Existing findings retained
- GAP-0046 P1 — user/employee and parent-reference same-company integrity.
- GAP-0081 P1 — salary-structure company ownership.
- GAP-0086 P2 — payslip/report child employee company scope.
- GAP-0094 P2 — shift assignment reader's shift company predicate.
- GAP-0106 P1 — Payroll process-run multi-write atomicity.
- GAP-0112 P2 — Attendance bulkMark attempts nonexistent audit_logs.meta and suppresses failure.
- GAP-0122 P1 — Leave application/balance/attendance transitions are non-atomic.
- GAP-0123 P2 — Attendance regularization/overtime approvals are non-atomic.
- GAP-0138 P1 / GAP-0139 P2 — payroll LOP recalculation and publication idempotency.
- GAP-0142 P2 — Compliance UAN batch partial writes.

## Test inventory and limits
- Attendance ownership test covers cross-company employee rejection in selected bulk/self-service paths; it does not prove transactionality of the multi-step approval flows.
- Leave ownership test covers employee/company ownership and route checks; it does not prove balance/application/attendance rollback.
- Payroll integration test uses a real PostgreSQL tenant DB when configured and checks company run/employee selection and run lifecycle. It does not establish failure-injection rollback for processRun.
- No tests were executed. No HTTP requests, server boot, DB/catalog query, SQL/migration, Prisma generation, deployment, provider operation or customer-data operation was performed.
- CI status is reported separately; a queued/running workflow is not a passing test result.

## Disposition
- New GAP IDs: **none**. Existing IDs accurately capture the confirmed atomicity and ownership root causes.
- Partial-success contracts are not automatically defects: Employee import and Attendance bulkMark report per-row outcomes; Compliance UAN currently does not.
- No application source, test, Prisma schema or SQL changed; documentation-only audit record; copyAllowed=false; protected main untouched.
- Attendance, Leave and Payroll remain Not Assessed for formal module sign-off. PostgreSQL migration and exhaustive company-isolation P0 gates remain unresolved.

## Next recommended audit
Continue with route-to-controller-to-service contract coverage across all mounted modules, focusing on permission guard parity, authenticated principal-to-company/employee binding, route parameter ownership and response/error semantics. Cross-check each route against a dedicated positive and negative test, and do not treat static unit mocks as end-to-end authorization proof.
