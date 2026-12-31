# HRMS Code Correction Handover

**Last updated:** 2026-12-31  
**Repository:** `Krinki-dev/HRMS`  
**Working branch:** `audit/platform-admin-and-deployment-readiness-2026-12-31`  
**PR:** #35 — open/draft; do not merge without explicit owner approval.  
**Handover creation commit / latest verified HEAD:** `725aff65383c49fcd2b5f171e2250d73b1da13a1`

## Operating instruction

This is a code-correction phase, not an analysis phase. Use only the already completed audit evidence and the established sequence. Do not rediscover defects, create new GAP IDs, redesign features or start unrelated work. Process one GAP at a time. Update this handover and the Master GAP Register after each meaningful batch.

No tests, builds, Prisma commands, runtime checks, manual CI dispatch/reruns, production/customer database access, live migrations, deployment, DNS/SSL/provider/payment actions, destructive operations or customer-data actions are authorized. Directly related regression-test source may be corrected; do not execute it. Automatic CI is separate evidence and must be reported only if observed at the exact commit.

Never modify `main`, merge PR #35, create another branch or PR, or discard legacy history.

## Canonical project documents

- Master GAP Register: `HRMS_Blueprint/41_CONSOLIDATED_MASTER_GAP_REGISTER.md`
- Session rules: `HRMS_Blueprint/00_CHATGPT_SESSION_START_RULES.md`
- Supporting deployment audit: `HRMS_Blueprint/46_PLATFORM_ADMIN_AND_DEPLOYMENT_READINESS_AUDIT.md`
- This handover: `HRMS_Blueprint/CODE_CORRECTION_HANDOVER.md`

## Execution sequence

Proceed serially, one GAP at a time:

1. GAP-0003 — PostgreSQL clean-install/release baseline and adoption foundation.
2. GAP-0002 — Operational tenant isolation / RLS (architecture-dependent work must follow the existing owner-approved design; stop if an unapproved material decision is required).
3. GAP-0102 — model/reference inventory and ownership mapping.
4. GAP-0068 — Global Person Identity and multi-company membership.
5. GAP-0004 — automated paid tenant promotion, copy/reconciliation/cutover/rollback.
6. GAP-0005 — provisioning recovery.
7. GAP-0006 — owner-paused; do not resume unless the owner explicitly lifts the pause.
8. GAP-0042 — customer-owned PostgreSQL connectivity.
9. Cross-module security/access residuals: GAP-0166, GAP-0169, GAP-0171, GAP-0176, GAP-0177 and related existing security work.
10. HR policy workflows: GAP-0073, GAP-0170.
11. Payroll/statutory: AUD-PAY-001–019 and AUD-COMP-001–004.
12. Employee lifecycle / HR operations: GAP-0208 and remaining already-recorded Employee/Attendance/Leave findings.
13. Expenses: GAP-0201–0203.
14. Performance: GAP-0204–0205.
15. Training: GAP-0206–0207.
16. Assets: GAP-0209 and remaining already-recorded Asset findings.
17. Documents: GAP-0210–0211.
18. Settings: GAP-0212.
19. Recruitment: AUD-REC-001–002.
20. Platform residuals: GAP-0013, GAP-0014, GAP-0019, GAP-0031, GAP-0075, GAP-0078, GAP-0093, GAP-0150, GAP-0151, GAP-0160 and other existing register entries.

This is the execution order, not permission to bypass prerequisites. Keep completed/superseded/held/blocked GAPs visible in the ledger; do not re-edit source-corrected items without recorded residual evidence.

## Current position — Batch 218

**Active GAP:** GAP-0003  
**Starting head:** `5bbc1d95ab218e8237c792b27d6fd9ff21685c1b`  
**Batch 217 correction:** `526376e6831803b78ff60e0e78e7dc319e36f7f3`  
**Batch 218 source commits:** `77bf7e0f3345b934d8640f32ed4c6f5458886692`, `5e3314cd726e27c090fa931d7460bdd0cf25f27e`, `deaf2c4678a8bacbc2f1e48adb884bad4a6f249c`

### Completed in Batch 217

- Corrected the stale Central manifest count assertion in `backend/test/migration-manifests.test.js` from 20 to 22, matching the current canonical Central manifest.
- Updated Batch 217 in the Master GAP Register.
- Added this handover document and recorded the owner’s code-only/no-new-analysis workflow in the session rules.

### Completed in Batch 218

- `backend/scripts/migration-runner.js` now prefers `CENTRAL_DATABASE_DIRECT_URL`, retaining the existing Central URL fallbacks.
- Central and Operational schema configuration are now isolated as `CENTRAL_MIGRATION_SCHEMA` and `OPERATIONAL_MIGRATION_SCHEMA`; Central defaults to `public`, Operational still requires an explicit schema, and `--schema` is a per-command override.
- Added regression-test source assertions in `backend/test/migration-runner.test.js` and documented the variables in `backend/.env.example`.
- Updated the Master GAP Register and this handover. No new GAP ID was created.

### Not done / remaining GAP-0003 scope

- No tests/build/CI/Prisma/runtime checks were run. This environment has no local `psql` or Docker executable and no disposable PostgreSQL connection was configured, so the newly added regression assertions and baseline drills remain unexecuted.
- No application runtime, SQL, migration, environment values, production/customer database or live infrastructure was changed or accessed.
- AUD-DB-012's source configuration mismatch is corrected, but exact-head test execution and disposable PostgreSQL/Railway release-path verification remain pending.
- GAP-0003 remains **Open / P0**. The clean-install Central + Operational orchestration, complete SQL-owned security-object baseline, first Operational schema bootstrap, safe adoption of populated schemas, and upgrade/rollback acceptance remain unresolved. Do not claim closure from the source configuration correction.
- Do not generate or adopt an unreviewed baseline, auto-adopt a populated/unknown schema, bypass fingerprint checks, or execute a migration against any configured environment.
- Owner has explicitly authorized trials using dummy data. Continue with disposable-only baseline generation, bootstrap/adoption, failure-injection and rollback verification when a disposable PostgreSQL runtime/connection can be established. Keep any generated baseline review-only until catalog parity and SQL-owned security objects are independently verified.
- The Prisma-generated relational baseline alone omits RLS, functions, triggers, grants and extensions. The source also has no accepted populated-schema adoption/rollback proof. Do not infer those requirements are satisfied by the Batch 218 configuration fix.
- Keep GAP-0003 open until clean-install and adoption/rollback acceptance evidence is obtained. Do not advance to GAP-0002.

## Next chat resume instruction

Read this file, then read the current Master GAP Register and the latest Session Rules section. Refresh the PR #35 branch HEAD and current blob SHAs before any write. Resume GAP-0003 from the existing audit evidence and the exact next recorded source correction. Do not repeat analysis and do not ask the owner to restate these instructions.
