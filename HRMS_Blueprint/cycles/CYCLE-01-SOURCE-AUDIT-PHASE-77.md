# Cycle 01 — Phase 77 source audit: gap consistency, duplicate IDs and canonical cross-references

**Date:** 2026-11-30  
**Repository:** Krinki-dev/HRMS  
**Branch:** architecture/postgres-tenant-isolation  
**Starting HEAD:** f8ad7589623040f4e6a53f1aaa0cf2d0be6ffe28  
**Scope:** Independent consistency review of the master risk register, Phases 68–76 reports, expected-reference manifest and overlapping source findings. Documentation/source evidence reconciliation only.

## 1. Executive result

- Verified the working branch was identical to the Phase 76 final handoff HEAD before this phase.
- The master risk register contains **118 unique IDs (GAP-0001 through GAP-0118)**. Its initial structured table contains only 40 rows; later IDs are mostly represented in narrative phase appendices. This makes canonical status, deduplication and roadmap extraction harder than the register's own required finding template intends.
- **GAP-0117 is a duplicate of GAP-0082.** Both describe the same mounted Employee nested-resource routes that accept URL employee IDs without validating the parent employee belongs to authenticated companyId. GAP-0082 is the earlier canonical P1. GAP-0117 is now marked Superseded; the Phase 72 report remains supplemental evidence.
- **GAP-0041 is a duplicate of GAP-0003.** Both describe the PostgreSQL operational datasource versus MSSQL-locked legacy migration history. GAP-0003 P0 is canonical; GAP-0041 is marked Superseded.
- Existing consolidations were revalidated: GAP-0053 under GAP-0035; GAP-0054 under GAP-0034; GAP-0059 as the residual of GAP-0032; GAP-0052 expands GAP-0006. GAP-0030 remains Superseded / Not a defect under the approved architecture; GAP-0033 remains superseded at source level.
- Related-but-distinct findings were cross-linked rather than merged:
  - GAP-0081 Payroll salary_structure_id validation vs GAP-0046 broad same-company integrity.
  - GAP-0086 Reports/Compliance payslip read scope vs GAP-0102 manifest completeness.
  - GAP-0104 Recruitment requisition writer validation vs GAP-0102 manifest completeness.
  - GAP-0093 communication/survey feature wiring vs GAP-0085 dormant announcement-read helper.
- Phase 72–75 reports and the draft manifest now carry these canonical cross-references. No new gap ID assigned; no canonical open finding closed.
- A full 118-row status matrix is still needed before final roadmap approval. This phase corrects the confirmed duplicates and records remaining normalization work; it does not claim every historical finding has been independently re-tested.

## 2. ID inventory and register structure

- Unique IDs found: 118, contiguous from GAP-0001 through GAP-0118.
- Structured initial register rows: 40 (GAP-0001 through GAP-0040).
- Later IDs are recorded in phase narratives, detailed sections and revalidation notes; not all have a single normalized current-status row.
- The risk register template requires stable ID, date/cycle, stream/module, severity/status, evidence, impact, root cause, recommendation, dependencies, acceptance criteria, verification evidence and disposition. Several later findings need normalization into this structure before the final roadmap is approved.
- The new manifest is a draft and cannot substitute for a normalized gap-status matrix.

## 3. Confirmed duplicate and consolidation decisions

| Historical ID | Canonical ID / disposition | Reason |
|---|---|---|
| GAP-0041 | GAP-0003 — Superseded duplicate | Same PostgreSQL tenant migration baseline vs MSSQL history defect |
| GAP-0117 | GAP-0082 — Superseded duplicate | Same Employee nested-resource parent-company ownership defect |
| GAP-0053 | GAP-0035 — Consolidated | Same backup artifact encryption defect |
| GAP-0054 | GAP-0034 — Consolidated | Same notification settings frontend/backend route mismatch |
| GAP-0059 | GAP-0032 — Residual | Only remaining onboarding salary-components endpoint mismatch |
| GAP-0052 | GAP-0006 — Scope expansion | Central DB/MinIO backup and restore coverage expands backup/restore umbrella |
| GAP-0030 | Superseded / Not a defect | Operational RLS is not required by frozen architecture; company_id filters and tenant DB/schema routing are the approved control |
| GAP-0033 | Superseded at source level | Matching company-document upload/list/download/review routes now exist; runtime workflow remains unverified |

Historical IDs are never reused. Superseded/merged IDs remain traceable but do not generate separate implementation tasks.

## 4. Related but distinct canonical findings

| Finding | Related finding | Why they remain distinct |
|---|---|---|
| GAP-0081 Payroll salary_structure_id company validation | GAP-0046 / GAP-0102 | Concrete active writer/read defect vs broad relational integrity and manifest completeness |
| GAP-0086 payroll report/Compliance payslip reader scoping | GAP-0102 / GAP-0046 | Concrete sensitive read-path scope vs manifest completeness and parent equality |
| GAP-0104 Recruitment requisition department/designation/branch validation | GAP-0102 | Concrete active writer defect vs expected-reference inventory coverage |
| GAP-0093 communication/survey feature wiring | GAP-0085 | Product/route wiring absence vs dormant announcement-read helper with unsafe behavior if wired |
| GAP-0118 onboarding draft employee_id validation | GAP-0046 / GAP-0102 | Concrete active request-body writer defect vs broad same-company integrity and manifest coverage |
| GAP-0115 malformed Central SQL delimiter | GAP-0003 | Syntax defect in Central migration/bootstrap artifacts vs absence of canonical operational PostgreSQL migration baseline |
| GAP-0116 unbounded tenant Prisma client lifecycle | GAP-0113 | Process resource/pool lifecycle vs explicit worker datasource propagation/fallback |

## 5. Phase report and manifest corrections applied

- Phase 72 report: appended erratum that its finding is canonical GAP-0082, not a new GAP-0117.
- Phase 73 report: salary structure finding explicitly cross-referenced to GAP-0081; payroll report/Compliance child payslip reads to GAP-0086.
- Phase 74 report: Recruitment requisition writer validation explicitly cross-referenced to GAP-0104; GAP-0102 remains manifest completeness.
- Phase 75 report: communication/survey route absence cross-referenced to GAP-0093; dormant announcement-read helper to GAP-0085.
- Expected-reference manifest: Employee nested child rows now point to GAP-0082; Payroll, Recruitment and Notifications rows carry their canonical gap references and duplicate dispositions.
- Master risk register: GAP-0117 marked Superseded duplicate of GAP-0082; GAP-0041 marked Superseded duplicate of GAP-0003; deduplication/overlap appendix added.
- Phase 68–76 source evidence remains intact. No historical report was deleted.

## 6. Status caveats carried forward

- Fixed — Awaiting Verification is not Verified Closed. This includes GAP-0001, GAP-0020, GAP-0022, GAP-0023, GAP-0026, GAP-0029, GAP-0036, GAP-0065, GAP-0067 and GAP-0069, as recorded in their phase notes.
- Verified Closed source/runtime scope: GAP-0021 missing export handler; GAP-0066 payment controller syntax defect. These closures do not close broader billing/payment acceptance tasks.
- Exact-head CI verified scoped fixes: GAP-0070 and GAP-0072. Their scope is limited to the documented Attendance schema/assignment fixes.
- Superseded IDs must not be counted as active defects: GAP-0030, GAP-0033 at source level, GAP-0041, GAP-0053, GAP-0054, GAP-0059 and GAP-0117.
- GAP-0026, GAP-0022, GAP-0023, GAP-0029 and GAP-0036 remain awaiting full E2E/CI verification where stated; do not upgrade their status based solely on old test results.
- GAP-0042's original feature-flag concern was corrected for new registration in Phase 15; every DB-config connection path and outbound egress policy still require review under GAP-0043 and the customer-managed connection decision. Do not describe the original GAP-0042 note as a proven SSRF exploit.
- The remaining 118-ID normalized status/owner/evidence matrix is not yet complete. The next phase must verify the source and acceptance state for every active canonical finding, not merely repeat old notes.

## 7. Verification and safety

- Starting HEAD verified identical to `f8ad7589623040f4e6a53f1aaa0cf2d0be6ffe28`.
- Parsed all unique GAP identifiers from the current master risk register and checked initial table rows, detailed sections and later phase dispositions.
- Re-fetched the Phase 72–75 reports and expected-reference manifest before adding cross-reference errata.
- No tests, runtime requests, DB queries, Prisma validation, SQL/DDL/migrations, backup/restore, deployment, payments/provider calls, credential changes or destructive operations.
- No application source/test/schema/SQL changes. Documentation only. `main` untouched.
- Next: normalize the complete canonical gap matrix, then do source-evidence verification for every remaining active P0/P1 and all migration blockers. Keep `copyAllowed: false` and implementation blocked until independent roadmap verification.
