# HRMS Module Closure Ledger — PR #24

> **Historical record:** This ledger documents the PR #24 execution cycle and its 87-model baseline. It is retained for historical evidence and prior owner-approved workflow rules; it is not the active branch/PR tracker for the 2026-12-31 audit. Current audit work is tracked in [PR #35](https://github.com/Krinki-dev/HRMS/pull/35) on `audit/platform-admin-and-deployment-readiness-2026-12-31`, with 91 Operational Prisma models and 23 Central Prisma models. Preserve this ledger; do not infer current module closure from its old statuses.


**Purpose:** Single source of truth for completing PR #24 without duplicate audits, duplicate gap IDs, repeated fixes, or scattered phase reports.

**Repository:** `Krinki-dev/HRMS`  
**Working branch:** `fix/role-tenant-isolation-ci`  
**PR:** [#24](https://github.com/Krinki-dev/HRMS/pull/24)  
**P0 parent issue:** [#18](https://github.com/Krinki-dev/HRMS/issues/18)

## 1. Permanent audit and GAP-correction protocol — user-approved

**This section is the controlling, stable workflow decision. Do not silently replace it with a different audit cadence.** It supersedes any older wording in this ledger that requires a full 87-model re-audit for every correction, or that requires unrelated GAPs to be processed serially one-by-one.

### A. Full Audit Cycle — discovery across all 87 models

1. At the start of a new full audit cycle, audit the complete 87-model inventory and its relevant access paths to discover and record gaps.
2. Record the cycle identifier, audit date, 87-model baseline, evidence, discovered GAP IDs, severity and initial status in the canonical Master Gap and Risk Register and this ledger.
3. This is the broad discovery pass. Do not repeat it merely because one GAP is being corrected.
4. A later full audit cycle deliberately rechecks all 87 models and can rediscover residual, missed, regressed or newly introduced gaps. That is the planned safety net.

### B. Individual GAP Correction Cycle — impact-scoped

For each discovered GAP, use this fixed sequence:

1. **Understand the finding:** read its canonical GAP entry, acceptance criteria, prior decisions, source evidence and existing tests.
2. **Impact/assumption analysis first:** before editing code, write down the root-cause hypothesis, assumptions, affected trust boundary/data flow, plausible side effects and likely impacted models/components. Identify what is explicitly out of scope.
3. **Select a bounded impact set:** inspect only the models, relations, routes, controllers, services, workers, raw SQL, migrations, imports/exports or UI flows that the impact analysis says could be affected. Reuse existing evidence; add to the set only when new evidence justifies it.
4. **Correct the defect:** implement the smallest safe correction that satisfies the GAP's acceptance criteria.
5. **Targeted verification:** add/run focused regression tests for the affected paths, plus relevant integration tests and required CI checks. Do not rerun or demand a fresh full 87-model audit for this individual correction.
6. **Record residual risk:** if a possible issue remains outside the scoped impact or cannot be verified in this correction cycle, record it transparently against the relevant existing GAP or as a deferred/residual item. Do not hide it and do not expand the current correction indefinitely without evidence.
7. **Close with evidence:** update the same canonical GAP ID with impacted scope, code/test evidence, exact commit SHA, CI run/results and residual-risk disposition. Mark **Verified Closed** only when its own acceptance criteria pass. Otherwise keep it open, blocked or awaiting verification.
8. Move to another GAP when the current correction batch is adequately verified or explicitly dispositioned; unrelated GAPs do not need to be serially blocked behind it. Preserve one clearly identified active correction focus at a time unless a genuine dependency requires parallel work.

### C. Scope-control rules

- **Full 87-model audit = cycle-level discovery.** **Impact-scoped model checks = GAP-level correction.** Never confuse these two scopes.
- Do not re-audit all 87 models during every GAP fix. Do not mark unaffected models VERIFIED merely because a neighbouring GAP was corrected.
- If the impact analysis reveals a wider blast radius than expected, expand only to the newly implicated models/paths and document why.
- A narrow fix can close its own GAP without certifying the entire 87-model inventory or closing the parent P0 issue.
- Do not create duplicate GAP IDs. Update the canonical finding and preserve historical aliases/crosswalks.
- Keep all PR #24 work on `fix/role-tenant-isolation-ci` and within existing PR #24. Do not create another branch or PR. Do not touch production/customer databases, live storage, migrations or deployments as part of this remediation.
- Any proposed change to this permanent workflow requires explaining the concrete reason and obtaining the user's agreement first.

### D. Durable decision record — required fields for every GAP batch

Record these fields in the canonical register/ledger:
- Full Audit Cycle ID and source GAP ID.
- Finding/root cause and acceptance criteria.
- Assumptions and impact hypothesis (including trust boundary/data flow).
- In-scope impacted models/components/paths and why each is included.
- Explicitly excluded scope and rationale.
- Code changes and exact commit SHA.
- Focused tests, integration tests and exact-head CI evidence.
- Residual risks/deferred checks and how the next full audit can rediscover them.
- Final disposition: Verified Closed, Fixed — Awaiting Verification, Open, Blocked, Accepted Risk or Superseded.

## 2. Finding and module-cycle states

### Finding states (canonical GAP register)

Use the master register's existing status vocabulary. The target closure status is **Verified Closed**, and it requires objective acceptance evidence recorded against the same GAP ID. If the implementation exists but evidence is missing, keep **Fixed — Awaiting Verification** (or the closest existing in-progress status); do not call it closed.

### Module states (cycle-level, not permanent completion)

- **NOT_STARTED** — this module has not entered the current cycle.
- **IN_PROGRESS** — current module's bounded baseline is being aligned and verified.
- **BASELINE_OK — CYCLE N** — frontend, backend and database behavior/contracts are aligned to the agreed acceptance level for this cycle; key workflows and relevant tests pass; known residual improvements are recorded for a later cycle.
- **BLOCKED** — a specific dependency prevents this cycle's baseline acceptance.
- **REOPENED IN CURRENT CYCLE** — a reproducible regression or newly discovered blocker requires correction before moving forward.

**BASELINE_OK is not “module complete forever”.** It is a time-bounded engineering acceptance point. Once the current module reaches BASELINE_OK for this cycle, move to the next module. Do not keep the team on the same module for years chasing every possible enhancement. Future improvement cycles may revisit any module and raise its baseline.

Only one module may be IN_PROGRESS at a time.

### Minimum baseline acceptance for a module

A module may be marked BASELINE_OK for the current cycle when:
- Its agreed in-scope user journeys work end-to-end across the **frontend ↔ backend ↔ database** layers.
- API contracts, validation, authorization/tenant scope, persistence and frontend data handling are consistent.
- The key create/read/update/delete or lifecycle flows applicable to that module work; important error and permission cases fail safely.
- Relevant unit/service tests and targeted PostgreSQL integration/API tests pass; frontend build and relevant UI/API contract checks pass.
- No known release-blocking P0/P1 defect remains in that module's agreed current-cycle scope.
- Any non-blocking enhancement, polish, scalability or broader coverage is logged against an existing GAP ID or a clearly scoped future-cycle backlog item, without holding the module open.

The baseline is deliberately finite. It is not a claim that every edge case, UX enhancement, performance optimization or future requirement has been exhausted.

## 3. Execution sequence

### Phase A — full-cycle discovery and impact-scoped GAP remediation

1. At the beginning of each full audit cycle, inspect all 87 models and the associated access paths needed for discovery. Record the complete findings in the canonical Master Gap and Risk Register.
2. For each finding selected for correction, complete the impact/assumption analysis before code changes. The analysis defines the bounded model/path set for that GAP.
3. Re-check only that bounded impact set during the correction. Do not repeat the full 87-model audit for each GAP.
4. Implement the correction, add/run targeted regression coverage, run relevant integration/CI checks, and update the same canonical GAP ID with exact evidence.
5. Record anything not proven or outside the correction scope as residual risk/deferred work. The next full audit cycle will revisit all 87 models and rediscover any remaining/new gap.
6. A GAP is Verified Closed only when its own acceptance criteria are met. Closing a narrow GAP does not certify the full model matrix or close parent issue #18.
7. Keep the active correction focus clear. Do not force unrelated GAPs into a serial queue merely because another GAP is being worked.

### Phase B — repeatable module improvement cycle

After Phase A is complete, work through the dependency order below. For each module, agree a finite current-cycle scope, align frontend/backend/database behavior, meet the minimum baseline acceptance, record residual improvements for a future cycle, mark **BASELINE_OK — CYCLE N**, and move on.

1. **Foundation — Tenant identity, provisioning, authentication, active company membership, request DB/company context, users, roles and permissions.**
2. **Organisation master data — Branches, departments, designations, shifts, holidays and leave types.**
3. **Employee lifecycle — Employee master, onboarding, nested employee records, documents, bank details, transfers and exit.**
4. **Attendance.**
5. **Leave and leave encashment.**
6. **Payroll and payslip publication.**
7. **Compliance and statutory filings.**
8. **Recruitment and candidate onboarding.**
9. **Training.**
10. **Assets and Expenses.**
11. **Performance, Reports, Notifications, Audit and remaining operational/background integrations.**
12. **Cross-cutting baseline — 87-model dispositions, raw SQL, workers, imports/exports, storage and topology-specific evidence.**

This order is a practical dependency sequence, not a permanent freeze. A later cycle can revisit any module. A module is reopened within the same cycle only for a reproducible regression, a missed in-scope acceptance criterion or a newly evidenced release blocker—not merely because an optional enhancement exists.

## 4. Current work position: PR #24 backlog reconciliation

**Phase A progress:** `GAP-0001` is **VERIFIED CLOSED** at exact SHA `b6a3c33c4127c033e614a811f4dec11958b6eb99`. Its HTTP + disposable-PostgreSQL acceptance test and exact-head Backend, Frontend Build and Tenant Migration PostgreSQL Integration workflows passed. The detailed evidence is recorded in the canonical Master Gap Register.

**Current active finding:** `GAP-0002`. Work on this finding next; do not skip ahead or begin Phase B until the remaining existing PR #24 findings have been processed in sequence.

**GAP-0002 current scoped correction and verification:** nested Automation Management task writes were changed to use a shared `id + company_id` conditional update helper in root and nested Automation routes. Unit tests cover the company-bound predicate, foreign/reassigned task rejection and missing company context; restricted-role two-company PostgreSQL coverage proves foreign rejection and same-company success. The matrix/schema parity test now requires all 87 Operational Prisma models exactly once with schema-matching ownership classifications. The CI role bootstrap also verifies the Operational app role is non-owner, has no elevated role flags, does not inherit role membership, and has only the required application grants. **Exact current PR-head verification:** `7ea66754761dfc63e84179786308a644b8c073a2`; Backend Tests run `50222558977` (#3976) **825 passed, 0 failed, 0 skipped**; Frontend Build run `50222558990` (#936) **passed**; Tenant Migration PostgreSQL Integration run `50222559057` (#3317) **passed**. GAP-0002 remains OPEN pending the complete 87-model mounted API/service/worker/raw-SQL/import/export inventory, adversarial two-company coverage, and explicit dispositions for the 17 NOT_ASSESSED models. Current matrix: 70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED.

**Next improvement cycle:** not started; Phase A is still in progress.

The earlier Foundation-first work plan is retained as the starting point for Phase B, but it does **not** override the priority to close the existing PR #24 findings first.

When Phase B starts, use the following Foundation scope and evidence as the initial baseline input (not as a demand for permanent completeness):

**Foundation baseline scope:**
- Tenant provisioning lifecycle and canonical Central Tenant ID ↔ Operational Company ID mapping.
- Storage/database target resolution and fail-closed behavior for inactive, pending, failed or unready tenants.
- Login, OTP, refresh-token and tenant/company selection boundaries.
- Trusted company identity and resolved Operational DB propagation to mounted Operational routes.
- Active user membership in the selected Operational company.
- User-to-Employee link ownership and soft-delete behavior.
- Company-owned roles and explicitly global system roles; role assignment, counts, update/removal and notification recipients.
- Missing/forged company context and route-mount guard coverage.
- Relevant Central RLS boundary must not be confused with Operational company isolation.

**Existing Foundation evidence to reuse (do not recreate without a demonstrated gap):**
- `backend/test/operational-auth-company-membership.integration.test.js`
- `backend/test/operational-route-company-context.test.js`
- `backend/test/auth-company-selection.test.js`
- `backend/test/roles-company-ownership.integration.test.js`
- `backend/test/roles-company-ownership.test.js`
- `backend/test/provisioning-recovery.service.test.js`
- `backend/test/README.md`
- `backend/test/operational-model-ownership-inventory.test.js`

**Foundation current-cycle checks (when Phase B reaches it):**
- Reconcile refresh-token rotation/revocation, password-reset one-time consumption and session invalidation against existing canonical GAP IDs.
- Confirm mounted Operational route groups fail closed for absent/invalid company context or membership.
- Verify DB handle and company identity across supported request/worker boundaries; no URL-only fallback.
- Check same-company, foreign-company, inactive, deleted and permitted global-system cases.
- Verify key authenticated frontend/API/database journeys and record non-blocking residual work for the next cycle.

**Foundation baseline exit:** The finite current-cycle scope above passes the baseline acceptance criteria and has no unresolved in-scope P0/P1 blocker. Then mark **BASELINE_OK — CYCLE N** and move to Organisation Master Data. Do not describe Foundation as permanently complete.

## 5. Previously verified PR checkpoint — evidence reuse

The following code/test checkpoint is recorded and must be reused, not reimplemented:

- **Exact verified code/test SHA:** `815317a6e36665d69fe30ef02983928c699393c0`
- **Backend Tests:** run `50210834909` — 819 passed, 0 failed, 0 skipped.
- **Frontend Build:** run `50210834867` — passed.
- **Tenant Migration PostgreSQL Integration:** run `50210835010` — passed.
- Subsequent PR branch changes relative to this checkpoint were documentation-only at the time of this ledger creation; no application/test code changes were included in that four-commit documentation delta.
- This checkpoint proves the selected paths covered by those tests. It does **not** certify every module or all 87 Operational models.

A CI failure on a different ref must not be attributed to PR #24. Compare the failing run's exact `head_sha` with the PR branch SHA before changing code. In particular, a failure on the merge-base/main commit is not evidence that the PR code failed.

## 6. Canonical finding and documentation policy

- `HRMS_Blueprint/37_MASTER_GAP_AND_RISK_REGISTER.md` remains the canonical gap register.
- `HRMS_Blueprint/cycles/CYCLE-01-87-MODEL-VERIFICATION-MATRIX.md` remains the canonical model inventory/status matrix.
- This file is the canonical module sequencing and closure ledger.
- Existing phase reports remain historical evidence. Do not create another report that repeats an existing finding or copies the same status into a new GAP ID.
- When a module changes, update its existing canonical GAP rows and this ledger in the same documentation batch. A phase report is justified only for a distinct implementation batch with source changes and new test evidence.

## 7. Current global P0 status

Issue #18 remains **OPEN P0**. The model matrix checkpoint remains **70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED**. Selected module fixes and passing tests are meaningful progress, but they are not full 87-model certification.

PR #24 merged into `main` at `949518599b8df39bfb8fa7e0352b776e4ce8`; PR #25 at `1705d718f1af3c5aa500581c7cea2ec3b2700492`; PR #26 at `60cd665e4c17c833b667ed6aecafc934ee540f38`; PR #27 at `81d33c5441bf3e9e871ac4657085b2d9c60e2113`; PR #28 at `0d0e55ddcc10c65d9c990314f142e4e1f468558e`. PR #29 is the active Attendance contract continuation. No production/customer database, production migration, live storage/provider operation or deployment was used.


## 8. Current repository and merge instruction (latest user-confirmed)

- Start each authorized work batch from the latest `main` commit on a separate working branch; do not commit directly to `main`.
- Current working branch: `fix/gap-0071-attendance-contract-2026-12-19`, created from PR #28 merge commit `0d0e55ddcc10c65d9c990314f142e4e1f468558e`. Current PR: [#29](https://github.com/Krinki-dev/HRMS/pull/29).
- Continue the agreed open-GAP sequence. Do not start GAP-0003 until GAP-0002 is fully dispositioned with model × route/service/worker/raw-SQL/import/export evidence and its acceptance criteria.
- Run focused tests and required PR CI for the authorized batch. Before merging, verify the final head SHA, all required checks, complete PR diff and GitHub mergeability. Merge only after those gates pass; otherwise keep the PR open and report the blocker.
- GAP-0004 remains explicitly on hold. Do not touch it unless the user lifts the hold.
- Do not create additional branches or PRs for this active batch unless the user authorizes another workstream.


**GAP-0002 Automation child-write race follow-up:** `automation.queue.js` now performs log/screenshot child inserts inside a Prisma transaction after a `SELECT ... FOR SHARE` parent-task ownership check on `id + company_id`. Screenshot capture is outside the transaction and ownership is rechecked under lock before persistence. Focused unit tests passed locally **5/5**. Code/test head: `2afc53dae592b310afdaf4b6a0cce0bd43a3b2ea`; exact CI head: `b7b0fdcc700fb68a016d7b89f0ea7073e12c6e75`. All later commits are documentation-only; the code/test diff is unchanged. Backend Tests run `50236138275` (#3985): **830 passed, 0 failed, 0 skipped**, including the new child-write unit tests and restricted-role PostgreSQL reassignment integration test; Frontend Build run `50236138379` (#945): **passed**; Tenant Migration PostgreSQL Integration run `50236138326` (#3326): **passed**. GAP-0002 remains OPEN P0; matrix stays 70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED.


**GAP-0002 notification_config scoped-write follow-up:** Both mounted tenant notification route families now route saves and SMTP verification-state writes through `notification.config.service.updateConfig`, which conditionally updates by `id + company_id`; service reads/saves/test-email fail closed without company context. Added seven focused unit tests (local isolated execution **7/7 passed**) and a restricted-role PostgreSQL reassignment integration test. Exact CI head `beb90c50370affa7ac4b6de5c47478a981573b78`: Backend Tests run `50237029114` (#4001) **838 passed, 0 failed, 0 skipped**, including the new restricted-role notification-config integration test; Frontend Build run `50237028938` (#961) **passed**; Tenant Migration PostgreSQL Integration run `50237029162` (#3342) **passed**. The separate Platform Admin tenant-notification handlers remain GAP-0103 work; do not mark `notification_config` VERIFIED until those paths and the rest of its model lifecycle are reconciled.


## 2026-12-18 — GAP-0002 Automation ownership CI reconciliation

- Rechecked exact PR head `b82e053691c7b8671b2381e05a990f420e07ebf5`: Backend Tests run `50237435809` (#4004) **838 passed, 0 failed, 0 skipped**; Frontend Build run `50237435683` (#964) **passed**; Tenant Migration PostgreSQL Integration run `50237435583` (#3345) **passed**.
- Backend job evidence confirms disposable Central/Operational PostgreSQL setup, restricted `hrms_operational_app` role creation, and successful completion of the backend suite. The Automation parent-lock/reassignment integration test is therefore no longer pending exact-head CI.
- Updated the 87-model matrix to record this evidence for `automation_tasks`, `automation_logs` and `automation_screenshots`; their status remains NEEDS_RECHECK because other model access paths and the full catalog/constraint audit remain incomplete.
- GAP-0002 remains OPEN P0. Matrix remains **70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED**. Do not start GAP-0003 until GAP-0002 has complete path-level dispositions and acceptance evidence.
- No production/customer database, production migration, deployment, live storage/provider operation or destructive action was performed. PR #24 remains the only workstream; no new branch or PR.


## 2026-12-19 — GAP-0002 mounted-route company-context source recheck

- Re-read the current PR branch `backend/server.js`, the Automation router index, and all 28 `backend/modules/**/**.routes.js` files. The standard server mounts the expected Operational route groups; the nested Automation index mounts root Automation, Management and public GST routes.
- All mounted Operational route groups are covered by the route-context inventory: the HR/Operational routers apply `auth` followed by `requireCompanyContext`; the two Notification configuration routers apply `auth, requireCompanyContext` on every route; Employee nested child paths apply the company-owned Employee parent guard.
- Explicit non-Operational trust boundaries remain separate: Platform Admin routes require platform-admin identity; platform/signup/auth routes use their own identity/session contracts; candidate onboarding uses its signed public-session contract; GST remains a public route with its separate abuse/ownership findings. These exemptions are not treated as ordinary tenant Operational routes.
- The current `backend/test/operational-route-company-context.test.js` checks all server-mounted route modules plus nested Automation mounts and explicit exemptions. Its exact-PR-head CI execution was included in Backend Tests run `50237435809` (#4004), which passed **838/838, 0 failed, 0 skipped**.
- No missing mounted Operational router was found in this pass. This is route-mount/context middleware evidence only; it does not prove every handler's query/write ownership, and it does not promote any of the 87 model rows to VERIFIED. GAP-0002 remains OPEN P0; matrix remains **70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED**.
- No source code, test code, schema, SQL or migration was changed in this recheck. No production/customer database, production migration, deployment, or live provider operation was performed.


## 2026-12-19 — GAP-0121 and GAP-0114 verified closures

- **GAP-0121 (P1) CLOSED:** Candidate creation enforces active job posting + authenticated company ownership; candidate list/detail hide corrupt foreign job/requisition relations; conversion rejects foreign posting/requisition and validates organization references before employee creation. Focused unit tests and two-company PostgreSQL ownership integration passed.
- **GAP-0114 (P2) CLOSED:** All six interview/offer controller actions pass the request-scoped Prisma client and authenticated company ID correctly. Company-scoped interview/offer service operations and assigned same-company interviewer checks are covered by focused tests and two-company PostgreSQL integration.
- Exact code/test head: `cd86d161b281f69bd64e5761cca5b5a1d48d8ba6`. Backend Tests run `50425171038` (#4013): **842 passed, 0 failed, 0 skipped**; Frontend Build run `50425171082` (#973): **passed**; Tenant Migration PostgreSQL Integration run `50425171307` (#3354): **passed**.
- These are scoped GAP closures only. The 87-model matrix remains **70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED**; no production/customer database, production migration, deployment or live provider operation was used. PR #24 remains unmerged.


## 2026-12-19 — GAP-0112 verified closure

- **GAP-0112 (P2) CLOSED:** Attendance bulk marking and Leave manual accrual use the declared `audit_logs.new_values` JSON field with company and actor attribution. Audit-store failures are logged with context and surfaced through `auditLogFailed` plus an explicit API warning. Business operations are not rolled back after partial writes; this failure policy is now explicit and tested.
- Focused success/failure tests cover both writers. Exact code/test head: `c8fddd5fbcbce3bd2606ef204bd22292ab55b613`. Backend Tests run `50425673422` (#4019): **845 passed, 0 failed, 0 skipped**; Frontend Build run `50425673386` (#979): **passed**; Tenant Migration PostgreSQL Integration run `50425673331` (#3360): **passed**.
- No schema field or production migration was added. No production/customer database or deployment was used. PR #24 remains unmerged; the 87-model matrix remains **70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED**.


## 2026-12-19 — GAP-0115 verified closure

- **GAP-0115 (P1) CLOSED:** Corrected the PL/pgSQL dollar-quote delimiter in both the tenant migration-jobs upgrade SQL and fresh Central bootstrap. Backend CI applied both paths successfully; PostgreSQL integration confirmed INSERT succeeds while UPDATE/DELETE are rejected by the immutable trigger. Central RLS parity tests confirm the table's platform-admin-only policy contract.
- Exact verification head: `3d2052ab96c85cd5ba117c5ad5af6481ffd42a91`. Backend Tests run `50425950342` (#4021): **847 passed, 0 failed**; Frontend Build run `50425950361` (#981): **passed**; Tenant Migration PostgreSQL Integration run `50425950402` (#3362): **passed**.
- No production/customer database, production migration, or deployment was used. PR #24 remains unmerged.


## 2026-12-19 — GAP-0119 verified closure

- **GAP-0119 (P2) CLOSED:** Tenant migration inventory no longer counts a NULL child foreign key as an orphan. Nullable references and non-NULL dangling references now occupy distinct diagnostic buckets. The NOT VALID constraint blocker and fail-closed `copyAllowed=false` behavior remain intact.
- Exact code/test head: `084a778e50ffd354bcd455462bb19bcf395dc481`. Backend Tests run `50426306838` (#4023): **847 passed, 0 failed, 0 skipped**; Frontend Build run `50426306898` (#983): **passed**; Tenant Migration PostgreSQL Integration run `50426307244` (#3364): **passed**.
- PostgreSQL regression coverage checks both nullable and dangling-reference cases. No production/customer database, migration copy, or deployment was performed. PR #24 remains unmerged.


## 2026-12-19 — GAP-0118 verified closure

- **GAP-0118 (P2) CLOSED:** Onboarding draft employee links are UUID-validated, bound to an active employee in the authenticated company, and saved with the ownership check inside a Serializable transaction. Foreign employee links are rejected; malformed IDs return a validation error. The migration inventory test now explicitly detects a company-A draft referencing a company-B employee and blocks safe-copy classification.
- Exact code/test head: `d6662b87d1f5c9deea0088e7e6f38610a19e4d2c`. Backend Tests run `50427124704` (#4026): **849 passed, 0 failed, 0 skipped**; Frontend Build run `50427124707` (#986): **passed**; Tenant Migration PostgreSQL Integration run `50427124678` (#3367): **passed**.
- No production/customer database, migration copy, or deployment was performed. PR #24 remains unmerged.


## 2026-12-19 — GAP-0120 verified closure

- **GAP-0120 (P1) CLOSED at code/CI scope:** Central KYC upgrade migration and fresh SQL bootstrap now have matching tenant-scoped RLS and `(tenant_id, aadhaar_hash)` uniqueness. Disposable PostgreSQL tests verified tenant A/B CRUD isolation, non-owner/non-superuser/non-BYPASSRLS role behavior, platform-admin visibility, and legacy NULL-tenant handling in both upgrade and fresh-bootstrap databases.
- Exact code/test head: `d6662b87d1f5c9deea0088e7e6f38610a19e4d2c`. Backend Tests run `50427124704` (#4026): **849 passed, 0 failed, 0 skipped**; Frontend Build run `50427124707` (#986): **passed**; Tenant Migration PostgreSQL Integration run `50427124678` (#3367): **passed**.
- Production Central role attributes and live `pg_policies` were not inspected; those remain a separately approved rollout gate. No production/customer database, migration, backup or deployment operation was performed. PR #24 remains unmerged.


## 2026-12-19 — GAP-0122 verified closure

- **GAP-0122 (P1) CLOSED at code/CI scope:** Leave application, approval, rejection and cancellation now combine application status, balance movement and attendance provenance in transactional writes. Employee-level locking and a PostgreSQL exclusion constraint prevent overlapping/concurrent over-reservation; expected-status conditional updates prevent duplicate decisions.
- Exact code/test head: `ec8d0d4bd21a7cfe486b9e949c6425a2aad9ae7c`. Backend Tests run `50428021952` (#4032): **854 passed, 0 failed, 0 skipped**; Frontend Build run `50428022063` (#992): **passed**; Tenant Migration PostgreSQL Integration run `50428022018` (#3373): **passed**.
- PostgreSQL fault injection verified rollback for application balance reservation, approval balance/attendance writes, rejection/cancellation balance release, and approved-cancellation attendance restoration. Concurrency coverage verifies one winner for overlap, limited balance reservation, approval and cancellation. Authenticated HTTP E2E and production rollout checks remain release gates; no production/customer database or live payroll operation was used. PR #24 remains unmerged.


## 2026-12-19 — GAP-0124 verified closure

- **GAP-0124 (P1) CLOSED:** Auth sessions now carry the globally unique Central principal row ID (`central_user_index.id`) and signed Central tenant ID. Password/OTP login, refresh, auth middleware and OTT exchange all preserve and verify the same principal. Every privilege lookup is tenant-bound; missing or ambiguous membership fails closed. Duplicate operational UUIDs across tenants cannot inherit one another's platform-admin flag.
- Exact code/test head: `23b64ff61e0eb571ac49b9bd0890dcd95498165b`. Backend Tests run `50428940153` (#4039): **854 passed, 0 failed, 0 skipped**; Frontend Build run `50428940149` (#999): **passed**; Tenant Migration PostgreSQL Integration run `50428940095` (#3380): **passed**.
- PostgreSQL regression covers same operational UUID in two Central tenants with opposite admin flags, password login, OTP, refresh and middleware; a separate HTTP integration verifies a bound platform admin can reactivate a suspended tenant. No production database or user records were inspected. PR #24 remains unmerged.


## 2026-12-19 — GAP-0002 / GAP-0156 leave_types conditional update/delete boundary (Fixed — Awaiting Verification)

- **Finding and root-cause hypothesis:** leave_types is a direct-company_id Operational model. updateLeaveType() and deleteLeaveType() previously performed a preflight findFirst({ id, company_id }) and then mutated by id alone. The company predicate was therefore not repeated at the SQL mutation boundary; a concurrent ownership change between the read and write could allow a request authenticated as Company A to mutate a row that had become Company B's.
- **Assumptions:** companyId passed to these service methods is the authenticated req.user.companyId established by auth and requireCompanyContext; request body/query values cannot override it. A company reassignment is not an ordinary leave-type route operation, but concurrent administrative, migration or data-repair activity and pre-existing corrupt rows are within the defensive threat model. The SQL predicate must remain authoritative even if the preflight read was valid.
- **Impact scope:** leave_types only; backend/modules/leave/leave.service.js methods updateLeaveType / deleteLeaveType; mounted PUT /types/:id and DELETE /types/:id routes; focused unit tests and the restricted-role two-company PostgreSQL integration suite leave-type-company-ownership.integration.test.js. Read/list paths, leave application and balance paths, and Leave transaction lifecycle are not re-audited in this correction. Existing GAP-0122 remains the separate leave lifecycle/atomicity finding.
- **Correction:** both mutations now use Prisma updateMany with the same id + company_id predicate at the write boundary and require exactly one affected row; otherwise they return the existing opaque NOT_FOUND error. updateLeaveType retains the preflight read only to calculate omitted-field defaults, then performs the conditional write and reloads the company-scoped result.
- **Regression coverage added:** unit tests assert the exact conditional predicate and fail-closed behavior when the preflight succeeds but the conditional mutation affects zero rows. The restricted-role PostgreSQL integration now tests Company A's attempted update/delete of Company B's leave type, asserts Company B's row remains unchanged, and includes same-company update/delete positive controls.
- **Code/test commits:** service fix 26869fddf114eb750da7efce5f73a7cd348da3bd; unit regressions 717bfcbf47bb33ffb2f48436b158576c27bbd627 and 72f22332c431357943f4a293048032195c3e0627; integration regression 102abf2f8e82bc74acf04f0c5abbe62d69abea0b; legacy unit-fixture alignment accb5a73a36845eb3da7275fd7bedb9d73656ab7. Current code/test head at verification: accb5a73a36845eb3da7275fd7bedb9d73656ab7.
- **Exact-head verification:** code/test head accb5a73a36845eb3da7275fd7bedb9d73656ab7 passed Backend Tests run 50434579794 (#4079): **857 passed, 0 failed, 0 skipped**; Frontend Build run 50434579750 (#1039): **passed**; Tenant Migration PostgreSQL Integration run 50434579770 (#3420): **passed**; Tenant PostgreSQL Baseline Generation run 50434579763 (#297): **passed**. Backend logs confirm the new leave-type update/delete unit tests, legacy ownership test and restricted-role two-company PostgreSQL integration subtest executed and passed (not skipped). The Payroll RUN_ALREADY_PROCESSING observed on the previous attempt did not recur in this exact-head run; no Payroll code was changed under this Leave correction.
- **Matrix disposition:** keep leave_types at NEEDS_RECHECK. The update/delete write-boundary correction and the existing foreign-reference read/decision tests now have exact-head unit + restricted-role PostgreSQL evidence, but create/list/accrual path inventory and the wider 87-model matrix remain incomplete. This narrow verification does not close GAP-0002, GAP-0156 or Issue #18 by itself.
- **Explicitly out of scope:** schema/DDL changes, composite foreign keys, changes to leave application transaction semantics, production/customer databases, live migrations, deployments and provider operations. No production/customer database was accessed or changed.
## 2026-12-19 — GAP-0002 / GAP-0156 Leave create/accrual ownership follow-up

- **Finding/root-cause hypothesis:** Leave-type creation previously committed the parent `leave_types` row before initializing `leave_balances`, so a later child-write failure could leave a partially initialized configuration. Manual accrual loaded company-scoped Employees and Leave Types, then used an ID-only composite-key `leave_balances.upsert`; a concurrent `company_id`, active-state or soft-delete change after preflight could invalidate the ownership assumptions before the balance write.
- **Assumptions and trust boundary:** `companyId` is supplied by authenticated tenant middleware and is not request-controlled. Employee/Leave Type company reassignment is not an ordinary tenant operation, but administrative repair, migration and concurrent updates are included in the defensive threat model. The Operational PostgreSQL schema does not provide a composite company-aware FK for `leave_balances`; application predicates and parent-row locks are therefore required for these paths.
- **Impact scope:** `leave_types` creation and `leave_balances` initialization in `backend/modules/leave/leave.service.js`; manual accrual read/lock/upsert/audit flow in the same service; focused unit tests in `backend/test/leave-company-scope.test.js`; restricted-role two-company regression in `backend/test/leave-type-company-ownership.integration.test.js`.
- **Correction:** createLeaveType now creates the type and initializes balances in one Prisma transaction, locking the selected active company Employees with `SELECT ... FOR SHARE` before creating child rows. manualAccrue now runs in a transaction and acquires Employee then Leave Type `FOR SHARE` locks with `id + company_id + active/deleted-state` predicates before the composite-key upsert. A parent that no longer matches the authenticated company is skipped; concurrent reassignment waits until the balance operation completes.
- **Tests added/updated:** unit coverage asserts transactional Leave-type initialization, company-filtered parent locks and two parent locks before accrual; restricted-role PostgreSQL coverage asserts manual accrual leaves a deliberately corrupted foreign Leave Type balance unchanged while creating the valid same-company balance. **Not executed** under the current code-only instruction.
- **Code commits:** `385ebb3bf3c372e61cecff6a2f5630c5b48c9615` (initial write); `1e014b35fe160bc2353ff834ae27ccdc9ae88d48` (correct transaction boundaries); `7cc73322f1f4171872cf3a3e23afdc9ea5951b30` (stable lock order); `82472f59626824c8c87394a30da0e4f200498903` (restricted-role regression); `d57bca3abf93bcd642af9cdc67cc272c7f4ea555` (unit regressions); `64779e411f0906f04b06c8f42e71296e555c4c1f` (service adjustment); `6d26fdcd5393fdef0015d5dd340b054e459fa33f` (deterministic parent lock ordering).
- **Verification boundary:** source was re-fetched and manually inspected after the final edit. No tests, CI, full audit, live database, migration, deployment or provider operation was run. Keep GAP-0156 **Fixed — Awaiting Verification** and GAP-0002 / Issue #18 **OPEN P0** until focused tests and required CI are explicitly authorized and pass.
- **Out of scope:** Leave application decisions/transaction lifecycle already tracked under GAP-0122; production database/catalog state; all other Operational models and access paths; automatic leave accrual scheduling.


## 2026-12-19 — GAP-0004 lifecycle / paid-promotion review

- Re-read the active branch signup, storage resolver, payment checkout/verification, paid-storage guard, migration inventory and disposable HTTP/PostgreSQL registration test.
- Confirmed the registration integration test source covers shared signup, tenant seed, Central identity activation, first login and guarded Platform Admin reactivation. Its disposable DB prerequisites mean source presence is not a passing runtime result; it was not executed in this review.
- Confirmed paid checkout and post-capture plan activation both require ready UUID-derived dedicated storage. The guard is intentionally retained; shared storage cannot receive paid entitlements.
- Confirmed the existing tenant migration preview is inventory-only. The repository does not yet contain a reviewed complete table manifest, schema-equivalent destination provisioning, ownership-safe copy engine, write-quiescence/final-sync, verified cutover, rollback or end-to-end paid-promotion proof.
- Added `HRMS_Blueprint/cycles/CYCLE-01-REMEDIATION-PHASE-145-GAP-0004-LIFECYCLE-AND-PAID-PROMOTION.md` with the impact/threat model, explicit assumptions, safe promotion protocol and blockers.
- **Status: GAP-0004 remains OPEN / partially implemented.** Do not weaken the payment guard or mutate storage metadata to simulate completion. A generic copy based on incomplete inventory could leak or lose tenant data.
- No application/test code changed; no tests/CI, DB, migration, payment provider, deployment, customer network or production operation was performed.


## 2026-12-19 — PR #24 merged; PR #25 Employee nested ownership continuation

- PR #24 successfully merged into `main` with squash commit `949518599b8df39bfb8fa7e0352b776e4ce8a2e8`. Its final head was `b90f525c8212f6ef80727a6836dbe2cd5ab02679`; Backend Tests passed **870/870**, Frontend Build passed, Tenant Migration PostgreSQL Integration passed, and Tenant PostgreSQL Baseline Generation passed.
- New branch `fix/open-gaps-batch-2026-12-19` was created from that exact latest-main merge commit; no direct `main` edits were made.
- PR #25 adds transaction-held parent Employee `FOR SHARE` locks for education, family/nominee and previous-employment read/write/bulk operations; child updates/deletes fail closed unless exactly one row matches `id + employee_id + deleted_at IS NULL`.
- Exact PR #25 code/test head `929b8cc63c8717255279e99eedccae8cbc9a1047`: Backend Tests run `50477465012` (#4204) **873 passed, 0 failed, 0 skipped**; Tenant Migration PostgreSQL Integration run `50477465022` (#3545) **passed**. New nested lock and foreign-child-ID substitution subtests executed and passed.
- This closes the scoped GAP-0082 nested Employee parent-ownership defect for reviewed paths only. The four Employee child models remain NEEDS_RECHECK in the 87-model matrix; GAP-0002 / Issue #18 remains OPEN P0 at **70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED**.
- No production/customer database, production migration, deployment, provider operation or destructive action was used. GAP-0004 remains on hold.


## 2026-12-19 — PR #25 merged; PR #26 Employee bank/document continuation

- PR #25 merged into `main` at `1705d718f1af3c5aa500581c7cea2ec3b2700492` after final-head Backend Tests 873/873 (0 failed/skipped) and Tenant Migration PostgreSQL Integration passed.
- New PR #26 branch `fix/gap-0002-next-batch-2026-12-19` was created from that exact main commit; no direct `main` edits were made.
- PR #26 adds transaction-held parent Employee `FOR SHARE` locks for bank-account and employee-document reads/writes; bank update/delete and document delete are conditional on child ownership predicates.
- Exact PR #26 head `815320f2162b5abead7cf83d3bfada5c3cfe8d71`: Backend Tests run `50478827452` (#4213) **881 passed, 0 failed, 0 skipped**; Tenant Migration PostgreSQL Integration run `50478827488` (#3554) **passed**. New bank/document lock, foreign-child-ID and same-company positive-control tests executed and passed.
- PR #26's first CI run found legacy document-test mocks, a storage-validation-order assertion, and a missing Prisma Employee relation connection in the positive document-create path. These were corrected; the final exact-head run passed. One unrelated payroll integration test also transiently returned `RUN_ALREADY_PROCESSING` on the failed run; it passed on the final exact-head run.
- `employee_bank_accounts` and `employee_documents` remain NEEDS_RECHECK; this is scoped evidence only. GAP-0002 / Issue #18 remains OPEN P0 at **70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED**.
- No production/customer database, live migration, deployment, provider operation or destructive action was used. GAP-0004 remains on hold.


## 2026-12-19 — PR #26 merged; PR #27 onboarding-draft continuation

- PR #26 merged into `main` at `60cd665e4c17c833b667ed6aecafc934ee540f38` after final-head Backend Tests 881/881 (0 failed/skipped) and Tenant Migration PostgreSQL Integration passed.
- New PR #27 branch `fix/gap-0002-onboarding-draft-locks-2026-12-19` was created from that exact main commit; no direct `main` edits were made.
- PR #27 holds a transaction-bound Employee `FOR SHARE` lock for onboarding-draft detail/list/save/completion when a draft references an Employee. It preserves the existing status policy and locks multiple list-linked Employees in sorted order.
- Exact PR #27 code/test head `cbc9841eb58650768bc6a7b9a71978607dd2accf`: Backend Tests run `50479483554` (#4218) **881 passed, 0 failed, 0 skipped**; Tenant Migration PostgreSQL Integration run `50479483769` (#3559) **passed**. New lock-predicate/status-policy unit tests and existing restricted-role two-company corrupted-link integration passed.
- `employee_onboarding_draft` remains NEEDS_RECHECK; this is scoped evidence only. GAP-0002 / Issue #18 remains OPEN P0 at **70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED**.
- No production/customer database, live migration, deployment, provider operation or destructive action was used. GAP-0004 remains on hold.


## 2026-12-19 — PR #27 merged; PR #28 expense/asset evidence reconciliation

- PR #27 merged into `main` at `81d33c5441bf3e9e871ac4657085b2d9c60e2113` after final-head Backend Tests 881/881 (0 failed/skipped) and Tenant Migration PostgreSQL Integration passed.
- New PR #28 branch `fix/gap-0083-expense-approval-atomicity-2026-12-19` was created from that exact main commit; no direct `main` edits were made.
- Current source on main already contains the scoped GAP-0083 expense approval fix and GAP-0084 asset branch validation. Both have restricted-role two-company integration tests; the named expense mixed-item rollback and asset foreign/same-company branch tests executed and passed in Backend Tests run #4221 (881/881, 0 failed, 0 skipped) and Tenant Migration run #3562 (passed) on PR #27's final exact head.
- Phase 149 records evidence reconciliation only; no source code changes for GAP-0083 or GAP-0084 were needed in PR #28.
- GAP-0083 and GAP-0084 are fixed for the reviewed paths. GAP-0002 / Issue #18 remains OPEN P0 at **70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED**.
- No production/customer database, live migration, deployment, provider operation or destructive action was used. GAP-0004 remains on hold.


## 2026-12-19 — PR #28 merged; PR #29 Attendance contract continuation

- PR #28 merged into `main` at `0d0e55ddcc10c65d9c990314f142e4e1f468558e`; it reconciled GAP-0083 expense approval and GAP-0084 asset branch ownership with exact-head evidence from PR #27's green 881-test run.
- New PR #29 branch `fix/gap-0071-attendance-contract-2026-12-19` was created from that exact main commit; no direct `main` edits were made.
- PR #29 adds the missing Attendance `loadNationalHolidays` service delegate to canonical Settings and a controller/service contract regression test.
- Exact PR #29 code/test head `6670031aad3fb7c00965cf4602c7381a7c1cb835`: Backend Tests run `50480457316` (#4225) **883 passed, 0 failed, 0 skipped**; Tenant Migration PostgreSQL Integration run `50480457317` (#3566) **passed**. Both new contract tests executed and passed.
- GAP-0071 is fixed for the missing Attendance service method contract. GAP-0073 remains open for separate route authorization/setup policy differences.
- GAP-0002 / Issue #18 remains OPEN P0 at **70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED**. GAP-0004 remains on hold.
- No production/customer database, live migration, deployment, provider operation or destructive action was used.
