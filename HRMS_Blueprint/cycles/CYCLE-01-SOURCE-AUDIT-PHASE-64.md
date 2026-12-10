# Cycle 01 — Phase 64 source audit: background workers, billing schedulers and KYC task exposure

**Date:** 2026-11-30  
**Repository:** `Krinki-dev/HRMS`  
**Branch:** `architecture/postgres-tenant-isolation`  
**Starting HEAD:** `7cc91f07c03c83ad95741c12b6fefa4c02613b82`  
**Scope:** Branch-specific backend tree enumeration; trace standard-server worker/scheduler startup, KYC task persistence and output, Central billing cron writes, and revalidate existing automation/operations risks. Documentation-only.

## 1. Executive result

- Enumerated backend module, shared, scripts, middleware and test trees on the working branch, then fetched the active worker, queue, scheduler, service, route and schema files directly from that branch.
- Confirmed the standard server starts exactly the in-process Automation queue and the Billing cron hooks inspected in this phase. No separate persistent queue runner or backup scheduler is started by `server.js`.
- Revalidated **GAP-0061 P1**: KYC work is queued in a process-local array; persisted task rows are not reclaimed after restart, and the concurrency cap is per process.
- Strengthened **GAP-0088 P1**: the mounted task list/detail endpoints are authentication-only and company-scoped, not HR/permission/creator-scoped. The task formatter returns `result_data` for all task states; the worker persists a pre-confirmation KYC review object containing UID, name, date of birth, contact fragments, address fields, photo data and share code. This is a concrete sensitive-output minimization concern already covered by GAP-0088; no duplicate ID assigned.
- Revalidated **GAP-0089 P1**: task cancellation updates by task ID only, without a company or actor predicate.
- Billing cron creates manual renewal invoices idempotently with `createMany(skipDuplicates: true)` and performs overdue suspension under Central platform-admin RLS. It does not call `billingLogger` or emit `billing_events`; this does not change the Phase 63 event-taxonomy owner decision.
- Identified a configuration-dependent tenant DB fallback difference between the two KYC start routes. The root route may fall back to `DEV_TENANT_DATABASE_URL`; the nested route may fall back to `DATABASE_URL` or `DEV_TENANT_DATABASE_URL`. If the queue receives no URL, it passes a null DB helper and the worker constructs a default PrismaClient. The effective deployment datasource and resolver behavior must be traced before assigning a new finding; treat this as a fail-closed review item, not a proven cross-tenant incident.
- No new numbered gap assigned. No application code or tests changed; no tests executed.

## 2. Branch-tree scope and limitations

- Recursive branch tree for `backend/modules`: 86 file entries.
- Recursive branch tree for `backend/shared`: 78 file entries (including generated-client files; generated artifacts excluded from source conclusions).
- Also enumerated `backend/scripts`, `backend/middleware` and `backend/test` trees.
- Direct branch fetches were used for all source files cited below. GitHub code search remains default-branch indexed and was not treated as proof of working-branch completeness.
- This is a targeted worker/scheduler and Automation/KYC pass, not yet a complete scan of every JS/TS/SQL write path in the repository. Do not certify repository-wide writer completeness from this phase.

## 3. Background worker and queue

### 3.1 Startup and reachability

- `backend/server.js::startServer` calls `startWorker()` from `modules/automation/automation.queue` and `startBillingCron()` from `modules/platform/billing.cron`.
- `backend/modules/automation/index.js` mounts the root `automation.routes.js` router at `/api/v1/automation` and the nested KYC router at `/api/v1/automation/kyc`.
- The root Automation router is therefore active; its task list/detail/input/cancel endpoints are not dormant helpers.

### 3.2 KYC queue and task persistence

- `automation.queue.js` stores queued work in module-local `taskQueue = []`; `enqueue()` pushes to the array and immediately calls `processQueue()`.
- `startWorker()` only logs the concurrency setting and returns. It does not query persisted task rows, reclaim stale tasks, establish a lease, or recover work after process restart.
- `MAX_CONCURRENT` is a process-local counter. Multiple server replicas therefore have independent limits and independent queues.
- Worker state updates and step logs write to tenant operational `automation_tasks` and `automation_logs`; `automation_logs` are workflow telemetry, not append-only security audit events.
- `saveScreenshot()` is supplied in the helper object and writes `automation_screenshots`, but the inspected worker does not destructure or call it. No active screenshot writer was established in this worker path.
- These observations confirm the existing **GAP-0061**. Required design remains durable job claims/leases, retry/idempotency, stale-task recovery, global concurrency, graceful shutdown and safe handling of in-flight CAPTCHA/OTP/review steps.

### 3.3 Tenant datasource fallback requiring further review

- Root `automation.routes.js::start-otp` chooses `req.db._datasources?.db?.url || process.env.DEV_TENANT_DATABASE_URL`.
- Nested `kyc.routes.js::start-otp` chooses `req.db?._datasources?.db?.url || process.env.DATABASE_URL || process.env.DEV_TENANT_DATABASE_URL` and rejects only when all are absent.
- `automation.queue.js` constructs a tenant Prisma client only when a URL exists. If absent, it passes `db: null` to the worker; `kyc.worker.js` then constructs a default `new PrismaClient()`.
- The root and nested paths thus have different fallback contracts, and the default Prisma datasource may not be the same database/schema that created the task. The exact deployment environment and `req.db` resolver contract were not runtime-verified. Do not assume a cross-tenant data event occurred; trace resolver/configuration and make tenant context fail closed before implementation.

## 4. KYC task authorization and sensitive payload

- Root Automation router applies authentication globally, but `GET /tasks`, `GET /task/:taskId`, CAPTCHA/OTP submission, confirmation and refresh routes do not add HR-role, module-permission or task-creator checks.
- List/detail queries filter by `company_id`, which is a positive company boundary, but do not restrict access within that company.
- `fmtTask()` returns `resultData` whenever `result_data` exists, even when `full=false`; list responses therefore include persisted result payloads. Detail responses additionally return `captchaImage`.
- `kyc.worker.js` writes `review_required` with `JSON.stringify(reviewData)`. The parsed object includes UID/reference identifiers, name, date of birth, gender, contact fragments, address components, photo base64/data URL and the share code. The final completed result also includes name and photo data.
- The worker's `pollForInput` clears CAPTCHA/OTP input after reading it, which is a positive short-lived-input behavior; it does not clear or minimize the persisted `result_data` after the review/complete transition.
- **GAP-0088 P1 is strengthened, not duplicated:** authorization within a company and sensitive response minimization must be addressed together. Acceptance tests should prove non-HR/non-owner denial, safe field allowlisting for list/detail, no raw UID/contact/address/photo/share-code leakage, and appropriate retention/cleanup.
- **GAP-0089 P1 remains Open:** `POST /task/:taskId/cancel` calls `automation_tasks.update({ where: { id: taskId } })` without company or actor predicate. Confirm the task belongs to the caller's company and that caller is authorized before mutation; add cross-company negative tests.

## 5. Billing scheduler and Central write paths

- `billing.cron.js` registers two daily schedules: renewal invoice generation at 00:05 and overdue checks at 01:00. No explicit timezone is supplied; deployment timezone and replica count remain unverified.
- `billing.service.js::generateMonthlyInvoices` selects active, non-deleted paid tenants whose prepaid expiry has passed, calculates a manual renewal, and creates Central invoices with `skipDuplicates: true`. It sends an invoice notification only when a new invoice row is inserted.
- Legacy auto-renewal metadata is explicitly ignored; the generated invoice breakdown records manual renewal and no automatic payment attempt. This aligns with the owner-approved manual-renewal policy.
- `checkOverdueInvoices` reads unpaid overdue invoices and suspends active tenants through `withPlatformAdminRLS`; repeated calls are guarded by the active-tenant predicate. The cron/service logs operational outcomes.
- Neither billing cron nor the inspected billing service calls `billingLogger`. Razorpay webhook processing separately writes the idempotent `payment_webhook_events` inbox; this is distinct from `billing_events`.
- No new billing gap assigned. Reconfirm **GAP-0110** tenant attribution for invalid-signature events and retain the Phase 63 owner decision on whether `billing_events` is security-only or a complete lifecycle stream.
- The standard server does not start `backupService.scheduleAll()`; this is already covered by **GAP-0076**. External scheduler/infrastructure backup remains unverified.

## 6. Existing risk disposition

| Existing ID | Phase 64 result |
|---|---|
| GAP-0061 P1 | Revalidated: process-local queue, no persisted task recovery, per-process concurrency. |
| GAP-0088 P1 | Strengthened: list/detail output includes sensitive persisted KYC result payload; auth/company scope is insufficient within a workspace. |
| GAP-0089 P1 | Revalidated: cancellation mutation is ID-only and lacks company/actor predicate. |
| GAP-0076 P1 | Revalidated: backup scheduler is not started by standard server; external scheduler remains Unknown. |
| GAP-0110 P2 | No change: billing logger call-site tenant attribution remains open; lifecycle taxonomy is owner decision. |
| GAP-0112 P2 | No change: Attendance/Leave Prisma audit payload mismatch remains open. |

No new gap ID assigned in this phase.

## 7. Verification and safety

- Source-only review against the working branch; direct file fetches and branch tree enumeration performed.
- No tests executed, no CI run was triggered, and no runtime request or deployment was performed.
- No application code/test changes, DB query, SQL/DDL, migration, backup/restore, payment, provider transaction, credential change or destructive operation.
- `main` untouched.
- Phase 64 is a documentation-only checkpoint. Full authorization route matrix, all direct Prisma/raw SQL audit/billing write paths, expected-reference ledger, complete source audit and final implementation roadmap remain In Progress.
- Next batch: trace the KYC datasource fallback through tenant middleware/resolver and deployment configuration; continue branch-specific caller inventory for direct `audit_logs`, `billing_events`, `payment_webhook_events` and raw SQL writes; then close remaining route/company authorization matrix items. No application implementation until the audit and roadmap are independently verified.
