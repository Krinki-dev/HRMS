# Cycle 01 — Phase 90 Authentication and system-reference reconciliation

**Date:** 2026-12-01  
**Repository:** `Krinki-dev/HRMS`  
**Working branch:** `architecture/postgres-tenant-isolation`  
**Scope:** Independent source re-fetch of authentication identity/session paths, platform-admin authorization, OTP identity controls, and current audit-document completeness. Static source inspection only.

## 1. Executive result

- Re-fetched current branch source for `auth.service.js`, `auth.routes.js`, auth middleware, tenant identity and OTP identity helpers, Central and operational Prisma schemas, relevant tests, and platform admin routes.
- Revalidated **GAP-0124 P1**: middleware and auth-service platform-admin lookups still query Central `central_user_index` by tenant-local `user_id` without binding the lookup to the signed Central tenant. The schema has no global unique constraint on `user_id`.
- Revalidated **GAP-0125 P1**: logout writes refresh-token hashes to `token_blacklist`, but refresh does not consult or atomically consume the presented token. Rotation does not revoke the old token.
- Revalidated **GAP-0126 P2**: password-reset handler reads unused/unexpired token, updates password, then marks token used in separate operations without transaction/conditional consume.
- Revalidated **GAP-0095 P1**: platform admin route guard still accepts tenant/JWT role name `super_admin` as an alternative to Central `is_platform_admin`. This conflicts with the intended Central-only platform authority. The finding already exists; no duplicate ID created.
- Positive control: OTP identifier includes Central tenant + operational company + normalized email. Source-level tests cover normalization, namespace separation and missing-context failure. These tests were inspected, not executed.
- No additional finding was added. No existing finding is closed or downgraded.
- Audit-document completeness check found 126 unique IDs in the matrix, but 111 historical rows still use generic “current source/status verification required” language. The matrix remains a draft and is not a complete per-finding evidence/status sign-off.

## 2. GAP-0124 — platform-admin identity binding

### Re-fetched evidence
- `backend/prisma/central.prisma::central_user_index`: `user_id` is nullable UUID; declared unique key is `(email, company_id)`, not global `user_id`.
- `backend/modules/auth/auth.service.js::isPlatformAdmin(userId)`: selects `is_platform_admin` by `user_id` only with `LIMIT 1`.
- `backend/shared/middleware/auth.js`: repeats a `user_id = decoded.id` lookup and uses the returned flag to bypass normal tenant-context matching.
- `backend/modules/auth/auth.routes.js`: login, OTP login and refresh call the unscoped helper despite resolved Central tenant context being available.
- `backend/shared/utils/tenantIdentity.js`: signed Central tenant claims are used for tenant identity, but they do not constrain the separate platform-admin lookup.
- `backend/modules/auth/auth.service.js::isPlatformAdminByEmail` also queries by email alone; repository search found no current caller, so record as an unused unsafe helper rather than a separately demonstrated reachable path.

### Disposition
Open. A tenant-local user UUID collision across dedicated tenant databases can bind the wrong Central index row to an authenticated request. No collision or exploit was executed.

### Acceptance
1. Same operational UUID in tenants A/B with opposite admin flags; each signed tenant sees only its own membership.
2. Test login, OTP login, refresh and middleware.
3. Platform admin remains allowed only through its explicit global/Central identity; ordinary tenant user remains denied.
4. Missing/ambiguous identity fails closed.
5. Verify migration/catalog uniqueness and legacy duplicate handling on disposable PostgreSQL only.

## 3. GAP-0125 — refresh revocation and rotation

### Re-fetched evidence
- `POST /logout` hashes the refresh cookie and attempts to insert it into operational `token_blacklist`.
- `POST /refresh` verifies JWT signature/expiry, resolves user and issues a replacement token, but does not query the blacklist or revoke/consume the presented token.
- No atomic token-family/session record is used in the reviewed handler.

### Disposition
Open. Logout blacklist writes are not enforced by refresh; old refresh tokens remain usable until expiry. No token replay was executed.

### Acceptance
1. Logout then reuse same refresh token → denied.
2. Rotate then reuse previous token → denied and defined replay response.
3. Concurrent refresh of same token → exactly one winner.
4. Revocation store unavailable → fail closed.
5. Tenant-bound session/revocation behavior verified.

## 4. GAP-0126 — password-reset one-time consumption

### Re-fetched evidence
- `POST /reset-password` reads a token with `used=false` and future expiry.
- Password update and `used=true` update are separate Prisma operations, without a transaction or conditional claim.

### Disposition
Open. Concurrent requests can both pass the read before either consumes the token. No concurrent request was executed.

### Acceptance
1. Concurrent same-token reset requests → exactly one succeeds.
2. Fault injection between token consumption and password update → full rollback.
3. Used, expired and wrong-tenant tokens → denied.
4. Successful reset applies the approved session-revocation policy under GAP-0125.

## 5. GAP-0095 — platform-admin role-name bypass

### Re-fetched evidence
- `backend/modules/platform/admin.routes.js::superAdmin` allows access when either `req.user.is_platform_admin` is true OR `req.user.role === 'super_admin'`.
- The access token carries the operational role name.
- The existing risk-register finding records tenant role creation/assignment paths that can create and assign this name. This phase revalidated the guard only; it did not re-run the full role-writer trace.

### Disposition
Open; existing GAP-0095 only. Central `is_platform_admin` must be the sole platform authority. Reserve the role name as defense in depth and test role create/rename/self-assignment/re-login denial across all platform-only route groups.

## 6. OTP identity positive control

- `backend/shared/utils/otpIdentity.js` constructs an identifier from Central tenant UUID, operational company UUID and normalized email.
- `sendOtp` and `verifyOtp` use the same helper.
- `backend/test/otp-tenant-isolation.test.js` contains source/helper tests for normalization, cross-tenant/company separation, missing-context rejection and route argument propagation.
- Test execution was not performed. This phase does not claim PostgreSQL concurrency proof or full OTP E2E.

## 7. Audit artifact reconciliation

- Current risk register contains 126 unique finding IDs through GAP-0126.
- Current draft matrix contains all 126 IDs, but 111 rows retain generic verification wording and are not a complete finding-specific status/acceptance matrix.
- Expected-reference manifest is a selected data-reference inventory, not a one-to-one index of all security, deployment, operational and product findings. This distinction must be explicit.
- The repository index file is stale relative to the authoritative Phase 89 handoff; update index and handoff pointers to Phase 90.
- No new canonical finding ID assigned. No finding closed.

## 8. Safety and verification limits

- Static source/schema/document inspection only.
- No test suite executed; no runtime HTTP/login/OTP/refresh/logout/reset action; no token replay/concurrency experiment; no Prisma validation/generation; no SQL execution or database/catalog query; no migration, backup/restore, deployment, payment/provider, credential or destructive operation.
- No application source/test/schema/SQL changed. Documentation-only checkpoint. Protected `main` untouched.
- `copyAllowed=false`.

## 9. Next required work

1. Replace generic matrix rows with finding-specific status, current source evidence, verification state, acceptance criteria and dependencies.
2. Independently reconcile all P0/P1 findings against current source and exact-head test evidence.
3. Complete remaining P2/P3 dispositions and explicitly identify dormant/not-wired features.
4. Complete PostgreSQL migration baseline, physical catalog and role/RLS verification only after approved disposable environment is available.
5. Produce final dependency-ordered remediation plan and release gates. Do not represent the audit as fully signed off until these gates are met.
