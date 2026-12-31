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

## Current position — Batch 217

**Active GAP:** GAP-0003  
**Starting head:** `7f651ed40c303e0b1809328583533db2a2a3dc3e`  
**Correction commit:** `526376e6831803b78ff60e0e78e7dc319e36f7f3`  
**Register documentation commit:** `56122fb846d4436f51960e11f013723c935f9a9b`  
**Session-rule commit:** `46ccad75bc781f7dd23bfaa25fe83c8934bc02e2`

### Completed in this batch

- Corrected the stale Central manifest count assertion in `backend/test/migration-manifests.test.js` from 20 to 22, matching the current canonical Central manifest.
- Updated Batch 217 in the Master GAP Register.
- Added this handover document and recorded the owner’s code-only/no-new-analysis workflow in the session rules.

### Not done / remaining GAP-0003 scope

- No tests/build/CI/Prisma/runtime checks were run.
- No application runtime, SQL, migration or production/customer database was changed or accessed.
- GAP-0003 remains **Open / P0**. The clean-install baseline bootstrap/adoption path, reviewed Operational PostgreSQL baseline and SQL-owned security objects, safe adoption of populated schemas, and upgrade/rollback acceptance remain unresolved. Do not claim closure from the assertion correction.
- Do not generate or adopt an unreviewed baseline, auto-adopt a populated/unknown schema, bypass fingerprint checks, or execute a migration.
- **Current safe-code boundary:** the remaining clean-install baseline work requires a reviewed PostgreSQL baseline artifact and a complete Operational security/bootstrap layer; the existing audit explicitly records that the Prisma-generated relational baseline alone omits RLS, functions, triggers, grants and extensions. The source also has no approved populated-schema adoption/rollback acceptance path. Creating or applying these artifacts without review would bypass the existing fail-closed safeguards. No additional GAP-0003 runtime correction is safe to author from the current approved evidence alone.
- Keep GAP-0003 visibly blocked/open for those recorded baseline/security/adoption dependencies. Do not advance to GAP-0002 until the owner supplies/approves the missing baseline/security design or explicitly authorizes the necessary disposable-environment review/verification phase.

## Next chat resume instruction

Read this file, then read the current Master GAP Register and the latest Session Rules section. Refresh the PR #35 branch HEAD and current blob SHAs before any write. Resume GAP-0003 from the existing audit evidence and the exact next recorded source correction. Do not repeat analysis and do not ask the owner to restate these instructions.
