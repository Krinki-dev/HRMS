# Cycle 01 — Phase 44 Source Audit: Background Workers and Scheduler Lifecycle

**Date:** 2026-11-30  
**Branch:** `architecture/postgres-tenant-isolation`  
**Scope:** Automation queue lifecycle, standard backend startup, billing cron registration and backup scheduler registration.  
**Method:** Static source inspection only. No workers, cron jobs, services, tests, database, deployment or customer data were executed or changed.

## 1. Findings summary

| Area | Current source evidence | Disposition |
|---|---|---|
| Aadhaar/KYC automation queue | Module-local in-memory array; enqueue pushes task and invokes processQueue in the same process. startWorker only logs and returns. No persisted-queue poll/recovery path is present in the inspected queue. | **GAP-0061 strengthened (P1)** |
| Task persistence vs queue | API creates a database task row with status running, then enqueues in memory. A process restart can discard queued payloads while persisted rows remain in a non-terminal status. | GAP-0061 remains Open; crash/restart recovery and stale-task reconciliation required |
| Multi-instance behavior | activeWorkers and taskQueue are module-local process variables; concurrency limit is per process, not distributed across replicas. | Include global concurrency/claim/lease semantics in GAP-0061 design |
| Billing cron | Standard server calls startBillingCron. It registers daily renewal and overdue jobs at 00:05 and 01:00 with no explicit timezone option. | Registered in source; actual host timezone, deployment replicas and runtime execution are Not Verified |
| Backup cron | Standard server does not import or call backupService.scheduleAll. The function still uses an hourly minute-00 cron and compares backup_time, while the current Central model defines schedule_time and schedule. | **GAP-0076 / GAP-0077 revalidated** |

## 2. GAP-0061 strengthened — automation queue is process-local and has no startup recovery

### Reviewed source

- `backend/server.js`
- `backend/modules/automation/index.js`
- `backend/modules/automation/automation.routes.js`
- `backend/modules/automation/automation.queue.js`
- `backend/modules/automation/kyc/kyc.worker.js`
- `backend/package.json`

### Source observations

1. `automation.queue.js` holds `taskQueue` and `activeWorkers` in module-level memory.
2. `enqueue()` appends `{ taskId, payload }` to that array and immediately calls `processQueue()`.
3. `processQueue()` shifts the item from memory and runs the KYC worker. It does not claim/poll pending task rows from the database.
4. `startWorker()`, which `server.js` calls during startup, only logs the configured concurrency and returns. It does not restore persisted work or start a polling loop.
5. The HTTP route creates an `automation_tasks` row with status `running`, then sends the payload to the in-memory queue.
6. Worker progress and final status are written to the database, but no startup reconciliation for abandoned `running` / `captcha_required` / `otp_required` tasks was found in the inspected queue and startup path.
7. `activeWorkers` is local to each Node process. If the service has multiple replicas, `AADHAAR_MAX_CONCURRENT` is a per-process limit, not a global limit.

### Impact

A process restart or crash can lose queued payloads and leave database task records apparently running or awaiting input without an active worker. Multiple replicas do not share a single concurrency ceiling. This is a source-confirmed durability/recovery gap; no live restart, multi-replica behavior or orphaned production task was tested.

### Required design before implementation

- Use a durable queue or a database-backed claim/lease protocol; do not rely on process memory as the source of truth.
- Persist enough encrypted/authorized worker input to resume safely, without storing plaintext identity data or reusable credentials unnecessarily.
- Define explicit task states, lease owner/expiry, heartbeat, retry count, idempotency key and terminal-state rules.
- On startup, reconcile expired leases and stale running/input-waiting tasks; do not blindly replay a task that may have completed an external KYC action.
- Enforce a global concurrency limit across replicas and prevent duplicate claims.
- Define graceful shutdown: stop claiming new work, allow a bounded drain, release/expire leases safely, and close browser/Prisma resources.
- Add tests for process restart, duplicate enqueue, expired lease, worker crash, multiple workers, cancellation race and idempotent completion.
- Keep CAPTCHA/OTP user-interaction tasks resumable with an explicit expiry and ownership policy.

No queue technology or production worker activation is approved by this audit.

## 3. Billing cron — source registration present, deployment behavior unverified

### Evidence

- `backend/server.js` calls `startBillingCron()` after HTTP server listen.
- `backend/modules/platform/billing.cron.js` registers:
  - `5 0 * * *` for renewal invoice generation;
  - `0 1 * * *` for overdue invoice checks.
- The schedule calls do not specify a timezone option.
- The billing service has a duplicate-invoice skip path, but this source inspection does not establish behavior across multiple application replicas or actual deployment timezone.

### Disposition

The source registers billing cron jobs. Do not claim that they execute at a particular India-local time or that only one replica runs them. Verify the Railway deployment timezone, replica count, process lifecycle and duplicate-execution behavior when the correct workspace/project becomes accessible. Add explicit timezone and distributed single-run/lease semantics if required by the approved billing schedule.

No billing job was invoked and no invoice/payment record was touched.

## 4. Backup scheduler — GAP-0076 and GAP-0077 revalidated

- `server.js` has no import or call to `backupService.scheduleAll()`; it starts the automation queue and billing cron only.
- `backupService.scheduleAll()` still registers `0 * * * *`, so it only checks at minute 00.
- It compares `config.backup_time` to current `HH:mm`, while the current Central Prisma model exposes `schedule_time` and `schedule`.
- The scheduler is not activated by standard backend startup. External deployment scheduling and infrastructure-level backups remain Unknown / Not Verified.
- Do not wire or activate the existing scheduler until schedule contract, cadence, timezone, locking, idempotency, missed-run recovery, observability and restore tests are designed and verified.

## 5. Test and verification limits

- No tests were executed.
- No service, queue, worker, cron callback, browser or database was started.
- No Railway deployment, production DB, external provider, payment, credential or customer data was accessed.
- No application source changed; `main` remains untouched.

## 6. Reviewed source blob SHAs

| File | Blob SHA |
|---|---|
| `backend/server.js` | `681496f2a86b4ca6ed7d17eb5c91ecae6a63b06c` |
| `backend/modules/automation/index.js` | `3cbdc27fe387779101889f6b3aba75e271d08344` |
| `backend/modules/automation/automation.queue.js` | `9700bdc0027b995014f42166bcba923e47f2b5a1` |
| `backend/modules/automation/automation.routes.js` | `8a1d3599a6149e26edbaa358cab4d5363d87689d` |
| `backend/modules/automation/kyc/kyc.worker.js` | `26ae5280edba2de48cf520ff6c5832a842b8427b` |
| `backend/modules/platform/billing.cron.js` | `2797dae4022827410941898f72e351f8f8e0893d` |
| `backend/modules/platform/billing.service.js` | `27fcbcc38009a5f09a4d234094f8a8c47dc74bbb` |
| `backend/shared/utils/backupService.js` | `3f53798810aa5b38056027316009ceb0139beab2` |
| `backend/package.json` | `57063e701a437714076c565c58bc85e04d53aa57` |

## 7. Status

GAP-0061, GAP-0076 and GAP-0077 remain Open. HRMS-D-004 and the full source audit remain In Progress. Next: finish remaining model/query paths and inspect raw SQL, imports/exports, WebSockets and platform-admin operations before consolidating the implementation plan. No implementation begins until the audit and task-level plan verification are complete.
