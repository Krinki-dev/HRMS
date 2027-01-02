# CYCLE-01-261 — GAP-0002 Operational Tenant RLS Policy Source Set

Date: 2027-01-02  
Status: Source implementation authored; database execution and certification blocked  
PR: #35

## Objective

Author a complete Operational Row-Level Security policy set from the 91-model ownership inventory, using the protected PostgreSQL login identity mapping rather than caller-controlled session variables.

## Implemented

- Added `backend/db-migrations/operational/20270101140000_operational_tenant_rls_policies.sql` and registered it after the protected runtime identity and company-integrity migrations.
- Added an atomic preflight for all 91 expected Operational tables and the protected runtime company lookup function.
- Every one of the 91 tables receives both `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY`.
- `companies` is scoped by its root `id`; direct company-owned tables are scoped by `company_id`.
- All 30 inherited tables use every recorded parent path, with each path terminating at a direct company-owned parent. Multiple parent guards are AND-composed.
- `temp_auth_tokens` and `compoff_records` use explicit parent lookups through `users` and `employees`; orphan rows fail closed even though catalog FK proof remains outstanding.
- `roles` has separate command-specific policies: global system roles may be read, but only company-owned roles may be inserted, updated or deleted.
- `pt_slabs`, `lwf_rules`, `portal_urls`, `sync_conflict_logs` and `system_logs` receive explicit deny policies until their ownership/access contracts are resolved.
- Added source-level regression tests in `backend/test/operational-rls-policy-migration.test.js`.

## Verification

- Source inventory and Prisma schema both declare 91 models.
- Migration source contains 91 ENABLE statements, 91 FORCE statements and 94 command-specific policy declarations.
- The policy source follows the protected runtime identity and company reference integrity foundations, but is intentionally held out of the release manifest.
- The new tests were authored but not executed, per owner instruction.
- No PostgreSQL connection, migration, catalog query, build, Prisma generation or CI run was performed.
- No production/customer DB, runtime role, grant, deployment or infrastructure was changed.

## Remaining certification gates

1. Apply and inspect the migration only in a disposable PostgreSQL environment after confirming baseline and catalog parity.
2. Verify actual function owner, effective function/table/schema grants, default privileges, runtime role membership, ownership and `BYPASSRLS` status.
3. Run adversarial two-company read/insert/update/delete tests for direct, inherited and logical-parent tables, including no-context and inactive-mapping cases.
4. Complete the separate database guard for `users.role`, preserving the valid global-system-role exception.
5. Complete shared-schema runtime-role provisioning and request routing so every shared-schema connection authenticates as its own mapped login role. Until then, unmapped connections are denied by the policies.
6. Reconcile global-reference and retained platform-only table access requirements; current policies intentionally deny tenant runtime access.

## State

The source-level RLS policy set is authored, but Operational RLS is **NOT ENABLED** in any database. It is not in the release manifest: applying FORCE RLS to the shared schema before each shared tenant has a distinct PostgreSQL login mapped through `session_user` would lock out current shared tenants using the generic database login. GAP-0002 remains **OPEN / P0**. This batch does not authorize production migration, runtime role changes, grants, deployment or PR merge.
