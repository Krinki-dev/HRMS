# Cycle 01 — Source Audit Phase 127: Mounted route, permission and service-contract matrix

Date: 2026-12-01
Branch: architecture/postgres-tenant-isolation
Mode: Static route-mount, middleware, controller and service review
Protected main: untouched
Application source/tests/schema/SQL: unchanged

## Scope
Map standard server mounts to route middleware, check selected route-to-controller-to-service contracts, and compare permission gates with company/employee ownership controls. This is a source audit, not an authenticated HTTP authorization test.

## Server mount inventory
- backend/server.js mounts Platform, Auth, Employees, Attendance, Leave, Payroll, Compliance, Dashboard, Recruitment, Performance, Training, Assets, Expenses, Reports, Notifications, Roles, Settings and Notification configuration under explicit prefixes.
- Audit logs and Automation are mounted through safeUse; this wrapper catches module-load exceptions and logs a warning rather than failing server startup. This is an observability/availability trade-off; no route-load failure was induced and no new defect is assigned.
- The server applies tenant middleware and tenant-session middleware to /api/v1 before module routers. Most business routers apply auth and module entitlement middleware internally; exceptions such as Dashboard and Roles require an explicit policy decision rather than assuming the common guard is present.

## Route and permission matrix

| Route family | Guard pattern observed | Audit disposition |
|---|---|---|
| Employees | Auth + employees module; view/create/edit/delete and sensitive-payload guards | Positive controls; export permission mismatch remains GAP-0096 |
| Attendance | Auth + module; admin operations have view/create/edit/delete; self-service check-in/out and regularization submission are auth-only | Self-service intent plausible; transitions remain GAP-0123 |
| Leave | Auth + module; view/edit/create/delete on management routes; employee self-service paths are auth-bound | No new route gap; state atomicity GAP-0122 |
| Payroll | Auth + module; run/salary/payslip admin mutations use create/edit/delete; self-payslip routes are auth-only | User↔employee/company binding remains GAP-0046 |
| Compliance | Auth + module; summary and filing actions use view/create/edit | UAN batch atomicity GAP-0142; child reader scope GAP-0086 |
| Recruitment | Auth + module; CRUD routes use action guards; interview feedback is auth-only | GAP-0024 already records missing assigned-interviewer and recruitment permission gate |
| Performance | Auth + module; cycle and manager actions use guards; employee goal and self-appraisal routes use auth-only | Service scopes goal mutations to authenticated employee; role policy for self-service remains under GAP-0009 review; cycle mutation ownership GAP-0025 |
| Training | Auth + module; training management uses view/create/edit/delete; feedback and my-trainings use auth-only | Self-service feedback path validates training/employee in service; GAP-0026 awaits CI/E2E |
| Assets | Auth + module; all management routes use view/create/edit/delete | Existing ownership/lifecycle GAP-0027, GAP-0084, GAP-0135 |
| Expenses | Auth + module; claims/policies use action guards; receipt upload is auth + module only, without an explicit expenses.create guard | Permission policy/receipt ownership should be clarified under GAP-0009; file limits/scanning remain GAP-0028 |
| Reports | Auth + reports module + reports.view | Payroll child reader GAP-0086 |
| Settings | Auth; most management actions use role and settings permission guards | GET departments/designations/branches omit settings.view: GAP-0087 |
| Roles | Auth + settings permission guards | No separate module entitlement middleware observed; verify product policy under GAP-0009 |
| Dashboard | Auth only; no explicit dashboard module or permission guard | Existing GAP-0130 includes company scope and explicit module/role policy confirmation |
| Audit logs | Auth + settings.view/export | Company scope remains GAP-0108; audit module entitlement policy not certified |
| Notifications | Mounted configuration routers use auth and notification permission guards | Announcement controller/helper remains unmounted; GAP-0085/0093 |
| Platform admin | Router-level auth + superAdmin helper | Helper accepts JWT role name super_admin as alternative to Central is_platform_admin: GAP-0095 |
| Public Platform | Registration, lookup and branch-link routes are intentionally public | Unauthenticated branch-link request remains GAP-0099 |
| Automation/KYC | Auth is global; nested task management and task inputs lack HR/creator permission gate | GAP-0088 and GAP-0089 remain open |

## Route-to-controller/service observations
- Performance goal create/update/delete are authenticated self-service routes. Controller derives employeeId from authenticated principal; service validates active company employee and binds goal to that employee and a company-owned cycle. Do not classify these as unscoped cross-company writes. approveGoal remains manager/edit gated and cycle/company scoped.
- Training feedback and my-training paths are auth-only self-service routes; selected service paths validate training and employee company. GAP-0026 remains Fixed — Awaiting CI/E2E verification, not fully closed.
- Recruitment interview feedback is auth-only and lacks assigned-interviewer authorization; existing GAP-0024.
- Expenses receipt upload is mounted without a dedicated expenses.create permission check. The upload returns a MinIO object reference/URL and does not itself create a claim; whether employee self-service upload is intended must be decided. Do not assume this alone is a confirmed privilege escalation. Ensure it is bound to an authenticated employee/claim workflow and covered by file security controls in GAP-0028.
- Dashboard is authenticated but lacks explicit dashboard module/action middleware and has unscoped company queries; GAP-0130 remains the canonical finding.
- Settings departments/designations/branches GETs omit settings.view while corresponding mutations use admin role and permission guards; GAP-0087.
- Platform admin helper accepts role === super_admin from the access token as an alternative to Central platform-admin status; GAP-0095.
- Automation task list/detail/input/cancel routes remain authenticated-only without HR/creator role enforcement; GAP-0088/GAP-0089.
- Roles route uses settings permission guards but no local module entitlement guard; product/plan policy needs explicit confirmation before changing route behavior.

## Test coverage assessment
- module-entitlements.test.js tests the entitlement middleware itself and selected sensitive-data permission helpers. It does not enumerate mounted routes or prove each route has the intended middleware.
- ownership-regression.test.js covers selected ownership/service contracts and controller argument wiring; it is not a complete route permission matrix.
- Existing focused tests cover Training, Performance, Assets, Attendance, Leave, Payroll, Compliance and tenant/auth flows. No single route-matrix test was found that asserts all mounted routes' authentication, module entitlement, permission action, principal binding and ownership guards.
- No tests were executed. No authenticated HTTP requests, server boot, database/catalog queries, SQL/migration, deployment, provider or customer-data operations were performed.

## Existing findings revalidated — no new GAP IDs
- GAP-0009 P1: Full RBAC and self-service ownership audit remains open. Phase 127 adds exact review targets: Expenses receipt upload lacks an explicit action permission; Roles and Audit entitlement policy needs confirmation; self-service exceptions must be explicitly documented and principal-bound. Do not treat every auth-only self-service route as defective.
- GAP-0024 P1: Recruitment interview feedback permission and assigned-interviewer authorization.
- GAP-0025 P1: Performance cycle/goal/appraisal company ownership.
- GAP-0026: Training ownership source fixes await CI/E2E verification.
- GAP-0087 P2: Settings GET departments/designations/branches omit settings.view.
- GAP-0095 P1: Tenant role-name super_admin can satisfy platform admin gate.
- GAP-0096 P1: Employee CSV export uses view instead of export permission.
- GAP-0099 P2: Public branch-link request lacks requester proof/authority.
- GAP-0108 P1: Audit activity/list company scope.
- GAP-0130 P1: Dashboard missing company scope and explicit permission/module policy.
- GAP-0088/GAP-0089: Automation task confidentiality and cancellation ownership.
- GAP-0028: Expense receipt upload limits/content filtering/scanning.
- No new GAP ID assigned; the current canonical IDs cover confirmed issues. Route policy ambiguities are documented as owner decisions, not overstated as proven vulnerabilities.

## Disposition
- New GAP IDs: none.
- No application source, test, Prisma schema or SQL changed; documentation-only audit record; copyAllowed=false; protected main untouched.
- This phase does not provide route-level RBAC sign-off. All modules remain Not Assessed until policy decisions and authenticated positive/negative route tests are complete.
- P0 release gates GAP-0002, GAP-0003, GAP-0004, GAP-0006 and Central RLS/role verification remain unresolved.

## Next recommended audit
Continue with a principal-binding and sensitive-response matrix: authenticate each request principal to one active company employee, review all endpoints that return bank, tax, identity, document, KYC, payslip or automation data, and reconcile each sensitive field with the dedicated permission and test. Avoid closing broad GAP-0009 until every mounted route has an explicit documented self-service or role-permission decision.
