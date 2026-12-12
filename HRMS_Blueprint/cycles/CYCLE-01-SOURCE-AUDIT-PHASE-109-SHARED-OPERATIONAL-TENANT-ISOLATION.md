# Cycle 01 Phase 109 — Shared Operational tenant-isolation source audit

**Date:** 2026-12-12  
**Repository:** Krinki-dev/HRMS  
**Audited branch:** feature/employee-joining-onboarding  
**Audited source head before this documentation commit:** e2d0d392b50ef54a5e798e32d1e665849762ec9e  
**Scope:** shared PostgreSQL Operational `public` schema; authenticated company identity; current isolation test coverage.  
**Disposition:** P0 remains OPEN. This is a source/documentation audit, not a runtime penetration test or production database verification.

## 1. Executive finding

The current code distinguishes Central tenant identity from Operational company identity, and the request tenant middleware resolves a storage target before assigning `req.db`. The explicit helper `resolveCompanyId(req)` uses authenticated `req.user.companyId`; `resolveCentralTenantId(req)` separately uses Central tenant identity. This is the correct identity separation to preserve.

However, the current Operational shared-schema isolation guarantee is not proven by the existing RLS implementation or tests:

- `backend/shared/middleware/tenantSession.js` is intentionally a no-op for Operational queries.
- `backend/test/rls-tenant-isolation.test.js` tests Central `tenant_modules` and Central RLS context, not Operational employee, payroll, attendance, leave, recruitment, document or report data.
- `backend/test/ownership-regression.test.js` contains useful company-ownership regression cases, but uses in-memory mock objects and only covers selected service methods. It is not a real PostgreSQL shared-schema isolation suite.
- The current storage architecture allows Free/Trial tenants to use the shared Operational `public` schema. In that topology, database/schema selection alone cannot distinguish companies sharing the same schema. Correctness depends on complete company-level scoping, trusted company identity propagation, relational integrity and safe worker/export/raw-SQL behavior.

This does **not** establish that a cross-company exploit has been reproduced. It establishes that the current evidence is insufficient to approve the shared-schema production isolation claim.

## 2. Source evidence inspected

| Source | Verified observation | Limitation |
|---|---|---|
| `backend/shared/utils/tenantIdentity.js` | Explicitly separates `companyId` (Operational `companies.id`) from `centralTenantId` (Central `tenants.id`). Legacy `tenantId` is treated as an Operational company claim only when `companyId` is absent. | Helper-level behavior does not prove every token issuer, refresh path, route, worker or socket preserves the contract. |
| `backend/shared/utils/tenantResolver.js` | `resolveCompanyId` requires `req.user.companyId`; `resolveCentralTenantId` has a distinct Central-tenant path. | Compatibility export `resolveTenantId` aliases `resolveCompanyId`; remaining callers must be inventoried to prevent semantic ambiguity. |
| `backend/shared/middleware/tenant.js` | Resolves a Central tenant, calls `resolveTenantDB(tenant)`, and assigns `req.db` plus `req.tenant`. Operational company identity is not the Central tenant ID. | This is storage routing, not proof that every query inside a shared schema is company-scoped. |
| `backend/shared/middleware/tenantSession.js` | Explicit no-op; its comments describe Operational isolation by tenant-specific database/schema and Central-only transaction-scoped RLS. | The comment's separate-storage assumption does not prove shared-public company isolation. Do not add a bare `SET LOCAL` middleware call; any RLS context must be set in the same transaction as the protected query. |
| `backend/test/rls-tenant-isolation.test.js` | Uses Central generated client and `tenant_modules`; test skips if `RLS_TEST_APP_DATABASE_URL` is absent. | It does not test Operational shared-schema isolation. A green overall test count may still include this skipped integration test. |
| `backend/test/ownership-regression.test.js` | Includes selected negative ownership tests for holidays, employee bank/document child operations, payroll payslips/bonuses and training detail. | Mock-based and selective; does not exercise actual PostgreSQL policies/constraints or the full module/worker/export surface. |

## 3. Required P0 audit work — do not treat this list as completed

### A. Identity and request-boundary inventory
1. Inventory every token creation, refresh, legacy-token compatibility, user/company switch and platform-admin selection path.
2. Prove ordinary HR users cannot select or override `companyId` using request body, query, header, hostname or arbitrary `req.tenant` values.
3. Prove platform-admin selected-company access is explicit, authorized, audited and cannot bleed into ordinary user context.
4. Inventory all uses of `req.user.tenantId`, `req.tenant.id`, `resolveTenantId` and direct `companyId` extraction. Classify Central vs Operational semantics.

### B. Operational table and query inventory
For every Prisma model/table and every mounted route/service:
- List/read/detail/search/aggregate/count queries.
- Create/update/upsert/delete/bulk operations.
- Nested includes, relation filters, joins and raw SQL.
- CSV/XLSX/PDF exports, dashboards, reports and scheduled delivery.
- Imports, file/document metadata and download URL creation.
- Background queues, cron tasks, notifications, WebSockets and automation workers.

For each operation record: trusted company source; primary `company_id` predicate or verified company-owned parent; child-object ownership validation; transaction boundary; audit behavior; negative A/B test.

### C. Relational integrity
1. Identify every tenant-owned parent/child relation currently enforced only by a single-column ID foreign key.
2. Profile existing data before proposing composite `(company_id, id)` constraints.
3. Design constraints and migration only after canonical Operational migration history exists and populated-data validation is proven.
4. Do not blindly add RLS to all Operational tables: first design policies compatible with actual connection role, Prisma transaction boundaries, worker context and all supported topologies. Any RLS session context must be transaction-local and applied in the same transaction as protected statements.

### D. Adversarial PostgreSQL integration
Use a disposable PostgreSQL 16 database, not production/customer data. Create at least companies A and B with colliding/related test data. Run through the same restricted application role used by the app. Prove:
- A cannot read, search, count, aggregate or export B records.
- A cannot update/delete B parent or child records, including by guessed UUID.
- A cannot attach B employee, department, branch, designation, job, shift, payroll run, document, file or other referenced object.
- Nested includes, raw SQL, report joins, imports and background jobs preserve company scope.
- Concurrent requests and pooled connections do not leak context.
- Missing company context fails closed.
- Dedicated-schema and dedicated-database modes retain their own acceptance coverage without regressing shared-schema behavior.

Tests must assert both positive same-company operations and negative cross-company operations. A test that only observes zero rows because a query is silently denied is not sufficient where the application is expected to succeed for the owning company.

## 4. Immediate implementation sequence

1. Finish a deterministic source inventory and record findings with exact file/method references; avoid broad unreviewed search-and-replace.
2. Fix highest-risk routes/services with small, focused changes and two-company regression tests.
3. Build reusable test fixtures against disposable PostgreSQL and execute the suite under the restricted application role.
4. Add missing relational constraints only after data profiling and the canonical migration path is ready.
5. Update the deployment guide, migration plan, risk register and this handoff after each verified increment.
6. Keep the shared-public SaaS release gate blocked until the full matrix passes.

## 5. Acceptance criteria for closing the P0 gate

- Exhaustive inventory covers every Operational model and all route/service/worker/export/raw-SQL access paths, with no unexplained omissions.
- Every tenant-owned read and write is scoped to trusted Operational `companyId`, or to a parent object whose company ownership is proven in the same safe operation/transaction.
- Cross-company reference assignment is rejected at service and database-integrity boundaries where feasible.
- Real PostgreSQL A/B tests pass under the production-equivalent restricted application role; no relevant tests are skipped.
- Concurrent pooled requests, background execution, exports and raw SQL are included.
- Exact-head CI passes and evidence is attached to the commit.
- Deployment and operator documentation describes only behavior actually verified.

## 6. Safety and status

- No production/customer database was connected to or modified.
- No migration, deployment, payment, credential or destructive operation was performed.
- No application source or test code was changed in this phase.
- PR #7 remains Draft; `main` remains untouched.
- GAP-0002 / shared Operational tenant isolation remains **P0 / OPEN**.
