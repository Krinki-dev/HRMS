# CYCLE-01-256 — GAP-0002 Runtime-role external-schema privilege guard

**Date:** 2027-01-02  
**Branch:** `audit/platform-admin-and-deployment-readiness-2026-12-31`  
**Scope:** Dedicated-schema runtime-role privilege preflight and post-provision verification.

## Correction

The centralized `hasUnsafeRuntimeRolePrivileges(role)` predicate now rejects `external_schema_create`. Both role-state queries detect `CREATE` on any schema other than the assigned tenant schema, excluding PostgreSQL's `pg_catalog` and `information_schema` namespaces. The existing explicit target-schema, `public`-schema and database CREATE checks remain in place.

This closes a privilege gap where a runtime login might retain CREATE on a custom schema outside its tenant schema even though it has no external table/sequence DML privileges. The check is applied both before altering/reusing an existing role and after provisioning.

## Regression coverage

- `backend/test/tenant-runtime-role-provisioner.test.js` treats `external_schema_create=true` as unsafe and keeps the safe fixture explicitly false.
- `backend/test/tenant-ownership-path-contract.test.js` asserts the schema privilege query and shared predicate wiring.
- Tests were authored but not executed under the current user instruction.

## Boundary

No database role/catalog was inspected or changed; no grants, migration, RLS policy, shared-schema role, production/customer DB or infrastructure operation occurred. GAP-0002 remains OPEN/P0; Operational RLS remains NOT_ENABLED.
