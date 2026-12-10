# Cycle 01 — Phase 56 source audit: remaining audit writers and authorization boundary

**Date:** 2026-11-30  
**Repository:** `Krinki-dev/HRMS`  
**Branch:** `architecture/postgres-tenant-isolation`  
**Starting head:** `0b120a14f6ed1f82a49473f58a68809a7c65cf29`  
**Scope:** Continue backend audit-writer inventory; re-trace audit-log readers and platform-admin route authorization; inspect selected scalar-reference writer paths and test coverage.

## 1. Executive result

No new gap ID was assigned in this batch. The review revalidated the known **GAP-0108 P1**, **GAP-0095 P1**, **GAP-0100 P1**, and **GAP-0102 P2** concerns without duplicating them.

This is a bounded continuation, not a certification of every backend audit writer or all 29 scalar-reference candidate models. The next audit batch must continue the unreviewed candidate models and remaining modules.

## 2. Audit-writer inventory additions / revalidation

### Active operational audit writers observed

- `backend/modules/employees/employees.service.js::writeAuditLog` writes `company_id`, `user_id`, module/action/record metadata and old/new values. The inspected employee service call sites pass the authenticated operational company and actor context.
- `backend/modules/employees/employees.update-request.js` writes audit rows with company and actor IDs; list/detail/decision operations shown in the inspected file include company predicates.
- `backend/modules/attendance/attendance.service.js` bulk attendance audit write includes `company_id` and `user_id`. The helper catches audit-write failures silently; this is an observability/reliability limitation, not a newly classified authorization gap.
- `backend/modules/leave/leave.service.js` manual accrual audit write includes `company_id` and `user_id`; its accrual-log reader filters by company, module and action. Audit-write failures are logged.
- `backend/modules/automation/kyc/kyc.routes.js` and `backend/modules/automation/automation.routes.js` contain operational audit writes with company context; inspected task reads/mutations in automation routes include company predicates.
- `backend/modules/notifications/event-notifier.service.js` reads audit logs for notification/event behavior; this batch did not establish a new writer there.
- `backend/shared/utils/auditLog.js` remains a legacy generic writer: it omits `company_id` and uses field names (`table_name`, `changes`) that do not match the current operational audit-log model. No active caller was established in the inspected module/caller context; do not activate it without redesign.

### Revalidated audit-log read boundary

- `backend/server.js` mounts `backend/modules/audit/audit.routes.js` at `/api/v1/audit-logs`.
- The mounted list/count handler builds filters but does not unconditionally add `company_id = req.user.companyId`. This remains **GAP-0108 P1**.
- Export and single-record detail in the same router do include company scope. This is a positive control but does not repair list/count.
- No runtime cross-company request or tests were executed.

## 3. Platform-admin authorization revalidation

- `backend/shared/middleware/auth.js` verifies the JWT, then attempts to load `is_platform_admin` from Central `central_user_index`. The resulting `req.user.is_platform_admin` is explicitly sourced from that lookup; JWT role remains `decoded.role`.
- The Central lookup has a non-fatal fallback to `false` if the Central lookup fails.
- `backend/modules/platform/admin.routes.js::superAdmin` still permits access when either Central `is_platform_admin` is true **or** JWT-derived `req.user.role === 'super_admin'`. This remains **GAP-0095 P1**. The role-name alternative is not a trusted platform-admin proof.
- `backend/modules/platform/subscription.routes.js` separately gates tenant pricing administration with `restrictTo('super_admin', 'Admin')`. `restrictTo` compares the role string on `req.user`, which auth middleware populated from the JWT. The controller then accepts a path `:tenantId`; target-tenant authorization remains tracked under **GAP-0100 P1** and must be assessed against the complete intended actor/target-tenant contract. This batch does not classify the subscription routes as an independent duplicate.
- Standard server mounts both the general platform router and the dedicated platform-admin router; subscription routes are mounted under `/api/v1/platform/subscribe`.
- No authenticated HTTP tests or Central DB runtime checks were executed.

## 4. Scalar-reference candidate follow-up

Phase 50's 29-model candidate list remains a discovery list, not a verified manifest. This batch reviewed selected operational paths:

- Employee service direct create/update still writes department/designation/branch IDs from the request; this is already covered by **GAP-0046 P1**. The employee service's audit writer itself includes company and actor context.
- Payroll service selected reads/writes consistently scope payroll runs and employees by operational company in the inspected paths. Payroll's known atomicity and payslip-linkage findings remain **GAP-0106 P1** and **GAP-0107 P2**.
- Employee extended profile child operations generally use employee ID after the calling controller/service resolves the company-owned employee. This batch did not certify every route/call contract or each child model.
- KYC link paths remain subject to **GAP-0109 P1**; this batch did not repeat the prior detailed KYC trace.
- The inventory tool's ownership model still follows direct `company_id` columns and validated declared FKs; it cannot certify scalar logical references without an explicit relationship contract. **GAP-0102 P2** remains open.

No scalar field was promoted to a new gap based only on its name. Intentional external IDs, opaque identifiers, dormant models and real operational references must be distinguished by tracing mounted writers and readers.

## 5. Test inventory and verification limits

- Inspected `backend/test/auth-middleware.test.js`: its integration test verifies Central-sourced `is_platform_admin` rather than trusting a JWT admin claim, but it is conditional on `AUTH_TEST_CENTRAL_DATABASE_URL` and does not exercise the `admin.routes.js::superAdmin` role-name bypass.
- Inspected `backend/test/subscription-router-load.test.js`: route-load and Razorpay webhook fail-closed tests exist; they do not establish target-tenant authorization for subscription admin endpoints.
- Prior relevant tests include `backend/test/central-kyc-tenant-isolation.test.js`, `backend/test/tenant-migration-inventory.test.js`, `backend/test/payroll-integration.test.js`, and ownership regression suites. None were run in this phase.
- No tests were executed. No runtime server, database, SQL/DDL, migration, deployment, payment, credential, or customer-data operation was performed.

## 6. Current carry-forward

- **GAP-0095 P1:** platform admin guard accepts JWT role string as an alternative to Central platform-admin identity.
- **GAP-0100 P1:** subscription admin target-tenant authorization requires complete contract verification.
- **GAP-0108 P1:** mounted audit-log list/count lacks unconditional company scope.
- **GAP-0102 P2:** scalar logical references are not fully represented by migration inventory.
- **GAP-0109 P1:** KYC employee link requires operational same-company validation.
- **GAP-0046 P1:** direct employee organization parent IDs require same-company validation.
- **GAP-0110 P2:** invalid payment signature billing events lose tenant attribution.

## 7. Next batch

1. Continue the remaining scalar-reference candidate models from Phase 50, beginning with employee shifts, leave encashments, bonuses, FnF, compliance files and interview feedback; trace mounted writers and readers before classification.
2. Complete route-by-route platform admin authorization inventory, including all `restrictTo('super_admin', ...)` and tenant-target parameters, and consolidate only by root cause.
3. Continue audit-writer inventory in the remaining modules and distinguish operational audit records from billing/security telemetry and generic application logs.
4. Build the expected-reference ledger with field semantics, source writer, readers, company ownership rule, schema constraint and test coverage; do not feed unverified candidates into migrations.
5. Continue to block application implementation until the full source audit and task-level implementation plans are verified.

**Safety:** Documentation-only audit. No application code changed. No tests executed. No database or production operation performed. `main` untouched.
