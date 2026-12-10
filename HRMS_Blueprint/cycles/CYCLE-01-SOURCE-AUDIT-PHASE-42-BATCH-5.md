# Cycle 01 — Phase 42 Source Audit: Dashboard and Communication Wiring

**Date:** 2026-11-30  
**Branch:** architecture/postgres-tenant-isolation  
**Scope:** Dashboard stats/activity routes, notification/announcement service and controller wiring, communication/survey route presence in standard server registration.  
**Method:** Static source and route-tree inspection only. No application code changed and no tests were run.

## 1. Findings summary

| Finding | Priority | Status | Summary |
|---|---:|---|---|
| GAP-0092 | P1 | Open | Dashboard stats and activity queries omit company_id despite resolving authenticated companyId; cross-company aggregate and personal data exposure in shared operational schema |
| GAP-0093 | P2 | Open / feature wiring not found | Communication announcement controller/service are not mounted in standard server route tree; survey tables exist but no survey service/routes/controller were found in inspected backend path; documented communication API flows are not wired in server |

## 2. GAP-0092 (P1) — Dashboard queries are not company-scoped

**Reviewed:** backend/modules/dashboard/dashboard.routes.js; backend/server.js.

The dashboard router applies authentication globally and reads req.user.companyId, but the variable is not applied to the Prisma queries.

GET /stats omits company_id from:
- employees.count (total active employees)
- attendance.count (present/half-day today)
- leave_applications.count (approved leave today)
- job_requisitions.count (open positions)
- leave_applications.count (pending leaves)
- employees.findMany (upcoming birthday names, employee codes and birth dates)

GET /activity omits company_id from audit_logs.findMany, returning the latest audit records and actor details across the shared operational schema.

In Free/Trial shared public storage, multiple operational companies can coexist in the same tables. These unfiltered queries therefore aggregate and may expose another company's counts, activity, employee names/codes and birthdays. The activity endpoint also returns log action/module/record identifiers and actor information. The router has authentication but no company filter and no dashboard-specific permission gate.

**Required remediation**
1. Add company_id = req.user.companyId to all direct company-owned model queries.
2. For child/employee-owned tables, use company-scoped parent relation predicates (e.g. attendance.employee.company_id) where direct company_id is absent.
3. Add two-company integration tests for every dashboard stat and activity log; ensure Company A receives no Company B rows or aggregate contribution.
4. Review dashboard access policy separately; authentication is not a substitute for ownership scoping.

## 3. GAP-0093 (P2) — Communication/announcement/survey API wiring not found

**Reviewed**
- backend/server.js
- backend/modules/notifications/notifications.controller.js
- backend/modules/notifications/notifications.service.js
- backend/modules/notifications/notifications.routes.js
- backend/modules/notifications/notification.routes.js
- backend/prisma/schema.prisma

The standard server route tree mounts:
- /api/v1/notifications to notifications.routes.js, which contains notification configuration and SMTP/SMS test endpoints.
- /api/v1/config/notifications to notification.routes.js, also configuration endpoints.

It does not mount notifications.controller.js. The notifications service contains announcement creation/list/unread/mark-read helpers, but the corresponding controller handlers are not wired through the inspected standard route tree. No /api/v1/communication mount was found.

The Prisma schema contains announcements, announcement_reads, surveys, survey_questions and survey_responses. Product flow documentation describes communication/announcement and survey APIs, but no survey routes/service/controller were found in the inspected backend route tree.

**Disposition**
- Treat announcement and survey functionality as **Not Wired / Not Verified**, not as implemented merely because schema/service/controller fragments exist.
- GAP-0085's markRead remains a dormant-code hazard: the standard server route tree does not mount the handler.
- Do not add new routes until the approved feature contract, company/audience authorization, permissions, data retention and tests are defined.

**Required remediation**
1. Confirm intended launch scope for announcements and surveys.
2. If in scope, create one canonical communication router with company-scoped announcement CRUD/list/read and survey create/respond/results flows.
3. Enforce audience membership and company ownership on every read/write; validate respondent employee belongs to active company; protect anonymous survey semantics and prevent identity leakage.
4. Add authenticated two-company integration tests and route permission tests.
5. If out of launch scope, mark the module deferred and hide its UI/API entry points rather than leaving ambiguous partial handlers.

## 4. Reviewed blob SHAs

| File | Blob SHA |
|---|---|
| backend/modules/dashboard/dashboard.routes.js | 051672ef1f1351cf51f0b45887437258b667612a |
| backend/modules/notifications/notifications.controller.js | fd28c8a15e28d6b35f256431e2f7cf7f56a175a9 |
| backend/modules/notifications/notifications.service.js | 4231cfd50440492e3af451d3759bbcb5bde20378 |
| backend/modules/notifications/notifications.routes.js | ef0555fd5e9f7702777276e04411d5858a6ab9d0 |
| backend/modules/notifications/notification.routes.js | 67c42ce109d88ac8286a73808ce7d1a186dddd37 |
| backend/server.js | 681496f2a86b4ca6ed7d17eb5c91ecae6a63b06c |
| backend/prisma/schema.prisma | 39fb35175b4daa6767d1575bc6f8eef8e3449066 |

## 5. Status

- Dashboard: source-confirmed P1 company-scope defect; no fix made.
- Communication: current server registration exposes configuration routes only; announcements/surveys not wired in the inspected backend tree.
- HRMS-D-004 and overall analysis remain In Progress.
- No application code, tests, DB, DDL, migration, deployment, payment, credentials or customer data changed; main untouched.
