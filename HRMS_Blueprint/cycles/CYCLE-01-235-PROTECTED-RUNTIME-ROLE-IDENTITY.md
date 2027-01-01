# GAP-0002 — Batch 235: Protected runtime-role identity foundation

**Date:** 2027-01-01  
**Branch:** `audit/platform-admin-and-deployment-readiness-2026-12-31`  
**Parent:** `6b185fc499c51db78dba44f401b7e791c6f17b9e`

## Source corrections

- Added an Operational `hrms_security.tenant_runtime_role_map` table mapping one exact PostgreSQL runtime login role to one Central tenant UUID and one immutable Operational company ID.
- Added `hrms_security.current_runtime_company_id()`, a `STABLE SECURITY DEFINER` helper that resolves only from `session_user`. It does not trust a caller-settable GUC, request header or application-provided company ID.
- The security schema/table are not granted to runtime roles; public access to the table is revoked. The narrowly scoped helper is executable but returns only the company mapped to the current database login.
- Added `tenantRuntimeIdentity.js` to validate tenant/company UUIDs and deterministic HRMS role names and to bind identities idempotently. A conflicting existing role-to-tenant/company mapping fails closed; it is never silently reassigned.
- Added static regression coverage for identity validation and the protected SQL contract.
- Registered Operational migration 28. No RLS policy is enabled by this batch: enabling only direct-company tables while inherited/child tables remain uncovered would create a false sense of isolation. Full policy activation remains gated on the complete 91-model and worker/raw-SQL inventory.

## Safety

- No database migration was executed, no role or grant was applied, and no production/customer database or infrastructure was accessed.
- No tests, builds, Prisma commands or CI workflows were manually run.
- GAP-0002 remains OPEN / P0. Next: finish the complete table ownership map (direct, inherited, unlinked), then generate complete RLS policies and integrate role binding into shared-schema provisioning before any activation.

## Follow-up hardening

- Bound `tenant_runtime_role_map.company_id` to `public.companies(id)` with `ON DELETE RESTRICT ON UPDATE RESTRICT`, preventing mappings to nonexistent companies and orphaning through company deletion.
