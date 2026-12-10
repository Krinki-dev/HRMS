# Cycle 01 — Phase 62 source audit: audit writers, Central attribution and authorization

**Date:** 2026-11-30  
**Repository:** `Krinki-dev/HRMS`  
**Branch:** `architecture/postgres-tenant-isolation`  
**Starting head:** `2459598f26fd253856f19d25a1e7f19b1641cba7`  
**Scope:** Continue backend operational audit-writer inventory; trace Central billing/security event attribution and migration-job actor attribution; revalidate remaining tenant/company authorization boundaries. Documentation-only.

## 1. Executive result

- Added **GAP-0112 P2 — Open**: Attendance bulk-mark and Leave manual-accrual audit writers pass a `meta` property to Prisma `audit_logs.create`, but the current operational `audit_logs` model has no `meta` field. Both writes are caught; Attendance suppresses the error silently and Leave logs it. These audit records therefore are not reliably persisted through the current Prisma schema.
- Revalidated **GAP-0110 P2**: both Razorpay invalid-signature handlers have a resolved Central tenant ID but the logger wrapper and call sites omit it. Central `billing_events.tenant_id` is consequently null for these tenant-context events.
- Migration-job attribution remains a design limitation: `tenant_migration_jobs` stores `requested_by_email` only; it has no actor UUID/principal field. The source does not define an approved stable actor identity contract for tenant users versus platform operators, so no schema change or new numbered gap is proposed in this phase.
- Revalidated **GAP-0095 P1**, **GAP-0100 P1**, **GAP-0099 P2**, **GAP-0108 P1**, **GAP-0109 P1** and **GAP-0111 P1**. No duplicate gap IDs were added.
- The audit-writer inventory is materially expanded but is not certified repository-wide: GitHub code search available to this audit searches the default branch, not this working branch. Branch-specific evidence below was fetched directly by path. Continue the remaining exhaustive search before declaring the inventory complete.

## 2. Backend operational audit-writer inventory

### 2.1 Active writers reviewed

| Writer | Persisted attribution | Result |
|---|---|---|
| `backend/modules/employees/employees.service.js::writeAuditLog` | `company_id`, `user_id`, module/action/record, old/new values, IP | Schema-aligned fields; inspected service call sites pass company and actor context. Failures are logged and return null. |
| `backend/modules/employees/employees.update-request.js` | `company_id`, requester `user_id`, action/record and `new_values` | Schema-aligned create. Approval/rejection updates the original row in place; requester remains `user_id`, reviewer identity is embedded in JSON metadata rather than a separate append-only event. Reads first scope by company. |
| `backend/modules/attendance/attendance.service.js` | Supplies company and user IDs | **GAP-0112:** bulk-mark writes `meta`, absent from Prisma model; catch is silent. |
| `backend/modules/leave/leave.service.js` | Supplies company and user IDs | **GAP-0112:** manual-accrual writes `meta`, absent from Prisma model; catch logs failure. |
| `backend/modules/automation/kyc/kyc.routes.js` | `company_id`, `user_id`, module/action, record type, `new_values`, IP | Schema-aligned fields. Inspected call sites store KYC IDs, employee IDs, methods and Aadhaar hashes rather than raw Aadhaar/OTP values. |
| `backend/modules/automation/automation.routes.js` | `company_id`, `user_id`, module/action, record type, scrubbed `new_values`, IP | Schema-aligned fields; explicit sensitive-key scrubbing. This is a duplicate root automation/KYC route tree already identified in prior phases. |
| `backend/shared/utils/auditLog.js` | No company field; uses `table_name` and `changes` | Legacy/dormant in inspected caller context and incompatible with current Prisma model. No active branch-local caller established; do not reactivate without redesign. |

### 2.2 Schema contract and GAP-0112 evidence

Current `backend/prisma/schema.prisma::audit_logs` fields are: `id`, `company_id`, `user_id`, `module`, `action`, `record_id`, `record_type`, `old_values`, `new_values`, `ip_address`, and `created_at`. There is no `meta` property.

- Attendance: `backend/modules/attendance/attendance.service.js`, around lines 295–305. The bulk-mark audit create supplies `meta: JSON.stringify(...)`; the surrounding catch is empty.
- Leave: `backend/modules/leave/leave.service.js`, around lines 507–519. Manual accrual supplies `meta: JSON.stringify(...)`; the catch logs a failure.
- Prisma Client validates create input against the generated model. The unknown property prevents persistence; the catches prevent the failure from reaching the caller. This is a source/schema conclusion; no runtime test was executed.

**Required remediation contract (future implementation only):**
- Map the payload to an approved existing field, likely `new_values`, with a stable JSON envelope; do not add a new schema field merely to preserve the typo.
- Add unit/service tests asserting the exact Prisma create payload for Attendance and Leave and asserting that failures are observable.
- Decide whether audit failure should fail the business operation or be handled through a durable outbox; do not silently swallow it.
- Preserve `company_id` and authenticated actor `user_id` on every operational audit row.

### 2.3 Readers and audit-log lifecycle

- `backend/modules/audit/audit.routes.js` is the mounted read API. The list/count filter still lacks an unconditional `company_id = req.user.companyId`; **GAP-0108 P1** remains open. Export and detail routes are company-scoped.
- `employees.update-request.js` uses audit rows as a mutable request workflow: approval/rejection changes the original row's action and `new_values`. The initial requester remains `user_id`; approver/rejector identity is recorded inside JSON. This is not a fully append-only decision history and should be considered in the future audit-event contract.
- `backend/modules/notifications/event-notifier.service.js` reads audit rows with company-scoped lookups; no writer was established there in this inspection.
- The current inventory covers the writers listed above and those recorded in Phases 53–56; it is not yet a repository-wide certification.

## 3. Central billing/security event attribution

### 3.1 Current contract

- `backend/shared/services/billingLogger.js::log` writes Central `billing_events` through `withPlatformAdminRLS`.
- Central `billing_events` stores nullable `tenant_id`, gateway, event type, status, reference, amount, message, sanitized metadata, IP and timestamp. It has no actor/principal ID field.
- `logInvalidSignature` accepts gateway/reference/request/metadata but does not accept or forward `tenantId`.
- Both Razorpay invalid-signature call sites in `backend/modules/platform/payment.controller.js` already resolve a Central tenant ID and then call `logInvalidSignature({ gateway: 'razorpay', req })` without passing it.
- **GAP-0110 P2 remains Open.** Fix requires adding tenantId to the wrapper contract and passing the already-resolved value at both invoice and subscription verification call sites. Tests must assert tenant attribution and ensure raw signatures/secrets never enter metadata.

### 3.2 Actor attribution limitation

Central billing events do not currently persist an actor ID or actor type. The logger receives `req` for IP capture but does not persist `req.user.id`. This means authenticated user-initiated security events cannot be attributed to a stable actor through the billing-event row alone. Webhook/system events have no human actor and need a distinct system identity.

Record this as an **audit-contract decision candidate**, not a numbered gap in this phase: define actor classes (tenant user, Central platform operator, provider webhook/system), stable principal identifiers, and retention semantics before changing schema. Do not treat IP address or email as a stable actor key.

## 4. Migration-job actor attribution

- Central Prisma `tenant_migration_jobs` contains `tenant_id`, status, source/destination schema, storage tiers, inventory, blockers, `requested_by_email`, and creation time.
- `backend/modules/platform/admin.routes.js` read-only migration-preview handler inserts the tenant ID and `req.user?.email`; it does not persist `req.user.id`.
- Migration history returns `requested_by_email` only. No actor UUID, actor type or immutable principal reference exists in the model.
- The migration preview remains an inventory-only operation; it does not create schemas, copy data or activate tenants.
- Prior Phase 55 explicitly left stable actor UUID requirements unspecified. This phase preserves that decision: email-only attribution is documented as a limitation, but no new schema gap is assigned until the owner approves the platform actor identity contract.

**Design requirements before implementation:** retain requester email as a display snapshot if desired; define a stable actor namespace that works for both tenant administrators and platform operators; distinguish Central tenant ID from operational company ID; record the actor and tenant in the same transaction as the job row; define behavior for system-triggered jobs and deleted/deactivated users.

## 5. Tenant/company authorization revalidation

### 5.1 Positive identity controls

- `backend/shared/middleware/auth.js` verifies the JWT and queries Central `central_user_index` for server-sourced `is_platform_admin` and indexed Central tenant identity.
- Request context keeps `companyId` and `centralTenantId` as distinct fields. This is a positive control; it does not repair route guards that separately accept the JWT role string.
- Central RLS scopes queries but is not proof that the caller is authorized to choose an arbitrary target tenant.

### 5.2 Open authorization gaps revalidated

- **GAP-0095 P1:** `admin.routes.js::superAdmin`, `plans.routes.js::superAdmin`, and `brand.routes.js::requireDocumentReviewer` all accept `req.user.role === 'super_admin'` as an alternative to Central `is_platform_admin`. The main admin router contains tenant migration history/preview routes as well, so the same bypass can reach cross-tenant administrative inventory operations. Consolidate on a shared Central-identity guard and fail closed on Central lookup failure.
- **GAP-0100 P1:** `subscription.routes.js` permits JWT roles `super_admin` and `Admin` on routes with caller-supplied `:tenantId`; subscription controller queries and mutates the selected tenant using that URL value as RLS context. Require platform authorization or derive self-service target from authenticated identity.
- **GAP-0099 P2:** `POST /link-branch` is unauthenticated and accepts caller-supplied `targetTenantId`. `requestBranchLink` checks GSTIN/PAN equality but does not prove the requester controls or is authorized to modify the target tenant. PAN match is a business-data check, not an authorization check.
- **GAP-0109 P1:** KYC employee linking still needs same-company validation of the operational employee UUID.
- **GAP-0111 P1:** OTT creation/exchange still needs authenticated-user and approved tenant/company membership binding.
- **GAP-0108 P1:** audit-log list/count remains without unconditional company scope.
- **GAP-0046 P1:** direct employee organization-parent references still need same-company validation.

The `super_admin` role checks inside tenant operational modules must be evaluated in their own tenant RBAC context; a tenant role name is not automatically a platform-admin guard. No new authorization gap was assigned from role-name matches alone.

## 6. Required tests and independent verification

No tests were executed in this phase. Required future tests include:

1. Attendance bulk-mark and Leave manual-accrual Prisma payload tests proving no unknown `meta` key is sent, and failure-observability behavior.
2. Billing logger tests for tenant propagation from both Razorpay invalid-signature handlers; metadata redaction tests.
3. Migration-job actor tests after an owner-approved actor contract exists, including tenant user, platform operator and system actor.
4. Platform guard tests for JWT `super_admin` without Central entitlement, normal tenant Admin, true Central platform admin, and Central lookup failure.
5. Subscription cross-tenant read/update/PDF tests.
6. Branch-link unauthenticated and wrong-tenant target tests.
7. Existing KYC employee ownership and OTT membership/replay regression tests.
8. Audit-log list/count two-company isolation tests.

## 7. Safety and continuation

- Documentation-only audit. No application source or tests changed or executed.
- No database access, SQL/DDL, migrations, backup/restore, deployment, payment/provider call, credential operation or customer-data action.
- `main` untouched.
- Full source audit, full audit-writer certification, 82-model expected-reference ledger, task-level implementation plans and independent plan verification remain **In Progress**.
- Next batch: finish branch-specific repository-wide writer discovery and reader/writer cross-reference; decide Central actor attribution contract with owner; continue remaining route target/company ownership checks; then reconcile audit evidence into the final implementation roadmap. Application implementation remains blocked.

