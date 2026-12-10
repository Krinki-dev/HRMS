# Phase 140 — GAP-0120 Central KYC RLS and uniqueness correction

**Date:** 2026-12-03  
**Repository:** `Krinki-dev/HRMS`  
**Branch:** `architecture/postgres-tenant-isolation`  
**Finding:** GAP-0120 P1  
**Status:** Implemented — Awaiting Verification

## 1. Correct design contract

Current KYC application code in `backend/shared/utils/centralDb.js` uses `withTenantRLS(centralPrisma, tenantId, ...)` and explicitly predicates reads/writes on `tenant_id`. The 2026-11-25 tenant-isolation migration also creates a tenant-aware policy. Therefore the supported contract is tenant-owned KYC records:

- Tenant context can access only rows whose `tenant_id` matches `app.current_tenant`.
- Platform-admin context can access all KYC rows.
- Legacy rows with `tenant_id IS NULL` are not visible to tenant contexts.
- Aadhaar hashes are unique within a tenant, not globally across unrelated tenants.

This preserves the current KYC helper behavior and the tenant ownership boundary rather than changing tenant-facing handlers to platform-admin access.

## 2. Code and migration changes

- `backend/db-migrations/20261128_central_rls_policy_completion.sql`: explicitly drops the historical KYC policy variants and creates one tenant-scoped `central_kyc_records_tenant_policy` with platform-admin OR matching-tenant predicates in both USING and WITH CHECK.
- `backend/prisma/central_schema.sql`: fresh install now creates the same tenant-scoped policy.
- `backend/prisma/central_schema.sql`: removes global `aadhaar_hash UNIQUE` and creates composite unique index `(tenant_id, aadhaar_hash)`.
- `backend/shared/utils/rlsContext.js`: documents KYC under tenant RLS context, consistent with the service helper.
- `backend/prisma/central.prisma` already declared composite `@@unique([tenant_id, aadhaar_hash])`; no Prisma model change was needed.

## 3. Regression tests and CI

- Static parity test checks the tenant-scoped policy exists in both install paths, platform-only legacy policy is absent, and Prisma/bootstrap/upgrade uniqueness is composite.
- New `central-rls-policy-upgrade.integration.test.js` uses the PostgreSQL `pg` client with a non-owner, non-superuser, non-BYPASSRLS role.
- Disposable CI applies `20261125_central_kyc_tenant_isolation.sql` followed by `20261128_central_rls_policy_completion.sql` in the upgrade database, and executes the complete `central_schema.sql` in a separate fresh database. Both are seeded with Tenant A, Tenant B and a legacy NULL-tenant row.
- Behavior assertions cover one effective KYC policy in `pg_policies`, Tenant A/B read isolation, own-row insert/update, no update of a foreign-tenant row, legacy NULL invisibility, platform-admin visibility, and same Aadhaar hash coexisting across different tenants.

## 4. Verification status and remaining gates

- Source files and CI configuration were committed to the working branch.
- GitHub Actions was observed starting for the implementation head; no successful result is claimed in this report.
- The live disposable PostgreSQL integration tests for both the upgrade sequence and full fresh SQL bootstrap must pass at the exact current head. Both paths now run the same non-owner behavioral assertions.
- Production Central role attributes and live `pg_policies` are not inspected. No production/customer database, migration, backup or deployment operation was performed.
- GAP-0120 must remain **Implemented — Awaiting Verification**, not Verified Closed, until these acceptance gates are evidenced.

## 5. Changed files

- `backend/db-migrations/20261128_central_rls_policy_completion.sql`
- `backend/prisma/central_schema.sql`
- `backend/shared/utils/rlsContext.js`
- `backend/test/central-rls-policy-parity.test.js`
- `backend/test/central-rls-policy-upgrade.integration.test.js`
- `backend/test/ci/central-rls-seed.sql`
- `backend/test/README.md`
- `.github/workflows/backend-tests.yml`
- GAP register, status matrix, risk register, tracker, handoff and index

No protected `main` changes. No customer data or production database accessed.
