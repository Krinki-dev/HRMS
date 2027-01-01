# GAP-0002 — Batch 234: Dedicated-schema runtime-role provisioner

**Date:** 2027-01-01  
**Branch:** `audit/platform-admin-and-deployment-readiness-2026-12-31`  
**Parent:** `b824414ac54932aaf4b1bdea13bf425ad373ea17`

## Source corrections

- Added `tenantRuntimeRoleProvisioner.js` for the Standard Paid / managed PostgreSQL `dedicated_schema` tier only.
- Runtime role names are deterministic and tenant-scoped. Credentials are generated with cryptographic randomness and the complete runtime URL is encrypted before persistence in Central.
- Provisioning claims are bounded by a five-minute lease and a five-attempt limit. Claim, completion and failure transitions are token-bound so a stale worker cannot overwrite a newer claim.
- Role creation/rotation is idempotent only for a role carrying the exact HRMS tenant marker. Existing name collisions, unsafe role attributes, memberships, or object ownership fail closed.
- Provisioned roles are explicitly non-superuser, non-createdb, non-createrole, non-replication, non-BYPASSRLS and NOINHERIT. Grants are restricted to the tenant's dedicated schema, its tables and sequences; default privileges are set for the schema owner. The role receives no schema CREATE privilege and cannot own protected objects.
- Shared-schema Free/Trial provisioning is deliberately not implemented here. It remains blocked until the full Operational RLS policy set and protected role-to-company identity mapping are in place. Customer-managed DBs and dedicated Enterprise databases are not changed.
- Added Central migration 24 for runtime-role lease/attempt metadata and aligned the Central Prisma schema and clean-install baseline.
- Added pure contract tests for deterministic role identity and runtime URL construction. Per owner instruction, tests/builds/Prisma validation or generation/CI were not run.

## Safety and remaining boundary

- No database connection was made by this code-correction batch, no PostgreSQL role/grant was executed, no migration was applied, and no production/customer infrastructure or data was accessed.
- The provisioner is a callable lifecycle service, not yet wired into tenant registration or a background worker. Managed Free/Trial registration therefore remains fail-closed as intended. Dedicated-schema activation must not be enabled until the allocation and complete release path call this service and verify the complete RLS/privilege contract.
- GAP-0002 remains OPEN / P0. Next work: protected shared-schema identity mapping + full RLS inventory/enablement and integration of lifecycle orchestration without weakening the registration gate.

