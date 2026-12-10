# Cycle 01 — Phase 108: Authentication, refresh-token, password-reset and OTP lifecycle audit

**Date:** 2026-12-01 (Asia/Kolkata)  
**Repository:** `Krinki-dev/HRMS`  
**Branch:** `architecture/postgres-tenant-isolation`  
**Scope:** Exact-branch source and test-inventory revalidation of Central platform-admin identity lookup, refresh/logout revocation, password-reset one-time consumption and OTP verification. Documentation-only audit.

## 1. Executive summary

Phase 108 re-fetched the current authentication routes/service/middleware, operational Prisma schema, and focused auth/OTP/reset tests.

Results:
- **GAP-0124 P1 remains Open:** platform-admin lookup still queries Central `central_user_index` by tenant-local `user_id` alone, without the signed Central tenant ID. The current auth middleware repeats the same unbound lookup.
- **GAP-0125 P1 remains Open:** logout attempts to write a refresh-token hash to `token_blacklist`, but refresh never checks that table and does not consume/revoke the presented token during rotation. Logout also catches blacklist-write errors and still reports success.
- **GAP-0126 P2 remains Open:** reset-password reads an unused/unexpired reset record, updates the password, then marks the token used in a separate write. There is no atomic one-time consume.
- **GAP-0127 P1 — new:** OTP verification reads the newest valid OTP, checks its hash, then deletes the row separately. Two concurrent requests can both read the same valid OTP before either delete completes. For `purpose === 'login'`, each successful request issues a fresh access/refresh token pair. The attempt counter also uses a read-then-set update and can lose increments under concurrency.

No test was executed. Findings are source-confirmed control gaps and concurrency risks; no live account compromise or token replay was observed.

## 2. Exact source and test evidence

| File | Blob SHA | Evidence |
|---|---|---|
| `backend/modules/auth/auth.routes.js` | `47dbb6b847b909c5e90f0f188c0fc05f1f284a9a` | Refresh verifies JWT and tenant/company identity, then issues a replacement; no token hash/blacklist lookup/old-token revocation. Logout writes blacklist but swallows write failure. Reset-password performs find → password update → used update as separate operations. OTP verify route issues tokens after service returns valid. |
| `backend/modules/auth/auth.service.js` | `72de652002b1d65deab172c1cd38db282f5131de` | `verifyOtp` reads latest unexpired record, increments attempts from stale read value on failure, and deletes successful record in a separate operation. `isPlatformAdmin(userId)` queries Central by user_id only. |
| `backend/shared/middleware/auth.js` | `76a056c0e1e46e34a1e95beb9ac8e617cfb52420` | Platform-admin flag lookup uses decoded.id only; signed Central tenant claim is not included in the query. |
| `backend/prisma/schema.prisma` | `39fb35175b4daa6767d1575bc6f8eef8e3449066` | `token_blacklist.token_hash` has a non-unique index; blacklist rows bind to user_id and expiry. `password_resets.token_hash` has a non-unique index; used flag and expiry are separate fields. `otp_store` indexes identifier only; no atomic consumed state/unique one-time claim is declared. |
| `backend/test/auth-refresh-tenant-binding.test.js` | `593e7c202c54bf98e4f11525d136f05f7e1703a7` | Static source assertions cover selected tenant resolution and tenant/company mismatch rejection; no logout blacklist, token replay, concurrent refresh or rotation test. |
| `backend/test/auth-middleware.test.js` | `8170d06e13f5148c9f465377ca2e50bceda1daa9` | Real Express + Central PostgreSQL test exists but seeds one tenant; it does not test duplicate tenant-local user UUIDs across tenants. It skips when its dedicated DB URL is absent. |
| `backend/test/password-reset-workspace.test.js` | `cb94169ae11723fb26d50c4ae63d05b28ebb8115` | Tests workspace selection and forgot-password source shape; does not exercise reset-password token consumption, concurrent replay or rollback. |
| `backend/test/otp-tenant-isolation.test.js` | `7074847dbb4de7934ca09db9ff0af7307833dd5d` | Tests tenant/company/email identifier namespacing and source wiring; no real OTP verification endpoint or concurrent consume/attempt test. |
| `backend/test/README.md` | `ba786f7de15a8bce78a539bd954b2262c8b9fc7d` | Documents disposable PostgreSQL integration tests and skip behavior; no dedicated refresh/logout/reset/OTP concurrency acceptance suite is documented. |

## 3. Finding revalidation

### GAP-0124 — P1 — Central platform-admin identity is not tenant-bound

**Status:** Open — source-confirmed.

- `auth.service.js::isPlatformAdmin(userId)` selects active Central index rows by `user_id` only with LIMIT 1.
- `auth.js` middleware repeats the lookup by `decoded.id` only, then uses the returned flag when deciding whether tenant-context matching may be bypassed.
- Login, OTP login and refresh call the userId-only helper even though the resolved Central tenant ID is available.
- The existing middleware integration fixture seeds one tenant and cannot expose a same-UUID/different-tenant collision.

**Acceptance:** seed the same operational user UUID in two Central tenants with opposite admin flags; exercise password login, OTP login, refresh and middleware; prove each signed tenant only receives its own Central membership. Use a globally unique principal or composite (Central tenant ID, tenant-local user ID) binding. Do not rely on LIMIT 1.

### GAP-0125 — P1 — Refresh revocation and rotation are not enforced

**Status:** Open — source-confirmed.

- Logout hashes the refresh cookie and attempts to insert a blacklist row, but insertion errors are caught and only logged; the endpoint still returns successful logout.
- Refresh verifies signature/expiry and user/tenant/company identity, but does not hash the presented token, query `token_blacklist`, or atomically revoke/consume the old token before issuing a replacement.
- Therefore the blacklist write is not enforced by refresh; logout and rotation do not invalidate a still-valid signed refresh token.
- No token-family/JTI record is visible in the inspected schema. The blacklist token_hash index is not unique.
- Existing refresh test covers tenant binding only, not revocation or replay.

**Acceptance:** login → logout → same refresh token denied; refresh once → old token replay denied; two simultaneous refreshes of one token yield at most one successful rotation; revocation-store failure fails closed; cross-tenant token replay denied; password reset/change follows an explicit session-revocation policy. Use an atomic session/token-family state transition and unique token identifier/hash constraint as appropriate.

### GAP-0126 — P2 — Password-reset token consumption is not atomic

**Status:** Open — source-confirmed.

- Route reads an unused, unexpired token record.
- It hashes and updates the user's password.
- It separately marks the reset row used.
- No transaction or conditional one-time claim joins these writes. Concurrent requests can both read the same unused row before either marks it used.
- Current reset tests exercise workspace selection and forgot-password routing, not the reset mutation.

**Acceptance:** two concurrent reset requests using one token: exactly one succeeds; transaction fault injection rolls back both token consumption and password update; used/expired tokens fail; successful reset revokes sessions under the approved policy.

### GAP-0127 — P1 — OTP verification is vulnerable to concurrent one-time-use race

**Status:** New — Open, source-confirmed race window; no runtime replay reproduced.

- `verifyOtp` fetches the latest unexpired OTP record for the tenant/company/email/purpose identifier.
- It compares the supplied OTP hash in application code.
- On success, it deletes the record in a separate database operation and returns valid.
- Two concurrent requests can both complete the read before either delete, both compare the same hash, and both return valid. The login route issues an access token and refresh cookie for each valid result.
- Invalid-attempt tracking also reads `attempts` then writes `attempts + 1`, allowing lost updates under concurrency.
- Existing `otp-tenant-isolation.test.js` verifies namespacing and helper wiring only; it does not prove one-time consumption.

**Required remediation:** atomically consume the exact OTP record with a conditional database mutation matching record ID, hash and unexpired timestamp, and require exactly one affected row before returning valid. Make attempt counting atomic/serialized and retain tenant/company/purpose scoping. Avoid a read-then-delete success path.

**Acceptance:** two simultaneous correct verifications of one OTP: exactly one returns valid and exactly one login session is issued; sequential replay denied; expired OTP denied; wrong attempts increment atomically and lock/delete at the configured threshold; tenant/company/purpose cross-context attempts denied. Run against disposable PostgreSQL with a deterministic concurrency barrier.

## 4. Positive controls retained

- OTP identifiers include Central tenant, operational company, normalized email and purpose.
- OTP creation and verification use the same identifier helper.
- Password-reset workspace selection rejects ambiguous multi-tenant email selection and conflicting caller/request tenant context.
- Refresh checks signed Central tenant against request tenant when both exist, resolves signed tenant directly, and rejects an operational company mismatch.
- These positive controls do not close the independent replay/atomicity findings above.

## 5. Module-level audit status snapshot

The master module tracker currently contains **29 module/capability rows**. Its REQ/FE/BE/DB/SEC/TEST/INT/E2E/OPS dimensions remain Not Assessed in the tracker; focused phase reviews are evidence for individual gaps, not proof that a whole module is complete. Phase 108 adds targeted evidence for Authentication but does not promote the Authentication module to verified status.

The audit remains incomplete. The major remaining streams are:
- A — core HR workflows and authorization: Employee, Organization, Attendance, Leave, Payroll, Compliance, Expenses.
- B — recruitment, performance, training, assets, documents, notifications, reports, Settings/RBAC.
- C — signup/provisioning, Platform Admin, Billing/webhooks, public plans/pricing.
- D — Central/operational identity, shared-schema isolation, PostgreSQL migration baseline, storage routing and customer-hosted DB security.
- E — frontend route/API contracts, responsive/accessibility and browser E2E.
- F — import/export, private files/malware scanning, backup/restore, CI/deployment/monitoring/DR.

Current master register contains 126 distinct GAP IDs (GAP-0001 through GAP-0126) before this phase. Phase 108 adds GAP-0127. This is an ID count, not a count of all currently open findings: some IDs are superseded, duplicates, fixed-awaiting-verification or partially addressed. No reliable final open-count is asserted until status normalization is reconciled.

## 6. Verification and safety boundary

- Source and tests were inspected on the architecture branch; no tests were executed.
- No login/OTP/reset/refresh/logout requests, token replay, concurrency simulation, server boot, database/catalog query, SQL/migration, deployment, payment/provider call, credential access or customer-data operation was performed.
- No application source, test, Prisma schema or SQL file changed. Only audit documentation is to be committed.
- Protected `main` remains untouched; `copyAllowed=false`.

**Phase 108 conclusion:** Authentication has multiple source-confirmed session and one-time-token lifecycle gaps. GAP-0124/0125/0126 remain open and GAP-0127 is newly recorded. The Authentication module remains unverified as a whole until real disposable-PostgreSQL and HTTP concurrency/replay acceptance plus exact-head CI evidence exists.
