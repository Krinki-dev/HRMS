# Cycle 01 — Phase 103: P1 tenant provisioning recovery and lifecycle acceptance review

**Date:** 2026-12-01  
**Repository:** Krinki-dev/HRMS  
**Branch:** architecture/postgres-tenant-isolation  
**Scope:** Static source/test review of tenant registration, provisioning lease, operational seed transaction, activation and failure recovery. No signup request or database operation.

## 1. Executive result

Phase 103 re-fetched platform.service registration lifecycle, Central provisioning lease migration, auth-provisioning-readiness tests and tenant-provisioning-lease-schema tests. GAP-0004 and GAP-0005 were refined.

The current code has useful safety controls:
- target PostgreSQL connection and minimum schema preflight before Central tenant insert;
- a 30-minute provisioning lease with opaque token and attempt counter;
- inactive Central user-index entry until operational seed succeeds;
- company, role and admin-user creation in one operational transaction;
- failure state set to failed/inactive and lease cleared;
- activation guarded by the live lease token and expiry, with tenant and Central user-index activation in a Central transaction.

However, no recovery worker or admin retry path reclaims expired/failed provisioning records. A process crash after Central insert but before completion can leave a provisioning tenant that blocks a new registration with the same subdomain/email. Existing tests are source-pattern assertions and schema assertions, not lifecycle execution.

No new finding was created and no finding was closed.

## 2. GAP-0004 — Signup/provisioning lifecycle

The registerTenant path:
1. validates required company/admin/consent data and normalized identifiers;
2. blocks local/external customer DB signup unless the feature flag is enabled;
3. builds a storage descriptor and preflights the target database/minimum launch tables;
4. inserts the Central tenant as inactive/provisioning with a 30-minute lease and inactive central_user_index row;
5. atomically seeds company, Super Admin role and admin user in one operational Prisma transaction;
6. marks a failed seed as failed/inactive and clears the lease;
7. activates the tenant and Central index only if the original lease token is still current and unexpired.

This is materially stronger than a one-shot schema clone. It still lacks a real end-to-end proof against disposable Central and operational PostgreSQL, including first login and failure injection. The paid shared-to-dedicated promotion/copy/cutover/rollback lifecycle is not implemented/proven by this registration path.

**Acceptance:** run real disposable DB signup in managed shared and dedicated customer-managed modes; inject failures before/after Central insert, operational seed and activation; prove rollback/retry, inactive index and no duplicate tenant/company/user. Test first authenticated request after activation. Separately design and verify paid promotion before enabling paid activation.

## 3. GAP-0005 — Provisioning recovery/reclaim

The lease metadata and initial failure handling exist, but the reviewed source has no background recovery worker, expired-lease claim operation or admin recovery endpoint. The lease migration explicitly says it does not claim/retry tenants by itself.

If the process crashes after Central tenant insert and before the request reaches the seed-failure handler, the record can remain inactive/provisioning until lease expiry. No code reclaims it. If the handler catches a seed failure, it changes the row to failed and clears the lease; a new registration with the same subdomain/email will still conflict because duplicate checks include non-deleted failed records. No safe retry or compensation path is present.

**Test coverage:** auth-provisioning-readiness.test.js reads source and asserts patterns; tenant-provisioning-lease-schema.test.js verifies Central schema/migration fields and additive behavior. Neither runs actual signup, injects a process crash or exercises recovery/reclaim.

**Acceptance:** implement a durable recovery state machine with conditional expired-lease claim, fresh token, attempt counter, bounded backoff, seed-state inspection, idempotent resume/compensation and audited admin recovery. Test process crash at each lifecycle boundary, duplicate signup, expired lease, concurrent reclaim, partial seed and no duplicate records.

## 4. Safety

No application source, test, Prisma schema, SQL or migration file was changed. Only audit documentation was updated. No tests, signup, server boot, HTTP request, database connection/catalog query, SQL execution, migration, deployment, payment/provider call, credential access or destructive operation occurred. main remains untouched; copyAllowed=false.

**Phase 103 conclusion:** provisioning preflight/lease/atomic seed/guarded activation are partially implemented; durable recovery and real lifecycle acceptance remain open. Full audit and release readiness remain In Progress.
