# Cycle 01 — Source Audit Phase 123: Employee/company reference matrix (Leave, Attendance and Payroll)

Date: 2026-12-01
Branch: architecture/postgres-tenant-isolation
Mode: Static schema/service/controller/route/test-inventory review
Protected main: untouched
Application source/tests/schema/SQL: unchanged

## Scope
Continue the operational company-reference matrix from Phase 122, focusing on employee-linked Leave, Attendance and Payroll records. The review distinguishes (1) authenticated company predicates in application queries, (2) writer-side parent validation, and (3) database-enforced same-company foreign-key integrity. These are separate controls; success in one does not establish the others.

## Evidence inspected
| Artifact | SHA |
|---|---|
| backend/prisma/schema.prisma | 39fb35175b4daa6767d1575bc6f8eef8e3449066 |
| backend/modules/leave/leave.service.js | 7b7355f78d3693b26ca5fe38d4c115a13a2fc3ab |
| backend/modules/leave/leave.controller.js | 6e31fc1d8cda74b3776ce320752fb6b21742d4a8 |
| backend/modules/attendance/attendance.service.js | 85731d1ae50931f10ae51cf85987c58f9c7c4983 |
| backend/modules/payroll/payroll.service.js | 33328b0977fd4959cbacc0435dc1ff9499f49600 |
| backend/test/leave-company-scope.test.js | inspected on branch |
| backend/test/leave-tenant-ownership.test.js | f04be7d8e63a19f2131117c5e323e75d789d1c91 |
| backend/test/attendance-tenant-ownership.test.js | ec4cfa5440321996ad563eed18103d639ad8be2e |
| backend/test/payroll-integration.test.js | 1da32ce4a4cf8bac7e2c05c4cc6dda900beb82dd |
| HRMS_Blueprint/37_MASTER_GAP_AND_RISK_REGISTER.md | ce323d6f4414ea87ad52f75e9bbd8a17c8c4d255 |

## Reference matrix and observations

| Area / relation | Application-level evidence | Residual integrity / test status |
|---|---|---|
| Leave application → employee | Service validates employee by id + company_id + deleted_at before self-service operations; list/calendar/approval readers traverse employee.company_id. | Positive application guard. Database FK remains employee_id → employees.id only; same-company integrity is part of GAP-0046. |
| Leave application → leave type | apply validates leave_type id + company_id + active state before create. | leave_applications FK points to leave_types.id only; no composite company ownership constraint. Covered by GAP-0046; apply path has positive writer check. |
| Leave balance → employee + leave type | Self-service balance reads validate employee company; company-wide balances traverse employee.company_id. | The schema has separate employee_id and leave_type_id FKs without a same-company composite guarantee. GAP-0046 remains open. |
| Employee shift → employee + shift | Attendance check-in/out and Leave day calculation find employee_shifts by employee_id/effective dates and include shift; they do not independently constrain shift.company_id. Settings writer validates employee and shift company, with focused assignment ownership test. | Existing GAP-0094 already captures reader-side shift-company/effective-date validation. Schema relation is not a composite same-company FK; GAP-0046 also covers employee_shifts reference integrity. No duplicate finding. |
| Attendance → employee | Attendance readers generally scope through employee.company_id; check-in/out and regularization submission validate employee id + company_id + active state. | Schema FK is employee_id → employees.id only. Existing GAP-0046 captures DB-level same-company integrity; GAP-0123 covers regularization/overtime write atomicity, not company ownership. |
| Regularization request → employee | Pending approvals use parameterized SQL join to employees and company_id; approve/reject re-check employee company before mutation. | Schema model has no declared employee relation/company_id; query correctness depends on explicit join. Existing ownership tests cover negative employee mismatch for selected actions; do not infer full module coverage. |
| Payroll run → company | Run create/read/list and processing first bind payroll_runs.company_id to authenticated company. Process employee selection filters employees.company_id; attendance aggregation traverses employee.company_id. Payslip list/get also check employee company. | Strong source-level parent/child read scoping in inspected paths. GAP-0086 remains for report-specific child readers; GAP-0106 remains for processRun multi-write atomicity. |
| Employee salary → employee + salary structure | processRun selects salaries through already company-filtered employees; schema declares employee_id and salary_structure_id relations. | The salary structure belongs to a company, but FK is ID-only; writer-side structure ownership is already tracked under GAP-0081 and broader DB integrity under GAP-0046. |

## Positive controls confirmed
1. Leave self-service checks employee identity against authenticated company before querying employee-specific records.
2. Leave apply checks that the selected leave type belongs to the same company and is active.
3. Leave company-wide list/calendar/team readers scope through employee.company_id; leave types and holidays use direct company_id.
4. Attendance check-in/out and regularization submission validate employee ownership before mutation; bulk attendance marking skips foreign-company employee IDs.
5. Regularization pending approval uses a parameterized SQL join to employees with the authenticated company predicate.
6. Payroll run selection, employee selection and attendance aggregation all use company scope; payslip list/get bind both run and employee to the company.

## Existing findings revalidated — no new IDs
- **GAP-0046 P1:** database-level same-company parent/child FK integrity remains incomplete. This matrix adds Leave application/balance/type, Attendance and Payroll salary relationships as explicit review examples, without asserting that cross-company rows currently exist.
- **GAP-0081 P1:** salary-structure company ownership remains open.
- **GAP-0086 P1:** Payroll report child-record company scoping remains open; this phase's run/payslip service paths do not close report-specific readers.
- **GAP-0094 P2:** Attendance check-in/out and Leave day calculation read employee shift assignments without an explicit shift.company_id predicate. Settings writer validation is a positive control, not a substitute for reader-side validation or same-company FK.
- **GAP-0106 P1:** Payroll processing multi-write atomicity remains open.
- **GAP-0122 P1:** Leave application/status/balance/attendance transitions remain non-atomic and not compare-and-set guarded.
- **GAP-0123 P2:** Attendance regularization/overtime transitions remain non-atomic and replay-sensitive.
- **GAP-0141 P1:** Employee child bulk replacement remains non-atomic.
- **GAP-0002 P0:** exhaustive operational two-company isolation proof remains a release blocker.

## Test inventory assessment
- Leave: `leave-company-scope.test.js` and `leave-tenant-ownership.test.js` cover selected query predicates, foreign employee rejection, leave type deletion ownership, and permission route wiring. They do not establish complete endpoint/role/DB integrity coverage or transactional rollback.
- Attendance: `attendance-tenant-ownership.test.js` covers selected check-in/out, bulk-mark and regularization ownership cases. It does not prove every attendance route or every malformed employee_shift reference is rejected.
- Payroll: `payroll-integration.test.js` is a real PostgreSQL integration test when `PAYROLL_TEST_TENANT_DATABASE_URL` is configured. Its documented coverage includes two companies in one tenant DB, payroll employee selection, proration, PF/ESI and basic lifecycle. It skips when that variable is absent and does not cover report-specific child readers, salary-structure mismatch rows, transaction fault injection or all payroll routes.
- No tests were executed in this phase. File presence and test assertions are not evidence of a passing current-head CI run.

## Disposition
- New GAP IDs: **none**. The observed weaknesses map to existing GAP-0046, GAP-0081, GAP-0086, GAP-0094, GAP-0106, GAP-0122, GAP-0123 and GAP-0002.
- Static source/schema/test-inventory review only. No tests, server boot, HTTP/browser, database/catalog, SQL/migration, Prisma generation, deployment or customer-data operation.
- No application source, test, schema or SQL changed; documentation-only audit record; copyAllowed=false; protected main untouched.
- Leave, Attendance and Payroll remain Not Assessed for formal module sign-off.

## Next recommended audit
Continue the reference matrix through employee transfers/exits, training, performance, assets and expenses. Prioritize paths where a writer validates a parent but a reader or DB constraint does not enforce the same-company relation. Keep duplicate root causes mapped to GAP-0046 rather than creating one finding per model.
