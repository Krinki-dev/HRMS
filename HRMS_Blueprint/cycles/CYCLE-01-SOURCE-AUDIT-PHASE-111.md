# Cycle 01 — Phase 111: Dashboard company isolation and frontend contract audit

**Date:** 2026-12-01 (Asia/Kolkata)  
**Repository:** `Krinki-dev/HRMS`  
**Branch:** `architecture/postgres-tenant-isolation`  
**Scope:** Unique Dashboard backend aggregation ownership and DashboardPage → dashboardApi contract tracing. Static source and test-inventory review only.

## 1. Executive result

- **GAP-0130 P1 added:** authenticated Dashboard statistics queries do not apply the resolved `req.user.companyId` to company-owned employee, attendance, leave and recruitment data. The endpoint can aggregate another company's workforce and operational activity when companies share a tenant operational database.
- **GAP-0131 P2 added:** DashboardPage calls optional API methods that dashboardApi does not export, so Recent Activity and Upcoming Birthdays panels always fall back to empty arrays. The backend already exposes activity and returns birthday data inside stats, but the page does not consume either correctly.
- The Dashboard activity endpoint also reads audit_logs without a company predicate. This is mapped to existing GAP-0108 (audit-log reader company scoping); no duplicate ID.
- No Dashboard-specific test file exists in the inspected `backend/test` inventory. No tests were executed.
- This is new Dashboard source-to-UI coverage; it is not a revalidation of Phase 108/109.

## 2. Exact source evidence

| File | Blob SHA | Observation |
|---|---|---|
| `backend/modules/dashboard/dashboard.routes.js` | `051672ef1f1351cf51f0b45887437258b667612a` | Auth middleware is applied. `/stats` and `/activity` are mounted handlers in this router; no Dashboard module/permission middleware is present in this file. |
| `backend/server.js` | `681496f2a86b4ca6ed7d17eb5c91ecae6a63b06c` | Router is mounted at `/api/v1/dashboard`. |
| `frontend/src/services/dashboardApi.js` | `60176ad72d936afe2202a012165e895beea2fc18` | Exports `getStats()` and `getActivity()` only. |
| `frontend/src/pages/dashboard/DashboardPage.jsx` | `acc5354c8b74cbd6b8c1eaa30e6db649dc58d882` | Calls `getRecentActivities?.()` and `getUpcomingBirthdays?.()`; neither method is exported. |
| `frontend/src/App.jsx` | `66b78850060053e0b1190f2946029b5848bbf6c1` | DashboardPage is imported and routed into the application. |
| `backend/test` directory inventory | fetched at Phase 111 | No Dashboard-specific test file was present in the listed test suite. |

## 3. GAP-0130 — P1 — Dashboard statistics are not scoped to the authenticated company

**Status:** Open — source-confirmed missing company predicates; no two-company HTTP reproduction performed.

### Current behavior

The handler reads `req.user.companyId`, but the value is not used in the query predicates for the following aggregates:

- Active employee count: `employees.count({ where: { status, deleted_at } })`.
- Present-today attendance count: filters date and status only.
- Approved leave count for today: filters status/date only.
- Open recruitment position count: filters status/deleted_at only.
- Pending leave count: filters status only.
- Upcoming birthdays: fetches all active employees with DOB, then returns names/codes for the next seven days.

In a tenant DB shared by multiple operational companies, these values can include another company's headcount, attendance, leave, vacancies and employee names. This is a company data-isolation defect, not merely a dashboard calculation issue.

The route applies authentication but does not apply explicit Dashboard module/permission checks in the reviewed router. The core finding is the missing company predicates; owner/product policy for which roles may view dashboard metrics should also be verified.

### Required remediation and acceptance

- Apply the authenticated operational `companyId` to every company-owned aggregate and employee lookup. For models without a direct company column, constrain through a validated company-owned employee relation.
- Do not accept company IDs from query/body parameters as the security boundary.
- Decide and enforce the intended dashboard permission/module entitlement policy.
- Add disposable PostgreSQL + authenticated HTTP tests with Company A and Company B sharing one tenant DB. Seed distinct employees, attendance, leave, requisitions and birthdays; assert A sees only A's totals and names and vice versa.
- Include deleted/inactive employees, boundary dates/timezone and employees with null DOB.
- Assert no unscoped fallback query occurs if company identity is missing; fail closed.

## 4. GAP-0131 — P2 — Dashboard panels call API methods that do not exist

**Status:** Open — source-confirmed frontend/API contract mismatch; no browser test performed.

### Current behavior

- `dashboardApi.js` exports `getStats` and `getActivity`.
- `DashboardPage.jsx` invokes `dashboardApi.getRecentActivities?.()` and `dashboardApi.getUpcomingBirthdays?.()`.
- Optional chaining means the absent methods do not throw; each query resolves a hard-coded empty array. The UI consequently displays “No recent activity” and “No upcoming birthdays” rather than data.
- Backend `/activity` returns `{ logs }`; `/stats` already includes `upcomingBirthdays`, but the page does not read that field for its birthday panel.

### Required remediation and acceptance

- Align the API client and page to the actual endpoints/response envelopes; either expose named methods or consume `getActivity()` and `stats.upcomingBirthdays`.
- Define a consistent response type for activity items and birthday items.
- Add frontend tests proving each panel renders populated data, empty state, loading state and API failure state.
- Add a browser E2E test that loads dashboard with seeded activity and birthdays and verifies both sections.

## 5. Existing finding cross-reference — GAP-0108

The `/activity` handler queries the latest audit_logs rows with no `company_id` or company-owned actor join predicate. This is another reader path in the already-recorded audit-log company-scope family GAP-0108. It is documented as a scope expansion under GAP-0108, not a new gap ID.

## 6. Verification boundary and status

- Static route/controller/UI/API/test-inventory inspection only.
- No tests, browser, HTTP requests, database/catalog access, SQL/migration, deployment or customer data were used.
- No application source, tests, Prisma schema or SQL changed.
- Documentation-only audit; `main` untouched; `inventoryOnly = true`; `copyAllowed = false`.
- Dashboard module remains Not Assessed in the formal tracker until full functional, permission, integration and E2E acceptance is complete.
