# Cycle 01 — Phase 54 source audit: Central KYC identity and scalar ownership

**Date:** 2026-11-30  
**Repository:** `Krinki-dev/HRMS`  
**Branch:** `architecture/postgres-tenant-isolation`  
**Starting head:** `cac0a06bcab885d4cfd32e3e190a7349dd30fda0`  
**Scope:** Read-only source review of Central KYC tenant isolation, operational employee linking, duplicate KYC route mounts, migration inventory limitations, audit context and focused test coverage.

## 1. Executive result

Phase 54 confirmed one new cross-company ownership defect in the mounted KYC employee-link workflow.

**GAP-0109 P1 — KYC employee link does not validate operational company ownership.** Both registered KYC route implementations accept a caller-supplied `employeeId`, resolve the KYC record using the authenticated Central tenant ID, and call `linkKycToEmployee(centralTenantId, kycId, employeeId)`. Neither checks that the employee exists in `req.db` with `company_id = req.user.companyId`. The Central record stores only the operational employee UUID, not the operational company UUID. In a workspace with multiple legal companies, a KYC record can therefore be linked to an employee ID belonging to another company in the same tenant; arbitrary/nonexistent employee IDs are also not rejected by the link helper. The operation is tenant-scoped, but not company-scoped.

This is a source-confirmed missing ownership validation; no exploit request or runtime test was executed. Keep it open until a company-bound link contract and regression tests are implemented.

## 2. Central tenant identity vs operational company identity

Files inspected:
- `backend/shared/utils/tenantResolver.js`
- `backend/shared/middleware/auth.js`
- `backend/shared/utils/centralDb.js`
- `backend/shared/utils/rlsContext.js`
- `backend/prisma/central.prisma`
- `backend/db-migrations/20261125_central_kyc_tenant_isolation.sql`
- `backend/db-migrations/20261125_central_kyc_employee_link.sql`

Positive controls:
- `resolveCentralTenantId(req)` returns `req.user.centralTenantId` for ordinary users and the resolved `req.tenant.id` for platform admins; it does not fall back to the operational company ID.
- `resolveCompanyId(req)` explicitly requires `req.user.companyId`.
- Auth middleware populates `companyId` and `centralTenantId` as separate properties.
- Central KYC lookup/create/upsert helpers require a Central tenant ID, query by `tenant_id`, and use `withTenantRLS` to set the RLS context and execute the query in the same transaction.
- The Central KYC isolation migration adds `tenant_id`, changes uniqueness to tenant + Aadhaar hash, and leaves pre-existing tenantless records unassigned rather than guessing their owner. The employee-link migration explicitly notes that `employee_id` belongs to a tenant database and cannot have a cross-database FK.

These controls prevent confusing the two UUID domains during Central KYC lookup. They do not prove that the linked employee belongs to the authenticated operational company.

## 3. KYC employee-link route trace

Files inspected:
- `backend/modules/automation/index.js`
- `backend/modules/automation/kyc/kyc.routes.js`
- `backend/modules/automation/automation.routes.js`
- `backend/server.js`
- `backend/shared/utils/centralDb.js`

The standard automation index mounts the nested KYC router at `/kyc`, and the server mounts the automation index at `/api/v1/automation`. The nested route is therefore active at `POST /api/v1/automation/kyc/:kycId/link`.

The root automation router is mounted before the nested KYC router and also contains a legacy KYC link route at `POST /api/v1/automation/kyc/:kycId/link`; it is mounted before the nested router and defines the same effective path. The root route normally handles and terminates the matching request before Express reaches the nested route; both registered handlers nevertheless contain the same missing employee-company validation. The route implementations require an HR role and verify that the KYC record belongs to the authenticated Central tenant, but do not query the operational employee table before writing the employee UUID.

`centralDb.linkKycToEmployee` performs an update constrained by Central `tenant_id` and KYC record ID. It does not verify employee existence or ownership. Central `central_kyc_records` stores `employee_id` as a scalar UUID with no cross-database FK and no `company_id` link field.

**Required remediation design (not implemented):**
1. Before linking, query the operational database for the requested employee using both employee ID and authenticated `companyId`; reject missing, deleted or foreign-company employees.
2. Decide how Central KYC records retain company-level link ownership in a multi-company workspace. A bare `employee_id` is insufficient to make the link's company context explicit; consider persisting the operational `company_id` with the link, with an appropriate reviewed uniqueness/consistency rule.
3. Apply the same contract to both route paths or remove/delegate the duplicate legacy path only after caller/API compatibility review.
4. Add tests for same-company success, foreign-company rejection, nonexistent/deleted employee rejection, tenant mismatch, and multi-company workspace behavior.

## 4. Audit writer and identity context

The KYC route audit helpers write operational `company_id` and actor `user_id`; this is a positive control for the audit event itself. The audit event does not substitute for validating the employee link.

The Phase 53 findings remain:
- Active inspected employee, employee-update-request, attendance and automation/KYC audit writers include company and actor context.
- Generic `backend/shared/utils/auditLog.js` remains a legacy/dormant risk: it omits company ID and uses field names inconsistent with the current Prisma audit model; no active branch-local caller was established.
- GAP-0108 remains open: audit-log list/count lacks authenticated company scope.

This phase did not complete the exhaustive audit-writer scan across every backend source file. Platform/Central writer inventory and nullable company context remain partially assessed.

## 5. Scalar-reference migration inventory

Files inspected:
- `backend/modules/platform/tenantMigrationInventory.js`
- `backend/test/tenant-migration-inventory.test.js`
- `backend/prisma/central.prisma`
- `backend/db-migrations/20261125_central_kyc_employee_link.sql`

The operational migration inventory still classifies direct ownership through `company_id` and dependent ownership through declared validated foreign keys. It does not discover or validate logical scalar references merely because a column name ends in `_id`. The Central KYC `employee_id` is intentionally a cross-database scalar reference, so it cannot be certified by an operational-schema FK traversal. It requires an explicit reviewed reference-manifest entry and runtime ownership validation at the write boundary.

Existing GAP-0102 P2 remains open; inventory stays `inventoryOnly: true` and `copyAllowed: false`. No inventory or database connection was run.

## 6. Test coverage and verification

- `backend/test/central-kyc-tenant-isolation.test.js` was inspected. It asserts that KYC helper APIs reject a missing Central tenant ID. It does not test employee existence/company ownership in `linkKycToEmployee`.
- `backend/test/tenant-migration-inventory.test.js` was inspected. It covers declared-FK ownership classification and deliberately unclassified tables; it does not establish a complete scalar logical-reference manifest.
- Both tests were inspected, not executed.
- Exact starting-head GitHub combined status returned no status entries; commit-associated workflow-run lookup returned no runs. This is **no CI evidence**, not a pass.
- No runtime request, tenant database, Central database, SQL/DDL, migration, deployment, payment, credential or destructive operation was performed.

## 7. Updated risk posture

- **GAP-0109 P1 — Open:** KYC employee link accepts an employee UUID without proving same-company ownership; Central link stores no operational company context.
- **GAP-0108 P1 — Open:** audit-log list/count lacks authenticated company scope.
- **GAP-0046 P1 — Open:** employee create/update parent references lack same-company validation.
- **GAP-0102 P2 — Open:** migration inventory does not certify scalar logical references without declared FKs.
- **GAP-0107 P2 — Open:** payroll does not persist payslip linkage for consumed leave encashments.
- Central tenant/company identity separation is present in auth/resolver/KYC lookup helpers, but cross-company employee-link validation is incomplete.
- Full audit-writer inventory, 82-model scalar-reference manifest and runtime PostgreSQL verification remain incomplete.

## 8. Next batch

1. Continue the exhaustive audit-writer inventory, especially Central/platform audit events and nullable company IDs.
2. Continue scalar-reference tracing across the remaining operational models and connect each candidate to active readers/writers/routes.
3. Review platform automation and KYC worker/task ownership context, including every path that writes Central KYC or links operational IDs.
4. Add no application code until the complete audit and task-level implementation plans are verified.
5. Keep GAP-0109, GAP-0108, GAP-0046 and GAP-0102 open pending implementation and tests.

**Safety:** Documentation-only phase. No application code changed. No tests executed. No database or production operation performed. `main` untouched.
