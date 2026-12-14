# Cycle 01 Phase 112 — Operational PostgreSQL isolation CI coverage audit

**Date:** 2026-12-14  
**Repository:** Krinki-dev/HRMS  
**Branch:** feature/employee-joining-onboarding  
**Audited source head:** c650772811fedb5d1b05613b7d69d1b796a97ea0  
**Scope:** distinguish real PostgreSQL operational isolation evidence from Central RLS and mock-based ownership tests.  
**Disposition:** GAP-0002 remains P0 / OPEN. This audit does not authorize merge, deployment or production database access.

## 1. Exact CI status at audit time

All five GitHub Actions checks associated with PR #7 head c650772811fedb5d1b05613b7d69d1b796a97ea0 completed successfully:

- Backend Tests — run 48953119679
- Frontend Build — run 48953119727
- Tenant Migration PostgreSQL Integration — run 48953119721
- Infrastructure Compose Validation — run 48953119684
- Tenant PostgreSQL Baseline Generation — run 48953119656

This confirms the configured jobs passed. It does not mean every optional test was executed or that shared Operational isolation is proven.

## 2. Verified coverage boundaries

### Central database RLS

The backend workflow provisions PostgreSQL 16 and explicitly:
- applies Central RLS policies;
- creates/seeds the Central RLS fixtures;
- supplies restricted `hrms_app` URLs to Central RLS tests;
- exercises the Central `tenant_modules` and Central KYC policy paths.

The `rls-tenant-isolation.test.js` and `central-rls-policy-upgrade.integration.test.js` suites concern Central/platform tables. They are not evidence of Operational employee/payroll/attendance row isolation.

### Operational company ownership

The workflow also supplies a disposable Operational PostgreSQL database to payroll and compliance integration tests. These are valuable real-PostgreSQL checks, but the configured Operational URLs use the PostgreSQL `postgres` superuser. They validate service-level company predicates and relational behavior; they do not validate least-privilege Operational role grants or Operational RLS.

Selected module ownership suites (assets, attendance, leave, performance, training and general ownership regressions) use mocked Prisma delegates. They validate expected query shapes and early rejection paths, but cannot establish actual PostgreSQL behavior for joins, constraints, raw SQL, pooled connections or every route.

The CI test runner invokes `npm test`, so the workflow's successful status alone does not identify which environment-gated tests ran versus skipped. Test output must be examined or a dedicated required integration command added before using a green badge as proof of a particular integration matrix.

## 3. Source facts confirmed

- `backend/shared/middleware/tenantSession.js` is intentionally a no-op for Operational requests.
- `backend/shared/utils/tenantResolver.js` separates Operational `companyId` from Central `centralTenantId`.
- `backend/shared/utils/tenantIdentity.js` preserves the legacy token rule: legacy `tenantId` is an Operational company ID only when `companyId` is absent; it must not be reinterpreted as Central tenant identity.
- `backend/shared/utils/rlsContext.js` correctly scopes Central RLS context and protected queries to one transaction.
- `backend/test/operational-company-identity-postgres.integration.test.js` validates uniqueness and immutability of Central-to-Operational company mapping; it is not a full Operational A/B data-isolation test.
- `backend/test/payroll-integration.test.js` documents `company_id` as the payroll-level isolation boundary within a shared tenant database.
- `backend/test/compliance-integration.test.js` documents a previously found missing-company-filter leak in compliance summaries and its regression coverage.

## 4. Required next implementation tranche

1. Add a dedicated Operational PostgreSQL integration fixture with two companies A/B and the same restricted non-owner application role used by the application deployment.
2. Make that integration command mandatory in CI and fail if it is skipped. Keep Central RLS tests separate.
3. Exercise positive same-company and negative cross-company reads/writes for each high-risk module, including nested relations, child records, guessed UUIDs, exports/reports, and raw SQL.
4. Extend the inventory to recruitment, employee documents, payroll, compliance, attendance, leave, assets, performance, training, notifications/WebSockets, imports and background jobs. Record exact route/service/query entry points and evidence.
5. Profile and test composite company-scoped relational constraints only after the canonical Operational migration chain is reviewed. Do not add a request middleware `SET LOCAL` shortcut; any transaction-local context must share the transaction with every protected query.
6. Update the deployment guide and risk register with each tested topology and role configuration.

## 5. Release decision

GAP-0002 remains P0 / OPEN. Shared Operational `public` schema must not be represented as production-safe until the complete two-company PostgreSQL matrix passes. The baseline-generation workflow remains review-only; its generated Prisma SQL does not supply RLS policies, functions, triggers, grants, extensions or custom types. No production/customer database was accessed or changed. PR #7 remains Draft; `main` is untouched.


## 6. Partial remediation started — restricted Operational role

On 2026-12-14, CI was changed so the payroll and compliance PostgreSQL integration tests connect as `hrms_operational_app`, not the PostgreSQL superuser. The new setup script grants schema usage and table/sequence DML, then asserts the role is not superuser, database/role creator or `BYPASSRLS`. Added `backend/test/operational-restricted-role.integration.test.js` to verify the actual test connection is the expected non-owner role and has only the intended runtime-level access.

Commits: `3af5ac4` (role setup), `cd745cd` (workflow wiring), `e02aec6` (operator test documentation), `64a168f` (role assertion integration test). CI on head `64a168fd0da4d2dd5083adb20a5487e54dcfebab` is queued; do not mark this tranche verified until all checks complete. This improves least-privilege test realism but does not add Operational RLS or close GAP-0002.
