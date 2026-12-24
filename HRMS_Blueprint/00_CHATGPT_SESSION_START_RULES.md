# HRMS ChatGPT Session Start Rules

**Purpose:** This file is the operating contract for every ChatGPT session that changes the HRMS repository. Read it before inspecting, planning, editing, or committing HRMS work.

**Canonical repository:** `Krinki-dev/HRMS`  
**Only working branch:** `fix/gap-batch-0094-0112-2026-12-21`  
**Only active pull request:** [PR #33](https://github.com/Krinki-dev/HRMS/pull/33)  
**Canonical GAP register:** `HRMS_Blueprint/41_CONSOLIDATED_MASTER_GAP_REGISTER.md`

## 1. Mandatory start-of-session loading

At the beginning of **every new HRMS chat/session**, before doing any project work:

1. Open and read this entire file: `HRMS_Blueprint/00_CHATGPT_SESSION_START_RULES.md`.
2. Open and read the current canonical GAP register: `HRMS_Blueprint/41_CONSOLIDATED_MASTER_GAP_REGISTER.md`, including its latest status/ledger and any continuation notes.
3. Inspect the current state of the one allowed branch and PR #33 (head SHA, open/closed state, latest commits, and changed files).
4. Read the latest batch/continuation notes and relevant source files before editing.
5. State the current position briefly: active batch, latest commit, GAPs already covered, and next recorded GAPs to address.
6. If this file or the canonical register cannot be accessed, **stop and ask for access/the file**. Do not invent project state and do not ask the user to repeat rules already written here.

Do not rely on a partial chat transcript, an old summary, or memory instead of refreshing these repository documents. Memory is a reminder to load the source documents; this file and the master register are the project source of truth.

## 2. Testing and fixture-edit permissions — narrowly scoped owner override (2026-12-23)

The owner originally prohibited all test execution and test-file edits. On 2026-12-23, the owner gave a narrow explicit override for the current P3 failure-clearance task: correct the test fixtures/contracts that are necessary to clear those recorded failing checks, then perform the specifically authorized static 88-model inventory test after the P3 failures are cleared.

- This override is **not** general permission to run the full suite, E2E/browser/smoke tests, migrations, production checks, or arbitrary CI workflows.
- Do not manually dispatch/rerun workflows unless the owner separately authorizes that action. A push may trigger configured automation automatically; distinguish automatic CI evidence from tests personally run in this session.
- The static 88-model inventory test is limited to schema/manifest/matrix parity; it is not tenant-isolation proof and cannot promote any model to VERIFIED.
- Test-fixture edits must remain limited to reproducing/correcting the explicitly authorized P3 failures. Do not add unrelated tests or fixtures.
- All other tests remain prohibited unless the owner explicitly authorizes them.

**Status language:** distinguish `Code changed`, `fixture changed`, `static inventory test run`, and `automatic CI result`. Never mark a model VERIFIED or a GAP closed solely because a static inventory assertion or aggregate CI passes.

## 3. Work only through the already-recorded GAPs first

- The first priority is to cover **all GAPs already recorded** in the canonical master GAP register.
- Do not start unrelated enhancements, new feature ideas, refactors, or newly discovered scope while recorded GAPs remain unaddressed, unless a recorded GAP requires that dependency or the owner explicitly reprioritizes.
- Work in batches of approximately **8–10 recorded GAPs**. Review each candidate against current source before changing it; avoid duplicate fixes where the code already addresses the issue.
- A GAP may be marked code-fixed only when the relevant source change has actually been committed. Keep it separate from verified/closed status.
- Where evidence is insufficient or a change would be unsafe/speculative, record the blocker and the precise evidence/decision needed. Do not invent a fix just to close a GAP.
- Preserve a running ledger with canonical total, code-fixed, open/not-started, blocked/needs decision, and any separately verified status. Since testing is prohibited, do not move a GAP to verified/closed on the basis of unrun tests.
- Update the master GAP register and PR #33 description/notes after each completed batch, including what changed, what remains open, and the no-test status.

## 4. Git and pull-request boundaries

- Use **only** branch `fix/gap-batch-0094-0112-2026-12-21` and the existing PR #33.
- Never create another branch or PR for this work.
- Never commit to, push to, or otherwise modify `main`.
- Never merge PR #33. Merge requires the owner's explicit instruction.
- Before updating a file, fetch its latest branch content and current blob SHA. Do not overwrite from stale copies.
- Keep commits focused and descriptive. Do not amend/rewrite history unless explicitly authorized.
- If the expected branch or PR is missing/renamed/closed, stop and report; do not silently create a replacement.

## 5. Change scope and safety

- Make source-code/configuration/documentation changes only when directly needed to address recorded GAPs. Do not modify test files.
- No production database access or data changes, schema changes, migrations, seed operations, deployment, infrastructure changes, billing/payment operations, or destructive/customer-data actions without explicit owner authorization.
- Do not enable dormant or hard-disabled functionality merely because code appears incomplete. Respect security, privacy, consent, compliance, and release gates.
- Prefer minimal, targeted, auditable changes. Preserve tenant isolation, authorization checks, fail-closed behavior, and privacy boundaries.
- Do not expose, copy, or commit credentials, tokens, secrets, or personal/customer data.
- If a GAP requires product policy, legal/compliance interpretation, external trust anchors, live database evidence, or an owner decision, document the dependency and leave it blocked rather than guessing.

## 6. Communication and continuity

- The owner is not a programmer and should not have to repeat standing instructions. Explain technical outcomes in clear Hindi unless the owner switches language.
- Do actual repository work when asked to continue; avoid empty progress messages.
- Give concise, evidence-based updates after meaningful batches. Distinguish clearly between: inspected, code changed, committed, automatically triggered by platform, and verified (only if the owner later changes the no-test rule and authorizes verification).
- Never claim work is complete when only some files/GAPs were reviewed.
- Never ask the owner to repeat known branch, PR, batch-size, testing, or safety constraints.
- If the owner corrects a process mistake, acknowledge it, reverse unauthorized changes where safe, and update this document/memory so it is not repeated.

## 7. Current baseline at document creation

- Work is on the one allowed side branch and PR #33; `main` must remain untouched.
- Batch 30 included GAP-0085 notification audience authorization hardening and a master-register update.
- The owner has clarified that test execution and test-file edits are prohibited. Earlier automatic workflow output is historical feedback only; it does not authorize further testing.
- The next session must refresh the latest branch/PR/register state and continue with the remaining recorded GAPs, not restart the project or ask the owner to restate the rules.

---

**Instruction to the assistant:** Read this file and the canonical GAP register at the start of every HRMS session. Follow the restrictions above as hard constraints, not optional preferences.


## 8. Owner-approved duplicate-file audit exception (2026-12-24)

The owner explicitly authorized a separate branch and pull request for the duplicate-file cleanup batch. This is a one-task exception to Section 4's prior single-branch/PR restriction; it does not authorize changes to `main`, merging the new PR, unrelated GAP implementation, test execution, generated Prisma client edits, database/schema/migration work, or deployment. PR #33 is already merged and cannot be reopened. Continue using the new audit PR for this duplicate-file disposition only; do not merge without owner approval.
