# Platform Admin — Complete Vertical-Slice Plan

**Status:** Active P0 delivery priority  
**Branch:** `architecture/postgres-tenant-isolation`  
**Sequence decision:** Platform Admin must reach verified end-to-end completion before Talent / Employee work resumes. Employee CSV Import remains in the backlog and is not the active delivery slice.

## 1. Release sequence

1. **Platform Admin (P0):** complete the owner/control-plane panel across frontend, API, backend services, Central PostgreSQL, authorization, audit, integrations and acceptance tests.
2. **Talent / Employee (P1):** resume Employee Master, onboarding, CSV import/export, documents, employee lifecycle and related workflows only after Platform Admin exit criteria pass.
3. Then continue Attendance, Leave, Payroll and subsequent modules according to the master tracker.

This sequence does not mean other module work is deleted. Existing work is preserved, but no new Talent feature should be started while Platform Admin is the active priority, except a security or compatibility fix required by the platform layer.

## 2. Platform Admin scope

| Workstream | Required end-to-end capability | Evidence required |
|---|---|---|
| Admin identity and access | Central-indexed platform-admin identity; no tenant-role privilege escalation; denied access on Central lookup failure | Route-level positive/negative tests across every admin router |
| Dashboard | Accurate tenant, plan, activity, renewal, capacity and operational KPIs | API contract tests; metric definitions reconciled with actual data sources |
| Tenant / client control | Search, filters, pagination, details, activation/suspension, safe deletion readiness, modules and notification configuration | API + disposable PostgreSQL tests; lifecycle and audit assertions |
| Tenant provisioning / recovery operations | Registration, provisioning lease, activation, expired/failed lease queue, safe retry/recovery, failure cleanup and plan entitlements | Disposable PostgreSQL registration and recovery journeys |
| Storage control | Shared/free-trial and paid dedicated-schema lifecycle, inventory preview, safe migration/cutover/rollback | PostgreSQL integration, idempotency, recovery and data-integrity proof; no production execution |
| Plans and pricing | Plan catalog, modules, pricing, discounts, promo codes, employee caps and entitlement consistency | API/UI round-trip, calculation tests and database constraints |
| Subscription and billing | Tenant pricing, invoices, payment orders, renewals, payment verification, webhook inbox and reconciliation | Gateway test fixtures, idempotency and cross-tenant authorization tests |
| Domain and branding | Custom-domain validation, mapping status, verification readiness, branding and safe public content | DNS/certificate status contract; domain-routing tests |
| Company document review | Queue, secure time-limited download, status transitions, reviewer identity and immutable history | Cross-tenant tests, transition tests and access-control tests |
| Marketing and public content | Safe editable content and public read-only rendering | Schema validation, output allowlist and frontend preview |
| Platform settings | Platform identity/theme, SMTP, SMS, GST, security controls and encrypted secrets | Secret redaction, encryption/decryption, transport-security tests and audit history |
| Audit and operations | Admin actions attributable to Central user, searchable audit trail, health/readiness and dependency status | Audit integration tests, operational checks and runbooks |

## 3. Current source findings and changes in this delivery

### Implemented in source — awaiting exact-head CI review

- Added shared `backend/shared/middleware/platformAdmin.js`. It authorizes only when `req.user.is_platform_admin === true`, which auth middleware sources from the Central `central_user_index`; it does not accept tenant JWT role names.
- Applied the shared guard to the Platform Admin router.
- Replaced the duplicated role-name fallback in plan catalog/pricing/discount/promo administration.
- Replaced the duplicated role-name fallback on company-document review queue, secure download, history and review mutation.
- Replaced tenant-role checks on cross-tenant subscription/pricing/invoice administration with the Central platform-admin guard.
- Consolidated the duplicate `GET /audit-logs` route into one guarded endpoint used by the existing Admin Audit Logs page, with bounded page size, parameterized filters and stable cursor pagination.
- Expanded audit coverage to tenant soft-delete, module entitlement changes, platform settings, plan catalog/pricing/discount/promo mutations and company-document review. Mutations and audit writes now share one Central PostgreSQL transaction for these flows.
- Refactored plan catalog write helpers to accept the caller's transaction, so the audit insert commits or rolls back with the plan/pricing/discount/promo change.
- Added a disposable PostgreSQL integration test for the audit migration: non-admin RLS denial, platform-admin read/write, and append-only UPDATE/DELETE rejection. The Tenant Migration PostgreSQL Integration workflow completed successfully with this test step.
- Updated the Admin Audit Logs UI filters to include the newly audited event types and all target categories; the default view now shows all targets.
- Added a read-only Platform Admin Provisioning Recovery Queue in the active app router and sidebar. It lists failed or expired provisioning attempts with bounded cursor pagination, attempt count and error code; the API explicitly returns `recoveryActionsEnabled: false` until safe retry semantics are implemented.
- Added unit coverage for provisioning queue status filters, UUID cursor validation, bounded page size and route registration; added a disposable PostgreSQL integration test for actual failed/expired filtering, inactive-tenant exclusion and cursor pagination.
- Added recursive secret masking for Platform Admin settings returned to the browser, including unrecognized sections and nested integration settings; presence flags remain booleans and deeply nested payloads are redacted. Focused backend tests cover this behavior.
- Repaired the tenant Billing & Pricing tab: corrected the subscription API mount paths and response-envelope handling, fixed snake_case preview normalization, added working invoice PDF downloads, and removed the misleading Platform Admin "Pay Now" checkout. Invoice payment remains the tenant owner's responsibility.
- Fixed Admin Dashboard and Analytics response unwrapping so tenant metrics no longer silently render as zero. Added active tenant counts by plan, calculates estimated MRR only from active plan assignments, and labels it as catalog list-price estimate rather than collected revenue.
- Corrected Marketing settings/plan-catalog response handling and sends only the supported marketing fields. Added section-specific allowlists and bounded validation for Platform, Theme, SMTP, SMS, GST, Security and Marketing settings, including HTTPS/relative CTA URLs, hostname/email/color checks and nested payload limits.
- Removed shadowed legacy plan-catalog handlers and a duplicate audit-log route; route tests now assert that operational endpoints are registered exactly once.
- Billing configuration now updates pricing and module entitlements in one Central transaction, writes `tenant.pricing.updated` / `tenant.modules.updated` audit events in that transaction, validates paise/percent/capacity/module inputs, and returns saved custom module prices to the UI.
- Removed direct plan/expiry editing from the generic tenant profile API and UI. Those changes previously bypassed payment verification and entitlement synchronization; the tenant's verified subscription workflow is now the only path for plan changes. Automatic retry is deliberately not exposed: a seed may have committed while the activation lease was lost, so retry must first detect/reuse the existing tenant company, role and admin records and provide safe bootstrap-credential recovery.
- Added backend tests for true Central platform admin, tenant `super_admin`, tenant `Admin`, missing identity, and protected route wiring.
- Removed the frontend-only tenant-role fallback from `RequirePlatformAdmin` in `frontend/src/App.jsx`; the platform UI now requires `user.is_platform_admin === true`. Backend authorization remains authoritative.
- Confirmed the active route table in `frontend/src/App.jsx` already registers Pricing Manager and Company Document Review. The separate `frontend/src/router/adminRoutes.jsx` is not imported by the active app router; a temporary edit there was reverted rather than maintaining a misleading duplicate route registry.
- Fixed a pre-existing syntax error in `backend/shared/utils/backupService.js` that prevented the main admin and document-review routers from loading in route tests.
- Corrected the admin KYC metric to count from the canonical Central `central_kyc_records` table instead of a non-existent `kyc_cache` table; database errors are no longer silently converted to a false zero. The response now maps the helper's numeric result correctly.
- Masked stored GST API keys in the Platform Settings response and removed the fallback that could pass encrypted SMTP ciphertext to Nodemailer as if it were a plaintext password.
- Renamed the dashboard tenant-status metric from “Active now / subscriptions” to “Active companies / not suspended” to match what the Central query actually counts.
- Corrected the legacy platform overview cards: tenant status is labelled as active companies, `max_employees` is labelled as contracted employee seat capacity (not actual employee headcount), and KYC records are not called a cache.
- Added Central-RLS-scoped metric helpers and tests so employee capacity is explicitly computed from tenant seat limits and KYC count uses the canonical Central table.
- Added server-side validation for tenant-admin updates: plan slug shape, positive bounded employee limits, expiry date, admin contact fields and hexadecimal theme colors. Invalid values now return a validation error before any tenant row is updated. The Clients list filter now uses the same live plan catalogue as the Client Details selector. It also retains the system-level Trial status, which is not necessarily a paid-plan catalogue entry. Tenant plan changes are additionally checked against the live Central plan catalogue, and the Client Details selector now reads that same catalogue instead of a stale hard-coded list. The system-level Trial state is retained as an explicit special case because it is not necessarily a catalogue plan.
- Added explicit retry/error states to the Platform Admin client list and client-detail views so API failures are not misrepresented as an empty tenant list or a missing company.
- Aligned the Clients UI with the backend's fail-closed permanent-deletion safeguard: the UI now explains that deletion is disabled pending independently verified restore, tenant-ownership audit and approval controls, and no longer asks the operator to enter backup credentials for an operation that cannot proceed.
- Corrected the Platform Admin plan-distribution chart to include Trial tenants, matching the Central KPI aggregation and plan catalogue.
- Updated the domain inventory to use cursor pagination (rather than silently stopping at the first 100 tenants), display page-scoped counts, and provide a retry state when the tenant API fails. Its page heading now says “Mapped” rather than “Active” until DNS and SSL checks are actually implemented.
- Added explicit loading and retry/error handling to Platform Admin analytics so missing stats or plan-catalog data cannot silently render as zero-valued KPIs.
- Added the same loading and retry/error handling to the Plans & Analytics page for both Central tenant statistics and the live plan catalogue.
- Removed hard-coded sample plans from the live Pricing Manager. If the Central plan catalogue is empty it now stays empty (rather than presenting fabricated plan IDs/prices), and API load failures show a retryable error state. The backend plan service now distinguishes a genuinely empty first-run setting (where documented defaults apply) from a Central database read failure (which propagates instead of pretending the default catalogue was loaded).
- Extracted tenant-list query construction, clamped page sizes to 1–100, bounded search input, validated UUID cursors, and made cursor pagination stable with `(created_at, id)` ordering so equal timestamps do not skip tenants.
- Corrected live tenant and plan-distribution counts to exclude soft-deleted tenants.
- Reworded catalog-price-derived MRR/ARR displays as estimates; actual realized revenue still requires invoice/payment reconciliation.
- Removed the explicit `rejectUnauthorized: false` SMTP setting; the transport now retains Nodemailer’s default TLS certificate verification, with focused tests.

### Central audit trail — first implementation slice

- Added `platform_admin_audit_logs` to the Central Prisma schema, Central SQL bootstrap and an idempotent dated migration, with RLS restricted to Central platform admins.
- Tenant update, suspension and activation now write audit events in the same Central transaction as the state change. Events include actor, action, tenant target, reason, changed-field names, IP and bounded user-agent; field values and secrets are not copied into metadata.
- Added a bounded, cursor-paginated `GET /platform/admin/audit-logs` endpoint and a Platform Admin Audit Log page in the sidebar.
- **Coverage is now broader but still partial:** tenant changes, module entitlements, platform settings, plan/pricing/discount/promo mutations and company-document decisions use the Central audit writer. Billing/payment and storage/provisioning operations still need explicit audit events and UI-to-database acceptance before the audit trail is complete. The audit migration, RLS denial/allow behavior, append-only protections and backend tests have passed on disposable PostgreSQL; full admin browser/API acceptance remains pending.

### Provisioning recovery queue — read-only first slice

- The Platform Admin sidebar now exposes **Provisioning Queue**. It shows failed and expired inactive tenant provisioning records, including tenant, subdomain, admin email, recovery state, attempt count, safe error code, lease expiry and last update.
- The API is guarded by the shared Central platform-admin middleware and reads through the Central RLS wrapper. Filters are allowlisted, page size is clamped, cursor is UUID-validated and cursor values are parameterized.
- Automatic retry is deliberately unavailable. The next implementation gate is an idempotent recovery design that proves the earlier registration did not already create company, role or administrator rows and can safely recover initial credentials without disclosing secrets.
- Unit tests cover query construction, filter validation, cursor validation, bounded page size and route registration. A disposable PostgreSQL integration test now executes the generated SQL against temporary tenant fixtures and checks status filtering, inactive-only selection and pagination. The disposable PostgreSQL query integration passed in workflow run 1740; the complete backend and frontend checks also passed on commit `6d857dbf0283119825e64f36c7fe7d847b01ad4a`.

### Confirmed Platform Admin completion blockers

- **Central audit trail coverage is not yet complete.** The append-only Central table, RLS policy, audit API and UI are implemented; tenant, settings, plan/pricing/promo and document-review changes are recorded. Billing/payment, storage/provisioning and certain operational actions remain outside the audit stream.
- **Provisioning recovery is still a partial Admin workflow.** A bounded read-only queue for failed/expired leases is now available in the panel, with filters, cursor pagination and attempt/error metadata. PostgreSQL query integration coverage has been added and is awaiting CI. Safe retry remains disabled until ownership checks, idempotent company/role/admin seeding, bootstrap-credential recovery, cleanup and retry audit evidence are implemented.
- **Custom-domain lifecycle is incomplete.** Domain mapping is stored and displayed as unverified; DNS ownership verification, routing readiness and certificate/SSL provisioning are not implemented. The UI intentionally does not mark mapped domains as live.
- **Permanent tenant deletion remains disabled by design.** A safe restore drill, schema-ownership proof and independent approval flow must exist before either backend or UI can enable it.
- **Actual employee headcount is not a Central metric today.** The Admin dashboard now labels the available `max_employees` sum as seat capacity rather than pretending it is actual employee rows across tenant databases.

### Relevant pre-existing risks to carry into remediation

- GAP-0095: duplicated role-name fallbacks in platform-admin authorization. The source correction above addresses the identified guard locations; exact-head tests and CI are still required before closure.
- GAP-0100: tenant Admin could access URL-targeted subscription administration. The source correction above moves these endpoints to Central platform-admin authorization; cross-tenant denial tests are required.
- GAP-0128: SMTP transport disabled TLS certificate verification in the admin test-email path. The explicit insecure override has been removed and Nodemailer default certificate verification is retained; tests are added and exact-head verification is pending.
- Tenant storage migration endpoints currently produce read-only inventory previews. They do not provision the dedicated schema, copy tenant data, cut over traffic or roll back. Do not represent the migration workflow as complete.
- Existing UI presence is not proof of backend completeness. Each page must be mapped to a mounted API route and a persistent data source, including error/loading/empty states.

## 4. Acceptance gates — all mandatory

A workstream is not complete merely because a page renders or a route returns HTTP 200.

1. **Frontend:** all sidebar destinations resolve; every control is connected to a real API; validation, loading, empty, failure and success states work; destructive actions require explicit confirmation.
2. **API:** each screen has a documented request/response contract, bounded pagination, validation and stable error behavior.
3. **Authorization:** unauthenticated, tenant employee, tenant Admin, tenant JWT role `super_admin`, Central lookup failure and true Central platform admin cases are tested.
4. **Database:** Central Prisma schema and canonical PostgreSQL migration baseline agree; constraints, indexes and RLS policies are tested on disposable PostgreSQL.
5. **Tenant safety:** URL/body-supplied tenant IDs cannot bypass Central admin authorization; every tenant-targeted read/write is tested against two tenants.
6. **Audit:** actor, action, target, outcome and timestamp are recorded without secrets or sensitive payload leakage.
7. **Integration:** critical UI-to-API-to-PostgreSQL journeys pass, including failure and retry paths.
8. **CI:** Backend Tests, Frontend Build and relevant PostgreSQL integration workflows pass against the exact final commit SHA; review logs/artifacts.
9. **Operations:** recovery, backup/restore, rate limits, secret management, SMTP/SMS/payment/storage dependencies and health/readiness are documented.
10. **Owner sign-off:** production credentials, production DB role, external-provider accounts, DNS and go-live approval remain owner-controlled. Never request secrets in chat.

## 5. Verification checkpoint

- **Backend Tests:** PASS — workflow run 2398, commit `c59c30f3c9b0052b458bc31effde66fda9dc1930`. Includes the new frontend-facing Platform Admin API route contract checks, Central audit migration idempotency and the full backend suite.
- **Tenant Migration PostgreSQL Integration:** PASS — workflow run 1746, same commit. Includes the disposable PostgreSQL audit RLS / append-only test and provisioning queue SQL integration against temporary tenant fixtures.
- **Frontend Build:** PASS — workflow run 104, commit `6d857dbf0283119825e64f36c7fe7d847b01ad4a`. Includes frontend unit tests (Platform Admin sidebar-to-route/guard checks) and production Vite build.
- Backend and PostgreSQL integration checks ran on the later backend contract-test commit; frontend checks ran on the latest frontend source commit. The later commit only updates this plan document; no production deployment or live database operation was performed.
- **Still not verified:** complete browser journeys across every admin page; full UI-to-API-to-Central-PostgreSQL acceptance for every control; payment gateway/webhook and external SMTP/SMS integrations; tenant provisioning retry/recovery; domain DNS/SSL lifecycle; production DB role configuration; staging backup/restore drill; owner go-live sign-off.


## 6. Active execution order inside Platform Admin

- **P0-A — Authorization foundation:** shared Central guard, route coverage and tenant-targeted billing boundaries. Shared guard, frontend role-fallback removal and route/unit coverage are implemented; backend suite passed. Cross-tenant HTTP integration is still required before closure.
- **P0-B — Frontend route/API completeness:** active `App.jsx` and sidebar destinations are now cross-checked by a frontend test; backend contract tests now assert that the dashboard, tenant, settings, plans/pricing/promos, company-document review and tenant-billing APIs used by the Admin UI are registered. The frontend route/guard check and Vite build passed on commit `6d857dbf0283119825e64f36c7fe7d847b01ad4a`; the new backend route-contract test is awaiting its workflow run. Continue with full UI-to-API response-envelope journeys and cross-tenant HTTP denial.
- **P0-C — Tenant lifecycle and provisioning:** registration, lease expiry recovery, activation, suspension, safe deletion, entitlements and audit. Current registration uses a 30-minute token lease, inactive Central index and atomic operational seed. The Admin now has a read-only failed/expired lease queue, but no recovery worker or retry action exists. A crash can strand a provisioning row and block the same subdomain/email. Do not add a superficial Retry button until idempotent resume/compensation and bootstrap-identity recovery are designed and tested.
- **P0-D — Plan, pricing and billing:** Billing & Pricing UI/API paths, response envelopes, preview, invoice PDF, atomic tenant pricing/module writes and audit are implemented. Direct plan override is blocked pending verified entitlement/payment flow. Still verify live billing UI journeys, payment gateway/webhook idempotency and renewal recovery.
- **P0-E — Storage lifecycle:** complete dedicated schema provisioning, copy validation, cutover, rollback and customer-owned DB security gates.
- **P0-F — Platform settings and security:** SMTP TLS verification and secret redaction fixes are implemented; settings mutations are audited and the audit migration/RLS has disposable-PostgreSQL coverage. Continue with settings input allowlists and SMTP/SMS/GST provider integration tests.
- **P0-G — Full admin acceptance:** browser journeys plus disposable PostgreSQL, authorization matrix, regression suite, runbooks and exact-head CI.

## 7. Explicitly paused — Talent / Employee

- Existing Employee CSV parser and reference-validation changes are preserved.
- Do not add new Employee Import functionality until Platform Admin passes the acceptance gates.
- When Talent starts, resume the planned CSV round-trip, duplicate handling, company scoping, transactional behavior, audit and 1,000-row resource-bound tests.
- Attendance and later modules remain sequenced after Talent.

## 8. Safety

- Work only on `architecture/postgres-tenant-isolation`; keep `main` untouched.
- Use disposable PostgreSQL fixtures only. No production database, customer data, real payment, external credential or deployment operations.
- No destructive tenant deletion or schema migration against a live database.
- A code commit is not a verified fix. Keep items Awaiting Verification until exact-head CI and acceptance evidence exist.
