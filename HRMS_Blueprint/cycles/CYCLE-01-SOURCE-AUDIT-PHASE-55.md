# Cycle 01 — Phase 55 source audit: Central/platform audit attribution

**Date:** 2026-11-30  
**Repository:** `Krinki-dev/HRMS`  
**Branch:** `architecture/postgres-tenant-isolation`  
**Starting head:** `6d7ab3818c382b8153624e6a7cbdfbf8b4f2651d`  
**Scope:** Platform/Central write paths, billing security-event attribution, Central RLS usage, audit writer conventions and selected platform authorization controls.

## 1. Executive result

**GAP-0110 P2 — Invalid payment-signature billing events lose tenant attribution. Open — source-confirmed.**

The billing logger supports an optional `tenantId` and writes it to `billing_events.tenant_id`, but its `logInvalidSignature` convenience wrapper does not accept or forward `tenantId`. Both invalid-signature call sites in `backend/modules/platform/payment.controller.js` call it with only `gateway` and `req`. In both handlers, a tenant ID has already been resolved and checked before the signature verification branch. Consequently the billing logger writes `tenant_id: null` for tenant-specific rejected payment attempts even though the correct Central tenant UUID is available.

The Central `billing_events.tenant_id` column is nullable and has an optional relation to Central `tenants`; this supports intentionally global events, but the two tenant payment-verification events are not global. The omission weakens tenant-specific fraud/security investigation and billing audit queries. No event records were read or changed.

## 2. Billing event writer and call-site trace

Files inspected:
- `backend/shared/services/billingLogger.js`
- `backend/modules/platform/payment.controller.js`
- `backend/prisma/central.prisma` (`billing_events` model)
- `backend/shared/utils/rlsContext.js`

The logger's `log({ tenantId = null, ... })` correctly persists `tenant_id: tenantId || null` under `withPlatformAdminRLS`. The convenience method currently destructures only `gateway, referenceId, req, metadata`, then calls `log` without tenant ID.

Two call sites were found in `payment.controller.js`:
1. `verifyPayment`: resolves `tenantId`, loads the invoice and verifies invoice tenant ownership before calling `logInvalidSignature({ gateway: 'razorpay', req })`.
2. `verifySubscription`: resolves `tenantId` before the signature check, then calls the same wrapper without tenant ID.

**Required remediation design (not implemented):**
- Add `tenantId` to `logInvalidSignature` input and forward it to `log`.
- Pass the already-resolved `tenantId` from both call sites.
- Add unit tests asserting the persisted logger payload contains the Central tenant UUID for both invoice and subscription signature failures, and retains null only for explicitly global events.
- Ensure no raw signature, secret, OTP, card or bank data is logged; existing metadata sanitizer remains a positive control.

## 3. Platform/Central write-path controls reviewed

- `billingLogger.log` writes through `withPlatformAdminRLS`; tenant attribution is application-supplied and optional by schema.
- Platform plans catalog read/write uses `withPlatformAdminRLS`; the catalog is intentionally global platform configuration and does not have a tenant owner.
- Platform billing renewal jobs create invoices with explicit `tenant_id` and suspend/update the tenant identified by the invoice's tenant ID.
- Platform tenant migration preview persists a `tenant_migration_jobs` row with explicit `tenant_id` and `requested_by_email`. The current model does not persist a stable actor user UUID. This is recorded as an audit-design limitation, not a new gap, because the required actor identity/retention policy for platform job history has not been specified in an approved audit contract.
- Central KYC access continues to use tenant-scoped RLS helpers. Phase 54 GAP-0109 remains open for operational employee company validation at KYC link time.

These checks are source-level only. Central RLS transaction helpers do not prove deployed DB role ownership, grants, superuser or BYPASSRLS state.

## 4. Platform authorization revalidation

`backend/modules/platform/admin.routes.js` still defines:
`!req.user.is_platform_admin && req.user.role !== 'super_admin'`
as the rejection condition. Thus a tenant JWT role label `super_admin` remains an alternative to the Central-sourced `is_platform_admin` identity on this platform-admin router. This is a revalidation of **GAP-0095 P1**, not a new finding. The Central `is_platform_admin` flag is sourced by auth middleware from `central_user_index`, but the route guard does not rely on it exclusively. Do not treat RLS as a substitute for route authorization.

## 5. Audit writer coverage status

- Generic `shared/utils/auditLog.js` remains legacy/dormant in the inspected tree: it writes obsolete Prisma field names and omits company context; no active caller was established in the prior exhaustive caller search.
- KYC/operational audit helpers record operational company and actor IDs for the KYC action, but the employee-link ownership defect remains GAP-0109.
- Central billing events are security/billing telemetry rather than operational `audit_logs`; they use a nullable tenant ID and do not store actor user ID. The two tenant invalid-signature events should not lose tenant attribution when it is known.
- `tenant_migration_jobs.requested_by_email` is a mutable email attribution, not a stable actor UUID. No new gap assigned pending an approved platform audit-event contract.
- This phase is not a complete repository-wide audit-writer certification. Other modules and writers remain to be inventoried.

## 6. Test coverage and verification

- Inspected billing logger and payment controller source; no dedicated billing logger test or assertion for tenant attribution was verified in the selected test inventory.
- No tests were executed.
- Exact starting-head combined CI status and commit-associated workflow-run checks were not queried in this phase; final documentation head must be checked separately.
- No production/tenant/Central DB was accessed. No runtime request, SQL/DDL, migration, deployment, payment, credential, provider, destructive or customer-data operation occurred.

## 7. Updated risk posture

- **GAP-0110 P2 — Open:** invalid Razorpay signature events from tenant payment-verification handlers are logged with `tenant_id = null` even though `tenantId` is already resolved; wrapper and both call sites omit the parameter.
- **GAP-0095 P1 — Open, revalidated:** platform admin route accepts tenant role label `super_admin` as an alternative to Central platform-admin identity.
- **GAP-0109 P1 — Open:** KYC employee link lacks same-company operational employee validation.
- **GAP-0108 P1 — Open:** audit-log list/count lacks authenticated company scope.
- **GAP-0046 P1 — Open:** employee create/update parent references lack same-company validation.
- **GAP-0102 P2 — Open:** migration inventory does not certify scalar logical references without declared FKs.
- **GAP-0107 P2 — Open:** consumed leave encashments are not linked to generated payslips.

## 8. Next batch

1. Continue the full audit-writer inventory across the remaining backend JS modules, including actor/tenant/company fields and nullable ownership.
2. Trace platform admin route authorization and all other occurrences of tenant role-name alternatives; revalidate GAP-0095 without duplicating it.
3. Continue scalar-reference reader/writer coverage across the remaining operational model candidates and build the explicit expected-reference ledger.
4. Inspect billing/security event tests and webhook event lifecycle; add test requirements to the task plan but do not implement yet.
5. Keep application implementation blocked until the full audit and task-level plans are independently verified.

**Safety:** Documentation-only phase. No application code changed. No tests executed. No database or production operation performed. `main` untouched.
