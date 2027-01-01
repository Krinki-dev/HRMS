# CYCLE-01-237 — GAP-0002 Unlinked Model Source Dispositions

**Date:** 2027-01-01  
**Branch:** `audit/platform-admin-and-deployment-readiness-2026-12-31`  
**Parent:** `925bafbaa6221647ba16cb04827459b41ff41eac`  
**Scope:** Seven unlinked Operational Prisma models from Batch 236.

## Source findings and bounded dispositions

| Model | Evidence-backed provisional disposition | Tenant isolation boundary | Remaining gate |
|---|---|---|---|
| `temp_auth_tokens` | Dormant user-derived record | Derive company through `users.company_id` via `user_id`; do not expose to tenant roles before FK proof | Confirm FK/catalog and lifecycle; no active Operational consumer found |
| `compoff_records` | Dormant employee-derived record | Derive company through `employees.company_id` via `employee_id` | Confirm FK/catalog and legacy-row integrity; no mounted Comp-Off route/service found |
| `pt_slabs` | Global statutory-reference candidate | Tenant read-only only if global reference disposition is approved; no tenant writes | Explicit owner/write-boundary confirmation |
| `lwf_rules` | Global statutory-reference candidate | Tenant read-only only if global reference disposition is approved; no tenant writes | Explicit owner/write-boundary confirmation |
| `portal_urls` | Dormant global-reference candidate | No tenant mutation path evidenced | Confirm owner and lifecycle before activation |
| `sync_conflict_logs` | Dormant retained shared-source record | No tenant runtime access; polymorphic record identifiers do not prove ownership | Dedicated sync ownership contract required |
| `system_logs` | Dormant retained shared-source record | No tenant runtime access; use a distinct tenant-safe model if needed | Confirm owner/lifecycle; current logger path is separate |

## Source references

- `backend/prisma/schema.prisma`: model fields and existing Prisma relations.
- `backend/modules/platform/tenantMigrationModelManifest.js`: active-consumer and dormant-table dispositions.
- `backend/modules/platform/tenantMigrationReferenceManifest.js`: parent-key migration references for `temp_auth_tokens.user_id` and `compoff_records.employee_id`; global-reference and retained-shared dispositions for the other five models.
- `backend/modules/compliance/compliance.service.js`: state-based reads of `pt_slabs` and `lwf_rules`.

## Guardrails

- These are provisional source dispositions, not owner-approved domain changes, catalog verification or model-level VERIFIED status.
- No company_id, FK, schema change, migration or RLS policy was introduced.
- `rls_status` remains `NOT_ENABLED`; `policy_generation_allowed` remains `false`.
- No tests, builds, Prisma commands or manual CI were run. No database, role/grant, production or infrastructure operation was performed.

## Next bounded work

Trace every inherited parent-key path and verify whether the corresponding PostgreSQL FK is composite and tenant-consistent. Build explicit table-by-table RLS predicates only after ownership and FK paths are proven, and include workers/raw SQL/pool lifecycle before any policy is enabled.
