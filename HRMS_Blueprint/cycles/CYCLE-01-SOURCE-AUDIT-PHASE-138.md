# Cycle 01 — Source Audit Phase 138: KYC automation task ownership and cancellation

- **Date:** 2026-12-03 (Asia/Kolkata)
- **Branch:** `architecture/postgres-tenant-isolation`
- **Mode:** Static source and route-handler review only
- **Protected branch:** `main` untouched
- **Application source/tests/schema/SQL:** unchanged

## Scope

Continue Phase 136's remaining task-status and KYC workflow ownership review. Inspect task listing/detail, CAPTCHA/OTP/review input submission, refresh and cancellation handlers in the active automation router.

## Evidence inspected

| Artifact | Blob SHA | Review |
|---|---|---|
| `backend/server.js` | `681496f2a86b4ca6ed7d17eb5c91ecae6a63b06c` | `/api/v1/automation` mount |
| `backend/modules/automation/index.js` | `3cbdc27fe387779101889f6b3aba75e271d08344` | Root automation router mounted before nested KYC router |
| `backend/modules/automation/automation.routes.js` | `8a1d3599a6149e26edbaa358cab4d5363d87689d` | Task status/input/cancel handlers |
| `backend/modules/automation/kyc/kyc.routes.js` | `9597a8b15c50ad807fbb6534b036690f4d7f3202` | Nested KYC implementation comparison |

## Finding

### GAP-0154 — P2 — KYC automation task cancellation omits tenant-company ownership authorization

**Evidence**

- The root automation router applies authentication with `router.use(auth)`.
- `GET /tasks` filters records by `req.user.companyId`; `GET /task/:taskId` also filters by both task ID and company ID.
- CAPTCHA, OTP, confirmation and refresh handlers first load the task with an ID + company predicate and check its expected status.
- In contrast, `POST /task/:taskId/cancel` directly calls `automation_tasks.update({ where: { id: req.params.taskId }, ... })` without first loading the task under the authenticated company, without a `company_id` predicate, and without a role/permission check.
- The handler does not verify that the task is in a cancellable state.

**Impact / confidence**

Any authenticated user who obtains or guesses another company's task ID can attempt to cancel that task through the shared operational database. The issue is an object-level authorization gap and cross-company workflow-disruption risk. Task IDs are identifiers, not authorization credentials. No cross-company request was executed; this is source-confirmed, not runtime-exploited.

**Required fix**

1. Load the task using both `id` and authenticated `company_id`; return the same not-found response for foreign and absent tasks.
2. Require the intended KYC/HR permission for cancellation, consistent with the policy chosen for other task-input operations.
3. Apply a conditional state transition so only active/cancellable statuses can transition to cancelled; use a company-scoped update predicate or transaction to avoid a read/update gap.
4. Add negative two-company tests proving Company A cannot cancel Company B's task, plus positive authorized cancellation and terminal-state/replay tests.
5. Reconcile cancellation semantics with worker polling and cancellation cleanup; cancellation must not leave browser/temp resources running.

**Acceptance**

- A Company A user cannot cancel a Company B task even with its valid task ID.
- A user without the required KYC/HR permission cannot cancel a task in their own company.
- Authorized cancellation succeeds only from explicitly permitted states.
- Repeated cancellation and cancellation after completion/failure do not rewrite terminal state.
- Tests prove the worker observes cancellation and releases browser/temp resources.
- The update is tenant/company scoped at the database write boundary.

## Existing findings reinforced

- **Duplicate adjudication (Module 00 reconciliation, 2026-12-03): GAP-0154 is a narrower re-discovery of existing GAP-0089, not a separate root cause.** Both concern KYC automation task cancellation by task ID without company/actor ownership predicates. Preserve GAP-0154 as a historical alias; one remediation task remains under GAP-0089 (P1). This later reconciliation supersedes the original provisional assignment of an independent GAP-0154.

- **GAP-0152:** the root automation router is mounted before the nested KYC router; this phase reviewed the root router as the active task-handler implementation.
- **GAP-0088 / GAP-0113:** task confidentiality and worker datasource propagation remain separate controls; no new root cause was assigned.
- **GAP-0150:** public GST task ownership/status weaknesses are a separate router/task-store boundary; this phase concerns the authenticated tenant KYC automation task table.

## Negative checks / scope limits

- No authenticated HTTP request or cross-company task cancellation was executed.
- No task, CAPTCHA, OTP, KYC, GST or browser workflow was started or modified.
- No database/customer data was accessed; no tests were executed.
- No application source, test, Prisma schema, SQL, database, deployment, payment or credential was changed. Documentation only; `copyAllowed=false`.

## Next bounded action

Continue the remaining import/parser, redirect/callback and externally configured URL consumer inventory. Keep Phase 138's cancellation remediation separate from the public GST automation findings and the KYC signature/route-consolidation work.


## Final reconciliation disposition

GAP-0154 remains in the historical phase record for traceability but is mapped to canonical GAP-0089 in `41_CONSOLIDATED_MASTER_GAP_REGISTER.md` and `39_GAP_STATUS_MATRIX_DRAFT.md`. Its P2 observation is a narrower subset of the existing P1 task-cancellation authorization defect. Do not count GAP-0154 as a second active root cause or create a separate implementation item. No source code or runtime behavior was changed by this documentation adjudication.
