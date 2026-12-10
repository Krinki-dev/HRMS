# Cycle 01 — Phase 66 source audit: Central payment inbox, audit writers and raw SQL write paths

**Date:** 2026-11-30  
**Repository:** Krinki-dev/HRMS  
**Branch:** architecture/postgres-tenant-isolation  
**Starting HEAD:** dbfc32f73f6f5af3857ccdcf603a350c541b086c  
**Scope:** Working-branch recursive tree enumeration and targeted source trace of audit_logs, billing_events, payment_webhook_events, Central RLS wrappers and selected raw SQL write paths. Documentation-only.

## 1. Executive result

- Verified the working branch was identical to the Phase 65 final commit before this batch.
- Enumerated the full repository tree at the exact starting commit: 526 blobs, recursive tree not truncated. Backend source, migrations, schemas and tests were reviewed as a branch-specific inventory, not inferred from default-branch code search.
- Reconfirmed the active operational audit writer inventory: Employees, Employee Update Requests, Attendance, Leave, root Automation/KYC and nested KYC. Audit Logs and Dashboard paths are readers. The generic audit helper remains dormant in inspected caller context.
- Confirmed Central billing_events still has one application writer (billingLogger) and two observed invalid-signature Razorpay call sites. Billing cron and payment webhook inbox do not write billing_events. Event taxonomy remains an owner decision; no new gap ID assigned.
- Confirmed payment_webhook_events has one active writer path: payment.controller.handleWebhook. The inbox operations use withPlatformAdminRLS; tenant settlement uses withTenantRLS and atomic payment-order/invoice state transitions.
- Reviewed selected Central raw SQL writers in platform.service, plans.service and admin.routes. They are executed inside withPlatformAdminRLS transactions; tenant workspace seed writes are separately transaction-scoped on the resolved tenant client.
- No new numbered risk assigned. Existing GAP-0110, GAP-0112 and GAP-0113 remain open.
- No tests executed. Existing webhook tests cover raw-body signature verification and selected payment validation contracts, but not full inbox/idempotency/RLS/concurrent-delivery behavior.

## 2. Branch-tree inventory method

- Starting commit: dbfc32f73f6f5af3857ccdcf603a350c541b086c.
- Resolved its Git tree and recursively enumerated 526 blobs; GitHub reported truncated=false.
- Direct source fetches were made using the working branch for each cited source path.
- GitHub code search is default-branch indexed and was used only as a discovery aid, never as proof of working-branch completeness.
- This phase certifies the listed writer families and selected raw SQL paths; it does not claim a formal proof that every arbitrary dynamic SQL statement across all 526 blobs has been semantically classified.

## 3. Operational audit_logs writer inventory

| Source | Observed behavior | Disposition |
|---|---|---|
| backend/modules/employees/employees.service.js | writeAuditLog uses db.audit_logs.create with company/user/module/action/record and old/new values | Active writer; schema contract aligned in Phase 63 |
| backend/modules/employees/employees.update-request.js | update-request workflow writes audit_logs with company/requester/action/record and JSON values | Active writer; reviewer identity is represented in mutable workflow state, not a separate append-only reviewer event |
| backend/modules/attendance/attendance.service.js | bulk attendance audit writer | Active writer; GAP-0112 remains because payload uses nonexistent Prisma meta field |
| backend/modules/leave/leave.service.js | manual accrual audit writer | Active writer; GAP-0112 remains because payload uses nonexistent Prisma meta field |
| backend/modules/automation/automation.routes.js | root Automation/KYC audit helper | Active writer; company and actor supplied; selected-key scrubber present |
| backend/modules/automation/kyc/kyc.routes.js | nested KYC audit helper | Active writer; company and actor supplied; redaction helper differs from root helper |
| backend/shared/utils/auditLog.js | generic legacy helper uses obsolete shape | No active caller established; keep dormant, do not reactivate without redesign |
| backend/modules/audit/audit.routes.js | list/count/export/detail | Reader only; GAP-0108 list/count company filter remains open |
| backend/modules/dashboard/dashboard.routes.js | activity feed reads audit_logs | Reader only |

No raw SQL INSERT into audit_logs was found in the reviewed active writer paths. This is not a claim that all dynamic SQL across the entire repository was exhaustively proven absent.

## 4. Central billing_events

- Sole observed application writer remains backend/shared/services/billingLogger.js::log.
- The two observed call sites remain invalid Razorpay signature handlers in payment.controller.js: invoice verification and subscription verification.
- The wrapper writes through withPlatformAdminRLS and sanitizes metadata. GAP-0110 remains because those call sites resolve the Central tenant ID but do not pass it through logInvalidSignature.
- No billing_events write was found in billing.cron.js, billing.service.js or handleWebhook. The webhook uses the separate payment_webhook_events inbox.
- The current logger/event stream therefore records rejected-signature security events only in observed source. Whether it should remain a security stream or cover successful payments, invoices, renewals, subscription activation and plan changes is an owner-approved event-taxonomy decision, not a newly assigned defect.
- billing_events remains platform-admin RLS protected for platform writes and tenant-scoped for reads when tenant_id is present; null-tenant records are platform-only under the reviewed policy.

## 5. Central payment_webhook_events inbox

### 5.1 Active writer and RLS

- Only active writer path identified: backend/modules/platform/payment.controller.js::handleWebhook, mounted at POST /api/v1/platform/subscribe/razorpay-webhook by subscription.routes.js.
- server.js captures raw request bytes for that exact webhook URL prefix; handler verifies HMAC against rawBody before parsing or writing.
- Inbox reads, creates, updates and failure updates are all wrapped in withPlatformAdminRLS.
- central.prisma defines a unique composite key on (gateway, gateway_event_id); the Central RLS completion migration enables RLS and permits this table only under platform-admin context.
- No tenant-facing direct inbox read/write route was identified.

### 5.2 Idempotency and settlement controls

- Requires a string event ID, verifies raw-body signature, parses JSON and requires an event type.
- Stores SHA-256 of exact raw bytes; an existing event ID with a different payload hash is rejected.
- Handles a concurrent unique-key insert race by catching Prisma P2002 and re-reading the inbox row.
- Already processed/ignored events return a duplicate acknowledgement.
- Unknown event types and incomplete/non-captured payment entities are marked ignored; payment.failed is marked processed without terminally failing the payment order, allowing later captured attempts.
- Captured payment is matched to a server-created payment order. Settlement is delegated to invoice or subscription verification based on the stored order purpose.
- Invoice settlement updates invoice status conditionally and captures the payment order in one tenant-RLS transaction; subscription settlement claims a created order with updateMany and performs entitlement/invoice writes in a platform-admin transaction with tenant context set in the same transaction.
- A failed settlement is recorded as failed and returns HTTP 500 so provider retry can occur. A subsequent retry rechecks the current order state.

### 5.3 Test coverage limits

- backend/test/razorpay-payment-verification.test.js tests exact raw-body HMAC behavior, ordinary payment signature/invoice matching and rejection of client mock mode.
- backend/test/subscription-payment-verification.test.js tests stored subscription snapshot comparison.
- No focused end-to-end test for handleWebhook inbox create/read/update lifecycle, duplicate delivery, changed payload under same event ID, P2002 race, concurrent duplicate deliveries, RLS enforcement or tenant-bound settlement was found in the inspected test tree.
- Record these as required acceptance tests in the implementation roadmap; no new gap ID assigned solely for missing test coverage.

## 6. Selected raw SQL write paths and scope wrappers

- backend/modules/platform/platform.service.js registration flow performs Central tenant, central_user_index and tenant_pricing_configs inserts/updates inside a withPlatformAdminRLS transaction. Tenant operational company/role/user seed writes run inside a separate tenant Prisma transaction using the resolved target DB URL. Provisioning activation and lease-checked Central updates also use withPlatformAdminRLS.
- backend/modules/platform/plans.service.js raw SQL writes to platform_settings and tenant_pricing_configs are wrapped in withPlatformAdminRLS.
- backend/modules/platform/admin.routes.js defines queryRaw/queryRawUnsafe/executeRaw helper wrappers that execute inside withPlatformAdminRLS. The migration-preview write to tenant_migration_jobs is explicitly wrapped and records requested_by_email only; stable actor UUID remains an owner decision from Phase 63.
- backend/modules/platform/payment.controller.js uses withPlatformAdminRLS for global inbox/order lookup and withTenantRLS for tenant invoice/payment-order reads and invoice settlement. Subscription activation uses a platform-admin transaction with app.current_tenant set inside that same transaction.
- No bare standalone set_config/SET LOCAL is used in the inspected payment and selected raw SQL write paths; the shared RLS helpers correctly set the variable and execute the protected query inside the same transaction.
- The older tenantSession middleware remains a documented no-op; central RLS operations must continue using the explicit transaction helpers.

## 7. Existing risk disposition

| Existing ID | Phase 66 result |
|---|---|
| GAP-0108 P1 | Remains open: Audit Logs list/count scope defect; reader-only routes confirmed |
| GAP-0110 P2 | Remains open: invalid-signature billing logger omits known tenantId; billing lifecycle taxonomy is owner decision |
| GAP-0112 P2 | Remains open: Attendance/Leave audit payload mismatch |
| GAP-0113 P1 | Remains open: KYC worker may use a fallback datasource rather than resolved tenant datasource |
| GAP-0095 / GAP-0100 / GAP-0099 | No change; platform authorization issues remain open |

No new gap ID assigned.

## 8. Verification and safety

- Branch tree enumeration: 526 blobs, not truncated.
- Source files and schemas were fetched from the exact working branch.
- No tests or CI were run. Existing test files were inspected only.
- No runtime requests, DB queries, SQL execution, migrations, backup/restore, deployment, payments, provider transactions, credential changes or destructive operations occurred.
- No application source or test files changed; documentation only.
- main untouched.
- Next batch: finish the route/company authorization matrix, complete the expected-reference ledger and trace remaining migration/reference boundaries. Then consolidate and independently verify the final implementation roadmap. Application implementation remains blocked until audit and roadmap verification are complete.
