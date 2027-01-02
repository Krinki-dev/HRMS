# Cycle 231 — Central tenant runtime-role credential contract

**Date:** 2027-01-01  
**Scope:** GAP-0002 Operational Tenant Isolation — prerequisite contract only  
**Status:** Source change committed; CI and PostgreSQL integration pending. Not production-applied.

## Changes

- Added `backend/db-migrations/central/20270101100000_tenant_runtime_role_credentials.sql` and registered it as Central migration 23.
- Added separate Central tenant fields for the managed runtime connection:
  - `runtime_db_url_enc` — encrypted managed-runtime PostgreSQL URL.
  - `runtime_role_name` — least-privilege runtime role identifier.
  - `runtime_role_status` — constrained lifecycle state.
  - `runtime_role_generation`, provisioned/rotated timestamps and a non-secret error code.
- Mirrored the fields in `backend/prisma/central.prisma`, the checked-in generated Central Prisma schema, and `backend/prisma/central_schema.sql`.
- Updated the migration README count from 22 to 23 Central migrations.

## Security boundary

The new credential field is deliberately separate from `db_url`. Existing `db_url` semantics for customer-managed PostgreSQL and their outbound-host/TLS gates are unchanged. The migration does not create PostgreSQL roles, grant privileges, change any tenant's connection, or enable RLS. Existing tenants default to `not_configured`; no runtime-routing behavior has been switched on.

## Verification

- Source-level consistency was reviewed against the current Central Prisma model, canonical bootstrap SQL, and ordered Central manifest.
- CI has not yet reported results for this commit.
- No Prisma generation, migration execution, database connection, role provisioning, production deployment or customer-data operation was performed.

## Next batch

1. Add Central contract tests for status/generation constraints and migration/bootstrap parity.
2. Implement a provisioning-only service using a dedicated administrative connection, with role name validation, transaction-safe grants, non-owner/non-BYPASSRLS guarantees and encrypted credential persistence.
3. Only after provisioning tests pass, wire managed-cloud tenant resolution to the runtime credential and fail closed for a managed tenant whose role is not ready.
4. Build and test the complete Operational RLS policy matrix before any RLS migration is eligible for deployment.

## Follow-up correction

- The first CI run failed only because two existing manifest tests still expected 22 Central migrations; actual manifest count was 23. The failing assertions were in `backend/test/migration-manifests.test.js` and `backend/test/migration-runner.test.js`.
- Updated both counts to 23 and added `backend/test/tenant-runtime-role-contract.test.js` to assert field parity across Central Prisma, generated schema, fresh-install SQL, migration SQL and manifest registration, and to guard separation from customer-managed `db_url`.
- Exact follow-up head: `2fce222581db799ab5241acb4ced5165e8d36569`. Four CI checks have started again; results are pending.

- A further fresh-install parity review found the migration's partial status index was not yet present in `central_schema.sql`. Added the same `tenants_runtime_role_status_idx` definition to the fresh-install baseline and asserted it in the contract test. This keeps upgrade and clean-install schema objects aligned.
- Latest source head after this correction: `24b017999c6ba12659cf7bffe70e2096ac037c14`; CI for the preceding code head was still in progress when this note was written.
