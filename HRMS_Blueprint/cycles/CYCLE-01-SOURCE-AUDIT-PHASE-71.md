# Cycle 01 — Phase 71 source audit: tenant datasource lifecycle and client pooling

**Date:** 2026-11-30  
**Repository:** Krinki-dev/HRMS  
**Branch:** architecture/postgres-tenant-isolation  
**Starting HEAD:** 6f0c3984a2e02afbb4630923a454a44fb176f508  
**Scope:** Static trace of tenant and Central Prisma client creation, request datasource resolution, auth-time temporary clients, background queue/worker handoff and client cleanup. No runtime or database operations.

## 1. Executive result

- Verified the branch was identical to the Phase 70 handoff HEAD before this phase.
- Revalidated **GAP-0113 P1**: the tenant middleware resolves the approved storage URL and constructs `req.db`, but it does not expose the resolved storage target/URL as an explicit trusted request context. Both mounted KYC start routes attempt to read undocumented Prisma private state `req.db._datasources?.db?.url`; if unavailable, they fall back to environment URLs. The queue constructs a second Prisma client from that URL, and the worker creates a default `new PrismaClient()` if the queue provides no DB handle.
- **New GAP-0116 P2:** tenant Prisma clients are cached forever in an unbounded process-local map keyed by the full database URL. Paid dedicated-schema URLs are unique per tenant because the schema query parameter is tenant-specific; customer-managed dedicated databases are also unique. No eviction, idle timeout, reference counting, max-client bound or exported shutdown/disconnect-all path exists. Aggregate client pools can grow with the number of distinct tenant targets and exhaust database connections/resources. No live exhaustion is demonstrated.
- Three independent Central Prisma client singletons are present in the standard process: `centralPrisma.js`, `auth.js:getCentralClient()`, and `tenant.js:getCentralDB()`. They point to the same `CENTRAL_DATABASE_URL` but maintain separate Prisma client/pool lifecycles. This increases the fixed Central connection budget and complicates lifecycle/metrics; consolidate behind one shared factory/singleton.
- Auth routes create temporary tenant Prisma clients for selected lookup/OTP/refresh/password-reset paths and generally disconnect them on completion/error. These are bounded request lifecycles by intent, but cleanup is not uniformly expressed through one helper; preserve a finally-based cleanup contract in acceptance tests.
- `tenantSessionMiddleware` is intentionally a no-op: request operational data is routed to tenant-specific database/schema clients, while RLS-protected Central tables are queried through `withTenantRLS` / `withPlatformAdminRLS` transactions. This is not classified as a missing tenant RLS operation.
- No existing finding closed. No runtime or tests were executed.

## 2. Request datasource resolution

### 2.1 Tenant middleware

- `backend/shared/middleware/tenant.js` uses `resolveTenantStorageTarget` to validate a tenant's classified/ready PostgreSQL target, then calls `getTenantDB(target.databaseUrl)`.
- The resolver returns an immutable descriptor containing Central tenant ID, engine, storage tier/status, db mode, schema name and database URL.
- The middleware discards that descriptor after extracting `databaseUrl`; it stores only `req.db` and a reduced `req.tenant` object. There is no explicit trusted `req.tenantStorageTarget` or datasource handle for downstream workers.
- `getTenantDB` keys the process map by the complete URL (including schema query parameter), returns an existing client for that exact URL, or creates and stores a new `PrismaClient`.
- Known tenant records fail closed when storage is unclassified or not ready. Development root-host auth routes deliberately have `req.db = null` so auth can resolve a tenant by email; this is a designed exception, not a tenant fallback for a resolved operational request.

### 2.2 Central RLS boundary

- `tenantSessionMiddleware` explicitly documents why it does not issue a standalone `SET LOCAL`: middleware's implicit transaction would end before route queries, and the inspected RLS policies are on Central tables, not tenant operational tables.
- Central data access in inspected auth, KYC, subscription and platform services uses `centralPrisma` with `withTenantRLS` or `withPlatformAdminRLS` for the same transaction.
- `req.tenant.id` is Central `tenants.id`; `req.user.companyId` is operational `companies.id`. The explicit identity helpers preserve this distinction.

## 3. GAP-0113 revalidation — KYC worker datasource propagation

- Root automation route `backend/modules/automation/automation.routes.js` reads `req.db._datasources?.db?.url || DEV_TENANT_DATABASE_URL`.
- Nested KYC route `backend/modules/automation/kyc/kyc.routes.js` reads `req.db?._datasources?.db?.url || DATABASE_URL || DEV_TENANT_DATABASE_URL`.
- Neither route obtains a supported public datasource URL from the storage resolver. Prisma private internals are not a supported contract.
- `automation.queue.js` creates another client from `payload.dbUrl`; when absent it sets `db = null`, and worker helper functions become no-ops.
- `kyc.worker.js` then uses `db || new PrismaClient()`. The operational schema datasource default is `DEV_TENANT_DATABASE_URL`. Task polling and some task updates are by task ID without a company predicate.
- The queue is process-local and is not durable across restarts (GAP-0061 remains open); GAP-0088 and GAP-0089 remain separate KYC authorization/scope concerns.
- No runtime cross-tenant access was demonstrated. GAP-0113 remains Open.

## 4. GAP-0116 — unbounded tenant Prisma client cache

- **Priority:** P2
- **Status:** Open — source-confirmed unbounded client lifecycle; runtime scale impact not measured
- **Module / stream:** Tenant routing / Prisma connection pooling / process lifecycle
- **Evidence:** `backend/shared/middleware/tenant.js:19-32` (`dbPool`, `getTenantDB`); `backend/shared/utils/tenantStorageResolver.js:53-127`; `backend/shared/utils/tenantStorageConfig.js:80-112`; Central client factories in `backend/shared/utils/centralPrisma.js`, `backend/shared/middleware/auth.js:7-19`, and `backend/shared/middleware/tenant.js:33-44`.
- **Finding:** `dbPool` retains one PrismaClient per unique full database URL indefinitely. Tenant-specific schema URLs differ by the `schema` parameter; dedicated customer databases differ by host/database credentials. The map has no upper bound, idle eviction, reference count, disconnect-all export or server shutdown cleanup. Each client owns its own connection-pool lifecycle. In addition, the process constructs three separate Central Prisma singletons for the same Central database URL.
- **Impact:** As the number of distinct paid/customer-managed tenant targets grows, cached Prisma clients and their potential connection pools can grow without bound. This can consume application memory and exhaust PostgreSQL connection capacity; the exact rate depends on traffic, Prisma pool behavior and deployment sizing. No runtime exhaustion or production incident is claimed.
- **Required fix direction:** Define a connection budget per process and per database; centralize Central client creation; implement bounded tenant-client lifecycle (for example, safe idle eviction with active-use protection and explicit disconnect); cap per-client pool size where supported; expose health/metrics; add graceful shutdown that disconnects all clients. Do not evict a client while an in-flight request/job is using it.
- **Acceptance tests:** simulate many distinct schema/database URLs and prove the active client count remains bounded; verify idle eviction disconnects clients and active requests are not interrupted; verify shutdown disconnects all tenant and Central clients; assert request and KYC worker use the same resolved datasource descriptor; exercise concurrent requests across shared, dedicated-schema, dedicated-database, external-cloud and local modes; assert no fallback to global/default URLs.

## 5. Auth and background lifecycle observations

- Auth root-host flows intentionally resolve Central membership first, then create a temporary tenant client from the resolver's returned URL. Inspected lookup-companies, send-OTP, refresh and forgot-password paths include explicit disconnects, although patterns vary (immediate, delayed or finally-based).
- Platform admin notification routes also create temporary tenant clients and disconnect in `finally` blocks.
- Signup validation and seed paths create temporary Prisma clients; verify every branch disconnects, including failures and exceptions, as part of GAP-0005 provisioning recovery acceptance.
- Server startup starts the in-process Automation queue and Billing cron. No explicit process signal handler or shared Prisma client shutdown registry is present in the inspected server/client factory paths.
- The queue remains process-local and has no durable task recovery; this remains GAP-0061 and is not duplicated by GAP-0116.

## 6. Verification and safety

- Starting HEAD verified identical to `6f0c3984a2e02afbb4630923a454a44fb176f508`.
- Enumerated 138 backend module/shared JavaScript paths (excluding generated client artifacts and tests) to target datasource and client-factory review; key auth, tenant, platform and automation files were inspected directly.
- No tests, Prisma validation, runtime requests, DB connection probes, database catalog queries, SQL/DDL/migrations, backup/restore, deployment, provider calls, payments, credentials or destructive operations.
- No application source/test/schema/SQL changes. Documentation only. `main` untouched.
- GAP-0113 remains open; GAP-0061, GAP-0005, GAP-0088 and GAP-0089 remain open. No existing finding closed.
- Next: finish active scalar-reference writer/reader coverage and complete the expected-reference ledger; then consolidate and independently verify the migration-ready manifest and final implementation roadmap. Keep inventory copy disabled and application implementation blocked until the full audit and roadmap verification are complete.
