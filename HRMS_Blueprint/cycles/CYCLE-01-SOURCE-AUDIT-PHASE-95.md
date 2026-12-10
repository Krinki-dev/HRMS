# Cycle 01 — Phase 95: P1 Central authority, OTT and RLS policy reconciliation

**Date:** 2026-12-01  
**Repository:** Krinki-dev/HRMS  
**Branch:** architecture/postgres-tenant-isolation  
**Scope:** Static source/SQL/test review for cross-tenant subscription administration, one-time tenant-switch tokens, Central KYC RLS policy parity and customer-managed DB gating. No tests or database operations.

## 1. Executive result

Phase 95 re-fetched the subscription admin routes/controller, auth middleware, OTT endpoints, Central RLS helper, bootstrap/upgrade SQL, KYC data helper and storage resolver. Four canonical findings were refined: GAP-0100, GAP-0111, GAP-0120 and GAP-0042.

No new GAP ID was created and no finding was closed. The current branch source shows three high-impact security boundaries that remain unresolved:
1. subscription admin routes rely on JWT role strings and caller-supplied path tenant ID rather than Central platform-admin authority;
2. OTT creation accepts caller-supplied identity/token material and unauthenticated exchange can return the supplied access token;
3. Central KYC bootstrap and upgrade policies disagree, while application KYC helpers use tenant-scoped RLS context.

## 2. GAP-0100 — Subscription admin cross-tenant authority

subscription.routes.js protects admin subscription GET/PATCH/invoice/PDF routes using restrictTo('super_admin', 'Admin'). The middleware's restrictTo implementation checks only req.user.role; it does not check the Central-derived req.user.is_platform_admin.

The controller reads req.params.tenantId and passes it directly to withTenantRLS(centralPrisma, tenantId, ...). The auth middleware validates the signed session against the current request tenant, but the subscription controller does not bind the path tenant to that authenticated tenant or require Central platform-admin authority.

**Risk:** an account with an accepted role string may be able to select another tenant's RLS context through the path parameter. The source path is clear; no live cross-tenant request was performed.

**Acceptance:** platform-wide subscription administration must require Central-verified is_platform_admin === true. Tenant self-service must derive tenant ID from the signed/resolved identity. Add two-tenant negative tests for ordinary Admin, legacy super_admin role with Central flag false, wrong path tenant, invoice list and invoice PDF.

## 3. GAP-0111 — OTT tenant-switch token integrity

The auth router implements:
- POST /ott/create with authentication, but accepts userId, subdomain and accessToken from the request body and stores them without comparing them with req.user or a verified target membership;
- an in-memory process-local Map with 60-second expiry;
- unauthenticated POST /ott/exchange, which consumes the token once;
- if the target-host DB user lookup fails or req.db is absent, exchange returns record.accessToken directly.

The one-time consume behavior is positive but does not repair the identity-binding defect or multi-replica limitation. A client-supplied raw access token must never become the fallback credential returned by exchange.

**Acceptance:** create OTT only from server-resolved identity/membership; store no caller-supplied access token; bind intended target tenant/subdomain and audience; revalidate active membership on exchange; never fall back to a supplied credential; use shared atomic one-time storage or prove sticky routing. Add forged user/token, wrong target, expired, replay and multi-replica tests.

## 4. GAP-0120 — Central KYC RLS policy mismatch

Current source comparison shows the final bootstrap and post-completion KYC policy are both platform-admin-only: central_schema.sql creates central_kyc_records_platform_admin, and 20261128_central_rls_policy_completion.sql drops/recreates that same policy. The intermediate 20261125_central_kyc_tenant_isolation.sql temporarily installs a tenant-context policy; the later completion migration supersedes it.

The unresolved issue is helper/policy compatibility: centralDb.js performs KYC lookup/create/upsert/link using withTenantRLS, not withPlatformAdminRLS. Under the final platform-admin-only policy, these helper calls are not authorized unless platform-admin context is supplied. This is a source-level policy/helper mismatch, not a live catalog result.

A separate fresh-install/upgrade schema mismatch remains: central_schema.sql declares aadhaar_hash TEXT NOT NULL UNIQUE, while the migration drops the global unique constraint and creates a composite (tenant_id, aadhaar_hash) index. Therefore the final policy semantics are aligned, but uniqueness/index semantics are not.

**Acceptance:** owner must decide tenant-HR versus platform-only KYC access. Align bootstrap, all upgrade migrations and helper transaction context. Test pg_policies, uniqueness/index definitions, tenant A/B, legacy NULL rows, platform-admin behavior and helper CRUD using the actual non-owner/non-BYPASSRLS application role on disposable PostgreSQL.

## 5. GAP-0042 — Customer-managed DB connection gate

Registration preflight checks CUSTOMER_DATABASE_CONNECTIONS_ENABLED, but resolveTenantStorageTarget itself accepts external_cloud and local modes based on tenant metadata and does not consult that feature flag. The flag therefore protects only callers that explicitly enforce it. The resolver has multiple consumers (auth resolution, tenant middleware and provisioning paths) whose complete gate coverage and deployment egress restrictions must be inventoried.

**Acceptance:** every path that can resolve or connect to customer-managed storage must enforce the feature flag and network egress policy. Prove disabled modes never open a connection; test loopback, link-local and metadata destinations without making external network requests.

## 6. Test evidence and limitations

The current test inventory includes Central RLS tenant isolation tests and auth middleware integration tests, but no dedicated subscription admin cross-tenant authorization test, OTT security test, or KYC pg_policies clean-install/upgrade parity test was found. The RLS test's positive coverage for tenant_modules does not establish KYC policy behavior.

No tests were run. No live HTTP request, Central database connection/catalog query, SQL execution or migration was performed. Source and SQL files were inspected only.

## 7. Safety and disposition

No application source, test, Prisma schema, SQL or migration file was changed. Only audit documentation was updated. No server boot, HTTP/browser request, database operation, SQL execution, migration, backup/restore, deployment, payment/provider call, credential access or destructive operation occurred. main remains untouched; copyAllowed=false.

**Phase 95 conclusion:** cross-tenant platform authority, OTT credential integrity and Central KYC policy parity remain release-blocking security work. Full audit and release readiness remain In Progress.
