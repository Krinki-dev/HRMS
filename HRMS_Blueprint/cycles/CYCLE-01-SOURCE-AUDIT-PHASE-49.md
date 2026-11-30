# Cycle 01 — Phase 49 Source Audit: Platform Tenant Administration and Company Configuration

**Date:** 2026-11-30  
**Branch:** `architecture/postgres-tenant-isolation`  
**Scope:** Static review of platform admin tenant listing/update/configuration handlers, platform plan/document-review authorization gates, subscription admin route bindings, selected Central raw SQL construction, and operational notification configuration ownership.  
**Method:** Source inspection only. No HTTP requests, tests, database connections, configuration writes, payments, or deployment operations were performed.

## 1. Executive result

One additional company-boundary issue was identified:

- **GAP-0103 (P2) — Platform tenant notification administration selects an arbitrary operational company configuration and can substitute a Central tenant ID for a company ID.** The platform admin GET, PUT and test-email handlers use `notification_config.findFirst()` without a company predicate. The create path uses `companies.findFirst()` and, if no company is found, falls back to the URL's Central `tenantId` as `notification_config.company_id`. Under the owner-approved model, Central `tenants.id` and operational `companies.id` are distinct, and one workspace can contain multiple legal companies. The handlers therefore cannot reliably select the intended company's configuration and can create a cross-domain identity value.

Previously identified platform authorization findings remain open:
- **GAP-0095 (P1):** platform-only gates still accept JWT role name `super_admin` as an alternative to Central `is_platform_admin`.
- **GAP-0100 (P1):** subscription admin endpoints still accept tenant role `Admin` and caller-selected `:tenantId`, then use that ID as Central RLS context without authorizing the caller's target selection.

## 2. GAP-0103 (P2) — Platform notification administration is not company-bound

**Status:** Open — source-confirmed. No runtime request or configuration mutation was performed.

### Evidence

- `backend/modules/platform/admin.routes.js` mounts the platform admin router behind `auth` and `superAdmin`.
- `GET /tenants/:id/notifications` reads the tenant DB's notification config using `notification_config.findFirst()`, without an operational `company_id` filter.
- `PUT /tenants/:id/notifications` also selects the existing config with `findFirst()`; it updates whichever record is returned.
- When no config exists, PUT selects `companies.findFirst()` and writes its ID. If no company is found, it falls back to `req.params.id`, which is the Central tenant ID.
- `POST /tenants/:id/notifications/test` again loads configuration with `findFirst()`, then sends a test email using that configuration.
- `backend/prisma/schema.prisma` defines `notification_config.company_id` as unique, confirming the configuration is company-keyed rather than a tenant-wide singleton.
- Owner-approved architecture permits multiple operational legal companies under one Central tenant and explicitly keeps Central tenant identity distinct from operational company identity.

### Impact

For a workspace with multiple legal companies, the platform admin screen may display, overwrite, or test the first configuration returned by the database rather than the intended company's configuration. The selection is not tied to an explicit company choice and has no deterministic company ownership predicate. If no operational company row is found, using the Central tenant UUID as `company_id` creates an invalid cross-domain identity reference.

This is a configuration-integrity and company-boundary defect. The source review does not establish that a customer has experienced it.

### Required correction

- Require an explicit operational `companyId` for these endpoints, or define a separate tenant-wide configuration model if the product requirement is genuinely workspace-wide.
- Resolve and validate the selected company inside the tenant database; do not accept a Central tenant UUID as an operational company ID.
- Query/update/create `notification_config` with the validated `company_id` predicate. Do not use unqualified `findFirst()`.
- Apply the same company selection to test-email configuration lookup.
- Add two-company regression tests proving GET, PUT and test-email operate only on the selected company's record; add a missing/foreign company ID rejection test.
- Audit-log configuration changes without logging credentials or secret values.

## 3. Platform authorization revalidation

### GAP-0095 (P1) remains open

The inspected `admin.routes.js`, `plans.routes.js` and `brand.routes.js` still contain platform gates that accept either `req.user.is_platform_admin` or the JWT role string `super_admin`. The Central platform-admin flag must be the sole authority. This report does not duplicate the full privilege-escalation chain from Phases 45–46.

### GAP-0100 (P1) remains open

The mounted subscription admin routes still use `restrictTo('super_admin', 'Admin')`. Controller handlers take `:tenantId` from the URL and pass it into `withTenantRLS` for pricing and invoice queries. The RLS helper scopes a query to the supplied tenant; it does not establish that the caller is authorized to select that tenant.

## 4. Selected Central raw SQL review

- The inspected tenant-list builder uses fixed SQL condition/column fragments and parameter placeholders for plan, search, and cursor values.
- The inspected tenant-update builder uses a fixed allowlist of column names and bound values; the request does not supply SQL identifiers.
- Other inspected Central tenant lookup/update statements use Prisma tagged-template parameters for tenant values.
- No SQL injection was identified in these selected builders. This is not a repository-wide raw SQL certification.
- The tenant-list `limit` is upper-clamped but not lower-bounded; malformed negative values can produce a database error. Treat as a minor input-validation/reliability follow-up, not as SQL injection.

## 5. Evidence and scope limits

Source blob SHAs at the audited branch head:
- `backend/modules/platform/admin.routes.js`: `68baa5476a1e7590e9c5e825edb12144b11143b9`
- `backend/prisma/schema.prisma`: `39fb35175b4daa6767d1575bc6f8eef8e3449066`
- `backend/modules/platform/plans.routes.js`: `0caf512b143bbd23fcd501e56bcd6dc9c634aa5f`
- `backend/modules/platform/brand.routes.js`: `f40c1b6b4e71e38c4d680f4c01c0d5fc4a249345`
- `backend/modules/platform/subscription.routes.js`: `0e51eb72c46d23588198b603694edea298cf84f2`
- `backend/modules/platform/subscription.controller.js`: `f246107764c80234fc96be93a7f61e2b363527d0`

No tests were executed. No application code, database, SQL/DDL, migration, deployment, payment, credentials, or customer data were changed. `main` was not modified. The complete source audit and task-level implementation-plan verification remain In Progress.
