# CYCLE-01-262 — GAP-0002 Shared Runtime Identity and RLS Enforcement Completion

Date: 2027-01-02  
Status: Source implementation authored; rollout and PostgreSQL certification pending  
PR: #35

## Scope

Continue GAP-0002 without switching gaps. Complete the source-level runtime identity lifecycle and the remaining database guard/postflight work needed to make the 91-model Operational RLS policy set deployable.

## Source changes

### Runtime identity provisioning
- The provisioner now supports both managed-cloud `shared` and `dedicated_schema` allocations.
- Shared tenants are pinned to `public`; dedicated-schema tenants are pinned to `tenant_<immutable tenant UUID>`.
- Both paths use the deterministic `hrms_rt_<tenant UUID hex>` login and bind `session_user` to the exact Central tenant UUID and Operational company UUID before storing encrypted runtime credentials and marking the role ready.
- Shared roles receive DML only on the exact 91 inventoried Operational tables and privileges only on their owned sequences. They receive no shared-schema default privileges and no grants on migration ledgers or SQL-only objects.
- The protected `current_runtime_company_id()` helper is the sole allowed external routine in the runtime-role privilege preflight; other external routine access remains rejected.
- New managed-cloud registration now moves storage to ready while keeping the tenant inactive, provisions the runtime identity and credential, then activates the tenant/admin index only when runtime role status is ready.
- Failed runtime-role provisioning leaves the tenant inactive and retryable.

### Existing tenant pre-stage
- Added `backend/scripts/provision-tenant-runtime-roles.js`.
- Default is dry-run. Actual provisioning requires both `--apply` and `TENANT_RUNTIME_ROLE_PROVISIONING_ENABLED=true`.
- It handles existing active/inactive cloud tenants with shared or dedicated-schema allocations and checks whether any active managed tenant remains without a ready runtime role.
- Script has not been executed.

### users.role database guard
- The RLS migration preflights existing user-role assignments and role classifications.
- SECURITY INVOKER triggers serialize role assignment and role-scope mutations with the same role-key advisory lock.
- Valid assignments: a company-owned role whose company_id matches the user, including seeded company system roles; or a global system role with company_id NULL and is_system TRUE.
- Invalid cross-company role assignments and global non-system roles fail closed.

### RLS postflight
- The RLS migration still covers all 91 Operational Prisma models, with ENABLE + FORCE on each and 94 policy declarations.
- An atomic postflight now verifies ENABLE/FORCE and at least one policy for every model, both users/roles guard triggers, and SECURITY DEFINER/non-runtime ownership of the protected company lookup function.

## Deliberately not activated

The RLS migration remains out of the Operational release manifest. Existing active shared tenants must first be pre-staged onto their individual mapped PostgreSQL login identities. Only after that should a controlled deployment apply RLS; otherwise a generic/unmapped login would be denied and could lock out tenants.

## Remaining certification gates

1. Execute the pre-stage CLI only in an explicitly authorized controlled environment and confirm every active managed-cloud tenant is ready.
2. Inspect PostgreSQL catalog evidence for role flags, ownership, memberships, effective schema/table/sequence/function ACLs, default privileges and BYPASSRLS.
3. Verify all HTTP, background worker, scheduler, backup and raw SQL tenant database consumers use the correct tenant runtime login.
4. Resolve safe cross-database runtime password rotation/finalization rollback.
5. Apply the RLS migration only in a disposable PostgreSQL environment first; verify all 91 policies, trigger behavior and catalog postflight.
6. Run adversarial two-company tests for direct, inherited, logical-parent, global-role and denied-table paths, including no mapping/inactive mapping.
7. Only after the above evidence, register/release the migration and separately authorize production rollout.

## Safety and state

- No tests, build, Prisma generation, CI, database connection, catalog query or migration was executed.
- No production/customer database, role, grant, deployment or infrastructure was changed.
- Operational RLS remains **NOT ENABLED** and `policy_generation_allowed=false`.
- GAP-0002 remains **OPEN / P0**.
- PR #35 remains draft/open/unmerged; no merge was requested or performed.


## Follow-up hardening
- New managed-cloud tenant registration now invokes the tenant runtime-role provisioner after the storage lease is safely completed and before tenant/admin-index activation. Runtime-role failure leaves the tenant inactive and retryable.
- The pre-stage CLI includes legacy `not_configured` tenants and performs an active-managed-tenant readiness postflight.
- Runtime credential rotation failure cleanup now captures the exact prior active identity mapping row version before changing the role password. If finalization fails, cleanup deactivates only that exact row version; a successful rebind replaces the cleanup version. This reduces stale cleanup risk but still requires PostgreSQL concurrency and lost-commit ambiguity testing.
- The internal SECURITY INVOKER role-guard trigger function has PUBLIC execution revoked.


- Additional privilege hardening: runtime-role postchecks reject executable SECURITY DEFINER routines in the target tenant schema, as well as external routine access other than the exact protected company lookup helper. Shared role grants are constrained to the 91-table inventory and owned sequences.
