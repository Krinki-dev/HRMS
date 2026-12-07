# Production Readiness Checkpoint — PostgreSQL Baseline and Tenant Storage

**Checkpoint date:** 2026-12-07  
**Working branch:** `architecture/postgres-tenant-isolation`  
**Checkpoint commit before this note:** `c6fd4925032e102e4178dcb039efe22a72179fed`

## Status

| Work item | Status | Notes |
|---|---|---|
| Step 1 — backend test stabilization | COMPLETE (last verified 312/312) | Backend tests and PostgreSQL integration workflow passed in the prior checkpoint. |
| Step 2 — canonical PostgreSQL migration baseline | **PENDING — CI verification not run** | Baseline workflow has been strengthened, but no successful run/artifact has been verified for the latest workflow commit. User is not required to run this manually; resume verification when automated execution is available. |
| Step 3 — tenant storage provisioning and migration | IN PROGRESS / NEXT | Storage policy and routing exist; actual safe schema provisioning, data-copy, verification, cutover, and rollback are not yet implemented end-to-end. |

## Step 2 — pending verification

Workflow: `.github/workflows/postgres-baseline.yml`  
Latest known workflow change: `c6fd4925032e102e4178dcb039efe22a72179fed`

The workflow is designed to generate and validate a PostgreSQL 16 baseline against a disposable database. Its success and artifact contents have **not** been confirmed. Do not mark Step 2 complete, adopt a generated baseline, or claim a production migration is ready until the workflow has run successfully and its artifact has been reviewed.

This is an automated CI verification dependency, not a request for the project owner to perform a local test.

## Step 3 — verified implementation gaps

1. `backend/shared/utils/tenantStorageConfig.js` defines the intended allocation policy:
   - Free/Trial managed-cloud tenants: shared `public` schema.
   - Paid managed-cloud tenants: UUID-derived dedicated schema.
   - Customer-managed PostgreSQL: dedicated database mode.
2. `backend/shared/utils/tenantStorageResolver.js` only resolves an already-classified, READY tenant to a connection target. It intentionally does not create or alter schemas.
3. `backend/modules/platform/tenantMigrationInventory.js` is a read-only inventory tool. Its output explicitly reports `inventoryOnly: true` and `copyAllowed: false`.
4. `backend/db-migrations/20261124_tenant_storage_lifecycle.sql` adds lifecycle metadata only; its own header says it does not provision or move tenant data.
5. `backend/db-migrations/20261126_tenant_provisioning_leases.sql` adds durable lease metadata only; it does not provision, retry, activate, or migrate tenants.
6. `backend/shared/middleware/tenantSession.js` is intentionally a no-op for tenant-data RLS. The current architecture routes tenant operational data through a tenant-specific database/schema target. Central-platform RLS is separately scoped using `backend/shared/utils/rlsContext.js`. Do not add a bare `SET LOCAL` middleware call; it would not scope later pooled queries.
7. Customer-managed database routing remains feature-gated by `CUSTOMER_DATABASE_CONNECTIONS_ENABLED`. Do not enable it until outbound-network/SSRF controls are implemented and verified.

## Next implementation sequence

1. Finish Step 2 automatically in CI and review the generated baseline before adoption.
2. Implement an idempotent, lease-protected schema provisioner for a disposable PostgreSQL 16 test database.
3. Add integration tests for concurrent claims, partial failure/retry, schema ownership/permissions, and tenant-to-schema routing.
4. Implement a staged copy/verification/cutover/rollback workflow only after inventory blockers are zero and schema baseline is approved.
5. Keep customer-managed database mode disabled until destination validation, DNS/IP revalidation, outbound egress restrictions, secret handling, and connection limits are verified.

## Safety boundary

Work is confined to `architecture/postgres-tenant-isolation`. Do not change `main`, connect to or modify production infrastructure, or use production credentials as part of these tasks. Destructive reset/reseed experiments are permitted only against disposable test databases.
