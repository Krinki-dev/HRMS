# Cycle 01 — Phase 76 source audit: expected-reference manifest consolidation and migration inventory boundary

**Date:** 2026-11-30  
**Repository:** Krinki-dev/HRMS  
**Branch:** architecture/postgres-tenant-isolation  
**Starting HEAD:** 98bfa54ab832be7ec607b388504f6bbfbfdfa3bd  
**Scope:** Consolidation of the Phase 68 expected-reference ledger with Phase 69–75 source findings; operational/Central Prisma model count correction; read-only tenant migration inventory capability and limitations. Static source/documentation review only.

## 1. Executive result

- Verified the working branch was identical to the Phase 75 final handoff HEAD before this phase.
- Created `HRMS_Blueprint/38_EXPECTED_REFERENCE_MANIFEST_DRAFT.md`, combining the Phase 68 operational and Central reference ledgers with active writer/reader deltas from Phases 72–75 and current migration blockers.
- Corrected the Phase 68 model-count error: the operational Prisma schema has **82 model declarations**, not 83. The earlier 83 count included the scalar field named `model` inside the `assets` model. Central Prisma has 17 model declarations. An erratum was appended to the Phase 68 report; no schema was changed.
- Revalidated the tenant migration inventory's hard safety boundary: it is read-only and returns `inventoryOnly: true` and `copyAllowed: false` unconditionally.
- Confirmed the inventory classifies direct tables by `company_id`, dependent tables through validated FK paths, and blocks unclassified/ambiguous paths, orphans, nullable references, NOT VALID FKs, cross-schema FKs, cross-tenant FK references and existing destination schemas.
- Confirmed the inventory does not consume the expected-reference manifest as an executable allowlist and cannot prove scalar references without physical FKs, JSON/string ID collections, polymorphic record IDs, cross-database links or same-company equality for separate single-column FKs.
- The PostgreSQL integration test is conditional on `TENANT_MIGRATION_TEST_DATABASE_URL`; no tests or CI were run.
- No new gap ID assigned. GAP-0102 remains open. GAP-0115 through GAP-0118 remain open. No existing risk closed.

## 2. Manifest consolidation

The draft manifest includes:

- Mandatory identity-domain convention: Central `tenants.id` is distinct from operational `companies.id`.
- Phase 68 operational scalar-reference candidate ledger and Central reference ledger.
- Phase 68 migration-dependent Central schema observations.
- Phase 72 active Employee nested-resource ownership deltas (GAP-0117).
- Phase 73 Payroll and Expenses reference deltas (GAP-0046, GAP-0083, GAP-0028, GAP-0102, GAP-0106, GAP-0107).
- Phase 74 Recruitment, Training, Assets and Attendance deltas (GAP-0024, GAP-0027, GAP-0084, GAP-0094, GAP-0102, GAP-0105, GAP-0112, GAP-0114).
- Phase 75 onboarding draft and actor reference deltas (GAP-0118, GAP-0046, GAP-0102).
- Explicit active, dormant/unmounted, opaque and owner-decision classifications.
- Required manifest columns and approval gates.

The draft is not a complete migration-ready manifest. Some model/field pairs still lack active caller proof, exact physical DDL mapping, owner-approved semantics or complete negative tests. It must not be treated as a copy allowlist.

## 3. Model count correction

A declaration-level parse of `backend/prisma/schema.prisma` returns 82 model declarations. A broader line count of lines beginning with `model` returns 83 because the `assets` model contains a scalar field named `model`. The Phase 68 count of 83 was therefore incorrect. The Phase 68 report now contains an erratum; the Phase 70 report's 82 count was correct. Central Prisma remains 17 model declarations.

## 4. Migration inventory review

### 4.1 Safety controls present

- `inspectTenantMigration` requires a valid Central tenant UUID and distinct source/destination schema names.
- It validates PostgreSQL URL protocol and opens a read-only pool (max 2 connections).
- Operational company UUID is resolved from the registered GSTIN/PAN and must be unique.
- Direct ownership roots are tables with `company_id`; the companies table is resolved by its id.
- Dependent ownership is traced through validated FK paths with ordered child/parent columns preserved.
- Multiple ownership paths are classified ambiguous; missing paths are unclassified.
- Dependent row counts include orphan and nullable-reference counts.
- Direct company-owned child tables are checked against direct company-owned FK parents for cross-company references.
- NOT VALID FKs, cross-schema FKs, cross-company references, null/unowned rows, orphan/nullable dependent rows and an existing destination schema create blockers.
- Result is always `inventoryOnly: true`, `copyAllowed: false`; no destination schema is created and no data is copied.

### 4.2 Coverage limits

- The cross-tenant reference check is limited to validated FK relationships where the child and parent are both direct company-owned tables (or parent is companies). It is not a general scalar/JSON/polymorphic reference checker.
- Dependent tables without a direct `company_id` are assigned through FK paths; this does not prove that every application writer originally enforced the employee/company relationship.
- A single-column FK proves parent existence, not equality of the child's and parent's company_id.
- Scalar references without physical FKs, opaque JSON/string collections, polymorphic IDs and cross-database references require the manual expected-reference manifest and application-level ownership tests.
- The inventory code does not consume the manifest, and it does not yet compare schema versions, extensions, complete index/unique-constraint sets or source/destination checksums.
- Inventory readiness is not equivalent to copy authorization; the current implementation intentionally never allows copy.

### 4.3 Test evidence

- Unit tests cover table classification, FK path selection, composite column order, ambiguous/cyclic paths, query construction and read-only inventory behavior.
- The PostgreSQL integration test uses temporary schemas and is skipped unless `TENANT_MIGRATION_TEST_DATABASE_URL` is configured.
- No tests, Prisma validation, SQL parsing, PostgreSQL connection, migration inventory run or CI execution was performed in this phase. No test pass is claimed.

## 5. Current blockers carried into roadmap

| Blocker | Required roadmap action |
|---|---|
| GAP-0003 P0 — no canonical PostgreSQL operational baseline | Establish versioned baseline, migration history and guarded upgrade command; keep current MSSQL history unused |
| GAP-0115 P1 — malformed Central PL/pgSQL delimiter | Correct both DDL artifacts; clean PostgreSQL bootstrap/migration and trigger tests |
| GAP-0113 P1 — worker datasource fallback/private Prisma internals | Pass explicit resolved datasource descriptor; fail closed without global fallback |
| GAP-0116 P2 — unbounded Prisma client cache | Centralize Central client; bounded tenant-client lifecycle, active-use-safe eviction and graceful shutdown |
| GAP-0117 P1 — nested Employee child routes omit company scope | Validate parent employee + company for every nested read/write |
| GAP-0118 P2 — onboarding draft employee link lacks company scope | Validate employee_id against draft company in save-step transaction |
| GAP-0102 P2 — expected-reference inventory incomplete | Finish active writer/reader and DDL reconciliation; explicit copy blocker for every unresolved reference |

Other open gaps remain in the master risk register and must be included in the independent gap-by-gap roadmap check.

## 6. Verification and safety

- Starting HEAD verified identical to `98bfa54ab832be7ec607b388504f6bbfbfdfa3bd`.
- Enumerated recursive branch tree: 623 entries, not truncated.
- Read Phase 68 initial ledger, inventory implementation, unit/integration tests, and both tenant storage inventory documents.
- Updated Phase 68 report only to append the model-count erratum; no source/schema/SQL/migration file changed.
- Created the expected-reference manifest as a draft. No live catalog, migration or copy was executed.
- No tests, Prisma validation, SQL parsing, DB connections, backup/restore, deployment, payment/provider calls, credentials or destructive operations. `main` untouched.
- Next: independently reconcile all open gap IDs with their original evidence and the draft manifest; identify stale/duplicate/incorrectly classified entries; then finalize the implementation roadmap and acceptance suite. Keep `copyAllowed: false` and application implementation blocked.


---

## Erratum — Phase 77 duplicate and cross-reference review (2026-11-30)

- The Phase 72 Employee nested-resource finding recorded as GAP-0117 duplicates canonical GAP-0082 and is now Superseded. The Phase 72 report remains supplemental evidence only.
- GAP-0041 is a duplicate of canonical GAP-0003 and is now Superseded.
- Manifest cross-references now identify GAP-0081 for Payroll salary_structure_id, GAP-0086 for Reports/Compliance payslip reads, GAP-0104 for Recruitment requisition writer validation, GAP-0093 for communication/survey wiring and GAP-0085 for the dormant announcement-read helper.
- No canonical open finding was closed.
