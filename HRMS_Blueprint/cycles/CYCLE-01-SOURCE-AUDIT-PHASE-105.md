# Cycle 01 — Phase 105: Payroll and TDS employee self-service identity binding review

**Date:** 2026-12-01  
**Repository:** Krinki-dev/HRMS  
**Branch:** architecture/postgres-tenant-isolation  
**Scope:** Static source/test-inventory review of employee identity propagation into Payroll self-payslips and Compliance TDS declaration endpoints. Documentation-only audit.

## 1. Executive result

Phase 105 re-fetched the access-token signer, auth middleware, Payroll self-service routes, Compliance TDS controller/service/routes and relevant backend tests.

GAP-0046 P1 is strengthened with two active self-service paths:
- Payroll GET /my-payslips and GET /my-payslips/:month/:year query payslips using employee_id from req.user.employeeId, but neither query verifies that the related employee belongs to req.user.companyId.
- Compliance GET/POST /tds/declaration derive employeeId from req.user.employeeId, but the controller and service do not validate an active Employee row under req.user.companyId before reading or writing the declaration.

The access-token signer copies user.employee_id and user.company_id into JWT claims. Auth middleware copies decoded.employeeId and resolves companyId from tenant identity, but does not independently verify that the linked employee exists, is active/non-deleted and belongs to that company. The reviewed login tests verify user/tenant membership and company selection, not user-to-employee company equality.

There are positive controls: Payroll manager getPayslip/listPayslips query through employee.company_id; the existing ownership-regression test verifies this manager service predicate. Payroll integration test source documents same-tenant multi-company isolation for payroll run creation/processing, but does not exercise the two self-service routes. No TDS declaration test or route-level self-payslip test was identified.

No new canonical GAP ID was created and no finding was closed.

## 2. Exact source evidence

### Authentication identity propagation

- backend/modules/auth/auth.routes.js and backend/modules/auth/auth.service.js sign access tokens with user.employee_id as employeeId and user.company_id as companyId.
- backend/shared/middleware/auth.js verifies the JWT and resolves tenant/company identity, then assigns decoded.employeeId and tenantIdentity.companyId to req.user.
- The middleware's Central lookup is for platform-admin and tenant-index information; it does not query the operational Employee row to verify employeeId/companyId equality.
- backend/test/auth-company-selection.test.js asserts user lookup is bound to tenant-indexed user ID and company ID, but does not assert the linked Employee belongs to that same company.
- backend/test/auth-middleware.test.js checks JWT population and Central platform-admin sourcing; it does not test employee/company relationship validation.

### Payroll self-service

- backend/modules/payroll/payroll.routes.js mounts GET /my-payslips and GET /my-payslips/:month/:year after auth and payroll module-enabled middleware.
- Both routes read req.user.employeeId and query payslips by employee_id, publication status and deletion status. Neither includes employee: { company_id: req.user.companyId, deleted_at: null }, nor performs a prior Employee lookup.
- The list route projects a defined set of payslip values. The detail route returns the raw payslip row; field-level response minimization should be reviewed alongside the ownership fix.
- Positive control: payroll.service.js listPayslips/getPayslip use the authenticated company through the related Employee predicate. backend/test/ownership-regression.test.js asserts the manager getPayslip company predicate.
- backend/test/payroll-integration.test.js source describes a real PostgreSQL two-company payroll run isolation fixture, but does not exercise the self-service HTTP routes. Test execution was not performed.

### Compliance TDS declaration

- backend/modules/compliance/compliance.routes.js mounts GET/POST /tds/declaration with authentication only, consistent with a self-service path.
- compliance.controller.js derives employeeId from req.user.employeeId, then calls getMyDeclaration/saveDeclaration.
- compliance.service.js queries/updates/creates tds_declarations by employee_id + financial_year only. It does not first validate Employee ownership against req.user.companyId.
- No TDS declaration-specific test file or test case was identified in backend/test inventory.

## 3. Disposition and acceptance

GAP-0046 remains Open. Required acceptance:
1. Establish the invariant user.company_id = linked Employee.company_id for every account with employee_id, including login/token issuance and any account-linking/update flows. Require the Employee to be non-deleted and in the permitted status.
2. Payroll self-payslip list/detail must validate the employee by ID + authenticated company before querying payslips, or use an equivalent relational predicate on every query. Preserve published and non-deleted filters.
3. TDS declaration read/write must validate the employee by ID + authenticated company before any declaration query or mutation. Keep the employee ID server-derived; never accept it from request body/path.
4. Add negative tests for a token/user whose employee belongs to another company, missing employee, deleted employee and null employee link. Assert no payslip/declaration query or write occurs.
5. Add route tests for same-company success, foreign-company denial, and no employee link. Include both Payroll endpoints and both TDS methods.
6. Review raw detail-payslip response fields and return only the approved employee-visible payslip contract.
7. Run exact-head unit/integration tests against a disposable two-company PostgreSQL fixture before marking this finding accepted.

## 4. Test inventory and limitations

- backend/test/ownership-regression.test.js: covers manager-facing payroll getPayslip run/company and employee/company predicates; no /my-payslips route coverage.
- backend/test/payroll-integration.test.js: source contains a disposable two-company payroll processing fixture and lifecycle assertions; no self-service route assertions.
- backend/test/auth-company-selection.test.js: covers tenant-indexed user/company identity selection; does not assert Employee/company equality.
- backend/test/auth-middleware.test.js: central platform-admin and JWT context tests; does not assert operational Employee/company equality.
- No TDS declaration-specific test was identified in backend/test.
- No tests, server boot, HTTP/browser request or database operation was performed. Static source and test inventory only.

## 5. Safety and change boundary

Only this audit report and the existing audit matrix/index/handoff documents were updated. No application source, test, Prisma schema, SQL or migration file was changed. No database/catalog access, SQL execution, migration, deployment, provider call, payment, credential access, upload, backup/restore or destructive operation occurred. main remains untouched; copyAllowed=false.

**Phase 105 conclusion:** Payroll self-payslips and TDS declaration endpoints rely on a JWT employee ID without independently proving that the employee belongs to the authenticated operational company. GAP-0046 remains Open; full audit and release readiness remain In Progress.
