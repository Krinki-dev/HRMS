# Cycle 01 — Source Audit Phase 125: Compliance, onboarding and employee import/export

Date: 2026-12-01
Branch: architecture/postgres-tenant-isolation
Mode: Static source, route, schema and test-inventory review
Protected main: untouched
Application source/tests/schema/SQL: unchanged

## Scope
Review Compliance, Employee onboarding drafts, standard employee JSON bulk import/export, and the relational workbook validator. Confirm mounted route exposure and map repeated findings to existing canonical GAP IDs.

## Evidence inspected
| Artifact | SHA |
|---|---|
| backend/modules/compliance/compliance.service.js | 4e914e8fcdcbc2043c8bac2695f7ce7b22a7f52b |
| backend/modules/compliance/compliance.controller.js | 5866217fe794424514e3570063e5bb8f2658ae5c |
| backend/modules/compliance/compliance.routes.js | ff820d673f9e210a63a3739290818328a0968220 |
| backend/modules/employees/employees.extended.service.js | e2cb9bb6ab93753294fdaf22b6265aa7748b2300 |
| backend/modules/employees/employees.extended.controller.js | 0169bcbc94a13fa34c543027c286a0e9b13303bb |
| backend/modules/employees/employees.service.js | 1ba30c3b9e438998a74c0865f9dabe31b6412fad |
| backend/modules/employees/employees.controller.js | 9177cfaf8439dca730fb299a575f8863cfefc7de |
| backend/modules/employees/employees.routes.js | e778d21fa4b368fa3dd387b27e19b56c13c166c6 |
| backend/modules/employees/employee-workbook.schema.js | b0bcc4d62af6a2c668744f6efc89b0639e151b96 |
| backend/shared/import-export/workbookSchema.js | c76958df61d2eb2d626dfd82985ddce5b36f69bc |
| backend/modules/reports/reports.controller.js | 972228fd71f362761cb08b2182a4067a54e41f67 |
| backend/modules/reports/reports.routes.js | 4cc0ec5173eb7fb35a030cdcddda7f063030ed47 |
| backend/test/compliance-integration.test.js | compliance integration test reviewed on branch |
| backend/test/employee-workbook-schema.test.js | 485bb5bab8baa784b80a356936adf850e4dd2507 |
| HRMS_Blueprint/37_MASTER_GAP_AND_RISK_REGISTER.md | current branch master register |

## Findings

### GAP-0142 — Compliance bulk UAN update can partially apply a batch
- **Priority:** P2
- **Status:** Open — static source-confirmed partial-write behavior; no HTTP reproduction.
- **Mounted path:** Compliance PUT /pf/uan, guarded by compliance edit permission and module/auth middleware.
- **Evidence:** Controller validates only that updates is non-empty. Service loops through the payload and calls employees.update once per item using employee ID plus authenticated company_id. No prevalidation of all employee IDs and no enclosing transaction.
- **Impact:** If an early employee update succeeds and a later item references a missing/foreign employee (or otherwise fails), the request returns a generic 500 while earlier UAN values remain committed. Client receives no success response and may retry, leaving an uncertain partial batch.
- **Required fix:** Validate payload shape, UAN format and every target employee against the authenticated company before writes; perform the complete batch in one transaction (or explicitly return per-row outcomes with a documented partial-success contract). Add failure-injection rollback and foreign/missing employee tests.
- **Why distinct:** This is a Compliance batch mutation/atomicity defect, not the previously recorded Payroll processing, Leave transition or Attendance approval atomicity findings.

### Compliance payslip/employee relationship — existing GAP-0086
- Compliance dashboard and PF/ESI/PT/TDS/LWF summary methods first resolve a payroll run by company_id, then select payslips by payroll_run_id alone and include employee data without an employee.company_id predicate.
- Reports payroll summary similarly resolves a company-owned run, then loads payslips by payroll_run_id alone. The included employee relation can therefore represent a different company if malformed persisted child data exists.
- This is already canonical GAP-0086. No duplicate created.
- The existing compliance integration test seeds each payroll run with its matching company's employee and verifies that the run lookup is company-scoped. It does not seed a mismatched run-A / employee-B payslip, so it does not prove defensive child-relation integrity. Add that corruption fixture and ensure all compliance/report readers exclude or fail on it.

### Employee onboarding draft — existing GAP-0118
- Draft get/list/create are company-scoped; list additionally filters created_by when called from the controller.
- saveStep checks draft_id + company_id, but copies optional caller-supplied employeeId directly into employee_onboarding_draft.employee_id without checking employees.id + company_id + active/deleted state.
- completeDraft uses updateMany by draft ID + company ID and reports completed even when no row is changed; this is a response-contract/observability issue, not a new cross-company finding in this pass.
- Keep the employee-reference weakness under GAP-0118; add same-company/active validation and negative tests before accepting the link.

### Employee import/export
- Standard employee JSON bulk import is mounted and limited to 1,000 rows. It uses company-filtered department/designation/branch lookup maps and calls employeeService.create per row. Per-row exceptions are captured and returned as explicit success/failed/errors counts; this is an explicit partial-success import contract, not treated as the same defect as the Compliance endpoint's all-or-error response.
- Direct employee create still accepts department/designation/branch/reporting_to IDs without explicit same-company parent validation; this remains GAP-0046. Import's company-filtered name maps are a positive control for its own parent lookups.
- Employee CSV export is company-scoped but route uses employees.view rather than employees.export; GAP-0096 P1 remains open. CSV quoting does not neutralize spreadsheet formula prefixes; GAP-0097 P2 remains open.
- Workbook schema and validator support relational Employee Code checks, duplicate child record IDs, field rules and formula-object rejection. However, the inspected standard employee route tree does not mount an XLSX workbook import/export handler. Treat workbook execution as Not Wired / Not Verified; validator tests are not proof of an active production import route.

## Existing findings revalidated — no duplicate IDs
- **GAP-0086 P2:** Compliance and Reports payslip child-reader same-company integrity.
- **GAP-0118 P2:** Onboarding draft employee_id company/active-state validation.
- **GAP-0096 P1:** Employee CSV export requires distinct export permission, not view.
- **GAP-0097 P2:** Employee CSV formula injection mitigation.
- **GAP-0046 P1:** Employee direct create parent-reference company validation.
- **GAP-0003 P0:** The relational workbook validator does not resolve the missing canonical PostgreSQL operational migration baseline; workbook schema presence is not live-table evidence.

## Test inventory and limits
- `backend/test/compliance-integration.test.js` is a real PostgreSQL integration test when configured, but skips without COMPLIANCE_TEST_TENANT_DATABASE_URL and its fixture does not deliberately mismatch payslip employee and payroll-run company.
- `backend/test/employee-workbook-schema.test.js` validates static workbook schema and cross-sheet Employee Code references; it does not execute the import route or persistence layer.
- No dedicated updateUAN batch atomicity test was found in the inspected backend/test inventory.
- No tests were executed. CI status must be checked separately and is not inferred from test source.
- No authenticated HTTP request, server boot, database/catalog query, SQL/migration, Prisma generation, deployment, provider operation or customer-data operation was performed.

## Disposition
- New finding: **GAP-0142 P2**, Compliance bulk UAN update partial batch writes.
- Existing GAP-0086, GAP-0118, GAP-0096, GAP-0097 and GAP-0046 remain open.
- No application source, test, Prisma schema or SQL changed; documentation-only audit record; copyAllowed=false; protected main untouched.
- Compliance, Employees and Reports remain Not Assessed for formal module sign-off. P0 release gates GAP-0002/GAP-0003/GAP-0004/GAP-0006 and Central RLS verification remain unresolved.

## Next recommended audit
Continue with shared import/export engines, bulk attendance/leave/payroll endpoints and API route-to-permission coverage. Reconcile each bulk operation's contract (all-or-nothing versus explicit per-row partial success), maximum payload size, validation-before-write, transaction behavior and failure-injection coverage.
