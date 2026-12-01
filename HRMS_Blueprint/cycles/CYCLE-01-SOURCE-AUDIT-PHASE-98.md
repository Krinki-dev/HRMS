# Cycle 01 — Phase 98: P1 Employee nested ownership and KYC queue durability review

**Date:** 2026-12-01  
**Repository:** Krinki-dev/HRMS  
**Branch:** architecture/postgres-tenant-isolation  
**Scope:** Static source/test review for Employee nested-resource parent ownership, Automation queue recovery and KYC worker datasource propagation. No tests or runtime/database operations.

## 1. Executive result

Phase 98 re-fetched Employee extended routes/controllers/services, Automation queue and KYC worker, tenant middleware and the current ownership test inventory. Three canonical findings were refined: GAP-0082, GAP-0061 and GAP-0113.

No new finding was created and no finding was closed. The current source confirms that nested Employee endpoints pass the URL employee ID directly into child services without first checking that the parent employee belongs to the authenticated company. The KYC queue is process-local and its startWorker function does not recover persisted tasks; KYC workers can construct a default Prisma client if the queue does not inject a database.

## 2. GAP-0082 — Employee nested-resource parent ownership

The mounted Employee routes expose nested address, education, family/nominee and previous-employment resources. The extended controller passes req.params.id to the child service. The service methods query child tables by employee_id (and child ID where applicable) but do not resolve the parent employee against req.user.companyId.

The routes enforce module permission and authentication, but that does not establish object-level ownership. In a shared operational database, a caller who can supply another company's employee UUID may reach child records unless a separate parent guard exists. No such guard was found in the reviewed route/controller path.

**Test coverage:** current ownership-regression.test.js covers selected core Employee bank/document child operations, not the extended addresses/education/family/previous-employment route set.

**Acceptance:** add a shared parent employee guard using employee ID + authenticated company + active state before every nested read/write/bulk operation. Add two-company API tests for all nested resources and assert no foreign data or mutation.

## 3. GAP-0061 — KYC queue durability and recovery

automation.queue.js holds taskQueue and activeWorkers in process memory. enqueue pushes a task to the local array and starts processQueue. startWorker only logs concurrency and returns; it does not query persisted automation_tasks or reclaim rows left pending/running after process restart. Concurrency is local to one process, not globally coordinated.

The database task row is created by the route before enqueue, so a process crash between persistence and processing can leave a task row that is never picked up. In-memory queued tasks are lost on restart.

**Test coverage:** no queue restart/recovery/lease/multi-replica test was found in the current backend test inventory.

**Acceptance:** durable database-backed claims/leases, conditional status transitions, stale-task recovery, idempotent retries, global concurrency control and graceful shutdown. Test crash/restart, duplicate delivery, lease expiry, multiple replicas and terminal/retryable task completion.

## 4. GAP-0113 — KYC worker datasource propagation

The root Automation KYC start path inspects req.db._datasources and falls back to DEV_TENANT_DATABASE_URL. The nested KYC route also derives a URL through private Prisma internals and has its own environment fallback. automation.queue.js creates a second PrismaClient from payload dbUrl. kyc.worker.js falls back to new PrismaClient() if no database handle is injected.

Tenant middleware has already resolved req.db for the request, but the supported tenant storage descriptor is not explicitly propagated through the queue. Private Prisma internals and generic environment defaults are not a safe datasource contract for multi-tenant worker execution.

**Acceptance:** expose an immutable, supported storage descriptor from tenant middleware; carry Central tenant ID, operational company ID and exact resolved datasource into persisted task context; reject missing context rather than use a default DB; inject the intended client into the worker. Add two-tenant routing, restart/retry and missing-context tests.

## 5. Test evidence and limitations

- ownership-regression.test.js includes selected Employee bank/document parent checks but not the extended nested-resource route tree.
- tenant-provisioning-lease-schema.test.js verifies lease schema fields, not the KYC automation queue's runtime task leases/recovery.
- No dedicated automation queue recovery, KYC worker tenant datasource or Employee extended parent-ownership integration test was found.

Tests were inspected, not executed. No server boot, HTTP request, DB connection, task enqueue, worker execution or migration was performed.

## 6. Safety

No application source, test, Prisma schema, SQL or migration file was changed. Only audit documentation was updated. No tests, server boot, HTTP/browser request, database/catalog operation, SQL execution, migration, worker execution, backup/restore, provider call, payment, deployment, credential access or destructive operation occurred. main remains untouched; copyAllowed=false.

**Phase 98 conclusion:** Employee nested-resource ownership, durable KYC queue recovery and explicit worker datasource propagation remain Open/In Progress. Full audit and release readiness remain In Progress.
