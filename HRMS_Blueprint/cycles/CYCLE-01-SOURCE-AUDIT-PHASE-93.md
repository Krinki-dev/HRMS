# Cycle 01 — Phase 93: P1 authorization, ownership and tenant-context source-to-test review

**Date:** 2026-12-01  
**Repository:** `Krinki-dev/HRMS`  
**Branch:** `architecture/postgres-tenant-isolation`  
**Scope:** Static source/test inventory revalidation for selected P1 identity, KYC, dashboard, export, audit, billing, worker, Recruitment, SQL and client-lifecycle findings. No tests or runtime operations.

## 1. Executive result

Phase 93 re-fetched current source for 11 selected findings and compared it with the complete current `backend/test` file inventory. The reviewed test inventory contains useful focused coverage, but no dedicated tests were found for the specific dashboard company filters, platform-admin guard, employee export permission, audit-list company scope, billing logger tenant attribution, KYC worker tenant routing, Recruitment controller/service argument contract, migration-job trigger SQL parsing or tenant Prisma client-cache lifecycle.

No new GAP ID was created and no finding was closed. The matrix rows for these findings now state the current source/test evidence and explicit acceptance actions.

## 2. Current source findings

### GAP-0090 — KYC verify-contact authorization

The nested KYC `/:kycId/verify-contact` route is behind authentication but has no HR/KYC permission guard, unlike the adjacent `/:kycId/link` route. The route attempts to read `rec.m`, `rec.e`, `rec.mobile_hash` and `rec.email_hash`, while `findKycById` selects `mobile_encrypted` and `email_encrypted` instead. The previously alleged contact-match oracle is therefore not substantiated by the current SELECT. The authorization gap and record-existence response still require a permission policy and tests; do not claim a working hash oracle.

**Test coverage:** `central-kyc-tenant-isolation.test.js` only asserts missing Central tenant identity is rejected. It does not test verify-contact authorization or response behavior.

### GAP-0091 — KYC-to-employee company binding

The KYC link route checks an HR role and resolves the Central tenant. `linkKycToEmployee` updates `central_kyc_records.employee_id` by Central tenant ID and KYC record ID, but does not resolve the target employee against the authenticated operational company. The helper test only checks missing Central tenant identity; it does not test a foreign-company employee ID.

**Required proof:** reject foreign, missing and deleted employee IDs before mutation; preserve KYC record and employee company boundary; assert no write on rejection.

### GAP-0092 — Dashboard company scoping

The Dashboard stats route obtains `companyId` but omits it from employee, attendance, leave, requisition and birthday queries. The activity route checks that companyId exists but does not include it in the audit-log query. The result can mix data in shared public storage.

**Test coverage:** no dedicated dashboard two-company integration test was found.

### GAP-0095 — Platform-admin authority

`admin.routes.js` still accepts `req.user.role === 'super_admin'` as an alternative to the Central `is_platform_admin` flag. This conflicts with Central-only platform authority and permits a tenant/JWT role label to substitute for the verified platform-admin claim.

**Test coverage:** no dedicated platform-admin guard test was found. Required tests include role-string fallback with Central flag false/null, tenant admin, missing identity and every platform-only route group.

### GAP-0096 — Employee CSV export authorization

The `/export.csv` route uses `employees.view`, not `employees.export`. The export includes phone, personal/work email, date of birth, gender, marital status and blood group. The export permission and field-minimization policy are not proven.

**Test coverage:** no dedicated export-permission test was found. Formula neutralization remains separately tracked under GAP-0039.

### GAP-0108 — Audit list company scope

The audit-log list/count query resolves `companyId` but omits it from the query predicate and uses a global Prisma reference. The export and detail paths include company scope, so the list/count path is inconsistent.

**Test coverage:** no dedicated audit-list two-company regression test was found.

### GAP-0110 — Billing event tenant attribution

`billingLogger.logInvalidSignature()` does not accept/pass `tenantId`; both payment-controller invalid-signature call sites invoke it without tenant context. The logger defaults `tenant_id` to NULL, creating global/unattributed Central billing events.

**Test coverage:** no dedicated billing-logger tenant-attribution test was found. The fix must derive tenant identity from verified request/order context, never caller-controlled metadata.

### GAP-0113 — KYC worker datasource/task ownership

The KYC worker can construct a default `new PrismaClient()` when no DB is injected, while KYC records are persisted through a separate Central helper. Task reads/writes and employee ownership must be proven to use the originating tenant DB and immutable Central tenant/company context.

**Test coverage:** no dedicated KYC worker tenant-routing/restart test was found.

### GAP-0114 — Recruitment controller/service DB argument contract

The current controller's update/cancel/feedback/accept/decline interview/offer methods call service functions without `req.db`, while service methods require the DB as their first argument. These methods also need company and assigned-interviewer authorization. No Recruitment controller contract test was found.

### GAP-0115 — Central migration-job trigger SQL

The migration-job trigger function uses a lone `$` delimiter around the PL/pgSQL body in the Central migration file. PostgreSQL dollar quoting requires a valid paired tag such as `$$` or `$tag$`. The tenant migration inventory integration test does not parse or execute this trigger migration.

**Required proof:** PostgreSQL parse, clean-install and upgrade tests on disposable databases; no production execution during audit.

### GAP-0116 — Tenant Prisma client cache lifecycle

Tenant middleware caches one Prisma client per datasource URL in a process-local object with no bounded eviction, disconnect-all or shutdown cleanup. No dedicated cache lifecycle/churn/concurrency test was found.

**Required proof:** bounded pool/client budget, active-request protection, metrics, graceful shutdown and tests for high tenant churn, concurrency and pool exhaustion.

## 3. Test inventory observations

The current `backend/test` directory contains focused helper, mocked-service and selected real-PostgreSQL integration suites. Relevant examples:
- `central-kyc-tenant-isolation.test.js`: missing Central tenant identity rejection only.
- `ownership-regression.test.js`: mocked company ownership assertions for selected service methods.
- `payroll-integration.test.js` and `compliance-integration.test.js`: selected real PostgreSQL integration paths.
- `auth-company-selection.test.js` and `auth-refresh-tenant-binding.test.js`: source-text assertions.
- `ws-ticket.test.js`: ticket helper identity and one-time consume/replay; not real socket upgrade.
- `notifications-websocket-scope.test.js`: fake EventEmitter sockets for notification service scoping.

Absence of a dedicated test file is a coverage gap, not proof that no incidental test exists. The exact route/behavior still requires an explicit acceptance test.

## 4. Matrix updates

The matrix's first canonical rows for GAP-0090, GAP-0091, GAP-0092, GAP-0095, GAP-0096, GAP-0108, GAP-0110, GAP-0113, GAP-0114, GAP-0115 and GAP-0116 now include current source references, test coverage classification and specific acceptance actions. Historical duplicate/addendum rows remain for traceability.

## 5. Safety and disposition

No application source, test, Prisma schema, SQL or migration file was changed. No test was executed; no server boot, HTTP/browser request, database connection/catalog query, SQL execution, migration, backup/restore, deployment, payment/provider call, credential access or destructive operation occurred. Only audit documentation was updated. `main` remains untouched; `copyAllowed=false`.

**Phase 93 conclusion:** selected P1 authorization, company-scope and tenant-context findings are now more precisely tied to current source and test coverage. They remain Open/In Progress; no release sign-off is issued.
