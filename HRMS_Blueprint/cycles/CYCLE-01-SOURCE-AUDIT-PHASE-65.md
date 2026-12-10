# Cycle 01 — Phase 65 source audit: tenant datasource propagation into KYC worker

**Date:** 2026-11-30  
**Repository:** `Krinki-dev/HRMS`  
**Branch:** `architecture/postgres-tenant-isolation`  
**Starting HEAD:** `35a86dc2febe1cf3f5c79f54db569e5388b8dd52`  
**Scope:** Trace tenant database resolution through request middleware into both mounted KYC start routes and the in-process worker; inspect Prisma datasource contract, schema defaults and test coverage. Documentation-only.

## 1. Executive result

- Verified the starting branch HEAD was identical to the prior Phase 64 final commit.
- **Added GAP-0113 P1 — KYC worker reconstructs tenant datasource from an undocumented Prisma property and falls back to a non-tenant datasource.**
- Tenant middleware resolves the correct classified tenant target through `resolveTenantStorageTarget`, creates/caches a Prisma client with that target URL, and assigns it to `req.db`. It does not attach the resolved URL to a supported request-level property.
- Both mounted KYC start routes then inspect `req.db._datasources?.db?.url`. This is not a documented Prisma Client API. The official Prisma v6 Client reference documents passing `datasources.db.url` into the constructor as an override, not retrieving the active URL through `_datasources`.
- If that undocumented property is absent, the root route falls back to `DEV_TENANT_DATABASE_URL`; the nested route falls back to `DATABASE_URL`, then `DEV_TENANT_DATABASE_URL`. The operational Prisma schema itself declares `DEV_TENANT_DATABASE_URL` as its default datasource.
- The queue constructs a second PrismaClient from the selected URL. The worker uses that client to read CAPTCHA/OTP/confirmation input and update task status/result. It does not reuse the original tenant-scoped `req.db`.
- A wrong fallback can therefore send a tenant's worker activity to a shared/default database instead of the tenant storage selected by middleware. The worker's `findUnique(id)` input poll and ID-only task updates are not company-scoped. A cross-tenant data read was not runtime-demonstrated; the concrete finding is the datasource-boundary defect and potential wrong-database task access/failure.
- No tests executed and no runtime environment was available to establish whether the undocumented property happens to exist in the deployed generated client. The risk is source-confirmed, runtime effect remains unverified.

## 2. Source trace

### 2.1 Request middleware — correct target is resolved

- `backend/server.js` mounts `tenantMiddleware` before module routes under `/api/v1`.
- `backend/shared/middleware/tenant.js::resolveTenantDB` calls `resolveTenantStorageTarget(tenant, ...)`, then calls `getTenantDB(target.databaseUrl)`.
- `getTenantDB(databaseUrl)` constructs `new PrismaClient({ datasources: { db: { url: databaseUrl } } })` and caches the client by the exact URL.
- Production tenant resolution loads Central tenant storage fields and rejects missing/unclassified/not-ready storage through `tenantStorageResolver`; the resolver enforces shared/public, dedicated-schema-by-tenant-UUID and dedicated-database constraints.
- However, middleware only assigns the client to `req.db` and the non-secret tenant metadata to `req.tenant`. It does not pass the already resolved `target.databaseUrl` forward to the KYC queue.

### 2.2 Both KYC start routes — unsupported datasource introspection

- Root route: `backend/modules/automation/automation.routes.js::POST /kyc/start-otp` sets:
  `req.db._datasources?.db?.url || process.env.DEV_TENANT_DATABASE_URL`.
- Nested route: `backend/modules/automation/kyc/kyc.routes.js::POST /start-otp` sets:
  `req.db?._datasources?.db?.url || process.env.DATABASE_URL || process.env.DEV_TENANT_DATABASE_URL`.
- Both routers are mounted by `backend/modules/automation/index.js` under distinct route prefixes and are active through the standard server mount.
- The two fallback chains differ. Neither proves that the selected URL equals the tenant URL that was used to construct `req.db`.
- The exact package lock resolves `@prisma/client` to **6.19.3**. Prisma's v6 Client reference documents supported datasource override through constructor `datasources: { db: { url } }` (and `datasourceUrl` from v5.2); it does not document a public `_datasources` getter. Reference: https://www.prisma.io/docs/orm/v6/reference/prisma-client-reference
- The operational `backend/prisma/schema.prisma` datasource default is `env("DEV_TENANT_DATABASE_URL")`. The checked-in `backend/.env.example` does not declare either `DEV_TENANT_DATABASE_URL` or `DATABASE_URL`; deployment values were not inspected.

### 2.3 Queue and worker — second client used for operational task state

- `automation.queue.js::runWorker` creates a new tenant Prisma client from the supplied `dbUrl`. If no URL is supplied, it passes `db: null`.
- `kyc.worker.js::run` uses `helpers.db || new PrismaClient()`. Its worker Prisma client is used by `pollForInput` to `findUnique({ where: { id: taskId } })`, to clear CAPTCHA/OTP/confirmation input, and to update task status, captcha image and result data.
- `automation.queue.js::updateTask` updates by task ID only; `addTaskLog` inserts task logs. These operations execute against the second client, not the original `req.db`.
- The worker separately writes the KYC record to Central using the immutable `centralTenantId` passed in the queue payload. That Central tenant attribution is a positive control and does not repair the wrong operational task datasource.
- If the fallback database does not contain the task UUID, worker polling fails with “Task not found”; failure status updates may also fail because they target that same database. If the fallback database contains a matching task ID, worker input and task updates could target that row without a company predicate. No such collision or cross-tenant read was observed.

## 3. New risk

### GAP-0113 — P1 — KYC worker can be routed to a fallback database instead of the resolved tenant database

- **Status:** Open — source-confirmed datasource propagation defect; runtime effect not tested.
- **Affected paths:** Root Automation KYC and nested KYC start routes; Automation queue; KYC worker.
- **Root cause:** Middleware resolves the tenant database but exposes only a Prisma client. Routes attempt to recover the URL through undocumented `req.db._datasources`; fallback environment variables are not guaranteed to represent the resolved tenant target.
- **Impact:** KYC task polling, input handling, task status, logs and result persistence may execute against a default/development/shared database rather than the tenant's approved storage. This breaks tenant storage routing and creates a potential cross-company task access surface because worker task reads/updates use task ID without company scope.
- **Required fix direction:** Propagate an explicit, trusted server-side tenant datasource handle from the same resolver that created `req.db`; do not inspect Prisma private internals and do not fall back to global/default environment URLs in tenant-bound worker execution. Prefer a controlled tenant DB client/handle or explicit immutable resolved target, with lifecycle/pooling semantics documented. Fail closed if tenant datasource context is unavailable.
- **Acceptance tests:** For shared-schema, dedicated-schema, dedicated-database, external-cloud and local modes, assert the exact resolved target used by request and worker. Prove both mounted KYC start routes enqueue the same resolved tenant target; ensure no `DATABASE_URL` or `DEV_TENANT_DATABASE_URL` fallback can be used for a tenant-bound job; simulate missing target and assert fail-closed before enqueue; prove cross-company task IDs cannot be read/updated; test client pooling/disconnect lifecycle and multi-tenant concurrency.
- **Verification:** Static branch-source trace and official Prisma v6 API documentation comparison only. No runtime property probe or tests executed.

## 4. Existing control and related risks

- The tenant resolver's storage-tier and ready-status checks remain a positive control and should not be bypassed.
- GAP-0061 P1 remains separate: even after datasource propagation is corrected, the in-memory queue still lacks durable recovery and global concurrency.
- GAP-0088 P1 and GAP-0089 P1 remain separate: sensitive task response access and ID-only cancellation need their own authorization/output controls.
- No existing GAP is closed by this finding; no owner-approved storage architecture decision is changed.

## 5. Verification and safety

- Branch tree/source references were fetched from the working branch. `backend/package-lock.json` pins `@prisma/client` to 6.19.3.
- No tests, runtime requests, deployed environment inspection, CI, database queries, SQL/DDL, migrations, deployments, backups, payments, provider calls, credential changes or destructive operations were performed.
- No application source or test files changed. Only audit documentation is being updated.
- `main` untouched.
- Next batch: inventory remaining direct `audit_logs`, `billing_events`, `payment_webhook_events` and raw SQL writers on the branch; complete route/company authorization matrix and expected-reference ledger; then consolidate and independently verify the implementation roadmap. Application implementation remains blocked until audit and roadmap verification are complete.
