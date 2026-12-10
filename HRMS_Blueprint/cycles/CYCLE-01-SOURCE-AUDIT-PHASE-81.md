# Cycle 01 — Phase 81 source audit: KYC authorization, worker routing and Central RLS parity

**Date:** 2026-11-30  
**Repository:** `Krinki-dev/HRMS`  
**Working branch:** `architecture/postgres-tenant-isolation`  
**Scope:** Revalidate KYC/automation tenant identity and Central RLS boundaries from Phase 80's next-action list. Static source, migration and test inspection only.

## 1. Executive result

- Re-fetched the current mounted Automation/KYC routes, worker, queue, Central DB helpers, auth middleware, Central bootstrap SQL, KYC tenant-isolation migration, RLS-completion migration and their source-inspection tests.
- Reconfirmed **GAP-0088, GAP-0089, GAP-0090, GAP-0091 and GAP-0113** as current source defects; all remain Open.
- Found a distinct fresh-install/upgrade Central KYC RLS policy mismatch and recorded **GAP-0120 P1**.
- No canonical finding was closed. No runtime exploit, HTTP request, test, SQL execution or database operation was performed.
- This is a Phase 81 checkpoint, not completion of all P1 review.

## 2. Current source findings

### GAP-0088 P1 — automation task confidentiality and authorization

**Current source evidence**
- `backend/server.js` mounts `/api/v1/automation` through `safeUse`.
- `backend/modules/automation/index.js` mounts both `automation.routes` and `kyc.routes`.
- Both route files apply authentication, but root `automation.routes.js` task list/detail/input endpoints do not apply HR/module permission or task-creator authorization.
- `GET /tasks` scopes by `company_id`, but returns `fmtTask(t, false)`; `fmtTask` includes `resultData` for both list and detail. KYC worker review payload contains UID/reference data, name, DOB, contact fragments, address fields, photo data and share code.
- `GET /task/:taskId` also returns logs and, in full mode, captcha image.

**Disposition:** Open, source-confirmed. Company scoping is a positive control but does not replace role/creator authorization or data minimization.

**Acceptance:** Non-HR and unauthorized same-company users are denied; authorized HR/creator access follows an explicit policy; list output excludes raw KYC result payloads and sensitive fields; detail/captcha/OTP/result access is minimized, audited and tested.

### GAP-0089 P1 — task cancellation lacks company and actor binding

**Current source evidence**
- Mounted `POST /task/:taskId/cancel` calls `automation_tasks.update({ where: { id: taskId }, ... })` with no company predicate, actor/creator predicate or prior scoped task lookup.
- Other task input routes do a company-scoped lookup first; cancel does not.

**Disposition:** Open, source-confirmed.

**Acceptance:** Atomic conditional update includes task ID + authenticated company ID + authorized actor/role + allowed active status; foreign-company, unrelated-actor, completed and already-cancelled cases fail without mutation.

### GAP-0090 P1 — KYC contact verification oracle lacks HR authorization

**Current source evidence**
- Both mounted handlers are present: root `automation.routes.js` `POST /kyc/:kycId/verify-contact` and nested `kyc.routes.js` `POST /:kycId/verify-contact`.
- Both routers apply authentication, but neither handler checks HR role or a KYC permission.
- Each returns booleans indicating whether supplied mobile/email values match stored hashes.

**Disposition:** Open, source-confirmed. This confirms the existing canonical finding; no duplicate ID assigned.

**Acceptance:** Centralized KYC authorization applied to both route paths; ordinary authenticated employee is denied; permitted HR role succeeds only within its tenant; attempts are rate-limited/audited without disclosing stored values.

### GAP-0091 P1 — KYC employee link does not validate operational company ownership

**Current source evidence**
- Both mounted link handlers accept body-supplied `employeeId`, fetch the KYC record under `resolveCentralTenantId(req)`, and call `linkKycToEmployee(tenantId, kycId, employeeId)`.
- `backend/shared/utils/centralDb.js::linkKycToEmployee` updates Central `employee_id` by Central tenant ID and KYC record ID only.
- Neither route/helper queries the operational employee by ID + `req.user.companyId`, nor checks active/deleted state. The Central record has no cross-database FK to operational employees.

**Disposition:** Open, source-confirmed.

**Acceptance:** Validate employee UUID, authenticated operational company, active/non-deleted state before Central write; persist company context or otherwise make the cross-database binding auditable; same-company succeeds, foreign-company/missing/deleted IDs fail; cross-Central-tenant KYC ID fails.

### GAP-0113 P1 — KYC worker datasource is not explicitly propagated

**Current source evidence**
- Mounted root and nested KYC start routes attempt to obtain the tenant DB URL from `req.db._datasources?.db?.url`, an undocumented Prisma client internal property.
- They fall back to process environment URLs (`DEV_TENANT_DATABASE_URL`; nested route also checks `DATABASE_URL`).
- `automation.queue.js` constructs a second Prisma client from the selected URL. If no URL is passed, worker helpers become no-ops and `kyc.worker.js` falls back to `new PrismaClient()` using the schema datasource default.
- Worker task polling/status/result operations use task ID without a company predicate. Runtime effect of the fallback is not established.

**Disposition:** Open, source-confirmed datasource propagation defect; no cross-tenant incident is asserted.

**Acceptance:** Propagate a trusted datasource descriptor from the same storage resolver that created `req.db`; never inspect Prisma private internals or fall back to a global/default URL for tenant jobs; bind worker task operations to tenant/company and task; reject missing descriptor; test shared schema, dedicated schema/database, multiple concurrent tenants and invalid/missing configuration.

## 3. New finding — GAP-0120 P1: Central KYC RLS policy differs between fresh install and upgrade

**Evidence**
- `backend/shared/utils/centralDb.js` runs KYC reads/writes via `withTenantRLS(centralPrisma, tenantId, ...)`; `backend/shared/utils/rlsContext.js` sets only `app.current_tenant` for that transaction.
- `backend/db-migrations/20261125_central_kyc_tenant_isolation.sql` creates permissive policy `central_kyc_records_tenant_policy`, allowing platform admin OR matching `tenant_id = app.current_tenant`. It intentionally leaves legacy NULL-tenant rows inaccessible to ordinary tenants.
- The fresh-install `backend/prisma/central_schema.sql` instead creates only `central_kyc_records_platform_admin`, which requires `jwt.claims.is_platform_admin = true`; it does not create the tenant policy.
- `backend/db-migrations/20261128_central_rls_policy_completion.sql` also creates the platform-admin-only policy, but drops `central_kyc_records_policy` and `central_kyc_records_platform_admin` only. It does **not** drop the differently named `central_kyc_records_tenant_policy` from the prior KYC migration. PostgreSQL permissive policies combine with OR, so an upgrade path that ran the KYC migration retains tenant access while a fresh bootstrap does not.
- The application KYC helpers continue to use `withTenantRLS`, not `withPlatformAdminRLS`. Consequently a fresh bootstrap's platform-only policy does not match the tenant context used by the tenant-facing KYC helpers: reads return no tenant rows and tenant inserts/updates are rejected by RLS. The additive upgrade path can behave differently because the tenant policy survives.
- `backend/test/central-rls-policy-parity.test.js` checks that each table has an RLS policy and that a platform-admin policy exists; it does not compare policy semantics/catalog state between fresh install and upgrade, nor execute tenant-scoped KYC CRUD. `central-kyc-tenant-isolation.test.js` tests missing tenant argument rejection only, not policy behavior.

**Impact:** Fresh installs and upgraded installations can have different KYC access behavior. The tenant-facing KYC API can fail on a fresh Central database, while the upgrade chain may allow tenant access. This is both a deployment-path parity defect and a security-sensitive authorization contract ambiguity.

**Required owner decision:** Confirm whether tenant HR users are intended to read/write their own tenant's KYC records (as the KYC tenant-isolation migration and current application helpers imply) or whether KYC is strictly platform-admin-only (as the final bootstrap/RLS policy and static test imply). Do not resolve this by silently broadening access.

**Required remediation after approval:** Make fresh bootstrap and every supported upgrade path produce identical, explicit KYC policy semantics. If tenant access is intended, allow only platform admin OR a non-NULL row tenant matching `app.current_tenant`; preserve legacy NULL rows as platform-admin-only. If platform-only is intended, redesign/disable tenant-facing routes and helper calls accordingly. Explicitly drop/recreate all known prior policy names to make the migration idempotent and avoid accidental permissive-policy accumulation.

**Acceptance tests:** Execute both fresh bootstrap and upgrade chain in disposable PostgreSQL; compare `pg_policies` definitions; verify tenant A can access only A's KYC rows, tenant B cannot read/write A or NULL legacy rows, platform admin can access permitted legacy rows, and tenant insert/update behavior matches approved policy. Exercise the actual `withTenantRLS` application helper. Add negative tests for stale/duplicate permissive policy names.

## 4. Test evidence and limits

- `backend/test/central-kyc-tenant-isolation.test.js` only rejects missing tenant arguments.
- `backend/test/central-rls-policy-parity.test.js` uses source regex assertions; it does not parse or execute policies and misses fresh/upgrade semantic drift.
- `backend/test/rls-context.test.js` uses a mocked Prisma transaction and verifies parameter binding / transaction-local settings, not PostgreSQL RLS enforcement.
- No test was executed in this phase. No PostgreSQL database, SQL parser, migration, HTTP server, browser, external KYC provider, backup/restore, deployment, payment, credential or destructive operation was used.

## 5. Status and next work

| Finding | Priority | Phase 81 disposition |
|---|---:|---|
| GAP-0088 | P1 | Open — source-confirmed |
| GAP-0089 | P1 | Open — source-confirmed |
| GAP-0090 | P1 | Open — source-confirmed |
| GAP-0091 | P1 | Open — source-confirmed |
| GAP-0113 | P1 | Open — source-confirmed; runtime datasource effect unknown |
| GAP-0120 | P1 | New — Open; fresh/upgrade Central KYC RLS parity and app-contract defect |

- No existing canonical gap closed. No P0/P1 implementation authorized.
- `copyAllowed=false`; no app source/test/schema/SQL changes. Documentation-only checkpoint; `main` untouched.
- Next: continue Phase 81 with remaining tenant membership / platform privilege / Central RLS findings (GAP-0095 through GAP-0101, GAP-0108 through GAP-0111), then KYC worker/task lifecycle and backup/RLS migration gates. Update the gap matrix and expected-reference manifest with exact source/test evidence before roadmap approval.


---

## Addendum — Phase 81 platform privilege, subscription target and audit-log scope review

### GAP-0095 P1 — tenant-controlled role name can satisfy platform-admin route gate

- `backend/modules/platform/admin.routes.js` defines `superAdmin()` as allowing either `req.user.is_platform_admin` **or** JWT-derived `req.user.role === 'super_admin'`; the router applies this gate to all admin routes.
- `backend/modules/auth/auth.routes.js::signAccessToken` copies `user.role.name` directly into the signed access-token `role` claim. Auth middleware sources `is_platform_admin` from the Central user index, but the second branch still trusts the role claim.
- `backend/modules/roles/roles.routes.js` allows role creation and assignment under ordinary settings permissions. `roles.service.create` accepts any non-empty role name, including `super_admin`; `assignRole` permits assigning a company-owned role to a user in that same company. The permission middleware grants built-in Admin roles access to ordinary settings actions.
- **Disposition:** Open, source-confirmed escalation path; no runtime exploit executed. Require Central `is_platform_admin === true` as the sole platform-admin authority; reserve the role name and prevent tenant role create/update/assignment from manufacturing it. Add regression tests for create, rename, self-assign, re-login and platform endpoint denial.

### GAP-0100 P1 — subscription admin route accepts caller-selected Central tenant ID

- `backend/modules/platform/subscription.routes.js` exposes pricing read/update and invoice/PDF endpoints guarded by `restrictTo('super_admin', 'Admin')`; tenant Admin is therefore accepted.
- `subscription.controller.js::getTenantPricing`, `updateTenantPricing`, `getTenantInvoices` and `downloadInvoicePDF` use the path `req.params.tenantId` as `withTenantRLS` context and do not compare it with `req.user.centralTenantId` or require verified Central platform-admin identity.
- **Disposition:** Open, source-confirmed cross-tenant target-binding defect. Tenant self-service should derive tenant only from authenticated context; cross-tenant admin operations must require Central platform-admin authority and use a separately audited platform-admin RLS path. Add tenant A requesting tenant B read/update/invoice/PDF negative tests.

### GAP-0111 P1 — OTT tenant switch is not bound to authenticated principal or target membership

- `POST /ott/create` is authenticated but accepts body-supplied `userId`, `subdomain` and `accessToken` without binding them to `req.user` or verifying target membership/token claims.
- `POST /ott/exchange` is unauthenticated; it consumes a process-local Map entry, ignores stored subdomain for membership selection, and looks up the stored user ID in the request's current tenant DB by ID + active status only. If no DB or user is found, it returns the client-supplied access token from the OTT record without verifying it in this handler.
- The Map is process-local, so one-time semantics do not extend across replicas/restarts.
- **Disposition:** Open, source-confirmed identity/tenant binding defect; no exploit executed. Bind OTT creation to authenticated principal and a server-resolved target; persist tenant/company/user/audience/expiry; revalidate active approved membership at exchange; never return caller-supplied token fallback; use atomic cross-replica one-time consumption.

### GAP-0108 P1 — audit-log list/count omits company predicate

- Mounted `GET /api/v1/audit-logs/` constructs filters from query parameters and sensitive-action policy but does not add `company_id = req.user.companyId` to the Prisma `where` used by both `count` and `findMany`.
- The same router's `/export` query does include `company_id`, confirming a list/export scope inconsistency.
- **Disposition:** Open, source-confirmed. Add unconditional company scope to list/count and cursor pagination; two-company tests must prove list, count and cursor cannot reveal other-company activity.

No additional gap ID was assigned in this addendum. These findings are source-only; no HTTP request, test execution, database operation or runtime exploit was performed.


---

## Addendum — Phase 81 employee export, branch-link and billing controls

### GAP-0096 P1 — employee CSV export uses view permission, not export permission

- `backend/modules/employees/employees.routes.js` mounts `GET /export.csv` with `checkPermission('employees', 'view')`; the distinct `employees.export` action is not required.
- `employees.controller.js::downloadExportCsv` exports employee names, phone, personal/work email, joining date, DOB, gender, marital status and organization/manager fields. The service call is company-scoped, which is a positive isolation control but does not enforce export authorization.
- **Disposition:** Open, source-confirmed. Require export permission plus explicit sensitive-column policy; test view-only role denial and authorized export by company.

### GAP-0097 P2 — CSV quoting does not neutralize spreadsheet formulas

- The employee CSV serializer wraps values in quotes and doubles embedded quotes only. It does not neutralize formula-leading values (`=`, `+`, `-`, `@`) or leading control/whitespace variants.
- Exported text fields include user-controlled employee names, emails, codes and organization labels.
- **Disposition:** Open, source-confirmed. Add spreadsheet-safe cell encoding and tests for formula prefixes, tabs/CR/LF, whitespace prefixes and embedded quotes while preserving valid data.

### GAP-0098 P2 — WebSocket ticket store is process-local

- `backend/shared/utils/wsTicket.js` stores one-time tickets in a module-local `Map` with 15-second TTL. `server.js` consumes the ticket in the WebSocket upgrade handler.
- The issuing endpoint validates the current workspace membership, a positive control. However, ticket consumption on another replica or after restart cannot see the issuing process's Map entry.
- **Disposition:** Open, source-confirmed multi-replica availability defect; do not describe as a demonstrated authorization bypass. Use a shared atomic one-time store or enforce documented single-replica affinity; test cross-replica consumption, expiry and replay.

### GAP-0099 P2 — public branch-link request lacks requester authorization

- `backend/server.js` mounts public `platform.routes.js`; `POST /link-branch` has no authentication/authorization middleware and accepts `targetTenantId` from the request body.
- `requestBranchLink` checks target tenant existence and that the submitted GSTIN PAN matches the target tenant PAN, then creates a pending link row. It does not prove the requester controls the target tenant or is authorized to request on its behalf.
- **Disposition:** Open, source-confirmed authorization gap. Require verified target-tenant membership or an independently authenticated business-control challenge; test unauthenticated and same-PAN unrelated requester attempts. PAN match is a consistency check, not proof of requester authority.

### GAP-0101 P2 — initial paid activation uses month overflow arithmetic

- `payment.controller.js` initial paid subscription verification computes expiry using `expiry.setMonth(expiry.getMonth() + billingMonths)`.
- The existing `billingRenewal.js::addCalendarMonthsClamped` helper already implements month-end clamping for renewal periods, but the initial activation path does not use it.
- **Disposition:** Open, source-confirmed date arithmetic inconsistency. Adopt one owner-approved billing calendar/timezone policy for initial and renewal activation; test Jan 29/30/31, leap years, multi-month durations and timezone boundaries. No payment was performed.

### GAP-0110 P2 — invalid-signature billing events are unattributed to tenant

- `billingLogger.logInvalidSignature` calls in invoice and subscription verification paths pass gateway/request but omit `tenantId`; `billingLogger.log` defaults tenantId to NULL and persists that value.
- Central billing_events RLS intentionally makes NULL/global rows platform-admin-only. These invalid-signature events therefore lose tenant attribution even when the handler has resolved an invoice/order tenant.
- **Disposition:** Open, source-confirmed audit-attribution gap. Pass only the server-resolved tenant ID where it is trustworthy; do not accept a caller-supplied tenant ID. Test invoice and subscription invalid-signature event attribution and global-event handling.

No additional gap ID was assigned. These are source-level findings only; no test, runtime request, database, SQL, payment or provider operation was executed.
