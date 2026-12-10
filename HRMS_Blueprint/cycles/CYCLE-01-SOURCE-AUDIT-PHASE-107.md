# Cycle 01 — Phase 107: WebSocket ticket, handshake and tenant-isolation source-to-test audit

**Date:** 2026-12-01  
**Repository:** `Krinki-dev/HRMS`  
**Branch:** `architecture/postgres-tenant-isolation`  
**Scope:** Static source/test-inventory review of authenticated WebSocket ticket issuance, HTTP upgrade handling, socket identity registration, notification fan-out and deployment topology. Documentation-only audit; no runtime verification.

## 1. Executive result

Phase 107 re-fetched the current WebSocket ticket helper, auth ticket route, server upgrade handler, notification service and focused tests.

The earlier unscoped company broadcast defect recorded in GAP-0020 is **corrected in the current source snapshot**: socket registration now requires immutable userId + tenantId + companyId; company broadcasts and user notifications compare the exact tenant/company pair before sending. Existing fake-socket tests cover those service-level negative cases.

GAP-0020 nevertheless remains **P0 / Open — awaiting real integration**. The available tests do not exercise the real authenticated ticket endpoint and HTTP upgrade, expiry, replay at the network boundary, reconnect, or multi-replica deployment. The ticket store is a process-local Map, so an issue request handled by one replica and an upgrade handled by another will not share the ticket. The upgrade handler also accepts any request path with a valid ticket and does not enforce an Origin allowlist. These are source-confirmed integration/hardening gaps; this phase does not establish a remotely exploitable cross-origin attack or a live data disclosure.

## 2. Exact source evidence

| File | Blob SHA | Current evidence |
|---|---|---|
| `backend/shared/utils/wsTicket.js` | `0dea9576e80b27ce7fa321d68641cfbe13a9515d` | Process-local Map; 15-second TTL; random UUID ticket; requires nonblank userId, tenantId and companyId; consume deletes ticket before validating expiry and returns the immutable identity tuple once. |
| `backend/modules/auth/auth.routes.js` | fetched at Phase 107 | `POST /ws-ticket` is behind auth; requires req.db, tenantId, companyId and equality between req.user.centralTenantId and req.tenant.id; confirms active user membership by user ID + company ID before issuing ticket. |
| `backend/server.js` | `681496f2a86b4ca6ed7d17eb5c91ecae6a63b06c` | `/ws` upgrade listener consumes query.ticket and registers returned identity; it does not validate request pathname or Origin; the listener and WebSocketServer are process-local. |
| `backend/modules/notifications/notifications.service.js` | `4231cfd50440492e3af451d3759bbcb5bde20378` | Registration rejects missing identity tuple; socket identity is stored in WeakMap; pushToUser and pushToCompany fail closed without tenant/company and send only to exact tenantId + companyId matches. |
| `backend/test/ws-ticket.test.js` | fetched at Phase 107 | Tests identity propagation, one-time consume/replay and missing identity rejection; no TTL/expiry test or real server/HTTP upgrade test. |
| `backend/test/notifications-websocket-scope.test.js` | `f9efee253dd0a85193d98d3f2fd5f15ba3d4338f` | Fake EventEmitter socket tests cover exact tenant/company broadcast matching, same user ID across tenants, and missing tenant fail-closed behavior. |

## 3. Positive controls confirmed

1. The browser-facing ticket route does not accept user, tenant or company IDs from the request body; it derives them from authenticated request context and an active tenant-DB user membership lookup.
2. Ticket creation rejects missing user, tenant or company identity.
3. Ticket consumption is one-time: the record is deleted before expiry validation, so expired and replayed tickets cannot be reused.
4. Socket registration rejects incomplete identity and stores the tuple separately from mutable socket properties.
5. User and company fan-out both require the exact tenant/company pair. A repeated user ID in another tenant does not receive the event.
6. Existing tests provide service/helper-level positive and negative controls, but not network-boundary acceptance.

## 4. Remaining gaps and required acceptance

GAP-0020 remains Open. Required acceptance:

1. Add a disposable integration test that authenticates Company A and Company B users, calls the real `POST /api/v1/auth/ws-ticket` endpoint and opens real WebSocket connections through the actual HTTP server.
2. Assert valid ticket success; missing/invalid/expired/replayed ticket rejection; unauthenticated ticket-issuance rejection; wrong tenant/company context rejection; and socket close/reconnect behavior.
3. Assert Company A broadcast reaches only Company A sockets, never Company B or another tenant even when user IDs overlap. Also assert user-targeted messages are scoped to the same identity tuple.
4. Test the 15-second expiry boundary with a deterministic clock or controlled time source; do not rely on a flaky sleep-only test.
5. Make deployment topology explicit: either use a shared atomic, TTL-backed ticket store across replicas or enforce and verify a supported sticky-routing design. A process-local Map is not a cross-replica ticket service.
6. Validate the expected WebSocket pathname and enforce an explicit Origin policy consistent with the application's trusted frontend origins. Add negative tests for an unexpected path and untrusted Origin. Treat Origin as a browser security signal, not a substitute for ticket authentication.
7. Add CI coverage that runs the real integration suite and fails if it is skipped. Retrieve exact-head workflow results before claiming acceptance.

## 5. Test inventory and limitations

- `ws-ticket.test.js` is a helper test; it does not mount Express, call the ticket endpoint, perform a WebSocket handshake or advance time to expiry.
- `notifications-websocket-scope.test.js` uses fake EventEmitter sockets; it does not create TCP/WebSocket connections or exercise server upgrade rejection.
- No test was executed in Phase 107. No server boot, HTTP request, socket connection, database/catalog access, SQL, migration, deployment, payment/provider call, credential access or backup/restore was performed.
- This is static source and test-inventory evidence. It does not establish that a cross-company message was disclosed in a live environment.

## 6. Disposition and safety boundary

- GAP-0020: P0 / Open — earlier unscoped fan-out is corrected in current source, but real endpoint/upgrade/expiry/replay/reconnect/multi-replica acceptance remains absent.
- No new GAP ID and no finding closed.
- Documentation-only audit. No application source, test, Prisma schema, SQL or migration file changed. Protected `main` remains untouched; `copyAllowed=false`.

**Phase 107 conclusion:** Current notification fan-out is tenant/company scoped at service level, but the real WebSocket authentication and distributed ticket lifecycle remain unverified. Keep GAP-0020 release-blocking until the real integration and deployment-topology acceptance criteria pass.
