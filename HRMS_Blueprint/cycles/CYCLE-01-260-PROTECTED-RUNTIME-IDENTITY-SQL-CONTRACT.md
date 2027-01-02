# CYCLE-01 / Batch 260 — Protected runtime identity SQL-object contract

## Scope
GAP-0002 P0. Source-level review of the existing Operational protected runtime identity migration, its SQL objects and manifest ordering.

## SQL contract reviewed
- Mapping table role_name primary key; deterministic role-name CHECK; unique tenant_id; required company_id; active flag and timestamps.
- Active-company partial lookup index.
- No fixed-schema FK to companies, because Standard Paid dedicated tenant schemas do not share one fixed company table.
- SQL STABLE SECURITY DEFINER lookup function resolves only active mapping where role_name equals PostgreSQL session_user.
- Fixed function search_path is pg_catalog, hrms_security; table reference is schema-qualified; no caller-controlled GUC or dynamic SQL.
- PUBLIC cannot access mapping table; PUBLIC has schema USAGE and function EXECUTE so an RLS predicate can call the helper without reading mapping rows.
- Migration manifest orders the protected identity foundation before the company organization integrity migration.

## Regression coverage added
- Mapping table keys/checks/index and intentional no-fixed-schema-FK contract.
- Function attributes, search_path, session_user and active-row predicate.
- No caller-controlled current_setting or dynamic SQL.
- PUBLIC table revokes and intended schema/function grants.
- Manifest ordering and explicit owner-verification dependency.

## Unresolved deployment/catalog dependency
The migration executor initially owns the mapping table and SECURITY DEFINER function unless a separately authorized ownership design changes that. Actual function owner, role memberships, effective ACLs, default privileges and catalog state are not proven from source. Verify them in disposable PostgreSQL before enabling Operational RLS; tenant runtime roles must not own or replace the function and must not gain mapping-table access.

## Boundary
No migration SQL was changed or executed. Tests were authored but not run under owner instruction. No production/customer DB, role/grant, build, Prisma or CI action occurred. Operational RLS remains NOT_ENABLED; GAP-0002 remains OPEN / P0.
