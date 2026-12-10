# Cycle 01 — Phase 96: P1 payment webhook and backup scheduler/provider revalidation

**Date:** 2026-12-01  
**Repository:** Krinki-dev/HRMS  
**Branch:** architecture/postgres-tenant-isolation  
**Scope:** Static source/schema/test inventory for payment event idempotency and backup provider/scheduler integration. No tests or provider calls.

## 1. Executive result

Phase 96 re-fetched Razorpay settlement/webhook code, Central payment schema, backup service, server startup and backup configuration schema. Four P1 findings were refined: GAP-0008, GAP-0074, GAP-0076 and GAP-0077.

No new canonical finding was created and no finding was closed. Payment webhook handling is materially stronger than the earlier generic risk description: Razorpay has a persisted event inbox, unique provider event identity, payload hash and conditional settlement. Backup integration remains incomplete: OneDrive uses app-only authentication with /me Graph endpoints, the scheduler is not started by standard server bootstrap, and its time field does not match the Central Prisma model.

## 2. GAP-0008 — Payment webhook idempotency and settlement

Current Razorpay source:
- verifies webhook HMAC against raw request body and requires provider event ID;
- persists an event row with unique (gateway, gateway_event_id) and SHA-256 payload hash;
- rejects a reused event ID with different payload;
- records received/processed/ignored/failed state;
- finds only server-created payment orders;
- fetches gateway order/payment and checks captured status, amount, currency and tenant/purpose notes for subscription activation;
- invoice settlement uses a conditional unpaid→paid update inside a transaction, while subscription settlement conditionally claims the created order and activates entitlements/invoice in a transaction;
- duplicate captured order/payment is recognized.

PhonePe webhook currently acknowledges without changing payment state; JioPay and payout callbacks are explicitly disabled with HTTP 503. This is safer than accepting unverified callbacks, but provider support is not complete.

**Residual risk:** helper-level tests exist: razorpay-payment-verification.test.js verifies signature/raw-body and captured-payment matching, while subscription-payment-verification.test.js checks stored subscription selection snapshots. No end-to-end event-inbox/settlement integration test was found. Event inbox status claiming is not an atomic processing lease; concurrent delivery must be tested against downstream conditional order/invoice settlement and event-state transitions. Out-of-order event behavior and retry after partial failure are also not demonstrated by test evidence.

**Disposition:** Partially addressed. Add disposable PostgreSQL webhook tests for duplicate/concurrent delivery, payload mismatch, out-of-order captured/failed events, amount/currency/tenant mismatch, partial retry and invoice/subscription invariants. No live payment was performed.

## 3. GAP-0074 — OneDrive app-only Graph API path

The OneDrive helper obtains a token using OAuth client_credentials and Graph .default scope, then uploads, lists and deletes through /me/drive paths. App-only tokens do not represent a signed-in user, so /me is not an appropriate app-only drive resource path. No OneDrive integration test was found.

**Acceptance:** use a supported app-only /users/{id|UPN}/drive or /sites/{siteId}/drive resource with least-privilege application permissions, or intentionally implement delegated authorization. Add mocked and disposable integration tests without touching customer drives.

## 4. GAP-0076 — Backup scheduler activation and ownership

backupService.scheduleAll exists, but standard server startup starts the automation worker and billing cron only; it does not invoke the backup scheduler. No external scheduler contract was found in the reviewed server bootstrap.

The scheduler reads Central backup_config rows and passes config.company_id to runBackup as the Central tenant identifier. The mapping is consistent with the Central schema field naming, but the deployment scheduler owner, replica coordination and monitoring are not established.

**Acceptance:** choose one scheduler owner, define leader/replica and retry semantics, monitor missed/failed jobs, and prove tenant-safe backup target mapping. Add deterministic tests for activation and duplicate suppression.

## 5. GAP-0077 — Backup schedule field and cadence

The scheduler ticks hourly and compares config.backup_time with the current HH:MM value. The current Central Prisma backup_config model declares schedule and schedule_time, not backup_time. The code also does not implement daily/weekly frequency semantics from the schedule field, and no timezone/DST or missed-window tests were found.

**Acceptance:** align field names and implement explicit daily/weekly cadence, timezone/DST, missed tick and retry semantics. Keep separate from GAP-0076 scheduler activation.

## 6. Test evidence and limitations

The current backend test README documents disposable PostgreSQL tests for Central RLS/auth, Payroll and Compliance. No dedicated payment webhook or backup scheduler/provider integration test was found in the current test inventory. Source and schema were inspected only; no tests were run.

## 7. Safety

No application source, test, Prisma schema, SQL or migration file was changed. No tests, server boot, HTTP request, database/catalog query, SQL execution, migration, backup/restore, cloud-provider API call, payment, credential access or destructive operation occurred. Only audit documentation was updated. main remains untouched; copyAllowed=false.

**Phase 96 conclusion:** Razorpay settlement controls are partially implemented but await adversarial integration evidence; OneDrive and scheduled backup execution remain unverified/open. Full audit and release readiness remain In Progress.
