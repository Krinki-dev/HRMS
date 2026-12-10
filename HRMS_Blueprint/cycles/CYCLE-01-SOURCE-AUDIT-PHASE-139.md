# Cycle 01 — Source Audit Phase 139: Central KYC RLS upgrade-policy parity

**Date:** 2026-12-03  
**Branch:** `architecture/postgres-tenant-isolation`  
**Audited head:** `3cfc33682aac7e9be7fbb73d89254605a516d3b8`  
**Scope:** Static comparison of Central KYC RLS migration sequence, fresh-install bootstrap and policy-parity tests.

## Executive result

**GAP-0120 remains Open (P1); the earlier finding is still supported by current checked-in artifacts.** The upgrade sequence can leave a permissive tenant-context policy on `central_kyc_records` while adding a platform-admin-only policy. PostgreSQL permissive policies combine with OR, so the additional platform-only policy does not revoke the access granted by the older tenant policy.

This is a migration-artifact and test-coverage finding. It is **not** evidence that the migration was executed on production or that a live database currently has the stale policy.

## Evidence inspected at audited head

- `backend/db-migrations/20261125_central_kyc_tenant_isolation.sql`
  - Creates `central_kyc_records_tenant_policy`.
  - Policy permits platform-admin context OR `tenant_id = app.current_tenant`.
- `backend/db-migrations/20261128_central_rls_policy_completion.sql`
  - Drops `central_kyc_records_policy` and `central_kyc_records_platform_admin`.
  - Creates `central_kyc_records_platform_admin`.
  - Does **not** drop `central_kyc_records_tenant_policy`.
- `backend/prisma/central_schema.sql`
  - Fresh-install KYC policy is platform-admin-only.
  - Does not create the older tenant policy in the reviewed bootstrap section.
- `backend/test/central-rls-policy-parity.test.js`
  - Checks that the platform-only policy exists in the completion migration.
  - Does not assert that the earlier tenant policy is removed.
  - Its bootstrap parity assertion checks table/policy presence, not effective policy-set equivalence or permissive-policy semantics.
- `backend/db-migrations/README.md`
  - Describes the KYC tenant-isolation migration and the RLS completion migration as separate artifacts.
  - States that the 2026-11-28 completion migration is prepared and not executed.

## Required remediation / acceptance

1. In the final upgrade migration, explicitly drop `central_kyc_records_tenant_policy` before installing the platform-admin-only policy. Keep the intended platform-admin-only outcome consistent with fresh install.
2. Extend static parity tests to assert the legacy tenant policy is absent from the final migration state and that only the intended KYC policy is defined by both final install paths.
3. Add disposable PostgreSQL catalog/behavior tests that apply the actual upgrade sequence and fresh bootstrap separately, then compare effective `pg_policies` and test ordinary tenant, other-tenant and platform-admin access using a non-owner, non-BYPASSRLS role.
4. Do not infer production safety from source parity. Before rollout, verify actual Central catalog policy state and application-role attributes with a reviewed backup and explicit approval.

## Disposition

- Revalidated existing **GAP-0120 P1 — Central KYC RLS policy differs between bootstrap and upgrade chain**; no new GAP ID.
- GAP-0047/GAP-0048 remain separate role-ownership and general policy/bootstrap acceptance concerns; this phase does not close them.
- Static source/test/README inspection only. No tests executed, no server boot, no HTTP request, no database connection/catalog query, no SQL or migration execution.
- No application source, tests, schema, SQL, database, deployment or customer data changed.
- Protected `main` untouched. Documentation-only audit update; `copyAllowed=false`.
