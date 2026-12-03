# HRMS — Module 00: Master Audit Reconciliation

- **Document ID:** HRMS-AUDIT-M00-001
- **Date:** 2026-12-03 (Asia/Kolkata)
- **Repository:** `Krinki-dev/HRMS`
- **Working branch:** `architecture/postgres-tenant-isolation`
- **Protected branch:** `main` (not modified)
- **Working branch HEAD at inspection:** `be27713d7efbcf1fe1b2ec7fac00b854070335fa`
- **Main HEAD at inspection:** `cd400a602eb255029c1daeeae1d35f0c7b7ee948`
- **Branch comparison:** 1,958 commits ahead of main; 0 behind, according to GitHub compare at inspection time.
- **Mode:** Documentation and repository metadata inspection only.
- **Application code/tests/schema/SQL:** unchanged by this reconciliation step.

## 1. Purpose

Establish one trustworthy identity and status source for all historical audit findings before beginning the next product-module audit. This document records discrepancies discovered in the existing audit artifacts. It does not declare any finding fixed, verified, or closed.

## 2. Verified repository baseline

The repository exists and is public. The working branch `architecture/postgres-tenant-isolation` exists and is the branch named by the project's current handoff and execution plan. The protected branch is `main`; it was not modified.

The working branch HEAD is `be27713d7efbcf1fe1b2ec7fac00b854070335fa`, whose commit message is `docs(audit): advance continuation handoff to Phase 135`. Main HEAD is `cd400a602eb255029c1daeeae1d35f0c7b7ee948`.

The branch comparison reports 1,958 commits ahead and 0 behind. This is a material difference from the older handoff statement of 378 commits ahead. The live ref comparison in this document supersedes that older count. Do not merge the branch into main as part of this audit; review the branch's accumulated change set separately before any integration decision.

## 3. Audit artifact reconciliation

| Artifact | Observed state | Reconciliation result |
|---|---|---|
| `37_MASTER_GAP_AND_RISK_REGISTER.md` | Contains 154 distinct IDs, GAP-0001 through GAP-0154 | Latest broad findings ledger located |
| `39_GAP_STATUS_MATRIX_DRAFT.md` | Contains 154 distinct IDs in the structured table (GAP-0001 through GAP-0154); 203 historical/phase table rows. The 28 appended rows preserve inherited/static-review statuses and are not fresh verification | Structurally complete for all historical IDs; not a release sign-off |
| `36_MASTER_MODULE_COMPLETION_TRACKER.md` | Updated 2026-12-03 with Phase 138 evidence; dimensions remain Not Assessed until evidence is checked | Stale for the latest audit phases; module completion must not be inferred from the GAP register |
| `CYCLE-01-SOURCE-AUDIT-PHASE-135.md` | Dated 2026-12-01; static review only | Adds/reports GAP-0148, GAP-0149 and GAP-0150; no tests executed and no app code changed |
| `00_CHAT_HANDOFF_CONTINUATION.md` | Handoff date 2026-12-01; includes older branch divergence count | Update required to record the current baseline and this reconciliation |

### 3.1 Critical count discrepancy

- The findings register contains **154 distinct historical IDs**.
- The structured status matrix contains **154 distinct IDs**.
- The structured status matrix now includes one canonical row for each of the 154 historical IDs. The 28 rows GAP-0127–GAP-0154 were appended from inherited register/phase notes; their current status/evidence remains provisional until revalidated.
- The matrix's 203 rows are not 203 unique issues; repeated rows include phase-specific evidence addenda and crosswalks.
- The matrix's canonical table now covers GAP-0001–GAP-0154; its latest 28 rows are inherited/static-review snapshots, not new verification.
- The explicit disposition crosswalk yields **143 canonical finding/workstream groups** from 154 historical IDs: 7 confirmed duplicate aliases, 1 residual-scope ID, 1 scope-expansion ID and 2 superseded records are not independent active findings. This is a reconciled workstream count, **not** an exact technical root-cause count; broad findings can bundle multiple causes and related findings can share controls. Exact unique technical root-cause count remains Unknown and must not be inferred from arithmetic.

No open/fixed/verified totals are published by this reconciliation. The matrix has repeated, phase-specific status rows and is explicitly marked DRAFT; status counts must be rebuilt by one canonical record per ID after reviewing later phase dispositions and current source/test evidence.

## 4. Known duplicate, consolidation and supersession relationships

The existing documents explicitly record these relationships. Preserve every historical ID and its evidence, but create only one implementation task for each confirmed canonical root cause.

| Historical ID | Canonical / disposition | Handling |
|---|---|---|
| GAP-0041 | GAP-0003 | Superseded duplicate |
| GAP-0109 | GAP-0091 | Superseded duplicate |
| GAP-0117 | GAP-0082 | Superseded duplicate |
| GAP-0053 | GAP-0035 | Consolidated |
| GAP-0054 | GAP-0034 | Consolidated |
| GAP-0059 | GAP-0032 | Residual scope only |
| GAP-0052 | GAP-0006 | Scope expansion, not a separate top-level task |
| GAP-0030 | Superseded / not a defect under frozen architecture | Retain historical record; no operational-RLS remediation task |
| GAP-0033 | Superseded at source level | Keep residual runtime acceptance separate |
| GAP-0097 | GAP-0039 | Confirmed duplicate: both describe the same employee CSV serializer escaping gap (formula prefixes and leading control/whitespace variants); retain GAP-0097 as historical alias |

Other findings are explicitly related but distinct in the matrix, including GAP-0081 vs GAP-0046, GAP-0086 vs GAP-0102, GAP-0104 vs GAP-0102, and GAP-0093 vs GAP-0085. Preserve those distinctions unless source-level root-cause evidence proves otherwise.

## 5. Findings missing from the structured status table

GAP-0127–GAP-0153 were previously narrative-only or absent from the structured matrix. Phase 137 added one canonical row for each. They remain provisional pending current source and acceptance evidence.

### GAP-0127–GAP-0137 — earlier narrative-only IDs

| ID | Priority | Module / capability | Recorded issue summary | Recorded status |
|---|---|---|---|---|
| GAP-0127 | P1 | Authentication / OTP | OTP verification and attempt increments have read-then-delete/read-then-set race windows; concurrent requests may consume one code more than once | Open |
| GAP-0128 | P1 | Notifications / Email security | SMTP TLS certificate and hostname verification are disabled in shared and test-email transports | Open |
| GAP-0129 | P2 | Notifications / Email configuration | SMTP transporter cache key omits password and TLS mode; settings changes do not invalidate the cache | Open |
| GAP-0130 | P1 | Dashboard / Tenant data isolation | Dashboard statistics and birthday data are not scoped to the authenticated operational company | Open |
| GAP-0131 | P2 | Dashboard / Frontend integration | Dashboard calls optional API methods that are not exported, silently rendering empty activity/birthday panels | Open |
| GAP-0132 | P1 | Recruitment → Employee lifecycle | Candidate conversion writes a field absent from the Employee Prisma model | Open |
| GAP-0133 | P2 | Performance / Appraisals | Concurrent appraisal submissions can create duplicate records; matching unique constraint is absent | Open |
| GAP-0134 | P2 | Performance / Goals | Concurrent goal creation can exceed the 100% cycle weightage limit | Open |
| GAP-0135 | P2 | Assets | Concurrent asset allocation can create multiple active allocations for one asset | Open |
| GAP-0136 | P1 | Employee documents / Privacy | Employee document metadata and file URLs are exposed without sensitive-data permission | Open |
| GAP-0137 | P2 | Employee documents / Verification | Document creator can self-assert verification without a separate reviewer permission/workflow | Open |

### GAP-0138–GAP-0150 — detailed later register entries


| ID | Priority | Module / capability | Recorded issue summary | Recorded status |
|---|---|---|---|---|
| GAP-0138 | P1 | Payroll | Manual LOP edits do not fully recalculate payslip earnings, deductions, statutory bases and parent aggregates | Open |
| GAP-0139 | P2 | Payroll / Notifications | Repeated publishRun calls can resend payslip emails; no durable per-recipient idempotency ledger | Open |
| GAP-0140 | P2 | Backup / Operations | Retention cleanup reads only the first page from Google Drive and OneDrive | Open |
| GAP-0141 | P1 | Employee records | Bulk replacement soft-deletes active child rows and sequentially inserts replacements without one transaction | Open |
| GAP-0142 | P2 | Compliance | Bulk PF/UAN update can partially commit before a later invalid/foreign employee or DB error | Open |
| GAP-0143 | P1 | Employee / Payroll security | Bank-account mutations lack the dedicated sensitive-write permission used by sensitive reads | Open |
| GAP-0144 | P1 | Compliance / Form 16 | Bulk Form 16 export lacks a dedicated sensitive-export permission | Open |
| GAP-0145 | P2 | Payroll / Email | Payslip publication email claims an attachment but caller does not pass a generated PDF buffer | Open |
| GAP-0146 | P2 | Shared Email / Notifications | User-controlled values are interpolated into outbound HTML without contextual escaping | Open |
| GAP-0147 | P2 | Logging / Privacy | Application logs include unmasked personal identifiers such as names, email and phone | Open |
| GAP-0148 | P1 | KYC Upload | File is persisted before HR authorization; several early-return paths leave temporary files | Open |
| GAP-0149 | P1 | KYC ZIP Parser | Decompressed-size, entry-count and compression-ratio limits are absent | Open |
| GAP-0150 | P1 | GST Automation | Routes lack authentication/rate limits; task records are unbounded and task status lacks owner binding | Open |

These are inherited source-audit findings, not independently re-tested by Module 00. GAP-0151–GAP-0153 remain separate source-confirmed findings; GAP-0154 is a historical alias of GAP-0089. None has runtime verification in this reconciliation. Phase 135 states that no tests were executed. Do not treat these rows as implementation-ready until the relevant module audit confirms current source, route wiring, tests and acceptance criteria.

## 6. Status rules for the rebuilt canonical register

Every GAP ID must have exactly one current canonical row with these fields:

1. Historical GAP ID.
2. Canonical root-cause ID (self if no merge).
3. Primary module and optional related modules.
4. Severity (P0–P3).
5. Current status: Open, In Analysis, Planned, Plan Verification, In Progress, Fixed — Awaiting Verification, Verified Closed, Blocked, Accepted Risk or Superseded.
6. Source evidence: exact path and relevant function/route/model.
7. Evidence commit SHA.
8. Root cause (Confirmed / Probable / Unknown).
9. Related IDs and duplicate disposition.
10. Implementation task ID (one per canonical root cause).
11. Acceptance criteria and required tests.
12. Verification evidence and exact tested commit SHA.
13. Last reviewed date and reviewer.

A source change or passing unit test does not automatically close a finding. Closure requires all applicable acceptance tests, including tenant/company-negative tests where relevant. A status without current evidence remains provisional.

## 7. Required actions to finish Module 00

| Task | Action | Completion condition |
|---|---|---|
| M00-01 | Reconcile all 154 IDs against every phase report and the master register | **Complete — reconciled historical inventory**; all 154 IDs present in the consolidated register |
| M00-02 | Resolve duplicate candidates and preserve history | **Complete for documented candidates** — seven confirmed duplicate IDs now have one canonical remediation each, including GAP-0154→GAP-0089; GAP-0052/0059 remain scope/residual mappings and GAP-0030/0033 retain their separate superseded dispositions |
| M00-03 | Rebuild status matrix through GAP-0154 | **Complete — 154 canonical rows** in `39_GAP_STATUS_MATRIX_DRAFT.md` and one-row-per-ID register in `41_CONSOLIDATED_MASTER_GAP_REGISTER.md`; 28 appended statuses remain inherited/provisional |
| M00-04 | Reconcile severity and module ownership | **Complete — reconciled owner map** in `41_CONSOLIDATED_MASTER_GAP_REGISTER.md`; 6 deliberately cross-cutting workstreams are explicitly classified; no owner-map row remains unassigned |
| M00-05 | Sync module completion tracker | **Synced 2026-12-03**; all dimensions remain Not Assessed unless full evidence supports promotion |
| M00-06 | Freeze baseline and document next module | **Recorded** — Phase 138 bounded scope/report established; next work remains gated by evidence/status reconciliation |

### Module 00 exit criteria

Module 00 **reconciliation is Complete**: the 154-ID inventory, 143 canonical finding/workstream groups, duplicate/scope/supersession crosswalk and ownership map are reconciled; the tracker and handoff are synced. The exact technical root-cause count and current source/test status adjudication across inherited findings remain open as full-audit work, not as unfinished structural reconciliation. Do not mark any feature or module Verified/Production Ready from this documentation result.

## 8. Safety and execution boundary

This step performed repository metadata and documentation inspection only. No application source, test, Prisma schema, SQL migration, database, deployment, payment provider, customer data or production resource was changed or accessed. No tests were executed. The protected `main` branch was not modified.

The next product-module audit must begin only after Module 00 reaches its exit criteria. It must audit one bounded module end-to-end, lock its findings, verify its plan, implement, test and update the three documentation audiences before moving to the next module.


## 2026-12-03 update — Phase 136 and ownership map

- Consolidated historical inventory now contains **152 IDs (GAP-0001–GAP-0152)**. The 150-ID inventory was extended with Phase 136 findings GAP-0151 and GAP-0152. Historical ID count is not unique root-cause count.
- M00-04: reconciled primary module/workstream ownership is mapped for all 154 IDs in the consolidated register. Six cross-cutting workstreams are deliberately classified as cross-module responsibilities; they are not unassigned owner rows. This is module ownership, not individual staffing assignment.
- M00-05: tracker updated; module dimensions remain Not Assessed where full route → service → data → tests → E2E evidence is absent.
- M00-06: baseline and Phase 138 scope/report recorded. Module 00 reconciliation is Complete. Full current source/test status revalidation and exact technical root-cause analysis remain part of the ongoing project-wide audit; owner-map classification is complete.
- Phase 136 adds GAP-0151 (UIDAI XML signature verification absent) and GAP-0152 (duplicate KYC routes; root handler shadows nested handler). See `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-136.md`.


## 2026-12-03 Phase 137 update

- Added GAP-0153 P1: tenant SMTP configuration accepts host/port values without destination/egress restrictions; test and normal email paths can initiate outbound connections to the saved endpoint. No private target was contacted.
- Consolidated inventory now contains 153 historical IDs through GAP-0153. The structured status matrix still has 126 IDs; 27 IDs (GAP-0127–GAP-0153) lack structured canonical rows there.
- Primary module ownership map extended to GAP-0153. Module 00 remains In Progress; root-cause/status adjudication is not complete.
- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-137.md`.


## 2026-12-03 Phase 137 matrix completion note

- `39_GAP_STATUS_MATRIX_DRAFT.md` now has 153 canonical historical-ID rows (GAP-0001–GAP-0153) and 202 total historical/phase table rows. The 28 newly added rows preserve inherited/static-review status and are not fresh runtime verification.
- M00-03 is complete as a structural one-row-per-ID matrix task. Current status adjudication, root-cause count and verification remain open; Module 00 stays In Progress.


## 2026-12-03 authoritative correction — Phase 138

This correction supersedes older count/status statements above where they conflict.

- Latest bounded source-audit report: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-138.md`; it recorded GAP-0154 P2 for KYC task cancellation; subsequent duplicate adjudication maps it to existing GAP-0089 P1 because both describe the same task-ID-only cancellation ownership defect. Static source review only; no cross-company HTTP request or runtime task mutation was performed.
- Current historical inventory: **154 IDs (GAP-0001–GAP-0154)**. This is not a unique root-cause count. The consolidated register now contains one primary row per historical ID; its historical summary/crosswalk rows are additional records, not additional findings.
- Current matrix: **154 unique canonical IDs** and **203 total GAP table rows** including phase/historical addenda. GAP-0127–GAP-0154 are 28 inherited/static-review additions; they are not fresh runtime verification. Do not publish open/fixed/closed totals from this draft.
- The tracker includes Phase 138 evidence and keeps all module dimensions Not Assessed absent complete route-to-E2E evidence. Six cross-cutting workstreams are explicitly classified; no owner-map row remains unassigned.
- Module 00 reconciliation is **Complete**. Current source/test status adjudication across the historical set and exact technical root-cause count remain open for the full project audit. No feature/module sign-off or implementation authorization is implied. `main` remains protected and untouched.


## 2026-12-03 duplicate and ownership adjudication addendum

- **GAP-0154 → GAP-0089:** Phase 138 is a narrower re-discovery of the previously recorded Automation task-cancellation defect. Keep GAP-0154 as historical alias; GAP-0089 is the single P1 remediation item. The older GAP-0089 also covers CAPTCHA/OTP/confirmation updates that pre-read by company but subsequently write by task ID alone; acceptance must cover every such write path.
- Explicit disposition crosswalk: 7 confirmed duplicate IDs (GAP-0041→0003, GAP-0053→0035, GAP-0054→0034, GAP-0097→0039, GAP-0109→0091, GAP-0117→0082, GAP-0154→0089); 1 scope expansion (GAP-0052→0006); 1 residual scope (GAP-0059→0032); GAP-0030 is not a defect under frozen architecture; GAP-0033 is superseded at source but retains separate runtime acceptance. Preserve all 154 historical IDs.
- Owner-map recheck found six explicitly cross-cutting/provisional primary owners remain: GAP-0007, GAP-0009, GAP-0012, GAP-0013, GAP-0014 and GAP-0019. The prior “10” count was stale and unsupported by the actual owner table. The current table has six unresolved cross-cutting assignments; confirm them during their respective module audits. GAP-0089 is assigned to Automation/KYC task lifecycle based on Phase 42 and subsequent risk-register evidence.
- Root-cause count remains Unknown by design: the crosswalk resolves known duplicates/scope relations but does not collapse broad bundled findings or infer equivalence from shared security themes. The matrix remains provisional for inherited statuses; no runtime/source status promotion is made here.


## Module 00 reconciliation closure boundary

The reconciliation deliverables are now complete for the available documentary evidence: 154 historical IDs are represented, 143 canonical finding/workstream groups are identified by the explicit disposition crosswalk, duplicate/scope/supersession relationships are mapped, and all 154 IDs have a primary module/workstream owner. Six workstreams are intentionally cross-cutting. The exact technical root-cause count and current source/test/runtime status of inherited findings are not established by document reconciliation and remain open for the full module audit; therefore this does not mark any feature/module Verified, Production Ready or Closed.
