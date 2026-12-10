# Cycle 01 — Phase 45 Source Audit: Platform Privilege Boundary, WebSockets, and Employee Data Exchange

**Date:** 2026-11-30  
**Branch:** `architecture/postgres-tenant-isolation`  
**Scope:** Platform-admin authorization, role creation/assignment, WebSocket ticket lifecycle and notification scoping, employee CSV export/import, employee workbook schema wiring, public branch-link request route, and selected Central raw SQL construction.  
**Method:** Static source inspection only. No tests, requests, jobs, database, external provider, deployment or customer data were executed or changed.

## 1. Executive result

This pass identified a **source-confirmed platform-admin privilege escalation path**: a tenant-owned role can be named `super_admin`, assigned to a tenant user, embedded verbatim in the signed access token, and accepted by platform-admin middleware as an alternative to the Central `is_platform_admin` flag. This is a P1 release blocker.

It also identified employee CSV export permission overreach and CSV formula-injection exposure, plus operational limitations in the in-memory WebSocket ticket store. The public branch-link request endpoint can create a pending request without authenticated proof that the requester controls the target workspace; it is a potential abuse/denial-of-service vector, not a direct tenant-data read.

## 2. GAP-0095 — Tenant role name can satisfy platform super-admin gate

**Severity:** P1  
**Status:** Open — source-confirmed authorization design flaw; runtime exploit test not run.

### Evidence chain

1. `backend/modules/platform/admin.routes.js` defines:
   `if (!req.user || (!req.user.is_platform_admin && req.user.role !== 'super_admin')) return 403;`
   The entire `/api/v1/platform/admin` router uses `auth, superAdmin`.
2. `backend/shared/middleware/auth.js` correctly obtains `is_platform_admin` from Central `central_user_index` and sets the request field from that value, not from the JWT.
3. However, the same middleware copies `decoded.role` from the access token to `req.user.role`.
4. `backend/modules/auth/auth.service.js` signs the access token with `role: user.role?.name || 'employee'`.
5. `backend/modules/roles/roles.service.js` allows a tenant-owned custom role to use any non-empty trimmed name and marks it `is_system: false`. It does not reserve/reject `super_admin`.
6. The same service permits a user with the Settings edit permission to assign a company-owned role to any user in that company, including the caller's own user ID. The role route exposes create and assign operations under Settings create/edit permissions.

### Consequence

A tenant administrator who can create and assign roles can create a tenant role named exactly `super_admin`, assign it to their own account, sign in again to obtain a token containing that role name, and pass the platform-admin middleware even though Central `is_platform_admin` is false. Platform-admin routes expose cross-tenant administration, so this is a platform-boundary escalation.

The source chain is complete. No exploit was executed against a running system.

### Required correction

- Platform-admin authorization must depend exclusively on the trusted Central `is_platform_admin` identity flag, with a fail-closed Central lookup.
- Never use tenant-controlled role names or tenant JWT role claims as platform privilege evidence.
- Reserve/reject privileged platform role names in tenant role create/update as defense in depth.
- Add a regression test proving a tenant-created `super_admin` role cannot access any platform-admin route, while a Central-indexed platform admin can.
- Audit any other route/middleware that uses `req.user.role` as a platform-level privilege signal.

## 3. GAP-0096 — Employee CSV export bypasses export permission and exposes personal data

**Severity:** P1  
**Status:** Open — source-confirmed permission mismatch; runtime authorization test not run.

### Evidence

- `backend/modules/employees/employees.routes.js` protects `GET /export.csv` with `checkPermission('employees', 'view')`, not `checkPermission('employees', 'export')`.
- The RBAC model includes a distinct `export` action. Role templates explicitly distinguish view from export; for example the Manager template has employee view access but does not grant employee export.
- `employees.controller.js` exports employee code, first/last/middle name, phone, personal email, work email, date of birth, joining date, employment type, status, gender, marital status, blood group, department, designation, branch and manager details.
- `employees.service.js` scopes the export query to the authenticated `company_id`, which is positive company isolation, but it returns up to 2,000 records.

### Consequence

A user who has employee view permission but not employee export permission can still bulk-download a substantial set of employee personal data. This bypasses the intended RBAC export boundary. Sensitive-field-specific permission policy should also be reviewed for personal contact and date-of-birth fields.

### Required correction

- Require the dedicated `employees.export` permission.
- Define which exported columns require `view_sensitive` or another explicit PII permission; consider a least-privilege default column set.
- Add tests for view-only, export-enabled, and sensitive-field-denied roles, plus two-company isolation.

## 4. GAP-0097 — CSV export does not neutralize spreadsheet formulas

**Severity:** P2  
**Status:** Open — source-confirmed unsafe CSV serialization pattern; spreadsheet execution not tested.

### Evidence

- `employees.controller.js` quotes each CSV cell and doubles embedded quotes.
- It does not neutralize values beginning with spreadsheet formula characters such as `=`, `+`, `-` or `@`, including after leading whitespace/control characters.
- Employee names, email, department/designation/branch labels and manager names can contain user-controlled text and are included in the export.

### Consequence

When a recipient opens the exported CSV in spreadsheet software, a crafted field may be interpreted as a formula rather than inert text. Quoting a CSV field is not a formula-neutralization control.

### Required correction

- Apply a well-reviewed spreadsheet-safe cell encoder to every exported text cell, with explicit treatment for leading whitespace/control characters and formula prefixes.
- Preserve legitimate negative numeric values in numeric columns without weakening text-cell protection.
- Add tests for `=`, `+`, `-`, `@`, tab/CR/LF prefixes, quoted strings, commas, quotes and Unicode.

## 5. GAP-0098 — WebSocket ticket store is process-local

**Severity:** P2  
**Status:** Open — deployment-topology limitation; not a tenant-authorization bypass.

### Evidence

- `backend/shared/utils/wsTicket.js` stores one-time tickets in a module-local JavaScript `Map` with a 15-second TTL.
- `POST /auth/ws-ticket` is authenticated and verifies an active operational user/company membership against the current tenant context before issuing the ticket.
- `server.js` consumes the ticket from the local map during WebSocket upgrade and rejects unknown/expired tickets.
- Notification socket registration stores the immutable user/tenant/company tuple; notification broadcasts compare exact tenant and company pairs.
- Existing unit tests cover one-time ticket consumption, missing identity rejection and tenant/company broadcast isolation.
- No shared ticket store, cross-replica routing guarantee or deployment sticky-session guarantee was established from the inspected source.

### Consequence

If ticket issuance and WebSocket upgrade land on different application replicas, the second process will not recognize the ticket and the connection will fail closed. This is an availability/reliability issue, not a cross-company broadcast vulnerability in the reviewed implementation.

### Required correction

- Either guarantee and verify same-instance routing for ticket issuance and upgrade, or use a shared short-lived one-time ticket store with atomic consume semantics.
- Keep the current 15-second TTL, single-use semantics and verified tenant/company identity binding.
- Add a multi-instance integration test and expiry/replay tests.
- Review WebSocket Origin/path policy as a separate hardening task; no Origin-based exploit is asserted in this report.

## 6. GAP-0099 — Public branch-link request can reserve a GSTIN without requester authentication

**Severity:** P2  
**Status:** Open — potential abuse/denial-of-service vector; no data disclosure established.

### Evidence

- `server.js` mounts `platform.routes.js` under `/api/v1/platform` after tenant-context middleware but without a router-level `auth` guard.
- `platform.routes.js` exposes `POST /link-branch` without route-level authentication or permission middleware.
- The route accepts caller-supplied `targetTenantId` and `gstin`.
- `requestBranchLink()` validates GSTIN syntax and that its PAN matches the target tenant's PAN. It rejects GSTINs already registered to a tenant and rejects any GSTIN with an existing branch-link row.
- It then inserts a pending row into Central `tenant_branch_links`. The requester is not authenticated as a member/admin of the target tenant and no OTP/proof-of-control is checked in this path.

### Consequence

A remote caller who knows a target tenant ID and matching PAN can submit a pending branch-link request for a GSTIN without proving authority to act for that tenant. Since the duplicate check blocks an existing row for that GSTIN, a fabricated request may prevent the legitimate request from being submitted until manually resolved. This is not proof that a pending request is automatically approved or that tenant data is exposed.

### Required correction

- Require an authenticated, active member of the target Central tenant and an authorized company-admin role, or implement a verified invitation/OTP workflow.
- Bind the target tenant from verified server-side identity rather than trusting a caller-supplied tenant ID.
- Add rate limits, idempotency, pending-request expiry and an audited cancellation/review path.
- Test unauthenticated, wrong-tenant, wrong-PAN, duplicate and legitimate authorized flows.

## 7. Employee workbook/import-export wiring and validation

- The standard server mounts `employees.routes.js`; its active import route is JSON `POST /bulk-import`, capped at 1,000 rows and guarded by employee create permission plus sensitive-payload permission for Aadhaar/PAN/UAN/ESI/disability fields.
- The bulk import service resolves department, designation and branch names only against rows filtered by the authenticated `company_id`; it then calls employee create with those resolved IDs. This is positive company scoping for that bulk-import path.
- `employee-workbook.schema.js` and `shared/import-export/workbookSchema.js` define workbook validation metadata and formula/non-primitive cell rejection, but the inspected standard server route tree contains no XLSX workbook import/export endpoint or service wiring. Treat these files as dormant schema/validation infrastructure, not an active protected workbook workflow.
- The active CSV export route has the separate authorization and formula-neutralization gaps above.
- Employee create/update service methods accept `departmentId`, `designationId` and `branchId` and write those references without an explicit same-company parent lookup in the inspected methods. This strengthens GAP-0046's employee-to-organization relational-integrity concern. Bulk import resolves IDs from company-filtered maps, but direct create/update requests do not use that resolver. Add same-company parent validation to direct create/update and negative tests.

## 8. Selected Central raw SQL review

- Reviewed dynamic raw SQL in `admin.routes.js`: tenant list predicates are assembled from fixed SQL fragments; request values are bound through positional parameters; pagination limit is converted to a number and capped at 100 before interpolation. Tenant update column names are selected from fixed source literals and values are bound. No user-controlled SQL identifier/value interpolation was found in these reviewed builders.
- Reviewed `platform.service.js` branch-link SQL and `platform.routes.js` GST lookup SQL: user-supplied values are passed through Prisma tagged-template parameters. No SQL injection was identified in these selected paths.
- This is not a repository-wide raw SQL certification. Remaining scripts, migrations, other services, worker queries and generated SQL still need inventory and review.
- `permanentlyDeleteTenant()` contains a fail-closed unconditional restore-verification throw before its later destructive SQL block. The later statements are unreachable in the inspected control flow; the permanent-deletion guard remains intact.

## 9. Test and verification limits

- No tests were executed. Existing WebSocket unit test files were inspected only.
- No HTTP requests, live exploit, database query, worker, file import/export, payment, external provider or deployment was executed.
- No application source, test, database, SQL/DDL, migration, deployment, credential, payment or customer data changed.
- `main` remains untouched.

## 10. Reviewed source blob SHAs

| File | Blob SHA |
|---|---|
| `backend/modules/platform/admin.routes.js` | `68baa5476a1e7590e9c5e825edb12144b11143b9` |
| `backend/shared/middleware/auth.js` | `76a056c0e1e46e34a1e95beb9ac8e617cfb52420` |
| `backend/modules/auth/auth.service.js` | `72de652002b1d65deab172c1cd38db282f5131de` |
| `backend/modules/roles/roles.service.js` | `0f0a7075f8699dbfeae8396eb6b73b59525d8878` |
| `backend/modules/roles/roles.routes.js` | `84d5259df5d2aa4614be80c8ab840e534b1327bf` |
| `backend/modules/auth/auth.routes.js` | `47dbb6b847b909c5e90f0f188c0fc05f1f284a9a` |
| `backend/shared/utils/wsTicket.js` | `0dea9576e80b27ce7fa321d68641cfbe13a9515d` |
| `backend/modules/notifications/notifications.service.js` | `4231cfd50440492e3af451d3759bbcb5bde20378` |
| `backend/server.js` | `681496f2a86b4ca6ed7d17eb5c91ecae6a63b06c` |
| `backend/modules/employees/employees.routes.js` | `e778d21fa4b368fa3dd387b27e19b56c13c166c6` |
| `backend/modules/employees/employees.controller.js` | `9177cfaf8439dca730fb299a575f8863cfefc7de` |
| `backend/modules/employees/employees.service.js` | `1ba30c3b9e438998a74c0865f9dabe31b6412fad` |
| `backend/shared/import-export/workbookSchema.js` | `c76958df61d2eb2d626dfd82985ddce5b36f69bc` |
| `backend/modules/employees/employee-workbook.schema.js` | `b0bcc4d62af6a2c668744f6efc89b0639e151b96` |
| `backend/modules/platform/platform.routes.js` | `f537783ec36dad56c93b9a03a8da8ae31cce3c54` |
| `backend/modules/platform/platform.service.js` | `664b4f0ebe8a9d8610e2d7d319df682889fc75a6` |

## 11. Status and next work

- New findings: GAP-0095 through GAP-0099.
- GAP-0046 strengthened with direct employee create/update reference validation.
- HRMS-D-004 remains In Progress. The overall audit and implementation-plan verification remain incomplete.
- Next: review remaining platform-admin handlers and Central raw SQL consumers, then continue route/service coverage for imports/exports, WebSockets and any platform control paths not covered here. Consolidate findings into the implementation plan only after the remaining audit is complete.
