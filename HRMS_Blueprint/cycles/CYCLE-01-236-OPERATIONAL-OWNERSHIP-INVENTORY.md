# GAP-0002 — Batch 236: Exhaustive Operational ownership inventory

**Date:** 2027-01-01  
**Branch:** `audit/platform-admin-and-deployment-readiness-2026-12-31`  
**Parent:** `ff836303db666bcdc3fa05c98293d779933423e8`  
**Source Prisma schema blob:** `d32c55e4e025e9ee0ca1f5855bbf73d3d0f1bf2e`

## Inventory

| Classification | Count | Models |
|---|---:|---|
| Tenant root | 1 | `companies` |
| Direct company-scoped | 53 | Explicit `company_id` field |
| Inherited company-scoped | 30 | Prisma relation graph reaches a direct company-scoped model |
| Unlinked / requires classification | 7 | Listed below |
| **Total** | **91** | Every model accounted for exactly once |

The 7 unlinked models are `temp_auth_tokens`, `compoff_records`, `pt_slabs`, `lwf_rules`, `portal_urls`, `sync_conflict_logs` and `system_logs`. Their unresolved domain questions are recorded individually in `tenant-ownership-inventory.json`.

## Security interpretation

- The current source-derived 53/30/7 count supersedes the older 52/30/9 estimate.
- Inherited classification only identifies a path in the Prisma relation graph. It does not prove a composite foreign key exists, that all raw SQL follows the relation, or that an RLS predicate is correct.
- The `companies` table is the tenant root, not an ordinary `company_id` table.
- No `company_id` was added to unlinked models. No RLS policy was generated or enabled.
- Inventory is pinned to the source schema blob SHA to make later drift detectable.

## Source changes

- Added the exhaustive JSON ownership inventory.
- Added regression source contract for model coverage, duplicate exclusion, unlinked review notes and the RLS generation gate.
- Updated the master GAP register and code correction handover.

## Safety

No tests, builds, Prisma commands, CI, migrations, role/grant execution, production/customer DB access or infrastructure changes were performed.

**GAP-0002 remains OPEN / P0.** Next: resolve the seven unlinked models with explicit domain decisions, then author complete per-table RLS predicates and worker/raw-SQL boundaries.
