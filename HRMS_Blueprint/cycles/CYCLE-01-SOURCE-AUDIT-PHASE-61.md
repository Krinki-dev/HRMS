# Cycle 01 — Phase 61 source audit: platform-admin route guard inventory

**Date:** 2026-11-30  
**Repository:** `Krinki-dev/HRMS`  
**Branch:** `architecture/postgres-tenant-isolation`  
**Starting head:** `f17bdbd77eaf635537138c7af8864b892442eb18`  
**Scope:** Reconcile platform-admin guard implementations across mounted platform routes and compare them with Central-sourced identity and tenant-target authorization.

## 1. Executive result

No new gap ID was assigned. **GAP-0095 P1** is broader than the original admin router: the same JWT role-name fallback is duplicated in the Plans router and company-document review guard. **GAP-0100 P1** remains confirmed for subscription administration because the tenant-role guard permits `Admin` and the target tenant comes from the URL.

## 2. Guard inventory

### Central admin identity source

- `backend/shared/middleware/auth.js` loads `is_platform_admin` from Central `central_user_index` and places the result in `req.user.is_platform_admin`; it does not trust a JWT `is_platform_admin` claim.
- If Central lookup fails, the flag falls back to false. The JWT role is separately retained as `req.user.role`.
- This is the intended trusted source field, but all privileged guards must use it consistently.

### Duplicated role-name bypasses — GAP-0095

1. `backend/modules/platform/admin.routes.js::superAdmin` allows either Central `is_platform_admin` **or** `req.user.role === 'super_admin'`; it is applied to the whole router.
2. `backend/modules/platform/plans.routes.js::superAdmin` repeats the same alternative for plan catalog, module pricing, discounts and promo-code administration.
3. `backend/modules/platform/brand.routes.js::requireDocumentReviewer` repeats the same alternative for document review queue, downloads, review history and review decisions.

All three consume `req.user.role`, which auth middleware populated from the signed tenant JWT. A tenant role name must not substitute for a Central platform-admin authorization decision. These are one root cause and remain consolidated under GAP-0095, not three duplicate gaps.

## 3. Subscription target-tenant authorization — GAP-0100

- `backend/modules/platform/subscription.routes.js` gates tenant pricing/invoice administration with `restrictTo('super_admin', 'Admin')`.
- `restrictTo` compares the JWT-derived role string, so a tenant Admin can pass the guard.
- The controller accepts `:tenantId` from the URL and uses that value as the `withTenantRLS` context for pricing, invoices and invoice PDF queries/mutations.
- The route does not bind the target tenant to the caller's authenticated Central tenant or require a Central platform-admin identity. This remains GAP-0100.
- Do not treat tenant RLS as authorization: RLS scopes the query to the requested tenant; it does not prove that the caller is allowed to select that tenant.

## 4. Other platform route observations

- The dedicated platform admin router is mounted at `/api/v1/platform/admin`; plans and brand routers are mounted separately at `/api/v1/platform`. Therefore fixing only `admin.routes.js` would leave the duplicate guards in place.
- `platform.routes.js` contains public registration/GST/pincode/branch-link endpoints; the inspected branch-link request accepts a target tenant identifier and delegates validation to `requestBranchLink`. This phase did not complete that service's authorization/business-rule trace and does not classify it.
- Platform subscription self-service handlers use `resolveCentralTenantId(req)` for the authenticated tenant. The separate admin handlers use path tenant IDs; this is the important distinction.
- No route was changed.

## 5. Required remediation contract

- Central platform-admin authorization must come only from verified Central identity/entitlement, not a tenant JWT role string.
- Use one shared guard/helper for admin.routes, plans.routes and document-review routes; remove all duplicated fallback logic.
- Subscription tenant-admin routes must either be Central-platform-admin-only or be redesigned as tenant self-service endpoints that derive target tenant from authenticated identity and cannot accept arbitrary target tenant IDs.
- Add route-level tests for a tenant user whose JWT role is `super_admin`, a normal tenant Admin, a true Central platform admin, and Central lookup failure.
- Add target-tenant tests proving tenant Admin cannot read/update another tenant's pricing/invoices or download another tenant's invoice PDF.
- Verify reviewer audit actor identity and reviewer-note transitions remain intact after guard consolidation.

## 6. Verification limits

Static source review only. No tests executed, no runtime HTTP calls, no database or RLS catalog checks, no SQL/DDL, migrations, deployments, payments, credentials or customer-data operations. No application code changed. `main` untouched.
