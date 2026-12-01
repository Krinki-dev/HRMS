# Cycle 01 — Phase 99: P1 platform-admin guard consistency review

**Date:** 2026-12-01  
**Repository:** Krinki-dev/HRMS  
**Branch:** architecture/postgres-tenant-isolation  
**Scope:** Static route/middleware/test review for platform-only Admin, Plans and Company Document Review routes. No requests or tests executed.

## 1. Executive result

Phase 99 re-fetched all active platform route files, auth middleware and current backend test inventory. GAP-0095 was strengthened from a single route-group observation to three distinct platform-only guard implementations.

The auth middleware deliberately sources is_platform_admin from Central central_user_index and places that verified value on req.user. However, the Admin, Plans and Company Document Review guards each accept the JWT role string super_admin as an alternative. The role field itself is copied from the decoded access token. Therefore a tenant role claim can override a false Central platform-admin flag in these route groups.

No new canonical finding was created and no finding was closed.

## 2. Exact source evidence

### Admin routes

backend/modules/platform/admin.routes.js defines superAdmin as:
- allow when req.user.is_platform_admin is true; OR
- allow when req.user.role === 'super_admin'.

The middleware is applied router-wide with router.use(auth, superAdmin), so every mounted Admin route inherits the fallback.

### Plans routes

backend/modules/platform/plans.routes.js defines a second superAdmin guard with the same role-string alternative. It protects plan catalog, module pricing, discounts and promo administration.

### Company Document Review

backend/modules/platform/brand.routes.js defines requireDocumentReviewer with the same is_platform_admin OR role === super_admin rule. It protects review queue, review download, review history and review-status mutation.

### Auth middleware interaction

backend/shared/middleware/auth.js queries Central central_user_index for is_platform_admin and company_id, then assigns the Central-derived boolean to req.user.is_platform_admin. It separately assigns decoded.role to req.user.role. When Central lookup fails, the middleware's fallback is false; the three route guards nevertheless allow the request if the JWT role string is super_admin.

### Subscription admin

The subscription admin routes also use restrictTo('super_admin', 'Admin') and caller-supplied path tenantId for RLS context; this is tracked separately under GAP-0100.

## 3. Test coverage

No dedicated platform-admin guard test was found in the current backend test inventory. The existing auth-middleware integration test checks Central identity lookup behavior, but does not exercise each platform-only route group with a forged/legacy super_admin role and Central is_platform_admin false/null or Central lookup failure.

**Acceptance:** remove role-string fallback from all three guards; require Central-verified is_platform_admin === true. Add route-level tests for Central true/false, legacy super_admin JWT, tenant Admin, missing Central index row, Central DB failure and every route group. A failed Central authority lookup must deny platform-only access.

## 4. Disposition

GAP-0095 remains Open. The matrix now records all three route groups and a unified acceptance gate. No live authorization request or exploit test was performed.

## 5. Safety

No application source, test, Prisma schema, SQL or migration file was changed. Only audit documentation was updated. No tests, server boot, HTTP/browser request, database/catalog operation, SQL execution, migration, deployment, provider call, payment, credential access or destructive operation occurred. main remains untouched; copyAllowed=false.

**Phase 99 conclusion:** Central platform authority is undermined by three JWT role-string fallbacks. This remains a P1 security blocker and full audit/release readiness remain In Progress.
