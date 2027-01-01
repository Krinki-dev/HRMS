# HRMS ChatGPT Session Start Rules

**Purpose:** This file is the operating contract for every ChatGPT session that changes the HRMS repository. Read it before inspecting, planning, editing, or committing HRMS work.

**Canonical repository:** `Krinki-dev/HRMS`  
**Only working branch:** `audit/generated-prisma-duplicate-disposition-2026-12-24`  
**Only active pull request:** [PR #34](https://github.com/Krinki-dev/HRMS/pull/34)  
**Canonical GAP register:** `HRMS_Blueprint/41_CONSOLIDATED_MASTER_GAP_REGISTER.md`

## 1. Mandatory start-of-session loading

At the beginning of **every new HRMS chat/session**, before doing any project work:

1. Open and read this entire file: `HRMS_Blueprint/00_CHATGPT_SESSION_START_RULES.md`.
2. Open and read the current canonical GAP register: `HRMS_Blueprint/41_CONSOLIDATED_MASTER_GAP_REGISTER.md`, including its latest status/ledger and any continuation notes.
3. Inspect the current state of the one allowed branch and PR #34 (head SHA, open/closed state, latest commits, and changed files).
4. Read the latest batch/continuation notes and relevant source files before editing.
5. State the current position briefly: active batch, latest commit, GAPs already covered, and next recorded GAPs to address.
6. If this file or the canonical register cannot be accessed, **stop and ask for access/the file**. Do not invent project state and do not ask the user to repeat rules already written here.

Do not rely on a partial chat transcript, an old summary, or memory instead of refreshing these repository documents. Memory is a reminder to load the source documents; this file and the master register are the project source of truth.

## 2. Testing permissions and evidence reuse

The owner has explicitly authorized the following verification for the current Platform Admin audit:
- Backend test suite.
- Frontend production build.
- Targeted disposable PostgreSQL integration checks.
- Targeted browser/UI verification where a suitable test deployment and account are available.

Boundaries:
- The owner has now explicitly authorized application source fixes and directly relevant regression-test additions/updates for the recorded Platform Admin GAPs in PR #34. This does not authorize production database access, production migrations, live payments, deployment, or destructive operations.
- Do not manually dispatch or rerun GitHub workflows unless separately authorized. A repository push may trigger configured CI automatically; label it as automatic CI, not a test personally run in this chat.
- Run a shared test suite once and map its coverage to every relevant GAP. Reuse evidence when the application source commit is unchanged; do not repeat identical tests under separate module names.
- Retest only when relevant source changes, the prior evidence does not cover the affected behavior, or a failure requires confirmation.
- Never mark a GAP verified/closed solely because an aggregate CI workflow passes. Record exact scope and residual coverage.

Current evidence is recorded in the Master GAP Register and PR #34.

## 3. Scope, root-cause deduplication and the canonical register

- Current owner-approved audit scope: **remaining HRMS modules sequentially**, beginning with GAP-0002 (Operational tenant isolation and role/permission controls). The owner explicitly expanded the scope on 2026-12-24; see section 12. Continue to reconcile all findings against the canonical Master GAP Register and avoid duplicate root-cause work.
- Maintain one canonical issue document: `HRMS_Blueprint/41_CONSOLIDATED_MASTER_GAP_REGISTER.md`. Do not create a separate audit document for each module or batch.
- Create or retain one GAP per distinct root cause. If one root cause affects several modules or screens, list every affected area under that same GAP; do not create repeated module-specific GAPs.
- If a new observation is residual scope of an existing GAP, update that existing GAP instead of assigning a new number.
- Add a new GAP number only when source evidence establishes a genuinely distinct root cause.
- Work in substantial, coherent batches. Re-read the canonical register and relevant source before each batch; do not repeat completed discovery.
- Distinguish confirmed source defects, architecture/lifecycle gaps, test-coverage gaps, and withdrawn false positives.
- Audit findings are not code fixes. Do not change application source or tests unless the owner separately authorizes implementation.

## 4. Git and pull-request boundaries

- Use only branch `audit/generated-prisma-duplicate-disposition-2026-12-24` and the existing [PR #34](https://github.com/Krinki-dev/HRMS/pull/34).
- The owner explicitly approved expanding this existing audit branch/PR to include the Platform Admin audit. PR #34 is the single PR for the duplicate-file disposition and this Platform Admin audit.
- Do not create another branch or PR for individual modules, batches, or findings.
- Never commit to, push to, or otherwise modify `main`.
- Never merge PR #34. Merge requires the owner's explicit instruction.
- Before updating a file, fetch its latest branch content and current blob SHA. Use a fast-forward update with the expected branch head; do not overwrite concurrent changes.
- Keep the Master GAP Register as the single issue record. Update the existing PR description rather than opening another PR.
- If the expected branch or PR is missing, renamed, or closed, stop and report; do not silently create a replacement.

## 5. Change scope and safety

- Make source-code/configuration/documentation changes only when directly needed to address recorded GAPs. The owner has explicitly authorized code-level remediation and directly related regression-test additions/updates for the newly audited HRMS modules on the existing PR #34 branch, in addition to the previously authorized GAP-0003/0004/0005/0006 work. Do not modify unrelated tests or fixtures. See the latest owner override in section 12.
- No production database access or data changes, schema changes, migrations, seed operations, deployment, infrastructure changes, billing/payment operations, or destructive/customer-data actions without explicit owner authorization.
- Do not enable dormant or hard-disabled functionality merely because code appears incomplete. Respect security, privacy, consent, compliance, and release gates.
- Prefer minimal, targeted, auditable changes. Preserve tenant isolation, authorization checks, fail-closed behavior, and privacy boundaries.
- Do not expose, copy, or commit credentials, tokens, secrets, or personal/customer data.
- If a GAP requires product policy, legal/compliance interpretation, external trust anchors, live database evidence, or an owner decision, document the dependency and leave it blocked rather than guessing.

## 6. Communication and continuity

- The owner is not a programmer. Explain progress and decisions in clear Hindi unless the owner switches language.
- Make technical choices within the authorized scope; do not repeatedly ask the owner to choose between implementation details.
- Ask the owner only when explicit authorization, product policy, legal/compliance interpretation, or a material business decision is genuinely required.
- Give concise, evidence-based updates after meaningful batches. Distinguish inspected, source-confirmed, code changed, committed, automatic CI, personally run tests, and verified.
- Do not claim an audit or fix is complete while material scope remains unchecked.
- If the owner corrects a process mistake, acknowledge it and update this document and memory so it is not repeated.

## 7. Current baseline

- PR #33 was merged and closed. Do not attempt to reopen it.
- Current authorized target: branch `audit/generated-prisma-duplicate-disposition-2026-12-24`, PR #34, base `main`. The first Platform Admin source-audit head was `3f7a246deff391810ced441db800af61c1753aef`; consolidated documentation commit `16c37c9edc5dba3fae3202d7190e668dcdedc513` added the findings without changing application source.
- PR #34 originally dispositioned all 18 same-basename groups: 0 safe deletions; all groups retained with reasons.
- The owner has now explicitly approved expanding PR #34 to include the Platform Admin audit. Platform Admin is the only active audit scope.
- Automatic CI on documentation commit `16c37c9edc5dba3fae3202d7190e668dcdedc513` passed Backend Tests and Tenant Migration PostgreSQL Integration; Supabase preview was skipped. The frontend source is unchanged from application baseline `b6350690f3dc79a4595c5b50144ec771884b9861`, where Frontend Build and 11 UI tests passed. Reuse that evidence; do not rerun solely because documentation changed.
- PostgreSQL baseline generation on the same application source baseline passed on disposable PostgreSQL 16 and uploaded a review-only artifact; this does not establish a committed canonical deployment migration history.
- Platform Admin source fixes and directly relevant regression tests are owner-authorized in PR #34. Batch 75 implemented the primary remediation; Batch 76 hardened malformed billing snapshots and deleted operational-company selection. Application source head after Batch 79: `2bb94da828118c50b5816f7d2fe3edca53f88a48`. Automatic Backend Tests (919 passed, 0 failed), Frontend Build + Platform Admin browser tests (11 passed, 0 failed), and Tenant Migration PostgreSQL Integration all passed on this head: runs `51606780638`, `51606780612`, `51606780640` respectively. No production database, migration execution, deployment, live payment, DNS/SSL operation, or customer data operation is authorized.

## 8. Owner-approved consolidated audit rule (2026-12-24)

The owner requires a low-overhead workflow:
- One Master GAP Register for all findings.
- One authorized working branch and one consolidated PR for the current audit.
- One integrated test-analysis plan; shared tests are run once and their evidence is reused across affected modules.
- One GAP per distinct root cause, with all affected modules/screens listed under it. Reopen or extend an existing GAP when a finding is residual to that root cause.
- No new per-module audit documents, duplicate GAP numbers, or separate PRs for each batch.
- The assistant should make technical choices within scope and ask the owner only for decisions/permissions that cannot safely be inferred.

PR #34 is the owner-approved current audit PR. It must not be merged without explicit owner approval.


## 9. Continuation checkpoint (2026-12-24)

- Latest recorded implementation batch: Batch 79 — least-privilege Platform Admin auth credential lookup and captured-order amount binding for legacy renewal fallback.
- Related regression tests include `backend/test/platform-operational-company.test.js`, `backend/test/platform-admin-authorization.test.js`, and `backend/test/billing-renewal.test.js`.
- New helper: `backend/modules/platform/operationalCompanyResolver.js`.
- Batch 77 historical CI passed on source head `8ec8f58c7f77ef70c1a48c2c7fdd268dab390f47` (runs `51605563512`, `51605563535`, `51605563539`). Batch 80 final CI passed on source head `2bb94da828118c50b5816f7d2fe3edca53f88a48`: Backend Tests 919/919 (run `51606780638`), Frontend Build and 11 browser tests (run `51606780612`), Tenant Migration PostgreSQL Integration (run `51606780640`).
- GAP-0005 remains partial; safe missing-bootstrap reconstruction requires an owner-approved recovery/credential policy.
- GAP-0160 remains open; DNS ownership and SSL readiness require a selected provider and deployment integration.
- GAP-0003, GAP-0004 and GAP-0006 remain architecture/operational blockers, not code-only closures.
- Do not merge PR #34. Do not start other module audits until the owner authorizes the next scope.


## 10. Final Platform Admin implementation checkpoint (2026-12-24)

- Batch 78: Central identity lookup no longer selects tenant database connection credentials. A second tenant-storage lookup occurs only after Central identity confirms Platform Admin status and a token-version check needs lazy home-tenant DB resolution. Regression contract added to `backend/test/platform-admin-authorization.test.js`.
- Batch 79: legacy captured-checkout renewal fallback now selects `amount_paise` and requires strict equality with `metadata.price.total_paise` before accepting the snapshot. Mismatched, missing, coerced or unsafe totals fail closed. Regression cases added to `backend/test/billing-renewal.test.js`.
- Batch 80: Automatic CI passed on final application source head `2bb94da828118c50b5816f7d2fe3edca53f88a48`: Backend Tests 919 passed / 0 failed; Frontend Build and Platform Admin browser tests 11 passed / 0 failed; Tenant Migration PostgreSQL Integration passed. No workflow was manually dispatched or rerun.
- These CI checks ran on disposable test databases/browser runtime only. No local tests were personally run in this chat; the results are automatic GitHub Actions evidence.
- Live deployed Platform Root browser/auth session and live multi-company SMTP delivery remain unverified because no staging deployment/account is connected. No production environment was used.
- Do not merge PR #34. Do not begin PR #35 or another module audit until the owner authorizes it.

## 11. Owner direction — finish platform-critical GAPs before other module audits (2026-12-24)

The owner explicitly instructed that GAP-0003, GAP-0004, GAP-0005 and GAP-0006 receive their code-level remediation first. Do not start any other HRMS module audit until this work is completed or every remaining item is explicitly identified as requiring a genuine owner policy/provider decision or separate runtime/production authorization. Preserve the existing historical GAP IDs; future audits must reconcile against the Master GAP Register and must not reopen the same root cause as a duplicate new GAP.

Batch 81 implementation evidence:
- GAP-0003: migrate-deploy.js now rejects noncanonical timestamp directories, missing migration.sql, empty SQL and SQL Server syntax. Disposable PostgreSQL 16 baseline workflow passed on commit 51235a911748908da5d35ce72168a4f3e5d7640d; it remains review-only and is not a populated-installation upgrade.
- GAP-0004: no unsafe generic copy engine was added. The inventory remains copyAllowed=false; a reviewed all-table ownership manifest, migration/security baseline, write quiescence/final-sync and rollback are prerequisites.
- GAP-0005: code-level recovery is complete for the documented supported case. In addition to bounded lease retry, the repository already contains one-time email-token recovery for an existing active Super Admin after seed failure, including Central digest storage, 20-minute expiry, single-use consumption, rate limiting, anti-enumeration, SMTP-failure revocation and disposable PostgreSQL integration. Missing company/user/role records remain deliberately ineligible; do not invent identities.
- GAP-0006: isolated PostgreSQL restore service and CLI added. The CLI is disabled in production and requires an empty hrms_restore_* database plus explicit database-name confirmation. A real disposable PostgreSQL restore integration test has now been added, using a random isolated database and encrypted test dump; it has not yet been run by CI. No customer restore was performed.
- Automatic CI on commit 51235a911748908da5d35ce72168a4f3e5d7640d passed Backend Tests 929/929, Tenant PostgreSQL Baseline Generation, Tenant Migration PostgreSQL Integration and Frontend Build (runs 51608645394, 51608645398, 51608645426, 51608645423). Commits after that SHA added additional guard checks and the restore CLI; those later commits are not covered by those CI runs. No manual workflow dispatch/rerun.
- Latest code/documentation must remain on branch audit/generated-prisma-duplicate-disposition-2026-12-24 and PR #34. Do not merge. Do not run production migrations, production restores, deployments, payments, DNS/SSL changes or customer-data operations without separate explicit authorization.

- Batch 82 correction: the secure bootstrap recovery code and its PostgreSQL integration test were already present in the repository and passed in CI (Backend run 51608645394, subtest passed; 929/929, 0 skipped). Do not describe GAP-0005 as awaiting a new credential policy. A new actual PostgreSQL restore integration test for GAP-0006 has been added after that run and still needs automatic CI verification.

- Batch 83: GAP-0004's current ownership ledger has 88 Operational models, 71 NEEDS_RECHECK, 17 NOT_ASSESSED and 14 schema-unlinked models. These require explicit copy/exclude/seed/actor/reference dispositions before a safe copy engine; do not bypass the inventory gate. GAP-0006 restore preflight/post-checks now exclude PostgreSQL internal pg_* schemas such as pg_toast, and the disposable PostgreSQL restore integration test is wired into Backend Tests but awaits an automatic run after its addition.

- Batch 84 exact-head CI: source head 714680fdd2c8c72471a734db4520349219e2e013 passed Backend Tests 934/934 (0 failed, 0 skipped), Tenant PostgreSQL Baseline Generation, Tenant Migration PostgreSQL Integration and Frontend Build. Backend logs explicitly confirm both the one-time admin bootstrap recovery PostgreSQL integration and encrypted isolated PostgreSQL restore integration passed. Runs: 51610866977, 51610867052, 51610866988, 51610866980. The earlier run's one static assertion failure was fixed before this successful exact-head run.

- Batch 86: GAP-0004's 88-model scope map is now deterministic: 1 root, 39 direct, 42 dependent, 1 keyed OTP, 3 global reference and 2 retained-shared tables; zero models remain schema_unlinked. Nine Operational multi-hop/actor references and 12 Central cross-database references remain deferred. The copy/cutover/rollback engine and write-quiescence/parity proof are still absent; keep paid activation blocked. Exact-head CI on 355a52de933a7a29bc174f51125743eae81cb548 passed Backend 937/937 (0 skipped), Tenant Migration PostgreSQL Integration, Tenant PostgreSQL Baseline Generation and Frontend Build (runs 51614941079, 51614941021, 51614940949, 51614940979).

## 12. Owner direction — expand audit to remaining HRMS modules (2026-12-24)

The owner has explicitly asked to continue the complete HRMS audit while they are unavailable for Railway/Supabase access for the next 2–3 days. This supersedes the earlier sequencing restriction in section 11 that prohibited starting another module audit until GAP-0003/0004/0005/0006 were code-complete or dispositioned.

- Begin with the next recorded P0 focus, GAP-0002: Operational tenant isolation and role/permission authorization. Reconcile prior Phases 109/143, issue #18, the current Master GAP Register, and current branch source before repeating discovery.
- Continue sequentially through existing GAP IDs and module records. Add a new GAP ID only for a distinct, source-supported root cause; extend an existing GAP for residual scope of the same cause.
- The owner has authorized directly related code fixes and regression tests for newly audited module findings in PR #34. Keep all work on branch `audit/generated-prisma-duplicate-disposition-2026-12-24` and update the single Master GAP Register.
- Keep earlier GAP-0003/0004/0005/0006 residuals visible and accurately dispositioned; this scope expansion does not close them or authorize unsafe migration/copy/cutover/restore operations.
- No Railway/Supabase access, production/customer database, production migration/restore, deployment, live payment, SMTP delivery, DNS/SSL mutation, destructive action, or manual workflow dispatch/rerun is authorized by this scope expansion.
- Distinguish source-confirmed, code-changed, test-added, automatic CI, and live-runtime verified. Never claim live verification without a connected staging environment.


## 13. Latest owner sequencing correction — finish GAP-0003/0004/0005/0006 first (2026-12-24)

The owner has now explicitly clarified the sequencing again: continue code-level work on GAP-0003, GAP-0004, GAP-0005 and GAP-0006 first. Section 12's temporary authorization to proceed with GAP-0002 and other module audits is superseded by this newer instruction. Do not begin or continue any other HRMS module audit until these four GAPs have been completed or their remaining non-code dependencies have been explicitly dispositioned with the owner.

- Continue only within the existing PR #34 and branch `audit/generated-prisma-duplicate-disposition-2026-12-24`; keep the single canonical Master GAP Register.
- Batch 88 added executable same-employee multi-hop checks for Attendance leave applications, FNF exit/payslip, leave-encashment payslip and expense-claim payslip references. Three Operational references and 12 Central cross-database references remain deferred.
- The latest code commit at this checkpoint is `5000a9c5d5f03c7433d4630e8632755de8436653`; Batch 88/89 unit and disposable PostgreSQL integration tests are added but automatic CI has not yet been verified. Do not report them as passed until a normal automatic PR workflow run covers the exact code head.
- GAP-0004 remains inventory-only (`copyAllowed=false`). No copy engine, destination writes, promotion, write freeze/final sync, cutover or rollback is implemented or authorized. Keep paid activation fail-closed.
- Preserve the existing no-production-operations boundary: no production/customer DB operations, migration, restore, deployment, payment, SMTP delivery, DNS/SSL mutation, customer data copy, or manual workflow dispatch/rerun without separate explicit authorization.
- `main` must remain untouched; PR #34 must remain open and unmerged until explicit approval.


## 14. GAP-0004 actor-reference tranche update (2026-12-24)

- Batch 89 uses the checked-in Recruitment service contract to validate the `interviews.interviewer_ids` JSON string array and `interview_feedback.interviewer_id`: every listed actor must resolve to a user in the candidate's company, and each feedback actor must also be present in that interview's assignment array.
- The JSON string is checked with PostgreSQL input validation before casting. Malformed/non-array JSON, missing users, cross-company users and unassigned feedback actors are counted as blockers.
- The deferred Operational reference list is now three items: `employees.central_kyc_id`, `audit_logs.record_id`, and announcement/survey audience collections. Twelve Central references remain deferred.
- The disposable PostgreSQL fixture now exercises both employee-mediated references and Recruitment actor references. Source code commit: `5000a9c5d5f03c7433d4630e8632755de8436653`; the PR's current documentation head is `786dd8f32599c32c99d5718635c40039a850efb7`.
- On PR head `786dd8f...`, Tenant Migration PostgreSQL Integration and Tenant PostgreSQL Baseline Generation completed successfully; Backend Tests and Frontend Build were still running at the last status check. Do not call the whole tranche verified until all required workflows complete successfully and the backend log confirms the new integration test executed.


## 15. GAP-0004 Central cross-database checks (2026-12-24)

- Batch 90 adds a separate read-only Central database inventory to `inspectTenantMigration`. The Platform Admin preview route passes `CENTRAL_DATABASE_URL`; the helper uses an explicit read-only transaction and sets both tenant and Platform Admin RLS context inside that transaction. If Central access or required schema evidence is missing, the inventory blocks promotion.
- Checked Central-to-Operational references: KYC employee IDs, Central user-index user IDs, company-document uploaders, candidate-verification candidate/employee/creator IDs, and consent-event session/subject consistency. Also checks Central document-review document/tenant and payment-order invoice/tenant consistency, plus backup/tenant DB config tenant references.
- Legacy unscoped Central KYC rows are counted separately and never assigned. Central-only tenant metadata, document-review platform actors, tenant migration email labels and platform audit history remain in Central; they are not copied or rewritten in the Operational schema. Company document `uploaded_by` is validated as an Operational user ID because the checked-in route writes `req.user.id`.
- The deferred Operational reference list remains three: `employees.central_kyc_id`, `audit_logs.record_id`, and announcement/survey audience collections. Central-only references are now checked or explicitly retained in Central, not treated as Operational copy targets.
- Latest source code commit: `d69b105b40bad1eaff7ebb68a3a39d9a6bb21381`; new Central PostgreSQL integration coverage is added but automatic CI is not yet verified. Wait for the exact PR workflow results; no manual dispatch/rerun.
- No production migration, copy, restore, deployment, customer data operation or other module audit is authorized by this workstream. Keep `copyAllowed=false` and paid activation fail-closed.


## 16. GAP-0004 bidirectional Central-KYC reference completion (2026-12-24)

- Batch 91 adds the reverse check from Operational `employees.central_kyc_id` to Central `central_kyc_records.id`, including missing KYC record, wrong Central tenant and wrong employee pairing. The earlier Central-to-Operational `central_kyc_records.employee_id` check remains.
- Both directions are now checked within the read-only Central transaction plus Operational read-only queries. KYC payload/PII is not selected or returned; only IDs and aggregate integrity counts are used.
- The deferred Operational references are now two: polymorphic `audit_logs.record_id` and opaque announcement/survey audience collections. The latest source code commit is `03b5b7308a2df0a9aebc6c004b0f686dc5747ee5`; automatic CI is pending.
- Continue only GAP-0003/0004/0005/0006 work in PR #34. Do not start another module audit. Keep paid shared-to-dedicated activation fail-closed and do not perform production/customer operations.


## 17. GAP-0004 typed audit-log record references (2026-12-24)

- Batch 92 replaces the polymorphic `audit_logs.record_id` blanket blocker with a checked `record_type` map grounded in current writers. Employee/candidate/invite/document target types are resolved to their actual same-company tables; date/year and no-target audit labels are retained as non-relational labels.
- Unknown or NULL record types with non-NULL record IDs, missing target rows, and cross-company targets block migration. `audit_logs.user_id` remains checked separately as a same-company actor.
- The only remaining deferred Operational reference is the opaque `announcements.audience_ids` / `surveys.audience_ids` collection. Do not infer its serialization or recipient domain.
- Latest source code commit: `d853d1ac6af1bf892b0b13a7de1aa3edbab0cdb0`; Batch 92 CI is pending. Continue only GAP-0003/0004/0005/0006 work; no other module audit or production/customer operation.


## 18. GAP-0004 unscoped audit-history retention (2026-12-24)

- Batch 93 counts `audit_logs` rows with `company_id IS NULL`. These rows have no provable tenant owner and remain in shared source; never assign them to a dedicated tenant schema.
- The disposable PostgreSQL test covers one unscoped audit row and verifies it is counted separately. Latest source code commit: `ac3e93d64c365654a80c85ce973847bff829054b`; CI is pending.
- The only deferred Operational reference is the opaque `announcements.audience_ids` / `surveys.audience_ids` collection. Continue the GAP-0003/0004/0005/0006 work only.


## 19. GAP-0004 announcement audience validation (2026-12-24)

- Batch 94 validates active `announcements.audience_ids` against the existing Notifications service contract: JSON string array, `all`/`specific` consistency, and same-company user ownership. Historical users need to exist and remain in the same company; current active/deleted status is not required for historical records.
- Malformed JSON, invalid audience type, empty specific audience, non-empty all audience, missing recipient and cross-company recipient are blockers. Unit and disposable PostgreSQL integration tests cover each case.
- Only `surveys.audience_ids` remains deferred because no active survey writer/reader contract was found. Latest source code commit: `90be97c58e3a046077fdc58ef2fafe1ec927f774`; automatic CI is pending.


## 20. GAP-0004 audience JSON count correction (2026-12-24)

- Batch 95 prevents malformed JSON from being double-counted as a valid empty `specific` audience or non-empty `all` audience. Shape consistency is evaluated only when JSON parsed successfully as an array.
- Latest source code commit: `f6a6231da78b14e58caaedeca4d6f5ecb8dacb0d`; exact-head CI is pending.

## 21. Latest owner sequencing — GAP-0003/0004/0005/0006 first (2026-12-24)

- The latest retrievable owner instruction is to complete or explicitly disposition the remaining code-level work for GAP-0003, GAP-0004, GAP-0005 and GAP-0006 before starting any other HRMS module audit. Re-audit later only to verify that the known issues no longer reappear as new findings.
- Do not continue GAP-0002 or start another module audit in this tranche. Batch 96 GAP-0002 notes are present in the shared branch from parallel work and are retained for traceability, but they do not change the current sequencing authorization. Do not extend that work until the four platform-critical gaps are addressed.
- Continue in PR #34 and the single Master GAP Register. No PR #35, no merge, no main changes without explicit approval.
- No manual workflow dispatch/rerun. Use normal automatic PR CI and report the exact tested head.
- No production/customer DB operations, migrations, copies, restores, deployments, payments, SMTP delivery, DNS/SSL mutation, destructive action or live customer data access.


## 22. Owner override — resume remaining HRMS module audits (2026-12-25)

The owner has now explicitly directed that the HRMS module audit start immediately and has confirmed that the main Platform Admin code-audit tranche is complete. This instruction supersedes the sequencing prohibition in section 21 that said not to start GAP-0002/other HRMS modules until GAP-0003/0004/0005/0006 were fully dispositioned.

- Resume the HRMS audit on the existing branch and PR #34 only; do not create a new branch or PR and do not merge.
- Start with GAP-0002 / Operational tenant isolation and proceed through the Employee Master foundation first, then Organization Settings, Attendance, Leave, Payroll, Recruitment/Onboarding, Performance, Training, Assets/Expenses, Compliance/Reports, Notifications/Automation/ESS.
- Treat historical code fixes and tests as reusable evidence, not as a full module sign-off. Current 88-model matrix baseline remains 71 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED until specific evidence justifies a status change.
- Preserve GAP-0003/0004/0005/0006 as separate open/partial platform-critical residuals; the new module scope does not close them or authorize production/customer operations.
- Code fixes and directly related regression tests for newly audited HRMS findings remain authorized within PR #34. Update only the single canonical Master GAP Register; deduplicate by root cause and reuse historical IDs.
- No production/customer DB access, migrations, copy/cutover/restore, deployment, live payments, SMTP delivery, DNS/SSL mutation, destructive action, or manual workflow dispatch/rerun is authorized.
- Latest HRMS audit batches: Batch 99 — Employee profile update-request target identity and transactional decision fixes (GAP-0163/0164); Batch 100 — ClamAV scan before Employee XLSX preview parsing (residual GAP-0011). Exact-head automatic CI is pending for these changes. Continue the Employee module audit; do not mark it complete.


## 24. Owner authorization — begin sequential module corrections (2026-12-26)

The owner has explicitly authorized starting code corrections now that the HRMS source audit is complete. Work one module at a time, in a substantial coherent batch: confirm the recorded root cause, make the smallest safe source correction, add directly relevant regression coverage, verify the change, then proceed to the next module. Do not interleave modules. Continue only on the existing branch `audit/generated-prisma-duplicate-disposition-2026-12-24` and PR #34; update the single Master GAP Register. The earlier audit-phase instruction to defer all code corrections is superseded by this owner authorization.

All existing safety boundaries remain: no production/customer database access or mutation, schema changes, migrations, deployment, live payments, SMTP delivery, DNS/SSL mutation, destructive action, or manual workflow dispatch/rerun. Do not merge PR #34 or modify main. Report exact source/test commit and distinguish code-changed, tests personally run, automatic CI and live-runtime verification.


## 25. Owner sequencing — close 19 independent workstreams, then decisions one at a time (2026-12-26)

The owner has clarified the next sequence:
- Do not start a new audit or repeat code analysis. Work only from the existing 37 unresolved GAP worklist in the canonical register; historical aliases/duplicates outside that worklist are not additional work.
- First complete the 19 independently actionable source/test workstreams. They are now recorded Verified Closed: GAP-0001 and GAP-0182–GAP-0192 plus GAP-0194–GAP-0200 (18 module corrections + GAP-0001 = 19). Exact source/test evidence is recorded in Master GAP Register Batches 172–176. GAP-0193 is not part of these 19; it remains a decision item because F&F asset-recovery deductions affect settlement/accounting semantics.
- After the 19 are closed, present the remaining owner-dependent decisions **one question at a time** in plain Hindi. Each question must be non-technical and state the available choices, practical benefits and drawbacks. Wait for the owner's answer before presenting the next decision. Do not send a combined questionnaire or ask the owner to make implementation-level choices.
- Do not begin another audit or code-analysis pass until the existing 37-gap correction/decision sequence is complete. Continue only on this branch and PR #34; do not merge, deploy, run production/customer DB operations, perform migrations/schema changes, or dispatch/rerun workflows without separate explicit authorization.


## 26. Owner-approved Option A — versioned migrations before every release (2026-12-27)

The owner selected Option A for GAP-0003: PostgreSQL migrations are to be versioned, immutable and executed as a release step before each application release. A failed migration must stop the release; app instances must not run DDL during ordinary startup.

Batch 177 moved the existing Central schema migration command to Railway `preDeployCommand` in both Railway configuration files and added a one-time Procfile `release` process. Railway `startCommand` and Procfile `web` now start only the application server. A regression test protects this boundary.

This is only release-lifecycle groundwork. The invoked script still applies one legacy Central SQL file; the complete Central migration ledger, tenant Operational migration orchestration, full RLS/security baseline, populated-install baseline adoption, checksum verification and tested rollback/forward-recovery path remain open. Keep GAP-0003 P0 open. Do not run a migration or deploy without separate explicit approval. Never automatically sweep the mixed historical `backend/db-migrations` directory into one database target.


## 27. Owner approval — Finance review for asset FnF recovery (2026-12-27)

The owner selected Option 2 for GAP-0193: an asset-return recovery amount is recorded as pending and must be approved by an authorized Finance user before inclusion in Full & Final. The built-in Accountant role is the default Finance approver; Super Admin may also hold the dedicated permission. The requester cannot approve their own request. Pending/rejected amounts are not deducted. The approved amount is snapshotted server-side when the FnF draft is created; further review is blocked after draft creation.

The owner authorized implementation of this workflow and its directly related Operational SQL migration in the existing PR #34 branch. Do not execute the migration against any live/customer database without separate approval.


## 28. Owner direction — complete code-level work before reactivating cloud accounts (2026-12-27)

The owner instructed that all work safely possible in source control must be completed before paying/reactivating Railway or other deployment accounts. Continue code, tests, migration scripts, documentation and local/disposable CI validation without incurring live infrastructure charges. The owner is considering Oracle Cloud as a future low-cost hosting option; do not assume any free-tier capacity or design a provider-specific deployment until its current quotas, limitations, networking and total cost are verified. Keep the PostgreSQL architecture portable.

GAP-0003 implementation must proceed as far as safely possible in code: immutable versioned migrations, separate Central/Operational histories, tenant target orchestration, security/RLS baseline, baseline adoption and tests. No production/customer DB migration, deployment, live provider change, billing action or infrastructure apply is authorized. Keep Railway release integration disabled until the full migration chain and adoption gates are verified.


## 29. Migration baseline safety — no implicit adoption (2026-12-27)

The versioned runner must not apply legacy migrations to a populated database just because its ledger is empty. It now requires an explicit baseline-adoption record created only after the live catalog fingerprint exactly matches an independently reviewed canonical baseline. Printing a fingerprint is read-only; adopting a baseline requires the expected SHA-256, a baseline ID and reviewer identity. Never guess or force an adoption to bypass a mismatch.


## 30. Release migration hook — versioned runner and tenant orchestrator (2026-12-27)

The owner authorized completing the GAP-0003 release code path without reactivating Railway. The root/backend Railway pre-deploy configurations and backend Procfile now call `npm run migrate:release`, which runs the Central versioned migration stream first and then sequentially migrates every unique ready Operational database/schema. Ordinary application startup must remain migration-free. The release command must fail closed on missing baseline adoption, checksum drift, unresolved tenant routing, or any migration error. This is code configuration only; do not import/apply Railway IaC, reactivate accounts, deploy, or connect to live databases without separate approval.


## 31. Exact-head code/CI status — GAP-0193 and GAP-0003 (2026-12-27)

GAP-0193's Finance approval workflow is implemented at source and disposable PostgreSQL CI verified. The Finance Review queue, separation-of-duties rule, approve/reject audit fields, approved-only F&F inclusion and one-time settlement linkage are covered. Keep live tenant rollout pending until migration baseline adoption is approved.

GAP-0003 now has versioned Central/Operational manifests, checksum ledger, explicit baseline-version adoption, ready-tenant orchestration and a release hook that fails closed. Exact source head `027d8b8474a9ab44a182d4ce29cd8093cd09d1de` passed Backend Tests 1,087/1,087, Frontend Build, Tenant Migration PostgreSQL Integration and Tenant PostgreSQL Baseline Generation. Do not mark GAP-0003 closed: canonical baseline artifacts/adoption, Operational RLS/security bootstrap, backup/restore and live target acceptance remain open.

Keep the migration layer PostgreSQL/provider-neutral. Do not reactivate or pay Railway, apply infrastructure, or perform live migration/deployment until separately approved. Oracle Cloud is a possible future hosting provider only; verify its actual Always Free quotas, PostgreSQL hosting model, storage/compute limits, network egress and total cost before choosing it.


## 32. Owner authorization — decision-based implementation batches (2026-12-28)

The owner confirmed that all 17 outstanding owner decisions have been answered and directed implementation to begin. This supersedes the decision-gathering pause in section 25. Implement from the approved decisions and canonical Master GAP Register; do not ask the owner to repeat those decisions. Work in coherent batches, combining two or three decisions when they genuinely share code paths, tests or module boundaries. Do not force unrelated changes into one batch. Continue only on the existing branch and PR #34. Existing restrictions remain: no main changes or merge, no production/customer DB access or mutation, no live migrations or deployment, no payments, SMTP delivery, DNS/SSL mutation, destructive actions, or manual CI workflow dispatch/rerun. Record implementation and verification separately in the Master GAP Register.


## 33. Owner instruction — code-only correction batches (2026-12-28)

The owner directed that implementation batches maximize the number of corrections, targeting approximately 8–10 related corrections where feasible, based only on existing audit findings and approved owner decisions. Do not start new audits or additional testing for these batches unless the owner later authorizes it. Record that tests were not run; do not imply validation or closure. Keep the existing branch/PR and all production, migration, deployment, merge, payment, SMTP and DNS/SSL restrictions unchanged. Combine only related changes with a coherent shared implementation; prioritize least privilege and fail-closed behavior when the approved scope is not yet safely enforceable.


## 34. Batch 183 — dedicated approval permission enforcement (2026-12-28)

Nine Leave, Expenses and Attendance approval/pending routes now check the dedicated `approve` action rather than `edit`, matching the existing seeded role permission intent. Recruitment requisition routes already used `approve`. GAP-0169 remains partial pending Performance approval-path and role-template parity work. No tests or new audit were run, per owner instruction. Continue in the existing branch and PR #34 only; all prior operational restrictions remain in force.


## 35. Batch 184 — Performance approval and role-template parity (2026-12-28)

The Performance goal-approval and appraisal-finalization routes already require the dedicated `performance.approve` action; do not rewrite those routes. Batch 184 grants that action to HR Admin/HR Manager and Manager in both role-service templates and seeded permissions, and explicitly grants Super Admin Recruitment/Performance approval in the seed to match the existing full-access template. Employee and Recruiter remain denied Recruitment/Performance approval; Accountant retains Expenses approval only. Batch 183's Leave/Expenses/Attendance route changes are retained. No tests or new audit were run. Continue in the existing branch and PR #34 only; do not merge or perform production/database/deployment operations.


## 36. Batch 185 — Reports monthly attendance actor scope (2026-12-28)

The Reports monthly attendance endpoint now reuses the shared employee-data scope resolver to restrict non-HR results to the authenticated employee and direct reports in the permitted branch/department scope. Non-HR output omits work email. Payroll summary already has the sensitive-data guard; dashboard stats/activity are covered by GAP-0178. No tests or new audit were run. Continue in the existing branch and PR #34 only; all prior operational restrictions remain in force.


## 37. Batch 186 — Attendance and Leave dashboard hierarchy scope (2026-12-28)

Attendance Dashboard employee-level counts/lists and Leave Dashboard team data/pending approvals now reuse the shared employee-data scope resolver. Manager scope is restricted by branch and department; non-manager employees receive no team-wide Leave data; approvers do not see their own request in the pending-approval queue. Employee self-service Leave balances/applications remain intact. GAP-0166 remains partial; broad unscoped Attendance/Leave list/report routes remain fail-closed. No tests or new audit were run, per owner instruction. Continue on the existing branch and PR #34 only; all operational restrictions remain unchanged.


## 38. Batch 187 — GAP-0170 Holiday Calendar code-only safeguards (2026-12-28)

The holiday policy endpoints now validate strict date/year/type values and active company-owned branch IDs, persist supported date/branch edits, and write atomic audit records for create/update/delete and annual candidate inserts. Candidate loading is serialized with a transaction-scoped advisory lock. Calendar freeze/versioning, floating-holiday quotas, legal-state guardrails, approval and publication remain blocked because the existing schema has no safe storage model; do not add schema or migrations without separate authorization. No tests or new audit were run. Continue only on the existing branch and PR #34; preserve all production, schema, migration, deployment, merge and manual-CI restrictions.


## 40. Batch 190 — GAP-0073 Shift and Leave policy audit/immutability (2026-12-28)

Shift policy create/update/delete and Leave-type policy create/update/delete now write atomic audit records. Leave-type mutation routes require trusted Super Admin/HR Admin in addition to existing Leave action permissions. A shift definition with assignment history is immutable; create a new shift definition and use the existing effective-dated employee assignment path for changes, preserving historical assignment meaning. Leave-type effective-date/versioning and Shift Swap remain open; do not imply audit metadata alone enforces a future effective date. No tests or new audit were run. Continue only on the existing branch and PR #34; preserve schema, production, migration, deployment, merge and manual-CI restrictions.


## 41. Owner correction — complete one GAP in one consolidated implementation batch (2026-12-28)

When the owner asks to complete a specific GAP, do not split the same GAP into a series of small conversational batches or switch to another GAP between partial fixes. Reconcile the already-recorded scope and implement the largest safe, coherent, end-to-end source correction in one consolidated commit/batch, including related Frontend, Middleware/API, Backend/Service and Database/Schema work where actually required. Preserve deliberate fail-closed boundaries where the existing data model or approved policy cannot safely support broader access; explain those boundaries rather than inventing a schema contract. Do not claim runtime verification or closure when tests/audits were prohibited or not run. Batch 191 is the consolidated GAP-0166 implementation; move to another GAP only after reporting its source-level disposition and genuine residual blockers.


## 42. Batch 192 — GAP-0002 Central membership revocation enforcement (2026-12-28)

Protected Operational requests now require exactly one active Central user-index principal matching the signed user and tenant/principal binding. A still-valid JWT cannot bypass a revoked, missing or ambiguous Central membership; Central lookup failure returns 503 and fails closed. The existing Operational company/user/role/Employee membership checks remain mandatory. This is a targeted source correction only and does not close GAP-0002 or verify the 88-model access matrix. No tests or new audit were run. Continue only on the existing branch and PR #34; preserve all production, schema, migration, deployment, merge and manual-CI restrictions.


## 43. Batch 193 — GAP-0002 Central-to-Operational company identity binding (2026-12-28)

Central user-index authentication must bind to the immutable `tenants.operational_company_id` at login identity resolution and on every protected request. The Operational user row must have that exact `company_id`; a Central principal cannot authenticate a user from another company in a shared schema. NULL legacy mappings fail closed until audited mapping. This is the current one-company-per-Central-tenant contract only; do not imply it implements the owner-approved multi-company membership workflow, which needs a separately approved membership schema and rollout. No tests/new audit, schema changes/migrations, live DB operations, deployment, manual CI or merge. Continue GAP-0002 only on the existing branch and PR #34.

## 45. Owner sequencing override — pause GAP-0006 and complete GAP-0042 (2026-12-29)

The owner explicitly paused GAP-0006 code corrections and authorized the current session to implement and commit GAP-0042 on the existing branch/PR #34. This instruction overrides earlier PR-body sequencing text that placed GAP-0003/0004/0005/0006 ahead of other work for this current tranche. Do not resume GAP-0006 unless the owner reauthorizes it. GAP-0042 customer-cloud PostgreSQL source hardening was committed as `fff131a3c394a0459c7652728f4e924ba28a2e43`; application source changes enforce `sslmode=verify-full` and reject non-strict Prisma `sslaccept` overrides for external-cloud/configured-cloud targets. Regression cases were added but not executed. Keep `CUSTOMER_DATABASE_CONNECTIONS_ENABLED=false` until DNS-rebinding protection, deployment egress firewall and customer VPN/private-network controls are independently evidenced. GAP-0042 remains Partial pending those infrastructure dependencies. No tests, CI dispatch/rerun, production/customer DB access, migrations, deployment or merge.


## 46. Owner instruction — GAP-0042 code-only completion without verification (2026-12-29)

The owner explicitly instructed that no verification or testing is to be performed now; application-wide verification will be a single later phase. Complete any remaining safe, self-contained GAP-0042 source corrections and documentation, then commit them on the existing branch/PR #34. Batch 197 hardens duplicate Prisma sslaccept query-parameter handling. Do not run tests, CI, runtime checks, DNS/network probes, database connections, migrations, deployments or merges. GAP-0042 application-source correction scope is recorded complete, but the GAP remains Partial until DNS-rebinding and deployment egress/VPN controls are independently implemented and evidenced. Keep CUSTOMER_DATABASE_CONNECTIONS_ENABLED=false.


## 47. GAP-0040 / GAP-0073 / GAP-0093 / GAP-0151 continuation (2026-12-29)

- Continue only on `audit/generated-prisma-duplicate-disposition-2026-12-24` and PR #34. The branch exists and compares 605 commits ahead of `main`; `main` remains untouched. No merge or deployment.
- GAP-0040: source-level false-positive disposition recorded. Check-in controller/service signatures align; location/IP remain null and no location feature is enabled.
- GAP-0093: in-app announcement feed endpoints are now mounted at `/api/v1/notifications/feed`; Notifications page is wired into both tenant route trees and navigation. Publishing is restricted to trusted policy administrators. No external email/SMS/WhatsApp delivery added.
- GAP-0073: retain approved role boundary. Do not invent Shift Swap acceptance/approval sequencing or Leave policy effective-date/version semantics; the existing schema has no dedicated fields/model. Await one concise owner confirmation before adding the required Operational schema/migration.
- GAP-0151: fail-closed attestation persistence boundary remains. Official UIDAI Offline e-KYC public certificate is listed as `uidai_offline_publickey_2026.cer`; actual XML signature verifier, pinned trust anchor provisioning, reviewed-payload binding and consent/revocation lifecycle remain to be implemented. Do not enable either UIDAI release gate.
- Batch 203 commits: `7688af3e8bf65725acc2c13d72909a958d240a03`, `f8d60492b0d3781715d6aaa1b4e242d4c1a0f952`, `8d4d9830de3b1c3a7a3a44c6401b850f893417bb`, `cdcd1b325e0ca5cdc3bfde3f50ff45929437b488`, `dd39d75cc93aaf1112caf1c59bc44116e99c756d`, `74ae6246f9d86681393f8d17afe32d44178bb4a0`; register update `2261ed770b213facbf27bb8586e6888be5562ad2`. Batch 204 register update: `68599daaebad43cb267f393e088adee11a090972`.
- No tests, CI, frontend build, runtime checks or live notifications were run. No schema migration was created/executed, no production/customer DB, deployment, main change or merge occurred.


## 48. GAP-0073 approved workflow implementation (2026-12-29)

- Owner approved the Shift Swap workflow: Employee A requests; Employee B accepts; authorized reporting Supervisor/Manager/Plant Manager approves. Rejection is available at peer and manager stages. Scope is same company, branch and department, and manager approval must cover both employees in the recursive reporting hierarchy.
- Source implementation added:
  - `backend/modules/attendance/shiftSwap.service.js`, `shiftSwap.controller.js`, and `attendance.routes.js` endpoints for eligible coworkers, requests, peer response, manager inbox, approve/reject.
  - `frontend/src/pages/ess/ESSShiftSwaps.jsx`, route in `frontend/src/App.jsx`, and ESS navigation.
  - `employee_shift_overrides` take precedence for attendance check-in/out and Leave working-day week-off calculation; standing shift assignments are not rewritten.
  - `leave_policy_versions` stores immutable effective-dated policy snapshots; applications store `policy_version_id`; matching historic applications are linked by migration; policy edits default to the day after the latest version, and manual accrual uses the currently effective version.
- Operational migrations registered: `20261229110000_shift_swap_requests.sql` and `20261229113000_leave_policy_versions.sql`; see `backend/db-migrations/operational/manifest.json` and README. Do not execute until the documented baseline-adoption and per-tenant rollout gates are met.
- Key commits in this implementation batch: schema shift swap `e191fbe24e66e06345ab7db9728b532b5f1d1948`; shift swap SQL `435f41a5b2fc99a67457ee66fd4ff33c9316cd9b`; service `51a5f07df4b91f3851fcd3db3f3d06c0d44a8b3d`; controller/routes `3d85b4e71fcd0b1b1d8dbc2b7df704e7c0974dcf`, `be1d8723f71a3bde624bd29e6993de5492960ea6`; attendance override `2c6f0be3a38e38f2eae586f4784300c71590a1d6`; Leave policy schema/migration `30678a6beaea1958cb17d6ba82e2728eb82ee6d8`, `e93456eddd2591b496683a2c94c141412f1d41b8`; UI `5ac162321c826c72d0ab365f1769dfac88e4dd54`, `27370237ea9d4ee0bd4d53581cd6eb188047bd79`, `4d8358d0504d2f3a2d12d49fd4814542f9d73db1`, `dbce16ef8df3077230e8b845af6629f618abc515`, `12cf87bd374d4dd5908d5492670631a9c241455e`; manifest/docs `a897da1fe2513cc7842eac24ee216dc4d76364ab`, `d0bdc43b8ef1e044a7ecad7afed40871004b9280`; latest GAP register update `6581588709f2a80305aa1ad70405d02145158107`.
- Do not claim verified: no tests, Prisma generate, frontend build, CI or runtime checks were run. No Operational migration executed, no live DB, deployment, merge or main change.
- Proposed Gate & Security Management module: discovery/design only; not yet assigned a GAP ID or approved for implementation. Concept includes guard-specific role/login, shift/gate scope, visitor approvals, vehicle movements, employee gate movement, material inward/outward, incidents and shift handover. Keep separate from ordinary attendance events; approval and audit required. Ask whether guards are internal employees or outsourced agency staff before final identity/contractor model.


## 49. Final PR #34 interlinked dependency handover (2026-12-29)

- Owner requested a final code-correction batch before personally merging PR #34. Continue only on `audit/generated-prisma-duplicate-disposition-2026-12-24`; do not merge, deploy, modify main, execute tenant migrations, adopt baselines, or access production/customer databases.
- Added `HRMS_Blueprint/43_INTERLINKED_RELEASE_DEPENDENCY_MAP.md` as the consolidated dependency map. It links GAP-0002 identity/isolation, GAP-0102 model/reference inventory, GAP-0003 migration/release foundation, GAP-0004 tenant promotion, GAP-0005 recovery, GAP-0006 backup/restore, GAP-0042 customer DB connectivity, GAP-0073 HR policy workflows, GAP-0166 data scope, GAP-0170 holidays, GAP-0151 UIDAI verification, GAP-0011 upload scanning, GAP-0014/GAP-0037 retention/photos, GAP-0093/GAP-0085 communications, GAP-0049 indexing and exact-head acceptance GAPs.
- The dependency map distinguishes source implementation from verification, per-tenant rollout, production provider/network configuration and legal/owner dependencies. Do not report the PR as release-ready based on source code alone.
- Owner approved both Security Gate staffing models: internal company-employed guards linked to employee identity, and outsourced security-agency guards linked to agency/vendor/contract context; one tenant may use both, with outsourced guards expected to be the common case. This is a separately scoped future GAP, not implemented in PR #34. Use company-scoped HRMS accounts, least-privilege gate/shift assignments and separate Gate Movement events (never attendance punches); do not create false employee records for outsourced guards.
- GAP-0073 source implementation from Batch 205 remains unverified: Shift Swap and effective-dated Leave policy versioning are in source, two Operational migrations are registered, and no migration/Prisma generation/build/CI/runtime verification was performed in this cycle.
- GAP-0093 current source has feed wiring from Batch 203; historical register entries still conflict and must be reconciled in a later canonical register cleanup. No external email/SMS/WhatsApp broadcast is claimed.
- No tests, CI, frontend build, Prisma validation/generation, runtime checks, production DB, migration execution, provider operation, deployment, merge or main-branch change were performed in this batch.


## 50. Final pre-merge correction batch — 2026-12-29

- The owner directed that the remaining safe code-level corrections in the current PR #34 batch be completed before they personally merge the branch; do not merge from ChatGPT. After the owner merges, continue from the next platform-wide analysis report.
- Batch 208 corrected the malformed `leave_policy_versions` Prisma relation, the provisioning-query disposable integration fixture's missing `storage_lease_token` column/value, and the Central backup-retention migration's malformed SHA-256 CHECK expression. See the Batch 208 entry in the canonical Master GAP Register.
- Automatic CI on prior source head `f0656e7eab4f24e8cb5fa9a62245f4fb7dcfd9bb` failed Backend Tests, Tenant Migration PostgreSQL Integration and Tenant PostgreSQL Baseline Generation; Frontend Build passed. Failure causes and source fixes are recorded in the register. Do not claim these fixes are verified until automatic CI runs against the final branch head and passes.
- No tests, CI dispatch/rerun, Prisma generation, migration execution, database access, provider operations, deployment or production action was performed manually. Preserve this verification boundary; the later application-wide verification phase will cover the final merged source.
- No further GAP-0075 implementation is planned in this batch. GAP-0013, GAP-0014, GAP-0049, GAP-0078 and GAP-0160 retain the exact residuals recorded in the canonical register; do not add blind indexes, generic migration rollback, or DNS/SSL activation without the required evidence/provider controls.
- Continue only on `audit/generated-prisma-duplicate-disposition-2026-12-24` and PR #34. Do not modify `main`, do not merge, and do not perform live operations.


## 50. GAP-0002 / GAP-0102 / GAP-0003 shared-chain Batch 208 (2026-12-29)

- Owner requested source-only closure of safe/non-issue work across the joint dependency chain. Work remains on `audit/generated-prisma-duplicate-disposition-2026-12-24`; no merge, main change, deployment, production/customer DB operation, migration execution or baseline adoption.
- Static Operational model manifest now matches 91 current Prisma models; Central manifest matches 23. Owning-side relation manifests match 77 Operational and 13 Central Prisma relations. Operational model status is 74 NEEDS_RECHECK / 17 NOT_ASSESSED; none promoted to VERIFIED.
- Added inventory coverage for the three GAP-0073 Operational models and same-company Shift Swap/employee shift override compound references; direct child company scoping prevents all-foreign-parent rows being omitted from the compound check.
- Added Central tenant relations for backup retention holds/archive evidence, matching SQL tenant FKs with RESTRICT deletion, and Central inventory checks for the new retention and migration job-state tables. Repaired malformed Central backup-retention SQL (truncated SHA check and duplicated trailing fragment).
- Static source inspection resolved all 34 migration manifest file paths. No SQL was executed. No tests, CI, Prisma validate/generate, build or runtime verification run.
- GAP-0002/0102/0003 remain open: full data-path and Central runtime proof, full 91-model reader/writer/catalog reconciliation, independently reviewed baseline artifacts, adoption of existing tenant schemas, and complete Operational RLS/security bootstrap remain outstanding.


### Batch 208 addendum — canonical matrix and manifest path reconciliation

- Updated `HRMS_Blueprint/cycles/CYCLE-01-87-MODEL-VERIFICATION-MATRIX.md` in place: title/current branch and counts now show 91 Operational models, 40 direct company roots, 36 inherited relations, 15 without direct/inherited ownership (including the company root), 74 NEEDS_RECHECK, 17 NOT_ASSESSED and 0 VERIFIED. Added the three GAP-0073 model rows. The 91 matrix rows match the 91 executable Operational model-manifest names exactly by static source comparison.
- Updated `MODEL_MANIFEST_SNAPSHOT.operationalMatrixBlob` to the current Git blob SHA for the revised matrix.
- Found and corrected a Central manifest path error: the backup-retention SQL file lives inside `backend/db-migrations/central/`, so its manifest entry now resolves locally rather than to the parent migration directory. Added a regression test to load both current manifests (15 Operational / 19 Central) and assert the retention SQL SHA-256 constraint and clean transaction wrapper. Test not executed.
- Reconciled the Prisma relation inventory to all 77 Operational and 13 Central owning-side relations, including `shift_swap_requests.company`. Schema hashes match the current Prisma schema blob SHAs.


## 51. Batch 209 — owner-authorized code corrections for GAP-0013 / GAP-0014 / GAP-0075 / GAP-0078 / GAP-0160 (2026-12-29)

The owner explicitly directed code correction to begin for these five GAPs, based only on existing audit data, without a new audit. This instruction authorizes the following bounded source changes on PR #34:

- GAP-0013: readiness DB probe timeout and sanitized failure logging.
- GAP-0014: shared legal-minimum retention resolver, wired to the known backup annual-retention floor only. Do not invent legal periods for other record classes.
- GAP-0075: stricter annual archive evidence validation before cleanup authorization.
- GAP-0078: static validation of both migration manifests before the release migration process opens any database connection. Do not add generic destructive rollback.
- GAP-0160: tenant-bound TXT DNS ownership challenge and read-only DNS verification; custom-domain routing requires the TXT proof and HTTPS. SSL certificate provisioning/readiness, durable lifecycle state and Cloudflare provider integration remain separate release dependencies.

No tests, builds, manual CI dispatch/reruns, database connections, migrations, provider operations, live DNS/SSL changes, deployments, production actions or merge were performed in this batch. Automatic CI may run as a result of source commits; report only exact-head results if they appear. Keep main untouched and PR #34 open/unmerged.


## 52. Latest owner instruction — PR #35 full deployment-readiness audit (2026-12-31)

This section supersedes earlier instructions in this file that restricted work to PR #34 / branch `audit/generated-prisma-duplicate-disposition-2026-12-24`, prohibited a new PR, or prohibited beginning a new application-wide analysis.

- The owner explicitly directed that all historical PRs #1–#34 be closed (PR #34 is merged), and a new consolidated PR #35 be opened on exactly one new branch: `audit/platform-admin-and-deployment-readiness-2026-12-31`, based on `main`. Do not create additional branches or PRs. Do not modify `main`.
- Audit sequence: Platform Admin first, then HRMS modules sequentially. For every module, verify the frontend, middleware/API, backend/service, Prisma schema, physical PostgreSQL tables/columns/types/nullability/defaults/indexes/relations/constraints/RLS and SQL-owned objects as one end-to-end contract. Include clean install, first-time bootstrap, migrations/baseline adoption, upgrade, rollback and restore paths.
- Owner authorizes source-level fixes and directly relevant regression tests for evidence-backed issues found by this analysis, all in PR #35. Do not make unrelated refactors or weaken security checks to satisfy stale tests.
- Keep `HRMS_Blueprint/41_CONSOLIDATED_MASTER_GAP_REGISTER.md` as the single canonical issue register. Preserve the 200 historical GAP IDs and aliases; update existing root-cause entries and do not create duplicate GAP IDs. `HRMS_Blueprint/46_PLATFORM_ADMIN_AND_DEPLOYMENT_READINESS_AUDIT.md` is supporting technical evidence; the Master GAP Register remains the canonical status/closure record.
- Do not mark a GAP closed solely because source code changed or aggregate CI passed. Record exact evidence and residual coverage. Issues #18 (Operational tenant isolation) and #17 (Employee Exit/FnF) remain open until their adversarial PostgreSQL and authorization acceptance criteria are met.
- PR #35 remains open/draft while audit work is incomplete. Do not merge it without a separate explicit owner instruction after all required checks pass.
- PRs #1–#34 are closed. GitHub currently lists 26 branches: `main`, the PR #35 branch, and 24 legacy branches. Some legacy branches contain unique commits. The connected GitHub integration has no branch-delete operation; do not claim they were deleted, and do not discard/force-move unique history.
- No production/customer DB access, live migration, deployment, DNS/SSL change, provider/payment operation, destructive action, customer-data operation or manual workflow dispatch/rerun is authorized. Automatic CI triggered by commits is allowed; label it as automatic CI and cite exact head SHA/results.
- Current PR #35 baseline: branch head at the latest commit; Platform Admin route, seed, backup-retention migration and Central Prisma UUID corrections are in source. Disposable catalog parity passed on code head `fc451ae` (Operational 91 models / 1,150 fields; Central 23 models / 369 fields). Tenant signup full catalog preflight was added after that and is awaiting exact-head CI. Production first Platform Admin bootstrap and clean-install baseline adoption remain blockers requiring an owner-approved design.



## 53. Owner instruction — sequential code-correction phase and handover (2026-12-31)

- The owner explicitly directed: existing audit findings and GAP sequence remain the source of truth; do not perform new analysis, rediscovery or new GAP discovery during this phase. Make only code corrections grounded in the completed audit evidence.
- Work one GAP at a time in the established dependency-aware sequence. Finish or explicitly record a genuine blocker for the active GAP before advancing. Do not parallelize GAPs or silently skip paused, completed, superseded or blocked items.
- Update the canonical Master GAP Register after each meaningful correction batch. Maintain `HRMS_Blueprint/CODE_CORRECTION_HANDOVER.md` as the concise current-session handover: branch/head, active GAP, correction commits, changed paths, completed/held/blocked sequence, verification boundary and exact next action. Update it at every batch boundary and before handing off to a new chat.
- Updated owner authorization (2026-12-31): the owner clarified that current data is dummy/test data and explicitly authorized trials. Tests, builds, Prisma commands and runtime/database trials may run only against disposable PostgreSQL databases and isolated dummy-data fixtures, including automatic CI. Never point them at production/customer databases or live infrastructure. Do not manually dispatch/rerun workflows unless separately requested; report CI only when observed at the exact head.
- Preserve all prior PR #35 boundaries: only branch `audit/platform-admin-and-deployment-readiness-2026-12-31`; never modify `main`; do not merge PR #35; no production/customer DB access, live migrations, deployment, DNS/SSL mutation, provider/payment action, destructive operation or customer-data action.
- Batch 217 started GAP-0003. It corrected the stale Central manifest count assertion (20 → 22) in `backend/test/migration-manifests.test.js`, commit `526376e6831803b78ff60e0e78e7dc319e36f7f3`; Batch 217 is recorded in the Master GAP Register. GAP-0003 remains Open/P0; no tests were run. Continue GAP-0003 from the existing audit findings before advancing to GAP-0002.


### Batch 219 owner authorization clarification

- The owner explicitly authorized disposable/dummy-data trials for GAP-0003. This supersedes the earlier no-test-execution restriction in this section, but does not authorize production/customer database access, live migrations, deployment or any production infrastructure mutation.


### Batch 220 — GAP-0002 source correction (2027-01-01)

- Added same-company compound database references for Shift Swap employee and shift IDs, plus matching Prisma relations and a versioned Operational migration.
- Updated the Operational manifest count to 16 and added static migration-manifest regression assertions.
- This correction does not close GAP-0002 or establish RLS/runtime-role isolation. No manual tests, Prisma generation, build, CI dispatch/rerun, database access or migration execution were performed. Continue GAP-0002 serially on PR #35 only.


### Batch 221 — GAP-0002 Attendance regularization ownership correction (2027-01-01)

Continue only on PR #35 branch `audit/platform-admin-and-deployment-readiness-2026-12-31`, with GAP-0002 active. Batch 221 adds a required `company_id` to `regularization_requests`, a composite FK to `employees(company_id, id)`, a fail-closed Operational backfill migration (manifest count 17), and matching Attendance/notification query and write predicates. Source commit `26c5b8454bbf016a8337a8e03b582878f2ba0f48`; test follow-up `95251f3cbef76d1d3aabee9ed9ba7742bcc30d39`. Keep GAP-0002 OPEN/P0: this does not complete the 91-model matrix, Operational RLS, runtime-role design or adversarial proof. Do not infer approval for runtime-role/RLS architecture. No production/customer database or infrastructure actions are authorized. Continue the next existing employee-owned scalar-reference correction in sequence; do not move to GAP-0102.

- Follow-up commit `32b765155f95e1b8532cbd11ecd4009455978822` also scopes the regularization duplicate-pending lookup by `company_id` and updates its regression assertion.

- Final regression follow-up commit `029038cc98348b5c78dca61011ff34bf09faf45a` aligns the compare-and-set test with the company-bound lookup and asserts `company_id` in the approval write.


### Batch 222 — GAP-0002 Leave Encashment ownership correction (2027-01-01)

Continue on PR #35 branch `audit/platform-admin-and-deployment-readiness-2026-12-31`. Batch 222 adds `company_id` to `leave_encashments`, composite FKs to the same-company employee and leave type, and a composite employee-bound payslip FK. Migration `20270101010000_leave_encashment_company_integrity.sql` is Operational manifest entry 18. Payroll process/reprocess/delete predicates and disposable PostgreSQL integration tests were updated; ownership inventory and matrix now classify this model as Direct company_id / NEEDS_RECHECK. Source commit `89442bb149ed34ac820546c37347ce9881979c63`. GAP-0002 remains OPEN/P0; do not claim the model verified or implement unapproved RLS/runtime-role design. No production/customer DB, migration execution, deployment or manual CI dispatch.


### Batch 222 follow-up — executable ownership manifests

The Batch 222 follow-up reconciles `tenantMigrationModelManifest.js` and `tenantMigrationSchemaReferenceManifest.js` with the current schema: `regularization_requests` and `leave_encashments` are direct company-scoped models; Operational Prisma relation count is 81. The 91-model ownership inventory remains 42 direct / 36 inherited / 13 unlinked (including the root `companies` model in the test classification). Both corrected models remain NEEDS_RECHECK, not VERIFIED. Do not infer Operational RLS/runtime-role approval.


### Batch 222 clean-baseline constraint naming

Prisma `@relation(map: ...)` names are aligned with the additive SQL migration FK names for Shift Swap, Regularization and Leave Encashment. This ensures clean-install baselines and later migration replay recognize the same constraints. Do not treat this source-level alignment as runtime validation; await automatic CI at the exact branch head.


### Batch 223 — GAP-0002 Payroll Bonus company ownership correction (2027-01-01)

Continue only on PR #35 branch `audit/platform-admin-and-deployment-readiness-2026-12-31`. Batch 223 adds mandatory `company_id` to `payroll_bonuses`, composite same-company FKs to payroll run and employee, and Operational migration `20270101013000_payroll_bonus_company_integrity.sql` (manifest count 19). Payroll process/add/remove/delete paths and PostgreSQL integration tests were updated. The 91-model inventory now records 43 direct / 36 inherited / 12 unlinked; Operational Prisma relation count is 83. `payroll_bonuses` remains NEEDS_RECHECK, not VERIFIED. Schema map names for employee photo consent and regularization were corrected to match their SQL migration constraints.

An intermediate exact-head CI failure showed the Shift Swap migration incorrectly checked only `pg_constraint` for a unique index already created by the clean Prisma baseline. The migration now uses `CREATE UNIQUE INDEX IF NOT EXISTS`. CI on that intermediate fix was in progress at last observation; do not treat it as proof for the final Batch 223 head. Latest source/test head: `7d168ebfd5e30663c9a149e767dac6613d8789e3`; later handover/session/master-register commits are documentation-only. Await all four automatic workflows on the exact current HEAD. GAP-0002 remains OPEN/P0. Do not implement RLS/runtime-role architecture without owner approval. No production/customer DB, manual migration, deployment, infrastructure action or manual CI dispatch.

### Batch 224 — GAP-0002 TDS declaration company ownership correction (2027-01-01)

- Added mandatory `company_id` to `tds_declarations`, the composite Prisma relation/FK to `employees(company_id, id)`, and the additive Operational migration `20270101020000_tds_declaration_company_integrity.sql` (manifest count 20). Existing orphaned or cross-company employee references fail closed; company ownership is backfilled only from the referenced Employee.
- TDS self-service reads, existing-row lookup, update, return lookup and create now carry the authenticated `company_id` in addition to the validated active Employee. Added positive create/update unit assertions and a migration idempotency CI step.
- Reconciled tenant-migration model scope, Prisma relation and logical-reference manifests, model inventory tests and the 91-model matrix. TDS is Direct company_id / NEEDS_RECHECK. Matrix counts: 44 direct / 36 inherited / 11 unlinked; executable tenant model scope: 44 direct / 40 dependent / 1 keyed / 3 global-reference / 2 retained-shared / 1 root; Operational Prisma relation count: 84.
- Batch 223 regression follow-ups: Shift Swap's clean-baseline unique index guard now uses `CREATE UNIQUE INDEX IF NOT EXISTS`; attendance regularization and payroll bonus regression assertions were aligned with company-bound predicates; migration counts were corrected; the multi-hop leave-encashment fixture now includes `company_id`; the manual-accrual assertion uses the IST year to avoid UTC/IST year-boundary drift.
- Exact-head automatic CI is running/queued on `00dccf13b2f4eddbedc1f549a0d204a7586c8849`: Backend Tests #5638, Frontend Build #2557, Tenant PostgreSQL Baseline Generation #1463, Tenant Migration PostgreSQL Integration #4979. Do not claim success until all four complete on the exact final HEAD.
- GAP-0002 remains OPEN / P0. `tds_declarations` remains NEEDS_RECHECK, not VERIFIED. Operational RLS and runtime-role architecture remain unapproved; do not implement them. No production/customer database, migration execution, deployment or infrastructure action was performed.
- Next candidate: active `expense_claims` ownership boundary. Keep `fnf_settlements` dormant/unmounted unless a mounted caller is established. Continue GAP-0002 only; do not advance to GAP-0102.

### Batch 224 follow-up — clean-baseline index naming and CI checkpoint

- The TDS composite index now has an explicit Prisma `map: "tds_declarations_company_employee_idx"` matching the additive SQL migration. The model/relation manifest schema blob pins were refreshed; clean Prisma baselines and migration replay therefore use the same index name without creating an equivalent duplicate index.
- Latest code commit: `0e99d9dd8662e3048ab5b918742f5ef20ecfb6a4`; documentation/pin commit: `abcfa2cb1b4dfe7b2ed83d303630a4dc9edd9334`. Automatic exact-code-head CI was queued at last poll: Backend Tests #5642, Frontend Build #2561, Tenant Migration PostgreSQL Integration #4983, Tenant PostgreSQL Baseline Generation #1467. Older runs on code head `00dccf13b2f4eddbedc1f549a0d204a7586c8849` had Frontend Build and Baseline Generation pass, while Backend Tests and Tenant Migration Integration were still running; those are not final-head certification.
- Continue GAP-0002 only. The next active employee-owned scalar candidate is `expense_claims`; inspect its mounted reader/writer and payslip linkage before changing schema. `fnf_settlements` remains dormant/unmounted in the available source evidence. Do not implement RLS/runtime-role design without owner approval, and do not run production/customer migrations or deployments.

### Batch 224 route-inventory correction — FnF is active, not dormant

- Correction to the preceding note that called `fnf_settlements` dormant/unmounted: the current branch's `backend/modules/employees/employees.routes.js` mounts GET preview and POST finalize/approve/payment routes (lines 271–274) to `employees.exit.controller`, which calls `employees.exit.service`. The older Phase 72 disposition is superseded by this current route evidence.
- `fnf_settlements` is an active Employee Exit/Payroll data path. It is the next GAP-0002 ownership correction after TDS; bind the settlement's company and employee, its Exit to the same employee, and optional Payslip to the same employee. Update all mounted service paths, asset FnF recovery lookup, PostgreSQL integration fixtures, model/relation manifests and handover.
- `expense_claims` remains a later active candidate. Do not mark FnF dormant or skip it based on the older audit note. GAP-0002 remains OPEN/P0; no RLS/runtime-role architecture approval is inferred.

### Batch 225 — GAP-0002 active Employee Exit / FnF ownership correction (2027-01-01)

- Reconciled the active route tree: `employees.routes.js` mounts FnF preview, finalize, approve and payment endpoints to `employees.exit.controller` / `employees.exit.service`. The earlier Phase 72 dormant disposition is superseded.
- Added mandatory `company_id` to `fnf_settlements`; composite PostgreSQL/Prisma constraints bind (1) settlement company + employee to `employees(company_id,id)`, (2) settlement exit + employee to `employee_exits(id,employee_id)`, and (3) optional payslip + employee to `payslips(id,employee_id)`. Added mapped unique/index names and the additive migration `20270101023000_fnf_settlement_company_integrity.sql` (Operational manifest count 21). Migration fails closed for orphaned or cross-employee legacy references.
- Updated mounted Employee Exit service settlement lookup, create, approve and payment CAS predicates to include authenticated company; updated the asset FnF recovery lookup and the legacy lifecycle helper's settlement read/write paths. Existing separation-of-duties and state-transition rules remain intact.
- Reworked restricted-role PostgreSQL integration coverage: DB rejects cross-company employee/exit settlement and foreign-employee payslip linkage; same-company create → approve → pay remains exercised. Updated unit tests, asset recovery tests, migration manifest assertions and a CI double-apply idempotency step.
- Reconciled tenant migration model, schema-relation and multi-hop reference manifests. `fnf_settlements` is Direct company_id / NEEDS_RECHECK. Current 91-model matrix: 45 direct / 36 inherited / 10 unlinked; executable model-scope counts: 45 direct / 39 dependent / 1 keyed / 3 global-reference / 2 retained-shared / 1 root; Operational Prisma relation count: 87.
- Exact code commit `d51f683dc9f9fe38fd6525eea090c09606538bcf` has automatic CI queued at last poll: Backend Tests #5668, Frontend Build #2587, Tenant PostgreSQL Baseline Generation #1493, Tenant Migration PostgreSQL Integration #5009. No pass/fail conclusion yet. Earlier TDS Backend Tests failure was a compliance integration fixture missing the newly required `company_id`; the fixture now supplies the employee's Company B ID and is included in this exact-code-head CI.
- GAP-0002 remains OPEN / P0; no model is promoted to VERIFIED. Operational RLS/runtime-role architecture remains unapproved. No production/customer DB, migration execution, deployment or infrastructure action was performed.
- Next active scalar-only candidate after FnF is `expense_claims`; inspect all mounted service and receipt/reimbursement paths, including optional payslip pairing. Continue GAP-0002 only; do not switch to GAP-0102.

### Batch 226 — GAP-0002 Expense Claim company ownership correction (2027-01-01)

- Added mandatory `company_id` to `expense_claims`; composite PostgreSQL/Prisma FK binds (company_id, employee_id) to `employees(company_id,id)`, and optional (payslip_id, employee_id) to `payslips(id,employee_id)`. Added mapped indexes and additive migration `20270101030000_expense_claim_company_integrity.sql` (Operational manifest count 22). Existing orphaned/cross-company employee or cross-employee payslip references fail closed.
- Updated mounted expense list/detail/create/approve/reject/delete and receipt-ownership paths to include the authenticated company in database predicates. Claim item operations remain behind the company-validated parent claim.
- Added PostgreSQL integration assertions that direct cross-company claim inserts and foreign-employee payslip links are rejected; updated model/relation/reference manifests, inventory tests and 91-model matrix. `expense_claims` is Direct company_id / NEEDS_RECHECK. Current matrix: 46 direct / 36 inherited / 9 unlinked; executable scope counts: 46 direct / 38 dependent / 1 keyed / 3 global-reference / 2 retained-shared / 1 root; Operational Prisma relation count: 89.
- The prior Batch 225 exact-head CI had Frontend Build, Tenant PostgreSQL Baseline Generation and Tenant Migration PostgreSQL Integration pass; Backend Tests failed because the synthetic multi-hop fixture omitted new direct `company_id` columns on `fnf_settlements` and `expense_claims`. The fixture now supplies both columns and the correct company ID in commit `a7426714a23fd2857105ca36e5386ed0d9de3409`. A fresh exact-head CI result is not yet available; do not claim Backend Tests passed.
- GAP-0002 remains OPEN / P0; these models remain NEEDS_RECHECK, not VERIFIED. RLS/runtime-role architecture remains unapproved. No production/customer DB, migration execution, deployment or infrastructure action was performed.
- Next candidate is not selected yet: inspect the remaining unlinked employee-related models and prove their mounted call paths before changing them. Continue GAP-0002 only; do not switch to GAP-0102.

### Batch 226 verification checkpoint — exact code head passed

- Exact code commit `a7426714a23fd2857105ca36e5386ed0d9de3409` passed all four automatic workflows:
  - Backend Tests — run #5685, success.
  - Frontend Build — run #2604, success.
  - Tenant PostgreSQL Baseline Generation — run #1510, success.
  - Tenant Migration PostgreSQL Integration — run #5026, success.
- Backend Tests included the full Operational clean-install baseline/manifest verification, idempotency replay of the TDS, FnF and Expense Claim migrations, and the backend test suite. Tenant Migration PostgreSQL Integration passed with the direct company columns in the synthetic multi-hop fixtures.
- Documentation-only commits after `a7426714...` do not change the tested code. Do not treat this as production migration or deployment approval.

### Batch 226 — GAP-0002 Expense Claim company ownership correction (2027-01-01)

- Added mandatory `company_id` to `expense_claims`; Prisma/PostgreSQL composite FK binds (`company_id`, `employee_id`) to `employees(company_id,id)`. Optional (`payslip_id`, `employee_id`) is bound to `payslips(id,employee_id)`. Mapped names and supporting indexes are aligned.
- Added additive migration `20270101030000_expense_claim_company_integrity.sql`; it backfills from the employee, fails closed on orphaned or mismatched employee/payslip references, then enforces NOT NULL and composite FKs. Operational migration manifest now contains 23 migrations.
- Updated mounted Expense service list/detail/create/approve/reject/delete/receipt ownership paths to include authenticated company_id. HR-scoped lists now filter claims by company and visible employee IDs; claim create persists company_id; status transitions use conditional company-bound writes. Existing item-level claim ownership checks and receipt validation remain in place.
- Added restricted-role PostgreSQL integration assertions for cross-company Employee and foreign-employee Payslip rejection, while retaining existing same-company positive controls, receipt validation, employee visibility, claim-item substitution and approval/rejection checks. Migration manifest tests and CI double-apply idempotency step include the new migration.
- Updated tenant model-scope, Prisma relation and multi-hop reference manifests and the 91-model verification matrix. `expense_claims` remains NEEDS_RECHECK, not VERIFIED. Matrix: 47 direct / 35 inherited / 9 unlinked; executable scope manifest: 47 direct / 37 dependent / 1 keyed / 3 global-reference / 2 retained-shared / 1 root; Operational Prisma relation count 89.
- Exact PR head `a14f66d16c0e25a583018ae313d20d50e60aec4f` has all four automatic CI workflows successful: Backend Tests #?; Frontend Build; Tenant PostgreSQL Baseline Generation; Tenant Migration PostgreSQL Integration. This head includes the Batch 226 Expense changes and later same-branch schema/manifest reconciliation. No failing or pending workflow was reported at this exact head.
- GAP-0002 remains OPEN / P0. No model is promoted to VERIFIED. RLS/runtime-role architecture remains unapproved. No production/customer DB, migration execution, deployment or infrastructure action was performed.
- Next in-scope candidates remain under GAP-0002; inspect the current schema and mounted paths before selecting the next scalar-reference model. Continue this GAP only; do not switch to GAP-0102.

### CI checkpoint clarification for Batch 226

- The four CI workflows were confirmed successful on code head `a14f66d16c0e25a583018ae313d20d50e60aec4f`: Backend Tests, Frontend Build, Tenant PostgreSQL Baseline Generation and Tenant Migration PostgreSQL Integration.
- The subsequent documentation-only handover commits move PR #35 to `f5358d95b565f34692a33488b981431dff2d32bc`. Automatic workflows for this newer exact PR head are queued/in progress at the current checkpoint; do not treat the earlier green result as final-head certification.

### Batch 227 — GAP-0002 Employee Salary company-integrity correction (2027-01-01)

- Added mandatory `company_id` to `employee_salaries`. Prisma/PostgreSQL composite FKs bind (`company_id`, `employee_id`) to `employees(company_id,id)` and (`company_id`, `salary_structure_id`) to `salary_structures(company_id,id)`. Added the mapped composite unique index on Salary Structures and mapped FK/index names aligned with the additive SQL migration.
- Added `20270101040000_employee_salary_company_integrity.sql`; it backfills company ownership from Employee, fails closed for orphaned Employee/Salary Structure references and cross-company pairings, then enforces NOT NULL, composite indexes and both FKs. Operational migration manifest count is now 24.
- Updated Payroll salary assignment/read/count/update/delete/LOP lookup paths, Employee lifecycle salary-revision close/create paths, and Attendance overtime salary lookup to persist/filter the authenticated company_id. Existing salary structure and Employee ownership checks remain defense in depth.
- Updated PostgreSQL integration fixtures and adversarial cases: cross-company salary/structure links now fail at the DB boundary; same-company promotion salary revision and normal payroll/attendance paths remain covered. Updated salary structure unit predicates, model ownership inventory, migration/relation/multi-hop manifests, migration-count tests and CI migration double-apply idempotency.
- 91-model matrix now records 48 direct / 34 inherited / 9 unlinked; executable model scope manifest: 48 direct / 36 dependent / 1 keyed / 3 global-reference / 2 retained-shared / 1 root; Operational Prisma relation count 91. `employee_salaries` remains NEEDS_RECHECK, not VERIFIED. No model has been promoted to VERIFIED.
- Exact PR #35 head `a1e021bd8db446a479213f76107e9e03b7d345df`: all four automatic CI workflows passed — Backend Tests run 5744, Frontend Build run 2663, Tenant PostgreSQL Baseline Generation run 1569, Tenant Migration PostgreSQL Integration run 5085. This head includes the Batch 227 schema, migration, service, test and manifest corrections.
- GAP-0002 remains OPEN / P0. RLS/runtime-role architecture remains unapproved. Only disposable CI PostgreSQL databases were used; no production/customer database migration, deployment or infrastructure action was performed.
- Continue GAP-0002 only. Next candidate selection must follow a fresh scan of remaining active model paths; do not switch to GAP-0102.

### Batch 228 — GAP-0002 Leave Balance and Leave Application ownership correction (2027-01-01)

- Added mandatory `company_id` to `leave_balances` and `leave_applications`. Composite Prisma/PostgreSQL FKs bind each row's company + employee and company + leave type to the same-company parent. Leave Applications additionally bind optional (`leave_type_id`, `policy_version_id`) to a version belonging to that exact Leave Type.
- Added additive migration `20270101050000_leave_balance_application_company_integrity.sql`. It backfills company_id from Employee, fails closed for orphan/cross-company Employee or Leave Type references and policy-version/leave-type mismatch, then enforces NOT NULL, indexes and five composite FKs. Operational migration manifest count is now 25.
- Updated Leave service dashboard/list/calendar/apply/approve/reject/cancel/correct/read/accrual/balance adjustment paths to include company_id. Updated Attendance comp-off accrual, Payroll leave deductions and Employee Exit/FnF leave balance reads. Existing employee/leave-type parent locks and policy snapshot checks remain.
- Updated PostgreSQL fixtures and tests for direct DB rejection of cross-company Employee/Leave Type links and cross-Leave-Type policy snapshots; retained same-company leave lifecycle, manual accrual, transactional rollback, dashboard isolation and attendance/FnF/Payroll controls. Updated migration inventory, Prisma relation inventory, compound reference manifest, 91-model matrix and migration idempotency CI step.
- Matrix: 50 direct / 32 inherited / 9 unlinked. Executable model scope manifest: 50 direct / 34 dependent / 1 keyed / 3 global-reference / 2 retained-shared / 1 root. Operational Prisma relation count 96. `leave_balances` and `leave_applications` remain NEEDS_RECHECK, not VERIFIED; `leave_policy_versions` remains inherited and NEEDS_RECHECK.
- Exact PR #35 code head `6a98e7a102a597aabae628f9f07e8f3f57fd1604`: all four automatic CI workflows passed — Backend Tests #5774, Frontend Build #2693, Tenant PostgreSQL Baseline Generation #1599, Tenant Migration PostgreSQL Integration #5115. This exact head includes Batch 228 schema, migration, service, fixtures, manifest and test changes.
- GAP-0002 remains OPEN / P0. RLS/runtime-role architecture remains unapproved. Only disposable CI PostgreSQL databases were used; no production/customer database migration, deployment or infrastructure action was performed.
- Continue GAP-0002 only. Re-scan remaining active scalar/reference paths before selecting the next correction; do not switch to GAP-0102.
