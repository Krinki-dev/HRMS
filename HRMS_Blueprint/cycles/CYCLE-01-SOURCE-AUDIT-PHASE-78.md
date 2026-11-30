# Cycle 01 — Phase 78 independent manifest and inventory contract review

**Date:** 2026-11-30  
**Repository:** `Krinki-dev/HRMS`  
**Working branch:** `architecture/postgres-tenant-isolation`  
**Starting HEAD:** `fbf347f69d8702cef44401492c85fc961f13d8f7`  
**Protected branch:** `main`  
**Scope:** Independent review of Phase 76/77 manifest and gap dispositions; migration-inventory diagnostic semantics; documentation continuity. Static source review only.

## 1. Executive result

- Verified the working branch is 1,531 commits ahead of `main` and 0 behind; starting HEAD resolved as `fbf347f69d8702cef44401492c85fc961f13d8f7`. No change to `main`.
- Phase 77 duplicate/superseded dispositions are present in the master risk register and the manifest draft. Canonical dispositions include GAP-0117 → GAP-0082, GAP-0041 → GAP-0003, and the other consolidations recorded in the register.
- Phase 77 checkpoint entries are present in the handoff, module tracker, progress tracker, risk register and manifest. The dedicated Phase 77 report is also present at the current branch tip; it was retrieved by its recorded creation commit after an earlier path lookup returned 404. The earlier retrieval failure was transient/tool-path resolution, not a missing repository artifact.
- Found **GAP-0119 P2**: the migration inventory query counts nullable foreign-key references as both orphan rows and nullable-reference rows. This inflates the orphan diagnostic and makes the two reported categories overlap.
- No existing canonical gap is closed. GAP-0102 and all unresolved P0/P1/P2 blockers remain open. `copyAllowed` remains false.

## 2. Phase 77 consistency review

### 2.1 Canonical duplicate dispositions

The current master risk register and manifest draft agree on these important consolidations:

- GAP-0041 is superseded by canonical GAP-0003 (PostgreSQL migration baseline).
- GAP-0117 is superseded by canonical GAP-0082 (Employee nested-resource ownership).
- GAP-0053 is consolidated under GAP-0035; GAP-0054 under GAP-0034; GAP-0059 is the remaining GAP-0032 onboarding API residual.
- GAP-0104 remains distinct from GAP-0102; GAP-0081 remains distinct from GAP-0046; GAP-0086 remains distinct from GAP-0102; GAP-0093 remains distinct from GAP-0085.

**Correction required when reading historical documents:** Phase 76 report's blocker table still lists GAP-0117 as an active P1 blocker. That was accurate to the Phase 76 snapshot but is superseded by the Phase 77 canonical duplicate disposition. Do not create a separate implementation task for GAP-0117; implement/test canonical GAP-0082.

### 2.2 Continuity artifact mismatch

At this branch head:

- `37_MASTER_GAP_AND_RISK_REGISTER.md` contains a Phase 77 duplicate and cross-reference review.
- `38_EXPECTED_REFERENCE_MANIFEST_DRAFT.md` contains a Phase 77 disposition section and recent field-to-gap mapping corrections.
- `36_MASTER_MODULE_COMPLETION_TRACKER.md`, `28_IMPLEMENTATION_PROGRESS.md` and `00_CHAT_HANDOFF_CONTINUATION.md` do contain Phase 77 checkpoint entries.
- The dedicated Phase 77 cycle report is present at the current branch tip and was independently retrieved from its recorded creation commit after an earlier lookup returned 404.

The Phase 78 documentation update adds a new checkpoint and preserves the Phase 77 report as an independently retrievable source artifact. The earlier 404 response was corrected by retrieving the report at its recorded commit; no undocumented Phase 77 source work is inferred.

## 3. GAP-0119 P2 — nullable FK references are double-counted as orphan rows

**Status:** Open — source-confirmed diagnostic classification defect; no runtime execution.

Evidence:

- `backend/modules/platform/tenantMigrationInventory.js`, `buildDependentInventoryQuery()`, lines 108–121 builds the orphan predicate as `rootAlias.rootKey IS NULL OR rootAlias.company_id IS NULL`. For a nullable FK path, a child row whose FK column is NULL produces a NULL joined root row and therefore satisfies the orphan predicate.
- The same query separately counts rows where any child FK column is NULL as `nullable_reference_rows` (lines 113–121).
- `backend/test/tenant-migration-inventory.integration.test.js`, lines 44–47 creates nullable `attendance.employee_id`; lines 84–88 inserts one attendance row with a NULL employee_id; lines 113–117 expects both `orphanRows === 1` and `nullableReferenceRows === 1`.

**Finding:** The same nullable row is reported in both diagnostic buckets. A NULL optional reference is not, by itself, a dangling/orphaned reference. The report should distinguish:
1. nullable reference rows (child FK absent by design or requiring owner review); and
2. non-null reference rows whose referenced parent/ownership root cannot be resolved.

**Impact:** Inventory output overstates orphan rows and overlaps separate blocker categories. The inventory remains fail-closed and `copyAllowed: false`, so this finding does not authorize or enable copying. It does reduce diagnostic precision and can mislead remediation/owner review.

**Required correction / acceptance:**

- Define orphan as a non-null child reference whose joined parent/root is missing or has no valid ownership root; keep nullable references in their own count.
- Keep nullable-reference policy explicit: nullable may still be a blocker for a specific required relation, but must not be mislabeled as orphan.
- Update unit/query-contract and disposable PostgreSQL integration tests to assert the categories are disjoint for the same reference path.
- Add a separate non-null dangling-reference fixture only where PostgreSQL constraints permit a controlled NOT VALID test fixture; retain the existing blocker for NOT VALID constraints.
- Confirm summary blocker messages and table-level counts remain consistent.
- Preserve `inventoryOnly: true` and `copyAllowed: false` unconditionally.

No source or test file was modified in this audit.

## 4. Manifest and inventory boundary reaffirmed

- Operational Prisma schema: 82 model declarations. Central Prisma schema: 17 model declarations.
- The expected-reference manifest remains a manual draft, not an executable allowlist.
- Inventory ownership is inferred from direct `company_id` roots and validated FK paths. It does not fully prove scalar/no-FK references, JSON/string collections, polymorphic references, cross-database identity or all same-company equality constraints.
- A single-column FK establishes parent existence only; it does not enforce matching `company_id`.
- Integration test is skipped unless `TENANT_MIGRATION_TEST_DATABASE_URL` is configured. No test execution or CI result is claimed in this phase.

## 5. Roadmap dependencies still blocking implementation

1. **GAP-0003 P0:** canonical PostgreSQL operational baseline and migration history; current legacy MSSQL migration history must not be run against PostgreSQL.
2. **GAP-0001 / GAP-0002 P0:** Central tenant UUID vs operational company UUID, shared-public-schema ownership, and role/RLS/permission proof.
3. **GAP-0004 P0 / GAP-0005 P1:** storage lifecycle, durable provisioning, retry/recovery, safe paid upgrade and tenant routing.
4. **GAP-0006 P0:** verified backup/restore coverage before destructive actions or migration cutover.
5. **GAP-0115 P1:** malformed PL/pgSQL delimiter in both Central DDL artifacts; fix and validate on disposable PostgreSQL.
6. **GAP-0113 P1:** explicit trusted tenant datasource propagation into KYC queue/worker; remove private Prisma datasource inspection and global fallback.
7. **GAP-0082 P1:** nested Employee resource parent ownership checks (canonical replacement for GAP-0117).
8. **GAP-0118 P2:** onboarding draft employee/company equality validation.
9. **GAP-0116 P2:** bounded tenant Prisma client cache, safe eviction and shutdown lifecycle.
10. **GAP-0102 P2:** complete expected-reference manifest and inventory integration; no unresolved row may default to copy.
11. **GAP-0119 P2:** correct orphan vs nullable-reference diagnostic classification.
12. All other open P0/P1 findings in the master register remain in the dependency graph; no implementation start is authorized merely by completing this documentation review.

## 6. Verification and safety

- Read current risk register, manifest draft, Phase 76 report, module tracker, progress tracker, handoff, inventory source, unit/integration test source, Central/operational Prisma schemas, Central baseline and relevant migration DDL.
- Compared current gap dispositions and documentation pointers; no test, Prisma validation, SQL parser, database connection, catalog query, migration, backup/restore, deployment, payment/provider call, credential operation or destructive action was performed.
- No application source, test, Prisma schema, SQL or migration file was changed.
- Only documentation/continuity records may be updated for this checkpoint; `main` remains untouched.

## 7. Next safe work — Phase 79

1. Finish the independent row-by-row expected-reference reconciliation against all 82 operational and 17 Central Prisma models, physical SQL DDL and ordered additive migrations.
2. For each reference, record exact FK/column mapping, domain, active writer/reader/worker, ownership predicate, lifecycle status, owner decision, copy blocker and positive/negative acceptance test.
3. Resolve any remaining contradictions between historical phase snapshots and canonical current risk status.
4. Produce the final dependency-ordered implementation roadmap and acceptance suite, including rollback/recovery and explicit owner decisions.
5. Independently verify the roadmap before application implementation. Continue to keep `copyAllowed: false`; no production DB work, migration, deployment, live payment or destructive action.


---

## Erratum — Phase 77 report continuity correction (2026-11-30)

At the time of the Phase 78 source review, the dedicated Phase 77 report was not retrievable at the expected path, and this report correctly recorded that traceability limitation. The current working branch now contains `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-77.md` (re-fetched on the current branch; file SHA `13817464d12be37d5d4793a1cdbe4f533a301b58`). The report records the duplicate-ID review and canonical dispositions. The earlier missing-artifact statement is therefore historical and is no longer a current continuity gap.
