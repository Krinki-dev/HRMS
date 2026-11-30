# Cycle 01 — Phase 48 Source Audit: Tenant Migration Inventory and Deletion Safety

**Date:** 2026-11-30  
**Branch:** `architecture/postgres-tenant-isolation`  
**Scope:** Static review of migration inventory classification/counting SQL, migration-preview route, tenant deletion guard/service, and storage target resolution.  
**Method:** Source inspection only. No tenant database connection, inventory execution, deletion, backup, database mutation or deployment was performed.

## 1. Executive result

The migration inventory has useful fail-closed properties: it validates schema identifiers, parameterizes tenant values, quotes schema/table/column identifiers, requires a unique company identity, records foreign-key validation state, and hard-codes `inventoryOnly: true` and `copyAllowed: false`. Permanent deletion also remains blocked before backup or destructive operations until independent restore verification exists.

One additional migration assurance gap was identified:

- **GAP-0102 (P2) — Migration inventory does not reconcile scalar ID references that lack declared foreign keys.** The inventory's cross-tenant reference scan iterates only declared PostgreSQL foreign keys. Directly company-scoped tables are counted by `company_id`, but a scalar relation such as `branch_id`, `shift_id` or another `*_id` column without a declared FK is not validated for same-company ownership by this inventory. Such relations can therefore be absent from the cross-tenant reference findings even though application-level code may rely on them. The inventory currently remains non-copyable, so this is a future migration-gate completeness issue, not evidence that a migration has occurred.

## 2. GAP-0102 (P2) — Unconstrained scalar references are outside migration cross-tenant checks

**Status:** Open — source-confirmed inventory coverage limitation; no tenant inventory run was executed.

### Evidence

- `backend/modules/platform/tenantMigrationInventory.js` classifies directly scoped tables by presence of `company_id`, and dependent tables by traversing declared PostgreSQL foreign-key relationships.
- The cross-tenant reference scan iterates `fkResult.rows` only, which are obtained from `pg_constraint` entries with `contype = 'f'`.
- `buildCrossTenantReferenceQuery` constructs checks only for those declared FK relationships.
- Directly scoped tables are otherwise counted by `company_id = $1` and NULL ownership; there is no independent scan of scalar `*_id` columns or reviewed expected-reference metadata.
- Existing Phase 43/45 source audits already identified schema relations represented as scalar IDs without declared relational constraints, including `assets.branch_id` and `employee_shifts.employee_id/shift_id`. Those are examples of why a declared-FK-only inventory cannot certify every logical relationship.

### Impact

A direct table may have the correct `company_id` and still contain a `branch_id`, `department_id`, `shift_id`, `salary_structure_id`, or other scalar reference pointing to a record belonging to a different company. If no PostgreSQL FK exists, the current inventory's FK-based cross-tenant scan will not report that mismatch. The inventory could therefore understate relational-integrity risk if its output were later treated as sufficient migration approval.

Current safeguards materially limit immediate impact: the endpoint labels the result inventory-only, sets `copyAllowed: false`, and adds blockers for dependent/unclassified tables and declared cross-tenant references. No automatic copy/cutover path is present in the inspected inventory service. A future implementation must not treat the current report as complete same-company reference certification.

### Required correction

- Add a reviewed expected-reference manifest for operational relation columns, including table, child column(s), parent table/column(s), and tenant ownership key.
- Compare schema-discovered FKs against that manifest and explicitly report missing/unvalidated constraints.
- For logical references without FKs, run parameterized same-company join checks using only manifest-validated identifiers; classify absent target rows, cross-company targets, null references and ambiguous parent keys separately.
- Require every operational model/relationship in the 82-model ledger to be either checked, explicitly exempted with rationale, or marked Unknown/Not Verified.
- Keep `copyAllowed: false` until the complete relationship ledger and cross-tenant fixture tests pass. Add fixtures for a valid same-company reference, cross-company reference, missing target, nullable reference and composite-key relation.
- Do not infer a relationship solely from a `*_id` column name; the manifest must be reviewed against Prisma schema and service write/read paths.

## 3. Positive controls observed

- Source and destination schema names pass `assertSchemaName`; identifiers are quoted before SQL construction.
- Tenant UUID format is validated before inventory begins.
- PostgreSQL URL protocol is checked; schema URL parameter is removed before using the connection pool.
- Tenant row values are parameterized.
- Company identity must resolve uniquely using registered GSTIN/PAN before row counts are associated with the tenant.
- The inventory refuses to use unvalidated foreign keys for dependent row counting.
- Unclassified, ambiguous, dependent, nullable/orphan, unowned, NOT VALID FK, cross-schema FK, cross-tenant FK and existing destination-schema conditions become blockers.
- The result explicitly sets `inventoryOnly: true` and `copyAllowed: false`.
- The migration-preview route is mounted behind the platform admin router. It only accepts managed-cloud shared-schema tenants and writes a Central inventory snapshot; it does not copy data, create a destination schema, activate the tenant or alter the tenant database.
- `resolveTenantStorageTarget` rejects unclassified/not-ready storage, enforces PostgreSQL-only URLs, validates shared public schema and UUID-derived dedicated schema naming, and requires dedicated-database rules.
- `permanentlyDeleteTenant` throws `RESTORE_VERIFICATION_REQUIRED` before resolving a tenant DB URL, running a backup, or executing deletion SQL. The later destructive code is unreachable in the inspected control flow.

## 4. Scope limitations

- No tenant database was connected and no inventory report was generated.
- This is not a complete audit of all 82 operational models or all application query paths.
- Static inventory output does not establish deployed schema parity, deployed database role privileges, or actual row-level data integrity.
- Customer-hosted database connection security remains disabled pending independently verified outbound network controls, per owner decision.
- No deletion, backup, schema creation/copy/cutover, SQL/DDL, migration, deployment or customer-data mutation occurred.

## 5. Reviewed source blob SHAs

| File | Blob SHA |
|---|---|
| `backend/modules/platform/tenantMigrationInventory.js` | `05ae981d01e5892c6540da9455ee251967f2d165` |
| `backend/modules/platform/tenantDeletion.service.js` | `a86e89dda530d8447325ebddaaa457b8e943eb45` |
| `backend/modules/platform/paidStorageGuard.js` | `5e5844dd783b81ac55dc3a45d4765815baaed88b` |
| `backend/shared/utils/tenantStorageResolver.js` | `4e75dc5cf4bb651a716d8e2b5002189fb11ad238` |
| `backend/shared/utils/tenantStorageConfig.js` | `442c8f7bb349429cbf38e94e35d982ef132a85db` |
| `backend/modules/platform/admin.routes.js` | `68baa5476a1e7590e9c5e825edb12144b11143b9` |

## 6. Test and safety status

- No tests executed and no tenant DB connection or inventory run occurred.
- No application code, test file, database, SQL/DDL, migration, deployment, payment, credential or customer-data operation occurred.
- `main` remains untouched.
- Exact-head CI remains Not Verified unless separately observed.
- HRMS-D-004 and the full source audit remain In Progress; implementation remains blocked pending full audit and task-level plan verification.

## 7. Next audit work

1. Continue the 82-model operational query-path ledger, prioritizing scalar relation columns and same-company checks.
2. Reconcile the expected-reference manifest against Prisma relations, migration schema and service write/read paths.
3. Continue remaining platform lifecycle, import/export, raw SQL and background-worker review.
4. Only after audit completion, update the migration implementation plan and independently verify each task before any code changes.
