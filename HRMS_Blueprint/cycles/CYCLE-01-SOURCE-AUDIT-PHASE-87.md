# Cycle 01 — Phase 87 Communication, reports and dormant system-reference audit

**Date:** 2026-11-30  
**Repository:** `Krinki-dev/HRMS`  
**Working branch:** `architecture/postgres-tenant-isolation`  
**Scope:** Reconcile active server mounts and backend implementations for announcements/surveys, notification read-state, temporary exports, accounting integration, sync conflict logs and tenant branding. Static route/source/schema inspection only.

## 1. Executive result

- Re-fetched current server mount tree, both notification configuration routers, announcement/notification service and controller, reports routes/controller and schema references.
- Revalidated **GAP-0085 P3**: `notifications.service.markRead` remains reachable only through an unmounted controller; the mounted notification routers configure email/SMS/WhatsApp only.
- Revalidated **GAP-0093 P2**: announcements/surveys/communication feature remains not wired in the standard server route tree; UI paths remain placeholders in the reviewed client router.
- Classified `temp_exports`, `accounting_integrations`, `sync_conflict_logs` and operational `tenant_branding` as schema/blueprint references without active backend read/write paths found in the current search. They are not evidence of working features.
- Reports module currently mounts only monthly attendance summary and payroll summary endpoints; no temp_exports persistence or signed-file export flow was found in its mounted routes/controller.
- No new canonical gap ID assigned and no existing gap closed.

## 2. Notification and Communication route topology

### Active mounts

- `backend/server.js` mounts:
  - `/api/v1/notifications` → `modules/notifications/notifications.routes.js`
  - `/api/v1/config/notifications` → `modules/notifications/notification.routes.js`
- Both mounted files implement notification configuration (read/save/test email/SMS/WhatsApp); neither mounts announcement list, unread count, mark-read, mark-all-read or send handlers.
- `notifications.controller.js` exposes list/unreadCount/markRead/markAllRead/send and calls `notifications.service.js`, but no mounted route imports that controller in the standard server tree.
- `notifications.service.js` has active WebSocket registration/push utilities used by `server.js` and event-notifier flows; that does not establish a mounted announcements API.
- `markRead` updates `announcement_reads` by announcement ID + user ID without company/audience validation. Because its controller is not mounted, this remains the dormant helper hazard described by GAP-0085, not a currently reachable endpoint.
- **Disposition:** GAP-0085 P3 remains Open/Dormant; do not wire the controller until announcement is resolved under company + audience + expiry/active rules and markRead verifies membership before write.

### GAP-0093 P2 — Communication/announcements/surveys not wired

- Standard server has no `/api/v1/communication` mount.
- Current mounted notification routers are configuration endpoints only.
- Reviewed client router still maps `/announcements` to a placeholder component; the documented communication/survey flows are not proof of active implementation.
- Prisma contains announcements, announcement_reads, surveys, survey_questions and survey_responses; only announcement relation fields are declared for read-state, and the survey records are not evidenced as mounted APIs.
- **Disposition:** GAP-0093 remains Open — Not Wired / Not Verified. Confirm launch scope; either explicitly defer/hide the feature or implement a canonical company-scoped route/controller with audience authorization, survey ownership and two-company tests.

## 3. Reports and temporary export references

- `reports.routes.js` mounts only:
  - `GET /attendance/monthly`
  - `GET /payroll/summary`
- `reports.controller.js` contains the active handlers for these summary endpoints.
- `temp_exports` appears in Prisma and historical blueprint flow documents, but no active backend service/controller writer or reader was found in current repository search.
- No current mounted route was found that creates a temp_exports row, stores a generated file object, issues a signed URL or enforces owner/company/expiry on download.
- **Disposition:** `temp_exports` is schema-only/dormant for the reviewed backend. Do not assume scheduled exports, MinIO export retention or signed-download security are implemented. If activated, require company + owner + object-key binding, short expiry, one-time/revocable access as appropriate, deletion lifecycle and audit.

## 4. Other system/config reference candidates

| Table | Current evidence | Classification |
|---|---|---|
| `accounting_integrations` | Prisma + blueprint docs; no active backend service/controller use found | Schema-only/dormant; accounting export integration not verified |
| `sync_conflict_logs` | Prisma + blueprint docs; no active sync conflict route/service found | Schema-only/dormant; sync engine and conflict resolution not verified |
| `tenant_branding` (operational schema) | Prisma + blueprint docs; no active operational backend CRUD found in current search | Schema-only/dormant; do not confuse with Central tenant branding columns/routes |
| `announcements`, `surveys`, `survey_questions`, `survey_responses` | Prisma and blueprint; no mounted Communication route | Dormant/unwired; GAP-0093 |
| `announcement_reads` | Relation to announcements; service helper exists but markRead controller path unmounted | Dormant helper hazard; GAP-0085 |

## 5. Acceptance and roadmap decisions

1. Product owner must confirm whether announcements/surveys are in the first installable release. If not, hide/disable placeholder navigation and keep the services unmounted.
2. If included, mount a single canonical Communication router and authorize by company + audience for list, detail, send, mark-read and survey response/result paths.
3. Mark-read must resolve an active announcement in the authenticated company and verify the user is in its audience before writing `announcement_reads`.
4. Survey create/question/response/results must validate survey and question ownership by company and bind employee responses to authenticated employee identity.
5. Do not advertise scheduled reports or temporary signed export downloads until `temp_exports` storage, owner/company checks, expiry, cleanup and audit are implemented and tested.
6. Accounting integrations, sync conflict resolution and operational tenant branding remain out of active scope until mounted route/service evidence and owner approval exist.

## 6. Verification and safety

- Sources: `backend/server.js`; `notifications.routes.js`; `notification.routes.js`; `notifications.controller.js`; `notifications.service.js`; `reports.routes.js`; `reports.controller.js`; `backend/prisma/schema.prisma`; `frontend/src/router/clientRoutes.jsx`.
- No tests, Prisma validation/generation, runtime HTTP, SQL parsing/execution, DB/catalog query, migration, backup/restore, deployment, payment/provider, credential or destructive operation.
- No application source/test/schema/SQL changed. Documentation-only checkpoint; `main` untouched.
- No new canonical gap ID assigned and no existing finding closed. `copyAllowed=false`.

**Next:** Finish the remaining system/reference candidate reconciliation (audit actors, sync, temporary export and tenant config) and then independently verify the complete 121-finding matrix and implementation dependency roadmap.
