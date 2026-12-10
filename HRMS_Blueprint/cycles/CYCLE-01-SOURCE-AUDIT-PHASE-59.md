# Cycle 01 — Phase 59 source audit: One-time tenant-switch token binding

**Date:** 2026-11-30  
**Repository:** `Krinki-dev/HRMS`  
**Branch:** `architecture/postgres-tenant-isolation`  
**Starting head:** `a2157156519f4c00670220d2101e2fda3d027716`  
**Scope:** Trace the authenticated OTT creation flow, unauthenticated exchange flow, frontend caller, tenant middleware and current regression-test coverage.

## 1. Executive result

**New GAP-0111 P1 — One-time tenant-switch exchange can mint a session for a caller-selected user without proving that user is the authenticated principal or a valid target-company membership.**

The source trace is complete enough to classify the missing identity/tenant binding as a security defect. Exploitability against a live deployment has not been runtime-tested; no live request or user data was used.

## 2. End-to-end evidence

### Frontend caller

- `frontend/src/pages/auth/SmartLoginPage.jsx::redirectWithOTT` posts `loginData.user.id`, the selected `subdomain`, and `loginData.accessToken` to `POST /auth/ott/create`.
- On the destination domain, the frontend posts the returned OTT to `POST /auth/ott/exchange`.
- The legitimate frontend supplies the current logged-in user ID and selected destination subdomain, but client behavior is not a security boundary; the backend must independently verify the same identity and target.

### Authenticated creation endpoint

- `backend/modules/auth/auth.routes.js::POST /ott/create` has the auth middleware, so `req.user` is available.
- The handler accepts `userId`, `subdomain`, and `accessToken` from the request body.
- It checks only that all three values are present, then stores them in a process-local map for 60 seconds.
- It does **not** compare `userId` with `req.user.id`, compare the supplied subdomain with the resolved tenant, validate that the authenticated principal has an approved membership in the destination company, or verify the supplied access token's subject/tenant/company claims.
- The stored record contains no immutable Central tenant ID or operational company ID.

### Unauthenticated exchange endpoint

- `POST /ott/exchange` has no auth middleware, by design for cross-domain handoff.
- It retrieves and deletes the one-time record, then queries `req.db.users.findFirst({ where: { id: record.userId, is_active: true } })`.
- The query does not constrain `company_id` to an authorized target membership and does not compare the record's subdomain to `req.tenant` or another resolved target identity.
- If a matching active user row is found in the database selected by the exchange request, the handler signs a fresh access token and refresh token for that row using the current request's `req.tenant.id` and the row's `company_id`.
- If no user row is found (or `req.db` is absent), it returns `record.accessToken` supplied by the creator without server-side token verification in this handler.
- The stored `record.subdomain` is not consumed by the exchange handler.

### Tenant/auth context

- Standard server middleware applies tenant and tenant-session resolution before mounting `/api/v1/auth`.
- Auth middleware binds authenticated JWT claims to the resolved request tenant and populates `req.user.id`, `companyId`, and `centralTenantId`.
- Those verified fields are available at OTT creation but are not used to bind the OTT record.
- `tenantResolver.js` explicitly distinguishes Central tenant ID from operational company ID; the OTT flow does not preserve that pair in its record.

### Tests

- The inspected backend test tree contains auth company-selection, auth middleware, provisioning-readiness and refresh-tenant-binding tests, but no OTT-specific test file was found.
- No test was executed in this phase.

## 3. Security impact and required remediation

A user authenticated in one context can submit a different `userId` to OTT creation. If that ID resolves to an active user in the database selected by the unauthenticated exchange request, the exchange handler can mint a fresh session for that row without proving that the OTT creator is that user or has an approved membership in the target company. This is particularly important under the approved one-login/multiple-company model: membership must be explicit and company-specific, not inferred from a user UUID.

Required design:
1. At creation, ignore/reject caller-supplied `userId` unless it exactly equals the authenticated principal; use `req.user.id` as the source of truth.
2. Resolve the destination from a trusted server-side tenant/company selection, not an arbitrary subdomain string. Persist immutable `centralTenantId`, `companyId`, `userId`, expiry, nonce/consumption state and intended audience.
3. Verify that the authenticated user has an active, approved membership in the selected company. A company switch must follow the owner-approved membership model.
4. At exchange, require exact match between the OTT record's tenant and the resolved tenant; resolve the recorded company and re-check active membership/user status. Do not select a user by ID alone.
5. Do not return an access token supplied by the client as a fallback. Sign a new short-lived token only after server-side membership validation; bind refresh token to the same tenant/company.
6. Make one-time consumption atomic across replicas (durable/shared store or another proven atomic mechanism); a process-local Map is not a multi-instance replay guarantee.
7. Add tests for creator/user mismatch, cross-tenant exchange, wrong subdomain, unauthorized company membership, revoked membership, missing user, replay, expiry, and legitimate same-user company switch.

## 4. Risk classification

- **ID:** GAP-0111
- **Priority:** P1
- **Status:** Open — source-confirmed identity/tenant binding defect; live exploitability and runtime behavior not tested.
- **Area:** Authentication / cross-domain tenant switch.
- **Related approved requirement:** One login may switch among multiple companies only where the user has explicit active/approved membership; every token/request must bind selected Central tenant and operational company.

## 5. Safety and verification

Static source review only. No tests, runtime requests, database operations, SQL/DDL, migrations, deployments, payment activity, credential changes or customer-data access occurred. No application code changed. `main` untouched.
