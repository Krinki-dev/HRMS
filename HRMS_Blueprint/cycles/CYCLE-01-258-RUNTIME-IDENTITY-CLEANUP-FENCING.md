# CYCLE-01 / Batch 258 — Runtime identity cleanup row-version fencing

## Scope
GAP-0002 P0; correction to the existing dedicated-schema runtime identity binding and provisioning-failure cleanup lifecycle.

## Existing race
The Central provisioning lease can expire while an earlier worker is still running. A later worker can claim the tenant and rebind the same deterministic PostgreSQL login role. If the earlier worker then fails during Central credential persistence, its cleanup previously matched only the stable role/tenant/company tuple and could deactivate the later worker's fresh mapping.

## Correction
- The protected mapping bind statement returns `xmin::text AS binding_version` with the activated row.
- The provisioning worker retains the exact version returned by its bind operation.
- Failure cleanup passes that version to `deactivateTenantRuntimeRole`.
- Deactivation requires role name, tenant UUID, company UUID, active state and exact `xmin::text` match. A newer row version is not deactivated.
- Missing/invalid version token fails closed before SQL is issued.

## Regression coverage
- Bind result carries the row-version token.
- Deactivation SQL is fenced by the exact token.
- Stale token returns a zero-row no-op.
- Missing token is rejected.
- Production source contract checks bind-to-cleanup propagation.
- Tests were authored but not run under the user's instruction.

## Compatibility and safety
No schema migration is needed; PostgreSQL already exposes `xmin` as a system column. This token is used only as a short-lived concurrency fence, not as a durable business identifier. The correction does not alter the Central lease protocol or any tenant mapping values.

No database, migration, role/grant, production, build, Prisma or CI operation was performed. Operational RLS remains disabled and GAP-0002 remains OPEN / P0.
