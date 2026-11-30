# Cycle 01 — Phase 84 Employee self-service identity and shift-reader audit

**Date:** 2026-11-30  
**Repository:** `Krinki-dev/HRMS`  
**Working branch:** `architecture/postgres-tenant-isolation`  
**Scope:** Review employee-bound self-service reads/writes in Payroll, Compliance, Attendance and Leave, and trace employee-shift references through both Attendance and Leave readers. Static source inspection only.

## 1. Executive result

- Re-fetched Payroll routes, Compliance routes/controller/service, Attendance routes/controller/service and Leave routes/controller/service.
- Expanded **GAP-0046 P1** acceptance to cover Payroll self-payslip and Compliance TDS declaration endpoints that rely on authenticated `req.user.employeeId` without independently validating the employee's operational company at the service boundary.
- Expanded **GAP-0094 P2** evidence to include both Attendance check-in and Leave working-day calculation reading an employee shift without an explicit `shift.company_id` predicate.
- Attendance today/check-in/check-out and Leave apply/cancel/balance/self-application paths contain employee-company validation controls in the reviewed code.
- No new canonical gap ID assigned; no canonical finding closed.

## 2. GAP-0046 P1 — employee identity must match authenticated operational company

### Payroll self-payslips

- Mounted `GET /api/v1/payroll/my-payslips` and `GET /api/v1/payroll/my-payslips/:month/:year` are authenticated by the router.
- Both derive `empId` from `req.user.employeeId` and query `payslips` by employee ID, publication status and deletion status.
- Neither route/service path independently resolves an active Employee row with `id = empId AND company_id = req.user.companyId`.
- The route does not accept an arbitrary employee ID from the client, which is a positive control. It nevertheless relies on the correctness of the user↔employee binding in the token and underlying user record.

### Compliance TDS declaration self-service

- GET/POST `/api/v1/compliance/tds/declaration` are authenticated routes.
- Controller derives employee ID from `req.user.employeeId`; service reads/writes declaration rows by employee ID + financial year.
- There is no explicit company-scoped employee lookup before the declaration query/write.
- As with Payroll, client cannot select an arbitrary employee ID, but correctness depends on the authenticated user↔employee/company invariant.

### Acceptance

- Auth/token issuance must reject an account whose linked employee is missing, deleted or belongs to a different operational company.
- Payroll and TDS self-service must verify the employee row by ID + authenticated company before returning payslips or reading/writing declarations.
- Test same-company active employee, foreign-company employee binding, missing employee, deleted employee and null employee binding.
- Keep this within GAP-0046; do not create a duplicate gap.

## 3. GAP-0094 P2 — shift ownership must be checked by both Attendance and Leave readers

- Attendance `checkIn` validates the Employee by ID + company, then loads `employee_shifts` by employee ID/effective date and includes `shift` without an explicit `shift.company_id` predicate.
- Leave `calculateDays` validates the Employee by ID + company, then loads `employee_shifts` by employee ID and includes `shift` without an explicit `shift.company_id` predicate.
- Settings `assignShift` validates the shift by ID + company and validates all selected employee IDs by ID + company before writing. This is a positive control for the normal assignment path.
- Prisma `employee_shifts.employee_id` is scalar; the model has no direct `company_id`, and only the shift relation is declared. There is no composite company/employee/shift constraint in the Prisma model.

### Acceptance

- Both Attendance and Leave readers must require the included shift to belong to the authenticated company, not merely trust the employee assignment row.
- Use a disposable two-company fixture containing an intentionally mismatched employee_shift/shift pair; ensure neither check-in lateness/shift calculation nor leave working-day calculation consumes the foreign shift.
- Preserve the Settings writer checks and add a database-level same-company constraint only after the canonical PostgreSQL baseline/data review.

## 4. Positive controls observed

- Attendance today/check-in/check-out resolve Employee by ID + company + `deleted_at: null`; attendance reads also constrain the employee relation to the same company.
- Leave apply/cancel/getBalances/myApplications use `requireCompanyEmployee` and/or employee relation company predicates. Leave type is resolved by ID + company + active/non-deleted state during application.
- Leave approvals/rejections constrain application through an employee relation whose company matches the authenticated company and, for managers, reporting_to matches the approver employee.
- These controls do not replace the missing Payroll/TDS explicit employee binding check or the shift reader check.

## 5. Verification and safety

- Sources: `backend/modules/payroll/payroll.routes.js`; `backend/modules/compliance/compliance.routes.js`; `compliance.controller.js`; `compliance.service.js`; `attendance.routes.js`; `attendance.controller.js`; `attendance.service.js`; `leave.routes.js`; `leave.controller.js`; `leave.service.js`; `backend/prisma/schema.prisma`.
- No tests, Prisma validation/generation, runtime HTTP, SQL parsing/execution, DB/catalog query, migration, backup/restore, deployment, payment/provider, credential or destructive operation.
- No application source/test/schema/SQL changed. Documentation-only checkpoint; `main` untouched.
- No new canonical gap ID assigned and no existing finding closed. `copyAllowed=false`.

**Next:** Continue the remaining operational model/reference inventory, including the employee lifecycle, reports and settings writers, then reconcile the full 121-row canonical finding matrix against exact source and test evidence.
