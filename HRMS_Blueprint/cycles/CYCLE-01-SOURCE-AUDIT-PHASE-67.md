# Cycle 01 — Phase 67 source audit: mounted route and tenant/company authorization matrix

**Date:** 2026-11-30  
**Repository:** Krinki-dev/HRMS  
**Branch:** architecture/postgres-tenant-isolation  
**Starting HEAD:** d1566ac72eaee870392b79ee97df1cf8066b211f  
**Scope:** Enumerate standard server mounts and review route-level authentication/permission controls alongside selected controller/service ownership predicates. Documentation-only.

## 1. Executive result

- Verified branch HEAD was identical to Phase 66 final commit before this batch.
- Enumerated the working-branch recursive tree: 614 blobs, not truncated; identified 27 module route files and checked all 27 plus server.js.
- The standard server applies tenant middleware and tenant-session middleware to all /api/v1 requests, then mounts platform, auth, HR, automation and configuration modules. Tenant resolution is not equivalent to user authentication or authorization.
- Most operational modules use router-level auth plus module and action permission middleware. Some self-service routes use auth alone and derive employee/company identity from the token; the service layer supplies ownership predicates. Those must be tested as actor/target pairs, not misclassified solely from route middleware.
- Revalidated platform admin JWT role-name fallbacks in admin, plans and document-review routes (GAP-0095); caller-supplied subscription tenant IDs under role-name guards (GAP-0100); public branch-link request (GAP-0099); KYC employee link company ownership (GAP-0109); OTT membership binding (GAP-0111); audit list scope (GAP-0108); KYC worker datasource (GAP-0113).
- Identified GST routes mounted without route-level auth. The endpoints may be intentionally public lookup APIs, so no new gap ID is assigned pending owner confirmation of the public-access contract. However, lookup persistence takes tenantId from request body for optional gst_lookup_log attribution; it does not derive tenant identity from a verified session. If ENABLE_GST_AUDIT_LOG is enabled, that field is caller-controlled. This requires a documented public/API contract and server-derived audit attribution.
- No new numbered risk assigned in this phase. No tests executed.

## 2. Mount inventory and middleware order

backend/server.js mounts tenantMiddleware then tenantSessionMiddleware on /api/v1, followed by these module routes:

| Prefix | Route module | Route-level pattern observed |
|---|---|---|
| /platform | platform.routes.js | Public registration, branch-link and GST/pincode/sitemap lookup routes; branch-link GAP-0099 |
| /platform | brand.routes.js | Public marketing/brand reads; authenticated onboarding and company-document routes; reviewer gate GAP-0095 |
| /platform | plans.routes.js | Public plan catalog/calculation; authenticated self-service; JWT role-name platform admin guard GAP-0095 |
| /platform/admin | admin.routes.js | Router-wide auth + superAdmin; JWT role-name fallback GAP-0095 |
| /platform/subscribe | subscription.routes.js | Public provider webhooks; authenticated self-service; admin paths use restrictTo role names + caller tenant ID, GAP-0100 |
| /auth | auth.routes.js | Public login/lookup/OTP/reset flows; authenticated logout/me/change-password/OTT create/ws-ticket; OTT exchange unauthenticated, GAP-0111 |
| /employees | employees.routes.js | Router-wide auth + module enablement + action/sensitive permissions; parent employee ownership GAP-0082; same-company references GAP-0046 |
| /attendance | attendance.routes.js | Router-wide auth + module enablement + action permissions; audit writer payload GAP-0112 |
| /leave | leave.routes.js | Router-wide auth + module enablement; mix of action permissions and self-service auth-only routes; service layer scopes employee and company |
| /payroll | payroll.routes.js | Router-wide auth + module enablement + action permissions; payroll relationship risks GAP-0081, GAP-0106, GAP-0107 |
| /compliance | compliance.routes.js | Router-wide auth + module enablement + action permissions; one TDS declaration route repeats auth but lacks explicit action permission; service/data scope remains separately required |
| /dashboard | dashboard.routes.js | Router-wide auth; GAP-0092 query scoping remains open |
| /recruitment | recruitment.routes.js | Router-wide auth + module enablement + action permissions; interview feedback is auth-only self-service and needs target-ownership test |
| /performance | performance.routes.js | Router-wide auth + module enablement; manager actions have permissions; own-goal/self-appraisal routes are auth-only and rely on service ownership |
| /training | training.routes.js | Router-wide auth + module enablement; administrative actions have permissions; feedback is auth-only and must be bound to caller's own nomination/employee |
| /assets | assets.routes.js | Router-wide auth + module enablement + action permissions; GAP-0027, GAP-0084 remain |
| /expenses | expenses.routes.js | Router-wide auth + module enablement; receipt upload route has no explicit action permission; GAP-0028, GAP-0083 remain |
| /reports | reports.routes.js | Router-wide auth + module enablement + report-view permission |
| /notifications | notifications.routes.js | Auth on each route + settings view/edit permissions; GAP-0085 relates to a different dormant helper, not this mounted router |
| /roles | roles.routes.js | Router-wide auth + settings action permissions; role-name privilege escalation relates to GAP-0095 |
| /settings | settings.routes.js | Router-wide auth; company/DB config and holiday/shift/master-data mutation routes use permission/admin guards; reference-data GETs are auth-only |
| /config/notifications | notification.routes.js | Auth on each route + settings permissions |
| /gst | automation/gst/gst.routes.js | No route-level auth on lookup, trigger, assisted CAPTCHA, task status, cancel or health endpoints; public contract/tenant attribution decision pending |
| /automation | automation.routes.js | Router-wide auth; task reads/updates include company_id in main task routes; cancel path GAP-0089 |
| /automation | automation/kyc/kyc.routes.js | Router-wide auth; KYC link company ownership GAP-0109; worker datasource GAP-0113 |
| /automation | automation/management/management.routes.js | Router-wide auth; task read/input paths use company_id; cancel path requires separate ownership review |

Note: The route table describes the standard server mount. A route's authentication or permission middleware does not, by itself, prove data ownership. Conversely, an auth-only self-service route may be safe if the service binds all target rows to the authenticated employee/company. That is why controller and service predicates were sampled below.

## 3. Identity and scope model that the matrix must preserve

- Central tenant UUID (req.user.centralTenantId / resolved Central tenant) and operational company UUID (req.user.companyId) are different identity domains.
- Tenant middleware selects the operational database/schema; it does not prove the actor may access a requested company-owned row.
- Central RLS context (withTenantRLS) restricts Central rows to the supplied Central tenant. It does not authorize a caller to choose an arbitrary tenant ID.
- JWT role names are not a trusted platform-admin entitlement. Central is_platform_admin is the authoritative platform privilege.
- In multi-company workspaces, all company-owned operational records and scalar references must be scoped to the authenticated operational company. A Central tenant membership alone does not prove membership in every operational company under that tenant.

## 4. Controller/service ownership spot-checks

### 4.1 Positive controls

- Leave self-service routes derive employee identity from req.user.employeeId; leave service calls requireCompanyEmployee and uses company-scoped employee relations for list, apply, balances, cancellation and approval.
- Performance self-service paths derive employee ID from the authenticated user; service validates company-owned employee and cycle before creating/listing own goals and appraisals. Manager/team routes have explicit permission gates.
- Settings mutations for holidays, shifts, departments, designations and branches have requireSetupComplete, HR-admin role checks and action permissions. Service methods scope records to the operational company. The GET reference-data routes are auth-only and company-scoped.
- Recruitment, Training and Performance routes have self-service feedback/goal operations guarded by auth but not the same manager permissions; final certification requires proving each target record is tied to the authenticated employee/company in its service.
- Main KYC task routes generally include company_id for task lookup/input operations; cancel remains GAP-0089.
- Employee module uses sensitive permission checks for unmask/bank details and action permissions for most writes; parent ownership gaps remain GAP-0082.

### 4.2 Open findings revalidated

- GAP-0095 P1: three platform privilege guards accept JWT role super_admin as an alternative to Central is_platform_admin — admin.routes.js, plans.routes.js and brand.routes.js document reviewer. Require Central entitlement only.
- GAP-0100 P1: subscription admin endpoints accept restrictTo('super_admin','Admin') and caller-supplied :tenantId; RLS context is not authorization. Bind actor to target Central tenant or require Central platform-admin.
- GAP-0099 P2: unauthenticated branch-link request accepts caller GSTIN and targetTenantId; PAN match is not proof of tenant control.
- GAP-0109 P1: KYC employee link does not prove supplied employee belongs to authenticated operational company before writing Central employee_id.
- GAP-0111 P1: OTT exchange/create identity and tenant/company membership binding defect remains open.
- GAP-0108 P1: audit list/count omits unconditional company_id.
- GAP-0113 P1: KYC worker datasource propagation defect remains open.
- Other existing route/data risks remain open as listed in the master risk register; this phase does not close any of them.

### 4.3 GST public API contract — owner confirmation required, no gap number yet

- /api/v1/gst is mounted after global tenant middleware but gst.routes.js does not apply auth middleware to any endpoint.
- Public routes include cached lookup, live scrape trigger, assisted CAPTCHA session start/submit/cancel, task status and combined lookup. The task store and assisted browser sessions are process-local.
- trigger, assisted/submit and lookup pass req.body.tenantId || null into saveGstData metadata. saveGstData writes that value to gst_lookup_log.tenant_id when ENABLE_GST_AUDIT_LOG === 'true'; req.user?.id is null on unauthenticated requests. Thus the audit tenant attribution is caller-controlled if audit logging is enabled.
- The public lookup design may be intentional. Before assigning a risk or changing route auth, owner must confirm whether GST lookup is intended for anonymous public access, authenticated tenant access, or both.
- Regardless of intended public access, audit attribution must be derived from verified server-side identity, never from request-body tenantId. For anonymous lookups, tenant_id should remain null or use a separately approved verified API-key attribution contract.
- Acceptance tests: unauthenticated vs authenticated access policy for each route; forged tenantId must not be stored as actor/tenant attribution; rate-limit and concurrent Playwright session limits; task/session ownership or deliberate bearer-token semantics; task status/result disclosure policy; TTL cleanup and browser resource release.

## 5. Phase 67 route matrix completion status

- Standard mount inventory: complete for 27 discovered module route files in server.js.
- Route-level auth/permission summary: complete as a static inventory.
- Service-level actor/target ownership: sampled, not certified for every route. Remaining acceptance work includes recruitment feedback, training feedback, expense upload, compliance TDS declaration, auth recovery/OTT, public GST endpoints, platform public routes, and all existing numbered GAP routes.
- No runtime two-company negative tests executed. Do not claim tenant/company isolation is proven by this route matrix.
- No new numbered gap assigned pending owner decision on the GST public-access contract.

## 6. Verification and safety

- Branch tree: 614 blobs, recursive tree not truncated.
- Compared branch to Phase 66 final HEAD before work: identical.
- Reviewed server.js and all 27 module route files, plus selected controllers/services for leave, performance, settings, recruitment, training and GST.
- No tests or CI executed. No runtime requests, DB queries, SQL execution, migrations, backups, deployments, provider calls, payments, credentials or destructive operations.
- No application source or test files changed. Documentation only.
- main untouched.
- Next phase: finish actor/target ownership review for remaining auth-only and public routes; complete the expected-reference ledger for scalar IDs and cross-company relations; then reconcile migration/runtime datasource boundaries and consolidate the independently verified implementation roadmap. Application implementation remains blocked pending audit and roadmap completion.
