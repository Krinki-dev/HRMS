# CYCLE-01 / Batch 259 — Runtime identity mapping transactional lifecycle

## Scope
GAP-0002 P0. Complete source-level review and regression-contract coverage of the existing dedicated-schema runtime identity mapping bind/deactivate lifecycle.

## Reviewed lifecycle
- Validate tenant UUID, Operational company UUID and deterministic HRMS runtime role name before SQL.
- Open a transaction and acquire a transaction-scoped advisory lock keyed by the deterministic role name.
- Lock the existing mapping row before evaluating its tenant/company binding.
- Reject a role already bound to a different tenant or company before attempting the upsert.
- Activate or refresh the same tenant/company mapping and return the exact PostgreSQL xmin row-version token.
- Commit successful binds; attempt rollback on any failure while preserving the original error.
- Require the exact role, tenant, company and binding-version tuple for deactivation; stale versions are zero-row no-ops.

## Regression additions
- Fresh mapping activation returns the row-version token and commits.
- Cross-tenant binding collision rejects and rolls back without issuing the mapping INSERT.
- Mapping write failure attempts rollback and preserves the database error code.
- Missing provisioning client rejects before transaction start.
- Source-contract test asserts transaction, advisory lock, row lock, conflict guard, version return, commit/rollback and fenced cleanup.

## Boundary
Tests were authored but not run under the user's instruction. No production/customer database, PostgreSQL catalog, role/grant, migration, build, Prisma or CI action was performed. These source/mock contracts do not prove live PostgreSQL behavior or deployed ACL state. Operational RLS remains NOT_ENABLED; shared-schema provisioning remains gated; GAP-0002 remains OPEN / P0.
