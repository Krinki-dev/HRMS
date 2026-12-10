# Cycle 01 — Phase 63 source audit: writer coverage, billing event taxonomy and route authorization

**Date:** 2026-11-30  
**Repository:** `Krinki-dev/HRMS`  
**Branch:** `architecture/postgres-tenant-isolation`  
**Starting HEAD:** `21e63f04a83dc7d73623486765b7f7f93a2b19ef`  
**Scope:** Continue branch-specific audit-writer inventory; trace mounted KYC audit implementations, Central billing-event producers and actor attribution; complete the platform route/guard inventory for known target-tenant boundaries. Documentation-only.

## 1. Executive result

- Confirmed the active operational audit-writer set and mounted route relationships for employee, employee-update-request, attendance, leave and both KYC route trees. The legacy generic helper has no active caller established by the inspected code-search/caller context and remains dormant/unsafe to reactivate.
- Confirmed both KYC routers are mounted: `backend/modules/automation/index.js` mounts root `automation.routes.js` and nested `kyc/kyc.routes.js`; `backend/server.js` mounts the automation index. Their audit helpers differ: the root helper scrubs selected sensitive keys; nested KYC helper serializes metadata directly. Current inspected call sites pass KYC IDs, method/mode/task IDs, employee IDs and an Aadhaar hash, not raw Aadhaar or OTP values. No new privacy gap assigned from those specific call arguments.
- Confirmed Central `billing_events` has a single application writer, `billingLogger.log`. The only current application call sites found are the two Razorpay invalid-signature calls in `payment.controller.js`; both use the convenience wrapper which drops the already-resolved tenant ID. No successful payment, webhook-capture, subscription activation/renewal, invoice or plan-change event producer was found calling `billingLogger.log` in the inspected branch source. This is a coverage-contract candidate, not a new numbered gap until expected event taxonomy is owner-approved.
- Confirmed Central `billing_events` schema has tenant ID but no actor principal ID/type; `tenant_migration_jobs` records requester email only. The actor identity/retention contract remains unresolved and no schema changes are proposed.
- Confirmed mounted route map and revalidated known platform authorization issues: GAP-0095, GAP-0100 and GAP-0099. Revalidated GAP-0108, GAP-0110 and GAP-0112. No duplicate gap IDs assigned.
- The writer inventory is more complete but still not certified repository-wide; GitHub code search is default-branch indexed, while all source evidence in this report was re-fetched by path from the working branch. No tests executed.

## 2. Operational audit-writer inventory — mounted and dormant paths

### 2.1 Mounted operational writers

| Path / writer | Mount / reachability | Attribution and payload | Audit result |
|---|---|---|---|
| `employees.service.js::writeAuditLog` | Employee service; call sites previously traced | `company_id`, `user_id`, module/action/record, old/new values, IP | Schema-aligned fields; helper catches and logs failures. |
| `employees.update-request.js` | Employee update request controller/service path | `company_id`, requester `user_id`, action/record and JSON values | Schema-aligned create/update; decision actor is embedded in decision payload while original row actor remains requester. Mutable workflow row, not append-only reviewer event. |
| `attendance.service.js` | Attendance bulk-mark service | Company and actor supplied; sends `meta` | **GAP-0112:** property absent from current Prisma model; error swallowed silently. |
| `leave.service.js` | Leave manual-accrual service | Company and actor supplied; sends `meta` | **GAP-0112:** property absent from current Prisma model; error logged then swallowed. |
| `automation.routes.js::audit` | Mounted as `/api/v1/automation` via automation index | Company, actor, module/action, JSON `new_values`, IP; selected key scrubber | Schema-aligned; failure swallowed silently. |
| `automation/kyc/kyc.routes.js::audit` | Mounted at `/api/v1/automation/kyc` via automation index | Company, actor, module/action, JSON `new_values`, IP | Schema-aligned; failure swallowed silently. Its helper does not have the root helper's selected-key scrubber. Current call sites inspected pass hashed/opaque identifiers and non-secret status fields. |
| `audit.routes.js` | Mounted at `/api/v1/audit-logs` | Reader, not writer | List/count lacks unconditional company predicate (**GAP-0108**); export/detail are company-scoped. |

### 2.2 Mounted route tree evidence

- `backend/server.js` mounts `/api/v1/automation` to `modules/automation/index` and `/api/v1/audit-logs` to `modules/audit/audit.routes`.
- `backend/modules/automation/index.js` mounts root `automation.routes.js` at `/` and nested `kyc/kyc.routes.js` at `/kyc`. Both KYC implementations are therefore active under distinct route prefixes; do not treat one as dead code.
- Both route files use auth middleware. Their route-level HR role checks are tenant operational RBAC and are not platform-admin authorization checks.
- `backend/shared/utils/auditLog.js` is legacy/dormant in the inspected caller context. Its payload uses obsolete `table_name`/`changes` properties and omits company attribution. Do not reactivate it without an approved schema-aligned contract.

### 2.3 Inventory completeness limit

Search of indexed code paths identified the above operational writer locations, but code search is indexed against the default branch. Direct branch fetches verified each cited source file. This phase does not claim that all backend JS, worker, scheduled task, raw SQL, or dynamically imported writers have been exhaustively ruled out. The final certification requires a branch-tree enumeration and caller cross-reference for all writer helpers and direct Prisma/raw SQL insert/update paths.

## 3. Central billing/security event producers and attribution

### 3.1 Writer and call-site inventory

- Central schema `backend/prisma/central.prisma::billing_events` stores nullable `tenant_id`, gateway, event type, status, reference ID, amount, message, metadata, IP and timestamp. No actor UUID or actor type field exists.
- `backend/shared/services/billingLogger.js::log` writes `billing_events` using `withPlatformAdminRLS`, sanitizes metadata and accepts optional `tenantId`. It catches all errors and logs non-fatally; this means event-write failure never blocks the payment path but can silently leave the event stream incomplete except for the logger error.
- `logInvalidSignature` omits `tenantId` from its accepted arguments and from the call to `log`.
- `backend/modules/platform/payment.controller.js` has two call sites: invoice payment verification and subscription payment verification. Each resolves the Central tenant ID before signature validation but invokes `logInvalidSignature({ gateway: 'razorpay', req })` without passing it. **GAP-0110 P2 remains Open.**
- Code-search results for `billing_events` identify the logger as the sole application writer; `billingLogger` references in the inspected controller are only the two invalid-signature calls. No call to the general `billingLogger.log` was found for successful payment capture, webhook processing, subscription activation/renewal, invoice creation or plan changes.

### 3.2 Event coverage decision candidate (not numbered)

The logger documentation describes a Central append-only audit trail for payments, subscriptions and plans, but the currently observed call-site coverage is limited to rejected Razorpay signatures. Before implementation, the owner-approved event taxonomy must decide whether Central `billing_events` is:
1. a security-only stream (in which case its documented scope should be narrowed), or
2. a complete billing lifecycle event stream (in which case success/failure event producers, idempotency keys and actor/system attribution need explicit acceptance criteria).

Do not assign a new risk ID or invent event types before that scope is approved. This is a coverage/design decision, not a confirmed runtime defect.

### 3.3 Actor attribution

- Billing events do not store actor identity; IP is not a stable principal.
- Webhook/provider events should be distinguishable from tenant-user and platform-operator actions.
- Migration preview writes `tenant_migration_jobs.requested_by_email` but no stable actor UUID/type. It is an inventory-only job and no migration is run.
- Central document-review rows do have `reviewer_id`; the review update transaction writes the authenticated reviewer ID into both `company_documents.reviewer_id` and `company_document_reviews.reviewer_id`. This is a positive actor-attribution control for that workflow.
- Preserve the owner decision: no actor schema change until a stable actor namespace and retention policy for tenant principals, platform operators, system jobs and deleted users is approved.

## 4. Platform route mounting and authorization inventory

### 4.1 Route mounts confirmed in `backend/server.js`

- `/api/v1/platform` → `platform.routes.js`
- `/api/v1/platform` → `brand.routes.js`
- `/api/v1/platform` → `plans.routes.js`
- `/api/v1/platform/admin` → `admin.routes.js`
- `/api/v1/platform/subscribe` → `subscription.routes.js`

### 4.2 Authorization results

- **GAP-0095 P1:** `admin.routes.js::superAdmin`, `plans.routes.js::superAdmin`, and `brand.routes.js::requireDocumentReviewer` all accept JWT role string `super_admin` as an alternative to Central-sourced `is_platform_admin`. The main admin guard also protects migration inventory/history endpoints. Fix all three duplicated guards using the trusted Central identity only; fail closed if identity lookup fails.
- **GAP-0100 P1:** subscription admin routes use `restrictTo('super_admin', 'Admin')` and accept `:tenantId`; controller uses the caller-selected ID as tenant RLS context for pricing, invoices and invoice PDF. Tenant RLS is not authorization. Target must be bound to a verified platform administrator or a separately approved self-service membership contract.
- **GAP-0099 P2:** `platform.routes.js::POST /link-branch` is mounted under `/api/v1/platform/link-branch` without auth middleware. Caller supplies `targetTenantId`; service checks GSTIN/PAN match and duplicates but not requester membership/control of the target tenant. PAN match is not authorization.
- `auth.js` positive control remains: `is_platform_admin` is Central-index sourced and `companyId` remains distinct from `centralTenantId`. This does not negate the duplicated route-guard fallback.
- Other `super_admin` occurrences in leave, KYC, audit and permission middleware are tenant operational role checks; they are not counted as platform-admin guard defects without evidence that the route performs cross-tenant platform operations.

## 5. Existing gaps revalidated

- **GAP-0112 P2:** Attendance and Leave audit payloads use nonexistent `audit_logs.meta`; both writes are caught and lost.
- **GAP-0110 P2:** invalid Razorpay signature events omit known tenant ID through wrapper and both call sites.
- **GAP-0108 P1:** audit-log list/count lacks unconditional company scope.
- **GAP-0095 P1:** three platform-admin role-name fallbacks.
- **GAP-0100 P1:** subscription target-tenant authorization.
- **GAP-0099 P2:** unauthenticated branch-link target.
- **GAP-0109 P1:** KYC employee/company ownership check remains open.
- **GAP-0111 P1:** OTT user/tenant/company binding remains open.
- **GAP-0046 P1:** employee parent/reference same-company validation remains open.
- No duplicate IDs added.

## 6. Required acceptance coverage for the implementation plan

1. Writer inventory test/manifest: every mounted writer records company/tenant and authenticated actor or explicit system actor; schema-valid payload only.
2. KYC root/nested route parity: assert route reachability, same authorization and sensitive-field redaction; verify audit failures are observable or durably queued.
3. GAP-0112 Attendance/Leave payload and failure-observability tests.
4. GAP-0110 invoice and subscription invalid-signature tenant attribution tests; prove signatures/secrets are excluded.
5. Billing event taxonomy tests for only the owner-approved lifecycle events; idempotency and webhook actor class.
6. GAP-0095 tests for JWT `super_admin` without Central entitlement, true Central platform admin, tenant Admin, and Central lookup failure across all three guards.
7. GAP-0100 cross-tenant subscription read/update/invoice/PDF denial.
8. GAP-0099 unauthenticated and wrong-target branch-link denial.
9. GAP-0108 two-company list/count isolation tests.
10. GAP-0109 KYC employee same-company negative test and GAP-0111 OTT membership/replay tests.

No tests were executed in this phase.

## 7. Safety, verification and next work

- Documentation-only. No application source/test code changed or executed.
- No DB access, SQL/DDL, migrations, backup/restore, deployment, live payment/provider call, credential action or customer-data operation.
- `main` untouched.
- Full repository-wide writer certification, 82-model expected-reference ledger, complete source audit and task-level implementation roadmap remain In Progress.
- Next Phase 64: branch-tree-based exhaustive inventory of remaining direct audit/billing writes and worker/scheduler call sites; finish tenant/company authorization route matrix and reconcile all remaining scalar references. Then produce consolidated implementation roadmap and independently verify it. Application implementation remains blocked until those prerequisites are complete.

