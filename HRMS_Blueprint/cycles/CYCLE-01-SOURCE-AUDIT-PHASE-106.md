# Cycle 01 — Phase 106: Payroll report child-record company scoping review

**Date:** 2026-12-01  
**Repository:** Krinki-dev/HRMS  
**Branch:** architecture/postgres-tenant-isolation  
**Scope:** Static source/test-inventory review of Payroll monthly, bank-transfer, PF and ESI report queries. Documentation-only audit.

## 1. Executive result

Phase 106 re-fetched Payroll report service methods, controllers/routes, current multi-company integration tests and the canonical GAP-0086 evidence.

Four active Payroll report methods first resolve a payroll run by authenticated company ID, which is a positive parent-scope control. However, their subsequent payslip child queries filter only by payroll_run_id (plus PF/ESI amount conditions) and do not independently require the linked Employee to belong to the authenticated company:
- monthlyReport
- bankTransferReport
- pfStatement
- esiStatement

The bank-transfer and statutory reports include employee bank-account, UAN or ESI identifiers. If an inconsistent payslip/run/employee relationship exists in the shared operational database, these report paths can include a foreign-company employee's payroll or sensitive statutory/banking details under a company-owned run. This is a source-level missing child predicate; no corrupt record or live disclosure was created or tested.

This is an additional Payroll manifestation of existing GAP-0086, not a new finding. GAP-0086 remains Open.

## 2. Exact source evidence

- backend/modules/payroll/payroll.service.js:
  - Each of the four methods finds payroll_runs by company_id + month + year.
  - monthlyReport then queries payslips by payroll_run_id only and includes employee identity/department fields.
  - bankTransferReport queries payslips by payroll_run_id only and includes primary bank account name, IFSC and account number.
  - pfStatement queries payslips by payroll_run_id + pf_employee > 0 only and includes UAN.
  - esiStatement queries payslips by payroll_run_id + esi_employee > 0 only and includes ESI IP number.
- backend/modules/payroll/payroll.routes.js exposes all four endpoints behind payroll.view permission. That permission is a positive control but does not replace company ownership predicates on child rows.
- Existing manager-facing listPayslips/getPayslip methods use an employee.company_id predicate, showing the intended defensive query shape in the same service.
- backend/test/payroll-integration.test.js creates Company A and Company B in one operational database and verifies that processRun for Company A only creates payslips for Company A employees. It does not insert a deliberately mismatched payslip whose payroll_run belongs to Company A but employee belongs to Company B, and does not call monthlyReport, bankTransferReport, pfStatement or esiStatement.
- backend/test/compliance-integration.test.js is a PostgreSQL integration fixture for Compliance summary run selection by company. Phase 83 separately identified missing employee-company predicates on Compliance payslip child reads. Neither test inventory proves the malformed child-reference negative case across all report readers.

## 3. Disposition and acceptance

GAP-0086 remains Open. Required acceptance:
1. Add an Employee company predicate to every Payroll report payslip child query, e.g. employee.company_id = authenticated company and employee.deleted_at = null, while retaining the company-scoped payroll run lookup.
2. Apply the same invariant to all previously identified Compliance child payslip queries: dashboard, PF, ESI, PT, TDS and LWF summary/report paths.
3. Add a disposable two-company PostgreSQL fixture with a payroll run owned by Company A and a deliberately mismatched payslip linked to a Company B employee. Assert that monthly, bank-transfer, PF and ESI reports for Company A exclude it and totals do not include it.
4. Extend the equivalent negative fixture to Compliance summaries/statutory outputs; preserve the Form 16 path's existing employee-company predicate as a positive control.
5. Verify that bank account, UAN and ESI identifiers from another company are never returned or included in aggregates.
6. Do not rely solely on service writer correctness or payroll-run parent scoping; preserve defensive read-side predicates until database-level composite integrity is available and proven on the canonical PostgreSQL baseline.

## 4. Test inventory and limitations

- backend/test/payroll-integration.test.js covers company isolation during payroll run creation/processing and run lifecycle; it does not test report child-row company filtering under an intentionally mismatched child relation.
- backend/test/compliance-integration.test.js covers company-scoped run selection in Compliance summaries; Phase 83 records that child payslip queries still lacked employee-company predicates.
- No test was run. No server boot, HTTP/browser request, database connection, SQL execution, migration, backup/restore or data mutation was performed.
- This is source and test-inventory evidence only. It does not establish that malformed child rows currently exist in production.

## 5. Safety and change boundary

Only this audit report and the existing audit matrix/index/handoff documents were updated. No application source, test, Prisma schema, SQL or migration file was changed. No database/catalog access, SQL execution, migration, deployment, provider call, payment, credential access, upload, backup/restore or destructive operation occurred. main remains untouched; copyAllowed=false.

**Phase 106 conclusion:** Payroll report child payslip reads lack a defensive Employee.company_id predicate despite company-scoped parent run lookup. Sensitive bank/statutory data could be included if child relationships are inconsistent. GAP-0086 remains Open; full audit and release readiness remain In Progress.
