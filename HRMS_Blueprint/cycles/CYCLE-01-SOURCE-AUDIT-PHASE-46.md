# Cycle 01 — Phase 46 Source Audit: Platform Admin Route Coverage and Subscription Tenant Binding

**Date:** 2026-11-30  
**Branch:** `architecture/postgres-tenant-isolation`  
**Scope:** Revalidation of platform privilege checks across the mounted platform routers; tenant-admin authorization of platform subscription-management endpoints; Central RLS helper trust boundary.  
**Method:** Static source inspection only. No HTTP requests, exploit attempts, tests, database queries, payments, deployments or customer data were executed or changed.

## 1. Executive result

This bounded pass confirmed that the Phase 45 platform privilege flaw is duplicated across multiple platform-facing routers and identified a separate P1 cross-tenant subscription-management authorization gap.

- **GAP-0095 strengthened:** the same JWT-role alternative to Central `is_platform_admin` is present in the plan administration router and company-document review gate, in addition to the previously reported platform admin router. A tenant-controlled `super_admin` role can therefore reach more than one platform control surface if the Phase 45 role-creation/assignment chain is available.
- **GAP-0100 (P1) added:** subscription administration endpoints accept the tenant role name `Admin` via `restrictTo('super_admin', 'Admin')`, then trust a caller-supplied `:tenantId` to establish Central RLS context. No check binds that target tenant to the caller's Central tenant identity or to a Central platform-admin flag. A tenant Admin can therefore attempt to read/update another tenant's pricing configuration and read its invoice history/PDF. This is a source-confirmed authorization design flaw; no live request was sent.

The RLS helper correctly scopes each query to the tenant ID it is given, but it is not an authorization decision: route/controller code must verify that the caller is permitted to choose that tenant ID before invoking it.

## 2. GAP-0095 — expanded affected platform surfaces

**Severity:** P1  
**Status:** Open — source-confirmed authorization design flaw; runtime exploit test not run.

Phase 45 documented the full role-creation/token chain and the vulnerable `admin.routes.js` gate. This pass re-fetched the following current-branch sources:

1. `backend/modules/platform/plans.routes.js` defines `superAdmin(req, res, next)` with the same condition: deny only when both `req.user.is_platform_admin` is false and `req.user.role !== 'super_admin'`. Its /admin/plans endpoints can create/update/deactivate global plans and update global module pricing, discounts and promo codes.
2. `backend/modules/platform/brand.routes.js` defines `requireDocumentReviewer` with the same `is_platform_admin OR role === 'super_admin'` condition. The mounted review queue, review download, review history and review-status mutation endpoints use this gate and access Central company documents across tenants.
3. `backend/modules/platform/admin.routes.js` retains the Phase 45 gate at router level.
4. `backend/shared/middleware/auth.js` still derives `is_platform_admin` from `central_user_index` but separately copies the JWT's `decoded.role` into `req.user.role`. Phase 45 established that the JWT role is signed from the operational role name and tenant role creation does not reserve `super_admin`.

**Impact:** The role-name escalation is not limited to tenant listing/admin endpoints. It also reaches global plan/pricing configuration and Central company-document review surfaces. No exploit was executed and no data was accessed.

**Required correction:**
- Central `is_platform_admin === true` must be the sole platform-admin authority in every platform-only route/middleware.
- Fail closed when the Central identity lookup is unavailable; do not infer platform privilege from an operational role or JWT role claim.
- Reserve/reject `super_admin` and other platform-only role labels in tenant role create/update as defense in depth.
- Centralize a single tested `requirePlatformAdmin` guard and use it for admin, plan, document-review and future platform routes.
- Add route-matrix regression tests covering a tenant role named `super_admin`, an ordinary tenant `Admin`, Central non-admin and Central platform-admin identities across all mounted platform-only endpoints.

## 3. GAP-0100 — tenant Admin can target another tenant's subscription administration

**Severity:** P1  
**Status:** Open — source-confirmed authorization design flaw; runtime request test not run.

### Evidence chain

- `backend/server.js` mounts `subscription.routes.js` at `/api/v1/platform/subscribe`.
- `backend/modules/platform/subscription.routes.js` exposes:
  - GET `/admin/subscription/:tenantId`
  - PATCH `/admin/subscription/:tenantId`
  - GET `/admin/subscription/:tenantId/invoices`
  - GET `/admin/subscription/:tenantId/invoices/:invoiceId/pdf`
- Each route uses `authMiddleware` followed by `restrictTo('super_admin', 'Admin')`. The auth middleware populates `req.user.role` from the signed operational JWT role claim; it does not make the literal tenant role name `Admin` a platform-admin identity.
- The subscription controller reads `:tenantId` directly from the URL and calls `withTenantRLS(centralPrisma, tenantId, ...)` for pricing configuration, active modules, invoice history and invoice/PDF lookup.
- `backend/shared/utils/rlsContext.js` implements `withTenantRLS` by setting `app.current_tenant` to the supplied tenant ID and executing the callback in that transaction. It enforces the chosen RLS scope but does not compare the chosen tenant ID with the authenticated caller's tenant identity.

### Consequence

An authenticated user whose tenant role claim is `Admin` passes the route guard. The route then accepts a caller-selected tenant ID without a visible authorization check binding that ID to the caller. Subject to the deployed Central RLS policies matching the inspected helper contract, the request can read another tenant's subscription pricing and invoices, download its invoice PDF, or modify its pricing configuration. This is cross-tenant Central data access and mutation risk.

The exact runtime behavior and deployed RLS role configuration were not tested. The source path is sufficient to classify the authorization design as P1; do not claim a live exploit was executed.

### Required correction

- Split platform subscription administration from tenant self-service. Platform routes must use the centralized Central-indexed platform-admin guard.
- If tenant-scoped subscription management is intended, derive the target Central tenant from authenticated identity and reject any URL/body tenant ID that does not match an explicitly authorized membership.
- Do not use role labels such as `Admin` as a substitute for platform-admin identity.
- Keep `withTenantRLS` as a data-scope helper, but document and test that it is not an authorization guard.
- Add tests for tenant A Admin requesting tenant B pricing, update, invoices and PDF; tenant A self-service access; Central platform admin access; and unknown/unavailable Central identity. All cross-tenant tenant-admin cases must fail before the RLS helper is called.

## 4. Positive observations and boundaries

- The tenant self-service subscription endpoints call `resolveCentralTenantId(req)` rather than accepting a caller-selected target tenant ID. This is the safer pattern to preserve, subject to the separate membership-model work in GAP-0068.
- `withTenantRLS` uses a transaction-scoped setting and runs the protected query in the same transaction. The helper's transaction mechanics are correct for scoping; the caller authorization gap above is separate.
- The public marketing/brand lookup and onboarding endpoints reviewed in `brand.routes.js` were not found to use caller-selected tenant IDs for another tenant's write. Onboarding derives the tenant from authenticated context.
- This pass is not a repository-wide search for every use of `req.user.role`, `restrictTo`, `withTenantRLS`, or raw SQL. The audit remains incomplete.

## 5. Reviewed source blob SHAs

| File | Blob SHA |
|---|---|
| `backend/modules/platform/admin.routes.js` | `68baa5476a1e7590e9c5e825edb12144b11143b9` |
| `backend/modules/platform/plans.routes.js` | `0caf512b143bbd23fcd501e56bcd6dc9c634aa5f` |
| `backend/modules/platform/brand.routes.js` | `f40c1b6b4e71e38c4d680f4c01c0d5fc4a249345` |
| `backend/modules/platform/subscription.routes.js` | `0e51eb72c46d23588198b603694edea298cf84f2` |
| `backend/modules/platform/subscription.controller.js` | `f246107764c80234fc96be93a7f61e2b363527d0` |
| `backend/shared/middleware/auth.js` | `76a056c0e1e46e34a1e95beb9ac8e617cfb52420` |
| `backend/shared/utils/rlsContext.js` | `ef1e1ac216d2dfce0ac204e1d3d8dc1f069cd937` |
| `backend/server.js` | `681496f2a86b4ca6ed7d17eb5c91ecae6a63b06c` |

## 6. Test and verification limits

- No tests were executed; no HTTP requests or exploit attempts were made.
- No database connection/query, payment, deployment, credential change, destructive action or customer-data access/mutation occurred.
- No application code or test file changed. `main` remains untouched.
- CI at the current head is Not Verified unless a current exact-head workflow run is separately observed.
- HRMS-D-004 and the full source audit remain In Progress. No implementation may begin before the remaining audit and task-level plan verification are complete.

## 7. Next audit work

1. Continue a repository-wide inventory of platform-level checks and all uses of `req.user.role`, `restrictTo`, and `withTenantRLS` where target IDs come from request parameters.
2. Review remaining Central raw SQL consumers and route/service authorization contracts.
3. Continue the operational 82-model query-path ledger and remaining import/export and worker paths.
4. Update the implementation plan only after the source audit is complete, then independently verify each task before implementation.
