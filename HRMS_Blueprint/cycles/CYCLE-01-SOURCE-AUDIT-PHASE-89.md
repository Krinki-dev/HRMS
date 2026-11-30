# Cycle 01 — Phase 89 Authentication identity and session lifecycle audit

**Date:** 2026-11-30  
**Repository:** `Krinki-dev/HRMS`  
**Working branch:** `architecture/postgres-tenant-isolation`  
**Scope:** Review Central user-index platform-admin lookup, refresh/logout token lifecycle and password-reset token consumption. Static source/schema inspection only.

## 1. Executive result

- Re-fetched current auth service/routes, auth middleware, tenant identity helper and Central Prisma schema.
- Added **GAP-0124 P1**: platform-admin status is resolved from Central `central_user_index` by operational user ID alone, without binding the lookup to the Central tenant in the signed token. The Central schema does not enforce global uniqueness of user_id; this is unsafe across dedicated tenant databases where operational UUID namespaces are independent.
- Added **GAP-0125 P1**: refresh endpoint neither checks `token_blacklist` nor invalidates the presented refresh token during rotation. Logout writes blacklist rows, but refresh ignores them, so blacklisted/logged-out tokens remain refreshable until expiry; a rotated token can also be replayed.
- Added **GAP-0126 P2**: password reset reads a valid unused reset record, updates the user password, and only then marks the record used, without a transaction or conditional one-time consume. Concurrent requests can race and both update the password.
- No runtime authentication attempt, token replay, concurrent request, test or production session was exercised. Findings are source-confirmed control gaps, not an observed compromise.

## 2. GAP-0124 P1 — platform-admin identity lookup is not bound to Central tenant

### Current source evidence

- `backend/prisma/central.prisma::central_user_index` declares `company_id` as a relation to Central `tenants.id`, `user_id` as nullable UUID, and only a unique constraint on `(email, company_id)`. There is no global unique constraint on `user_id`.
- Operational user IDs are generated within each operational database. The architecture supports tenant-dedicated databases, so a UUID value is not a globally guaranteed principal identifier across all tenant databases.
- `backend/modules/auth/auth.service.js::isPlatformAdmin(userId)` queries `central_user_index` by `user_id = ? AND is_active = true LIMIT 1`; it does not include the authenticated Central tenant ID.
- Login, OTP login and refresh call `isPlatformAdmin(user.id)` even though the resolved `tenantId` is available at those call sites.
- `backend/shared/middleware/auth.js` repeats the same unscoped lookup by `decoded.id`, then sets `req.user.is_platform_admin` from whichever row is returned. The middleware treats this flag as authority to bypass the normal tenant-context match.
- `admin.routes.js` accepts the middleware's Central-derived `req.user.is_platform_admin` as platform-admin authority.

### Impact and conditions

If the same operational UUID exists in more than one tenant database (for example, copied/imported identities or independent database namespaces), a non-platform user can be matched to another tenant's Central index row marked platform admin. The middleware can then grant the platform-admin bypass and global admin route eligibility. No such collision or exploit was executed; the risk follows from the lookup key and schema uniqueness contract.

### Required remediation

- Prefer a globally unique Central principal ID stored in access/refresh tokens and indexed independently from tenant-local user IDs; or require a composite lookup using both signed Central tenant ID and operational user ID.
- Pass resolved Central tenant ID into every platform-admin lookup in login, OTP login, refresh and middleware.
- For genuinely global platform admins, use a dedicated global identity/membership record rather than overloading tenant-local user_id.
- If the signed tenant ID is absent/ambiguous, fail closed; do not infer platform-admin status from any matching tenant row.
- Add migration/data audit for duplicate `central_user_index.user_id` values across tenants.

### Acceptance tests

1. Same user UUID in tenant A and tenant B with different platform-admin flags; A token must never inherit B's flag.
2. Tenant-local UUID collision with platform-admin membership in another tenant; middleware must deny admin routes and retain tenant-context checks.
3. Correct tenant-bound platform admin remains allowed; ordinary tenant users remain denied.
4. Test login, OTP login, refresh and middleware consistently.
5. Central catalog test proves intended uniqueness/binding constraint after migration review.

## 3. GAP-0125 P1 — refresh token blacklist and rotation are not enforced

### Current source evidence

- `POST /auth/logout` hashes the presented refresh cookie and inserts it into `token_blacklist` with user ID and expiry.
- `POST /auth/refresh` verifies JWT signature/expiry, resolves tenant and user, then issues a new access token and rotated refresh cookie.
- The refresh handler does not hash the presented refresh token, query `token_blacklist`, or conditionally consume/revoke the presented token.
- The refresh handler does not add the old refresh token to `token_blacklist` as part of rotation.
- Therefore the logout blacklist write is not enforced by refresh, and an old refresh token remains usable after rotation until its JWT expiry, subject to the user remaining active.

### Impact

A logged-out or rotated refresh token can still be presented to obtain a new access/refresh pair. Token rotation does not provide one-time-use or replay detection, and logout does not revoke refresh capability. A stolen refresh token can therefore outlive the user's logout action for the remaining token lifetime.

### Required remediation

- Hash every presented refresh token and reject it if blacklisted/revoked.
- Make rotation atomic: verify current token state, consume/revoke the presented token, and issue/store the replacement token under a transaction or atomic session-store operation.
- Use a token identifier/session-family record (jti or equivalent) to detect reuse of consumed tokens and revoke the affected family.
- Ensure logout revocation is checked by refresh and fail closed if revocation storage cannot be checked.
- Define password-reset/change session-revocation behavior and revoke all outstanding sessions when policy requires it.

### Acceptance tests

1. Login → logout → replay same refresh token; refresh must return 401 and clear cookie.
2. Refresh once → replay previous token; replay must fail and trigger defined token-family response.
3. Concurrently refresh same token; only one rotation succeeds.
4. Blacklist store unavailable; refresh fails closed rather than issuing a new token.
5. Tenant A token cannot be used in tenant B; token/session records are tenant-bound.

## 4. GAP-0126 P2 — password-reset token consumption is not atomic

### Current source evidence

- `POST /auth/reset-password` looks up `password_resets` by token hash, `used = false` and non-expired timestamp.
- It then hashes and writes the new password to the user row.
- Only after the password update succeeds does it separately set `password_resets.used = true`.
- The read, password update and used-flag update are not enclosed in a transaction or guarded by a conditional one-time consume.
- Two concurrent requests can both read the same unused reset row before either marks it used; each can then update the password, with last writer winning.

### Required remediation

- Atomically claim/consume the reset token only when `used = false` and `expires_at > now()`; require exactly one affected row.
- Perform password update and token consumption in one transaction.
- Apply session revocation (GAP-0125) in the same password-reset policy.
- Keep token hashes only; do not log raw reset tokens.

### Acceptance tests

1. Concurrent reset requests using one token; exactly one succeeds.
2. Fault injection between token consume and password update; full rollback.
3. Replay used/expired token; denied.
4. Tenant A reset token cannot reset a user in tenant B.
5. Successful reset revokes sessions according to approved policy.

## 5. Existing identity controls observed

- Central user resolution for login uses email + selected Central tenant and requires exactly one matching membership row with user_id.
- Access tokens carry separate Central tenant UUID and operational company UUID.
- Auth middleware derives is_platform_admin from Central DB, not from a JWT role claim; however, the lookup must be bound to the correct tenant/user identity.
- These controls do not correct the unscoped platform-admin lookup or the missing refresh-token blacklist enforcement.

## 6. Verification and safety

- Sources: `backend/modules/auth/auth.service.js`; `backend/modules/auth/auth.routes.js`; `backend/shared/middleware/auth.js`; `backend/shared/utils/tenantIdentity.js`; `backend/prisma/central.prisma`; `backend/modules/platform/admin.routes.js`.
- No tests, login attempts, OTP/reset/refresh/logout calls, token replay, concurrency simulation, SQL/DB/catalog query, migration, deployment, credential change or destructive operation.
- No application source/test/schema/SQL changed. Documentation-only checkpoint; `main` untouched.
- **New canonical findings:** GAP-0124 P1, GAP-0125 P1, GAP-0126 P2. No existing finding closed. `copyAllowed=false`.

**Next:** Continue auth/identity reference reconciliation and then independently verify all 126 canonical findings, with exact-head security tests for platform identity, refresh revocation and reset-token replay.
