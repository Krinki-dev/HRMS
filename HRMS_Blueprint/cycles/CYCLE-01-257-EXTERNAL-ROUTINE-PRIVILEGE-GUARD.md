# CYCLE-01 / Batch 257 — External routine privilege guard

## Scope
GAP-0002 P0, dedicated-schema runtime-role preflight and post-provision verification.

## Correction
The centralized `hasUnsafeRuntimeRolePrivileges` predicate now treats `external_routine_execute` as unsafe. Both the existing-role preflight and post-provision verification inspect `pg_proc` joined to `pg_namespace`, excluding the assigned tenant schema and PostgreSQL system schemas, and reject any routine for which `has_function_privilege(role, routine.oid, 'EXECUTE')` is true.

## Security rationale
The previous cross-schema object check covered tables, views, foreign tables and sequences, but not executable routines. A function or procedure in a platform/extension schema—especially a privileged SECURITY DEFINER routine—can expose an operation surface not represented by table/sequence ACL checks. Dedicated tenant roles should not retain that external execution surface.

## Regression coverage
- Unit contract: the safe baseline has `external_routine_execute=false`; setting it true is rejected.
- Source contract: the catalog query is present and its result is included in the centralized predicate used by both preflight and postcheck.
- Test execution: not run under the user's instruction.

## Explicit limitations
This is not deployed-catalog proof and does not revoke PUBLIC grants. Actual role ACL state still requires an authorized disposable PostgreSQL catalog audit. Shared-schema RLS, all-model policy activation, and the privileged `users.role` database invariant remain unresolved. No migration or live database action was performed.

## Safety
No tests, builds, Prisma commands or CI were run. No DB connection, migration execution, role/grant operation, production/customer data access, infrastructure change or deployment occurred.

Status: source correction authored; tests not run; GAP-0002 remains OPEN / P0.
