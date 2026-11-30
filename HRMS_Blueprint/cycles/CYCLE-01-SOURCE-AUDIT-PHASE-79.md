# Cycle 01 — Phase 79 source audit: canonical gap status matrix and Phase 78 diagnostic verification

**Date:** 2026-11-30  
**Repository:** Krinki-dev/HRMS  
**Branch:** architecture/postgres-tenant-isolation  
**Starting HEAD:** 8b371d130556ec3f05fe0a8afd71dd00f597f4d5  
**Scope:** Build a provisional status/disposition index for all historical gap IDs; verify Phase 77/78 continuity corrections; independently re-check GAP-0119 source/test semantics and refine known partial statuses. Static source/documentation review only.

## 1. Executive result

- Verified the branch was identical to the Phase 78 continuity-correction handoff HEAD before starting.
- Created `HRMS_Blueprint/39_GAP_STATUS_MATRIX_DRAFT.md` with **119 rows**, covering GAP-0001 through GAP-0119.
- The matrix is explicitly provisional: 40 IDs have structured baseline rows in the original risk register; later IDs are primarily narrative additions. The matrix uses conservative `Open — current source/status verification required` defaults unless a later phase explicitly records a fixed, verified, superseded or consolidated disposition.
- Refined known status exceptions:
  - GAP-0031: backend DB suites were added to CI, but later CI skip/coverage concerns and current exact-head proof remain to be verified.
  - GAP-0042: new-registration feature gate exists; caller-wide gate and outbound-network policy still need review. Do not describe the original note as a proven SSRF exploit.
  - GAP-0047: Central RLS source/policy tests exist; deployed DB role and live catalog verification remain pending.
  - GAP-0048: bootstrap/migration source parity is tested; clean-install/upgrade catalog comparison remains pending.
  - GAP-0117: P1 priority retained but disposition is Superseded duplicate of canonical GAP-0082.
- Re-fetched and verified the dedicated Phase 77 report is present on the current branch. The Phase 78 missing-report note is now corrected in Phase 78 report, risk register, module tracker, progress tracker and handoff.
- Independently revalidated **GAP-0119 P2** against current inventory source and PostgreSQL integration-test source: one NULL attendance.employee_id row is counted as both orphan_rows and nullableReferenceRows. This is a diagnostic overlap; inventory remains fail-closed and `copyAllowed: false`.
- No new gap ID assigned; no canonical open finding closed.

## 2. Status matrix construction

- 119 unique historical IDs are present in the risk register, from GAP-0001 through GAP-0119.
- Initial structured risk table contains 40 rows; later findings are appended as narrative notes, source reports and detailed sections.
- The matrix preserves duplicate/superseded IDs but points them to canonical IDs:
  - GAP-0041 → GAP-0003.
  - GAP-0117 → GAP-0082.
  - GAP-0053 → GAP-0035.
  - GAP-0054 → GAP-0034.
  - GAP-0059 → GAP-0032.
  - GAP-0052 is scope expansion under GAP-0006.
- GAP-0030 remains Superseded / Not a defect under the approved architecture; GAP-0033 remains superseded at source level with runtime workflow verification tracked separately.
- Fixed — Awaiting Verification is not promoted to Verified Closed. The matrix separately marks the two scoped verified closures (GAP-0021 and GAP-0066) and the two scoped exact-head CI fixes (GAP-0070 and GAP-0072).
- Matrix rows are triage pointers, not a substitute for source path, line, test and acceptance evidence. The next phase must re-fetch every active P0/P1 and migration blocker before final roadmap approval.

## 3. GAP-0119 independent source/test verification

Current source:
- `backend/modules/platform/tenantMigrationInventory.js`, `buildDependentInventoryQuery()`, lines 108–121: `orphan_rows` counts a missing joined root key (or missing root company_id) and `nullable_reference_rows` separately counts child FK columns that are NULL.
- `backend/test/tenant-migration-inventory.integration.test.js`, lines 44–47: `attendance.employee_id` is nullable.
- Lines 78–88 insert two valid attendance rows and one attendance row with `employee_id = NULL`.
- Lines 108–117 expect `attendance.sourceRows === 2`, `orphanRows === 1` and `nullableReferenceRows === 1`.

Interpretation:
- The NULL attendance row produces no joined employee root, so it satisfies the orphan predicate.
- The same row also satisfies the nullable-reference predicate.
- A NULL optional reference is not, by itself, a dangling non-NULL reference. The two diagnostics overlap.
- If a particular relationship requires a value, nullable may remain a blocker, but it should be classified separately from a non-NULL dangling/orphan reference.
- No test was run and no code/test file was changed. GAP-0119 remains Open.

Required acceptance:
- Define orphan as a non-NULL child reference whose joined parent/ownership root is missing or unowned.
- Count NULL child FK values only in nullable_reference_rows.
- Use separate fixtures for NULL, valid non-NULL, non-NULL missing parent under controlled NOT VALID constraints, and wrong-company parent.
- Assert category counts are disjoint for the same row.
- Preserve `inventoryOnly: true` and `copyAllowed: false` unconditionally.

## 4. Continuity correction

- The dedicated Phase 77 report is present at `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-77.md`; it was re-fetched on the current branch.
- The Phase 78 report's original note that Phase 77 was missing described an earlier retrieval state and is now corrected by an appended erratum.
- Risk register, manifest, module tracker, progress tracker and handoff now preserve the canonical duplicate dispositions and Phase 78 continuity correction.
- GAP-0117 remains Superseded by GAP-0082; do not count a separate nested Employee remediation item.

## 5. Current implementation gate

The matrix and manifest do not authorize implementation. The highest-priority blockers still include:

1. GAP-0003 P0 — PostgreSQL operational migration baseline.
2. GAP-0002 P0 — shared public-schema tenant/company isolation and negative integration proof.
3. GAP-0004 P0 — storage lifecycle routing and promotion.
4. GAP-0006 P0 — backup/restore verification and shared-tenant backup.
5. GAP-0001 P0 — auth identity separation, awaiting real login/OTP/refresh E2E.
6. GAP-0082 P1 — nested Employee child ownership.
7. GAP-0113 P1 — explicit trusted KYC worker datasource.
8. GAP-0115 P1 — malformed Central PL/pgSQL delimiter.
9. GAP-0116 P2 — bounded Prisma client lifecycle.
10. GAP-0118 P2 — onboarding draft employee reference company validation.
11. GAP-0119 P2 — inventory nullable/orphan diagnostic classification.
12. GAP-0102 P2 — complete expected-reference manifest and source-to-DDL reconciliation.

All other canonical open P0/P1/P2 findings remain in the master risk register and matrix. This list is a priority excerpt, not the complete roadmap.

## 6. Verification and safety

- Starting HEAD verified identical to `8b371d130556ec3f05fe0a8afd71dd00f597f4d5`.
- Re-fetched current risk register, manifest, matrix, Phase 77/78 reports, module tracker, progress tracker and handoff.
- Re-fetched the GAP-0119 inventory query and integration-test fixture.
- Compared working branch with `main`: 1,564 commits ahead, 0 behind at the time of verification. No change to `main`.
- No tests, Prisma validation, SQL parsing, DB connections/catalog queries, migrations, backup/restore, deployment, payment/provider calls, credential changes or destructive operations.
- No application source/test/schema/SQL changes. Documentation only. `copyAllowed=false`.

## 7. Next safe work — Phase 80

1. Revalidate current source and acceptance evidence for the six inherited P0 blockers: GAP-0001, GAP-0002, GAP-0003, GAP-0004, GAP-0006 and their dependencies.
2. Revalidate all remaining canonical P1 findings, especially auth, tenant membership, storage lifecycle, backup/recovery, RLS, KYC, payroll, Employee ownership, Recruitment and Attendance.
3. Update the matrix row-by-row with exact source paths, current status, evidence commit, test proof, owner decision and acceptance criteria; do not treat a provisional default as verified status.
4. Reconcile matrix and manifest to physical DDL/migration order and 82 operational / 17 Central models.
5. Independently verify the final dependency-ordered implementation roadmap and acceptance suite. Keep `copyAllowed=false`; do not begin app implementation, migrations, production DB work, deployment, live payments or destructive operations.
