# HRMS — Consolidated Master GAP Register (Reconciliation Draft)

- **Document ID:** HRMS-AUDIT-M00-002
- **Original reconciliation date:** 2026-12-03 (Asia/Kolkata)
- **Current audit overlay:** 2026-12-31 (Asia/Kolkata), PR #35
- **Repository:** `Krinki-dev/HRMS`
- **Current working branch:** `audit/platform-admin-and-deployment-readiness-2026-12-31`
- **Coverage:** GAP-0001 through GAP-0209 (209 IDs; GAP-0155–GAP-0209 were appended after the original 154-ID reconciliation)
- **Purpose:** Fast, single-row-per-ID reconciliation index; not a fresh code audit or release sign-off.

## Mandatory ChatGPT session-start rules

Before any HRMS work in a new chat, read `HRMS_Blueprint/00_CHATGPT_SESSION_START_RULES.md` in full. It is the operating contract for session continuity, the owner-approved testing scope, root-cause deduplication, branch/PR boundaries, and safety limits. If it cannot be accessed, stop and request access; do not ask the owner to repeat the rules.

**Owner's current instruction (2026-12-31):** Historical PRs #1–#34 are closed; PR #35 and branch `audit/platform-admin-and-deployment-readiness-2026-12-31` are the sole current audit vehicle. Start with Platform Admin, then audit HRMS modules in dependency order. For each module, verify frontend, middleware/API, backend/service, Prisma schema, SQL migrations, database constraints/indexes/RLS and first-install/upgrade behavior as one end-to-end contract. Correct only evidence-backed defects in PR #35. Preserve all 200 historical GAP IDs and aliases; reconcile dispositions with current source and exact-head CI rather than bulk-closing unresolved rows. No production/customer DB operations, live migrations, deployments, DNS/SSL, provider changes, payments or destructive operations are authorized.

## Reading this register

This is a normalized reconciliation draft built from the existing master risk register and status-matrix evidence. It deliberately preserves historical IDs. It does not claim that all findings are distinct root causes, nor that any issue has been freshly reproduced or verified closed.

- **Self** means the ID remains its own tracking row pending any further confirmed disposition.
- **Superseded / Consolidated / Residual** rows remain in history but must not create duplicate implementation work.
- **Inherited audit record** means source claims and status are copied/normalized from existing project documentation, not re-tested on the current runtime.
- No row is marked Verified Closed by this reconciliation alone.
- GAP-0097 is confirmed as a duplicate of GAP-0039: Phase 45 records the same employee CSV serializer weakness and same formula-prefix/control-whitespace remediation. Keep both historical IDs; use one canonical remediation task under GAP-0039. Phase 138's GAP-0154 is also a narrower re-discovery of GAP-0089: both concern KYC automation task cancellation without company/actor ownership checks. Preserve GAP-0154 as a historical alias; the single remediation item is GAP-0089.

## Canonical disposition mappings already explicit in source records

| Historical ID | Canonical ID / disposition |
|---|---|
| GAP-0030 | Superseded / not a defect under frozen architecture |
| GAP-0033 | Superseded at source level; runtime acceptance remains separate |
| GAP-0041 | GAP-0003 |
| GAP-0052 | GAP-0006 (scope expansion) |
| GAP-0053 | GAP-0035 |
| GAP-0054 | GAP-0034 |
| GAP-0059 | GAP-0032 (residual scope) |
| GAP-0109 | GAP-0091 |
| GAP-0117 | GAP-0082 |
| GAP-0097 | GAP-0039 — confirmed duplicate; historical alias retained |
| GAP-0154 | GAP-0089 — confirmed duplicate/subset; historical alias retained (Phase 138 re-discovery of unscoped KYC task cancellation) |

## Master table — one row per historical ID

| Historical ID | Priority | Inherited status / concise finding | Canonical disposition | Verification boundary |
|---|---|---|---|---|
| GAP-0001 | P0 | **Verified Closed — disposable HTTP/PostgreSQL E2E passed.** Password login, OTP send/verify, concurrent refresh rotation/replay rejection, logout revocation, password-change token-version revocation, and Central-tenant vs Operational-company identity binding are exercised through real HTTP routes against disposable PostgreSQL. | Self | Backend Tests #4862 on exact source head `8f86fe64a572e0488b6ac57e10e19a8e1f02119f`: subtests 92 (`HTTP login, OTP verification, refresh rotation and logout work against disposable PostgreSQL`) and 117 (`GAP-0001: password login, OTP login and refresh preserve distinct Central tenant and Operational company IDs`) both passed; suite 1,061/1,061, 0 failed. No production/customer DB was used. |
| GAP-0002 | P0 | **OPEN — P0; current sequential focus after Platform Admin.** Batch 192 requires an active Central principal on every protected request. Batch 193 binds that principal to the tenant's immutable `operational_company_id` at login identity resolution and request authentication; a Central index row cannot authenticate a user row from a different company in a shared Operational schema. **Current 2026-12-31 source audit:** `tenantSession.js` is a no-op; `rlsContext.js` covers Central only; the Operational manifest has no RLS policy migration. Service-level company filters exist but do not constitute DB-enforced isolation. | Self | Operational ownership inventory at Batch 236: 91 models = 1 tenant root (`companies`), 53 direct `company_id` models, 30 models whose Prisma relation graph reaches a direct company-scoped model, and 7 unlinked models requiring explicit classification. The 7 unlinked models are `temp_auth_tokens`, `compoff_records`, `pt_slabs`, `lwf_rules`, `portal_urls`, `sync_conflict_logs` and `system_logs`; see `backend/db-migrations/operational/tenant-ownership-inventory.json`. This source-derived count supersedes the earlier 52/30/9 estimate; the historical verification matrix remains 74 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED. The 7 unlinked models require per-model business classification; do not blindly add `company_id`. `regularization_requests`, `leave_encashments`, `payroll_bonuses`, `tds_declarations`, `fnf_settlements`, `expense_claims`, `employee_salaries`, `leave_balances`, `leave_applications`, `employee_shifts` and `employee_shift_overrides` now have direct company ownership but remain NEEDS_RECHECK. `tenantSession.js` is a no-op and `tenant.js` caches Prisma clients by database URL; shared-schema tenants therefore share a pool. A user-settable custom GUC alone is not a robust boundary against SQL injection or pooled-session leakage. The owner-approved topology is Free/Trial shared DB/schema with tenant-specific least-privileged runtime roles and database-enforced RLS, Standard Paid separate schemas with schema-limited runtime roles, and Enterprise/Premium dedicated DBs with dedicated credentials. The runtime-role/RLS architecture was explicitly approved on 2027-01-01. Batch 232 adds fail-closed managed-cloud routing: only a ready, encrypted runtime credential whose URL username matches its recorded role is accepted; no shared privileged URL fallback is permitted. Provisioning and complete Operational RLS remain outstanding. Batch 233 separates privileged schema provisioning from tenant runtime routing and blocks managed-tenant activation until a tenant runtime role is provisioned. Batch 234 adds a callable, lease-bound provisioner for Standard Paid dedicated-schema roles only; it persists encrypted runtime credentials after post-provision checks and restricts grants to the assigned schema. The service is not yet wired to registration or a worker. Batch 235 adds a protected Operational role-to-company mapping keyed by PostgreSQL session_user and a SECURITY DEFINER lookup helper; no partial RLS policies are enabled. Free/Trial shared-schema runtime roles remain blocked until complete table/child-table coverage and provisioning integration are finished. One person may hold authorized memberships across multiple tenant/company contexts (GAP-0068); each tenant still maps to one immutable Operational company. Do not confuse this with multiple companies per tenant. Legacy tenants with NULL `operational_company_id` fail closed until verified mapping. Issue #18 remains OPEN P0 until all 91 models, raw SQL/workers/import-export paths, actual runtime-role privileges, Operational RLS and adversarial two-company PostgreSQL tests are verified. | Batch 236 adds an exhaustive source-derived ownership inventory and regression contract; inherited classification is explicitly not treated as proof of composite-FK integrity or RLS coverage. RLS remains disabled pending full parent-key policy design and resolution of all unlinked models.
| GAP-0003 | P0 | **Source correction complete for the canonical clean-install and controlled baseline-adoption path; disposable PostgreSQL CI passed. Production rollout remains gated.** Central bootstrap is atomic from `backend/prisma/central_schema.sql`; Operational bootstrap generates a PostgreSQL baseline from the current Prisma schema under the target schema search path. Both apply their ordered checksum-tracked manifests (22 Central / 15 Operational). Schema fingerprint covers relational and security catalog objects; populated schemas require explicit reviewed fingerprint/version adoption. Release preflight validates direct migration identities and blocks ready dedicated-database targets until per-target migration credentials exist. | Self | Exact code head `0159edb256f50bb0e12a85ce08b50f813f0ac4d6`: Backend Tests run `53004296183` — 1,165 passed / 0 failed / 1 skipped; Frontend Build `53004296205` passed; Tenant PostgreSQL Baseline Generation `53004296240` passed; Tenant Migration PostgreSQL Integration `53004296350` passed. Backend disposable tests include clean Central/Operational bootstrap and repeat-run, forced transaction rollback/replay, populated-schema fingerprint mismatch refusal and successful reviewed adoption. `AUD-DEPLOY-002` remains separate/open for per-target dedicated-database credentials, cross-target release recovery and production role/governance review. No production/customer database or live deployment was used. Keep production rollout blocked; no new GAP ID. |
| GAP-0004 | P0 | **OPEN — paid promotion remains a release blocker.** Shared-storage signup/provisioning and fail-closed activation gates exist, but there is no complete shared-to-dedicated data copy, reconciliation, cutover, rollback engine, or end-to-end paid-promotion proof. | Self | Current PR #34 automatic Backend Tests and PostgreSQL integration passed, but those checks do not exercise paid promotion/copy/cutover. No production DB or tenant data was accessed. |
| GAP-0005 | P1 | **Partially implemented — guarded manual provisioning retry/reclaim and secure existing-administrator bootstrap recovery are implemented.** Email recovery now requires exactly one active same-company Super Admin and exactly one matching inactive Central identity; ambiguous legacy/drifted identity state fails closed without issuing a recovery link. | Self | Batches 199 and 201. Retry/reclaim enforces the bounded lease and five-attempt limit. Batch 201 adds exact-one identity checks before token issuance and before password mutation. Remaining: support-led recovery for missing/incomplete bootstrap records still requires an approved credential-safe identity-proof policy; no company/user/role/password is auto-created. Disposable PostgreSQL concurrency/crash-window evidence remains for the later verification phase. No tests/CI run in Batch 201. |
| GAP-0006 | P0 | **Partial — dedicated-storage backup/recovery controls expanded; shared/legacy row-level export/import remains deliberately fail-closed.** The 88-model inventory still has 71 NEEDS_RECHECK / 17 NOT_ASSESSED and no backup-verified ownership predicates/dependency dispositions. Keyring/encryption, staged multi-system restore and SHA-256/HMAC evidence chain are source-implemented; production cutover is not. | Self | Runbook `42_GAP_0006_BACKUP_RESTORE_RECOVERY_RUNBOOK.md` now separates source work from owner/deployment dependencies: trial may use personal Drive/OneDrive/Supabase test resources; production needs dedicated provider accounts/credentials, external secret custody, two-person key/approval governance, off-host immutable evidence storage and isolated Operational+Central+MinIO recovery acceptance. No cloud Secret Manager/KMS connector exists; secret storage is an operator/deployment task, not an unused app feature to delete. No provider access, tests/CI, restore drill, DB, migration or deployment performed. GAP-0006 is paused by owner instruction and remains Partial / P0. |
| GAP-0007 | P1 | Open — core HR workflow remains an integration acceptance gate; no complete Employee → Attendance → Leave → Payroll → Compliance E2E evidence is recorded | Self | Inherited audit record; not revalidated in this reconciliation |
| GAP-0008 | P1 | **Complete (code changed; non-Razorpay providers remain disabled)** — Razorpay verifies signatures over raw request bytes, requires provider event ID, persists a unique event inbox row with payload hash, uses a processing lease/conditional claim and delegates settlement through conditional invoice/order transitions; provider retries remain safe after processing failure. | Self | Current branch source reviewed in backend/modules/platform/payment.controller.js and Central payment_webhook_events schema; duplicate/concurrent/out-of-order/replay integration tests and sandbox verification deferred. PhonePe remains disabled and JioPay/payout endpoints fail closed rather than accepting unverified settlement. |
| GAP-0009 | P1 | **Complete (code changed; additional Communication UI/RBAC mismatch found)** — Recruitment interview/offer route controls remain as recorded. Communication `NotificationsPage.jsx` shows the publish form to `admin`, but the mounted `/notifications/feed` POST route's `requireAttendancePolicyAdminRole` permits only trusted `super_admin` and `hr_admin`; an `admin` user can be offered an action the server rejects. | Self | Current branch source reviewed in `frontend/src/pages/notifications/NotificationsPage.jsx`, `backend/modules/notifications/notifications.routes.js` and `backend/shared/middleware/requireAttendancePolicyAdminRole.js`. Keep this as residual UI/server permission alignment under GAP-0009; no new GAP ID. Authenticated role-matrix runtime verification not run. |
| GAP-0010 | P2 | **Source implementation complete for the approved XLSX scope —** same-file SHA-256 preview/commit binding; create-only, update-only and upsert; company-scoped Employee Code matching; child Record ID ownership; relational Employees/ContactDetails/Addresses/Family/Education/PreviousEmployment import and export; one Serializable transaction; manager-cycle/reference validation; separate uploader/approver for all import modes; 15-minute signed approval token with one-time nonce; sensitive family disability field gate; and backend-enforced employee/branch-scoped export (trusted HR roles retain company scope). Aadhaar, PAN, bank credentials, identity assertions, document binaries and lifecycle events remain excluded from workbook scope rather than exported unmasked. | Self | Batches 194–195; commits `6690453ccc21b7955c20244a444391c7b49f83dd`, `d9c9a41038fbea4c698b6f23ba342a206de113e3`, `50edc35ede98d0cc610856210818c34309554752`, and `29385f387eb25ac947626d1ceaf00674a2e6576f`. No tests, new audit or runtime verification run per owner instruction; exact runtime behavior remains unverified. |
| GAP-0011 | P1 | **Complete at source-code scope — fail-closed ClamAV scanning is wired before persisted uploads and XLSX preview parsing.** Employee photos/documents, employee XLSX preview, expense receipts, company documents, candidate ZIP archive + extracted files and KYC ZIP archive are scanned before persistence/processing. Private downloads are company/claim/employee-authorized; KYC remains behind a fail-closed release gate. | Self | Batch 100 employee XLSX preview scan and regression contract; automatic Backend, Frontend, Tenant Migration Integration and PostgreSQL Baseline CI all passed at code/test head 02e265f2e1e2cda5915e7c83d6494221bcf11108. Live clamd/provider verification remains deferred. |
| GAP-0012 | P1 | **Partially addressed — Employee browser journey now covers Attendance, self-profile, Payslips, Leave submission and TDS Investment Declaration read/save for an Employee account without `employees.view`.** | Self | Added the TDS self-service declaration journey to `frontend/test/ess.browser.test.js`; the existing Frontend Build workflow already installs Chromium and runs `npm test` before the production build. Test source only — no tests or CI were run in this batch. Remaining: complete Employee → Attendance → Leave → Payroll → Compliance business E2E breadth, responsive viewport coverage and remaining role journeys. |
| GAP-0013 | P1 | **Partial — `/ready` now checks required secrets, Central DB and MinIO object-storage availability with bounded read-only probes, no-cache responses and sanitized error codes.** | Self | Batch 210 extends `backend/server.js`; readiness does not create buckets or mutate storage. Remaining: broader dependency/config registry, alert ownership/routing, secret-rotation procedure, deployment/rollback/incident runbooks and disposable staging rehearsal. |
| GAP-0014 | P1 | **Partial — a Platform Admin capability inventory now distinguishes limited, unavailable and not-verified modules and records FE/API/DB/RBAC/import-export/test/integration/E2E/operations evidence dimensions.** | Self | Batch 210 adds `backend/modules/platform/moduleCapabilities.js` and a protected `/module-capabilities` endpoint plus Admin API client. Communication/announcements/surveys and temporary report exports are explicitly unavailable where the static audit found no mounted workflow; module-specific defects remain linked to their canonical GAP IDs. Remaining: implement/finish each owner-approved module capability and complete lifecycle acceptance without double-counting narrower GAPs. |
| GAP-0015 | P1 | **Complete (code changed)** — legacy tenant HR pages now call the mounted `/dashboard`, `/employees`, `/attendance`, `/leave` and `/payroll` module APIs; no legacy `/hr/*` namespace is needed. | Self | Current branch source reviewed in `frontend/src/pages/hr/HRDashboard.jsx`, `HREmployees.jsx`, `HRAttendance.jsx`, `HRLeaves.jsx`, `HRPayroll.jsx` and `backend/server.js`; response-envelope corrections included below; verification deferred. |
| GAP-0016 | P1 | **Complete (code changed)** — tenant-domain route tree now supports `/leave` (the sidebar/dashboard target) as well as `/leaves`, both rendering the HR leave page. | Self | Current branch source reviewed in `frontend/src/App.jsx` and `frontend/src/components/hr/HRLayout.jsx`; browser deep-link verification deferred. |
| GAP-0017 | P1 | **Complete (code changed)** — ESS nested route children use relative `leave-apply` and `payslips` paths under `/ess`. | Self | Current branch source reviewed in `frontend/src/App.jsx`; React Router/browser navigation verification deferred. |
| GAP-0018 | P1 | **Complete (code changed)** — regularization approve/reject and overtime approve routes require `attendance.edit`; service mutations validate company-owned employee/request and use transactional conditional pending-state transitions. | Self | Current branch source reviewed in backend/modules/attendance/attendance.routes.js and attendance.service.js; ordinary-role denial/cross-company no-write API verification deferred. |
| GAP-0019 | P1 | **Partially addressed — frontend CI already installs Chromium, runs the browser-test suite and builds the production bundle; the Employee browser journey now also covers TDS Investment Declaration read/save.** | Self | `frontend/test/ess.browser.test.js` is included by the existing `npm test` glob and now exercises the employee's TDS declaration path. No tests or CI were run in this batch. Remaining: broader end-to-end workflow coverage, responsive viewports, role journeys and exact-head CI evidence. |
| GAP-0020 | P0 | Fixed — Awaiting real WebSocket integration verification; a helper test covers identity and one-time consume/replay, but not TTL expiry, endpoint/upgrade or multi-replica behavior | Self | Inherited audit record; not revalidated in this reconciliation |
| GAP-0021 | P0 | Verified Closed — missing handler export only | Self | Inherited audit record; not revalidated in this reconciliation |
| GAP-0022 | P1 | Fixed — Awaiting exact-head CI and authenticated API E2E; route permission guard and regression assertion are recorded | Self | Inherited audit record; not revalidated in this reconciliation |
| GAP-0023 | P1 | Fixed — Awaiting exact-head CI and authenticated API E2E; controller DB wiring and self-service/HR identity checks are recorded | Self | Inherited audit record; not revalidated in this reconciliation |
| GAP-0024 | P1 | Fixed in PR #24 — exact-head PostgreSQL tests cover foreign-company interview detail/update/cancel/feedback, offer accept/decline, and active interviewer membership. Exact code head `908b659a7b363bac6adfe3515f676ddd7c05cc9e` passed Backend Tests 700/700 and Tenant Migration PostgreSQL Integration; pending merge. | Self | `backend/test/recruitment-interview-company-ownership.integration.test.js`, `backend/test/recruitment-interviewer-company-ownership.integration.test.js`; `recruitment.service.js`. |
| GAP-0025 | P1 | Fixed at source — Awaiting focused regression verification; `closeCycle`, `approveGoal` and `finalizeAppraisal` now resolve the target through company-owned cycle relations before writing | Self | Inherited audit record; not revalidated in this reconciliation |
| GAP-0026 | P1 | Source fixed and exact-head CI verified at `815317a6e36665d69fe30ef02983928c699393c0` — Backend 819/819 (0 failed/skipped), Frontend Build passed, Tenant Migration PostgreSQL Integration passed; authenticated API E2E and Training certificate lifecycle remain open | Self | `training.service.js`; `training-tenant-ownership.test.js`; `training-company-ownership.integration.test.js`; Phase 148. Not closed until API/certificate disposition is complete |
| GAP-0027 | P1 | Fixed — current return path validates both company-owned asset and allocated employee before mutation; restricted-role PostgreSQL corruption fixture proves a foreign employee allocation cannot be returned or mutated. Exact code head `908b659a7b363bac6adfe3515f676ddd7c05cc9e` passed CI; pending merge. | Self | `backend/modules/assets/assets.service.js`; `backend/test/assets-company-ownership.integration.test.js`. |
| GAP-0028 | P1 | **Complete (code changed)** — receipt ingress now requires expenses.create, bounds uploads to one file/5 MiB, validates PDF/JPEG/PNG signatures, fails closed on ClamAV errors, stores company/module UUID keys, validates same-company receipt references before claim attachment, and serves only company-owned claim/item receipts with 5-minute presigned reads. | Self | Current branch source reviewed in expenses.routes.js, expenses.controller.js, expenses.service.js and expenseReceiptValidation.js; real MinIO/ClamAV and browser lifecycle verification deferred; orphan cleanup/retention remains a residual operations item. |
| GAP-0029 | P1 | Fixed — Awaiting authenticated API E2E; controller DB contract and run/employee/bonus ownership checks are recorded with CI regression tests | Self | Inherited audit record; not revalidated in this reconciliation |
| GAP-0030 | P0 | Superseded / Not a defect under approved architecture | — | Inherited audit record; not revalidated in this reconciliation |
| GAP-0031 | P1 | **Partially addressed — baseline Backend Tests passed 1,053/1,053, 0 skipped on c98fbf6ffda36a488e1ccf7b25b0330ee50f61c.** A later exact test run #4847 executed 1,060 tests and exposed 2 failures in newly added IPv6 regression fixtures (1,058 passed, 0 skipped); both fixture/order issues were corrected in subsequent commits. Remaining coverage-depth and model/path-inventory gaps remain open. | Self | Latest correction commit `42e0e1b213a4d4fbf0351845f538d96c3d8b7244` has no reported CI run yet. Do not treat the earlier green run as validation of the corrected IPv6 tests. |
| GAP-0032 | P1 | **Complete (code changed)** — onboarding progress/resume/save-step/complete endpoints are mounted under the platform brand router; payroll setup now saves selected components through the mounted `/payroll/salary-structures` API rather than the nonexistent `/payroll/salary-components` endpoint. | Self | Current branch source reviewed in `backend/modules/platform/brand.routes.js`, `frontend/src/pages/onboarding/OnboardingWizard.jsx`, `backend/modules/payroll/payroll.routes.js`, and `frontend/test/onboarding-payroll-contract.test.js`; tests not run. |
| GAP-0033 | P1 | Superseded at source level; runtime acceptance remains separate | — | Inherited audit record; not revalidated in this reconciliation |
| GAP-0034 | P2 | **Complete (code changed)** — frontend notification-settings API paths now match the mounted backend `/config/notifications/notifications` routes. | Self | Current branch source change is recorded in Batch 1; focused API contract verification deferred. |
| GAP-0035 | P1 | **Complete (code changed)** — backup artifacts are streamed through authenticated AES-256-GCM application-layer encryption with a per-company derived key and a versioned envelope before Google Drive/OneDrive upload; temporary encrypted files use restrictive permissions and are cleaned up. | Self | Current branch source reviewed in backend/shared/utils/backupService.js; key recovery/restore drill and provider round-trip verification remain deferred. |
| GAP-0036 | P1 | Fixed — Awaiting authenticated API E2E; parent employee company validation and negative regression tests are recorded | Self | Inherited audit record; not revalidated in this reconciliation |
| GAP-0037 | P1 | **Partially addressed — new employee-photo uploads use private MinIO; JPEG/PNG/WebP/GIF metadata stripping is wired before ClamAV scanning and object storage, with dedicated format-specific regression tests now added.** Authenticated reads serve same-company private objects with bounded object reads and private, no-store/nosniff, while legacy local records remain readable with a 5 MiB file-size bound. | Self | Added backend/test/employee-photo-metadata-stripping.test.js covering JPEG EXIF/IPTC/comments, PNG EXIF/text, WebP EXIF/XMP flags, GIF comments/XMP, malformed and oversized inputs. Latest exact-head CI has not yet reported after this test commit. Remaining: historical local-photo migration/copy, consent/withdrawal lifecycle and cleanup, retention/deletion policy, and live MinIO/ClamAV/deployment evidence. |
| GAP-0038 | P2 | **Superseded under GAP-0010** — relational XLSX preview, transactional import and workbook export are implemented in the current source branch. | GAP-0010 | Historical duplicate/scope overlap; count once under GAP-0010. Runtime verification remains pending with GAP-0010. |
| GAP-0039 | P1 | **Complete (code changed)** — employee CSV cells use the shared spreadsheet-safe encoder, which neutralizes formula prefixes and leading control/whitespace characters before CSV quoting. | Self | Current branch source reviewed in backend/shared/utils/csvSafety.js and employees.controller.js; adversarial regression tests exist in backend/test/csv-safety.test.js but were not run in this work cycle. |
| GAP-0040 | P2 | **Closed at source — original check-in signature-mismatch claim is a false positive on the current branch.** Controller/service signatures align; location and IP capture remain intentionally disabled, so no consent-dependent geolocation feature is being collected. | Self | Current `attendance.controller.js` calls `checkIn(db, companyId, employeeId)`; `attendance.service.js` persists `location_lat`, `location_lng` and `ip_address` as null. Existing `attendance-controller-service-contract` test asserts this contract; not run in this batch. No geolocation/IP collection is enabled. |
| GAP-0041 | P1 | Superseded duplicate | GAP-0003 | Inherited audit record; not revalidated in this reconciliation |
| GAP-0042 | P1 | **Application-source correction scope complete; infrastructure acceptance remains open** — customer-managed routing is feature-gated; external-cloud/configured-cloud hosts require exact allowlisting, metadata/link-local and private/reserved IPv4/IPv6 literals are blocked, local IPv6 URL formatting is correct, cloud customer DB URLs require strict TLS certificate/hostname verification, and every duplicate sslaccept parameter is inspected to prevent an insecure override from being hidden. | Self | Source: backend/shared/utils/tenantStorageResolver.js; regression cases in backend/test/tenant-storage-resolver.test.js (added, not executed); policy in HRMS_Blueprint/25_TENANT_STORAGE_RESOLVER.md. No further safe app-only correction can close DNS rebinding or enforce deployment egress firewall/customer VPN boundaries; these remain infrastructure dependencies. Keep CUSTOMER_DATABASE_CONNECTIONS_ENABLED=false until controls are installed and independently evidenced. No tests/CI, DNS/network probe, external/customer DB connection or deployment change was performed. GAP remains Partial, not Verified Closed.
| GAP-0043 | P1 | **Verified Closed —** the legacy `/settings/db-config/test` endpoint returns HTTP 410 and does not create a database connection. | Self | Backend Tests #4862 on exact source head `8f86fe64a572e0488b6ac57e10e19a8e1f02119f`: subtests 452–454 passed, covering HTTP 410 for all legacy DB-config handlers, route boundary and absence of direct Prisma/tenant_db_config access; suite 1,061/1,061, 0 failed. |
| GAP-0044 | P1 | **Verified Closed —** legacy DB-config GET/PUT endpoints return HTTP 410; the obsolete settings UI and credential-bearing response path are disabled. | Self | Backend Tests #4862 on exact source head `8f86fe64a572e0488b6ac57e10e19a8e1f02119f`: subtests 452–454 passed, including the GET/PUT/test controller contract and absence of direct database configuration reads/writes; suite 1,061/1,061, 0 failed. |
| GAP-0045 | P1 | **Complete (code changed)** — legacy Settings GET/PUT/test database-config endpoints return HTTP 410 without reading/writing tenant_db_config or opening direct Prisma connections; obsolete Database tab/component and references are removed from tenant Settings UI. | Self | Current branch source reviewed in backend/modules/settings/settings.controller.js, settings.routes.js, frontend/src/pages/settings/SettingsPage.jsx and backend/test/legacy-db-config-disabled.test.js; test not run in this cycle. Canonical storage migration/egress policy remains separately tracked under GAP-0003/GAP-0042. |
| GAP-0046 | P1 | **Code corrections implemented for the previously identified application paths — authentication enforces User↔Employee↔Company and active-employment binding; Employee create/update validates same-company Department, Designation, Branch and Reporting Manager references; Payroll self-payslip/CTC and Compliance TDS self-service enforce authenticated-company/active-employee scope; Expense claim creation validates Employee ownership; Training validates Trainer and target Department ownership. User testing is pending. This is not full GAP closure.** | Self | **Owner-facing status:** known audited application-code corrections are present in the current source. No tests were run in this update, per owner direction. **Pending:** complete correction coverage for the full 88-model scalar-reference inventory and remaining reader/writer paths; database-level same-company relational constraints are not implemented because schema/migration changes have not been authorized. GAP remains Open/Partial until the owner completes testing and the remaining scope is dispositioned. |
| GAP-0047 | P1 | **Complete under GAP-0120 for source + disposable PostgreSQL policy parity** — fresh bootstrap and upgrade apply tenant-scoped KYC RLS; legacy NULL-tenant rows remain platform-admin-only; application-role tests run as non-owner/non-BYPASSRLS and prove tenant isolation. | GAP-0120 | Production Central role ownership/BYPASSRLS and live pg_policies rollout inspection remain separate operations evidence; count once under GAP-0120. |
| GAP-0048 | P1 | Fixed at source — bootstrap and upgrade SQL now contain matching Central RLS policies for the 17-model set; clean-install/upgrade catalog and deployed-role verification remain pending | Self | Inherited audit record; not revalidated in this reconciliation |
| GAP-0049 | P2 | Open — static inventory found 30 of 55 declared operational relations without a declared FK-column index/unique index; actual catalog and query-plan impact are unknown | Self | Inherited audit record; not revalidated in this reconciliation |
| GAP-0050 | P1 | **Complete under canonical GAP-0076/GAP-0077** — server startup invokes the backup scheduler; the scheduler uses schema `schedule_time` and evaluates daily/weekly/monthly frequency in IST. | GAP-0076/GAP-0077 | Historical duplicate/overlap; count once under the canonical scheduler lifecycle/configuration findings. |
| GAP-0051 | P1 | **Complete under GAP-0078 for the release-stage/fail-closed source scope** — migration execution is separated from ordinary application startup, Railway uses a pre-deploy migration stage, Procfile uses a one-time release process, and migration failures return non-zero. | GAP-0078 | Historical overlap; do not count separately. Runtime release behavior remains unverified. |
| GAP-0052 | P1 | Consolidated scope; not a separate top-level task | GAP-0006 | Inherited audit record; not revalidated in this reconciliation |
| GAP-0053 | P1 | Consolidated duplicate | GAP-0035 | Inherited audit record; not revalidated in this reconciliation |
| GAP-0054 | P2 | Consolidated duplicate | GAP-0034 | Inherited audit record; not revalidated in this reconciliation |
| GAP-0055 | P2 | **Complete (code changed)** — mounted backend now declares both `GET /:id/addresses` and typed `GET /:id/addresses/:type`, matching the frontend list-all and per-type calls. | Self | Current branch source reviewed in `backend/modules/employees/employees.routes.js`; verification deferred. |
| GAP-0056 | P1 | **Complete (code changed)** — frontend upload helper posts to `/expenses/upload` using multipart field `file`, matching the mounted Expenses route. | Self | Current branch source reviewed in `frontend/src/services/moduleApis.js` and `backend/modules/expenses/expenses.routes.js`; page-level browser upload flow remains a separate residual UI/acceptance item. |
| GAP-0057 | P1 | **Complete (code changed)** — frontend employee-photo upload uses `PUT /employees/:id/photo` with multipart field `photo`, matching the backend route. | Self | Current branch source reviewed in `frontend/src/services/employeeApi.js` and `backend/modules/employees/employees.routes.js`; authenticated multipart behavior deferred. |
| GAP-0058 | P1 | **Complete (code changed)** — Billing now submits `planSlug`, `selectedAddons`, `billingMonths`, `renewalMode` and `method` as required by subscription-order creation, and reads the normalized order payload from `response.data` after the Axios interceptor. | Self | Current branch source reviewed in `frontend/src/pages/billing/BillingPage.jsx` and `frontend/src/services/api.js`; payment flow not executed. |
| GAP-0059 | P1 | **Resolved as residual under GAP-0032** — onboarding payroll no longer calls the missing `/payroll/salary-components` endpoint; it uses the mounted salary-structure API. | GAP-0032 | Historical alias/residual; count only once under GAP-0032. |
| GAP-0060 | P1 | **Implementation complete in PR #34 — the remaining Platform Admin response-envelope consumer is corrected.** `adminApi.getStats()` returns the already-unwrapped stats object and `AdminPlans.jsx` now consumes it directly rather than reading a nonexistent `.data` property. | Self | `frontend/src/pages/admin/AdminPlans.jsx`; Frontend Build and UI test evidence on the latest source head is pending. |
| GAP-0061 | P1 | **Complete (code changed)** — automation uses a Redis/BullMQ durable queue with bounded worker concurrency, retry/backoff, tenant/company-bound job payloads, supported tenant DB resolution and explicit fail-closed behavior when REDIS_URL is missing; server starts/stops the worker. | Self | Current branch source reviewed in backend/modules/automation/automation.queue.js and backend/server.js; Redis restart/stalled-job recovery and multi-replica runtime verification deferred. |
| GAP-0062 | P1 | **Complete (code changed)** — `.env.example` documents Central pooled/direct URLs, cloud tenant DB URL, customer database feature gate, Redis automation queue, ClamAV, tenant pool cap, OneDrive service identity, backup encryption and SMTP egress controls. | Self | Current branch source reviewed in backend/.env.example; actual deployment secret/configuration values remain unverified. |
| GAP-0063 | P1 | **Complete (code changed)** — MinIO uses local default credentials only in development/test; deployed environments use inert placeholders and `ensureBucket` validates configured credentials before storage initialization. | Self | Current branch source reviewed in backend/shared/utils/minio.js and minioConfig.js; production secret-manager values not inspected. |
| GAP-0064 | P1 | **Complete (code changed)** — shared encryption key derivation throws when ENCRYPTION_KEY is absent; no hard-coded fallback key is used by encrypt/decrypt. | Self | Current branch source reviewed in backend/shared/utils/encryption.js; direct script/worker startup configuration verification deferred. |
| GAP-0065 | P1 | **Verified Closed —** password reset refuses arbitrary workspace selection for multi-tenant email, validates an explicitly selected eligible workspace, and binds the reset token and email path to that workspace/company. | Self | Backend Tests #4862 on exact source head `8f86fe64a572e0488b6ac57e10e19a8e1f02119f`: password-reset workspace unit/route-contract subtests 542–548 and forgot-password resolver contract subtests 85–86 passed; 1,061/1,061, 0 failed. |
| GAP-0066 | P0 | Verified Closed — payment controller syntax defect only | Self | Inherited audit record; not revalidated in this reconciliation |
| GAP-0067 | P1 | **Verified Closed —** OTP identity is normalized and namespaced by Central tenant, Operational company and email; send and verify use the same identifier and reject missing/conflicting context. | Self | Backend Tests #4862 on exact source head `8f86fe64a572e0488b6ac57e10e19a8e1f02119f`: OTP isolation subtests 520–525 passed; HTTP/PostgreSQL login+OTP+refresh integration subtests 92 and 117 also passed; 1,061/1,061, 0 failed. |
| GAP-0068 | P1 | Open — login/OTP/reset now anchor through Central `central_user_index.user_id`, but one email per Central tenant still maps to only one operational user; multi-company same-login support is blocked on schema design/backfill | Self | Inherited audit record; not revalidated in this reconciliation |
| GAP-0069 | P1 | **Verified Closed —** forgot-password resolves the selected Central tenant and normalized email using the declared resolver argument order before creating a tenant-bound reset token. | Self | Backend Tests #4862 on exact source head `8f86fe64a572e0488b6ac57e10e19a8e1f02119f`: forgot-password resolver argument-order and tenant-indexed-user route-contract subtests 85–86 passed; 1,061/1,061, 0 failed. |
| GAP-0070 | P1 | Fixed — exact-head CI verified for the scoped Attendance Prisma schema contract at source SHA `32573389b9e1a5cfee00d24a54ff4dade179aa08`; broader Attendance risks remain open | Self | Inherited audit record; not revalidated in this reconciliation |
| GAP-0071 | P1 | **Fixed in source — Attendance shift update/delete wrappers now pass (db, companyId, shiftId, data) to Settings in the canonical order.** | Self | Added backend/test/hrms-gap-regression-contracts.test.js argument-order regression. Exact-head Backend Tests pending; GAP-0073 route authorization remains separate. |
| GAP-0072 | P1 | Fixed — exact-head CI verified for scoped shift-assignment employee/company ownership at source SHA `32573389b9e1a5cfee00d24a54ff4dade179aa08` | Self | Inherited audit record; not revalidated in this reconciliation |
| GAP-0073 | P1 | **Implemented in source; tenant Operational migration and verification remain release-gated.** Approved policy-role and hierarchy controls, immutable effective-dated Leave policy snapshots, employee peer-accepted/manager-approved one-day Shift Swap, and shift override integration are now present. | Self | Added `shift_swap_requests` and `employee_shift_overrides`; peer must accept before the authorized reporting Supervisor/Manager/Plant Manager approves; approval creates date-only overrides, and Attendance check-in/out plus Leave working-day calculations honor the swapped shift. Added effective-dated `leave_policy_versions`, links new applications to the applicable immutable version, backfills matching historical applications, and uses current effective policy for leave validation/accrual. Migrations are registered in `backend/db-migrations/operational/manifest.json`: `20261229110000_shift_swap_requests.sql` and `20261229113000_leave_policy_versions.sql`. Do not run against live tenants until the documented Operational baseline-adoption gate and per-tenant rollout are satisfied. No tests, Prisma generation, frontend build or runtime verification run; migrations not executed. |
| GAP-0074 | P1 | **Complete (code changed)** — OneDrive app-only upload, retention listing and deletion target `/users/{serviceUser}/drive` rather than unsupported `/me/drive`; pagination follows Graph nextLink. | Self | Current branch source reviewed in backend/shared/utils/backupService.js; provider integration test and tenant admin-consent verification deferred. |
| GAP-0075 | P1 | **Code implementation substantially complete — three independent destinations, GFS retention, hard eight-year minimum, paid annual-retention extension (9–100 years), payment-gated entitlement, per-destination remote SHA-256 read-back and audited legal holds.** | Self | Batch 210 removes the annual-archive cleanup bypass: all deletions now require same-provider verified annual evidence, and cleanup year aligns with the prior India calendar year represented by the annual archive. Remaining: statutory record-class overrides, provider restore evidence, production account/credential setup and owner-approved release. |
| GAP-0076 | P1 | **Complete (code changed)** — standard server startup invokes `scheduleAll()` and logs initialization failures; scheduler loads Central backup configs under Platform Admin RLS and runs each tenant backup with its company ID. | Self | Current branch source reviewed in backend/server.js and backend/shared/utils/backupService.js; multi-replica duplicate-scheduler/leader-election behavior remains a deployment residual. |
| GAP-0077 | P1 | **Complete (code changed)** — backup scheduler uses `schedule_time` and the `schedule` daily/weekly/monthly field, evaluates local IST calendar/time and records last-run state to avoid repeated minute-tick execution. | Self | Current branch source reviewed in backend/shared/utils/backupService.js; missed-window and multi-replica behavior remain deferred verification. |
| GAP-0078 | P1 | **Partial — versioned Central/Operational migration manifests, checksum ledger, schema fingerprinting, explicit baseline adoption hooks, per-target execution, and pre-deploy/release-stage wiring are present. Release now statically preflights both manifests before the first database connection or migration.** | Self | Batch 209 adds `backend/scripts/validate-release-migrations.js` and places it first in `migrate:release`. Remaining: independently reviewed populated-install baseline adoption, rollback/forward-fix policy, exact-head migration acceptance and live deployment evidence. No migration or deployment run. GAP-0051 is consolidated here. |
| GAP-0079 | P1 | **Implementation complete for verifiable checkout records; legacy records without a valid snapshot remain fail-closed.** Renewal no longer bills `tenants.max_employees` or iterates every active module. It prices only the add-ons in the last captured checkout snapshot, using the contracted employee count and validated monthly unit prices; included plan modules cannot be double-charged. One-time promo and prepaid-tenure discounts do not recur; the contracted bundle discount and GST are applied to the monthly renewal. Snapshot is read from `tenant_pricing_configs`, with fallback to the latest captured subscription payment order. If neither contains a valid snapshot, the cron skips invoice creation for manual reconciliation rather than guessing. | Self | `backend/modules/platform/billingRenewal.js`; `billing.service.js`; `payment.controller.js`; `plans.service.js`; `backend/test/billing-renewal.test.js`. No live invoice or payment was created. Latest automatic Backend/PG CI pending. |
| GAP-0080 | P1 | **Complete (code changed)** — trial entitlements are independent of the selected paid plan and enable the full standard module set plus valid optional selections; trial pricing persists employee_cap NULL and overage zero, while registration's existing expiry is preserved. | Self | Current branch source reviewed in backend/modules/platform/subscriptionEntitlements.js and subscription.controller.js; tests exist in backend/test/subscription-entitlements.test.js but were not run in this cycle. |
| GAP-0081 | P1 | **Complete (code changed)** — salary assignment validates employee and salary-structure company/non-deleted state before writes; reads/history and list/update/delete counts remain company-scoped. | Self | Current branch source reviewed in backend/modules/payroll/payroll.service.js; retained restricted-role tests at head 4ad8537f91c1d88faea6146cf915ff37455b4e08 passed Backend Tests 770/770 and Tenant Migration PostgreSQL Integration; exact-current-head verification deferred. |
| GAP-0082 | P1 | **Scoped nested Employee parent-ownership correction complete in source.** All nested address, education, family/nominee and previous-employment operations resolve and lock the parent Employee by `id + company_id + deleted_at IS NULL` before child access; child mutations remain bound to the requested employee. The parent ownership guard does not impose an unrelated `status = active` restriction, so legitimate probation/notice/inactive employment records are not hidden solely by status. | Self | Existing PR #24–#27 ownership corrections plus current-branch follow-up commit `14e28b3b993ef8ed04813c5416d248427cc45601` in `employees.extended.service.js`. No tests/CI run in this work cycle. Broader GAP-0002 model/API isolation certification remains separate and open. |
| GAP-0083 | P1 | **Complete (code changed)** — `approveClaim` validates the full unique item ID set against the target claim before writes, scopes each item mutation by `id + claim_id`, and wraps item/claim decisions in one transaction with a pending-state compare-and-set. | Self | Existing exact-head evidence retained: Backend Tests 881/881, 0 failed/skipped; Tenant Migration PostgreSQL Integration passed at code head `a4f3aa79fe20ab07669ceb01bae6423583698451` (Backend run #4221). |
| GAP-0084 | P2 | **Complete (code changed)** — asset creation validates a supplied branch by id + company_id + active + not-deleted before insert. | Self | Existing exact-head evidence retained: restricted-role PostgreSQL tests cover foreign-branch rejection and same-company success; Backend Tests 881/881, 0 failed/skipped and Tenant Migration PostgreSQL Integration passed at head a4f3aa79 (Backend run #4221). |
| GAP-0085 | P3 | **Source-level pre-mount concern superseded** — the announcement feed read endpoints are now mounted under `/api/v1/notifications/feed`; `markRead` checks the announcement's authenticated company, in-app state and exact specific-audience membership before writing the read receipt. | Self | Current branch source reviewed in `backend/server.js`, `notifications.routes.js`, `notifications.controller.js` and `notifications.service.js`; unit and two-company service tests exist. Exact-head CI and authenticated route-level acceptance remain pending. Preserve historical Phase 87/old Batch 30 notes as stale history, not current route status. |
| GAP-0086 | P2 | **Complete (code changed)** — Payroll and Compliance payslip child reads/aggregates now constrain employee company and non-deleted state in addition to company-scoped payroll-run lookup, preventing mismatched foreign employee/run rows from entering statutory/report output. | Self | Current branch source reviewed in backend/modules/payroll/payroll.service.js and backend/modules/compliance/compliance.service.js; two-company corrupted-child API verification deferred. |
| GAP-0087 | P2 | **Complete (code changed)** — Settings GET departments, designations and branches routes all require `settings.view` before service access. | Self | Current branch source reviewed in backend/modules/settings/settings.routes.js; role-matrix route verification deferred. |
| GAP-0088 | P1 | **Complete (code changed)** — automation task list/detail routes require HR role, company-scope task queries and omit KYC task payloads from the generic automation task list. | Self | Current branch source reviewed in backend/modules/automation/automation.routes.js; restricted-role task confidentiality verification deferred. |
| GAP-0089 | P1 | **Complete (code changed)** — automation task cancellation requires HR role and uses one conditional update scoped by task ID, authenticated company and active task statuses; affected-row count detects replay/completion. | Self | Current branch source reviewed in backend/modules/automation/automation.routes.js; concurrent cancellation verification deferred. |
| GAP-0090 | P1 | **Complete (code changed)** — both mounted/root and legacy nested KYC verify-contact handlers require HR role; the nested KYC router is no longer mounted. | Self | Current branch source reviewed in backend/modules/automation/automation.routes.js, automation/kyc/kyc.routes.js and automation/index.js; ordinary-role denial verification deferred. |
| GAP-0091 | P1 | **Complete (code changed)** — KYC employee-link handlers resolve the target employee through authenticated company ID, active status and non-deleted state before linking the Central KYC record. | Self | Current branch source reviewed in backend/modules/automation/automation.routes.js and automation/kyc/kyc.routes.js; two-company link verification deferred. |
| GAP-0092 | P1 | **Complete (code changed)** — dashboard stats constrain employee, attendance, leave application, leave-type and requisition reads to the authenticated company; activity rows and hydrated user/employee identities are also company-scoped. | Self | Current branch source reviewed in backend/modules/dashboard/dashboard.routes.js; two-company runtime verification deferred. |
| GAP-0093 | P2 | **Partially implemented — limited in-app announcement feed only.** Company-wide and specific-user feed, read receipts and trusted-admin publishing are mounted. Owner-approved branch/department targeting and acknowledgement workflow, survey builder/respond/results, announcement attachment/pin/expiry, outbound announcement email/WhatsApp, and complete notification delivery workflow remain absent or incomplete. | Self | Current branch source reviewed in `notifications.routes.js`, controller/service, `NotificationsPage.jsx`, `App.jsx`, `HRLayout.jsx`, `MainLayout.jsx`, Prisma models and notification tests. `list`/`unreadCount` do not exclude expired announcements; create does not persist expiry/pin/attachment/email/WhatsApp flags; frontend only publishes title/body company-wide. Surveys are schema-only with no route/controller/service/UI. Keep all these residuals under GAP-0093/GAP-0014; no duplicate IDs. No tests/runtime/CI run. |
| GAP-0094 | P2 | **Complete (code changed)** — Attendance check-in/check-out and Leave working-day calculations require the joined shift to match authenticated company, active state and non-deleted state; soft-deleted assignments are excluded. | Self | Current branch source reviewed in backend/modules/attendance/attendance.service.js and backend/modules/leave/leave.service.js; retained restricted-role PostgreSQL corruption fixture proves Company A employee → Company B shift is ignored (historical Phase 143 exact-head evidence); exact-current-head verification deferred. |
| GAP-0095 | P1 | **Complete (code changed)** — platform-only Admin, Plans and Brand/document-review routes use the shared Central-derived `requirePlatformAdmin` guard; tenant role names and JWT role claims alone do not grant access. | Self | Current branch source reviewed in backend/shared/middleware/platformAdmin.js and platform admin/plans/brand routes; Central failure and legacy-role denial verification deferred. |
| GAP-0096 | P1 | **Complete (code changed)** — employee CSV export requires `employees.export` plus the sensitive-data view permission, rather than ordinary `employees.view` alone. | Self | Current branch source reviewed in backend/modules/employees/employees.routes.js; permission regression verification deferred. |
| GAP-0097 | P2 | **Complete under GAP-0039** — same employee CSV formula-injection serializer weakness is remediated by the shared spreadsheet-safe CSV encoder. | GAP-0039 | Historical duplicate; count only once under GAP-0039. |
| GAP-0098 | P2 | **Complete (code changed)** — WebSocket tickets are stored in shared Redis with NX issuance, TTL expiry and atomic GET+DEL consumption; payload binds verified user, Central tenant and operational company identity. Missing REDIS_URL fails closed rather than falling back to process-local Map. | Self | Current branch source reviewed in backend/shared/utils/wsTicket.js; cross-replica issue/consume, replay and Redis outage runtime verification deferred. |
| GAP-0099 | P2 | **Complete (code changed)** — branch-link requests now require authenticated tenant context and `settings.edit`; caller-supplied targetTenantId must exactly match the signed/resolved tenant ID; requests are rate-limited and audited. | Self | Current branch source reviewed in backend/modules/platform/platform.routes.js; authenticated two-tenant abuse verification deferred. |
| GAP-0100 | P1 | **Complete (code changed)** — cross-tenant subscription pricing and invoice administration now requires the shared Central-derived `requirePlatformAdmin` guard; controller uses Platform Admin RLS for verified admins and tenant RLS only for authenticated tenant context. | Self | Current branch source reviewed in backend/modules/platform/subscription.routes.js and subscription.controller.js; role-matrix/Central RLS runtime verification deferred. |
| GAP-0101 | P2 | **Complete (code changed)** — initial subscription activation uses the shared UTC calendar-month helper, clamping month-end dates instead of JavaScript setMonth overflow. | Self | Current branch source reviewed in backend/modules/platform/payment.controller.js and billingRenewal.js; existing month-end regression tests were not run in this cycle. |
| GAP-0102 | P2 | **OPEN — bounded application-source correction committed; not tested/verified and not migration-ready.** Current source has 39 explicit same-schema logical-reference mappings (12 direct-company + 27 compound), plus separate multi-hop, actor, announcement-audience, typed audit and deferred-reference ledgers. Static model inventory and the canonical Cycle-01 matrix now reconcile all 91 Operational Prisma models and 23 Central models; relation inventory reconciles 77 Operational and 13 Central owning-side Prisma relations. Operational status remains 74 NEEDS_RECHECK / 17 NOT_ASSESSED. Full route/path/catalog and Central runtime reconciliation remains open. | Self | Batch 208 adds the three GAP-0073 Operational models, three current Central models, missing Prisma relation entries, same-company compound checks for Shift Swap/overrides, Central retention tenant FKs/ownership checks, and repairs malformed Central backup-retention SQL. All 34 migration-manifest file references resolved during source inspection; corrected the Central retention migration's manifest path and added a migration-runner regression contract for both manifests and retention SQL integrity. Added regression tests for model/matrix parity, Prisma relation counts and migration manifest/SQL contracts; tests were not executed. No DB/catalog invocation, migration execution, Prisma validation or CI. `inventoryOnly: true`; `copyAllowed: false`. |
| GAP-0103 | P2 | **Implementation complete — Platform Admin SMTP configuration now has explicit operational-company selection.** New company-list API feeds a selector; GET, save and test-email calls all carry the selected tenant-local `companyId`. The backend continues validating that the company belongs to the selected tenant database. | Self | `backend/modules/platform/admin.routes.js`; `frontend/src/services/adminApi.js`; `frontend/src/pages/admin/AdminClientDetail.jsx`; route contract test updated. Live multi-company tenant verification remains pending. |
| GAP-0104 | P1 | **Complete (code changed)** — Recruitment requisition create/update validates department, designation and branch references against the authenticated company; approval/posting revalidates those references before state change. | Self | Current branch source reviewed in backend/modules/recruitment/recruitment.service.js; PR #24 restricted-role PostgreSQL evidence retained at head 908b659a7b363bac6adfe3515f676ddd7c05cc9e (merged); exact-current-head verification deferred. |
| GAP-0105 | P2 | **Complete (code changed)** — Training create validates trainer employee and target department against the authenticated company before writing. | Self | Current branch source reviewed in backend/modules/training/training.service.js; PR #24 restricted-role PostgreSQL evidence retained at head 908b659a7b363bac6adfe3515f676ddd7c05cc9e (merged); exact-current-head verification deferred. |
| GAP-0106 | P1 | **Complete (code changed) — serializable payroll-run conflicts use five bounded exponential-backoff attempts before failing closed.** Run-state compare-and-set and atomic payslip/encashment/totals transaction remain intact. | Self | Payroll reprocessing and retry regression tests passed within Backend run #4843 (1,053/1,053, 0 skipped) on c98fbf6ffda36a488e1ccf7b25b0330ee50f61c. Do not mark Verified Closed until latest-head CI and focused failure-injection evidence are complete. |
| GAP-0107 | P2 | **Complete (code changed)** — payroll consumption now validates employee and leave-type ownership for encashments and writes the generated payslip ID back to the paid encashment row; reprocessing restores prior linked encashments transactionally. | Self | Current branch source reviewed in backend/modules/payroll/payroll.service.js; database reconciliation verification deferred. |
| GAP-0108 | P1 | **Complete (code changed)** — audit list/count filters are built with unconditional `company_id: companyId`; export/detail and hydrated actor/employee lookups are also company-bound. | Self | Current branch source reviewed in backend/modules/audit/auditQuery.js and audit.routes.js; two-company API verification deferred. |
| GAP-0109 | P1 | Superseded duplicate | GAP-0091 | Inherited audit record; not revalidated in this reconciliation |
| GAP-0110 | P2 | **Complete (code changed)** — `logInvalidSignature` accepts/forwards tenantId, and both invoice and subscription signature-failure call sites pass the already-resolved tenant identity. | Self | Current branch source reviewed in backend/shared/services/billingLogger.js and backend/modules/platform/payment.controller.js; Central billing_events RLS runtime verification deferred. |
| GAP-0111 | P1 | **Complete (code changed; risky feature disabled)** — both OTT create and exchange endpoints now fail closed with HTTP 410; caller-supplied access-token exchange and process-local token behavior are no longer reachable. | Self | Current branch source reviewed in backend/modules/auth/auth.routes.js. Residual: re-enabling cross-tenant switching requires a shared atomic token store and verified Central membership/target-host binding. |
| GAP-0112 | P2 | **Fixed in source — Employee sensitive unmask now writes a fail-closed view_sensitive audit event inside the same transaction before returning decrypted PII/bank data.** Audit failure aborts the disclosure. | Self | Added audit failure-injection coverage in backend/test/employee-sensitive-read.test.js; exact-head Backend Tests pending. Attendance/Leave audit failure handling remains as previously implemented. |
| GAP-0113 | P1 | **Complete (code changed)** — automation workers no longer inspect private Prisma datasource internals or use generic environment URL fallbacks; durable jobs resolve the tenant database through the supported tenant resolver, validate the resolved tenant and company, and pass that scoped Prisma client to the worker/task helpers. | Self | Current branch source reviewed in backend/modules/automation/automation.queue.js and automation.routes.js; shared-schema/dedicated-schema/external-cloud/local topology and restart/retry runtime verification remain deferred. |
| GAP-0114 | P2 | **Complete (code changed)** — Recruitment interview and offer controller actions pass the request-scoped Prisma client in the service's declared argument position, together with authenticated company context. | Self | Current branch source reviewed in backend/modules/recruitment/recruitment.controller.js; existing PostgreSQL service-level ownership evidence retained; dedicated controller/service argument-contract test remains deferred. |
| GAP-0115 | P1 | **Complete (code changed)** — the immutable migration-job trigger function uses valid matching PostgreSQL dollar-quote delimiters in both the dedicated migration and fresh-install Central SQL bootstrap. | Self | Current branch source reviewed in backend/db-migrations/20261125_tenant_migration_jobs.sql and backend/prisma/central_schema.sql; no SQL was executed per instruction, so parser/clean-install verification remains deferred. |
| GAP-0116 | P2 | **Complete (code changed)** — tenant Prisma clients are held in a bounded LRU-style pool, leased while requests are active, idle clients are evicted/disconnected, and a disconnect-all lifecycle helper is exported for shutdown. | Self | Current branch source reviewed in backend/shared/middleware/tenant.js; high-churn multi-tenant load and shutdown verification deferred. |
| GAP-0117 | P1 | Superseded duplicate | GAP-0082 | Inherited audit record; not revalidated in this reconciliation |
| GAP-0118 | P2 | **Complete (code changed)** — onboarding draft create/save/complete/list paths lock and validate linked employees against the draft's authenticated company, including active/deleted-state handling. | Self | Current branch source reviewed in backend/modules/employees/employees.extended.service.js; PR #24 restricted-role PostgreSQL evidence retained at code head 908b659a7b363bac6adfe3515f676ddd7c05cc9e (merged); exact-current-head verification deferred. |
| GAP-0119 | P2 | **Complete (code changed)** — dependent-reference inventory now excludes nullable child-FK rows from orphan counts; the integration fixture asserts NULL references count only as nullable and non-NULL missing parents count only as orphans. | Self | Current branch source reviewed in backend/modules/platform/tenantMigrationInventory.js and backend/test/tenant-migration-inventory.integration.test.js; integration test not run in this cycle. |
| GAP-0155 | P1 | Fixed in PR #24 — FnF settlement employee_id is now verified against the scoped employee exit; salary_structure and leave_type relations are constrained to the same company. Restricted-role PostgreSQL tests cover corrupted settlement employee references and foreign salary/leave rows. Exact code head `404959b64fc2dfce2f7d536db746500f877115f1` passed Backend Tests 706/706 and Tenant Migration PostgreSQL Integration; pending merge. | Self | `backend/modules/employees/employees.exit.service.js`; `backend/test/employee-fnf-settlement-company-ownership.integration.test.js`. |
| GAP-0156 | P1 | **Fixed — Awaiting Verification (2026-12-19):** In addition to the previously verified read/decision and conditional update/delete paths, Leave-type creation now initializes balances in one transaction while holding `FOR SHARE` locks on the selected company employees. Manual accrual now runs in one transaction and locks each active employee and leave type with matching `company_id` predicates before the ID-only composite balance upsert, preventing stale preflight ownership from crossing a concurrent reassignment. Added unit and restricted-role PostgreSQL regressions for transactional initialization, parent locks and preservation of a corrupted foreign leave-type balance. These new tests have **not been run** under the current code-only instruction; do not mark GAP-0156 Verified Closed yet. Full model path reconciliation remains open; GAP-0002 and Issue #18 remain OPEN P0. | Self | `backend/modules/leave/leave.service.js`; `backend/test/leave-type-company-ownership.integration.test.js`; `backend/test/leave-company-scope.test.js`; prior read/decision tests remain in `backend/test/leave-tenant-ownership.test.js`. |
| GAP-0157 | P1 | Fixed in PR #24 — Payroll run processing/deletion now validates bonus employee ownership and leave-encashment employee + leave-type ownership, including reprocessing/reset paths. Restricted-role PostgreSQL tests prove foreign rows fail closed and remain unchanged. Exact code head `404959b64fc2dfce2f7d536db746500f877115f1` passed Backend Tests 706/706 and Tenant Migration PostgreSQL Integration; pending merge. | Self | `backend/modules/payroll/payroll.service.js`; `backend/test/payroll-integration.test.js`. |
| GAP-0158 | P2 | **Implementation complete — plan metrics use active tenant counts and dynamically discovered plan slugs.** `AdminPlans.jsx` uses `byPlanActive` for paid clients, MRR estimates, ARPU and distribution; the stats API groups counts by the actual tenant plan value rather than hardcoding only a fixed set of plan names. Suspended tenants are excluded from active recurring-value estimates. MRR/ARR remain catalog list-price estimates, not collected revenue. | Self | `backend/modules/platform/admin.routes.js`; `frontend/src/pages/admin/AdminPlans.jsx`. Automatic Backend/Frontend CI on latest source head pending. |
| GAP-0159 | P2 | **Implementation complete — Platform Admin module-pricing and discount saves now validate before persistence.** Module allowlist, integer paise ranges, pricing types, label/description bounds, unique supported tenure periods, percentage bounds, bundle trigger count and boolean stackability are enforced in the service; invalid payloads return HTTP 400. The UI's 3-month discount tier is now supported by checkout calculation and order creation. | Self | `backend/modules/platform/platformPlanConfigValidation.js`; `plans.service.js`; `plans.routes.js`; `payment.controller.js`; new `backend/test/platform-plan-config-validation.test.js`; updated pricing/transaction tests. Latest automatic Backend CI pending. |
| GAP-0160 | P2 | **Partial — customer-managed DNS verification and optional Cloudflare TXT/CNAME provisioning are implemented; tenant DNS verification is persisted and custom-domain routing requires persisted ownership plus a live TXT check over HTTPS.** | Self | Batch 210 adds a Central migration/schema lifecycle for DNS/SSL status, resets verification when the mapped domain changes, records verification and Platform Admin audit atomically, and adds optional tenant-zone Cloudflare CNAME routing with conflict protection. Remaining: certificate provisioning/provider readiness, approved ingress target and zone-map/credential rollout, plus deployment integration. No provider API call or live DNS/SSL mutation was performed. |
| GAP-0161 | P2 | **Implementation complete — Platform Admin plan cards now render the current catalog contract.** The UI reads `badge`, `base_price_paise`, `highlights` and `employee_cap` rather than legacy `tag`, `price`, `features` and `maxEmployees`. Zero-price Free plans display ₹0; null base price is shown as a custom quote. | Self | `frontend/src/pages/admin/AdminPlans.jsx`; Frontend Build/UI tests on latest source head pending. |
| GAP-0162 | P0 | **Source-confirmed authorization bypass — mutable role display names were trusted in multiple authorization paths.** `permission.js` previously bypassed persisted permissions for `Super Admin`, `Admin`, `HR Admin`, etc.; `requireSettingsAdminRole.js`, Audit sensitive-value redaction, Leave company-wide scope decisions, Automation and Automation Management also trusted display names. Custom tenant roles can be created/renamed through the Roles API, so custom `Admin`/`HR` labels could reveal sensitive audit values, broaden Leave dashboard/approval/balance scope, or manage automation tasks. | Self | General permission bypass removed; special HR settings guard, Audit, Leave, and all active/dormant Automation HR checks now require the active Operational DB role record to have `is_system=true` plus an allowed normalized name. Verified Platform Admin bypass remains explicit. Regression coverage: `permission-role-escalation.test.js`, `automation-role-authorization.test.js`, `sensitive-role-authorization.test.js`, `leave-role-authorization.test.js`. Automatic CI pending for latest source head; no live exploit or production test performed. |
| GAP-0163 | P1 | **Fixed in source — employee update-request target was not bound to the authenticated employee identity.** The self-service endpoint checked only that the target employee belonged to the same company, so a signed-in employee could submit a profile-change request for a coworker by supplying that employee UUID. | Self | employees.update-request.js now requires req.user.employeeId === :id; regression employee-update-request-security.test.js denies mismatched targets before DB reads/writes. Automatic Backend, Frontend, Tenant Migration Integration and PostgreSQL Baseline CI passed at code/test head 02e265f2e1e2cda5915e7c83d6494221bcf11108. |
| GAP-0164 | P1 | **Fixed in source — update-request decision and employee mutation were not atomic.** Approval changed the employee before conditionally claiming the pending audit row; a concurrent reject/approve or failed final state update could leave employee data changed while the request was not approved. | Self | Approval/rejection now claim the pending request and apply the employee mutation inside one Operational DB transaction; conditional id + company_id + action claim serializes decisions. Regression tests cover ordering, rollback boundary and concurrent single-winner behavior. Automatic Backend, Frontend, Tenant Migration Integration and PostgreSQL Baseline CI passed at code/test head 02e265f2e1e2cda5915e7c83d6494221bcf11108. |
| GAP-0165 | P0 | **Fixed in source — new tenant registration now seeds the least-privilege system Employee role from the canonical role template; employee login provisioning accepts only that explicit system Employee/Staff role and fails closed when missing.** The lowest-permission arbitrary-role fallback is removed. | Self | Updated backend/modules/platform/platform.service.js and employees.service.js; added unit/static and fresh-registration PostgreSQL assertions. Exact-head Backend Tests and PostgreSQL integration pending. No tenant/account was created. |
| GAP-0166 | P1 | **Source remediation complete for the previously recorded employee-data surfaces — Attendance list, unmarked list, pending regularization/overtime queues, monthly report, correction/bulk-mark writes and approval decisions now enforce the authenticated actor's server-resolved employee hierarchy scope; Leave Dashboard, Calendar, Applications list, Reports and approval decisions are scoped.** Trusted HR retains company-wide scope. Non-HR Leave list/report projections omit free-text reasons. Payroll company-wide salary reads, Leave all-balances and accrual audit log remain HR-only because they expose sensitive compensation/leave-balance data or lack an employee-linked audit target; Expenses, Assets, Reports monthly attendance, Training and Performance use existing actor scopes. | Self | Batches 181–189 added fail-closed gates and query-level scope for Attendance/Leave dashboards, Leave approvals/calendar/list, Payroll/Expenses/Assets/Reports, Training and Performance. Batch 191 extends query-level scope to remaining Attendance list/unmarked/pending regularization/pending overtime/monthly report reads, enforces the same scope on attendance correction/bulk-mark and regularization/overtime decisions, and scopes Leave Reports while redacting non-HR leave reasons. Leave all-balances remains trusted-HR-only (HR screen only; includes employee balances and adjustment workflow); accrual log remains trusted-HR-only because `audit_logs` rows identify the accrual actor, not each affected employee. No schema change is required: Attendance and Leave employee relations/IDs already support the predicates. No tests or new audit run per owner instruction; runtime and exact-head CI remain unverified. |
| GAP-0167 | P1 | **Fixed in source — terminal employment states cannot be reactivated through generic update, login creation/toggle, password login, OTP login, refresh or restore when an exit record exists.** Resigned/retired/terminated transitions deactivate linked login access; restore clears stale leaving date only when no exit process exists. | Self | Added terminal-state/login/restore regression coverage in backend/test/employee-service-ownership.test.js and auth status-contract coverage in backend/test/auth-company-selection.test.js; exact-head Backend Tests pending. |
| GAP-0168 | P2 | **Fixed in source — ESS has an identity-bound /employees/me profile endpoint/page; HR Documents and Bank tabs load through audited list APIs; bank list responses expose masked values; profile and child lists now handle the API client's unwrapped payload shape.** | Self | Updated Employees controller/routes, ESSPages.jsx, App.jsx, employeeApi.js, EmployeeProfilePage.jsx and employees.service.js; added source-contract and bank masking tests. Browser/role-matrix acceptance and exact-head CI pending. |
| GAP-0169 | P1 | **Source-level approval authorization complete — all mounted Leave, Expenses, Attendance, Recruitment and Performance decision routes and their pending-approval queues require dedicated `approve` permissions.** Built-in role templates and seed grants are aligned: HR Admin/HR Manager and Manager receive Performance approval; Super Admin receives Recruitment/Performance approval; Employee and Recruiter cannot approve Recruitment/Performance; Accountant retains Expenses approval only. | Self | Batches 183/184 established the dedicated decision guards and role grants. Batch 200 closes the remaining Attendance queue gap: `/regularize/pending` and `/overtime/pending` now require `attendance.approve` rather than `attendance.view`. Existing service-side employee/company scope remains in force. No tests/CI or authenticated role-matrix verification run; runtime acceptance remains pending. |
| GAP-0170 | P2 | **Existing-schema source scope complete; policy/calendar governance remains blocked.** Annual candidates are generated with year-safe Gregorian dates; Good Friday is computed by the Gregorian Easter algorithm; movable lunar festivals and state-specific dates are explicitly deferred rather than guessed. Manual holiday writes validate date/year/type and active same-company branches, support branch applicability/date edits, and write atomic audit records; annual candidate loading is serialized and audited. | Self | Batches 179/187 contain the source corrections. Review of the current loader, CRUD service, controller and both mounted route families found no further safe source-only correction without an authoritative annual/state calendar or a persistence model for freeze/version, floating-holiday quotas, legal-state guardrails and approval/publication. Those remain explicit product/schema/legal dependencies; no schema changes, migrations or legal-calendar assumptions authorized. Tests/CI and live tenant calendar acceptance were not run. |
| GAP-0171 | P1 | **Fixed in source — all role create/update/delete/assignment mutations require a protected system HR-admin role and completed setup; custom roles cannot grant permissions beyond the actor's own permission document; self-role assignment is rejected; assigning the tenant Super Admin system role requires an existing Super Admin or verified Platform Admin.** | Self | Source changes: roles.routes.js, roles.controller.js, roles.service.js; PostgreSQL regression tests cover delegated permission escalation, self-assignment and Super Admin assignment. Exact-head Backend Tests, Frontend Build, Tenant Migration PostgreSQL Integration and PostgreSQL Baseline Generation all passed at `fa47f5c11afaef52c5b86fb0028f1b12934fdbc2`; authenticated API acceptance remains pending. |
| GAP-0172 | P2 | **Fixed in source — employee verification sessions return their stored employee-specific consent purpose and the shared consent page now uses subject-specific employee vs pre-employment wording.** | Self | Updated candidateVerification.service.js and CandidateVerificationPage.jsx; added source-contract coverage. Aadhaar ZIP processing remains disabled; exact-head CI pending. |
| GAP-0173 | P2 | **Source-level concurrency correction complete — the company-owned Employee update locks the row `FOR UPDATE` before reading its snapshot and constructing the partial update; the write remains company/deleted-state scoped.** The separate Employee update-request approval path applies only explicitly submitted columns and does not reconstruct a stale full-row snapshot. | Self | Existing row-lock ordering regression is retained in `backend/test/employee-service-ownership.test.js`. Review of the mounted Employee update route and update-request approval path found no additional same-root stale-snapshot write to correct. No tests/CI were run; exact-head concurrency regression and runtime verification remain pending. |
| GAP-0174 | P1 | **Fixed in source — requisition approve/reject now require pending_approval state, compare-and-set status, active same-company approver, and creator/approver separation. Editing an approved requisition returns it to pending_approval and clears approved_by. Integration tests added.** Previously open — Recruitment requisition approval/rejection lacks state-transition and separation-of-duties enforcement.** approveRequisition does not require pending_approval and does not prevent the creator from approving their own requisition; its conditional update is scoped only by ID/company/deleted state. rejectRequisition receives no actor identity and can set a requisition to rejected from any prior state. updateRequisition also permits edits to already-approved requisitions without returning them to approval. | Self | Source trace: recruitment.routes.js, recruitment.controller.js, recruitment.service.js::createRequisition/updateRequisition/approveRequisition/rejectRequisition. Existing Recruitment tests reviewed did not prove creator/approver separation or conditional pending-state transitions. No requisition was changed. |
| GAP-0175 | P2 | **Fixed in source — attendance cannot complete a training with empty/duplicate records and every attendance row must reference an active same-company nominee. Feedback now requires both a nomination and attended=true record. Integration and unit tests added.** Previously open — Training attendance endpoint can complete a course with no attendance records.** The controller passes req.body.records without validation; the service defaults missing records to [] then unconditionally sets the training status to completed after the loop. The service also does not bind attendance entries to nominated employees or require a completed/attended state before accepting feedback, allowing empty/partial attendance and unregistered participants to distort course completion/feedback records. | Self | Source trace: training.routes.js, training.controller.js::markAttendance/submitFeedback, training.service.js::markAttendance/submitFeedback. No focused empty/partial/non-nominated attendance regression was found. No training record was changed. |
| GAP-0176 | P1 | **Fixed in source — Employee document metadata, bank-account collection and document-download reads now write actor-attributed `view_sensitive` audit events inside the same Operational DB transaction. If the actor is missing or audit insertion fails, the sensitive read is blocked (503/403).** | Self | Source changes: employees.service.js, employees.controller.js; employee-document-security.test.js covers successful bank/document/download audits and fail-closed bank audit failure. Exact-head Backend Tests, Frontend Build, Tenant Migration PostgreSQL Integration and Tenant PostgreSQL Baseline Generation all passed at `dc73022f24dcb0a5e849b5328d6984adff7dc57d`; authenticated API access-audit acceptance remains pending. |
| GAP-0177 | P1 | **Fixed in source — dedicated sensitive permissions are now exposed in Roles UI for employee/recruitment modules; role templates and seed roles explicitly provision sensitive view/edit/export/document-verification grants with least-privilege defaults.** | Self | Source changes: roles.service.js, RolesPage.jsx, prisma/seed.js; authorization tests added. Exact-head Backend Tests, Frontend Build, Tenant Migration PostgreSQL Integration and PostgreSQL Baseline Generation passed at `fa47f5c11afaef52c5b86fb0028f1b12934fdbc2`; authenticated role-assignment acceptance remains pending. |
| GAP-0178 | P1 | **Fixed in source — `/dashboard/stats` and `/dashboard/activity` now require a protected system HR-admin role plus explicit `reports.view`; upcoming birthday payloads no longer disclose employee codes or full dates of birth.** | Self | Source changes: dashboard.routes.js; dashboard-company-ownership.integration.test.js adds restricted-role guard and minimized birthday payload assertions. Exact-head Backend Tests, Frontend Build, Tenant Migration PostgreSQL Integration and Tenant PostgreSQL Baseline Generation all passed at `55b0ceece8e728089e9c225d7c3b65284b7f588d`; authenticated API role-denial acceptance remains pending. |

| GAP-0179 | P2 | **Fixed in source — ESS dashboard latest-payslip widget now calls the mounted `GET /payroll/my-payslips` endpoint.** | Self | Source change: `frontend/src/pages/ess/ESSPages.jsx`; frontend build/ESS browser acceptance pending. |
| GAP-0180 | P2 | **Fixed in source — Attendance list now validates and applies inclusive `from`/`to` dates as a half-open database range, preserving authenticated company and employee filters. Invalid, partial, reversed or conflicting ranges return HTTP 400.** | Self | Source changes: `attendance.service.js`, `attendance.controller.js`; regression coverage: `backend/test/attendance-list-date-range.test.js`. Exact-head Backend CI pending. |
| GAP-0181 | P2 | **Fixed in source — Department, Designation and Branch deletion now checks same-company, non-deleted Recruitment requisitions in `pending_approval`, `approved` or `posted` states before soft deletion. Existing Employee reference checks remain.** | Self | Source changes: settings.service.js and settings.controller.js; settings-org-reference-count-ownership.test.js adds all-three-unit active-requisition blocking regressions. Exact-head CI pending. |
| GAP-0182 | P2 | **Verified Closed —** approved Employee profile requests apply submitted personal fields and nested address, education, family and previous-employment collections in the same decision transaction; family Aadhaar values are rejected from self-service input. | Self | Backend Tests #4862, exact source head `8f86fe64a572e0488b6ac57e10e19a8e1f02119f`: transactional profile-request application subtest 402 passed; 1,061/1,061, 0 failed. |
| GAP-0183 | P2 | **Verified Closed —** Employee create/update and profile approval enforce date-of-birth, joining, leaving and probation chronology; exit dates cannot precede joining. | Self | Backend Tests #4862, exact source head `8f86fe64a572e0488b6ac57e10e19a8e1f02119f`: Employee create/update chronology subtests 360–361 passed; 1,061/1,061, 0 failed. |
| GAP-0184 | P1 | **Verified Closed —** manual Attendance corrections require a reason and actor, persist before/after values plus reason in an audit event inside the same transaction, and reject missing reasons before writing. | Self | Backend Tests #4862, exact source head `8f86fe64a572e0488b6ac57e10e19a8e1f02119f`: Attendance correction transaction/reason/audit contract subtests 23, 24 and 28 passed; 1,061/1,061, 0 failed. |
| GAP-0185 | P2 | **Verified Closed —** the Leave correction endpoint is mounted behind `leave.edit`; only balance-safe transitions are accepted, with attendance/balance effects and audit trail applied atomically. | Self | Backend Tests #4862, exact source head `8f86fe64a572e0488b6ac57e10e19a8e1f02119f`: mounted endpoint/permission contract subtest 448 and atomic safe-transition subtest passed; 1,061/1,061, 0 failed. |
| GAP-0186 | P1 | **Verified Closed —** Leave application enforces configured past-date, notice, half-day, duration, document and gender policies; Leave Type updates persist the policy fields. | Self | Backend Tests #4862, exact source head `8f86fe64a572e0488b6ac57e10e19a8e1f02119f`: configured Leave Type policy subtest 435 passed; 1,061/1,061, 0 failed. |
| GAP-0187 | P1 | **Verified Closed —** manual Leave accrual uses a company/type/period transaction lock and ledger claim; duplicate same-period credits are prevented, concurrency is idempotent, and audit failures roll back balance changes. | Self | Backend Tests #4862, exact source head `8f86fe64a572e0488b6ac57e10e19a8e1f02119f`: accrual rollback/audit/period-ledger subtests 432, 433, 447 and concurrent idempotency subtest passed; 1,061/1,061, 0 failed. |
| GAP-0188 | P2 | **Verified Closed —** Attendance check-in, check-out and timing calculations preserve an explicitly configured zero-minute grace period instead of substituting the default. | Self | Backend Tests #4862, exact source head `8f86fe64a572e0488b6ac57e10e19a8e1f02119f`: zero-grace calculation and check-in/out subtests 26 and related contract passed; 1,061/1,061, 0 failed. |
| GAP-0189 | P1 | **Verified Closed —** Payroll proration starts eligible paid days at `date_of_joining`, keeps the full-month working-day denominator, excludes pre-joining attendance/overtime/leave, and preserves proration during manual LOP edits. | Self | Backend Tests #4862, exact source head `8f86fe64a572e0488b6ac57e10e19a8e1f02119f`: Payroll proration suite subtest 554 and mid-month joining/LOP regression passed; 1,061/1,061, 0 failed. |
| GAP-0190 | P2 | **Verified Closed —** Recruitment candidate stage changes are forward-only, terminal-safe, cannot set `joined` outside employee conversion, and use stage/converted-employee compare-and-set before history writes. | Self | Backend Tests #4862, exact source head `8f86fe64a572e0488b6ac57e10e19a8e1f02119f`: candidate lifecycle subtest 728 passed; 1,061/1,061, 0 failed. |
| GAP-0191 | P2 | **Verified Closed —** Performance finalization validates self/manager inputs and creates a separate `final` record under a serialized claim without overwriting the original submissions; duplicate finalization is rejected. | Self | Backend Tests #4862, exact source head `8f86fe64a572e0488b6ac57e10e19a8e1f02119f`: final-record preservation subtest passed; 1,061/1,061, 0 failed. |
| GAP-0192 | P2 | **Verified Closed —** Training nomination enforces `max_participants` under a per-company/training lock; concurrent over-capacity requests cannot exceed the configured limit. | Self | Backend Tests #4862, exact source head `8f86fe64a572e0488b6ac57e10e19a8e1f02119f`: concurrent training-capacity subtest passed; 1,061/1,061, 0 failed. |
| GAP-0193 | P2 | **Implemented at source and disposable PostgreSQL CI verified; live tenant rollout pending.** Asset Return records a validated recovery amount as pending. Only users with dedicated `payroll.approve_asset_recovery` permission can approve/reject; the requester cannot review their own request. The Assets Finance Review tab exposes the queue. F&F preview separates pending/approved amounts; finalization includes only approved same-company recoveries and links each allocation to one settlement to prevent repeat deductions. | Self | Batch 178A/178D/178H. Exact-head CI 027d8b8: Backend Tests #4899 1,087/1,087, 0 failed; Frontend Build #1820, Tenant Migration PostgreSQL Integration #4240 and Tenant PostgreSQL Baseline Generation #996 passed. Backend CI applied the new Finance recovery migration twice successfully; photo-consent and refresh-token replay migrations also passed twice. Historical flagged amounts are pending, never auto-approved. No live tenant migration or F&F settlement was run. Keep open until controlled production-schema rollout and acceptance. |
| GAP-0194 | P1 | **Verified Closed —** Expense approval rejects negative, fractional, malformed and above-requested approved amounts before any approval write; claim totals cannot exceed the submitted item amounts. | Self | Backend Tests #4862, exact source head `8f86fe64a572e0488b6ac57e10e19a8e1f02119f`: disposable PostgreSQL expense approval subtest 7 passed, including unchanged-state assertions; 1,061/1,061, 0 failed. |
| GAP-0195 | P2 | **Verified Closed —** Expense claim creation enforces active category `max_amount` and `receipt_required_above` policies before creating the claim. | Self | Backend Tests #4862, exact source head `8f86fe64a572e0488b6ac57e10e19a8e1f02119f`: disposable PostgreSQL category-policy subtest passed; 1,061/1,061, 0 failed. |
| GAP-0196 | P1 | **Verified Closed —** employee-level PT/TDS/LWF and Reports payroll outputs require the dedicated sensitive-data permission rather than ordinary compliance/report access. | Self | Backend Tests #4862, exact source head `8f86fe64a572e0488b6ac57e10e19a8e1f02119f`: sensitive-data route guard subtest 215 passed; 1,061/1,061, 0 failed. |
| GAP-0197 | P1 | **Verified Closed —** Form 16 aggregation includes payslips only from locked/published payroll runs and excludes draft/unlocked payroll. | Self | Backend Tests #4862, exact source head `8f86fe64a572e0488b6ac57e10e19a8e1f02119f`: Form 16 payroll-status filter subtest 216 passed; 1,061/1,061, 0 failed. |
| GAP-0198 | P2 | **Verified Closed —** LWF summary exposes payroll status and LWF return generation rejects draft payroll instead of using provisional figures. | Self | Backend Tests #4862, exact source head `8f86fe64a572e0488b6ac57e10e19a8e1f02119f`: LWF draft-run rejection subtest 217 passed; 1,061/1,061, 0 failed. |
| GAP-0199 | P2 | **Verified Closed —** Compliance filing creation is serialized by company and period so concurrent `ensureFilings` calls do not create duplicate statutory filing rows. | Self | Backend Tests #4862, exact source head `8f86fe64a572e0488b6ac57e10e19a8e1f02119f`: concurrent `ensureFilings` disposable PostgreSQL subtest passed; 1,061/1,061, 0 failed. |
| GAP-0200 | P2 | **Verified Closed —** ESS Payslips uses the authenticated employee identity and employee-only CTC endpoint; normalized API responses render correctly in the Employee browser journey. | Self | Backend Tests #4862 subtest 400 passed; Frontend Build #1783 passed 12/12 tests, 0 skipped, and production build on exact source head `8f86fe64a572e0488b6ac57e10e19a8e1f02119f`. |
| GAP-0208 | P1 | **Open —** Employee Full & Final calculation/processing does not block settlement when one or more company-owned assets remain actively allocated to the exiting employee. | Self | Current source: `employees.exit.service.js::calculateFnF/processSettlement` reads only returned asset allocations for approved/pending recovery amounts; neither method checks active allocations. Blueprint Section D says all assets must be returned before FnF. |
| GAP-0209 | P2 | **Open —** Asset purchase-price and condition/category inputs are not domain-validated at the service boundary; malformed purchase-price strings are silently truncated by `parseInt`, and negative values can persist. | Self | Current source: `assets.service.js::create/update/allocate`; UI option lists are not server-side validation. No focused regression coverage was found in inspected Asset tests. |

| GAP-0120 | P1 | Verified Closed (source + disposable PostgreSQL CI): fresh bootstrap and upgrade use the same tenant-scoped KYC RLS policy; legacy NULL-tenant rows are platform-admin-only; same Aadhaar hash can coexist across tenants; non-owner/non-BYPASSRLS app-role CRUD/isolation tests pass. | Self | Exact-head commit 104fed94052ac9384acdcd636dc1c093c999b020; Backend Tests run 2096 passed (300/300); Tenant Migration PostgreSQL Integration run 1444 passed; upgrade + fresh-bootstrap KYC behavior tests passed. No production DB/catalog was accessed. |
| GAP-0121 | P1 | **Complete (code changed)** — candidate creation validates the active job posting and its requisition against the authenticated company inside the candidate-create transaction before inserting. | Self | Current branch source reviewed in backend/modules/recruitment/recruitment.service.js; two-company API verification deferred. |
| GAP-0122 | P1 | **Complete (code changed)** — leave apply serializes per-employee reservations with a transaction-held mutex before overlap/balance checks; approval/rejection/cancellation use transactions and conditional pending-state transitions so balance and attendance updates commit atomically. | Self | Current branch source reviewed in backend/modules/leave/leave.service.js; concurrent application/decision and failure-injection verification deferred. |
| GAP-0123 | P2 | **Complete (code changed)** — regularization approval/rejection and overtime approval run in transactions with pending-state compare-and-set; comp-off balance accrual occurs in the same transaction after the one-time attendance claim. | Self | Current branch source reviewed in backend/modules/attendance/attendance.service.js; concurrent replay/rollback verification deferred. |
| GAP-0124 | P1 | **Source fix implemented — Platform Root host no longer fails before Central identity resolution.** Auth resolves the Central principal before checking `tokenVersion`; when a verified Platform Admin request has no home-tenant DB attached, it resolves only the DB belonging to that Central-indexed principal to preserve token revocation. Legacy `tenantId`-only company claims are never used as a Central tenant filter, and the request hostname cannot rebind them. | Self | `backend/shared/middleware/auth.js`; `backend/shared/utils/tenantIdentity.js`; `backend/test/tenant-identity.test.js`. Full auth-middleware and browser verification on a deployed Platform Root host remains pending. |
| GAP-0125 | P1 | **Complete (code changed)** — refresh hashes and atomically claims the presented token under a transaction/advisory lock, rejects previously blacklisted/replayed tokens, and stores the old token hash before issuing its successor; logout also blacklists the presented token. | Self | Current branch source reviewed in backend/modules/auth/auth.routes.js; concurrent replay/revocation-store failure verification deferred. |
| GAP-0126 | P2 | **Complete (code changed)** — password reset conditionally consumes the unused/unexpired token and updates password plus token_version inside the same transaction; only one concurrent claimant can succeed. | Self | Current branch source reviewed in backend/modules/auth/auth.routes.js; concurrent reset replay verification deferred. |
| GAP-0127 | P1 | **Complete (code changed)** — OTP verification runs in a Serializable transaction and deletes the exact matching unexpired OTP row as a conditional one-time consume; failed attempts increment conditionally and expire the code at the attempt limit. | Self | Current branch source reviewed in backend/modules/auth/auth.service.js; concurrent OTP replay verification deferred. |
| GAP-0128 | P1 | **Complete under canonical SMTP transport remediation GAP-0153** — shared transport and test-email transport both use the hardened SMTP options builder with TLS certificate verification enabled. | GAP-0153 | Historical overlapping TLS finding; count once under GAP-0153. |
| GAP-0129 | P2 | **Complete (code changed)** — transporter cache identity includes host, port, secure/TLS mode, user and a one-way password fingerprint; the cache is bounded and is invalidated after SMTP configuration create/update. | Self | Current branch source reviewed in backend/shared/utils/emailService.js and backend/modules/notifications/notification.config.service.js; password-rotation/concurrent-send verification deferred. |
| GAP-0130 | P1 | **Complete under canonical GAP-0092** — Dashboard statistics/activity company isolation, including same-company leave-type validation and birthday filtering, is implemented and covered by the retained two-company PostgreSQL evidence. | GAP-0092 | Historical overlapping Dashboard finding; count only once under GAP-0092. Existing evidence: Backend 706/706 and Tenant Migration PostgreSQL Integration passed at head b90f6d516229e8a9899254d98dbfe437a28c8d07. |
| GAP-0131 | P2 | **Complete (code changed)** — Dashboard API now exports `getRecentActivities` and `getUpcomingBirthdays`, and DashboardPage consumes those methods for the activity and birthday panels. | Self | Current branch source reviewed in frontend/src/services/dashboardApi.js and DashboardPage.jsx; browser data/render verification deferred. |
| GAP-0132 | P1 | **Complete (code changed)** — candidate conversion no longer writes the non-existent `employees.candidate_id` field; candidate/document/onboarding linkage is performed through the candidate and onboarding-draft records inside the conversion transaction. | Self | Current branch source reviewed in backend/modules/recruitment/recruitment.service.js and backend/prisma/schema.prisma; real conversion-flow verification deferred. |
| GAP-0133 | P2 | **Complete (code changed)** — appraisal create/update operations run in transactions and acquire a PostgreSQL advisory lock keyed to the company/cycle/employee/type identity before checking/upserting the appraisal row. | Self | Current branch source reviewed in backend/modules/performance/performance.service.js; concurrent duplicate-submission verification deferred. |
| GAP-0134 | P2 | **Complete (code changed)** — goal create/update operations acquire a transaction-scoped advisory lock for the employee/cycle before summing existing weightage and enforcing the 100% ceiling. | Self | Current branch source reviewed in backend/modules/performance/performance.service.js; concurrent over-allocation verification deferred. |
| GAP-0135 | P2 | **Complete (code changed)** — asset allocation is one transaction with a company/asset advisory lock, active-allocation recheck and conditional asset-state update; return is also transactional with conditional state checks. | Self | Current branch source reviewed in backend/modules/assets/assets.service.js; concurrent allocation/return verification deferred. |
| GAP-0136 | P1 | **Complete (route guard changed; usable-role configuration remains open)** — employee document lists and candidate-onboarding document metadata require the sensitive-data view permission; ordinary employee view permission is not sufficient. Default role seeds/templates and the Roles UI do not expose the required view_sensitive action; see GAP-0177. | Self | Current branch source reviewed in backend/modules/employees/employees.routes.js; restricted-role API verification and usable role assignment deferred. |
| GAP-0137 | P2 | **Complete (route guard changed; usable-role configuration remains open)** — document verification requires dedicated `employees.verify_documents` permission; ordinary document creator access cannot self-assert verification. The Roles UI and default role templates do not expose this action; see GAP-0177. | Self | Current branch source change is recorded in PR #33 Batch 1; authorization regression verification and usable role assignment deferred. |
| GAP-0138 | P1 | **Complete (code changed)** — manual LOP edits recalculate paid days, prorated Basic/HRA/DA/TA/Special, gross, employee/employer PF and ESI, PT, deductions, net salary and company-scoped payroll-run aggregates inside one transaction. | Self | Current branch source reviewed in backend/modules/payroll/payroll.service.js; statutory boundary and rollback tests not run in this cycle. |
| GAP-0139 | P2 | **Complete (code changed)** — payroll publication now persists one delivery row per company/run/payslip, skips duplicate row creation, conditionally claims pending/failed deliveries with a lease token, and never resends rows already marked sent. | Self | Current branch source reviewed in backend/modules/payroll/payroll.service.js; delivery retry/concurrency tests not run in this cycle. External SMTP exactly-once delivery cannot be guaranteed across a process crash after provider acceptance but before sent-state persistence. |
| GAP-0140 | P2 | **Complete (code changed)** — Google Drive retention follows `nextPageToken` until exhausted; OneDrive retention follows every Graph `@odata.nextLink` page, validates the pagination host/protocol, then applies retention deletions. | Self | Current branch source reviewed in backend/shared/utils/backupService.js; provider API pagination/deletion integration verification deferred. |
| GAP-0141 | P1 | **Complete (code changed)** — education, family and previous-employment bulk replacements lock the company-owned parent employee and perform soft-delete plus replacement inserts in one Serializable transaction. | Self | Current branch source reviewed in backend/modules/employees/employees.extended.service.js; failure-injection/concurrency verification deferred. |
| GAP-0142 | P2 | **Complete (code changed)** — bulk UAN update validates the entire batch and all employee/company references before writes, then applies every update inside one transaction; duplicate employee IDs are rejected. | Self | Current branch source reviewed in backend/modules/compliance/compliance.service.js; rollback/failure-injection verification deferred. |
| GAP-0143 | P1 | **Complete (route guard changed; usable-role configuration remains open)** — bank-account create/update/delete require both employees.edit and employees.edit_sensitive; create/update also apply sensitive-payload permission to accountNumber. The Roles UI and default role templates do not expose edit_sensitive; see GAP-0177. | Self | Current branch source reviewed in backend/modules/employees/employees.routes.js; restricted-role mutation verification and usable role assignment deferred. |
| GAP-0144 | P1 | **Complete (code changed)** — bulk Form 16 export requires `employees.export_sensitive` rather than relying on ordinary compliance create permission. | Self | Current branch source change is recorded in PR #33 Batch 1; restricted-role export verification deferred. |
| GAP-0145 | P2 | **Complete (code changed)** — payslip email says the PDF is attached only when a PDF buffer is supplied; otherwise it directs the employee to the HRMS portal and sends no empty attachment. | Self | Current branch source reviewed in backend/shared/utils/emailService.js and payroll publication caller; email rendering/delivery verification deferred. |
| GAP-0146 | P2 | **Complete (code changed)** — centralized email templates escape dynamic text and URL values; custom HTML is escaped by default unless the caller explicitly marks it trusted. | Self | Current branch source reviewed in backend/shared/utils/emailService.js; outbound-email rendering tests not run in this cycle. |
| GAP-0147 | P2 | **Complete (code changed; additional hardening committed).** Shared logger redacts sensitive keys and text patterns across console/file metadata, masks phone-like values and name/address/contact fields, and now fails closed on structured metadata deeper than its traversal limit rather than passing nested objects through unredacted. Employee creation logs use employee code rather than the person's name. | Self | Current branch source changed in `backend/shared/utils/logger.js` and `backend/modules/employees/employees.service.js`; nested error/provider-path redaction tests and deployment log-access/retention review remain deferred. No tests run. |
| GAP-0148 | P1 | **Complete (code changed; UIDAI feature remains disabled)** — both active KYC upload routes check HR authorization before Multer writes a temp file and use finally-based cleanup for success and early-return/error paths. | Self | Current branch source reviewed in backend/modules/automation/automation.routes.js and automation/kyc/kyc.routes.js; UIDAI automation remains fail-closed behind release gate. |
| GAP-0149 | P1 | **Complete (code changed)** — both upload handlers enforce archive/entry/expanded-size/ratio bounds; the OTP worker now uses a shared ZIP reader that checks compressed size before archive parsing, entry count, aggregate expansion, exactly one XML member, per-member size and compression ratio before decompression. | Self | Current branch source changed in backend/modules/automation/kyc/kyc.worker.js and new backend/modules/automation/kyc/kycZipSafety.js; existing upload guards reviewed in both route files. Worker remains disabled by UIDAI release gate; tests/ZIP fixture verification deferred. |
| GAP-0150 | P1 | **Partially implemented** — GST router now requires authentication, company context and compliance entitlement; lookup/status are rate-limited and task/session stores are TTL-pruned/capped. Residual: status is company-scoped but not creator-scoped; task/session state and limiters are process-local; scrape cancellation is not implemented by the UI action. | Self | Batch 213 current source audit at `fca2a7d11bdba28b1a3b4ba4ebf0581f569a3f4c`; see Batch 213 for route/service evidence and remaining acceptance. |
| GAP-0151 | P1 | **Partially hardened; remains Open / release-blocked** — both KYC save-after-review routes require a server-created UIDAI verification attestation and persist only attested data; client-supplied parsed KYC data/hash/contact values are not trusted. | Self | Fail-closed middleware is committed, but no XML signature verifier is wired. UIDAI's official Offline e-KYC page lists `uidai_offline_publickey_2026.cer` (certificate validity shown through 03 Feb 2029) and specifies signed XML verification. Remaining: implement the verifier against the exact Offline e-KYC XML signature profile; pin/configure the official certificate; bind the reviewed payload to a server-issued one-time attestation; add consent/retention/revocation controls; keep UIDAI portal automation disabled. Certificate is a public trust anchor, not a secret; deployment configuration still requires the file at a controlled path. No tests/CI/runtime verification run. |
| GAP-0152 | P2 | **Complete (code changed)** — automation index mounts the canonical root automation router only; the duplicate nested KYC router is deliberately not mounted, preventing duplicate effective endpoints and handler shadowing. | Self | Current branch source reviewed in backend/modules/automation/index.js; UIDAI automation remains disabled behind the release gate. |
| GAP-0153 | P1 | **Complete (code changed)** — SMTP transport validates host/port against operator policy, applies connection/greeting/socket timeouts, resolves and rejects private/reserved destinations by default, and enforces TLS certificate verification; private-network SMTP is an explicit operator-controlled exception for customer-managed deployments. | Self | Current branch source changed in PR #33; test coverage exists but was not run; deployment DNS/egress behavior remains deferred. |
| GAP-0154 | P2 | **Complete under GAP-0089** — the narrower KYC task-cancellation re-discovery is covered by HR-gated company-scoped conditional cancellation with affected-row checks. | GAP-0089 | Historical duplicate/subset; count only once under GAP-0089. |

## Counts and limits

- Historical IDs represented in the current master table: **200 / 200** (GAP-0001–GAP-0200).
- Canonical tracking rows: **182**. Historical alias/duplicate/residual references: **18**; these remain for traceability and must not be counted as separate implementation work.
- Current unresolved canonical worklist: **37 distinct GAPs** — **18 Open + 8 Partial + 11 Fixed/Implemented but awaiting verification or acceptance evidence**. These are distinct IDs; do not count source-fixed items as verified closed.
- Source corrections recorded in this work cycle: GAP-0071, GAP-0112, GAP-0165, GAP-0167, GAP-0168, GAP-0172, GAP-0173, GAP-0182, GAP-0183, GAP-0200, plus partial source hardening for GAP-0042 and GAP-0046. These are Fixed/Partially addressed in source — awaiting exact-head CI and applicable browser/integration acceptance, not Verified Closed.
- Independent work classification: **19** workstreams can proceed through source/test work without a new product decision; **18** require owner decision, schema/migration/deployment approval, provider/infrastructure access or independent operational evidence. GAP-0006 (restore proof), GAP-0004 (paid promotion), GAP-0151 (UIDAI trust anchor), GAP-0160 (DNS/SSL provider), GAP-0170 (holiday source/calendar policy) and GAP-0193 (F&F asset-recovery accounting semantics) are among the owner-dependent items.
- The 88-model inventory remains **71 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED**. This is a separate model-verification ledger, not a count of the 200 historical GAP IDs.
- Do not treat a source change, aggregate CI pass or model-inventory parity as release acceptance. Only mark a GAP Verified Closed when its own acceptance evidence is present.

## Next minimum actions

1. Finish the remaining self-contained source/test workstreams on the existing PR #34 branch, especially the 88-model/relation audit, integration/browser journeys and test skip/coverage reconciliation.
2. Let automatic Backend, Frontend and disposable PostgreSQL workflows complete; inspect exact-head failures and fix source or fixtures without suppressing tests.
3. Keep the 18 owner/operations-dependent workstreams open until the required product decision, infrastructure access, schema/deployment approval or independent evidence exists.
4. Reconcile this register and the 88-model verification ledger after each batch; do not create duplicate findings or close aliases independently.
5. Do not merge PR #34 until required CI is green, all release blockers are resolved or explicitly accepted, and the owner approves the merge.

**Safety:** Source/test/documentation changes were made only on the existing PR #34 branch. No production/customer database operation, schema change, migration, deployment, external provider configuration, live payment, destructive action, manual workflow dispatch or PR merge was performed.


## Primary module ownership map — reconciled (2026-12-24)

Ownership means the accountable product/technical module, not an individual assignee. Classification uses the original risk-register stream labels and exact phase finding descriptions where available. Some findings are deliberately assigned to cross-cutting workstreams because their acceptance spans multiple modules; these are explicit ownership classifications, not unassigned records. Duplicate and superseded IDs retain their historical area for traceability; remediation stays with the canonical ID.

| Historical ID | Primary module owner | Evidence basis |
|---|---|---|
| GAP-0001 | Authentication / Authorization | Exact phase finding description |
| GAP-0002 | Platform Architecture / Database | Inherited stream/register summary |
| GAP-0003 | Platform Architecture / Database | Inherited stream/register summary |
| GAP-0004 | Authentication / Authorization | Inherited stream/register summary |
| GAP-0005 | Platform / Onboarding | Inherited stream/register summary |
| GAP-0006 | Backup / Restore | Inherited stream/register summary |
| GAP-0007 | Cross-cutting workstream / Core HR end-to-end journey | Inherited stream/register summary |
| GAP-0008 | Billing | Inherited stream/register summary |
| GAP-0009 | Cross-cutting workstream / RBAC and object ownership | Inherited stream/register summary |
| GAP-0010 | Import / Export | Inherited stream/register summary |
| GAP-0011 | File Storage / Security | Inherited stream/register summary |
| GAP-0012 | Cross-cutting workstream / Frontend E2E and UX acceptance | Inherited stream/register summary |
| GAP-0013 | Cross-cutting workstream / Platform operations and release readiness | Inherited stream/register summary |
| GAP-0014 | Cross-cutting workstream / Product completeness and module coverage | Inherited stream/register summary |
| GAP-0015 | Frontend / HR route-to-API integration | Inherited stream/register summary |
| GAP-0016 | Frontend / API Integration | Inherited stream/register summary |
| GAP-0017 | Frontend / API Integration | Inherited stream/register summary |
| GAP-0018 | Attendance / authorization | Inherited stream/register summary |
| GAP-0019 | Cross-cutting workstream / CI, integration and test coverage | Inherited stream/register summary |
| GAP-0020 | Notifications | Exact phase finding description |
| GAP-0021 | Billing | Exact phase finding description |
| GAP-0022 | Leave / authorization | Inherited stream/register summary |
| GAP-0023 | Leave | Inherited stream/register summary |
| GAP-0024 | Recruitment / ownership | Inherited stream/register summary |
| GAP-0025 | Performance | Inherited stream/register summary |
| GAP-0026 | Training / ownership | Inherited stream/register summary |
| GAP-0027 | Assets | Inherited stream/register summary |
| GAP-0028 | Expenses | Inherited stream/register summary |
| GAP-0029 | Payroll / Compliance | Inherited stream/register summary |
| GAP-0030 | Tenant RLS / architecture (superseded) | Inherited stream/register summary |
| GAP-0031 | CI / PostgreSQL integration | Inherited stream/register summary |
| GAP-0032 | Onboarding / API integration | Inherited stream/register summary |
| GAP-0033 | Company documents / onboarding (superseded at source) | Inherited stream/register summary |
| GAP-0034 | Notifications | Inherited stream/register summary |
| GAP-0035 | Backup / Restore | Inherited stream/register summary |
| GAP-0036 | Employees | Inherited stream/register summary |
| GAP-0037 | Employees | Inherited stream/register summary |
| GAP-0038 | Import / Export / XLSX | Inherited stream/register summary |
| GAP-0039 | Employees | Inherited stream/register summary |
| GAP-0040 | Attendance | Inherited stream/register summary |
| GAP-0041 | PostgreSQL migrations (duplicate of GAP-0003) | Exact phase finding description |
| GAP-0042 | Tenant storage / outbound network security | Exact phase finding description |
| GAP-0043 | Settings / legacy DB-config retirement | Exact phase finding description |
| GAP-0044 | Settings / credential exposure | Exact phase finding description |
| GAP-0045 | Settings / legacy storage configuration | Exact phase finding description |
| GAP-0046 | Employees / organization-reference ownership | Exact phase finding description |
| GAP-0047 | Central KYC / RLS | Exact phase finding description |
| GAP-0048 | Platform Architecture / Database | Exact phase finding description |
| GAP-0049 | PostgreSQL schema / index integrity | Exact phase finding description |
| GAP-0050 | Backup / Restore | Exact phase finding description |
| GAP-0051 | Platform Architecture / Database | Exact phase finding description |
| GAP-0052 | Backup / restore (scope expansion) | Exact phase finding description |
| GAP-0053 | Backup encryption (duplicate of GAP-0035) | Exact phase finding description |
| GAP-0054 | Notifications configuration (duplicate of GAP-0034) | Exact phase finding description |
| GAP-0055 | Employees / address API contract | Exact phase finding description |
| GAP-0056 | Expenses / upload API contract | Exact phase finding description |
| GAP-0057 | Employees / photo API contract | Exact phase finding description |
| GAP-0058 | Billing | Exact phase finding description |
| GAP-0059 | Onboarding (residual of GAP-0032) | Exact phase finding description |
| GAP-0060 | Frontend / API response contract | Exact phase finding description |
| GAP-0061 | Automation / durable queue | Exact phase finding description |
| GAP-0062 | Platform Operations / environment configuration | Exact phase finding description |
| GAP-0063 | File Storage / Security | Exact phase finding description |
| GAP-0064 | Security / encryption key management | Exact phase finding description |
| GAP-0065 | Authentication / password reset workspace | Exact phase finding description |
| GAP-0066 | Billing | Exact phase finding description |
| GAP-0067 | Authentication / Authorization | Exact phase finding description |
| GAP-0068 | Authentication / Authorization | Exact phase finding description |
| GAP-0069 | Authentication / password reset resolver | Exact phase finding description |
| GAP-0070 | Attendance | Exact phase finding description |
| GAP-0071 | Attendance | Exact phase finding description |
| GAP-0072 | Attendance | Exact phase finding description |
| GAP-0073 | Attendance / shift setup authorization | Exact phase finding description |
| GAP-0074 | Backup / Restore | Exact phase finding description |
| GAP-0075 | Backup / Restore | Exact phase finding description |
| GAP-0076 | Backup / scheduler lifecycle | Exact phase finding description |
| GAP-0077 | Backup / Restore | Exact phase finding description |
| GAP-0078 | Backup / Restore | Exact phase finding description |
| GAP-0079 | Billing / plan employee-cap policy | Inherited stream/register summary |
| GAP-0080 | Billing / trial entitlements | Inherited stream/register summary |
| GAP-0081 | Payroll / Compliance | Exact phase finding description |
| GAP-0082 | Employees / nested record ownership | Exact phase finding description |
| GAP-0083 | Expenses | Exact phase finding description |
| GAP-0084 | Assets | Exact phase finding description |
| GAP-0085 | Notifications | Exact phase finding description |
| GAP-0086 | Payroll / Compliance | Exact phase finding description |
| GAP-0087 | Settings / authorization | Exact phase finding description |
| GAP-0088 | Automation / KYC task confidentiality | Exact phase finding description |
| GAP-0089 | Automation / KYC task lifecycle and cancellation authorization | Phase 42 and later source-audit descriptions; Phase 138 GAP-0154 duplicate adjudication |
| GAP-0090 | Central KYC / contact verification | Exact phase finding description |
| GAP-0091 | KYC / Automation | Exact phase finding description |
| GAP-0092 | Dashboard / company data isolation | Exact phase finding description |
| GAP-0093 | Notifications | Exact phase finding description |
| GAP-0094 | Attendance / Leave shift integrity | Exact phase finding description |
| GAP-0095 | Platform Admin / privilege boundary | Exact phase finding description |
| GAP-0096 | Employees / export authorization | Exact phase finding description |
| GAP-0097 | Employees / CSV export (duplicate of GAP-0039) | Exact phase finding description |
| GAP-0098 | Notifications | Exact phase finding description |
| GAP-0099 | Platform / Onboarding | Exact phase finding description |
| GAP-0100 | Billing / subscription tenant authorization | Exact phase finding description |
| GAP-0101 | Billing | Exact phase finding description |
| GAP-0102 | Tenant migration inventory / relational integrity | Exact phase finding description |
| GAP-0103 | Notifications | Exact phase finding description |
| GAP-0104 | Recruitment | Exact phase finding description |
| GAP-0105 | Training | Exact phase finding description |
| GAP-0106 | Payroll / Compliance | Exact phase finding description |
| GAP-0107 | Payroll / Compliance | Exact phase finding description |
| GAP-0108 | Audit Logs / company isolation | Exact phase finding description |
| GAP-0109 | Central KYC / identity (duplicate of GAP-0091) | Inherited stream/register summary |
| GAP-0110 | Billing / event attribution | Inherited stream/register summary |
| GAP-0111 | Platform Architecture / migration actor identity | Inherited stream/register summary |
| GAP-0112 | Attendance | Inherited stream/register summary |
| GAP-0113 | KYC Automation / worker datasource propagation | Inherited stream/register summary |
| GAP-0114 | Recruitment | Inherited stream/register summary |
| GAP-0115 | Platform Architecture / Database | Inherited stream/register summary |
| GAP-0116 | Tenant middleware / Prisma client lifecycle | Inherited stream/register summary |
| GAP-0117 | Employees / nested ownership (duplicate of GAP-0082) | Inherited stream/register summary |
| GAP-0118 | Onboarding / employee reference integrity | Inherited stream/register summary |
| GAP-0119 | Tenant migration inventory / count accuracy | Inherited stream/register summary |
| GAP-0120 | Central KYC / RLS policy parity | Inherited stream/register summary |
| GAP-0121 | Recruitment | Inherited stream/register summary |
| GAP-0122 | Attendance | Inherited stream/register summary |
| GAP-0123 | Attendance | Inherited stream/register summary |
| GAP-0124 | Platform Admin / Central identity binding | Inherited stream/register summary |
| GAP-0125 | Authentication / refresh token lifecycle | Inherited stream/register summary |
| GAP-0126 | Authentication / reset token lifecycle | Inherited stream/register summary |
| GAP-0127 | Authentication / Authorization | Inherited stream/register summary |
| GAP-0128 | Notifications | Inherited stream/register summary |
| GAP-0129 | Notifications | Inherited stream/register summary |
| GAP-0130 | Dashboard / Reports | Phase 144 source + PostgreSQL proof — stats query scopes all employee/attendance/leave/requisition data by authenticated company; leave counts also verify leave_type.company_id to exclude corrupt cross-company references; birthdays filter company, active status and deleted_at |
| GAP-0131 | Dashboard / Reports | Inherited stream/register summary |
| GAP-0132 | Recruitment / employee conversion | Inherited stream/register summary |
| GAP-0133 | Performance | Inherited stream/register summary |
| GAP-0134 | Performance / goal concurrency | Inherited stream/register summary |
| GAP-0135 | Assets | Inherited stream/register summary |
| GAP-0136 | Employees / sensitive document access | Inherited stream/register summary |
| GAP-0137 | Employees / document verification | Inherited stream/register summary |
| GAP-0138 | Payroll / Compliance | Inherited stream/register summary |
| GAP-0139 | Payroll / Compliance | Inherited stream/register summary |
| GAP-0140 | Backup / Restore | Inherited stream/register summary |
| GAP-0141 | Employees | Inherited stream/register summary |
| GAP-0142 | Compliance / PF-UAN batch integrity | Exact phase finding description |
| GAP-0143 | Employees / sensitive bank writes | Inherited stream/register summary |
| GAP-0144 | Compliance / Form 16 sensitive export | Inherited stream/register summary |
| GAP-0145 | Payroll / Compliance | Inherited stream/register summary |
| GAP-0146 | Notifications / email HTML escaping | Inherited stream/register summary |
| GAP-0147 | Platform Operations / PII log redaction | Inherited stream/register summary |
| GAP-0148 | KYC / Automation | Inherited stream/register summary |
| GAP-0149 | KYC / Automation | Inherited stream/register summary |
| GAP-0150 | GST Automation / public route abuse | Inherited stream/register summary |

| GAP-0151 | KYC / Aadhaar authenticity | Phase 136 source review |
| GAP-0152 | Automation / KYC route ownership | Phase 136 source review |
| GAP-0153 | Notifications / SMTP outbound network security | Phase 137 source review |
| GAP-0154 | Automation / KYC task cancellation authorization (historical alias of GAP-0089) | Phase 138 source review; duplicate/subset adjudicated |
| GAP-0155 | Employees / FnF settlement employee-reference ownership | **Complete (code changed)** — active employee-exit/FnF routes pass authenticated company context; service resolves the company-owned employee and exit, matches settlement `employee_id` to the scoped exit, and scopes salary/leave-type references. Verification deferred. |
| GAP-0156 | Leave / leave-type ownership on applications and balances | **Complete (code changed)** — application, approval/rejection/cancellation, balance reads, leave-type CRUD and balance upserts enforce company ownership for both employee and leave type; accrual holds scoped parent-row locks before upsert. Verification deferred. |
| GAP-0157 | Payroll / scalar bonus and leave-encashment ownership | **Complete (code changed)** — payroll processing and deletion preflight bonus/encashment employee and leave-type ownership before reading sensitive amounts or mutating; add/remove bonus paths bind employee to company; regression fixtures cover corrupt cross-company references. Verification deferred. |
| GAP-0158 | Platform Admin / plan catalogue UI and metrics | Source-confirmed Platform Admin catalog/active-count contract mismatch |
| GAP-0159 | Platform Admin / pricing configuration validation | Source-confirmed server-side module-pricing/discount validation gap |
| GAP-0160 | Platform Admin / custom-domain lifecycle | Source-confirmed missing DNS ownership and SSL readiness lifecycle |
| GAP-0161 | Platform Admin / plan catalogue UI contract | Plan card fields aligned with the live plan catalogue response |


## Phase 138 duplicate adjudication — GAP-0154 → GAP-0089

Phase 138 allocated GAP-0154 for the KYC task cancellation handler's ID-only update. The older GAP-0089 already records the same mounted Automation cancellation endpoint defect: update by task ID without company or actor predicate. Phase 138's scope is a narrower re-discovery, not an independent root cause. Preserve GAP-0154 for traceability, set its canonical disposition to GAP-0089, and maintain one remediation task under GAP-0089. GAP-0089 remains P1 because the older record also covers related CAPTCHA/OTP/confirmation task-input write paths that must be checked for company-scoped conditional writes. GAP-0154 retains its historical P2 observation but must not be counted as another open defect.


## Ownership reconciliation result

The previous handoff's count of 10 provisional owners was not supported by the actual table. The owner map contains six deliberately cross-cutting workstreams (GAP-0007, GAP-0009, GAP-0012, GAP-0013, GAP-0014 and GAP-0019); these are now explicitly named cross-cutting workstreams, not unresolved or unassigned ownership. GAP-0089's former “phase source lookup required” label is resolved to Automation / KYC task lifecycle and cancellation authorization from Phase 42 and later register evidence. All 161 historical IDs now have an accountable primary module/workstream classification; individual staffing is outside this ownership map.


## 2026-12-19 — Coverage extension and count limitation

- The master table now includes GAP-0155, GAP-0156 and GAP-0157 in addition to the original GAP-0001–GAP-0154 set: **157 historical IDs** are represented.
- The explicit disposition crosswalk and **143 canonical finding/workstream groups** were calculated for the original 154 IDs only. GAP-0155–GAP-0157 are now individually source-adjudicated as three additional distinct remediation scopes; the earlier 143 count remains historical and should not be presented as a refreshed 157-ID total without a complete crosswalk.
- Current closure evidence is maintained in HRMS_Blueprint/42_MODULE_CLOSURE_LEDGER.md; this document's historical reconciliation count of zero closures means this draft itself performed no new closure verification. It does not override later exact-head closure entries.
- Current total Open / Fixed-awaiting-verification / Verified Closed / Superseded counts remain **not authoritative** until a single status row per ID is reconciled against the latest register, ledger, source commits and exact-head CI. Do not derive a pending count by subtracting historical aliases or stale status snapshots.

## User-approved completion-status rule — 2026-12-21

The user has clarified the project's status semantics:

- A GAP is **Complete** when the required source-code correction has been implemented for the stated problem (for example data exposure, database connection failure, or frontend/backend contract mismatch).
- **Verification is a separate later activity.** If tests, runtime checks, CI or fresh output have not yet been reviewed, record `Verification: Pending/Deferred`; do not downgrade the implementation status from Complete.
- A GAP remains **Open / Blocked** when code has not yet been changed, or when the remaining work is a genuine architecture, product-policy or infrastructure decision.
- Do not require the word `Verified` for the user's requested implementation-completion count.
- Count one canonical remediation once; do not count duplicate/historical alias IDs as additional completed or remaining independent GAPs.
- For every new code correction, update this same rolling ledger with the GAP ID, changed files, concise code change and separate verification note. Do not create repetitive analysis documents.

## 2026-12-21 — Rolling code-change and verification ledger

This is the rolling status section for implementation work on the current working branch. Update this section in this same document whenever a GAP receives a code change; do not create a separate duplicate progress document.

### Inventory and counting rules

- **Historical GAP IDs:** 161 (GAP-0001–GAP-0161).
- **Canonical active-workstream count:** 143 was reconciled only for GAP-0001–GAP-0154. GAP-0155–GAP-0161 have now been individually source-adjudicated as seven additional scopes; the full 160-ID crosswalk and authoritative all-time total still require reconciliation against the historic closure ledger.
- Historical IDs include duplicates, consolidated findings, residual scope and superseded records. They must not be added as if each were an independent defect.
- **Historical PR #33 code batch:** 5 GAPs across 9 unique files; PR #33 is merged and is not the active target.
- **Current PR #34:** owner-approved consolidated audit and Platform Admin remediation scope. Application source fixes and directly related regression-test changes are authorized; no production database, deployment, payment or customer-data operation is authorized.
- A source item that was already implemented before this batch is not counted as a new code change. A document-only update is never counted as a code fix.

### Historical PR #33 — code changes (merged; retained for audit history)

Working branch: `fix/gap-batch-0094-0112-2026-12-21`  
PR: https://github.com/Krinki-dev/HRMS/pull/33  
Base: `main`  
`main` was not modified.

| GAP ID | Code-change status | Change made | Files changed | Verification |
|---|---|---|---|---|
| GAP-0034 | **Complete (code changed)** | Aligned frontend notification-settings API paths with the backend's mounted `/config/notifications/notifications` routes. | `frontend/src/services/adminApi.js` | Not run; pending focused API contract verification. |
| GAP-0060 | **Complete (code changed)** | Removed duplicate response-envelope unwrapping in onboarding plan catalog/calculation, company-document listing and tenant-registration success handling. | `frontend/src/pages/onboarding/PlanSelectionStep.jsx`; `frontend/src/pages/onboarding/CompanyDocumentsStep.jsx`; `frontend/src/pages/auth/CompanyRegisterPage.jsx` | Not run; pending focused frontend/API contract verification. |
| GAP-0137 | **Complete (code changed)** | Document verification now requires the dedicated `employees.verify_documents` permission instead of relying on the document creator's ability to self-assert verification. | `backend/modules/employees/employees.routes.js` | Not run; pending authorization regression verification. |
| GAP-0144 | **Complete (code changed)** | Bulk Form 16 export now requires `employees.export_sensitive`. | `backend/modules/compliance/compliance.routes.js` | Not run; pending restricted-role/export authorization verification. |
| GAP-0153 | **Complete (code changed)** | Hardened SMTP transport with host/port validation, operator-controlled `SMTP_ALLOWED_PORTS`, connection/greeting/socket timeouts, DNS resolution checks against private/reserved destinations, and TLS certificate verification. Private-network SMTP remains an explicit operator setting for client-owned/on-prem deployments. Added focused test coverage and documented the setting. | `backend/modules/platform/smtpTransportOptions.js`; `backend/test/platform-smtp-transport.test.js`; `backend/.env.example` | Test added but not executed; DNS/egress and deployment configuration behavior remain to be verified. |

**Total for this batch:** 5 GAPs implementation-complete by code change; 9 unique files touched. Verification is Pending/Deferred and will be handled separately later. The test file added for GAP-0153 is coverage, not a test result.

### Batch 2 — source-confirmed implementations already present on the working branch

These six historical GAPs are now classified **Complete (code changed)** under the user's implementation-based rule. The relevant corrections already exist in the current branch, so this batch required no duplicate source edits. Verification remains separate and deferred.

| GAP ID | Implementation evidence | Files reviewed | Verification |
|---|---|---|---|
| GAP-0055 | Added list-all address route alongside the per-type route, matching the frontend API contract. | `backend/modules/employees/employees.routes.js`; `frontend/src/services/employeeApi.js` | Deferred. |
| GAP-0056 | Corrected receipt upload URL and multipart field to the mounted backend contract. | `frontend/src/services/moduleApis.js`; `backend/modules/expenses/expenses.routes.js` | Deferred; no active page-level upload UI caller was identified in the earlier audit. |
| GAP-0057 | Corrected photo upload HTTP method to PUT and retained the matching multipart field. | `frontend/src/services/employeeApi.js`; `backend/modules/employees/employees.routes.js` | Deferred; authenticated multipart E2E remains separate. |
| GAP-0155 | FnF flow binds employee and exit to authenticated company; settlement lookup/write matches employee ID to scoped exit; salary and leave types are company-filtered. | `backend/modules/employees/employees.exit.service.js`; `backend/modules/employees/employees.routes.js` | Deferred. |
| GAP-0156 | Leave applications, decisions, balance reads/upserts, leave-type operations and accrual validate both company-owned employee and leave type. | `backend/modules/leave/leave.service.js` | Deferred. |
| GAP-0157 | Payroll preflights bonus and encashment employee/leave-type ownership before sensitive reads or mutations; bonus create/delete paths validate company ownership. | `backend/modules/payroll/payroll.service.js`; `backend/test/payroll-integration.test.js` | Deferred; regression tests not run in this work cycle. |

**Batch 2 disposition:** 7 additional GAPs implementation-complete from existing source; 0 duplicate source edits. These are not added to PR #33's five newly changed GAP count. The cumulative implementation-complete work tracked in Batches 1–6 is now **94 unique canonical GAP IDs**; repeat work on GAP-0060 and historical residual aliases GAP-0059/GAP-0097 are not double-counted. This is a rolling implementation subtotal, not the final all-history closure count.

### Batch 3 — onboarding/payroll API contract

| GAP ID | Implementation status | Change present on current branch | Files reviewed | Verification |
|---|---|---|---|---|
| GAP-0032 | **Complete (code changed)** | Onboarding progress/resume/save-step/complete routes are mounted, and payroll setup now posts selected components to the existing salary-structure API. | `backend/modules/platform/brand.routes.js`; `frontend/src/pages/onboarding/OnboardingWizard.jsx`; `backend/modules/payroll/payroll.routes.js`; `frontend/test/onboarding-payroll-contract.test.js` | Test exists but was not run; authenticated tenant onboarding flow deferred. |
| GAP-0059 | **Resolved under GAP-0032 (residual)** | Historical alias/residual for the missing salary-components route; current frontend no longer calls that path. | Same files as GAP-0032. | Count only once under GAP-0032. |

### Batch 4 — legacy HR routes and normalized API response handling

| GAP ID | Code-change status | Change made | Files changed/reviewed | Verification |
|---|---|---|---|---|
| GAP-0015 | **Complete (code changed)** | Aligned all five legacy tenant HR pages to the mounted module API namespaces; removed the obsolete /hr/* client contract. | frontend/src/pages/hr/HRDashboard.jsx; HREmployees.jsx; HRAttendance.jsx; HRLeaves.jsx; HRPayroll.jsx; backend/server.js reviewed | Not run; authenticated tenant HR workflow deferred. |
| GAP-0016 | **Complete (code changed)** | Tenant route tree now includes /leave alias matching sidebar/dashboard links, while retaining /leaves. | frontend/src/App.jsx; frontend/src/components/hr/HRLayout.jsx reviewed | Not run; direct deep-link/refresh deferred. |
| GAP-0017 | **Complete (code changed)** | ESS children now use relative route segments beneath /ess. | frontend/src/App.jsx | Not run; React Router/browser navigation deferred. |
| GAP-0060 | **Complete (code changed)** | Removed duplicate .data.data unwrapping in legacy HR dashboard, employee, attendance, leave and payroll-create consumers; preserved nested domain payload access where the endpoint itself returns a { data, cursor, ... } result object. | frontend/src/pages/hr/HRDashboard.jsx; HREmployees.jsx; HRAttendance.jsx; HRLeaves.jsx; HRPayroll.jsx | Not run; response-shape/browser verification deferred. |

**Batch 4 source changes:** 5 files updated. Commit sequence: 5e0a509, c0425f5, 90f6277, bc68b5c, a53639d. Verification remains deferred by user instruction.

### Batch 5 — Expenses receipt security controls

| GAP ID | Code-change status | Change present on current branch | Files reviewed | Verification / residual |
|---|---|---|---|---|
| GAP-0028 | **Complete (code changed)** | Upload is permission-gated and bounded; content signatures are checked; ClamAV is fail-closed; company-prefixed UUID object keys are validated before claim attachment; receipt reads verify claim/item/company ownership and use short-lived presigned URLs. | backend/modules/expenses/expenses.routes.js; expenses.controller.js; expenses.service.js; expenseReceiptValidation.js; backend/test/expenses-receipt-upload.test.js | Tests not run in this work cycle. Real MinIO/ClamAV and browser multipart lifecycle remain verification tasks; orphan cleanup/retention is residual operations work, not a reason to downgrade the implemented controls. |

### Batch 6 — CSV injection, export authorization and Expenses approval ownership

| GAP ID | Code-change status | Change present on current branch | Files reviewed | Verification |
|---|---|---|---|---|
| GAP-0039 | **Complete (code changed)** | Shared CSV encoder neutralizes formula-leading and control-prefixed values, then applies normal CSV quoting/quote escaping. | backend/shared/utils/csvSafety.js; backend/modules/employees/employees.controller.js; backend/test/csv-safety.test.js | Regression tests exist but were not run in this cycle. |
| GAP-0096 | **Complete (code changed)** | Employee CSV export is guarded by employees.export and employees.view_sensitive. | backend/modules/employees/employees.routes.js | Not run; restricted-role export verification deferred. |
| GAP-0083 | **Complete (code changed)** | Expense approval validates all submitted item IDs belong to the target claim, rejects duplicates, scopes each write by claim_id and performs writes/state transition in one transaction. | backend/modules/expenses/expenses.service.js; backend/test/expenses-company-ownership.integration.test.js | Existing exact-head CI evidence retained (881/881; 0 skipped) at the recorded historical code head. |
| GAP-0084 | **Complete (code changed)** | Asset creation rejects branch IDs that do not belong to the authenticated company or are inactive/deleted. | backend/modules/assets/assets.service.js; backend/test/assets-company-ownership.integration.test.js | Existing exact-head CI evidence retained (881/881; 0 skipped; Tenant Migration PostgreSQL Integration passed). |

### Batch 7 — Dashboard, subscription admin, audit isolation, OTT and audit-writer schema alignment

The following five historical GAPs are implementation-complete from current branch source. These corrections were already present in the working branch; no duplicate source edits were made in this batch.

| GAP ID | Code-change status | Current implementation evidence | Files reviewed | Verification / residual |
|---|---|---|---|---|
| GAP-0092 | **Complete (code changed)** | Dashboard counts and activity reads include authenticated company predicates; related leave-type, user and employee records are company-bound too. | `backend/modules/dashboard/dashboard.routes.js` | Two-company runtime/API verification deferred. |
| GAP-0100 | **Complete (code changed)** | Cross-tenant subscription pricing/invoice routes require Central-derived platform-admin authorization; verified admin reads use Platform Admin RLS and tenant self-service uses resolved tenant context. | `backend/modules/platform/subscription.routes.js`; `subscription.controller.js`; shared `platformAdmin` middleware | Role matrix and Central RLS runtime verification deferred. |
| GAP-0108 | **Complete (code changed)** | Audit list/count query helper starts with unconditional `company_id`; export/detail and actor hydration remain company-scoped. | `backend/modules/audit/auditQuery.js`; `audit.routes.js` | Two-company API verification deferred. |
| GAP-0111 | **Complete (code changed; risky feature disabled)** | OTT create/exchange endpoints both return HTTP 410; unsafe process-local token exchange and caller-supplied access-token fallback are disabled. | `backend/modules/auth/auth.routes.js` | Re-enable only after shared atomic token storage plus verified Central membership and destination-host binding. Cross-tenant switch UX remains intentionally unavailable. |
| GAP-0112 | **Complete (code changed)** | Attendance and Leave audit writes use schema-supported `new_values`; write failures are surfaced in the result/logged instead of silently swallowed. | `backend/modules/attendance/attendance.service.js`; `backend/modules/leave/leave.service.js`; `backend/prisma/schema.prisma` | Database persistence verification deferred. |

**Batch 7 disposition:** 5 additional unique canonical GAPs are implementation-complete from current source; 0 duplicate source edits. GAP-0111 is a security mitigation by disabling the vulnerable feature, not a claim that cross-tenant switching is functionally complete.

### Batch 8 — Branch-link authorization, billing event attribution and migration SQL syntax

| GAP ID | Code-change status | Current implementation evidence | Files reviewed | Verification / residual |
|---|---|---|---|---|
| GAP-0099 | **Complete (code changed)** | Branch-link route requires auth, company context and settings.edit; target tenant must equal authenticated Central tenant; route is rate-limited and writes a company/actor audit record. | backend/modules/platform/platform.routes.js | Authenticated two-tenant abuse tests deferred. |
| GAP-0110 | **Complete (code changed)** | Invalid-signature logger accepts/forwards tenantId; both invoice and subscription verification call sites pass the resolved tenant. | backend/shared/services/billingLogger.js; backend/modules/platform/payment.controller.js | Central RLS attribution verification deferred. |
| GAP-0115 | **Complete (code changed)** | Dedicated tenant-migration-jobs SQL and fresh-install Central SQL both use valid matching $ function-body delimiters. | backend/db-migrations/20261125_tenant_migration_jobs.sql; backend/prisma/central_schema.sql | No SQL was executed. Parser/clean-install/upgrade verification deferred. |

**Batch 8 disposition:** 3 additional unique canonical GAPs are implementation-complete from current source; no duplicate source edits. SQL syntax correction is recorded as code-complete, not migration-executed or database-verified.

### Batch 9 — Subscription month-end, Payroll atomicity/encashment linkage and Recruitment controller context

| GAP ID | Code-change status | Current implementation evidence | Files reviewed | Verification / residual |
|---|---|---|---|---|
| GAP-0101 | **Complete (code changed)** | Initial paid subscription activation uses the shared UTC calendar-month helper with month-end clamping. | backend/modules/platform/payment.controller.js; billingRenewal.js; backend/test/billing-renewal.test.js | Existing month-end tests not run in this cycle. |
| GAP-0106 | **Complete (code changed)** | Payroll run processing uses a conditional state claim and one transaction for payslip replacement, encashment linkage, totals and final status, with bounded retry. | backend/modules/payroll/payroll.service.js | Failure-injection and concurrency verification deferred. |
| GAP-0107 | **Complete (code changed)** | Payroll validates company ownership for consumed leave encashments and persists payslip_id; reprocessing restores previously linked encashments transactionally. | backend/modules/payroll/payroll.service.js | Database reconciliation verification deferred. |
| GAP-0114 | **Complete (code changed)** | Recruitment interview/offer controllers pass request-scoped db and authenticated company context in the service contract's declared order. | backend/modules/recruitment/recruitment.controller.js; PR #24 service ownership test evidence | Dedicated controller/service argument-contract test deferred. |

**Batch 9 disposition:** 4 additional unique canonical GAPs are implementation-complete from current source; no duplicate source edits.

### Batch 10 — Employee sensitive data, outbound email HTML and KYC/GST automation safeguards

| GAP ID | Code-change status | Current implementation evidence | Files changed/reviewed | Verification / residual |
|---|---|---|---|---|
| GAP-0136 | **Complete (code changed)** | Employee document and candidate-onboarding document metadata reads require employees.view_sensitive. | `backend/modules/employees/employees.routes.js` | Restricted-role API verification deferred. |
| GAP-0143 | **Complete (code changed)** | Bank create/update/delete require employees.edit plus employees.edit_sensitive; create/update also enforce sensitive-payload permission for accountNumber. | `backend/modules/employees/employees.routes.js` | Restricted-role mutation verification deferred. |
| GAP-0146 | **Complete (code changed)** | Shared email templates escape dynamic text/URL values; custom HTML is escaped unless explicitly marked trusted. | `backend/shared/utils/emailService.js` | Outbound-email rendering tests not run in this cycle. |
| GAP-0148 | **Complete (code changed; UIDAI feature remains disabled)** | Both KYC upload routes authorize HR before Multer writes and clean temporary files in finally blocks across early returns/errors. | `backend/modules/automation/automation.routes.js`; `automation/kyc/kyc.routes.js` | UIDAI automation remains fail-closed behind its release gate. |
| GAP-0149 | **Complete (code changed)** | Upload routes enforce archive/entry/expanded-size/ratio bounds; OTP worker now uses a shared pre-parse compressed-size and pre-decompression expansion validator. | `backend/modules/automation/kyc/kyc.worker.js`; new `automation/kyc/kycZipSafety.js`; both KYC route files reviewed | ZIP fixture and worker tests deferred; worker remains disabled by release gate. |
| GAP-0150 | **Complete (code changed)** | GST routes require auth/company context/module entitlement, rate-limit reads/lookups, and cap/expire task and assisted-session stores. | `backend/modules/automation/gst/gst.routes.js` | Multi-instance and abuse-load verification deferred. |

**Batch 10 disposition:** 6 additional unique canonical GAPs implementation-complete; one new shared KYC ZIP safety helper and one worker integration added in this batch.

### Batch 11 — Payroll delivery idempotency, employee bulk-replace atomicity, UAN batch atomicity and payslip email wording

| GAP ID | Code-change status | Current implementation evidence | Files reviewed | Verification / residual |
|---|---|---|---|---|
| GAP-0139 | **Complete (code changed)** | One delivery row per company/run/payslip; duplicate creation skipped; lease-token conditional claim; already-sent rows skipped. | backend/modules/payroll/payroll.service.js | Tests not run. SMTP cannot guarantee exactly-once if the process crashes after provider acceptance but before recording sent status. |
| GAP-0141 | **Complete (code changed)** | Education, family and previous-employment bulk replacement lock the parent employee and perform soft-delete + inserts in one Serializable transaction. | backend/modules/employees/employees.extended.service.js | Failure-injection/concurrency verification deferred. |
| GAP-0142 | **Complete (code changed)** | UAN batch validates every employee/company reference and duplicate before writes, then applies the batch in one transaction. | backend/modules/compliance/compliance.service.js | Rollback/failure-injection verification deferred. |
| GAP-0145 | **Complete (code changed)** | Payslip email claims attachment only when a PDF buffer is present; otherwise it accurately directs employees to the portal. | backend/shared/utils/emailService.js; backend/modules/payroll/payroll.service.js | Email rendering/delivery verification deferred. |

**Batch 11 disposition:** 4 additional unique canonical GAPs implementation-complete from current source; no duplicate source edits.

### Batch 12 — Tenant Prisma client lifecycle, onboarding employee binding, payroll LOP recalculation and KYC route ownership

| GAP ID | Code-change status | Current implementation evidence | Files reviewed | Verification / residual |
|---|---|---|---|---|
| GAP-0116 | **Complete (code changed)** | Tenant Prisma clients use a bounded pool with active-request leasing, idle LRU eviction/disconnect and a disconnect-all shutdown helper. | backend/shared/middleware/tenant.js | High-churn tenant load and shutdown verification deferred. |
| GAP-0118 | **Complete (code changed)** | Onboarding draft linked-employee reads/writes lock and validate the employee against the draft's authenticated company and lifecycle state. | backend/modules/employees/employees.extended.service.js; backend/test/employee-onboarding-draft-company-ownership.integration.test.js | PR #24 restricted-role PostgreSQL evidence retained; exact-current-head verification deferred. |
| GAP-0138 | **Complete (code changed)** | Manual LOP updates recalculate paid days, salary components, statutory PF/ESI, PT, deductions, net salary and run aggregates in one transaction. | backend/modules/payroll/payroll.service.js | Statutory boundary and rollback tests not run in this cycle. |
| GAP-0152 | **Complete (code changed)** | Automation index mounts the canonical root automation router only; duplicate nested KYC router is no longer mounted, removing effective route overlap/shadowing. | backend/modules/automation/index.js | UIDAI automation remains disabled behind release gate. |

**Batch 12 disposition:** 4 additional unique canonical GAPs implementation-complete from current source; no duplicate source edits. GAP-0130 is not added separately because it is a dashboard company-isolation duplicate/scope overlap with the canonical Dashboard remediation already counted under GAP-0092. Batch 13 reconciles GAP-0124 through GAP-0127. Batch 14 adds GAP-0129; GAP-0128 is consolidated under GAP-0153. Batch 15 reconciles GAP-0133, GAP-0134 and GAP-0135. Batch 16 reconciles GAP-0131, GAP-0132 and GAP-0147, with two new logging source edits. Batch 17 adds GAP-0140; GAP-0130 is recorded as a duplicate/scope overlap under GAP-0092. Batch 18 adds GAP-0113 and the previously verified-closed GAP-0120 to the cumulative completed tally. Batch 19 reconciles GAP-0121, GAP-0122 and GAP-0123. Batch 20 reconciles GAP-0087 through GAP-0091, GAP-0095, GAP-0103, GAP-0104 and GAP-0105. Batch 21 adds GAP-0119. Batch 22 reconciles GAP-0061 through GAP-0064 and GAP-0074, GAP-0076 and GAP-0077; GAP-0050 is consolidated under the scheduler fixes. Batch 23 adds GAP-0035, GAP-0081 and GAP-0086. Batch 24 implements GAP-0079 and GAP-0080 using the previously approved fixed-plan/full-feature trial policy. Batch 25 reconciles the Razorpay webhook event-inbox remediation under GAP-0008. Batch 26 reconciles GAP-0094 and GAP-0098. Batch 27 closes the final active upload scan path under GAP-0011. Batch 28 reconciles GAP-0009, GAP-0018 and GAP-0073. Batch 29 reconciles GAP-0045.

### Batch 13 — Authentication identity binding and one-time token consumption

| GAP ID | Code-change status | Current implementation evidence | Files reviewed | Verification / residual |
|---|---|---|---|---|
| GAP-0124 | **Complete (code changed)** | Central platform-admin lookup binds local user UUID to signed/resolved Central tenant UUID and optional signed principal ID; ambiguous/missing matches fail closed. | backend/shared/middleware/auth.js; backend/modules/auth/auth.service.js | Two-tenant duplicate-UUID runtime verification deferred. |
| GAP-0125 | **Complete (code changed)** | Refresh atomically claims presented token hash under transaction/advisory lock, rejects blacklist/replay, then issues successor; logout blacklists token. | backend/modules/auth/auth.routes.js | Concurrent replay and revocation-store failure verification deferred. |
| GAP-0126 | **Complete (code changed)** | Reset token conditional consume and password/token_version update execute in one transaction. | backend/modules/auth/auth.routes.js | Concurrent reset replay verification deferred. |
| GAP-0127 | **Complete (code changed)** | OTP verification uses Serializable transaction and conditional one-time delete; failed attempts increment atomically and expire at limit. | backend/modules/auth/auth.service.js | Concurrent OTP replay verification deferred. |

**Batch 13 disposition:** 4 additional unique canonical GAPs implementation-complete from current source; no duplicate source edits.

### Batch 14 — SMTP transporter cache identity and invalidation

| GAP ID | Code-change status | Current implementation evidence | Files reviewed | Verification / residual |
|---|---|---|---|---|
| GAP-0128 | **Complete under GAP-0153** | Shared and test-email transports both use the common SMTP options builder with TLS certificate verification. | backend/modules/platform/smtpTransportOptions.js; backend/shared/utils/emailService.js; backend/modules/notifications/notification.config.service.js | Historical overlapping TLS issue; count only once under GAP-0153. |
| GAP-0129 | **Complete (code changed)** | Cache key includes host/port/TLS/user and password fingerprint; cache is bounded and invalidated after SMTP config create/update. | backend/shared/utils/emailService.js; backend/modules/notifications/notification.config.service.js | Password rotation/concurrent-send verification deferred. |

**Batch 14 disposition:** 1 additional unique canonical GAP implementation-complete; GAP-0128 is consolidated under GAP-0153 and not double-counted.

### Batch 15 — Performance and Assets concurrency controls

| GAP ID | Code-change status | Current implementation evidence | Files reviewed | Verification / residual |
|---|---|---|---|---|
| GAP-0133 | **Complete (code changed)** | Appraisal create/update uses transaction-scoped advisory lock keyed by company/cycle/employee/type before checking and writing the appraisal. | backend/modules/performance/performance.service.js | Concurrent duplicate-submission verification deferred. |
| GAP-0134 | **Complete (code changed)** | Goal create/update locks employee/cycle before summing existing weightage and enforcing the 100% aggregate ceiling. | backend/modules/performance/performance.service.js | Concurrent over-allocation verification deferred. |
| GAP-0135 | **Complete (code changed)** | Asset allocation/return use transactions, company/asset advisory lock and conditional asset-state checks to prevent concurrent active allocations. | backend/modules/assets/assets.service.js | Concurrent allocation/return verification deferred. |

**Batch 15 disposition:** 3 additional unique canonical GAPs implementation-complete from current source; no duplicate source edits.

### Batch 16 — Dashboard API wiring, candidate conversion schema contract and PII-safe logging

| GAP ID | Code-change status | Current implementation evidence | Files changed/reviewed | Verification / residual |
|---|---|---|---|---|
| GAP-0131 | **Complete (code changed)** | Dashboard service exports recent-activity and upcoming-birthday API methods used by the page panels. | frontend/src/services/dashboardApi.js; frontend/src/pages/dashboard/DashboardPage.jsx | Browser data/render verification deferred. |
| GAP-0132 | **Complete (code changed)** | Candidate conversion omits the non-existent employee.candidate_id field and links candidate documents/onboarding draft within its transaction. | backend/modules/recruitment/recruitment.service.js; backend/prisma/schema.prisma | Real conversion-flow verification deferred. |
| GAP-0147 | **Complete (code changed)** | Logger redacts sensitive keys and PII in nested metadata/messages; phone-like text and name/address/contact keys are masked; employee creation logs employeeCode rather than name. | backend/shared/utils/logger.js; backend/modules/employees/employees.service.js | Redaction tests and deployment log-access/retention review deferred. |

**Batch 16 disposition:** 3 additional unique canonical GAPs implementation-complete; two backend source files changed for PII-safe logging.

### Batch 17 — Backup retention pagination and Dashboard duplicate disposition

| GAP ID | Code-change status | Current implementation evidence | Files reviewed | Verification / residual |
|---|---|---|---|---|
| GAP-0140 | **Complete (code changed)** | Google Drive cleanup follows nextPageToken; OneDrive cleanup follows all @odata.nextLink pages and validates HTTPS Graph pagination URLs before requesting them. | backend/shared/utils/backupService.js | Provider API pagination/deletion integration verification deferred. |
| GAP-0130 | **Complete under GAP-0092** | Duplicate/overlapping Dashboard company-isolation scope is covered by the canonical GAP-0092 remediation. | backend/modules/dashboard/dashboard.routes.js; backend/test/dashboard-company-ownership.integration.test.js | Retained historical CI evidence; do not count as a separate canonical remediation. |

**Batch 17 disposition:** 1 additional unique canonical GAP implementation-complete; GAP-0130 is consolidated under GAP-0092.

### Batch 18 — Automation worker tenant binding and Central KYC RLS closure reconciliation

| GAP ID | Code-change / closure status | Current implementation evidence | Files / retained evidence | Verification / residual |
|---|---|---|---|---|
| GAP-0113 | **Complete (code changed)** | Durable worker resolves the tenant DB through the supported tenant resolver, validates tenant/company context and passes the scoped DB handle to worker/task helpers; private Prisma datasource introspection and generic URL fallback are absent. | backend/modules/automation/automation.queue.js; backend/modules/automation/automation.routes.js | Shared/dedicated/external-cloud/local storage topology and restart/retry runtime verification deferred. |
| GAP-0120 | **Verified Closed (source + disposable PostgreSQL CI)** | Fresh bootstrap and upgrade share the tenant-scoped KYC RLS policy; legacy NULL-tenant rows are platform-admin-only; non-owner/non-BYPASSRLS application-role tests prove tenant A/B isolation and CRUD boundaries. | backend/prisma/central_schema.sql; Central RLS migrations; exact head 104fed94052ac9384acdcd636dc1c093c999b020; Backend Tests 300/300; Tenant Migration PostgreSQL Integration passed | Production Central role/catalog and live pg_policies rollout inspection remains a separate approved operations check; no production DB was accessed. |

**Batch 18 disposition:** 2 additional unique canonical GAPs are implementation/CI-complete. GAP-0120's production rollout evidence is not implied by disposable PostgreSQL CI.

### Batch 19 — Recruitment job ownership, Leave atomicity and Attendance approval atomicity

| GAP ID | Code-change status | Current implementation evidence | Files reviewed | Verification / residual |
|---|---|---|---|---|
| GAP-0121 | **Complete (code changed)** | Candidate create transaction verifies active job posting and its requisition belong to the authenticated company before insert. | backend/modules/recruitment/recruitment.service.js | Two-company API verification deferred. |
| GAP-0122 | **Complete (code changed)** | Leave apply serializes employee reservations before balance/overlap checks; approve/reject/cancel combine conditional status transition, balance deltas and attendance changes in one transaction. | backend/modules/leave/leave.service.js | Concurrent application/decision and failure-injection verification deferred. |
| GAP-0123 | **Complete (code changed)** | Regularization and overtime approvals use transaction + pending-state CAS; comp-off accrual is atomic with the one-time approval claim. | backend/modules/attendance/attendance.service.js | Concurrent replay/rollback verification deferred. |

**Batch 19 disposition:** 3 additional unique canonical GAPs implementation-complete from current source; no duplicate source edits.

### Batch 20 — Settings, Automation/KYC authorization, Platform Admin boundary and reference ownership

| GAP ID | Code-change status | Current implementation evidence | Files reviewed | Verification / residual |
|---|---|---|---|---|
| GAP-0087 | **Complete (code changed)** | Settings departments/designations/branches reads require settings.view. | backend/modules/settings/settings.routes.js | Role-matrix route verification deferred. |
| GAP-0088 | **Complete (code changed)** | Automation task list/detail require HR and company scope; generic list excludes KYC tasks. | backend/modules/automation/automation.routes.js | Restricted-role confidentiality verification deferred. |
| GAP-0089 | **Complete (code changed)** | HR-only cancellation is a company-scoped conditional update limited to active statuses. | backend/modules/automation/automation.routes.js | Concurrent cancellation verification deferred. |
| GAP-0090 | **Complete (code changed)** | Root/legacy KYC verify-contact handlers require HR; nested router is no longer mounted. | backend/modules/automation/automation.routes.js; automation/kyc/kyc.routes.js; automation/index.js | Ordinary-role denial verification deferred. |
| GAP-0091 | **Complete (code changed)** | KYC linking validates employee ID + authenticated company + active/non-deleted state before Central link. | backend/modules/automation/automation.routes.js; automation/kyc/kyc.routes.js | Two-company link verification deferred. |
| GAP-0095 | **Complete (code changed)** | Admin/Plans/Brand platform-only routes use Central-derived shared platform-admin middleware. | backend/shared/middleware/platformAdmin.js; platform/admin.routes.js; plans.routes.js; brand.routes.js | Central lookup failure and legacy-role denial verification deferred. |
| GAP-0103 | **Complete (code changed)** | Notification config reads/writes bind to authenticated operational companyId, not Central tenant ID. | backend/modules/notifications/notifications.routes.js; notification.config.service.js | Tenant A/B API verification deferred. |
| GAP-0104 | **Complete (code changed)** | Recruitment requisition department/designation/branch references are validated on create/update and revalidated on approval/posting. | backend/modules/recruitment/recruitment.service.js; PR #24 integration evidence | Historical restricted-role PostgreSQL evidence retained; exact-current-head verification deferred. |
| GAP-0105 | **Complete (code changed)** | Training create validates trainer employee and target department against company. | backend/modules/training/training.service.js; PR #24 integration evidence | Historical restricted-role PostgreSQL evidence retained; exact-current-head verification deferred. |

**Batch 20 disposition:** 9 additional unique canonical GAPs implementation-complete from current source; no duplicate source edits.

### Batch 21 — Tenant migration inventory nullable-reference classification

| GAP ID | Code-change status | Current implementation evidence | Files reviewed | Verification / residual |
|---|---|---|---|---|
| GAP-0119 | **Complete (code changed)** | Orphan predicate excludes rows where any child FK is NULL; nullable-reference count remains separate. Integration fixture expects NULL attendance.employee_id as nullable-only and a non-NULL missing parent as orphan-only. | backend/modules/platform/tenantMigrationInventory.js; backend/test/tenant-migration-inventory.integration.test.js | Test not run in this cycle; migration inventory remains read-only and copyAllowed remains fail-closed. |

**Batch 21 disposition:** 1 additional unique canonical GAP implementation-complete from current source; no database inventory or migration was executed.

### Batch 22 — Durable automation queue, environment/security defaults and backup scheduler/provider corrections

| GAP ID | Code-change status | Current implementation evidence | Files reviewed | Verification / residual |
|---|---|---|---|---|
| GAP-0061 | **Complete (code changed)** | Redis/BullMQ durable queue, bounded worker concurrency, retry/backoff, tenant/company-bound jobs and explicit no-Redis fail-closed behavior; server starts/stops worker. | backend/modules/automation/automation.queue.js; backend/server.js | Redis restart/stalled-job recovery and multi-replica runtime verification deferred. |
| GAP-0062 | **Complete (code changed)** | Environment example documents Central direct/pooler URLs, cloud tenant URL, customer DB gate, Redis, ClamAV, pool cap, OneDrive, backup encryption and SMTP egress controls. | backend/.env.example | Actual deployment secret/config values remain unverified. |
| GAP-0063 | **Complete (code changed)** | MinIO local defaults are development/test-only; production uses inert placeholders until strict credential validation succeeds. | backend/shared/utils/minio.js; backend/shared/utils/minioConfig.js | Production secret-manager values not inspected. |
| GAP-0064 | **Complete (code changed)** | Encryption/decryption require ENCRYPTION_KEY; no hard-coded fallback key. | backend/shared/utils/encryption.js | Direct script/worker startup configuration verification deferred. |
| GAP-0074 | **Complete (code changed)** | OneDrive app-only Graph operations use /users/{serviceUser}/drive and follow pagination rather than /me/drive. | backend/shared/utils/backupService.js | Provider integration/admin-consent verification deferred. |
| GAP-0076 | **Complete (code changed)** | Server startup invokes backup scheduleAll; Central configs are loaded under Platform Admin RLS and dispatched by tenant/company. | backend/server.js; backend/shared/utils/backupService.js | Multi-replica duplicate-scheduler/leader-election remains a deployment residual. |
| GAP-0077 | **Complete (code changed)** | Scheduler reads schedule_time and daily/weekly/monthly frequency, evaluates IST timing and last-run state. | backend/shared/utils/backupService.js | Missed-window and multi-replica verification deferred. |
| GAP-0050 | **Complete under GAP-0076/GAP-0077** | Historical scheduler-start/time-field/frequency duplicate; consolidated under the two canonical scheduler fixes. | Same as GAP-0076/GAP-0077 | Not counted separately. |

**Batch 22 disposition:** 7 additional unique canonical GAPs implementation-complete; GAP-0050 is consolidated under GAP-0076/GAP-0077.

### Batch 23 — Backup artifact encryption and Payroll/Compliance child ownership

| GAP ID | Code-change status | Current implementation evidence | Files reviewed | Verification / residual |
|---|---|---|---|---|
| GAP-0035 | **Complete (code changed)** | Backup dump is encrypted with AES-256-GCM using a per-company derived key and versioned envelope before provider upload; temp encrypted artifact is restrictive and cleaned. | backend/shared/utils/backupService.js | Key recovery/restore drill and provider round-trip verification deferred. |
| GAP-0081 | **Complete (code changed)** | Salary assignment validates employee and salary-structure company/deleted state; salary reads/history and assignment counts are company-scoped. | backend/modules/payroll/payroll.service.js; backend/test/payroll-company-ownership.integration.test.js | Retained CI evidence 770/770 plus Tenant Migration PostgreSQL Integration at historical head 4ad8537f; exact-current-head verification deferred. |
| GAP-0086 | **Complete (code changed)** | Payroll and Compliance payslip child queries/aggregates require employee company and active/non-deleted state in addition to scoped run. | backend/modules/payroll/payroll.service.js; backend/modules/compliance/compliance.service.js | Two-company corrupted-child API verification deferred. |

**Batch 23 disposition:** 3 additional unique canonical GAPs implementation-complete. Stale summary rows for GAP-0034, GAP-0137 and GAP-0144 were also synchronized with their already-counted PR #33 code changes; they are not counted twice.

### Batch 24 — Fixed subscription pricing and full-feature Trial policy

| GAP ID | Code-change status | Current implementation evidence | Files changed/reviewed | Verification / residual |
|---|---|---|---|---|
| GAP-0079 | **Complete (code changed)** | Catalog writes force employee_cap NULL/overage 0; checkout and new renewal config writes persist NULL/0; preview ignores legacy values; admin UI and validators no longer expose/accept cap or overage; renewal overage calculation remains zero. | backend/modules/platform/plans.service.js; payment.controller.js; tenantPricingValidation.js; subscriptionPreviewValidation.js; frontend/src/pages/admin/PricingManager.jsx; frontend/src/pages/platform/BillingConfigTab.jsx; legacy admin route write neutralized | Added backend/test/fixed-plan-employee-cap.test.js; not run. Existing live tenant pricing rows were not bulk-mutated. Per-employee module add-on rates remain distinct from plan overage. |
| GAP-0080 | **Complete (code changed)** | Trial grants the full standard module catalogue independent of paid-plan selection and writes unlimited/zero employee pricing while preserving registration trial expiry. | backend/modules/platform/subscriptionEntitlements.js; backend/modules/platform/subscription.controller.js; backend/test/subscription-entitlements.test.js | Tests exist but not run in this cycle. |

**Batch 24 disposition:** 2 additional unique canonical GAPs implementation-complete; one new regression test added, not executed.

### Batch 25 — Razorpay webhook event-inbox and settlement idempotency

| GAP ID | Code-change status | Current implementation evidence | Files reviewed | Verification / residual |
|---|---|---|---|---|
| GAP-0008 | **Complete (code changed; non-Razorpay providers remain disabled)** | Raw-body webhook signature verification; required event ID; unique durable event inbox with payload hash; conditional processing lease/claim; retry-safe settlement and terminal-state checks. | backend/modules/platform/payment.controller.js; backend/prisma/central.prisma | Duplicate/concurrent/out-of-order/replay integration tests and sandbox verification deferred. PhonePe remains disabled; JioPay/payout handlers fail closed. No live payment was performed. |

**Batch 25 disposition:** 1 additional unique canonical GAP implementation-complete from current source; payment-provider runtime verification remains separate.

### Batch 26 — Attendance/Leave shift reader integrity and shared WebSocket ticket storage

| GAP ID | Code-change status | Current implementation evidence | Files reviewed | Verification / residual |
|---|---|---|---|---|
| GAP-0094 | **Complete (code changed)** | Attendance check-in/out and Leave day calculations filter joined shift by authenticated company, active and non-deleted; soft-deleted assignments excluded. | backend/modules/attendance/attendance.service.js; backend/modules/leave/leave.service.js | Retained restricted-role PostgreSQL corruption fixture proves foreign-company shift ignored; exact-current-head verification deferred. |
| GAP-0098 | **Complete (code changed)** | WebSocket ticket uses shared Redis, NX issuance, TTL and atomic GET+DEL one-time consumption; identity binds user/tenant/company; no process-local fallback. | backend/shared/utils/wsTicket.js; backend/server.js | Cross-replica, replay and Redis outage runtime verification deferred. |

**Batch 26 disposition:** 2 additional unique canonical GAPs implementation-complete from current source; no duplicate source edits.

### Batch 27 — Malware scan coverage for every active upload path

| GAP ID | Code-change status | Current implementation evidence | Files changed/reviewed | Verification / residual |
|---|---|---|---|---|
| GAP-0011 | **Complete (code changed)** | ClamAV fail-closed scanning runs before persistence/processing for employee photo/document, Expenses receipt, company document, candidate ZIP + extracted files and KYC ZIP uploads. Employee XLSX preview now scans before parsing too. Private file reads are company/claim/employee-authorized; UIDAI KYC stays release-gated. | backend/modules/employees/employees.controller.js; backend/test/clamav-upload-route-wiring.test.js; employee/expense/company-document/candidate/KYC upload handlers reviewed | Test coverage exists/was added but not run; live clamd/provider integration deferred. |

**Batch 27 disposition:** 1 additional unique canonical GAP implementation-complete; one controller and one upload-contract test file changed.

### Batch 28 — Recruitment interview authorization, Attendance approval guards and shift administration policy

| GAP ID | Code-change status | Current implementation evidence | Files reviewed | Verification / residual |
|---|---|---|---|---|
| GAP-0009 | **Complete (code changed)** | Recruitment interview/offer routes use action permissions; controller passes scoped DB/company; service company-scopes interview/offer records, validates assigned interviewers and conditionally transitions offers. | backend/modules/recruitment/recruitment.routes.js; recruitment.controller.js; recruitment.service.js | Retained PR #24/Phase 146 ownership evidence; exact-current-head restricted-role route verification deferred. |
| GAP-0018 | **Complete (code changed)** | Regularization approve/reject and overtime approve require attendance.edit; service transitions are company-scoped, transactional and conditional. | backend/modules/attendance/attendance.routes.js; attendance.service.js | Ordinary-role denial/cross-company no-write API verification deferred. |
| GAP-0073 | **Complete (code changed)** | Attendance shift/holiday mutations use setup-complete + shared HR-admin role allowlist + action permission, aligned with Settings routes. | backend/modules/attendance/attendance.routes.js; settings.routes.js; shared/middleware/requireSettingsAdminRole.js | Built-in/custom-role matrix verification deferred. |

**Batch 28 disposition:** 3 additional unique canonical GAPs implementation-complete from current source; no duplicate source edits.

### Batch 29 — Legacy tenant database settings shutdown

| GAP ID | Code-change status | Current implementation evidence | Files reviewed | Verification / residual |
|---|---|---|---|---|
| GAP-0045 | **Complete (code changed)** | Legacy DB-config GET/PUT/test endpoints fail closed with HTTP 410 and no tenant_db_config reads/writes/direct connection; obsolete Database tab/component removed from tenant Settings UI. | backend/modules/settings/settings.controller.js; settings.routes.js; frontend/src/pages/settings/SettingsPage.jsx; backend/test/legacy-db-config-disabled.test.js | Test not run. Canonical tenant storage provisioning/egress is separate under GAP-0003/GAP-0042. |

**Batch 29 disposition:** 1 additional unique canonical GAP implementation-complete; no source edit needed in this reconciliation because the fix already exists on the branch.

### Already implemented during source review — not new PR #33 code changes

The following findings were checked against current branch source and appeared already implemented in the reviewed scope. They are not included in the five-code-change count above and are not promoted to Verified Closed by this source review alone:

- GAP-0087 — Settings GET routes include view permission checks.
- GAP-0088 — Automation task access is HR-gated in reviewed root and management routes; further creator/assignee policy scope remains a product decision.
- GAP-0089 — Task cancellation uses company-scoped conditional writes and affected-row checks in reviewed paths.
- GAP-0090 — KYC contact-verification routes are HR-gated in reviewed root/nested paths.
- GAP-0091 — KYC employee linking validates employee/company/active/deleted state in reviewed paths.
- GAP-0095 — Centralized platform-admin guard is used in reviewed platform routes.
- GAP-0103 — Notification configuration uses the current company-selection resolver in reviewed admin routes.
- GAP-0116 — Tenant Prisma client cache has bounded capacity, request leasing and idle eviction in reviewed middleware.
- GAP-0130 — Dashboard statistics and activity data are company-scoped in reviewed paths.
- GAP-0131 — Dashboard API methods are exported and consumed by the current page.
- GAP-0123 — Attendance regularization/overtime reviewed paths include transaction and conditional state handling.

These are **already-present source implementations** in the reviewed scope; they are not new PR #33 code changes. They must not be double-counted as new changes in this batch. Where a prior code change is evidenced in the historical ledger, classify its implementation status as Complete and track verification separately.

### Major / held workstreams carried forward

These remain major, broad, or decision-dependent and must be handled in focused correction cycles with impact analysis and acceptance criteria before code changes:

- GAP-0002 — exhaustive Operational model × mounted route/service/worker/raw-SQL/import/export isolation and two-company evidence.
- GAP-0003 — canonical PostgreSQL migration baseline and safe forward-upgrade strategy.
- GAP-0004 — tenant lifecycle and shared-to-dedicated paid promotion/cutover/rollback.
- GAP-0005 — expired provisioning lease recovery/reclaim and audited retry.
- GAP-0006 — complete shared/dedicated backup, restore, integrity and independently evidenced restore drill; destructive deletion remains fail-closed.
- GAP-0073 — Attendance shift authorization policy decision.
- GAP-0078 — deployment/migration execution policy and fail-closed behavior.
- GAP-0079 — pricing/employee-overage policy.
- GAP-0061 — durable automation queue architecture.
- GAP-0068 — multi-company same-login identity/membership mapping.
- GAP-0147 — PII log-redaction strategy across application logging.
- GAP-0151 — UIDAI XML digital-signature authenticity verification and trusted parsed-data boundary.
- GAP-0120 — production Central RLS role/policy rollout evidence remains separate from code/CI closure.
- GAP-0113 — worker datasource/tenant binding needs a supported architecture rather than relying on undocumented Prisma internals or global URL fallbacks.

This list is a focus queue, not a claim that these are the only open findings. Reconcile the remaining IDs and GAP-0155–GAP-0157 before publishing a final open/closed total.

### Cumulative implementation tally — 2026-12-21

- **21 unique canonical GAP IDs** have implementation code corrections present and reconciled in the rolling batches on this branch.
- This is not the all-time total for the 157 historical IDs. Older PR/closure-ledger history still needs reconciliation before stating the total already complete or exact remaining count.
- Verification remains a separate status. Do not subtract verification-pending items from the implementation-complete tally.
- Historical residual aliases GAP-0059 → GAP-0032 and GAP-0097 → GAP-0039 are not additional canonical GAPs. Batch 7 reconciles five existing implementations (GAP-0092, GAP-0100, GAP-0108, GAP-0111 and GAP-0112); Batch 8 reconciles three more (GAP-0099, GAP-0110 and GAP-0115), and Batch 9 reconciles four more (GAP-0101, GAP-0106, GAP-0107 and GAP-0114). Batch 10 reconciles six more (GAP-0136, GAP-0143, GAP-0146, GAP-0148, GAP-0149 and GAP-0150), including one new KYC ZIP safety helper and worker integration.

### Update protocol going forward

For every future code correction, update this section in this file in the same documentation batch with: GAP ID, exact source paths, concise change summary, code commit SHA, test files added/changed, whether tests were run, exact-head CI evidence if authorized, residual scope, and final status. Use **Complete (code changed)** as soon as the required code correction is implemented. Record **Verification: Pending/Deferred** separately when checks have not yet been run. Do not hold implementation completion hostage to verification, and do not label a finding Complete if no code correction has actually been made or the finding is only a policy/architecture blocker. Do not rerun a full audit for every fix; perform only the bounded impact review required by that GAP.

### Batch 30 — CI and notification audience hardening (2026-12-21)

| GAP ID | Current disposition | Evidence / code change | Verification / residual |
|---|---|---|---|
| GAP-0019 | **Workflow implementation present; verification pending** | Current `.github/workflows/frontend-build.yml` installs Chromium, runs `npm test` (including `platformAdmin.browser.test.js`) and runs the production build. `frontend/test/frontend-e2e-workflow-contract.test.js` asserts this wiring. | This supersedes the older build-only description in the inherited Phase 1 register. Exact-head Actions evidence is still required; browser journey breadth remains limited to the existing tests. |
| GAP-0031 | **PostgreSQL CI implementation present; verification pending** | Current `.github/workflows/backend-tests.yml` provisions PostgreSQL 16, creates disposable Central/tenant test databases and restricted roles, and supplies the test DB environment variables. | Confirm all required DB suites execute with zero skips on this exact branch head; no CI result is claimed in this entry. |
| GAP-0040 | **Original signature-mismatch claim not reproduced in current contract** | Current controller calls `checkIn(db, companyId, employeeId)`; current tenant-ownership tests call the same signature and assert location/IP are persisted as null. | Location/IP capture remains deliberately disabled pending an explicit privacy/consent policy. No geolocation/IP feature was enabled. |
| GAP-0049 | **Open — measurement required** | Prior inventory found 30/55 FK-bearing relations without a declared supporting index/unique index. | No blind index creation. Requires current PostgreSQL catalog and representative query-plan/usage evidence before DDL selection. |
| GAP-0085 | **Partial code hardening; feature remains dormant/unmounted** | `notifications.service.markRead` now verifies exact membership in a specific announcement audience (and fails closed for malformed/unknown audience metadata) before writing `announcement_reads`. Controller already passes authenticated company ID. Code commit: `d49f7fcfdd60ff992c637c60b071364358355c6d`. Regression file: `backend/test/notifications-mark-read-audience.test.js` (commit `7f8218ec3420bc62189e15ab1b14a0d9ebb7617f`). | Tests not run. Do not mount the announcement feed handler as part of this change; standard server still mounts notification configuration routes only. |
| GAP-0093 | **Superseded — current source status is the canonical row above (Batch 203)** | This older inherited snapshot predates the mounted in-app announcement feed and tenant UI. It is retained as historical context only; do not count it as a second open GAP. | Current scope is in-app company-scoped announcements with read receipts and trusted-admin publishing. Surveys and external email/SMS/WhatsApp delivery are not included. |
| GAP-0102 | **Open — expected-reference manifest incomplete** | Migration inventory still derives ownership primarily from declared FK paths and direct company columns; scalar logical references require a reviewed manifest and reader/writer reconciliation. | Inventory remains read-only and copy-disabled. No migration, DDL or database inventory was run. |
| GAP-0151 | **Open — release blocker; fail-closed controls present** | Root and nested UIDAI automation routes and worker retain independent hard-disabled release gates; candidate-led flow remains the safe path. | No trusted UIDAI XML signature verification or server-side binding of verified signed payload to persisted KYC data was implemented. Do not enable portal automation or accept XML as verified until authoritative trust-anchor validation and end-to-end signature tests exist. |

**Batch 30 disposition:** one bounded code hardening was added for GAP-0085; GAP-0019/GAP-0031 CI wiring is already present and awaits exact-head execution; remaining findings are explicitly held for measurement, policy, scope or security prerequisites. No production database, migration, deployment or `main` changes were made.


### Batch 31 — GAP-0002 Operational company-isolation follow-up (2026-12-21)

**Scope:** First bounded source-review slice of the active P0 GAP-0002. The current Operational Prisma schema contains 87 models. This batch does not complete the 87-model × mounted API/service/worker/raw-SQL/import/export matrix.

| Area / models reviewed | Source-level disposition |
|---|---|
| `companies`, `employees` | Company root and employee service paths inspected. Employee list/get/create/update use the authenticated company predicate; department/designation/branch/manager references are checked against that company. |
| `employee_leave_locks`, `leave_balances` | Leave lock acquisition uses employee + company predicates; the Prisma lock relation carries the composite company/employee ownership. Leave balance readers/writers reviewed in the selected service paths bind both employee and leave-type ownership. |
| `payroll_publication_deliveries` | Schema relations bind delivery to payroll run and payslip; service creation, claim, status transitions and lookup begin with company/run scope. One internal unique-ID reload follows a previously company-scoped claim; no request-supplied delivery ID path was found in the reviewed service flow. |
| `candidate_onboarding_invites`, `candidate_onboarding_consents`, `candidate_documents` | Invite lookup validates token hash, candidate ownership and company equality; consent and document queries/transactions bind invite, candidate and company; document persistence rechecks invite/candidate/consent under row locks. The three models have composite same-company parent relations in Prisma. Public access remains token-authenticated and tenant-routed. |

**Source correction committed:** `backend/shared/middleware/auth.js` now adds the signed JWT `companyId` to the Operational user `token_version` lookup when that claim is present. This prevents a same-UUID user row in another company from supplying the token version used for the current session. Commit: `0ab9525c10cc45e72398aafc767f9614657896e8`.

**Second source correction committed:** `backend/modules/attendance/attendance.service.js` now restricts the salary-structure relation used when approving paid overtime to the authenticated company and an active structure. The prior lookup filtered by employee and effective date but could consume `components` from a corrupted cross-company salary-structure reference. Commit: `03dfb64ba98d236553387581438dd20aae4f67c2`. This is a selected same-company child-reference correction; GAP-0046's broader relational-integrity inventory remains open.

**Status:** Code changed — not tested (owner instruction). No test files were added, edited, deleted or executed. No CI/workflow was deliberately triggered or used as verification. No DB/catalog inspection, SQL/DDL, migration, deployment, production data operation or `main` change was performed.

**GAP-0002 remains OPEN P0.** This slice is not an exhaustive audit or adversarial two-company proof. The inherited checkpoint of 70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED is not changed by this source-only review. Continue the remaining model/path inventory and explicitly classify all 17 NOT_ASSESSED models before considering GAP-0002 disposition.

### Batch 32 — GAP-0102 current-schema manifest reconciliation (2026-12-21)

| GAP ID | Current disposition | Evidence / documentation correction | Verification / residual |
|---|---|---|---|
| GAP-0102 | **Open — partially reconciled; not code-fixed** | Updated HRMS_Blueprint/38_EXPECTED_REFERENCE_MANIFEST_DRAFT.md to use the current working branch and 87-model Operational Prisma schema baseline. Reconciled the five additions after the historical 82-model snapshot: employee_leave_locks, payroll_publication_deliveries, candidate_onboarding_invites, candidate_onboarding_consents and candidate_documents. Documented their composite company/parent relationships, actor/opaque identifiers, and current source-path boundaries. Added explicit statement that tenantMigrationInventory.js does not consume the draft as an executable manifest. | Documentation/source review only. No application code, schema, SQL, migration, database/catalog, test file, workflow, deployment or production data changed/accessed. No tests run. Existing 70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED model matrix remains unchanged. inventoryOnly: true; copyAllowed: false. |

**Batch 32 disposition:** corrected a stale 82-model manifest baseline to the current 87-model branch snapshot and documented five later-added composite ownership models. This is a bounded documentation reconciliation, not a code fix and not GAP-0102 closure. Remaining work: structured machine-readable manifest, complete Operational/Central reader-writer reconciliation, physical catalog reconciliation, and manifest-driven parameterized inventory checks. Do not enable copy/migration.

### Batch 33 — GAP-0102 executable logical-reference inventory tranche (2026-12-21)

| GAP ID | Current disposition | Source correction | Verification / residual |
|---|---|---|---|
| GAP-0102 | **OPEN — bounded code correction committed; not verified** | Added `backend/modules/platform/tenantMigrationReferenceManifest.js` with 12 explicit same-schema logical-reference entries and an explicit deferred-reference ledger. Updated `backend/modules/platform/tenantMigrationInventory.js` with identifier-validated, schema-qualified, parameterized logical-reference queries. The inventory now reports missing-parent and cross-company-parent counts for the reviewed entries, plus unresolved/deferred counts and details. | Code changed — not tested (owner instruction). No database/catalog query or inventory invocation. No test files or workflows touched. Full 87-model Operational + Central reference mapping, multi-hop/paired/actor/opaque/cross-database checks and physical catalog reconciliation remain. `inventoryOnly: true`; `copyAllowed: false`. |

**Batch 33 commits:** `b479481d` (reviewed logical-reference manifest); `276c7568` (initial inventory query integration); `c8a77631` (source-table presence guard); `b2482cbb` (manifest documentation); `bcfdafe6` (this register update).

**Disposition:** This is the first GAP-0102 application-source correction tranche, not full GAP closure. No model is marked VERIFIED; the 70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED matrix remains unchanged. Do not enable copy or migration.

### Batch 34 — GAP-0102 complete model-ledger integration (2026-12-21)

| GAP ID | Current disposition | Source correction | Verification / residual |
|---|---|---|---|
| GAP-0102 | **OPEN — code correction expanded; not tested/verified** | Added `backend/modules/platform/tenantMigrationModelManifest.js` from the current 87-model Operational matrix and current Central Prisma schema. It records all 87 Operational models (38 direct, 34 dependent, 15 unclassified; 70 NEEDS_RECHECK, 17 NOT_ASSESSED) and all 20 Central models (the historical Central count of 17 was stale). Updated `tenantMigrationInventory.js` to compare discovered Operational tables against expected model names and ownership shape, and to report missing, unlisted, mismatched and NOT_ASSESSED models as blockers. | Static source integration only. Central models are listed but not queried (`centralModelsQueried: 0`). No tests, DB/catalog query, inventory invocation, SQL/DDL, migration, copy or deployment. `inventoryOnly: true`; `copyAllowed: false`. |

**Batch 34 disposition:** model-level manifest coverage is now explicitly machine-readable for all 87 Operational and 20 Central Prisma models. This does not establish the full model × route/service/worker/raw-SQL/import/export matrix, physical constraint parity, Central RLS/tenant consistency, or correctness of live data. GAP-0102 remains OPEN.

**Static model-name reconciliation:** current Operational Prisma declarations and model ledger match 87/87 with no missing/extra names; current Central Prisma declarations and Central ledger match 20/20 with no missing/extra names. This is source-file comparison only, not database catalog or runtime verification.

**Prisma relation manifest:** current Operational Prisma source has 66 owning-side `@relation(fields: [...])` declarations and Central has 10; the new static relation manifest matches 66/66 and 10/10. The inventory now has code to compare the 66 Operational expectations with `pg_constraint` at invocation time, reporting missing/unresolved/NOT VALID/cross-schema/unexpected FKs. The inventory was not invoked, so no physical catalog result is claimed.

### Batch 34 — GAP-0102 full model-ledger integration (2026-12-21)

- Added `backend/modules/platform/tenantMigrationModelManifest.js` from the current Operational 87-model verification matrix and current Central Prisma schema. It records all 87 Operational models and all 20 Central models. The earlier 17-model Central count was a historical snapshot and is no longer current.
- Integrated the model ledger into `tenantMigrationInventory.js`: expected/missing Operational models, unlisted source tables, ownership-shape mismatches, 17 NOT_ASSESSED models and 14 schema-unlinked models are surfaced in the inventory summary/output and become blockers.
- Important distinction: schema-unlinked models are not forced to match the physical-FK classifier; their absence of a declared Prisma ownership path is surfaced as a separate blocker. The Central model ledger is static only; `centralModelsQueried: 0`.
- Additional compound same-company mappings were added to the logical-reference manifest for employee shifts, leave balance/application, salary structures, payslips, bonuses, leave encashments, training children, asset allocations, announcement reads, survey responses and performance records. Compound scans are anchored through any parent with the target company so a missing sibling reference can still be detected.
- Code review found and corrected the compound-query SQL line separator before committing. No tests or runtime queries were run under the standing restriction.
- **GAP-0102 remains OPEN.** Remaining work includes complete source-path (route/service/worker/raw SQL/import/export) reconciliation, residual actor/polymorphic/opaque/cross-database fields, Central-specific runtime/RLS/catalog reconciliation and physical PostgreSQL constraint evidence.
- `inventoryOnly: true`; `copyAllowed: false`; no copy or migration authorization.

### Batch 35 — GAP-0102 Prisma relation expectation and catalog diff (2026-12-21)

- Added `backend/modules/platform/tenantMigrationSchemaReferenceManifest.js` with all 66 Operational and 10 Central owning-side Prisma relation declarations extracted from current schema source. Static source counts match 66/66 and 10/10.
- `tenantMigrationInventory.js` now compares the 66 expected Operational relation mappings against physical `pg_constraint` rows when invoked, using child table, parent table and ordered child/parent column arrays. It reports missing physical constraints, absent tables, NOT VALID constraints, cross-schema matches and unexpected physical FKs.
- Updated the model manifest with per-model disposition notes for all 87 Operational models and all 20 Central models, including global, dormant, legacy, platform-global and cross-database identity boundaries.
- Central relations remain static-only and are not queried by the Operational tenant inventory. No DB/catalog query or inventory invocation was run; no physical constraint result is claimed.
- **GAP-0102 remains OPEN.** Reader/writer path reconciliation and authorized physical-catalog evidence remain outstanding. No tests, test-file edits, SQL/DDL, migration, copy, workflow, deployment or production operation. `inventoryOnly: true`; `copyAllowed: false`.


### Batch 36 — GAP-0005 recovery-claim safety and GAP-0147 deep-metadata redaction (2026-12-21)

| GAP ID | Current disposition | Source correction | Verification / residual |
|---|---|---|---|
| GAP-0005 | **Partially implemented — manual recovery exists; full recovery remains open** | Reconciled the canonical register with the already-present Platform Admin provisioning queue and manual retry service. Tightened the conditional lease claim so failed records are claimable only without a live lease, and expired provisioning records require a non-null lease token plus a definite expired timestamp. Recovery now rejects missing operational-company identity and legacy-unclassified storage before taking the lease. | Code changed — not tested (owner instruction). No automatic worker, missing company/user/password recreation, database query, migration or production operation. Ambiguous/incomplete bootstrap remains blocked. |
| GAP-0147 | **Complete (code changed; additional hardening)** | Logger redaction now replaces arrays/objects at or beyond the traversal depth limit with a fixed redaction marker instead of returning the nested value unchanged. This closes the deep-nesting bypass at the logger boundary. | Code changed — not tested (owner instruction). No test files edited or run. Nested Error/provider payload coverage and deployment log access/retention review remain deferred. |

**Batch 36 commits:** `88947d2c` (provisioning recovery claim guard); `fbdcf9b4` (logger deep-metadata redaction); this register update.

**Disposition:** GAP-0005 remains OPEN/PARTIAL because manual retry can activate only an already-complete, internally consistent bootstrap; it does not reconstruct missing seed records or provide automatic recovery. GAP-0147's application logger source is further hardened, but no runtime/test or deployment log-retention verification is claimed. No tests, test-file edits, CI dispatch, database/catalog query, SQL/DDL, migration, copy, deployment, production operation, main change or merge.


### Batch 37 — GAP-0037 private employee-photo storage (2026-12-21)

| GAP ID | Current disposition | Source correction | Verification / residual |
|---|---|---|---|
| GAP-0037 | **Partial — new photo uploads use private MinIO objects; GAP remains OPEN** | Employee photo multipart uploads now use Multer memory storage rather than writing to local disk. After the existing image-signature validation and fail-closed ClamAV scan, new photos are stored under the authenticated company's `employee-photos/` object prefix. Added a bounded MinIO object reader (maximum 5 MiB), strict company-prefix/UUID-extension object-key validation, and authenticated controller reads that retain `private, no-store` and `nosniff` headers. New photo replacement updates the employee record to the private object key and attempts to retire only a previous object whose key is validated as belonging to the same company. | Code changed — not tested (owner instruction). Existing local-disk photo records remain readable for compatibility; no historical file migration, object copy, deletion or DB update was run. Metadata/EXIF stripping is not implemented. Consent, withdrawal, retention and deletion policy still require explicit product/legal decisions. Live MinIO/ClamAV behavior and deployed object-store configuration are not verified. |

**Batch 37 files:** `backend/modules/employees/employees.routes.js`, `employees.controller.js`, `employees.service.js`, `employeeDocumentValidation.js`, and `backend/shared/utils/minio.js`.

**Safety boundary:** New uploads are private-object backed, but this batch does not claim complete GAP-0037 closure. Existing employee photo data was not moved, changed or deleted. No tests/test-file edits, CI dispatch, database access, SQL/DDL, migration, data copy, deployment, production operation, main change or merge.

### Batch 38 — GAP-0002 authenticated Operational route-context source review (2026-12-21)

| Scope | Source-level finding | Disposition |
|---|---|---|
| Mounted Operational route groups | Re-read the current server mount tree and inspected the route entrypoints for Employees, Attendance, Leave, Payroll, Compliance, Dashboard, Recruitment, Performance, Training, Assets, Expenses, Reports, Roles, Settings, Audit Logs, Automation root, Automation Management, and both notification configuration route families. The 17 router-level groups apply `auth` followed by `requireCompanyContext`; the two notification route families apply both guards to every declared endpoint. | No missing company-context guard was identified in this bounded route-entrypoint review. |
| GST automation | The separately mounted GST router also applies `auth`, `requireCompanyContext`, and the Compliance module entitlement before its route handlers. | Included in the authenticated Operational route boundary. |
| Public candidate onboarding | The candidate-onboarding router intentionally does not use Operational user auth/company middleware; it is a separate signed candidate-session flow and derives ownership through the Central candidate session. | Do not force Operational user middleware onto this public candidate flow; continue auditing its signed-session ownership separately. |
| Operational session middleware | `tenantSessionMiddleware` is intentionally a no-op for Operational RLS. Operational company isolation remains dependent on the company-scoped service/query boundary; Central RLS is separate. | No claim of Operational RLS protection or full model-path certification. |

**Evidence paths:** `backend/server.js`, `backend/shared/middleware/auth.js`, `backend/shared/middleware/requireCompanyContext.js`, `backend/shared/middleware/tenantSession.js`, `backend/shared/utils/tenantResolver.js`, and the route entrypoints listed above.

**Impact boundary:** This review covers authenticated route-group entry guards only. It does not prove every controller/service query, nested child reference, worker, queue, raw SQL, import/export or report query is company-scoped. The 87-model matrix remains 70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED. GAP-0002 remains OPEN P0.

**Disposition:** Source review only; no application code correction was justified by this route-entrypoint slice. Code changed: none. No tests run, no test files edited, no CI/workflow deliberately triggered or used as verification. No database/catalog access, SQL/DDL, migration, copy, deployment, production operation, `main` change or merge.

### Batch 39 — GAP-0002 Operational service/query ownership audit tranche (2026-12-21)

| Surface reviewed | Source evidence | Result |
|---|---|---|
| Expense claims and receipt access | backend/modules/expenses/expenses.service.js: findCompanyExpenseClaim uses parameterized SQL joining expense_claims.employee_id to employees.id and requires authenticated company_id plus active employee row before loading claim/items or receipt metadata. List queries derive employee IDs from the authenticated company. Receipt object keys are independently company-prefix validated. | No cross-company claim/receipt path identified in this reviewed service. The ownership helper/read and later child lookup are separate statements; concurrency/immutability evidence remains a separate concern. |
| Attendance and regularization | backend/modules/attendance/attendance.service.js: check-in/out validate Employee by id + company_id; attendance reads/updates use the employee-company relation; shift lookups require related Shift company and exclude deleted assignments; regularization list/decision SQL joins Employees and binds company. | No direct cross-company read/write found in the inspected methods. |
| Shift assignment lifecycle | backend/modules/settings/settings.service.js: target Shift is loaded by id + company_id; every Employee ID is resolved under the same company; existing assignments are checked through their related Shift company before replacement. | No foreign Employee or Shift accepted by the inspected assignment flow. |
| Assets | backend/modules/assets/assets.service.js: asset CRUD is company-bound; optional Branch and Employee references are validated against company; allocation/return transactions revalidate asset and Employee. Asset list hydrates Employee identities through a company-filtered lookup and suppresses allocations whose Employee is not in that company. | No cross-company disclosure path identified in this service sample. |
| Payroll | backend/modules/payroll/payroll.service.js: payroll runs bind to company; employee, payslip and publication-delivery reads/writes use company or Employee-company relations; bonus and leave-encashment ownership preflights validate referenced Employees/leave types before mutation. | No direct cross-company access found in the reviewed query sample; complete payroll lifecycle and all concurrent reassignment cases are not certified. |
| Automation tasks | backend/modules/automation/automation.routes.js and automation.queue.js: task list/detail/mutations bind company_id; worker requires explicit Operational DB handle and company identity; child log/screenshot writes use the existing company-task lock helper. | No new missing company predicate found in the inspected active paths. |
| Operational company context | auth.js, requireCompanyContext.js, tenantResolver.js: JWT tenant/company identity is resolved separately; active user membership, role ownership and linked Employee company are rechecked before Operational route execution. | Context gate is present, but does not substitute for per-query ownership enforcement or Operational RLS. |

**Audit outcome:** This tranche did not establish a new, sufficiently evidenced cross-company source defect requiring a safe code correction. It is a bounded source audit, not a certification. The 87-model ledger remains **70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED**; GAP-0002 and Issue #18 remain **OPEN P0**.

**Residual proof required:** Complete all 87 model paths across mounted controllers/services, workers/queues, scheduled jobs, raw SQL, imports/exports and report joins; reconcile the 17 unassessed/legacy/global models with owner-approved dispositions; inspect actual PostgreSQL constraints and policies only through a separately authorized, non-production evidence process; and obtain the required restricted non-owner two-company evidence. No production DB/catalog access, SQL/DDL, migration, copy, deployment or customer-data action was performed.

**Disposition:** Source-code audit/documentation only; no application code correction in this tranche. No tests run, no test files edited, no CI/workflow deliberately triggered or used as verification. No main change or merge.


### Batch 40 — GAP-0037 replacement ownership and legacy-read hardening (2026-12-21)

- Re-audited the current branch source against the Batch 37 register claims. Found that the current `employees.service.updatePhoto` implementation did not actually validate the incoming MinIO key, serialize concurrent photo replacements, or retire the previous same-company object, despite the prior batch note describing those protections.
- Corrected `updatePhoto`: rejects any new object key not matching the authenticated company’s `employee-photos/{UUID}.{extension}` format; locks the company-owned active Employee row with PostgreSQL `FOR UPDATE`; performs a company/deleted-state-bound update; records storage-type audit metadata without logging the raw object key; and best-effort deletes only a previous object key independently validated as belonging to the same company. Cleanup failure is logged without rolling back the already-committed employee reference.
- Controller now maps invalid photo-storage ownership to a validation response. Failed DB updates still trigger best-effort cleanup of the newly uploaded unreferenced object.
- Legacy local-photo reads now reject empty or oversized files above the existing 5 MiB photo limit before reading them into memory.
- Existing `jimp` dependency is not sufficient as-is for an all-format metadata-stripping change: the Jimp documentation states its default build does not include WebP support, and single-image `Jimp.read` loads only the first frame of an animated GIF. A correct implementation must explicitly preserve GIF frames and add/lock a WebP-capable format plugin or select another compatible processor. No format was silently removed and no metadata-stripping code was guessed into production source.
- Source commits: `49097ebc83c2cde5537090b3ef86e63a7f0aaecc`, `68278783bef561ac37845bdf053c79021505051f`, `ee8cca88d871e02c58b94456ca6fe607cce1d79d`.
- **GAP-0037 remains PARTIAL / OPEN.** Outstanding: image metadata/EXIF sanitization across JPEG/PNG/WebP/GIF while preserving animation; explicit employee notice/consent and withdrawal behavior; retention/deletion schedule and legal/product owner approval; approved migration/copy plan for historical local photos; and live MinIO/ClamAV/deployment evidence. No historical photo was copied, changed or deleted.

**Disposition:** Source corrections committed; not tested (owner instruction). No tests run, no test files edited, no CI/workflow deliberately triggered or used as verification. No database access, SQL/DDL, migration, object copy, deployment, production operation, main change or merge.


### Batch 41 — GAP-0002 Operational user/role authorization freshness and mutation serialization (2026-12-22)

- `requireCompanyContext.js` now loads the active role name and permission document from the selected Operational database and replaces JWT role/permission claims before route-level permission middleware executes. Role changes therefore take effect on the next protected request, and stale or forged role/permission claims are not treated as the source of current authorization.
- `roles.service.js` now locks company-scoped role rows before update/delete; role deletion and assignment share the same destination-role lock so a role cannot be soft-deleted between validation and assignment. Assignment also locks and revalidates the target user under the authenticated company and uses a conditional company/deleted-state-bound update. Its response selects only non-secret user fields and omits password hashes, 2FA secrets and token-version state.
- Source commits: `24dc8e50` (role mutation serialization), `68ea82f5` (locked update field preservation), `635213ba` (live Operational role/permission resolution).
- **GAP-0002 remains OPEN P0.** This is a bounded users/roles source correction only; it does not certify the auth, password-reset, OTP, blacklist, worker, raw-SQL or full 87-model access matrix. The model ledger remains 70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED.

**Disposition:** Code changed — not tested (owner instruction). No test files edited, tests or CI/workflows run, database/catalog queries, SQL/DDL, migrations, production/customer data access, deployment, `main` change or merge.

### Batch 42 — GAP-0002 notification recipient ownership hardening (2026-12-22)

- Re-read the notification side-effect service paths after the authenticated route and service ownership tranches.
- Found that `notifyLeaveDecision` selected the in-app account by `company_id + employee_id`, but sourced the outbound email, SMS phone number and displayed employee name from the nested `application.employee` relation without independently proving that Employee belonged to the authenticated company. A stale or corrupted cross-company child reference could therefore disclose leave-decision metadata to a foreign Employee contact.
- Corrected the notification path to re-resolve the Employee using `id + company_id + deleted_at IS NULL` and select only the identity/contact fields required for notification. If the Employee is not owned by the authenticated company, the notification now fails closed. The in-app user lookup is then bound to that verified Employee ID and company. The nested Employee relation is no longer used as a recipient source.
- Source commit: `cbc8c366d5a9700e7138245092f37a7181c9fa8d` — `backend/modules/notifications/event-notifier.service.js`.

**Disposition:** One concrete outbound-notification ownership defect corrected in source. Not tested (owner instruction); no test files edited or run. This is a bounded notification-side-effect correction, not full GAP-0002 certification. The 87-model matrix remains 70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED. No database/catalog access, SQL/DDL, migration, data copy, deployment, production operation, `main` change or merge.

### Batch 43 — GAP-0002 payroll report department ownership filter (2026-12-22)

- Reviewed the Reports controller after the notification-side-effect tranche.
- Found an asymmetry in payroll summary filtering: the employee relation was scoped to the authenticated company, but when a caller supplied `departmentId`, the nested Department relation was filtered only by ID. Attendance summary already checked Department ownership. A stale/corrupted cross-company `employees.department_id` reference could therefore influence payroll-report filtering through a foreign Department identifier.
- Added the same company ownership predicate to the Payroll summary Department relation filter. The Employee remains scoped to `company_id` and non-deleted state; when a department filter is supplied, its Department must also belong to the authenticated company.
- Source commit: `7d9972e1238447fff44babc631e8e881ef8fdb72` — `backend/modules/reports/reports.controller.js`.

**Disposition:** One concrete nested-reference ownership gap corrected in source. Not tested (owner instruction); no test files edited or run. GAP-0002 remains open and this is not full certification. Model matrix status unchanged: 70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED. No schema or data changes, migrations, deployment, `main` changes or merge.

### Batch 44 — GAP-0002 employee service source integrity repair (2026-12-22)

- The employee service file on the working branch contained a malformed duplicate tail after its completed `module.exports = employeeService;` statement. The trailing fragment began with an orphaned `, 'i');` and then repeated a partial employee-photo-consent/storage implementation through a second export. This made the JavaScript module syntactically invalid and left duplicated, unreachable service source in the file.
- Confirmed the canonical module boundary: the first export follows the complete employee service object, including the branch's active employee photo, bank-account, document, login and import operations. The malformed content after that export was removed; the valid service body was retained.
- Source commit: `8426ee1210c6228708d72fa86d045bb6d10881a5` — `backend/modules/employees/employees.service.js`.

**Disposition:** Removed malformed duplicate source tail. Not tested or syntax-checked (owner instruction to defer verification); no test files edited or run. The repair restores a single module export and removes the orphaned fragment. GAP-0002 remains open; this is not a verification or certification claim. No schema/data changes, migrations, deployment, `main` changes or merge.

### Batch 45 — GAP-0002 payroll current-salary lookup ownership (2026-12-22)

- Continued source review through Employee import/export and Payroll salary lifecycle operations.
- Found that `setEmployeeSalary` validated the target Employee and Salary Structure against the authenticated company, but its lookup for the existing open-ended salary row used only `employee_id + effective_to IS NULL`. It then used that row's effective date to choose the update/close path. A malformed cross-company Salary Structure relation on that row could influence the authenticated company's salary mutation flow.
- Scoped the current salary lookup through both related ownership boundaries: Employee must belong to the authenticated company and be non-deleted, and Salary Structure must belong to the same company and be non-deleted. The subsequent update paths already carry the corresponding ownership predicates.
- Source commit: `8e8287facc2464c63f0f67bae2fb9b16402acc15` — `backend/modules/payroll/payroll.service.js`.

**Disposition:** One current-salary relation ownership gap corrected in source. Not tested or syntax-checked (owner instruction); no tests or CI run. No schema/data changes, migrations, deployment, `main` changes or merge. GAP-0002 remains open pending full path review and later verification.

### Batch 46 — GAP-0002 Employee lifecycle salary-revision ownership (2026-12-23)

- Continued the bounded Operational service review into the separate Employee Lifecycle transfer/promotion salary-revision path.
- Found that the current salary lookup checked the selected Salary Structure's company only after retrieval, while the subsequent close operation updated every open-ended salary row for the employee by scalar employee ID. If a corrupted foreign Salary Structure reference coexisted with a valid current row, the mutation could close that foreign-linked row as part of the authenticated company's salary revision.
- Scoped both the lookup and close operation through the Employee's authenticated company/non-deleted state and the Salary Structure's same-company/non-deleted state. The close now also requires exactly one affected row before the new salary revision is created.
- Source commit: `00ecbcaa27ae3aad84fa6ab0c0f4c4ebf25e9c65` — `backend/modules/employees/employees.lifecycle.service.js`.

**Disposition:** One concrete salary-revision ownership gap corrected in source. Code changed — not tested (owner instruction); no test files edited or run. GAP-0002 remains OPEN P0; this is not full 87-model certification. No schema/data changes, migrations, database/catalog access, deployment, `main` changes or merge.

### Batch 47 — GAP-0157 payroll bonus amount projection correction (2026-12-23)

- Continued the Payroll run processing review under the recorded bonus ownership/reprocessing workstream.
- Found a projection/use mismatch: the ownership preflight selected only bonus `id` and `employee_id`, but the payroll calculation then summed `b.amount` from those same rows. Because `amount` was not selected, the bonus map could not include the configured bonus amounts in payslip calculations.
- Kept the ownership-first boundary: validate the identifier-only bonus set against active employees in the authenticated company, then load amounts in a second query constrained by the same payroll run, the validated bonus IDs and the company-owned active Employee relation. The second query must return the full preflight row count or the transaction fails closed.
- Source commit: `b4a2566c73c6af57b34f4066302cd1c7397e086b` — `backend/modules/payroll/payroll.service.js`.

**Disposition:** One concrete payroll calculation defect corrected in source. Code changed — not tested (owner instruction); no test files edited or run. GAP-0157 remains pending authorized verification; GAP-0002 remains OPEN P0. No schema/data changes, migrations, database/catalog access, deployment, `main` changes or merge.

### Batch 48 — GAP-0002 payroll salary-row ownership and state integrity (2026-12-23)

- Continued the Payroll service review beyond the current-salary setter into manual payslip LOP recalculation and salary replacement.
- Manual LOP recalculation now constrains the selected Employee Salary through both the authenticated company-owned active Employee and same-company active Salary Structure relations.
- Salary replacement no longer silently ignores malformed/foreign open-ended salary rows while selecting a company-owned row. It inspects the complete open-row set, fails closed if more than one current row exists or any row has a foreign/deleted Employee or Salary Structure relation, and requires exactly one affected row when closing the observed current salary.
- Source commit: `94c086c02258a6c6c1df7c53820dd879685fb2c5` — `backend/modules/payroll/payroll.service.js`.

**Disposition:** Additional payroll salary ownership/state safeguards committed. Code changed — not tested (owner instruction); no test files edited or run. GAP-0002 remains OPEN P0; no model is certified by this tranche. No schema/data changes, migrations, database/catalog access, deployment, `main` changes or merge.

### Batch 49 — GAP-0009 performance goal approval authorization boundary (2026-12-23)

- Continued the recorded RBAC/action-permission review into the Performance module.
- Found that the self-service `PUT /goals/:id` route is authenticated but intentionally does not require the manager/HR `performance.edit` permission; the service nevertheless accepted a caller-supplied `status` field. A goal owner could therefore set `status: "approved"` through the self-edit route and bypass the separately permission-guarded approval endpoint.
- Removed status mutation from the self-edit service path. Approval remains exclusively in the dedicated `approveGoal` action, which is protected by `performance.edit` and records the approving user.
- Source commit: `ee8ed56bff8cac8eefbe9e378deef0fab6223693` — `backend/modules/performance/performance.service.js`.

**Disposition:** One concrete approval-permission bypass corrected in source. Code changed — not tested (owner instruction); no test files edited or run. GAP-0009 remains subject to broader role/API verification; no claim of full authorization certification. No schema/data changes, migrations, database/catalog access, deployment, `main` changes or merge.

### Batch 50 — GAP-0135 asset allocation lifecycle state integrity (2026-12-23)

- Continued the Asset allocation/return workflow review.
- Found that the generic asset update service accepted caller-supplied `status`, allowing an edit request to mark an asset allocated or available without creating/closing the corresponding allocation record. The allocation action also rejected only an already-allocated status, so other non-available states could be allocated. Finally, a return recorded as `lost` incorrectly changed the asset to `available`.
- Generic edits now reject status transitions; allocation is allowed only from `available`; return condition is validated against the supported values; a lost return leaves the asset in `lost` state, while damaged returns enter `under_repair`.
- Source commits: `4c5b1f3d9287dff64d5469801fa50ebe482bb231` (`assets.service.js`) and `66f15764f368d8d36094a927405cd39cb4d9daf7` (`assets.controller.js`).

**Disposition:** Asset state transitions are now bound to the dedicated allocation/return actions. Code changed — not tested (owner instruction); no test files edited or run. GAP-0135 remains pending authorized verification. No schema/data changes, migrations, database/catalog access, deployment, `main` changes or merge.

### Batch 47 clarification — payroll bonus schema shape (2026-12-23)

- A subsequent static schema cross-check confirmed `payroll_bonuses` intentionally has no Prisma Employee relation. The second amount-loading query therefore uses the already validated company Employee ID set (`companyEmpIds`) together with the preflight bonus IDs and payroll-run ID; it does not reference a nonexistent relation.
- Corrective source commit: `fc197c690d2fcf08691ac42a2359db35121128d8` — `backend/modules/payroll/payroll.service.js`.
- This is a source/schema consistency correction only; no tests or Prisma validation were run, per owner instruction.

### Batch 51 — GAP-0002 notification identity resolution hardening (2026-12-23)

- Continued the notification side-effect review after the leave-decision recipient correction.
- Employee login-created/login-toggled notifications previously followed the nested Employee → User relation without independently constraining the User to the authenticated company. These paths now resolve the active Employee first, then resolve its User using `company_id + employee_id`; foreign linked users are not used as notification recipients.
- Expense-decision notification now stops if the claim's Employee cannot be resolved as an active Employee in the authenticated company, rather than independently selecting a same-company User by an unverified scalar employee ID.
- Password-change notification no longer reads a nested Employee relation from the User row. It resolves the employee name through `employee_id + company_id + deleted_at IS NULL` before including that name in the outbound email.
- Source commit: `5caf7c79f17921f5a00cb4d1a3bfb7bec1e7224e` — `backend/modules/auth/auth.routes.js`. The related login/expense recipient changes were committed in the preceding notification source tranche as `151bc62c5ee9652fbbc88fbff4ef5c1b43f64c49` — `backend/modules/notifications/event-notifier.service.js`.

**Disposition:** Cross-company nested identity lookups were removed from the reviewed notification paths. Code changed — not tested (owner instruction); no test files edited or run. GAP-0002 remains OPEN P0 and this is not exhaustive notification-path certification. No schema/data changes, migrations, database/catalog access, deployment, `main` changes or merge.

### Batch 52 — GAP-0002 leave notification parent-reference ownership (2026-12-23)

- Continued the review of leave-decision notification payloads.
- After independently resolving the Employee under the authenticated company, the notification still took the leave-type display name from the nested `application.leave_type` relation. A corrupted cross-company leave-type reference could therefore supply foreign parent metadata to the outbound message.
- The service now resolves the leave type by `application.leave_type_id + company_id + deleted_at IS NULL` and suppresses the notification if the parent cannot be resolved inside the authenticated company.
- Source commit: `ee4f756d519458776a13e0ed4a1d36d18bf85d76` — `backend/modules/notifications/event-notifier.service.js`.

**Disposition:** One remaining nested parent identity lookup corrected in the reviewed leave-notification path. Code changed — not tested (owner instruction); no test files edited or run. GAP-0002 remains OPEN P0. No schema/data changes, migrations, database/catalog access, deployment, `main` changes or merge.

### Batch 53 — GAP-0118 onboarding-draft linked Employee fail-closed reads (2026-12-23)

- Continued the linked-employee ownership review in the Employee onboarding-draft service.
- The draft detail path previously returned all saved onboarding steps even when its linked Employee could not be locked as an active Employee owned by the authenticated company; it merely nulled the returned employee ID. The draft list similarly hid the foreign employee ID but still derived and returned the person's name from saved step data.
- Detail reads now return no draft when a non-null linked Employee fails the company/active-state check. List reads omit drafts whose linked Employee is not owned by the authenticated company, rather than exposing step-derived personal names.
- Source commit: `fbc5611c4fddca58a79cd1d9c603f00d3c1c77de` — `backend/modules/employees/employees.extended.service.js`.

**Disposition:** Foreign/orphan linked Employee records now fail closed on onboarding-draft reads. Code changed — not tested (owner instruction); no test files edited or run. GAP-0118 remains pending authorized verification; GAP-0002 remains OPEN P0. No schema/data changes, migrations, database/catalog access, deployment, `main` changes or merge.

### Batch 54 — GAP-0002 payroll parent-ownership concurrency hardening (2026-12-23)
**Scope:** Payroll run projection reads leave-encashment and bonus rows whose legacy schema stores scalar employee/leave-type identifiers without declared Prisma relations or company columns. The existing identifier preflight rejected foreign ownership, but did not hold the referenced parent rows stable through subsequent amount reads and payroll mutations.
**Disposition:** Added deterministic, transaction-bound PostgreSQL `FOR SHARE` locks for the referenced company-owned Employee and Leave Type rows before ownership is accepted. This prevents concurrent parent-company reassignment/deletion from racing the encashment and bonus ownership preflight while payroll processing uses those scalar references. Source changed in `backend/modules/payroll/payroll.service.js`; no test files edited and no tests/CI run (owner instruction). This is a bounded concurrency safeguard, not proof of complete payroll or GAP-0002 isolation. GAP-0002 remains OPEN P0; model matrix remains 70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED. No DB/catalog access, schema/data changes, migrations, deployment, `main` changes or merge.

### Batch 55 — Payroll processed-run recalculation state transition (2026-12-23)
**Disposition:** Corrected a state-predicate mismatch in `processRun`. The service accepts both `draft` and `processed` runs and atomically claims the observed state as `processing`, but its final conditional update previously required `draft`; consequently, a valid recalculation of an already processed run rolled back with `PAYROLL_RUN_STATE_CHANGED`. Finalization now requires the transaction's claimed `processing` state, matching the state transition for both supported starting states. Source changed in `backend/modules/payroll/payroll.service.js`; no test files edited and no tests/CI run (owner instruction). This is a bounded payroll workflow correction, not GAP-0002 certification. GAP-0002 remains OPEN P0; matrix remains 70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED. No DB/catalog access, schema/data changes, migrations, deployment, `main` changes or merge.

### Batch 56 — GAP-0002 payroll bonus mutation parent locks (2026-12-23)
**Disposition:** Added transaction-bound `FOR SHARE` locks on the company-owned Employee row before adding or deleting a payroll bonus. The legacy `payroll_bonuses` model stores `employee_id` as a scalar without a declared Prisma relation, so a company reassignment could otherwise race the ownership preflight and mutation. The process/delete-run paths already use the shared bonus ownership helper, which now locks the same parent rows. Source changed in `backend/modules/payroll/payroll.service.js`; no test files edited and no tests/CI run (owner instruction). This is a bounded mutation-path safeguard, not GAP-0002 certification. GAP-0002 remains OPEN P0; matrix remains 70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED. No DB/catalog access, schema/data changes, migrations, deployment, `main` changes or merge.

### Batch 57 — GAP-0002 payroll payslip edit state serialization (2026-12-23)
**Disposition:** `updatePayslip` previously read a payroll run's `processed` status and then edited the payslip without locking the run row. A concurrent `lockRun` or publication transition could change the run state after the preflight but before the payslip update. Added a transaction-bound `FOR UPDATE` lock scoped by run ID, company ID and `processed` status, followed by a fresh scoped state read before any payslip mutation. This serializes edits against state transitions and fails closed when the run is no longer editable. Source changed in `backend/modules/payroll/payroll.service.js`; no test files edited and no tests/CI run (owner instruction). This is a bounded workflow/concurrency correction, not GAP-0002 certification. GAP-0002 remains OPEN P0; matrix remains 70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED. No DB/catalog access, schema/data changes, migrations, deployment, `main` changes or merge.

### Batch 58 — GAP-0002 salary-structure assignment concurrency (2026-12-23)
**Disposition:** Salary-structure update/delete previously checked `employee_salaries` assignments and then mutated the structure without serializing against `setEmployeeSalary`. A concurrent assignment could be inserted after the count returned zero, allowing an in-use structure to be changed or soft-deleted. Converted update/delete to transactions that take a company-scoped `FOR UPDATE` lock on the structure before checking assignments. `setEmployeeSalary` now takes a matching `FOR SHARE` lock before reading components and creating/updating the employee salary row. This gives assignment and structure mutation a common lock order and closes the check-then-write race. Source changed in `backend/modules/payroll/payroll.service.js`; no test files edited and no tests/CI run (owner instruction). This is a bounded concurrency correction, not GAP-0002 certification. GAP-0002 remains OPEN P0; matrix remains 70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED. No DB/catalog access, schema/data changes, migrations, deployment, `main` changes or merge.


### Batch 59 — Employee photo migration database configuration correction (2026-12-23)
- Corrected `backend/scripts/migrate-employee-photos.js` to use the documented, dedicated `EMPLOYEE_PHOTO_MIGRATION_DATABASE_URL` rather than `DEV_TENANT_DATABASE_URL`. This aligns the runnable utility with `backend/.env.example`, its CLI help and the migration README, so a configured migration target is no longer ignored in favor of the general development tenant connection.
- Added fail-closed validation for a missing/malformed/non-PostgreSQL migration URL and a guard that rejects a target matching the configured Central database endpoint. The utility still requires an explicit company ID and matching confirmation for apply mode; dry-run remains the default.
- Source and this register entry are committed together. No test files changed, no tests or CI reruns performed, and no database was contacted; no photo rows/objects were migrated. GAP-0037 remains OPEN/PARTIAL pending the remaining consent, retention, legacy-copy and live storage/scanner verification work.

### Batch 60 — Employee photo consent service syntax repair (2026-12-23)
**Disposition:** Repaired an incomplete `withdrawPhotoConsent` block in `backend/modules/employees/employees.service.js`. The legacy local-photo cleanup regular expression had been cut off mid-string, and the `updatePhoto` method declaration was missing at the boundary; Node.js therefore could not parse the Employee service module. Restored the anchored filename validation, basename/path containment checks, ENOENT-safe legacy-file cleanup, withdrawal audit record/return, and the `updatePhoto` method boundary while preserving the existing consent check, row lock, company-scoped update and private-object cleanup logic. This is a source-code syntax/runtime-load correction; it does not migrate photo data or establish consent/retention compliance. No tests were edited or run and no CI was triggered by this change. GAP-0037 remains OPEN/PARTIAL; GAP-0002 remains OPEN P0. No database/catalog access, schema/data changes, migrations, deployment, `main` changes or merge.

### Batch 61 — Employee photo consent repair boundary correction (2026-12-23)
**Disposition:** Completed the Employee Photo Consent/Withdrawal source repair after the prior commit left the repair continuation outside the exported service object. The corrected file now keeps the legacy local-photo cleanup, consent-withdrawal audit/return and `updatePhoto` implementation inside the `employeeService` object, and leaves `module.exports = employeeService` as the final statement. The anchored image filename allowlist and path containment check are preserved. Static source-shape checks confirm one `updatePhoto` method and no orphan code after the export. No tests were edited/run and no workflow was manually rerun; no database, migration or deployment operation. GAP-0037 remains OPEN/PARTIAL; GAP-0002 remains OPEN P0.

### Batch 62 — Manual LOP rejects corrupted foreign salary assignments (2026-12-23)
**Disposition:** Hardened `updatePayslip` manual LOP recalculation. The previous salary lookup filtered out foreign/deleted salary structures at query time, which could silently ignore a corrupted overlapping `employee_salaries` assignment and proceed using another valid row. The lookup now retrieves all effective salary rows for the company-owned Employee, validates every linked salary structure, and fails closed with `INVALID_EMPLOYEE_SALARY_OWNERSHIP` if any overlapping row references a foreign or deleted structure; only then is the newest salary selected for calculation. This is a source-level ownership correction; no test files edited/run and no CI manually rerun. No DB/schema/migration/deployment operations. GAP-0002 remains OPEN P0.

### Batch 63 — Platform billing employee-cap validation (2026-12-23)
**Disposition:** Added `employee_cap` to the allowlisted Platform Admin tenant-pricing update fields and validate it as a positive whole number from 1 to 1,000,000. The Central Prisma model already contains `tenant_pricing_configs.employee_cap`, and the existing PostgreSQL integration contract expects this field to be editable; the validator previously rejected it as unsupported, returning HTTP 400 before the pricing/audit transaction. No tests were edited/run and no CI was manually rerun. No database, schema, migration or deployment operation. GAP-0002 remains OPEN P0.

### Batch 64 — Preserve Platform Admin identity for suspended-tenant recovery (2026-12-23)
**Disposition:** Fixed a recovery-path authorization defect exposed by the PostgreSQL HTTP registration integration. The auth middleware and `authService.getCentralPrincipal` both required `tenants.is_active = true` while resolving a Central Platform Admin. After a tenant was suspended, this erased the admin identity before the guarded activation route could run, returning 403 and preventing recovery. Platform Admin resolution now continues to require an active Central index membership, a ready storage target, an existing non-deleted tenant and an exact tenant/user/principal binding, but no longer requires the tenant itself to be active. This keeps ordinary tenant users distinct from the Central `is_platform_admin` privilege and permits an already-authenticated Central Platform Admin to reactivate a setup-complete suspended tenant. No tests edited/run or CI manually rerun; no DB/schema/migration/deployment operation. GAP-0002 remains OPEN P0.

### Batch 65 — Scope suspended-tenant recovery exception to Platform Admin lookup (2026-12-23)
**Disposition:** Tightened Batch 64 so the suspended-tenant exception applies only to `getCentralPrincipal` and the Platform Admin auth middleware. Restored the active-tenant requirement on ordinary `lookupEmail`, so suspended tenants remain excluded from normal tenant login discovery. The Platform Admin principal lookup still requires an active Central membership, ready storage, non-deleted tenant and exact principal binding, but no longer requires `tenants.is_active = true`. This preserves recovery authority without broadening ordinary tenant authentication. No tests edited/run or CI manually rerun; no DB/schema/migration/deployment operation. GAP-0002 remains OPEN P0.

### Batch 66 — Operational ownership inventory adds employee photo consents (2026-12-23)
**Disposition:** Reconciled the current Operational Prisma schema with the production migration ownership manifest and model verification matrix. `employee_photo_consents` has a direct `company_id` and is now explicitly classified as `direct` / `NEEDS_RECHECK`; the inventory is 88 models (39 direct, 34 relation-inherited, 14 schema-unlinked plus the companies root; status 71 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED). Updated the migration manifest snapshot to the current schema/matrix blobs. The existing test file still hard-codes the former 87-model expected lists/count; it was deliberately not edited under the no-test-edits instruction, so its two inventory assertions remain a known test-fixture blocker until separately authorized. No test files edited/run, no DB/schema/migration/deployment operation. GAP-0002 remains OPEN P0.

### Batch 67 — Repair migration manifest syntax and align 88-model inventory tests (2026-12-23)
**Disposition:** Corrected the accidental doubled object opener before `employee_documents` in `tenantMigrationModelManifest.js`, which caused both PostgreSQL tenant migration inventory integration and the backend test suite to fail during module parsing. Updated the direct-ownership expected set to include `employee_photo_consents`, and changed schema/matrix cardinality assertions and test description from 87 to 88. The matrix itself already contains all 88 schema models; the test now verifies exact one-to-one coverage. No tests run in this commit; CI will provide validation. No production database/schema/migration/deployment operation. GAP-0002 remains OPEN P0.

### Batch 68A — Align Employee, Asset and candidate-onboarding fixtures (2026-12-23)
**Disposition:** Corrected Asset return validation ordering so invalid return conditions are rejected before allocation mutation; updated the concurrent-state test to supply a valid condition and Asset deletion test to use the required transaction mock. Updated Employee lifecycle fixtures to model the transaction-bound Employee `FOR SHARE` lock and candidate-onboarding fixtures to resolve an active company before invite touch. No tests run in this commit; CI will validate. No production DB/schema/migration/deployment operations. GAP-0002 remains OPEN P0.

### Batch 68B — Align auth, automation and employee-service fixtures (2026-12-23)
**Disposition:** Updated auth tests to use distinct Operational `companyId` and Central `centralTenantId`, and marked disposable Central auth tenants active with ready storage so the real Central principal lookup can resolve them. Updated forgot-password static contract to the transaction-bound reset-token write. Automation worker fixture now supplies the required originating user, company/user/task records and a scoped Central principal stub, restoring the original function after the test. Employee soft-delete fixture now mocks the conditional `updateMany` contract. No tests run in this commit; CI will validate. No production DB/schema/migration/deployment operations. GAP-0002 remains OPEN P0.

### Batch 68C — Update photo, payroll, migration-guard and training contracts (2026-12-23)
**Disposition:** Updated Employee Photo route tests to verify the current consent-gated `getPhotoSource` read path and private MinIO upload/cleanup contract rather than removed local-disk upload behavior. Updated migration guard expectation to the explicit one-PostgreSQL-provider error; password-reset route tests now assert the tenant-choice and transaction-bound reset write; Payroll LOP fixture mocks the processed-run row lock and overlapping salary `findMany`; Training fixtures now match soft-delete scoping and company-user validation. No tests run in this commit; CI will validate. No production DB/schema/migration/deployment operations. GAP-0002 remains OPEN P0.

### Batch 68D — Align role and settings transaction fixtures (2026-12-23)
**Disposition:** Updated role assignment/removal unit tests to model transaction-bound raw row locks, conditional user assignment and company-scoped in-use counts. Updated Department, Shift, Designation and Branch deletion fixtures to exercise the actual `$transaction` / `updateMany` soft-delete contract and active-company employee counts. Assertions now include soft-delete predicates. No tests run in this commit; CI will validate. No production DB/schema/migration/deployment operations. GAP-0002 remains OPEN P0.

### Batch 69A — Align recruitment, performance and payroll transactional tests (2026-12-23)
**Disposition:** Updated recruitment unit/integration fixtures to provide company-owned actors required by requisition creation, candidate conversion and interview feedback; feedback tests now use the transaction-bound write path and expect active same-company interviewer filters. Added disposable Company A role/user fixtures to the PostgreSQL recruitment ownership suite and cleaned them up. Updated Performance cycle activation, finalization and goal-approval mocks for transactional reads/writes. Updated salary-structure update/delete fixtures for parent row locks and conditional soft-delete. Tightened the onboarding-draft integration expectation: a foreign linked Employee makes detail unavailable and removes the draft from the company list, rather than returning any draft details. No tests run in this commit; CI will validate. No production DB/schema/migration/deployment operations. GAP-0002 remains OPEN P0.

### Batch 69B — Fail closed on corrupted salary links and complete transactional mocks (2026-12-23)
**Disposition:** Hardened Employee promotion salary validation: it now loads all current salary rows for the company-owned Employee, rejects multiple current rows, and explicitly rejects any foreign/deleted Salary Structure instead of filtering the corrupt relation away. Updated lifecycle mocks for conditional employee/salary writes and salary-row lookup; updated Payroll LOP mocks for `updateMany`; updated candidate-conversion mocks for conditional candidate/requisition updates. Updated the onboarding-draft unit contract to assert foreign-linked draft details are not returned and drafts are omitted from company lists. No tests run in this commit; CI will validate. No production DB/schema/migration/deployment operations. GAP-0002 remains OPEN P0.

### Batch 69C — Correct ownership regression, notification and list-count fixtures (2026-12-23)
**Disposition:** Updated holiday deletion test for the conditional `updateMany` contract; Employee bank/document ownership tests now exercise the transaction-bound `FOR SHARE` lock and assert that a foreign Employee fails before child lookup. Payroll bonus tests now assert the raw Employee lock blocks a foreign reference before Employee lookup/deletion. Updated notification read test to require `notify_inapp=true` and corrected Settings/Training list fixtures to assert only the actual Prisma `where` object (keeping `select` separate). No tests run in this commit; CI will validate. No production DB/schema/migration/deployment operations. GAP-0002 remains OPEN P0.

### Batch 69D — Correct recruitment actor, appraisal error and salary soft-delete assertions (2026-12-23)
**Disposition:** Added the missing same-company user delegate to the accepted requisition-creation unit fixture. Updated the PostgreSQL performance integration to expect the service's explicit `CYCLE_NOT_FOUND` for a foreign cycle. Updated salary-structure deletion integration to assert the documented `{ deleted: true }` service result and independently verify the persisted soft-delete timestamp, while preserving the foreign-employee non-blocking assertion. No tests run in this commit; CI will validate. No production DB/schema/migration/deployment operations. GAP-0002 remains OPEN P0.


### Batch 70 — GAP-0002 employee-shift parent ownership and lifecycle
- `settings.service.js` now takes a company-scoped `FOR SHARE` lock on the target active Shift and each active same-company Employee (deterministic ID order) before replacing current `employee_shifts` assignments. Shift deletion now takes a company-scoped `FOR UPDATE` lock before checking active assignments, serializing assignment creation against deletion.
- Employee group counts for department/designation/branch and active shift counts now exclude soft-deleted Employees.
- Employee soft-delete now closes the current `employee_shifts` assignment by setting `effective_to` in the same transaction, preserving assignment history and preventing terminated records from blocking Shift deletion.
- Commits: `97aee00e4d186f83babe06b54d2a1cde4b9dbb38`, `19cc152525dd551535aa25c337d4ff3ee1a6faa2`, `728088e0837dd2b98ee709cc65fa85460528dd60` and `3cf60c606b42a28425ff8ac427276c718f6fecdc` (`settings.service.js` / `employees.service.js`).
- Code changed — not independently tested in this tranche. No database/catalog access, schema change, migration, deployment, production operation, `main` change or merge. GAP-0002 remains OPEN P0; no model is promoted to VERIFIED by this source correction.


### Batch 71 — GAP-0002 leave mutation parent-ownership serialization
- Added a transaction-held company-scoped Employee `FOR SHARE` lock before leave application, approval, rejection and cancellation mutations. This closes the gap between the initial ownership lookup and child-record/balance writes if an Employee ownership update races the leave transaction.
- The per-employee `employee_leave_locks` row is now checked after its company-scoped `FOR UPDATE` read; a pre-existing row with a mismatched `company_id` fails closed instead of silently proceeding without the intended serialization mutex.
- Source commit: `67ce3e0ad2257c238de2c8838df061cec0351c8b`. Code changed — not independently tested in this tranche. No database/catalog access, schema change, migration, deployment, production operation, `main` change or merge. GAP-0002 remains OPEN P0; model status counts remain unchanged.


### Batch 72 — GAP-0002 leave-type policy and lifecycle serialization
- Leave application now holds a same-company active Leave Type `FOR SHARE` lock through application creation. Approval, rejection and cancellation hold the same-company Leave Type row lock while changing application/balance state.
- Leave Type update and soft-delete now run transactionally under a company-scoped `FOR UPDATE` lock, preventing policy/deletion races with in-flight leave mutations. All writes repeat the authenticated company and non-deleted predicates.
- Source commit: `991cc0be5ee5f086ab7241ed126b4e8cd2390a33`. Code changed — not independently tested in this tranche. No DB/catalog access, schema change, migration, deployment, production operation, `main` change or merge. GAP-0002 remains OPEN P0.


### Batch 73 — GAP-0002 attendance, regularization and overtime parent locks
- Added a transaction-held company-scoped Employee `FOR SHARE` lock to check-in/check-out, per-employee bulk attendance writes, attendance edits, regularization submission/approval/rejection and overtime approval. Bulk attendance now performs each employee's ownership read, shift lookup and upsert in one transaction.
- Overtime approval validates every overlapping salary assignment instead of filtering foreign/deleted Salary Structures out; ambiguous multiple overlapping assignments fail closed. Comp-off accrual locks the same-company Leave Type before changing `leave_balances`.
- Source commits: `361a127fb99dd41860196eb3f847796cdbf4a5be` and `591d774eb97d4b3e695c53610021d2984597e5a9`. Code changed — not independently tested in this tranche. No DB/catalog access, schema change, migration, deployment, production operation, `main` change or merge. GAP-0002 remains OPEN P0.


## Duplicate-file cleanup batch — generated Prisma client disposition (2026-12-24)

**Scope:** the two exact-content duplicate groups previously identified under `backend/shared/generated/central-client/`.

| Exact-content group | Files | Inspection evidence | Disposition |
|---|---|---|---|
| 1 | `client.d.ts`, `default.d.ts` | Both contain exactly `export * from "./index"`; both are generated under the custom Central Prisma client output directory configured by `backend/prisma/central.prisma`. | Retain both. Do not manually edit/delete generated Prisma client artifacts; the next `prisma generate` may recreate them and manual changes would be non-durable. |
| 2 | `edge.d.ts`, `wasm.d.ts` | Both contain exactly `export * from "./default"`. The generated `package.json` explicitly maps the `./edge` export's `types` to `./edge.d.ts` and the `./wasm` export's `types` to `./wasm.d.ts`. | Retain both. Deleting either without changing the generated package export contract would leave a broken TypeScript entry point; editing generated output is not an acceptable durable fix. |

**Result:** 2 exact-content groups inspected; 4 generated files retained; 0 files deleted; 0 content merges required. These are generator-produced compatibility/type entry points, not safe-to-delete duplicate business/source files. Generator source of truth is `backend/prisma/central.prisma`; output is `backend/shared/generated/central-client/`. The backend `postinstall` script runs `prisma generate` for both tenant and central schemas. The source import of the Central client uses the generated package directory, and the package's export map must remain internally consistent.

**Boundary:** no generated client file, schema, package export, runtime source, database, migration, test, deployment, or production data was changed. No tests or CI workflows were run. No changes were made to `main`. This batch is an evidence-based no-delete disposition: deleting these files now would create a known package/type-resolution risk rather than remove redundant business logic. Any future reduction must be implemented at the Prisma generator/source configuration level and verified against a freshly generated client before deleting artifacts.

## Duplicate-file audit — remaining same-basename groups (2026-12-24)

**Scope:** all remaining 16 same-basename groups from the 870-file repository tree were reviewed by path, content, package/configuration role and available source-reference evidence. A shared basename is not evidence of duplicate functionality. This pass is an audit disposition, not a blanket rename/delete exercise.

| Group | Paths | Evidence-based disposition |
|---|---|---|
| .gitignore | root .gitignore; backend/.gitignore | **Retain both.** Root rules cover repository-wide artifacts and generated output; backend rules cover backend-specific uploads, caches and Prisma local files. Different scopes. |
| .env.example | HRMS_Blueprint/.env.example; backend/.env.example | **Retain both.** Blueprint template documents local reference infrastructure (Postgres/Redis/MinIO); backend template documents application secrets and runtime integrations. Not interchangeable. |
| README.md | backend/db-migrations/README.md; backend/test/README.md | **Retain both.** Migration safety/target instructions versus test-suite setup and scope. |
| index.js | backend/modules/automation/index.js; backend/shared/generated/central-client/index.js | **Retain both.** Automation module entry point versus generated Prisma Central client runtime entry. Different module boundaries; generated file must not be hand-edited. |
| EmployeeImportPage.jsx | backend/modules/automation/kyc/EmployeeImportPage.jsx; frontend/src/pages/employees/EmployeeImportPage.jsx | **Retain pending separate component migration.** Both are React UI source, but the frontend page includes workbook preview and CSV parser integration while the automation/KYC copy has distinct theme/service imports and differing content. They are not byte-identical and no safe canonical import replacement is established in this pass. |
| admin.routes.js | backend/modules/platform/admin.routes.js; frontend/src/pages/admin/admin.routes.js | **Retain pending route ownership/dead-code proof.** Both contain Express router code but have materially different content, imports, middleware and route inventories. The frontend path is unusual and deserves a dedicated route-mount/import trace; same basename alone does not prove it is safe to delete. |
| platformThemeSettings.js | backend/modules/platform/platformThemeSettings.js; frontend/src/utils/platformThemeSettings.js | **Retain both.** Backend extracts/validates public theme values; frontend maps accepted values to CSS custom properties. Complementary producer/consumer responsibilities. |
| package-lock.json | backend/package-lock.json; frontend/package-lock.json | **Retain both.** Distinct package roots, dependency graphs and root package names. Merging lockfiles would break reproducible installs. |
| package.json | backend/package.json; backend/shared/generated/central-client/package.json; frontend/package.json | **Retain all three.** Backend scripts/dependencies, generated Prisma package export contract, and frontend build/dependencies are separate package boundaries. |
| schema.prisma | backend/prisma/schema.prisma; backend/shared/generated/central-client/schema.prisma | **Retain both.** Tenant operational PostgreSQL schema versus generated Central database schema. They represent separate databases and models; combining them would violate the two-client architecture. |
| railway.json | backend/railway.json; frontend/railway.json; root railway.json | **Retain all three.** Backend service, frontend static service and root/backend deployment entry have different build/start commands. Must not merge without deciding Railway service root/config selection. |
| edge.js | backend/shared/generated/central-client/edge.js; backend/shared/generated/central-client/runtime/edge.js | **Retain both.** Generated client entry wrapper versus generated runtime implementation. Same basename, different contents/roles. |
| index-browser.js | backend/shared/generated/central-client/index-browser.js; backend/shared/generated/central-client/runtime/index-browser.js | **Retain both.** Generated package browser entry versus runtime module implementation. Different import paths/roles. |
| uiConstants.js | backend/shared/utils/uiConstants.js; frontend/src/utils/uiConstants.js | **Retain both.** Backend CommonJS logging/theme constants and frontend ES module UI icon/radius constants differ in exports and intended consumers. |
| index.css | frontend/index.css; frontend/src/index.css | **Retain pending import/build confirmation.** Root-level legacy stylesheet and active-looking source stylesheet have different rules; src/index.css imports the theme token file and contains the current reset/theme-variable baseline. Removing the root copy without confirming every entry/build reference is not justified by basename. |
| ThemeToggle.css | frontend/src/components/ThemeToggle.css; frontend/src/components/common/ThemeToggle.css | **Retain pending component import migration.** Different dimensions, tokens, hover behavior and component styling; the top-level toggle and common toggle import their respective stylesheet. |
| ThemeToggle.jsx | frontend/src/components/ThemeToggle.jsx; frontend/src/components/common/ThemeToggle.jsx; frontend/src/components/ui/ThemeToggle.jsx | **Retain pending call-site consolidation.** Three distinct import paths/implementations (Lucide icons vs Unicode glyphs and differing title text). A single canonical component requires updating all consumers and validating layout/theme behavior; no such consumer migration is included in this audit-only pass. |
| AdminLayout.css | frontend/src/components/admin/AdminLayout.css; frontend/src/pages/admin/AdminLayout.css | **Retain both.** Component stylesheet owns admin shell/layout; page stylesheet supplies admin-page utility classes. Existing source references import both paths; project notes describe this split and the page-level file is not a duplicate. |

**Summary:** 16 remaining same-basename groups reviewed; 0 groups established as safe duplicate-file deletions from the available source evidence; 16 groups retained with distinct responsibilities or requiring a separate dependency migration. Together with the earlier 2 generated-Prisma exact-content groups, all 18 basename groups identified in the repository tree now have a recorded disposition. No content merge was justified: combining separate package roots, database schemas, service deployment configs, route modules or backend/frontend responsibilities would create regressions rather than consolidate duplicates.

**Follow-up candidates (not silently changed):** trace the unusual frontend admin.routes.js and root frontend/index.css references; if proven unreferenced, handle their removal as a separate narrowly scoped change. Consolidate the three ThemeToggle variants and the two EmployeeImportPage variants only with an explicit canonical component/API decision and complete import migration. No tests/CI were run, consistent with the session rules. No generated Prisma output, runtime code, schema, package lock, database, migration, deployment or production data was modified.


### Batch 74 — Platform Admin integration and compatibility audit (2026-12-24)

**Scope reviewed:** Platform Admin Dashboard, Clients, Client Detail tabs, Plans, Pricing Manager, Domains, Analytics, Marketing, Document Review, Audit Logs, Provisioning Queue, Identity Mapping, Settings; corresponding Platform Admin, Plans, Subscription/Billing, Brand/Document, authorization, Central database and tenant-host routing source.

**Root-cause consolidation:** no separate issue IDs were created for the same underlying response-envelope, billing employee-count, or company-selection problems across pages/modules. Existing GAPs were extended where the new finding is residual scope; only three genuinely distinct new root causes received new IDs.

#### Existing GAPs extended / re-opened by current source evidence

| GAP | Current disposition |
|---|---|
| GAP-0003 | Partially mitigated: PostgreSQL baseline generation and disposable PostgreSQL 16 application/parity check passed (88 tables, 92 indexes, 67 FKs), but the artifact is review-only; a canonical committed/deployable migration chain remains open. |
| GAP-0004 | Remains OPEN P0: paid shared-to-dedicated promotion still lacks full copy/reconciliation/cutover/rollback proof. Current CI integration does not exercise this flow. |
| GAP-0005 | Manual provisioning retry is present and bounded; incomplete bootstrap reconstruction remains unsupported. Audit Logs UI also omits `provisioning.retry` from its filter list (it remains visible under “All actions”). |
| GAP-0006 | Remains OPEN P0: shared/legacy backup and restore are not proven; permanent tenant deletion correctly fails closed. |
| GAP-0060 | Partial residual: `api.js` unwraps the standard response envelope and `adminApi.getStats()` returns the payload, but `AdminPlans.jsx` still reads `statsRes.data`; its statistics therefore fall back to zeros/empty values. |
| GAP-0079 | Partial residual: checkout uses actual active employee count and stores a module selection, but renewal recomputes from active tenant modules plus `tenants.max_employees`. That field is seat capacity (Free activation can set it to 999999), not live headcount. Renewal also does not exclude plan-included modules from add-on charges. Potential impact: materially inflated unpaid renewal invoices and subsequent automatic tenant suspension. No invoice was created in this audit. |
| GAP-0103 | Partial residual: tenant notification routes bind to company context, but Platform Admin Client Detail email configuration has no company selector and does not send `companyId`; multi-company tenants can receive a conflict when viewing/saving/testing SMTP. This is a UI/API selection limitation, not evidence of cross-tenant leakage. |
| GAP-0124 | Partial residual: on `app.syntern.in`/platform-root requests, tenant middleware leaves `req.db` null and auth rejects tokenVersion-bearing sessions before Central Platform Admin identity lookup. Legacy tokens with only `tenantId=companyId` can also be misused as a Central tenant filter. This affects Platform Admin API availability; it is not evidence of privilege escalation. |

#### New distinct root causes

| GAP | Priority | Finding | Evidence / boundary |
|---|---|---|---|
| GAP-0158 | P2 | AdminPlans uses all-tenant `byPlan` counts for paid-client/MRR estimates instead of active-only `byPlanActive`; plan cards read legacy `price/tag/features` fields instead of catalog `base_price_paise/badge/highlights`. | `frontend/src/pages/admin/AdminPlans.jsx`; `backend/modules/platform/admin.routes.js`; `backend/modules/platform/plans.service.js`. Source-confirmed; no AdminPlans-specific UI regression test. |
| GAP-0159 | P2 | Platform Admin module-pricing and discount save endpoints persist raw request JSON without server-side schema/range validation. Invalid config can be stored and later cause checkout calculation failures. | `backend/modules/platform/plans.routes.js`; `backend/modules/platform/plans.service.js`; `backend/test/plan-pricing.test.js`; `backend/test/platform-plan-transaction.test.js`. Existing tests cover calculator/transaction paths, not invalid save-payload rejection. |
| GAP-0160 | P2 | Custom-domain mappings can be stored and routed without DNS ownership verification or SSL certificate readiness/provisioning. The UI labels mappings unverified; no verified-live transition was found. This is a lifecycle/control gap, not a confirmed exploit. | `frontend/src/pages/admin/AdminDomains.jsx`; `backend/modules/platform/admin.routes.js`; `backend/shared/middleware/tenant.js`; `backend/modules/platform/brand.routes.js`. No DNS/SSL or live-domain operation performed. |

#### Positive controls confirmed in source

- Platform Admin privilege is derived from the Central `is_platform_admin` identity; tenant `Admin`/`super_admin` role names alone do not grant access.
- Cross-tenant subscription administration, plan administration, tenant administration and document-review routes use the shared Central-derived Platform Admin guard.
- Platform settings recursively mask secret-bearing values; SMTP/SMS/GST settings use encrypted secret storage paths.
- Company document upload validates accepted file signatures, fails closed on ClamAV/storage configuration, stores private MinIO objects under tenant prefixes, and review downloads validate the document row's tenant prefix before presigning.
- Provisioning retry is lease-bounded and does not recreate missing company/user/password records.
- Permanent deletion remains blocked until backup/restore readiness is proven.

#### Automatic CI evidence and verification boundary

- PR #34 application-source head before documentation commit `16c37c9edc5dba3fae3202d7190e668dcdedc513`: `3f7a246deff391810ced441db800af61c1753aef`. Automatic Backend Tests: **passed**. Tenant Migration PostgreSQL Integration: **passed**, including Platform Admin audit RLS and provisioning-queue integration. Supabase preview was skipped.
- Application source baseline: `b6350690f3dc79a4595c5b50144ec771884b9861`. Frontend Build passed, including 11 frontend UI/browser tests. PR #34 contains no frontend source changes, so this evidence is reused rather than repeated.
- PostgreSQL baseline-generation workflow `51333536108` passed on the same application source baseline and uploaded a review-only artifact; this is not a committed deployment migration chain.
- Automatic CI on documentation commit `16c37c9edc5dba3fae3202d7190e668dcdedc513` also passed Backend Tests and Tenant Migration PostgreSQL Integration. These are automatic CI results, not tests personally run in this chat. No live browser session/deployment or production database was available/used; no production data, invoices, domains, migrations or payments were touched.

#### False-positive disposition

- The earlier suspected Marketing Features/Testimonials payload mismatch is withdrawn; source does not establish a definite save failure.
- The earlier suspected zero custom-price fallback issue is withdrawn; the actual production caller passes module names as strings and does not exercise the object-only fallback path.
- No additional GAP was created for either withdrawn suspicion.

**Batch 74 result:** Platform Admin source audit findings consolidated into this single register. Existing root causes were extended rather than duplicated; three new GAPs were added for distinct root causes. No application source, test files, schema, SQL, database, migration, deployment, payment provider or customer data was changed. No manual workflow was dispatched and PR #34 was not merged.


**Additional GAP-0124 source evidence:** `frontend/src/utils/tenantDomain.js` classifies `app.syntern.in` as a platform root and therefore supplies no tenant subdomain; `frontend/src/App.jsx` mounts the `/admin` route; `backend/server.js` applies tenant middleware before Platform Admin routers; `backend/shared/middleware/tenant.js` returns with `req.db = null` on a platform-root host without `X-Tenant-Subdomain`; `tenantSessionMiddleware.js` does not attach a database; `auth.js` returns 401 when a token has `tokenVersion` but no `req.db.users` context; and `admin.routes.js` applies that auth middleware before `requirePlatformAdmin`. This chain is sufficient to identify the source-level incompatibility. Browser/runtime verification remains pending because no test deployment was connected.


### Batch 75 — Platform Admin remediation implementation (2026-12-24)

**Owner authorization:** The owner explicitly approved implementation of the recorded Platform Admin fixes and directly related regression-test additions/updates in this existing PR #34. Platform Admin remains the only active scope. No other HRMS module audit has started.

#### Implemented source changes

| Existing GAP | Implementation in PR #34 | Verification still required |
|---|---|---|
| GAP-0005 | Added `provisioning.retry` to the Platform Admin Audit Logs action filter. Full bootstrap reconstruction remains out of scope and fail-closed. | Frontend build and UI/route CI. |
| GAP-0060 | Corrected AdminPlans to consume the normalized `adminApi.getStats()` payload directly. | Frontend build and UI CI. |
| GAP-0079 | Renewal invoices now use a versioned checkout pricing snapshot (base, selected add-ons, contracted employee count, module unit/monthly amounts, bundle discount). Included modules are not charged again; `max_employees` is not used as headcount. One-time promo and prepaid tenure discounts do not recur; recurring bundle discount and GST are applied. New activations persist the snapshot in tenant pricing config; older paid tenants fall back to the latest captured subscription payment order metadata. If no valid snapshot exists, invoice generation skips that tenant for manual reconciliation rather than guessing. | Backend tests; disposable PostgreSQL integration; invoice-generation behavior remains source/test verified only until a safe disposable integration fixture is available. No real invoice/payment created. |
| GAP-0103 | Added a tenant-local operational-company list endpoint and an explicit selector in Client Detail Email Config. GET, save and SMTP test requests carry the selected `companyId`; server validates company ownership in the selected tenant DB. | Backend route contract and Frontend build; live multi-company tenant/browser test pending. |
| GAP-0124 | Central principal resolution now precedes token-version checks. On Platform Root requests, a verified Platform Admin's home tenant DB is resolved only from the Central-indexed principal to preserve revocation checks. Legacy `tenantId` company IDs are never treated as Central tenant filters; no request-host rebinding is allowed. | Tenant identity unit tests and Backend CI; full auth middleware + deployed Platform Root browser verification pending. |
| GAP-0158 | Platform plan statistics now group dynamically by the actual tenant plan slug. AdminPlans uses active-only counts for paid clients, estimated MRR/ARR, ARPU and distribution. | Backend and Frontend CI. |
| GAP-0159 | Added service-level module-pricing and discount configuration validation; invalid payloads return HTTP 400. Supported 3-month discounts are now accepted by checkout calculation and order creation. | New validation tests, pricing calculator and transaction tests; Backend CI. |
| GAP-0161 | AdminPlans reads the current catalog fields: `base_price_paise`, `badge`, `highlights`, `employee_cap`. Free zero-price plans show ₹0; custom quotes show explicitly. | Frontend build and UI CI. |

#### Deliberately not marked complete

- GAP-0160 remains OPEN: DNS ownership proof and SSL certificate readiness need a selected provider and deployment integration. No provider or infrastructure credential was assumed.
- GAP-0004 remains OPEN P0: no complete shared-to-dedicated data copy/reconciliation/cutover/rollback proof.
- GAP-0006 remains OPEN P0: backup/restore proof remains absent; permanent tenant deletion remains fail-closed.
- GAP-0003 remains partially mitigated: PostgreSQL baseline generation works on disposable PostgreSQL 16, but a canonical committed/deployable migration chain is still not established.
- GAP-0005 remains partial: retry/reclaim is bounded; incomplete bootstrap reconstruction is not implemented.
- GAP-0079 remains conditional for legacy tenants that have no valid captured checkout snapshot; they are skipped for manual reconciliation and must not receive a guessed invoice.

#### Source and regression-test files changed in this implementation batch

- Backend: `auth.js`, `tenantIdentity.js`, `billingRenewal.js`, `billing.service.js`, `payment.controller.js`, `plans.service.js`, `plans.routes.js`, new `platformPlanConfigValidation.js`, `admin.routes.js`.
- Frontend: `AdminPlans.jsx`, `AdminClientDetail.jsx`, `AdminAuditLogs.jsx`, `adminApi.js`.
- Regression tests: `billing-renewal.test.js`, `tenant-identity.test.js`, `plan-pricing.test.js`, `platform-plan-transaction.test.js`, `platform-admin-authorization.test.js`, new `platform-plan-config-validation.test.js`.

#### Verification boundary

- Changes were pushed only to the authorized PR #34 branch. No local runtime was available in this chat, so tests have not been personally executed here.
- Automatic GitHub CI must be checked against the latest source commit; do not infer success from prior source baselines.
- No production database, migration execution, deployment, live payment, live domain, SMTP delivery, or customer data was touched.
- No manual workflow dispatch/rerun was performed; push-triggered CI is automatic.
- PR #34 remains open and must not be merged without explicit owner approval.


### Batch 76 — Platform Admin edge-case hardening (2026-12-24)

**Scope:** Close two additional code-level edge cases found while reviewing the Batch 75 implementation. No new GAP IDs were created; both changes are residual hardening under existing GAP-0079 and GAP-0103.

| Existing GAP | Additional code change | Evidence / residual |
|---|---|---|
| GAP-0079 | Renewal snapshot validation now rejects malformed/coerced numeric fields, invalid plan slugs, duplicate/invalid selected add-ons, missing or non-integer captured prices, and inconsistent add-on amounts. Both the current stored snapshot and legacy captured-checkout fallback remain fail-closed. | `backend/modules/platform/billingRenewal.js`; `backend/test/billing-renewal.test.js`. Automatic Backend Tests passed on source head `8ec8f58c7f77ef70c1a48c2c7fdd268dab390f47` (run 51605563512). |
| GAP-0103 | Operational-company resolution for SMTP now excludes soft-deleted companies both for an explicitly selected company and when resolving the only available company. Deleted company IDs cannot be selected through the API, and soft-deleted rows no longer create false multi-company ambiguity. | `backend/modules/platform/operationalCompanyResolver.js`; `backend/modules/platform/admin.routes.js`; `backend/test/platform-operational-company.test.js`. Automatic Backend Tests passed (run 51605563512); Frontend Build and Platform Admin browser tests passed for the related SMTP UI (run 51605563535), both on source head `8ec8f58c7f77ef70c1a48c2c7fdd268dab390f47`. |

**Batch 76 disposition:** Two root-cause residuals hardened; no new GAP IDs. The additional checks are fail-closed and do not mutate tenant/customer data.

**Remaining code/product boundary:** GAP-0005 remains partial because safe reconstruction of missing company/admin/credential bootstrap records requires an owner-approved recovery/credential policy; the current bounded retry intentionally does not invent credentials or recreate identity records. GAP-0160 remains open because DNS ownership and certificate readiness require a selected DNS/SSL trust provider and deployment integration. GAP-0003, GAP-0004 and GAP-0006 remain separate architecture/operational blockers, not safe code-only changes in this Platform Admin batch.

**Verification:** No tests were personally run in this chat. Push-triggered Backend Tests, Frontend Build and Tenant Migration PostgreSQL Integration were automatic CI and all passed on source head `8ec8f58c7f77ef70c1a48c2c7fdd268dab390f47` (see Batch 77). No production database, migration, deployment, live payment, live DNS/SSL, SMTP delivery or customer data was accessed. PR #34 remains open and must not be merged without explicit owner approval.


### Batch 77 — Integrated verification result (2026-12-24)

The automatic GitHub Actions workflows completed successfully for application source head `8ec8f58c7f77ef70c1a48c2c7fdd268dab390f47`:

| Workflow | Result | Run |
|---|---|---|
| Backend Tests | **Passed** | `51605563512` |
| Frontend Build + Platform Admin browser tests | **Passed** | `51605563535` |
| Tenant Migration PostgreSQL Integration | **Passed** | `51605563539` |

The backend workflow completed its full `node --test` suite after disposable PostgreSQL schema setup and the configured idempotency checks. The tenant migration workflow completed migration inventory, Platform Admin audit RLS and provisioning queue PostgreSQL integration. Frontend browser tests and production build both passed.

These are automatic CI results; no workflow was manually dispatched or rerun. The latest PR head after this verification contains documentation-only commits; application source is unchanged from the verified source head above. Aggregate CI is not a blanket closure of all GAPs: runtime Platform Root browser verification, live multi-company SMTP delivery, legacy renewal records without snapshots, DNS/SSL provider integration, provisioning bootstrap reconstruction, canonical deployment migration history, promotion/cutover/rollback, and backup/restore remain as individually documented residuals.

**Batch 77 disposition:** All three authorized integrated CI workflows passed on the final application source head. No production database, production migration, deployment, live payment, live DNS/SSL, SMTP delivery or customer data was touched. PR #34 remains open and unmerged.


### Batch 78 — Platform Admin auth credential minimization (2026-12-24)

**Scope:** Reduce sensitive tenant database credential exposure in the authentication path; no new GAP ID because this is defense-in-depth hardening within GAP-0124.

- Central principal resolution now selects only the Central identity fields needed to establish Platform Admin status and the indexed home tenant.
- Tenant DB connection credentials are fetched in a separate Central query only when the identity is confirmed as Platform Admin, a token carries `tokenVersion`, and the current request does not already have the correct home-tenant DB context.
- Ordinary tenant-user authentication no longer selects tenant database URL, username, password, host or port into the auth middleware's result set.
- Added a regression contract to `backend/test/platform-admin-authorization.test.js`.
- This preserves token revocation checks; it does not bypass tokenVersion validation or trust the request hostname for database selection.

### Batch 79 — Captured payment amount binding for legacy renewal fallback (2026-12-24)

**Scope:** Harden the GAP-0079 legacy captured-checkout fallback; no new GAP ID.

- Renewal fallback now retrieves both payment-order `amount_paise` and immutable checkout metadata.
- The metadata's `price.total_paise` must be a positive safe integer and strictly equal the captured order amount before the checkout snapshot can be reconstructed.
- Missing, coerced, unsafe or mismatched captured totals cause the fallback to be rejected. The renewal job then skips invoice creation for manual reconciliation rather than guessing.
- Added regression coverage to `backend/test/billing-renewal.test.js`.
- This does not alter real payment records or create invoices.

### Batch 80 — Final integrated Platform Admin CI verification (2026-12-24)

Application source head: `2bb94da828118c50b5816f7d2fe3edca53f88a48`.

| Automatic GitHub Actions workflow | Result | Run |
|---|---:|---|
| Backend Tests | **Passed — 919 tests, 0 failures** | `51606780638` |
| Frontend Build + Platform Admin browser tests | **Passed — 11 browser tests, production build succeeded** | `51606780612` |
| Tenant Migration PostgreSQL Integration | **Passed** | `51606780640` |

The PostgreSQL integration workflow passed its migration inventory, Platform Admin audit RLS and provisioning queue integration steps. The backend suite also completed disposable PostgreSQL schema setup, idempotency checks and the full Node test suite. The frontend workflow completed the Platform Admin browser tests and production build.

These were automatic push-triggered CI runs; no manual workflow dispatch or rerun was performed. No local test execution was performed in this chat. A live deployed Platform Root browser/session test and live multi-company SMTP delivery remain pending because no staging deployment and test account are connected. No production DB, deployment, payment, DNS/SSL or customer data was used.

**Batch 80 disposition:** All three authorized integrated CI workflows passed on the final application source head. This is not blanket closure of the documented infrastructure/product blockers. GAP-0005 remains partial; GAP-0160 remains open; GAP-0003 remains partial; GAP-0004 and GAP-0006 remain open P0.


### Batch 81 — GAP-0003 / GAP-0004 / GAP-0005 / GAP-0006 implementation tranche (2026-12-24)

**Owner direction:** Complete the remaining code-level work for these four canonical GAPs before beginning any further HRMS module audit. Preserve the historical IDs and this single register; do not create duplicate findings during subsequent audits.

#### GAP-0003 — PostgreSQL migration baseline and deploy guard

- Hardened `backend/scripts/migrate-deploy.js`: a migration directory must use Prisma's 14-digit timestamp + slug format, every migration directory must contain `migration.sql`, and empty SQL files are rejected. SQL Server syntax and non-PostgreSQL migration locks remain blocked.
- Added regression coverage in `backend/test/migrate-deploy-guard.test.js` for noncanonical directories, empty SQL and incomplete migration directories.
- The existing baseline workflow passed on PR validation commit `51235a911748908da5d35ce72168a4f3e5d7640d` (run `51608645398`). It generated and applied a candidate against disposable PostgreSQL 16, then verified Prisma schema equivalence. Candidate inventory: 88 tables, 92 indexes, 67 foreign keys. Artifact SQL SHA-256: `14f1d67e2be2db8e2044cc16f33b71a298546dac5838788407eb2c4f9ac8538f`; source schema SHA-256: `0816b7bbb36e6ff94a94f227db1e851acf2de3413fa08a66ea1261fe1910564e`. The source schema blob is identical to the validated branch schema.
- **Still OPEN / partially mitigated:** do not place this candidate into the canonical deployable migration directory yet. It is an empty-database Prisma datamodel baseline, not an existing-installation upgrade/adoption plan. It does not include RLS policies, functions, triggers, grants, extensions or the required application-role/security bootstrap. Existing populated databases need per-version schema reconciliation and an explicit baseline-adoption path. No production migration was run.

#### GAP-0004 — Shared-to-dedicated paid promotion

- Revalidated that `tenantMigrationInventory.js` is read-only and returns `inventoryOnly: true` / `copyAllowed: false`; the paid-storage guard still prevents shared-schema tenants from receiving paid entitlements before a dedicated schema is ready.
- **No generic copy/cutover engine was added.** The required complete reviewed table-ownership manifest, schema/security baseline, write-quiescence or final-sync mechanism, durable resumable job state, parity proof and rollback protocol are not yet present. Implementing copy by inferred table names or partial FK paths would risk cross-tenant disclosure and data loss. The safe implementation dependency is GAP-0003 plus a completed/approved manifest. Keep checkout and post-capture activation fail-closed.

#### GAP-0005 — Provisioning retry and bootstrap recovery

- Existing bounded, lease-protected Platform Admin retry/reclaim logic verifies the existing company, active Super Admin, company/role relationship and matching inactive Central identity before activation. Added unit regression coverage in `backend/test/provisioning-recovery.test.js` for UUID/reason validation and missing/duplicate/mismatched bootstrap-state rejection.
- The repository also already contains the separate secure one-time administrator bootstrap recovery flow: `adminBootstrapRecovery.js`, public request/complete routes, frontend request/reset pages, immutable operational company mapping, Central token-digest table migration, 20-minute expiry, single-use hashed token, lease/identity checks, generic anti-enumeration response, rate limiting, token revocation on SMTP failure and refresh-session version increment. The disposable PostgreSQL integration test `backend/test/admin-bootstrap-recovery-postgres.integration.test.js` passed in CI.
- **Code-level disposition: COMPLETE for the documented supported scenario** — recovery of an existing active Super Admin whose tenant seed failed after company/user/role creation. The documented design deliberately does not recreate missing company/user/role records; incomplete or ambiguous tenant-side bootstrap remains fail-closed and requires manual support rather than guessing identity or credentials. The two additive Central SQL migrations and live SMTP configuration still need separately governed rollout; no production migration/email was performed.

#### GAP-0006 — Backup and restore

- Added `backend/shared/utils/backupRestoreService.js`: AES-256-GCM backup decryption, gzip integrity processing, strict company UUID binding, isolated `hrms_restore_*` target naming plus explicit database-name confirmation, empty-target preflight, transactional `psql` restore with `ON_ERROR_STOP`, and post-restore table/foreign-key validation.
- Added `backend/scripts/restore-backup.js` and `npm run restore:backup`. The drill CLI is explicitly disabled when `NODE_ENV=production`; it does not expose a customer-facing restore endpoint or connect to backup providers to fetch artifacts.
- Added `backend/test/backup-restore-service.test.js` and `backend/test/restore-backup-cli.test.js` for isolated-target rejection, transaction invocation, verification contract and production CLI refusal.
- **Still PARTIAL / OPEN:** no actual disposable PostgreSQL restore drill or independent source-to-restore data-parity check has yet been completed. Google Drive/OneDrive artifact retrieval, shared/legacy/Central/MinIO backup coverage, scheduler ownership/monitoring and a supported customer restore/cutover runbook remain outstanding. The permanent-deletion guard remains fail-closed.

#### Verification boundary

- Automatic CI on commit `51235a911748908da5d35ce72168a4f3e5d7640d`: Backend Tests **929 passed / 0 failed** (run `51608645394`); Tenant PostgreSQL Baseline Generation **passed** (run `51608645398`); Tenant Migration PostgreSQL Integration **passed** (run `51608645426`); Frontend Build **passed** (run `51608645423`).
- Later commits after `51235a911748908da5d35ce72168a4f3e5d7640d` added further migration-guard checks and the restore CLI; these later commits have **not** been verified by those runs. No manual workflow dispatch or rerun was performed.
- No production/customer database, migration, backup restore, deployment, payment, external provider, customer data or live credentials were accessed.
- PR #34 remains open and unmerged. The current source changes are only on the authorized branch.

**Batch 81 disposition:** GAP-0003 guard hardening, GAP-0005 recovery-state regression coverage and a non-production isolated restore implementation for GAP-0006 are in code. GAP-0004's data-copy engine and the residual operational/policy gates for GAP-0003/0005/0006 remain OPEN. Do not mark any of these four GAPs Verified Closed and do not start another module audit until their remaining code dependencies are addressed or explicitly dispositioned.


### Batch 82 — GAP-0005 scope reconciliation and GAP-0006 real PostgreSQL restore test (2026-12-24)

- Corrected GAP-0005's residual description after re-reading the actual implementation and runbook. The secure existing-administrator bootstrap recovery feature already exists and is not awaiting a new owner credential policy. Its disposable PostgreSQL integration test passed in Backend CI on commit 51235a911748908da5d35ce72168a4f3e5d7640d; log evidence: subtest "failed provisioning administrator can recover once with a short-lived email token" passed, and the full suite reported 929 passed, 0 failed, 0 skipped.
- GAP-0005 code-level scope is complete for the supported recovery case. Missing company/user/role records remain explicitly ineligible in the runbook; that is a fail-closed boundary, not a requirement to auto-create identities.
- Added `backend/test/backup-restore-postgres.integration.test.js`: on CI's disposable PostgreSQL service it creates a random `hrms_restore_*` database, encrypts a test dump using the existing AES-256-GCM envelope, invokes the actual psql restore path, checks the returned table/FK verification and asserts restored company/employee data. It drops only its own random test database in cleanup.
- This new PostgreSQL restore integration test was committed after CI run 51608645394; it is not yet covered by an automatic CI result. No local PostgreSQL/psql runtime was available in this chat. No production/customer restore or DB operation was performed.
- GAP-0006 remains partial until this integration test is run successfully and the broader provider/shared/Central/MinIO backup and recovery matrix is implemented.


### Batch 83 — GAP-0004 blocker quantification and GAP-0006 restore hardening (2026-12-24)

- Rechecked the live migration model manifest: 88 Operational models; 71 are marked NEEDS_RECHECK and 17 NOT_ASSESSED. Fourteen models have no direct company_id or declared physical ownership path (including auth OTP, regularization, comp-off, FNF, TDS, reference/global, and polymorphic/logging cases). Existing compound/logical manifests cover selected employee/parent references, but scalar actor IDs, cross-database Central references, transient auth state, global reference data, external file objects and dormant legacy models still need explicit copy/exclude/seed dispositions. This quantifies why GAP-0004 cannot safely be completed by a generic table-name copy.
- GAP-0004 remains fail-closed: no paid shared tenant is promoted until every source table has an explicit reviewed disposition, each tenant-owned row has a provable ownership path, global/reference data has a deterministic seed contract, external objects have a copy/retention contract, and the copy/cutover/rollback worker has failure-injection proof.
- Hardened the isolated restore target checks to exclude PostgreSQL's internal `pg_*` schemas (including `pg_toast`) from empty-target and post-restore object counts. Without this correction a fresh PostgreSQL database could be incorrectly rejected as non-empty. Added a regression assertion.
- Added a real disposable PostgreSQL integration test in Batch 82. It is wired into the existing Backend Tests suite through `CI_POSTGRES_ADMIN_URL`; the workflow already uses psql for migration tests. The test creates/drops only a random `hrms_restore_*` database and verifies restored company/employee data. It still awaits an automatic CI run after its addition.
- No production or customer database, restore, migration, provider, or deployment operation was performed.


### Batch 84 — Exact-head CI verification for GAP-0003/0005/0006 code tranche (2026-12-24)

- After correcting the PostgreSQL system-schema guard assertion, automatic CI passed on source head `714680fdd2c8c72471a734db4520349219e2e013`.
- Backend Tests: **934 passed / 0 failed / 0 skipped** (run `51610866977`). This includes:
  - Secure administrator bootstrap recovery PostgreSQL integration: `failed provisioning administrator can recover once with a short-lived email token` — passed.
  - Actual encrypted PostgreSQL restore integration: `encrypted PostgreSQL backup restores transactionally into an empty isolated database` — passed, including restored company/employee data.
- Tenant PostgreSQL Baseline Generation: **passed** (run `51610867052`).
- Tenant Migration PostgreSQL Integration: **passed** (run `51610866988`).
- Frontend Build: **passed** (run `51610866980`).
- The earlier Backend run `51610341665` failed one newly added static assertion (933/934); that assertion was corrected and the exact later head above passed all 934 tests. No test was skipped.
- No manual workflow dispatch/rerun. The successful runs were automatic PR CI after the code correction. No production/customer DB, migration, restore, deployment, external provider, or customer data was touched.


### Batch 86 — GAP-0004 complete 88-model ownership classification tranche (2026-12-24)

- Added manifest-driven ownership anchors for scalar child tables (regularization requests, comp-off records, TDS declarations, temporary auth tokens, FNF employee ownership, expense-claim employee ownership) and deterministic compound anchors for attendance, departments, asset allocations, compliance files, candidate onboarding invites and audit actors.
- Added explicit non-company_id dispositions:
  - `otp_store`: keyed by the exact Central tenant UUID + Operational company UUID + email prefix; inventory reports tenant rows, same-tenant/other-company rows and legacy unscoped rows separately.
  - `pt_slabs`, `lwf_rules`, `portal_urls`: global reference data with explicit seed-all-rows disposition.
  - `system_logs`, `sync_conflict_logs`: retained in shared source; mixed/global logs are not copied into one tenant's dedicated schema.
- Reclassified all 88 Operational models. The scope ledger now totals: 1 root company table, 39 direct company-scoped tables, 42 dependent tables, 1 keyed table, 3 global reference tables and 2 retained-shared tables. **Zero models remain schema_unlinked** in the reviewed model manifest. All 88 models now have a deterministic ownership or retention/seed disposition; lifecycle review statuses (71 NEEDS_RECHECK / 17 NOT_ASSESSED) remain separately visible and are not treated as unknown ownership where a path is proven.
- Added an all-88-model regression test plus keyed/global/retained disposition tests and PostgreSQL integration fixtures for OTP-prefix ownership counts.
- Removed resolved actor/filing/retained-log items from the deferred list. Remaining deferred references: 9 Operational scalar/multi-hop references (including employee Central-KYC link, attendance leave-application pairing, FNF/leave-encashment/expense payslip pairing, interview actor collections, audit polymorphic target and announcement/survey audiences) plus 12 Central cross-database identity/document/payment references.
- Exact-head automatic CI passed on source commit `355a52de933a7a29bc174f51125743eae81cb548`: Backend Tests **937/937 passed, 0 failed, 0 skipped** (run `51614941079`); Tenant Migration PostgreSQL Integration **passed** (run `51614941021`); Tenant PostgreSQL Baseline Generation **passed** (run `51614940949`); Frontend Build **passed** (run `51614940979`). The backend log confirms the all-88 ownership test, keyed/global/retained classification test and encrypted PostgreSQL restore integration passed.
- **GAP-0004 remains OPEN P0:** the ownership manifest is now complete at the model-scope level, but the copy engine, remaining 9 Operational multi-hop/actor validations, 12 Central cross-database validations, durable migration job/lease orchestration, write-quiescence/final sync, destination schema/security bootstrap, row/checksum/FK parity and rollback/cutover engine are still not implemented or proven. Keep paid activation fail-closed. No production promotion or customer data copy was performed.

### Batch 87 — Role-name authorization bypass remediation (2026-12-24)

**Scope:** GAP-0162 — a distinct authorization root cause discovered while continuing the Operational tenant-isolation / roles audit. This is not a duplicate of GAP-0002: GAP-0002 concerns cross-company data ownership; GAP-0162 concerns privilege escalation within a company through a mutable role display name.

- `backend/shared/middleware/requireCompanyContext.js` loads the active Operational role name and permission document from the selected company database on each guarded request.
- `backend/shared/middleware/permission.js` previously bypassed the permission document when the role name matched `Super Admin`, `Admin`, `HR Admin`, `admin` or related strings. `backend/modules/roles/roles.service.js` allows tenant roles to be created and renamed without reserving those labels, and the Roles API exposes create/assign operations behind `settings.create` / `settings.edit`.
- `backend/prisma/seed.js` seeds HR Admin with restricted settings permissions; the old name bypass overrode those restrictions and therefore defeated least privilege. A tenant user with the HR Admin role could reach role-management operations and promote a role/user into a name that receives implicit full access.
- **Code change:** removed name-based privilege bypass. All ordinary module actions now require the current role's persisted permission document. A legitimate Super Admin retains access through its explicit seeded permissions, rather than a mutable label.
- Added `backend/test/permission-role-escalation.test.js` with eight regression cases covering both middleware paths: role-name spoofing denial, legitimate seeded system-role allowance for the HR settings guard, verified Platform Admin allowance, and explicit Super Admin permission grants.
- Test status: code and regression test committed; automatic CI has not yet been checked. No local test was run in this chat. No production DB, live account or customer data was used.
- **Residual GAP-0002 scope:** the current Operational Prisma schema and verification matrix contain 88 models, with 71 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED. The new `employee_photo_consents` model is the 88th model and is currently marked NEEDS_RECHECK; its route/service ownership checks were inspected, but it does not yet have full two-company path verification. The 88-model GAP-0004 ownership classification is not a substitute for runtime access-path proof. Complete the model × mounted API/service/worker/raw-SQL/import/export inventory and adversarial two-company coverage.

**Batch 87 disposition:** GAP-0162 has a targeted source fix and regression test; do not mark it verified until automatic Backend CI passes and route-level role escalation is verified. GAP-0002 remains OPEN P0.


### Batch 88 — GAP-0004 employee-mediated reference validation (2026-12-24)

- Added an explicit `OPERATIONAL_MULTI_HOP_REFERENCES` manifest for five references whose ownership must be proved through the same employee: `attendance.leave_application_id`, `fnf_settlements.exit_id`, `fnf_settlements.payslip_id`, `leave_encashments.payslip_id` and `expense_claims.payslip_id`.
- `tenantMigrationInventory.js` now joins each child to the tenant-owned employee, resolves the referenced parent, and separately counts missing parent rows, cross-employee references and nullable references. A parent belonging to a different employee is a blocker even when both employees happen to belong to the same company.
- Removed these five references from the deferred list. Remaining deferred references are now five Operational items (`employees.central_kyc_id`, `interviews.interviewer_ids`, `interview_feedback.interviewer_id`, `audit_logs.record_id`, and announcement/survey audience collections) plus 12 Central cross-database identity/document/payment references.
- Added a unit regression test for SQL identifier safety and the generated owner/multi-hop predicates, plus a disposable PostgreSQL integration test that inserts valid, missing and cross-employee relationships across Attendance, FNF, Leave Encashment and Expense Claims.
- The inventory remains strictly read-only (`inventoryOnly: true`, `copyAllowed: false`). This tranche does not implement or authorize a copy worker, destination writes, tenant promotion, write freeze, final sync, cutover or rollback.
- Automatic CI has not yet been verified for this source tranche. The current code commit is `57309714dfab67328ea25ad2b117a41bddf440a3`; no local tests were run in this chat. The GitHub commit-run lookup returned no workflow runs for this SHA, so no pass/fail claim is made. Await the normal automatic PR CI; do not manually dispatch or rerun workflows.

**Batch 88 disposition:** Five Operational employee-mediated links are now executable checks with regression coverage added. GAP-0004 remains OPEN P0: five Operational references and 12 Central references remain deferred, and durable copy/job/lease orchestration, security bootstrap, write-quiescence/final sync, row/checksum/FK parity, cutover and rollback are still absent. Paid shared-to-dedicated activation remains fail-closed. No other HRMS module audit is authorized until GAP-0003/0004/0005/0006 are completed or explicitly dispositioned.


### Batch 89 — GAP-0004 Recruitment actor-reference validation (2026-12-24)

- Used the existing Recruitment service contract as evidence: interviewer assignments are stored as JSON string arrays; the service accepts only user IDs belonging to the candidate's company, and feedback submission requires the actor to be both assigned to the interview and a same-company user.
- Added `OPERATIONAL_INTERVIEW_ACTOR_REFERENCES` and read-only inventory queries for `interviews.interviewer_ids` and `interview_feedback.interviewer_id`. The queries safely validate JSON input before casting, count malformed/non-array collections, missing users, cross-company user IDs and feedback actors not present in the parent interview's assignment list.
- Removed both Recruitment actor references from the deferred list. Remaining deferred Operational references are now three: `employees.central_kyc_id`, `audit_logs.record_id` (polymorphic target), and announcement/survey audience collections. Twelve Central cross-database references remain deferred.
- Extended the disposable PostgreSQL integration fixture with valid, missing, malformed, cross-company and unassigned interviewer records. Added unit checks for safe JSON parsing and the generated query contract.
- The source remains read-only and `copyAllowed=false`; actor validation is inventory evidence only, not a new Recruitment module audit or runtime authorization change.
- Automatic PR CI is currently running on the latest PR head (documentation head `74eceef25c3bb0ae6438e33b0be05f0235679c5a` was observed in progress before this tranche; later code commits are awaiting their own automatic run). Do not attribute an older run to the latest source head. No local tests were run and no manual workflow dispatch/rerun was used.

**Batch 89 disposition:** Two additional Operational actor references now have executable preflight checks. GAP-0004 remains OPEN P0 with three Operational and 12 Central references deferred, and the actual copy/cutover/rollback engine, durable migration job/lease, write-quiescence/final sync and parity proof remain unimplemented. Paid activation remains fail-closed.


### Batch 90 — GAP-0004 Central-to-Operational preflight and Central retention contract (2026-12-24)

- Added a separate read-only Central inventory connection to `inspectTenantMigration`; the Platform Admin preview route now supplies `CENTRAL_DATABASE_URL`. The Central query runs in an explicit `BEGIN READ ONLY` transaction and sets both `app.current_tenant` and `jwt.claims.is_platform_admin` inside that same transaction to match the repository's RLS context contract. If the Central connection, tenant, tables or required columns cannot be verified, the inventory records an unresolved Central blocker and paid activation remains blocked.
- Cross-database checks now validate `central_kyc_records.employee_id`, non-platform-admin `central_user_index.user_id`, `company_documents.uploaded_by`, and candidate-verification session candidate/employee/creator references against the selected Operational company. Consent events are checked against their same-tenant session and exact subject IDs.
- Central-internal checks validate company-document review document/tenant equality, payment-order invoice/tenant equality, and the Central tenant reference for `backup_config` and `tenant_db_config`. The number of legacy `central_kyc_records` with NULL tenant_id is reported separately; those rows are never backfilled or assigned automatically.
- Added explicit Central retention dispositions: Central tenant metadata, document reviewer/platform actor IDs, tenant migration email labels and platform audit history remain in Central and are not copied or rewritten in an Operational dedicated schema. `company_documents.uploaded_by` is not treated as a Central-only actor; source code shows it is an Operational user ID, so it is checked against the Operational company.
- Removed the Central-only rows from `DEFERRED_LOGICAL_REFERENCES` because each is now checked or explicitly retained in Central. Three Operational references remain deferred: `employees.central_kyc_id`, polymorphic `audit_logs.record_id`, and opaque announcement/survey audience collections.
- Added PostgreSQL integration fixtures for valid, missing and cross-company Central KYC/user/document-uploader references; malformed candidate-verification subject links; missing/mismatched consent sessions; cross-tenant document reviews and payment-order invoices; and Central config tenant ownership. Added a unit test for fail-closed behavior when no Central connection is supplied.
- The Central connection is only used by the read-only inventory function; no production inventory route was invoked in this work. No production/customer database, migration, copy, restore, deployment or customer data was accessed.
- Latest source code commit at this checkpoint: `d69b105b40bad1eaff7ebb68a3a39d9a6bb21381`. Automatic CI for this Central tranche has not yet been checked; do not claim tests passed until the normal PR workflows complete and the backend log confirms the new PostgreSQL integration test executed.

**Batch 90 disposition:** Central cross-database references are now covered by executable preflight checks or explicit retain-in-Central dispositions; no Central rows are copied into the Operational dedicated schema. GAP-0004 remains OPEN P0: three Operational references remain deferred and the actual copy engine, durable job/lease, write-quiescence/final sync, row/checksum/FK parity, cutover and rollback are not implemented. Keep paid activation fail-closed.


### Batch 91 — GAP-0004 bidirectional employee/Central-KYC link validation (2026-12-24)

- Added validation for the reverse Operational link `employees.central_kyc_id -> Central central_kyc_records.id`, not only the Central KYC row's `employee_id`.
- The read-only Central preflight now checks every target-company employee link for a missing Central record, a record owned by another Central tenant, or a Central record whose `employee_id` does not match that exact Operational employee. Cross-tenant and employee-mismatch counts are mutually exclusive to avoid double-counting.
- Removed `employees.central_kyc_id` from the deferred list. Two Operational references remain deferred: polymorphic `audit_logs.record_id` and opaque announcement/survey audience collections.
- Extended the disposable PostgreSQL fixture with valid, wrong-employee, missing-record and wrong-Central-tenant employee-to-KYC links. No KYC content is selected or emitted; only UUID linkage and ownership counts are inspected.
- Latest source commit: `03b5b7308a2df0a9aebc6c004b0f686dc5747ee5`. Automatic CI for this source tranche has not yet been verified; wait for exact-head PR workflows.

**Batch 91 disposition:** The Operational-to-Central and Central-to-Operational employee/KYC directions are now both covered. GAP-0004 remains OPEN P0 with two Operational references deferred and the copy/job/lease/quiescence/parity/cutover/rollback implementation still outstanding.


### Batch 92 — GAP-0004 typed audit-log record target validation (2026-12-24)

- Reviewed the checked-in audit writers and introduced explicit `record_type` dispositions rather than assuming every `record_id` is a UUID foreign key.
- Entity targets now checked by type: employee / employee lifecycle / candidate-onboarding document access → `employees`; candidate documents / candidate conversion → `candidates`; onboarding invite → `candidate_onboarding_invites`; employee document → `employee_documents` joined through its employee owner.
- Non-relational audit labels are explicitly identified: attendance date, leave-balance year, KYC action without a record target, and tenant-branch-link request without a record target. They are counted but not joined to entity tables.
- Any unknown or NULL `record_type` with a non-NULL `record_id` becomes an unresolved blocker; missing target rows and cross-company targets are counted separately. `record_id` comparisons cast target IDs to text so UUID and Prisma String-backed schema variants can be compared safely.
- The existing `audit_logs.user_id` actor relation remains separately checked through the same-company user anchor.
- Added unit coverage for safe typed query generation and PostgreSQL integration rows for valid, missing, cross-company, employee-document, date/year-label and unknown-type cases.
- Removed `audit_logs.record_id` from the deferred list. Only one Operational reference remains deferred: `announcements.audience_ids` / `surveys.audience_ids`, whose historical serialization and actor/entity domain are not sufficiently evidenced.
- Latest source code commit: `d853d1ac6af1bf892b0b13a7de1aa3edbab0cdb0`. Automatic CI for Batch 92 has not yet been verified; wait for exact-head workflows.

**Batch 92 disposition:** Typed audit-log references are now checked or explicitly treated as non-relational labels. GAP-0004 remains OPEN P0 with one Operational opaque-audience reference deferred and the actual copy engine, durable job/lease, quiescence/final sync, parity, cutover and rollback still outstanding.


### Batch 93 — GAP-0004 unscoped audit-history retention

- Added a count for `audit_logs` rows whose `company_id` is NULL. These rows cannot be attributed to a tenant from the available schema and are reported as retained in the shared source; they are not assigned to a dedicated tenant schema.
- Extended the disposable PostgreSQL fixture with an unscoped audit row and asserted it is counted separately from company-scoped typed audit references.
- Latest source code commit: `ac3e93d64c365654a80c85ce973847bff829054b`. Batch 92/93 automatic CI is pending; no pass claim is made.

**Batch 93 disposition:** Unscoped audit history remains in shared storage; company-scoped audit rows use the record-type-specific checks from Batch 92. The only deferred Operational reference remains opaque announcement/survey audience collections.


### Batch 94 — GAP-0004 active announcement audience validation

- Checked `notifications.service.create`: `announcements.audience_ids` is stored as a JSON string array of user IDs; specific recipients are validated against the same company at write time. Added a read-only migration preflight for JSON validity, array shape, `audience_type` (`all`/`specific`) consistency, empty-specific/nonempty-all contradictions, missing users and cross-company users.
- Historical recipient users are required to still exist and belong to the same company; current active/deleted status is not required for historical auditability.
- Added unit and disposable PostgreSQL integration coverage for valid all/specific audiences, malformed JSON, invalid audience type, empty specific audience, nonempty all audience, missing recipient and cross-company recipient.
- Removed `announcements.audience_ids` from the deferred list. Only `surveys.audience_ids` remains deferred because no active survey writer/reader contract was found; do not infer its serialization or recipient domain.
- Latest source code commit: `90be97c58e3a046077fdc58ef2fafe1ec927f774`. Batch 94 automatic CI is pending; no pass claim is made.

**Batch 94 disposition:** Active announcement audience links are now checked. Survey audience storage remains deferred and migration-blocking until its contract is established or it is explicitly retained under an owner-approved policy.


### Batch 95 — GAP-0004 announcement audience count normalization

- Refined the announcement audience query so malformed JSON is counted as a malformed collection only; it is not also misclassified as a valid empty `specific` list or non-empty `all` list. Audience consistency checks now run only on successfully parsed JSON arrays.
- Latest source code commit: `f6a6231da78b14e58caaedeca4d6f5ecb8dacb0d`. Exact-head automatic CI is pending.

### Batch 96 — GAP-0162 Automation HR role-name spoofing (2026-12-24)

- Re-read the latest GAP-0002 route-context inventory, Roles service, Automation router and role seed contract before changing code. This is the same mutable role-name authorization root cause already tracked as GAP-0162, not a duplicate GAP.
- Found 13 inline Automation checks using `HR.includes(req.user.role)`. Tenant-created roles can use arbitrary names and the Roles API persists them with `is_system=false`. A custom role named `HR` or `HR Admin` could therefore pass the active `/automation/tasks` and `/automation/task/:taskId/cancel` HR gates without a corresponding persisted permission. The task queries are company-scoped, so this is a same-company privilege escalation, not evidence of cross-company data access.
- Added `backend/shared/utils/isTrustedSystemRole.js`: a shared predicate that trusts only an active role record loaded into `req.operationalUser` from the selected Operational DB, with `is_system=true` and a normalized allowlisted name.
- Replaced all 13 Automation inline name checks and the `requireHR` middleware with this trusted-system-role predicate. The seeded HR Admin system role remains eligible; HR Manager was not added to the prior Automation allowlist. Custom roles with matching labels fail closed. The disabled UIDAI portal release gate remains unchanged.
- Added `backend/test/automation-role-authorization.test.js` covering custom HR/HR Admin denial, seeded HR Admin/HR Manager allowance, non-HR system role denial, deleted/missing role denial and a route-source assertion that no inline display-name check remains.
- Code and tests are committed in PR #34; no local test execution was performed in this chat. Automatic CI has not yet been inspected for the resulting exact source head. No production DB, external KYC service, live customer data or deployment was used.
- GAP-0002 remains OPEN P0. The 88-model matrix remains 71 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED; this bounded authorization fix does not promote any model to VERIFIED or close the exhaustive access-path review.

**Batch 96 disposition:** The Automation role-name bypass is corrected in source with targeted regression coverage added. Keep GAP-0162 unverified pending exact-head Backend CI. GAP-0002 remains OPEN P0.

### Batch 96 — GAP-0162 mutable role-name authorization sweep (continued) (2026-12-24)

- Extended the same root-cause review to the Leave controller after scanning all 20 mounted module controllers. Five `ADMIN_ROLES.includes(req.user.role)` decisions controlled company-wide Leave access: selecting another employee's dashboard/balances, viewing all pending approvals, and passing HR scope into approve/reject service paths.
- A custom tenant role named `Admin` or `HR Admin` could therefore gain broad same-company Leave visibility/approval scope when assigned the corresponding ordinary Leave permission. This is a same-company privilege escalation, not a cross-company row leak.
- Replaced all five Leave controller name checks with `isTrustedSystemRole(req.operationalUser, HR_SYSTEM_ROLES)`. Only active, database-loaded system roles in the existing allowlist receive the HR-wide scope; custom labels fail closed.
- Added `backend/test/leave-role-authorization.test.js` covering custom Admin/HR Admin denial, seeded HR Admin allowance and all five controller decision points.
- The route/controller/middleware source sweep at the current PR source head found no additional mounted `req.user.role` allowlists beyond the patched Audit, Leave, Automation and Automation Management paths. `automation/kyc/kyc.routes.js` is not mounted by `automation/index.js`; it was also hardened so a future reactivation does not restore the bypass. `auth.restrictTo` remains a generic middleware helper and no mounted route was found using it in this sweep.
- No local tests were executed in this chat. Automatic Backend, Frontend and PostgreSQL workflows are running on the exact PR source head; results must be checked before verification status changes. No production DB, external KYC service, customer data or deployment was used.

**Batch 96 updated disposition:** Role-name authorization fixes and regression tests now cover the general permission middleware, HR settings guard, Audit sensitive-value redaction, Leave company-wide scope, Automation task endpoints, and Automation Management. GAP-0162 remains unverified pending exact-head CI; GAP-0002 remains OPEN P0 with 88 models at 71 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED.

### Batch 97 — GAP-0162 regression-fixture correction and CI checkpoint (2026-12-24)

- Automatic CI on source head `4f4cd75bb2b9a8dbe7ab647af00e85931163bd72`: Frontend Build passed (run `51624237638`); Tenant Migration PostgreSQL Integration passed (run `51624237317`); Tenant PostgreSQL Baseline Generation passed (run `51624237299`).
- Backend Tests failed only on the new `HR Manager` allowlist regression assertion in `sensitive-role-authorization.test.js`. The Automation route allowlist had intentionally preserved its pre-existing exclusion of HR Manager, but the test fixture still included `hr_manager`, making the expected denial assertion incorrect. No application-code failure was identified in that run.
- Corrected both Automation authorization test fixtures to match the preserved allowlist; the application route allowlists were not broadened. Correction commits: `397ba36dc3d66c169ed7caa1a8782dea7e9fa116` and `3300cccf83ec615916a1e22615ba90b88585ba0f`.
- A new normal automatic CI set is queued on exact PR head `3300cccf83ec615916a1e22615ba90b88585ba0f`: Backend `51624619224`, Tenant Migration PostgreSQL Integration `51624619225`, Tenant PostgreSQL Baseline Generation `51624619239`, Frontend Build `51624619266`. No manual rerun/dispatch was used.
- GAP-0162 remains unverified until Backend Tests pass on the corrected source head. GAP-0002 remains OPEN P0; the 88-model matrix remains 71 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED.


### Batch 97 — GAP-0004 reference preflight exact-head CI and sequencing guard (2026-12-24)

- Exact-head automatic CI passed on PR head `e691b4a4c85f2e1dddf9903db90d9f666c92ab9c`: Backend Tests **970 passed / 0 failed / 0 skipped** (run `51624682735`); Tenant Migration PostgreSQL Integration passed (run `51624682708`); Tenant PostgreSQL Baseline Generation passed (run `51624682784`); Frontend Build passed (run `51624682670`). No manual dispatch/rerun.
- Backend logs confirm secure administrator recovery, encrypted PostgreSQL restore integration, and the expanded disposable PostgreSQL tenant-migration reference integration all passed. The latter covers multi-hop employee links, Central-to-Operational and Operational-to-Central KYC links, typed audit-log record targets, unscoped audit retention, and active announcement audience validation.
- CI corrections included: use non-reserved SQL aliases for user joins; compare text/UUID identifier representations explicitly in interview/audit reference queries; normalize trusted system role display names correctly; align existing Attendance test fixtures to the protected Operational role context without changing Attendance runtime code. The Automation allowlist continues to exclude HR Manager where the existing policy requires that.
- The only deferred Operational reference remains `surveys.audience_ids`; all other current Operational references are either validated or explicitly retained. GAP-0004 remains OPEN P0 because no copy engine, durable job/lease, security bootstrap, write quiescence/final sync, parity proof, cutover or rollback implementation exists.
- **Sequencing guard:** the latest owner instruction is to complete or explicitly disposition GAP-0003/0004/0005/0006 before starting any other module audit. Batch 96 GAP-0002 notes are present in the shared branch from parallel work, but they are not authorization to continue that audit in this tranche. Do not extend GAP-0002 until the four platform-critical gaps are addressed.


### Batch 98 — GAP-0004 worker-state RLS parity fixture correction (2026-12-25)

- Inspected the automatic Backend Tests failure on PR head `60adf41803a89086d1c3302575d44c84b5a35c60` (run `51627850352`). The only failing subtest was `tenant migration worker state has platform-only RLS in upgrade and fresh-install paths` in `backend/test/central-rls-policy-parity.test.js`.
- The test expected `CREATE POLICY policy_name ON table` on one line, while the migration/bootstrap SQL intentionally formats the policy name and `ON` clause on separate lines. The policy itself and its platform-admin-only USING/WITH CHECK conditions were present. This was a brittle test regex, not a missing RLS policy.
- Updated the directly relevant test regex to accept whitespace/newline formatting. No application SQL, RLS policy, or runtime behavior was changed.
- Fixture correction committed as `68195c60f3afefe8bb08b5cbfcb6596c6b069ab0`. Normal push-triggered PR CI should provide the next verification. No manual workflow dispatch/rerun or local test execution was performed.
- Keep the prior successful exact-head CI on `e691b4a4c85f2e1dddf9903db90d9f666c92ab9c` separate from this newer source head; do not mark this correction verified until automatic CI for the new head completes.


### Batch 99 — Employee profile update-request security and decision atomicity (2026-12-25)

**Scope:** First resumed HRMS module audit tranche — Employees / Employee Master. Reconciled the existing Phase 75 and Phase 86 notes before assigning findings; no duplicate IDs were found for these two distinct root causes.

- **GAP-0163 — target identity authorization:** The mounted `POST /employees/:id/update-request` route is the Employee self-service profile-change path (frontend copy says “Employee-initiated profile update request”). The handler previously verified only `employee.id + company_id`; it did not bind the target employee ID to the authenticated user's signed `employeeId`. A same-company user could therefore submit a request against a coworker's profile. The handler now fails closed unless `req.user.employeeId === req.params.id`, before any employee lookup or audit insert.
- **GAP-0164 — decision atomicity:** Approval previously updated the Employee row before conditionally changing the pending audit row's action; a concurrent approval/rejection or a failed final request-state update could leave employee data changed while the request was not successfully approved. Approval now conditionally claims the pending request and applies the employee mutation in the same Operational Prisma transaction. Rejection uses the same transaction-bound conditional claim. Only one decision can win; notification occurs after commit. Missing/decided requests return explicit 404/409 responses.
- Added `backend/test/employee-update-request-security.test.js`: self-target mismatch is denied before DB access; approval order is claim-before-mutation in one transaction; failed employee lookup causes transaction rollback and no notification; concurrent decisions have one winner and one conflict.
- Source commit: `cea61a02161dbe44ba5d9feb1e1a6c6e3275a239`. Regression-test commit: `5ed14ed063c8712fb1a21eb6ee5af4f227f9acf5`. This register update follows those commits.
- No local tests were run in this chat. Normal automatic PR CI is required for exact-head verification; no manual workflow dispatch/rerun. No production/customer DB, migration, deployment or customer data was accessed.
- Existing GAP-0037 (photo consent/retention), GAP-0136 (document response minimization), GAP-0137 (document self-verification), GAP-0141 (bulk child replacement atomicity), GAP-0143 (sensitive bank-account writes) and GAP-0002 (88-model access-path proof) remain separate and open/partial as already recorded. This batch does not close the Employees module or promote any Operational model to VERIFIED. 

**Batch 99 disposition:** Two distinct Employee workflow root causes have targeted source fixes and regression coverage. GAP-0163/0164 await automatic CI. Employee module audit remains IN PROGRESS; continue with remaining direct Employee CRUD, import/export, document/bank, lifecycle, and organization-reference paths, reusing existing GAPs and evidence.



### Batch 100 — Employee XLSX preview malware-scan boundary (2026-12-25)

- During the resumed Employee module route audit, the mounted `POST /employees/bulk-import/xlsx/preview` route was found to upload an in-memory workbook and call `previewWorkbookImport` without invoking the already imported ClamAV scanner before ZIP/XML parsing. The Master Register's GAP-0011 description said the XLSX preview was scanned; the current source did not match that claim.
- Corrected the route to call `validateAndScanEmployeeWorkbook` after bounded Multer memory upload and before `ctrl.previewWorkbookImport`. Malware detections return 400; scanner unavailable/timeout/invalid response fails closed with 503. No workbook is persisted or committed.
- Added `backend/test/employee-workbook-upload-security.test.js` to assert upload → scan → preview ordering and fail-closed scanner handling.
- Source commit: `7c2e43fc60eaeee2f1d3930624011d1515507283`; regression-test commit: `02e265f2e1e2cda5915e7c83d6494221bcf11108`.
- Exact-head automatic CI pending. No local tests were run; no manual workflow dispatch/rerun. No production/customer DB, file data, migration or deployment was accessed.

**Batch 100 disposition:** GAP-0011 source coverage is reconciled for the Employee XLSX preview path; exact-head CI and live ClamAV provider verification remain pending. This is not an Employee module sign-off.



### Batch 101 — HRMS core-module source audit continuation (2026-12-26)

**Owner sequencing instruction:** Complete audit/analysis first; do not perform code corrections while audit is in progress. Only after the HRMS audit and consolidated findings are complete may the correction phase begin. Continue on the existing PR #34 branch; do not create another branch/PR or merge. This instruction supersedes the older Batch 97 sequencing guard that deferred HRMS module audit behind GAP-0003/0004/0005/0006. Those platform-foundation gaps remain separately open and are not closed by this HRMS audit.

**Source-review scope completed in this pass:** Employees, Organization Settings/Roles, Attendance, Leave, Payroll, Recruitment, Performance, Training, Assets, Expenses, Compliance, Notifications and Reports. This is current-source analysis, not formal module sign-off: no live database, browser E2E, production service or customer data was accessed. Existing tests and prior CI evidence were inspected; no local test command was run and no application code/test file was changed in this batch.

- **GAP-0165 P0 — Employee login role fallback:** Production tenant registration in platform.service.js creates only a tenant Super Admin role and the initial admin user. It does not persist the Employee role template. Employee createLogin looks for Employee/Staff, then falls back to the company role with the fewest permission flags without excluding system/admin roles. A fresh tenant with no manually created Employee role therefore assigns Super Admin to the employee login. The separate development prisma/seed.js contains an Employee role, but it is not the production registration seed path.
- **GAP-0166 P1 — same-company actor scope:** The Employee role template explicitly states Self-service only — own records, while several routes apply only module view and return company-wide records. Confirmed affected surfaces: Attendance list/pending/report, Leave list/all-balances/reports, Payroll company-wide payslips and employee-salary detail, Expenses claims/detail/receipt, Assets by-employee allocations, Training nominations, and seeded Employee Performance team reads. Manager template says for team, but multiple team reads lack reporting-line scoping. Cross-company tests do not prove same-company actor isolation. Expenses company-wide claim detail had already been noted in Phase 52; this batch consolidates the shared actor-scope root cause rather than creating duplicate per-module findings.
- **GAP-0167 P1 — exit-state/login bypass:** Generic Employee update accepts arbitrary status changes and only deactivates login for terminated; FnF can set resigned/retired, but login toggle blocks only terminated and createLogin does not reject terminal statuses. The dedicated exit workflow can therefore be bypassed or access re-enabled for resigned/retired employees.
- **GAP-0168 P2 — Employee Profile data contract:** Employee Profile renders emp.documents and emp.bankAccounts, but getOne does not include either collection and the frontend employee API does not call the existing list endpoints. Documents and Bank tabs therefore lack a data-loading contract.
- **GAP-0112 expanded/reopened:** Employee writeAuditLog still catches and suppresses audit insert failures. unmask then returns decrypted Aadhaar/PAN/UAN/ESI/bank details without requiring audit persistence. Candidate-onboarding document access already fails closed on audit failure; add the same failure-injection guarantee for PII unmask and security-critical employee writes.
- **GAP-0037 reconciliation:** Current upload controller calls stripEmployeePhotoMetadata before ClamAV scanning and MinIO upload for JPEG/PNG/WebP/GIF. The old register wording that metadata sanitization is absent is stale. No dedicated stripping regression was found in the reviewed test inventory. Consent/withdrawal cleanup, retention/deletion policy, historical local-photo migration and live storage/scanner verification remain open.
- **CI checkpoint:** Automatic Backend Tests, Frontend Build, Tenant Migration PostgreSQL Integration and Tenant PostgreSQL Baseline Generation all completed successfully at code/test head 02e265f2e1e2cda5915e7c83d6494221bcf11108 (runs 51771855094, 51771855063, 51771855068 and 51771855062 respectively). The current PR head is the later documentation-only commit 559f32a188834a02893698beef132fe8607ce02a. This CI pass verifies the code/test head; it does not provide same-company actor-scope tests or module-wide browser E2E sign-off.
- **Additional Employee findings:** Existing source fixes GAP-0163/0164 are covered by the same successful automatic CI checkpoint. Employee XLSX preview scanning under GAP-0011 is also covered by that checkpoint. GAP-0010 remains open because XLSX import is preview-only and no transactional import commit/export pipeline exists. Employee photo metadata sanitization is now present in source; remaining GAP-0037 items stay open.
- **Disposition:** No code corrections or test changes in this batch. Core-module source analysis has identified the priority correction queue, but full module sign-off remains open until the remaining frontend workflow, route-level actor authorization and regression-coverage reconciliation is completed. No production/customer DB, migration, deployment, live payment, external provider or destructive operation was performed.

### Batch 102 — Cross-module route, role and workflow audit expansion (2026-12-26)

**Scope:** Extended the Batch 101 source-only audit by tracing module routes through controllers/services and comparing route actions with the persisted/default role permission contracts. This is not live tenant verification or module sign-off.

- **GAP-0166 expansion — same-company actor scope:** Added Reports monthly attendance/payroll summaries to the Manager-visible company-wide read set; added Performance manager-appraisal submission, goal approval/finalization and Attendance/Expenses decision scope where Manager paths are not constrained to direct reports. Confirmed the Employee seed grants Performance view even though the Roles service Employee template differs. Existing cross-company isolation tests do not prove same-company self/team restrictions.
- **GAP-0167 expansion — exit-state bypass:** The Employee restore path unconditionally resets a soft-deleted record to active without checking for a completed exit or clearing date_of_leaving; this can reopen login provisioning/reactivation paths after exit.
- **GAP-0169 — approval action mismatch:** Approval routes across Leave, Expenses, Attendance and Recruitment use edit instead of the dedicated approve action. Default role permissions show both false denials (e.g. Manager/Accountant approval rights) and an over-grant (Recruiter can approve requisitions with edit but no approve).
- **GAP-0170 — holiday calendar correctness:** The Settings national-holiday loader reuses fixed festival day/month values for all requested years and marks movable festivals recurring yearly.
- **GAP-0171 — Roles API privilege escalation:** A principal with delegated settings.edit can assign a tenant system Super Admin role; Roles routes lack the trusted Settings-admin guard and the assignment service permits system-role assignment/self-assignment.
- **GAP-0172 — identity consent purpose:** Employee identity-verification sessions and the shared employee consent checkbox still expose candidate/pre-employment purpose wording.
- **GAP-0173 — Employee update concurrency:** Full-row updates built from a stale preflight snapshot can overwrite concurrent partial changes.
- **GAP-0174 — Recruitment requisition state machine:** Approval/rejection lack pending-state conditional claims and creator/approver separation; edits to approved requisitions do not return them to approval.
- **GAP-0175 — Training completion integrity:** Empty attendance payloads still mark training complete; attendance and feedback are not fully tied to nominated/attended participants.
- No application source or test file was changed in this batch. No local test command or manual workflow was run. No live tenant, production database, customer data, migration, deployment, payment, external provider or destructive operation was accessed.
- **Disposition:** Findings are recorded for the correction phase. Employee and other module sign-off remains open until remaining frontend workflow/route tests, same-company actor-scope tests and exact-head regression/CI verification are completed. Audit-first sequencing remains active; do not begin code corrections until the consolidated analysis is complete.

### Batch 103 — Employee sensitive-permission and access-audit reconciliation (2026-12-26)

- **GAP-0168 refinement:** The existing Employee bank-account collection service returns the raw encrypted account_number field, not a masked display-safe value; the profile detail response also omits the bank/document collections and the frontend does not call their endpoints.
- **GAP-0136/0137/0143 reconciliation:** The route guards exist, but the built-in role seeds/templates and Roles UI do not expose employees.view_sensitive, employees.edit_sensitive or employees.verify_documents. The legacy employees.unmask seed flag is not an alias in checkSensitivePermission. These route-level controls are therefore not operationally assignable through the normal Roles UI; the consolidated configuration blocker is recorded as GAP-0177.
- **GAP-0176:** Ordinary Employee document list/download and bank-account list routes require sensitive permission but do not persist access-audit events. Candidate-onboarding document access already has a fail-closed audit event; the standard Employee document/bank paths do not.
- No application source or test file was changed. No local test command or manual workflow was run. No live employee documents, bank records, tenant database, migration, deployment or customer data was accessed.
- **Disposition:** Employee sensitive-data access remains IN PROGRESS. Do not treat route permission guards as complete operational access control until roles can be configured and sensitive reads are audited. Keep all corrections for the planned correction phase.

### Batch 104 — Attendance legacy shift wrapper argument-order reconciliation (2026-12-26)

- Reopened the residual of GAP-0071 after tracing the mounted legacy Attendance PUT/DELETE shift routes through controller → service → canonical Settings service. The service methods are present, but the wrapper passes `(db, shiftId, companyId, ...)` into Settings methods declared `(db, companyId, shiftId, ...)`.
- This is not the old missing-method defect; it is a separate argument-order defect within the same canonical GAP-0071 workstream. The existing controller/service contract test checks method existence but does not verify argument order or successful scoped resolution.
- No source or test file was changed. No tests were run and no shift records were modified. Record the correction and focused regression for the planned correction phase.

### Batch 105 — Sensitive permission surface expansion (2026-12-26)

- Extended GAP-0177 beyond Employee screens: Payroll bank-transfer/PF/ESI reports and Compliance PF/ESI/UAN workflows also depend on employees.view_sensitive or employees.edit_sensitive, which the built-in roles and Roles UI cannot assign.
- This confirms the issue is a shared permission-catalog/configuration gap rather than only an Employee Profile UI problem. No role permissions or application source were changed; no tests were run.

### Batch 106 — Dashboard same-company authorization review (2026-12-26)

- The mounted Dashboard stats/activity router has authentication and Operational company context but no role permission gate. The stats response includes company-wide counts and upcoming-birthday name/employee-code/date-of-birth details; activity returns recent audit metadata and actor identities.
- Company scoping prevents cross-company rows but does not make these company-wide HR/PII fields appropriate for every authenticated Employee. Record GAP-0178 separately from GAP-0166 because this route has no role action check at all.
- No source/test correction was made; no live user data or database was accessed. Add restricted-role denial/minimization tests in the correction phase.

### Batch 107 — ESS frontend/API contract audit (2026-12-26)

- **GAP-0168 refinement:** ESS self-profile calls the HR-only employee detail route, but the Employee role has employees.view=false and no self-only detail endpoint exists. The Documents/Bank tab contract remains incomplete, and the bank collection endpoint returns encrypted account_number data rather than a masked display value.
- **GAP-0179:** ESS home calls the unmounted singular Payroll route /my-payslip; the implemented route is /my-payslips. The widget suppresses the failure.
- **GAP-0180:** ESS weekly attendance passes from/to bounds, but attendanceService.list ignores them and returns the latest seven rows for that employee.
- No application source or test file was changed; no local test command or manual workflow was run. No user or tenant data was accessed.

### Batch 108 — Organization Settings to Recruitment reference lifecycle (2026-12-26)

- Department, Designation and Branch delete services prevent deletion when active Employees reference the unit, but do not check active Recruitment requisitions. Recruitment approval/posting revalidates that these references are active, so a deletion can strand a pending/approved requisition.
- Recorded as GAP-0181. No code/test files were changed and no records were mutated.


### Batch 109 — Employee Master final workflow and regression-coverage reconciliation (2026-12-26)

- Completed the remaining Employee Master source pass across mounted CRUD routes, onboarding wizard, ESS update-request flow, lifecycle/Exit services, Restore, and focused backend regression tests. This completes the source-audit pass for Employee Master; it does not close the listed GAPs or claim live/browser acceptance.
- GAP-0182: ESS EditEmployeePage submits personal, local/permanent address, education, family and previous-employment payloads. The approval handler only maps a limited personal-field subset into the Employee row; it neither applies nested child collections nor maps several submitted personal fields. The existing update-request test proves only first_name mutation, so the false-success behavior is not caught.
- GAP-0183: Employee create/update directly constructs Date objects for DOB/joining/leaving/probation without API-level invalid-date or chronology validation. The mounted Exit service validates only that lastWorkingDate parses; it does not enforce lastWorkingDate on/after date_of_joining. The focused tests do not cover these chronology boundaries.
- GAP-0167 reconciliation: Restore still unconditionally clears deleted_at and sets status=active without checking completed Exit state or date_of_leaving. This is residual scope of GAP-0167, not a new GAP. Generic Employee update and login lifecycle bypasses remain within the same GAP.
- Exit test reconciliation: employees.routes.js mounts employees.exit.controller.js → employees.exit.service.js, while employee-lifecycle.test.js exercises the separate, unmounted lifecycle-service Exit implementation. employee-exit-fnf.test.js covers FnF arithmetic and selected ownership/separation helpers, not the actual mounted Exit initiation/checklist route workflow. Record this as a focused regression-coverage requirement under the Exit/lifecycle correction plan; do not infer that the mounted flow is covered by the similarly named lifecycle tests.
- Onboarding wizard disposition: AddEmployeePage intentionally persists each completed step through separate APIs, blocks progression on a failed request, and preserves prior successful steps for retry. This is a multi-request workflow rather than one atomic transaction; no additional GAP was assigned absent a product requirement for all-or-nothing onboarding. Regression coverage should still prove resume/retry behavior and prevent duplicate child records on retry.
- Reused existing coverage for company ownership, nested child ownership, sensitive routes, photo consent, workbook scanning, request identity/atomic decision, and existing lifecycle/FnF helpers. Employee Master source audit is complete with open findings/residuals: GAP-0010, GAP-0011 live scanner boundary, GAP-0037, GAP-0112, GAP-0165–0168, GAP-0176, GAP-0177, GAP-0182 and GAP-0183; cross-module actor scope remains under GAP-0166/GAP-0002. GAP-0163/0164 and the Employee XLSX scan source changes have automatic CI evidence only at code/test head 02e265f2e1e2cda5915e7c83d6494221bcf11108, not the later documentation head.
- No application source or test file was changed and no local test command was run. No production/customer DB, employee data, migration, deployment or manual workflow dispatch/rerun was used. All findings are queued for the correction phase after the complete HRMS audit and consolidated analysis.

**Batch 109 disposition:** Employee Master source audit complete; remediation, exact-current-head CI for future changes, and live/browser acceptance remain outstanding. Proceed to Organization Settings, then Attendance and Leave, Payroll, Recruitment/Onboarding, Performance/Training, Assets/Expenses, Compliance/Reports, and Notifications/Automation/ESS.
### Batch 110 — Organization Settings and Roles audit (2026-12-26)

- Completed the source pass across mounted Settings and Roles routes, controllers, services, role templates, Roles UI, and existing ownership/permission tests. Department, Designation and Branch CRUD remain company-scoped; shift/holiday mutations are protected by the active Operational system-role guard plus Attendance action permission and module entitlement. Legacy database-config endpoints return explicit 410 responses and do not open a database connection.
- **GAP-0170 confirmed:** national holiday loading still hard-codes movable festival dates (Holi, Good Friday and Diwali) and sets recurring_yearly=true for every loaded holiday. The year parameter is interpolated into fixed month/day constants; it does not calculate the selected year's actual festival dates. The defect remains in current Settings service source.
- **GAP-0171 confirmed/expanded:** the Roles router still gates role create/update/delete/assignment only on generic settings actions and does not apply the Settings-admin system-role guard. Role creation accepts caller-supplied permission JSON; role assignment permits a company-owned system role or global system role and does not prevent self-assignment. The service correctly blocks editing/deleting system roles and locks role/user rows transactionally, but those safeguards do not establish a privilege ceiling for create/assign. Existing role ownership tests verify tenant scope and system-role assignment mechanics, not delegated privilege escalation/self-assignment.
- **GAP-0181 confirmed:** Department/Designation/Branch delete paths check only active Employee references. They do not protect active Recruitment requisitions that still reference these org units; Recruitment later requires the org references to remain active.
- **GAP-0071 cross-module residual:** legacy Settings shift wrappers still pass shiftId/companyId in the wrong order into the canonical Settings service for PUT/DELETE. This is an Attendance-facing route defect already tracked under GAP-0071; no duplicate GAP created.
- **Permission-catalog reconciliation:** Roles templates and the Roles UI expose only view/create/edit/delete/export/approve; they omit the sensitive Employee/Payroll/Compliance actions required by routes. This remains consolidated under GAP-0177, not a new Settings-only issue.
- Existing tests cover company ownership for Settings/Role data, basic permission middleware, and the protected Settings-admin guard. No focused tests were found for movable holiday dates, role create/assign privilege ceiling, self-assignment denial, or deletion with active Recruitment requisition references.
- No new distinct root cause was added in this batch; findings reconcile to GAP-0071, GAP-0170, GAP-0171, GAP-0177 and GAP-0181. No application source/test file was changed, no local tests were run, and no database, migration, deployment or live tenant was accessed.

**Batch 110 disposition:** Organization Settings and Roles source audit complete; all five referenced GAPs remain open for the correction phase and required regression verification. Proceed to Attendance and Leave as the next combined audit batch.

### Batch 111 — Attendance and Leave end-to-end source audit (2026-12-26)

- Completed the source pass across mounted Attendance/Leave routes, controllers, services, employee self-service pages, correction/shift pages, and existing transactional/ownership/role regression tests. Reused existing GAPs for actor scope, action permissions, shift wrapper arguments, holiday dates, ESS date bounds and audit metadata rather than duplicating them.
- **Attendance confirmed residuals:** GAP-0071 shift update/delete wrappers pass service arguments in the wrong order; GAP-0166 still covers company-wide Attendance list/dashboard/pending/report access under Employee/Manager view grants; GAP-0169 still covers approval routes guarded by edit instead of approve; GAP-0170 covers fixed movable-festival dates; GAP-0180 covers ignored ESS from/to date bounds.
- **GAP-0184:** Manual Attendance correction UI requires and sends correctionReason, but the mounted updateRecord service ignores it and writes no audit log. The UI's success message incorrectly states the correction was audit logged.
- **GAP-0188:** Shift configuration permits an explicit zero grace period, but check-in and the shared timing helper replace zero with 15 using logical-OR fallback for both late and early grace.
- **Leave confirmed residuals:** GAP-0166 covers company-wide Leave list/calendar/balances/accrual log/report surfaces; GAP-0169 covers approve/reject routes using edit permission; GAP-0122 retains the transactional reservation/decision fix and GAP-0156 retains leave-type/employee ownership hardening.
- **GAP-0185:** The Attendance & Leave Correction page calls PUT /leave/:id/correct, but no such route is mounted in leave.routes.js; the Leave correction UI cannot perform the advertised correction.
- **GAP-0186:** Leave Type policy fields are persisted but are not enforced by apply(); past-date requests and configured duration/notice/half-day/document/gender restrictions are not checked. updateLeaveType also omits several policy fields.
- **GAP-0187:** Manual accrual increments balances on every invocation without a per-period claim/ledger, so repeated requests can credit the same yearly/monthly accrual more than once. Existing locks protect tenant ownership and concurrency of individual calls but not repeated business-period execution.
- Existing tests provide useful coverage for company ownership, regularization binding, approval CAS, overtime comp-off atomicity, leave overlap exclusion, balance reservation, approval/rejection/cancellation and accrual parent-row ownership. Missing focused contracts are correction audit reason/failure, missing Leave correction route, each Leave Type policy, repeated accrual idempotency, and zero-grace timing.
- No code or test files were changed and no tests were run. No production/customer database, employee data, migrations, deployments or manual workflow dispatch/rerun were used.

**Batch 111 disposition:** Attendance and Leave source audit complete. GAP-0071, GAP-0122/0123, GAP-0156, GAP-0166, GAP-0169, GAP-0170, GAP-0180 and new GAP-0184–GAP-0188 remain in the consolidated correction queue. Proceed to Payroll.

### Batch 112 — Payroll source, workflow and regression audit (2026-12-26)

- Completed the Payroll source pass across mounted routes/controllers, payroll run lifecycle, salary assignment/history, LOP recalculation, bonus/leave-encashment linkage, payslip publication/delivery, self-service payslip endpoints, payroll reports, Salary Setup/Payroll Run UI and the existing payroll unit/disposable-PostgreSQL integration tests.
- **GAP-0189 (new P1):** processRun builds scheduled working dates for the entire payroll month and does not exclude dates before Employee.date_of_joining. Its LOP calculation deliberately treats missing attendance as neutral, so pre-joining days do not reduce paid days. A mid-month joiner can therefore be paid for the full month's scheduled days. Existing payroll integration tests do not cover a mid-month joiner.
- **GAP-0166 confirmed:** Payroll dashboard/run/payslip list/detail/monthly report and employee-salary detail remain company-wide under payroll.view; same-company self/team access is not enforced. Cross-company ownership tests do not prove same-company actor scope. Keep this in the shared actor-scope workstream, not separate Payroll IDs.
- **GAP-0177 confirmed:** Bank-transfer, PF and ESI report routes require employees.view_sensitive, but the permission is not assignable through built-in roles/Roles UI. The report routes are guarded; the configuration surface remains the blocker.
- **GAP-0138 reconciliation:** Manual payslip LOP changes recalculate paid days, salary components, PF/ESI, PT, deductions, net salary and run aggregates transactionally; existing focused tests cover arithmetic and invalid LOP bounds. Statutory policy boundaries and failure-injection rollback are still deferred as recorded.
- **GAP-0139 reconciliation:** Publication delivery uses a per-payslip ledger, conditional claim tokens/leases, retries and concurrent-send tests. The delivery workflow remains open for its previously recorded provider/ambiguous-send idempotency boundary; no new duplicate issue was created.
- **GAP-0106/0107/0081/0086 reconciliation:** Payroll run processing claims draft/processed state and commits payslip replacement, leave encashment linkage and run totals transactionally; salary structure ownership and payslip/report employee-company scoping have dedicated disposable PostgreSQL coverage. Existing tests also verify leave-encashment-to-payslip linkage and reprocessing.
- Salary history assignment is company/structure scoped, rejects multiple current salary rows, enforces non-decreasing effective dates, and prevents editing/deleting salary structures once referenced. Payroll reports that decrypt bank/UAN/ESI values have sensitive-permission guards; ESS payslip endpoints bind strictly to the authenticated active employee and only return published payslips.
- Existing tests cover processRun conditional claim, LOP recalculation, salary structure ownership, company isolation, payroll calculation, encashment linkage, publish retry and concurrent delivery. Missing focused coverage for GAP-0189 is mid-month joining proration; exact-head CI remains separate from this source audit.
- No code or test files were changed and no tests were run. No payroll run was processed, locked or published; no salary/payslip, bank or statutory record was accessed or modified in a live tenant. No production/customer database, migration, deployment, payment or manual workflow dispatch/rerun was used.

**Batch 112 disposition:** Payroll source audit complete; GAP-0189 and the existing Payroll/cross-module gaps remain open for the consolidated correction phase. Proceed to Recruitment/Onboarding.

### Batch 113 — Recruitment and candidate onboarding lifecycle audit (2026-12-26)

- Completed the source pass across Recruitment requisition/job/candidate/interview/offer routes, controllers and services; Candidate Pipeline/Requisition/Detail/Onboarding/Verification pages; public candidate-onboarding token routes and ZIP upload service; Central candidate/employee identity-verification session service; and existing Recruitment ownership, conversion, invite, interview and candidate-consent tests.
- **GAP-0174 confirmed:** requisition approve/reject still lack pending-state compare-and-set and creator/approver separation; approved requisition edits remain approved instead of returning to approval. This remains the existing requisition lifecycle gap.
- **GAP-0169 confirmed:** requisition approve/reject routes continue to require recruitment.edit rather than recruitment.approve; the Recruiter role's edit=true/approve=false mismatch remains in the shared approval-action gap.
- **GAP-0181 confirmed:** deleting Department/Designation/Branch can still strand active requisitions; Recruitment reference validation itself correctly rejects inactive/missing organization references during approval/posting/conversion.
- **GAP-0190 (new P2):** candidate moveStage allows any enumerated stage from any current stage and does not protect already-converted candidates. A converted candidate can be moved away from joined while the Employee link remains; rejected candidates can be moved back to active pipeline stages. The update also lacks an expected-current-stage conditional write, so concurrent stage moves can leave stale stage-history transitions. The drag/drop UI exposes every stage as a target; no focused stage-transition matrix or post-conversion lock test was found.
- Candidate conversion itself is transactional/Serializable, allocates employee codes under a company advisory lock, validates accepted offers when present, validates company-owned active requisition references, links candidate documents and creates the onboarding draft atomically. Retries return the existing Employee and preserve document linkage; existing tests cover idempotency, foreign references and actor ownership.
- Interview scheduling/update validates active same-company interviewers; feedback requires the authenticated user to be assigned and active in the same company; interview list/detail filter feedback authored by foreign-company users. Offer accept/decline uses conditional generated-state claims. These controls have unit and disposable PostgreSQL ownership tests.
- Candidate onboarding invite tokens are random, stored as SHA-256 hashes, expiry/revocation/company/candidate bound, rate-limited, and sent only in the Authorization header. ZIP upload requires explicit versioned consent, validates paths/types/sizes/compression ratio, scans archive and each extracted file, uses private storage, rechecks invite/candidate/consent under row locks, enforces candidate quotas transactionally, and deletes uploaded objects if persistence fails. Candidate verification sessions are tenant-RLS scoped, hashed, expiring/revocable and keep UIDAI credentials/OTP/CAPTCHA out of the app; GAP-0172 still applies to the employee-vs-candidate purpose wording.
- Existing tests cover candidate and requisition company ownership, interviewer assignment/feedback, conversion transaction/idempotency, invite token/consent/revocation and ZIP persistence/rollback. Missing focused contract is the candidate stage-transition/conversion-state matrix under GAP-0190.
- No code or test files were changed and no tests were run. No candidate personal data, uploaded documents, live invite/session, external identity provider, tenant database, migration, deployment or manual workflow dispatch/rerun was accessed.

**Batch 113 disposition:** Recruitment and candidate-onboarding source audit complete; GAP-0169, GAP-0172, GAP-0174, GAP-0181 and new GAP-0190 remain open for the consolidated correction phase. Proceed to Performance and Training.

### Batch 114 — Performance Management and Training audit (2026-12-26)

- Completed the source pass across Performance cycle/goal/appraisal routes, controllers, services and UI; Training session/nominations/attendance/feedback routes, controllers, services and UI; and existing company-ownership/tenant tests.
- **GAP-0166 confirmed:** Performance team goals/appraisals, dashboard and manager review are company-wide rather than constrained to the authenticated manager's reporting scope. submitManagerAppraisal verifies only that the manager user and target employee belong to the same company; it does not verify the manager-to-employee reporting relationship. Training management lists are also company-wide under view permission; self-service training lists bind to the authenticated employee.
- **GAP-0169 extended:** Performance goal approval route also uses performance.edit instead of performance.approve. This is the same approval-action permission mismatch already tracked across other modules.
- **GAP-0175 confirmed:** Training attendance can mark a session completed with an empty records array; attendance is not restricted to nominated employees; feedback accepts any active same-company employee without requiring nomination or recorded attendance. These are the same Training participant-integrity root cause already tracked.
- **GAP-0191 (new P2):** Performance finalization updates the appraisal row passed by ID but does not set type=final or create a separate final record. The dashboard's finalized count explicitly queries type=final, while self/manager submission only creates type=self/type=manager. Successful finalization therefore cannot create the record counted by the dashboard and can overwrite a self/manager appraisal. Existing tests do not cover successful finalization semantics.
- **GAP-0192 (new P2):** Training stores and displays max_participants but the nomination service never checks the existing nomination count or enforces capacity. Concurrent nominations are not serialized against a capacity claim; a session can exceed its configured intake.
- Goal weightage uses a company/cycle/employee advisory lock and enforces the 100% total; employee self-goal/appraisal reads and writes bind to the authenticated employee. Cross-company cycle, goal, appraisal, trainer, department, nomination and attendance ownership has focused tests.
- No code or test files were changed and no tests were run. No appraisal cycle, goal, review, training, nomination, attendance or feedback record was created or changed. No live tenant data, production database, migration, deployment or manual workflow dispatch/rerun was used.

**Batch 114 disposition:** Performance and Training source audit complete; GAP-0166, GAP-0169, GAP-0175, GAP-0191 and GAP-0192 remain open for consolidated remediation and regression verification. Proceed to Assets and Expenses.

### Batch 115 — Assets and Expenses audit (2026-12-26)

- Completed the source pass across Assets and Expenses routes/controllers/services, asset allocation/return and FnF exit linkage, receipt upload/validation/presigned download, claim approval/rejection, expense policy CRUD, UI workflows and existing ownership/receipt regression tests.
- **GAP-0166 confirmed:** Assets employee-allocation history and asset-detail allocations are company-wide under assets.view; Expenses claim lists/detail/receipt reads are company-wide unless callers supply mine=true, and getClaim ignores its employeeId argument. This remains in the shared same-company actor-scope workstream.
- **GAP-0169 confirmed:** Expenses pending/approve/reject routes continue to require expenses.edit instead of expenses.approve. Manager/Accountant approval entitlements therefore remain mismatched with route policy.
- **GAP-0193 (new P2):** Asset return stores the UI-selected FnF recovery flag and amount on asset_allocations, but the Employee Exit calculateFnF and processSettlement services never read these fields. Repository search found no other consumer; the UI option therefore records a recovery that does not flow into the settlement calculation.
- **GAP-0194 (new P1):** Expense approveClaim accepts caller-provided approvedAmount without a non-negative integer check or an upper bound against the corresponding expense item amount. It sums those values directly into the approved claim amount, allowing an API caller with approval access to approve more than the requested expenses or negative values.
- **GAP-0195 (new P2):** Expense policy CRUD stores per-category max_amount and receipt_required_above, but createClaim does not query or enforce active policies. Existing receipt validation ensures authentic file content, company object-key ownership and malware scanning; it does not enforce the configured policy thresholds.
- Asset allocation/return already use company-owned active Employees, an advisory allocation lock, conditional allocation/return writes and transactional asset-status updates. Existing tests cover cross-company references, concurrent state change rollback and company-safe detail/list reads.
- Expense claim ownership is resolved before sensitive claim/item reads; claim decisions use pending-state conditional writes; receipt uploads are bounded, signature-checked, malware-scanned, company-prefixed and only exposed through short-lived presigned URLs after claim ownership checks. Existing tests cover foreign-company claims/items and receipt object-key/content controls.
- No code or test files were changed and no tests were run. No assets were allocated/returned, no expense claim/policy/receipt was created or approved, no F&F settlement was calculated or paid, and no live tenant data/database, migration, deployment or manual workflow dispatch/rerun was accessed.

**Batch 115 disposition:** Assets and Expenses source audit complete; GAP-0166, GAP-0169 and new GAP-0193–GAP-0195 remain open for consolidated remediation and regression verification. Proceed to Compliance and Reports.

### Batch 116 — Compliance and Reports audit (2026-12-26)

- Completed the source pass across Compliance and Reports routes/controllers/services, PF/ESI/PT/TDS/LWF summaries and challan/return generation, UAN updates, TDS declaration self-service, Form 16 aggregation, filing calendar/seeding/mark-filed lifecycle, Reports attendance/payroll summaries, frontend Compliance pages and existing encryption/company-ownership integration tests.
- **GAP-0196 (new P1):** PT/TDS/LWF summary and challan/return routes use only compliance.view/create, yet TDS summary returns PAN and employee gross/TDS, PT returns employee gross/contributions, and LWF returns employee contributions. Reports payroll summary similarly returns per-employee gross/net salary and deductions under reports.view with no sensitive permission guard. PF/ESI and Form16 routes do have explicit sensitive guards; the unguarded endpoints are distinct from GAP-0166 actor scope and GAP-0177 permission provisioning.
- **GAP-0197 (new P1):** Form16 aggregates all payslips in the financial year without filtering related payroll_runs by locked/final status. processRun writes payslips before payroll is locked, so draft/unapproved payroll amounts can enter the Form16 export. Existing integration fixtures use locked runs only.
- **GAP-0198 (new P2):** LWF return generation checks only that payroll exists; unlike PF ECR, ESI challan and PT challan generation, it does not reject draft payroll. lwfSummary omits payroll status, so provisional figures can be returned.
- **GAP-0199 (new P2):** ensureFilings uses a read-then-create sequence with no database uniqueness key for company/type/month/year. The compliance_filings model has only a company_id index; concurrent ensure requests can create duplicate statutory filing rows.
- **GAP-0166 confirmed:** Reports attendance/payroll summary endpoints return employee-level company-wide records and lack manager reporting-line scope. This remains the shared same-company actor-scope workstream.
- **GAP-0177 / GAP-0144 reconciliation:** PF/ESI and Form16 endpoints currently carry explicit sensitive guards, but the built-in Roles templates/UI still cannot provision the required sensitive actions. Form16 sensitive-export guard is present in source; no permission provisioning or real export was performed.
- **Positive controls:** UAN batch update validates all employee IDs before writing and is transactionally all-or-nothing; UAN values are encrypted before persistence. PF/ESI summaries decrypt identifiers only behind explicit sensitive guards. TDS declaration reads/writes bind to the authenticated employee and company. Compliance payroll child queries are company-filtered and have two-company tests.
- Existing tests cover encrypted UAN persistence/decryption, company-scoped PF/ESI/PT/TDS/LWF summaries, TDS self-declaration ownership, filing company scope and report cross-company payroll isolation. Missing focused tests are unguarded sensitive-route policy, draft payroll exclusion from Form16/LWF and concurrent filing ensure idempotency.
- No code or test files were changed and no tests were run. No real PAN/UAN/ESI identifier, statutory export, challan, return, filing status or employee payroll data was changed or downloaded. No live tenant database, migration, deployment or manual workflow dispatch/rerun was used.

**Batch 116 disposition:** Compliance and Reports source audit complete; GAP-0166, GAP-0177, GAP-0144 and new GAP-0196–GAP-0199 remain open for consolidated remediation and regression verification. Proceed to Notifications, Automation and ESS.

### Batch 117 — Notifications, Automation and ESS audit (2026-12-26)

- Completed the source pass across mounted notification configuration routes/services, notification audience/read/WebSocket helpers and event notifier, Automation root/management/GST/KYC routes and queue/worker, ESS dashboard/leave/payslip/profile screens and their mounted Payroll/Attendance APIs, plus the existing notification audience/WebSocket and automation role/company/worker tests.
- **GAP-0200 (new P2):** ESSPayslips references an undeclared empId in its query key, enabled condition and employee-detail URL, causing a ReferenceError on render. After correcting that reference, the CTC request still targets GET /employees/:id, which requires employees.view; the Employee role template does not grant it and there is no self-only CTC endpoint. No component render or browser test covers this contract.
- **GAP-0179 confirmed:** ESS dashboard still calls singular /payroll/my-payslip while the mounted API exposes plural /my-payslips. The dashboard catches the failure and leaves latest net pay blank.
- **GAP-0180 confirmed:** ESS weekly attendance still sends from/to while attendanceService.list ignores those bounds. The widget therefore receives latest records, not the selected Monday–Sunday range.
- **GAP-0168 confirmed:** ESS employee document/bank self-service remains incomplete; no self-only GET contract was found for the missing Employee Documents/Bank tabs. The current Employee profile edit request continues to use the separate update-request workflow covered by GAP-0182.
- **Notifications positive controls:** mounted notification-configuration routes require auth/company context and settings permissions; secrets are encrypted and masked in configuration reads; SMTP tests use the hardened transport policy under GAP-0153. The generic notifications controller/feed APIs remain unmounted (GAP-0085 dormant helper and GAP-0093 product wiring decision). Audience-specific markRead logic now checks exact audience membership and WebSocket pushes require the exact tenant/company pair; these are source-level controls with focused unit tests.
- **Automation positive controls:** GST routes require auth, company context and Compliance module entitlement; lookup/status paths are rate-limited and task/session stores are company/user bound, TTL-pruned and capped (GAP-0150). HR task routes use trusted persisted system roles, not display-name matching; task cancellation is a company-scoped conditional update limited to active states (GAP-0089; GAP-0154 is its historical duplicate alias). Durable BullMQ processing re-resolves the Central tenant, Operational company, originating user and task before work; nested task logs/screenshots are company-bound. UIDAI portal automation remains hard-disabled by the release guard; no OTP/CAPTCHA/Aadhaar automation was run.
- **GAP-0085/GAP-0093 disposition:** announcement feed/read controller endpoints are still not mounted in the standard route tree. Keep the exact-audience helper dormant; do not expose it until the full route/audience authorization contract and product scope are approved.
- Existing tests cover notification audience marking, tenant/company WebSocket routing, notification configuration company ownership, trusted Automation role authorization, task company ownership, worker tenant/company/user re-binding and child log/screenshot ownership. No focused ESS page render/endpoint contract or live multi-instance GST task-cache test was found.
- No code or test files were changed and no tests were run. No notification email/SMS/WhatsApp was sent; no live GST lookup, UIDAI interaction, OTP/CAPTCHA, KYC upload, automation task, employee payslip or ESS personal data was accessed or changed. No production/customer database, migration, deployment or manual workflow dispatch/rerun was used.

**Batch 117 disposition:** Notifications, Automation and ESS source audit complete. Module audit batches 109–117 are now complete; GAP-0002 and platform-critical GAP-0003/0004/0005/0006 remain separately open and are not closed by this module pass. All module findings are consolidated in this Master GAP Register; application remediation and test changes remain deferred until the complete audit findings are reconciled, per the owner-approved sequential workflow.


### Batch 118 — Compliance sensitive-data route remediation (2026-12-26)

- Owner explicitly authorized the correction phase after completion of the HRMS source audit, with one module at a time, within PR #34 and the authorized branch.
- **GAP-0196 — partial, Compliance portion:** added `employees.view_sensitive` checks after the existing Compliance module action checks on PT summary, PT challan generation, TDS summary, LWF summary and LWF return generation. This aligns these employee-level statutory outputs with the existing PF/ESI sensitive-data boundary. The Reports payroll-summary endpoint remains open for its separate Reports pass.
- Added focused route-contract regression assertions to `backend/test/compliance-identifier-encryption.test.js` for all five protected endpoints.
- No production data, statutory identifiers, payroll records, filings, database schema, migration or live statutory export was accessed or changed. No tests have yet been run; exact-head automatic CI remains the next verification source. GAP-0197, GAP-0198 and GAP-0199 remain open for subsequent Compliance corrections.


### Batch 119 — Compliance payroll-finality controls (2026-12-26)

- **GAP-0197:** Form 16 payslip selection now requires the related payroll run to belong to the same company and have status `locked` or `published`. Draft and processed-but-not-locked payroll cannot contribute to Form 16 totals. Added a focused query-contract regression test.
- **GAP-0198:** LWF summary now returns the source payroll status; LWF return generation rejects a draft run with `PAYROLL_NOT_LOCKED`, and the controller maps that condition to a validation response rather than a server error. Added focused service regression coverage.
- No statutory export was generated and no payroll was processed, locked, published or changed. Tests have not yet been run; exact-head automatic CI is pending.


### Batch 120 — Compliance filing idempotency (2026-12-26)

- **GAP-0199:** `ensureFilings` now wraps the filing read/create sequence in a database transaction and takes a transaction-scoped PostgreSQL advisory lock keyed by company and filing period. Concurrent API requests for the same period now serialize across application instances before checking or inserting filing rows. No schema change or migration was made.
- Added a disposable-PostgreSQL integration case that issues three concurrent ensure calls and asserts exactly one row for each expected filing type.
- Residual boundary: direct out-of-band inserts that bypass `ensureFilings` are not constrained by a database unique index; adding such an index requires a separately authorized schema/migration change. Tests have not yet been run.


### Batch 121 — Reports sensitive-data boundary (2026-12-26)

- **GAP-0196 complete at source level:** Reports `GET /payroll/summary` now requires both `reports.view` and `employees.view_sensitive`, matching the employee-level statutory-data protection added to Compliance in Batch 118.
- Added a focused Reports route-contract regression test. Compliance and Reports portions of GAP-0196 are now both covered by source guards and focused test assertions.
- No report was generated and no payroll or employee data was accessed. Exact-head CI/test verification remains pending.


### Batch 122 — Expenses approval amount validation (2026-12-26)

- **GAP-0194:** Expense approval now validates every approved line amount before any item writes. Values must be non-negative whole numbers (numeric strings are accepted only when all characters are decimal digits), and cannot exceed the original requested item amount. The service no longer uses permissive `parseInt` coercion for approved values.
- The Expenses controller maps invalid and over-limit amounts to explicit HTTP 400 validation responses.
- Added disposable-PostgreSQL regression coverage for negative, fractional, malformed, blank and over-requested amounts, including proof that failed approvals leave both item and claim pending/unchanged.
- No expense claim was approved or changed outside the disposable test fixture. Tests have not yet been run.


### Batch 123 — Expenses policy enforcement (2026-12-26)

- **GAP-0195:** `createClaim` now loads active policies for the requesting company and the submitted item categories. Each item is rejected if it exceeds any active category maximum or exceeds a configured receipt threshold without a receipt. If duplicate active policies exist for a category, all are enforced conservatively (the most restrictive applicable limits win).
- Added explicit HTTP 400 controller responses for maximum-amount and receipt-required policy violations.
- Added disposable-PostgreSQL integration coverage for both policy rules and for ensuring rejected claims are not persisted.
- No expense claim or receipt was created outside the disposable test fixture. Tests have not yet been run.


### Batch 124 — Payroll mid-month joining proration (2026-12-26)

- **GAP-0189:** Payroll processing now retains the full month's scheduled working days as the salary denominator, but counts eligible/paid days only from `date_of_joining` onward. Attendance and overtime records before joining are ignored; approved leave mapping and LOP calculation begin on/after joining. This prevents a mid-month joiner from receiving a full-month salary when no LOP is recorded.
- Manual LOP recalculation now derives the employee's eligible working days from the original payslip's `paid_days + lop_days`, preserving joining-date proration and rejecting LOP values beyond eligible days.
- Extended the disposable-PostgreSQL payroll integration fixture with a mid-month joiner and assertions for initial salary proration plus subsequent manual LOP recalculation.
- No real payroll run was processed or changed. Tests have not yet been run.


### Batch 125 — Attendance correction audit trail (2026-12-26)

- **GAP-0184:** Manual Attendance correction now requires a non-empty correction reason and passes the authenticated actor ID from the controller. The service writes the attendance change and an `audit_logs` event containing company, actor, record identity, before/after attendance values and the reason inside the same database transaction. If the audit insert fails, the transaction rejects and the attendance update rolls back.
- The controller returns HTTP 400 when the correction reason is missing.
- Added focused service unit tests for actor/reason/before-after persistence and missing-reason rejection, plus an audit-schema contract assertion.
- No live attendance record was corrected. Tests have not yet been run.


### Batch 126 — Attendance zero-minute shift grace (2026-12-26)

- **GAP-0188:** Replaced truthy fallbacks with nullish defaults for late-arrival and early-departure grace in check-in, check-out and shared timing calculations. Explicit `0` now means zero minutes; null/undefined still use the 15-minute default.
- Exposed the existing timing calculation as an underscore-prefixed service helper for deterministic unit coverage; added zero-grace behavior assertions and source-contract checks for both check-in/check-out paths.
- No shift settings or attendance records were changed. Tests have not yet been run.


### Batch 127 — Leave application policy enforcement (2026-12-26)

- **GAP-0186:** Leave `apply` now enforces `allow_past_date`, `advance_notice_days`, `half_day_allowed`, `min_days_per_app`, `max_days_per_app`, `document_required/document_after_days` and `gender_specific` before reserving balance or creating an application. A supplied `documentUrl` is persisted to `leave_applications.document_url`.
- `updateLeaveType` now persists `min_days_per_app`, `max_days_per_app`, `advance_notice_days`, `allow_past_date` and `document_after_days`, which were previously omitted.
- The controller maps each policy violation to a clear HTTP 400 response. Invalid document-policy or gender-policy configuration fails closed.
- Added disposable-PostgreSQL integration coverage for policy boundaries and policy-field updates.
- Residual: this correction enforces presence of a supplied document reference; a dedicated Leave document upload/secure object-validation flow is not part of this GAP and remains a separate capability.
- No real employee leave application or balance was changed. Tests have not yet been run.


### Batch 128 — Leave accrual idempotency (2026-12-26)

- **GAP-0187:** Manual Leave accrual now acquires a PostgreSQL transaction advisory lock for each company, Leave Type and accrual period. Monthly types use a year-month key; yearly types use a year key; one-time types remain excluded as before.
- A period ledger row is written to `audit_logs` inside the same transaction as the balance increments. Repeated or concurrent calls detect the committed ledger and skip that type/period. If the ledger write fails, all balance increments in the transaction roll back; the previous best-effort audit behavior is removed.
- Added disposable-PostgreSQL concurrent invocation coverage and a source-contract assertion for the lock/ledger.
- No production leave balances were touched. Tests have not yet been run.


### Batch 129 — Leave correction workflow and accrual upgrade compatibility (2026-12-26)

- **GAP-0185:** Added and mounted `PUT /leave/:id/correct` behind `leave.edit`. The service requires an authenticated actor and non-empty correction reason; it permits only balance-safe transitions: pending→approved/rejected/cancelled and approved→cancelled. Approval/cancellation update leave balances and attendance provenance in the same Serializable transaction as the status change and audit event. Unsupported reversals/reopens fail with HTTP 409. The correction UI now offers only valid transitions for the current status.
- **GAP-0187 compatibility:** Before applying the new per-type period ledger, manual accrual checks legacy company/year audit rows from the relevant IST month/year window. This prevents the first post-upgrade call from repeating a legacy accrual already recorded in the same period.
- Fixed the concurrent accrual integration assertion to account for every eligible Leave Type processed by the fixture, rather than assuming only one type exists.
- Added integration coverage for correction status, balance/attendance effects and audit events, plus route/ledger contract assertions.
- No production leave applications or balances were modified. Tests have not yet been run.


### Batch 130 — Recruitment approval controls and candidate stage integrity (2026-12-26)

- **GAP-0174:** Requisition approval and rejection now require `pending_approval`, use status compare-and-set, verify an active same-company approver and prohibit creator self-approval/self-rejection. Editing an approved requisition returns it to `pending_approval` and clears `approved_by`.
- **GAP-0169 Recruitment portion:** approve/reject routes now use the dedicated `recruitment.approve` permission instead of `recruitment.edit`.
- **GAP-0190:** Candidate stage moves are forward-only (rejection remains available from non-terminal stages), joined is reserved for employee conversion, converted/joined/rejected candidates cannot be moved, and the write compares both current stage and `converted_employee_id` before creating history.
- Added requisition integration tests for creator separation, reapproval after edits and concurrent approval; added unit tests for stage graph, terminal guards and stale compare-and-set.
- No real requisition, candidate or employee conversion was changed. Tests have not yet been run.


### Batch 131 — Performance appraisal finalization (2026-12-26)

- **GAP-0191:** Finalization no longer updates the source self/manager appraisal row. It validates that both self and manager submissions are present and submitted, validates the final rating against the cycle rating scale, verifies the active same-company finalizer, and creates a separate `type='final'` record. A company/cycle/employee advisory lock prevents duplicate final rows; a second finalization is rejected.
- **GAP-0169 Performance portion:** Goal approval and appraisal finalization now require `performance.approve` instead of `performance.edit`.
- Added integration coverage proving a final row is created, self/manager rows remain unchanged, dashboard finalized count increments and repeat finalization is rejected; added route-permission contract assertions.
- No real appraisal was finalized. Tests have not yet been run.


### Batch 132 — Performance finalization API error contract (2026-12-26)

- Added explicit HTTP 409 responses for incomplete/duplicate finalization and HTTP 400 responses for invalid finalization source/rating.
- Added a controller-contract assertion for the new error mapping and completed missing test imports for the dedicated permission-route assertion.
- No additional business data or schema changes. Tests have not yet been run.


### Batch 133 — Performance manager reporting-line scope (2026-12-26)

- **GAP-0166 Performance portion:** Manager dashboard counts, team goal/appraisal reads, manager appraisal submissions, goal approvals and appraisal finalization now resolve only direct reports through `employees.reporting_to`. Requests without an employee-linked manager identity fail closed to an empty read scope or NOT_FOUND. Trusted HR system roles retain company-wide access.
- Controller scope derives from the authenticated employee ID and the same trusted-HR role helper already used by Leave.
- Extended disposable-PostgreSQL coverage with a manager, a direct report and an unrelated same-company employee; asserts manager reads/decisions exclude the manager's own and unrelated employee records while HR retains company-wide scope.
- No real goals or appraisals were changed. Tests have not yet been run.


### Batch 134 — Training capacity, attendance and feedback eligibility (2026-12-26)

- **GAP-0192:** Training nomination now takes a PostgreSQL transaction advisory lock per company/training, counts unique active company-owned existing nominations, and rejects any new batch exceeding `max_participants`. Existing nominations are skipped idempotently. Invalid capacity values are rejected at training creation.
- **GAP-0175:** Attendance requires a non-empty, duplicate-free list of valid records; each employee must be active, same-company and nominated for that training. A training can no longer be marked completed by an empty attendance submission.
- Feedback now requires a same-company active employee, an existing nomination and an attendance record with `attended=true`.
- Added disposable-PostgreSQL tests for sequential/concurrent capacity overflow, empty/non-nominated attendance, feedback eligibility, plus unit contracts.
- No real training, nomination or attendance record was changed. Tests have not yet been run.


### Batch 135 — Training manager reporting-line scope (2026-12-26)

- **GAP-0166 Training portion:** Training lists are filtered to general/manager-department trainings and trainings nominated for direct reports; nomination/attendance counts are computed only for direct reports. Training detail and nomination lists expose only direct-report participant data. Manager nomination, nomination removal and attendance writes are restricted to direct reports. Trusted HR roles retain company-wide scope.
- Added integration coverage for manager-scoped lists, detail, participant counts and writes; added unit coverage for a manager attempting to nominate a same-company non-report.
- No real training, nomination or attendance data was changed. Tests have not yet been run.


### Batch 136 — Training scope and capacity verification hardening (2026-12-26)

- Corrected the Training list response to return the filtered manager-visible training set rather than the unfiltered company list; removed a duplicate empty-scope branch.
- Capacity now counts only active, non-deleted company employees for existing nominations and validates new nominees as active.
- Extended integration coverage to record a direct-report attendance row so manager participant counts and detail responses are exercised end-to-end; cleanup now removes all training attendance rows for the fixture trainings.
- Tests have not yet been run.


### Batch 137 — Compliance source-fix reconciliation (2026-12-26)

- Reconciled the current authorized branch before changing code: the Compliance/Reports fixes for **GAP-0196–GAP-0199** are already present in source and have focused regression coverage.
- **GAP-0196:** PT/TDS/LWF employee-level routes use `employees.view_sensitive`; Reports payroll summary also requires sensitive permission. Route assertions exist in `compliance-identifier-encryption.test.js` and `reports-sensitive-access.test.js`.
- **GAP-0197:** Form 16 filters related payroll runs to `locked` or `published`; a focused query-contract test exists.
- **GAP-0198:** LWF summary exposes `payrollStatus` and return generation rejects draft payroll; a focused unit test exists.
- **GAP-0199:** `ensureFilings` serializes company/period seeding with a PostgreSQL transaction advisory lock; concurrent integration coverage exists.
- No duplicate source changes were made. These tests remain pending execution on the current PR head.


### Batch 138 — Sensitive permission provisioning in Roles (2026-12-26)

- **GAP-0177 fixed in source:** Roles UI now exposes `employees.view_sensitive`, `employees.edit_sensitive`, `employees.export_sensitive`, `employees.verify_documents` and `recruitment.view_sensitive`. Sensitive controls are shown only for applicable modules; enabling one also enables its base view/edit/export permission.
- Role templates now carry explicit sensitive keys. HR Admin grants sensitive view/edit/document verification (not sensitive export); Accountant grants sensitive view/export; Recruiter grants candidate-document sensitive view; Manager and Employee remain ungranted; Super Admin template grants all.
- Seed role definitions explicitly persist least-privilege grants: Super Admin full; HR Admin/HR Manager employee sensitive view/edit/document verification plus candidate-document view; Accountant sensitive view/export; Manager and Employee none.
- Added regression tests for template grants, Roles UI action exposure and seed-role defaults. No existing customer role assignments or production database were changed; seed execution was not performed.
- CI/build and restricted-role runtime acceptance remain pending.


### Batch 139 — Training service default contract and PostgreSQL lock result (2026-12-26)

- Kept the existing service-layer company-wide behavior for trusted internal callers by defaulting manager-scope parameters to `isHR=true`; all mounted controller paths explicitly pass the authenticated employee ID and trusted HR-role result, so manager requests remain fail-closed and direct-report scoped.
- Corrected the training capacity advisory-lock query to return an integer row rather than PostgreSQL's `void` return type. Prisma `$queryRaw` can now deserialize the result while the transaction-scoped advisory lock remains held.
- The prior Backend Tests run exposed these two Training regressions; this follow-up directly addresses them. The next run must confirm the Training integration and list-count tests.


### Batch 140 — Performance PostgreSQL lock and trusted service compatibility (2026-12-26)

- Corrected all five Performance advisory-lock queries (goal weight, self appraisal, manager appraisal and finalization paths) to return an integer row instead of PostgreSQL `void`, allowing Prisma `$queryRaw` to deserialize while preserving transaction locks.
- Preserved direct service-call compatibility for trusted internal/test callers by defaulting unscoped reads and legacy manager/finalization signatures to company-wide service behavior. Mounted controllers continue to pass authenticated manager employee ID and explicit trusted-HR status, so manager routes remain direct-report scoped.
- Finalization now verifies the source employee belongs to the authenticated company before validating appraisal type, ensuring foreign child records fail closed as NOT_FOUND.
- The previous Backend Tests run exposed these Performance issues; dedicated manager-scope tests passed, and this follow-up addresses the remaining observed failures.


### Batch 141 — Performance direct service read defaults (2026-12-26)

- Set the remaining direct service read methods (team goal and team appraisal listing) to preserve company-wide behavior for trusted internal callers. Mounted routes still pass `isHR=false` for managers and the authenticated employee ID, so the reporting-line restriction is unchanged for HTTP access.
- The follow-up corrects the two read defaults missed in Batch 140 before accepting the Performance module.


### Batch 142 — Attendance correction regression contract (2026-12-26)

- Updated the manual correction regression fixture to call the mounted service contract with an authenticated actor and the required correction reason, and to assert the audit row contains the actor, correction action and persisted reason.
- The production service already correctly rejects a missing reason and writes the before/after audit event transactionally; the old test omitted both actor and reason and therefore tested an invalid API call.
- The first Backend Test run exposed this stale fixture. No Attendance customer records were changed.


### Batch 143 — Compliance filing lock and sensitive-route regression syntax (2026-12-26)

- Changed `ensureFilings` advisory-lock query to return an integer row instead of PostgreSQL `void`, fixing Prisma deserialization failures in both concurrent filing seeding and the Compliance dashboard.
- Replaced malformed over-escaped PT/TDS/LWF route regular expressions with route-line assertions that check each exact endpoint, base permission, sensitive permission and controller handler.
- Existing Form 16 locked/published filtering and LWF draft-payroll rejection remain unchanged.
- No filing rows or payroll data were changed. CI must verify the fix.


### Batch 144 — Leave mutex, balance transitions and accrual ledger verification (2026-12-26)

- Added one company-bound per-employee leave mutex shared by application, approval, rejection, cancellation and HR correction transactions. Application requests increment the mutex version only after overlap/policy/balance validation succeeds, so rejected duplicate requests do not commit a reservation version.
- Approval/rejection/cancellation/correction re-check application state after acquiring the employee mutex and use conditional status claims; Read Committed transactions now serialize against the mutex instead of relying on stale Serializable snapshots.
- Balance mutations now lock an existing employee/type/year balance row before atomic increments, preventing concurrent status transitions from losing pending/used changes.
- Manual accrual advisory lock now returns a Prisma-compatible integer. Period ledger audit remains in the same transaction as accrual; an audit write failure rejects and rolls back the balance changes.
- Updated regression fixtures for transactional rollback, per-type/year audit payload, six trusted-HR controller checks and the Jan 14 reservation release. No customer balances or applications were changed.
- CI verification is pending.


### Batch 143 — Leave concurrency regression fixture correction (2026-12-26)

- Corrected the Leave transactional lifecycle integration test's expected employee mutex version from 2 to 3. The fixture has already committed three successful applications by that assertion (Jan 5, Jan 8, Jan 14); later correction/cancellation does not decrement the monotonic reservation counter.
- The first assertion failure aborted the Jan 14 cleanup, which left a pending reservation and caused four subsequent balance assertions to fail as cascading test contamination. No Leave service logic was changed because the observed evidence identified a stale test expectation, not a demonstrated service defect.
- Re-run the complete Backend Tests workflow to confirm the five Leave lifecycle assertions pass and check for any independent remaining failures.


### Batch 144 — Roles API delegated privilege escalation guard (2026-12-26)

- Added `requireSettingsAdminRole` and `requireSetupComplete` to every Roles mutation route (create, update, delete, assign); generic settings permission alone is no longer sufficient.
- Role create/update now enforce a strict permission ceiling: a role can only receive actions that the acting administrator's persisted permission document explicitly grants. Malformed permission documents are rejected.
- Role assignment rejects self-assignment. Assigning the global Super Admin system role requires an already-authorized system Super Admin or verified Platform Admin; HR Admin/HR Manager cannot elevate a user into Super Admin.
- Controller maps escalation/validation failures to 403/400. Added restricted PostgreSQL integration coverage for self-assignment, HR Admin-to-Super-Admin assignment, allowed Super Admin assignment, and create/update permission-ceiling bypass attempts.
- Existing internal service callers without actor context retain their trusted service contract; mounted HTTP mutation routes now supply and enforce actor context.
- Exact-head Backend Tests, Frontend Build and PostgreSQL CI remain pending; no live role was created or assigned.

- Follow-up: corrected role-name normalization regex to match whitespace and hyphens (single `\s` escape) before CI verification.

- Follow-up: PostgreSQL run confirmed the escalation assertions execute, but the integration-test cleanup hook initially omitted the newly added test user, causing a foreign-key failure during teardown. The shared teardown now deletes all fixture users/roles before companies.


### Batch 145 — Exact-head CI verification reconciliation (2026-12-26)

- On exact commit `fa47f5c11afaef52c5b86fb0028f1b12934fdbc2`, all four automatic checks passed: Backend Tests, Frontend Build, Tenant Migration PostgreSQL Integration and Tenant PostgreSQL Baseline Generation.
- The passing Backend Tests run includes Roles sensitive permission templates/UI/seed regression tests, the Roles API escalation integration fixture (including cleanup), Attendance correction reason/audit contract, Leave transactional lifecycle and the Training/Performance concurrency and ownership regression suites.
- GAP-0171, GAP-0177 and GAP-0184 remain source-fixed with authenticated API/role acceptance evidence still outstanding; no production or customer database was used, no seed was executed, and PR #34 remains unmerged.


### Batch 146 — Employee sensitive-read access auditing (2026-12-26)

- Added fail-closed actor-attributed `view_sensitive` audit writes for Employee document metadata reads, bank-account collection reads and document-download metadata reads. Events record company, actor, employee/document target, access type/count and request IP; they do not copy bank account numbers, document numbers, file URLs or document contents into the audit payload.
- Audit writes execute inside the same Operational DB transaction as the metadata read. Missing actor context or failed audit insertion aborts the transaction; the controller returns 403/503 rather than disclosing sensitive data without an audit record.
- Updated controller calls to pass authenticated actor/IP and added unit regressions for document/bank/download audit content and fail-closed bank-read audit failure. Candidate-onboarding document access retains its existing fail-closed audit path.
- Exact-head CI and authenticated API acceptance pending; no employee document or bank record was accessed in a live tenant.

- Follow-up: exact-head Backend Tests exposed five legacy service fixtures that invoked the newly audited sensitive-read service methods without an authenticated actor/audit-log mock. Updated unit and restricted PostgreSQL fixtures to pass a test actor and assert the additional audit event; production controller already supplies the authenticated actor/IP.


### Batch 147 — Exact-head sensitive-read audit verification (2026-12-26)

- On exact code/test commit `dc73022f24dcb0a5e849b5328d6984adff7dc57d`, all four automatic CI checks passed: Backend Tests, Frontend Build, Tenant Migration PostgreSQL Integration and Tenant PostgreSQL Baseline Generation.
- Backend Tests passed the employee bank/document ownership, sensitive-read audit success/fail-closed unit tests and restricted PostgreSQL nested-ownership suite with the authenticated test actor supplied.
- GAP-0176 is source-fixed with CI verified; authenticated API acceptance and operational audit-retention review remain pending. No production employee data was accessed.


### Batch 148 — Dashboard same-company actor authorization (2026-12-26)

- Added router-wide protected-role authorization to both Dashboard endpoints. A caller must have a system-backed HR-admin role (or verified Platform Admin bypass) and explicit `reports.view`; ordinary Employee/Manager/custom display-name roles are denied even when they are in the same company.
- Minimized upcoming birthday payloads to employee ID and display name only; employee code and full date of birth are no longer returned. Date of birth remains used internally only to calculate the seven-day birthday window.
- Added unit coverage for protected system-role enforcement and restricted PostgreSQL response assertions for birthday field minimization. Existing company-isolation counts and activity filtering remain covered.
- Exact-head CI and authenticated API acceptance pending; no live dashboard data was accessed.


### Batch 149 — Exact-head Dashboard authorization verification (2026-12-26)

- On exact commit `55b0ceece8e728089e9c225d7c3b65284b7f588d`, all four automatic CI checks passed: Backend Tests, Frontend Build, Tenant Migration PostgreSQL Integration and Tenant PostgreSQL Baseline Generation.
- Backend Tests passed the protected system-role/reports.view guard assertions and restricted PostgreSQL company-isolation plus birthday-data minimization assertions.
- GAP-0178 is source-fixed with CI verified; authenticated API role-denial acceptance remains pending. PR #34 remains open and unmerged.


### Batch 150 — Compliance sensitive-data and statutory output verification (2026-12-26)

- Reconciled GAP-0196 through GAP-0199 against current route/service code and tests. PT/TDS/LWF employee-level routes and Reports payroll summary require explicit `employees.view_sensitive`; Form 16 excludes draft/unlocked payroll runs; LWF returns reject draft payroll; concurrent filing seeding is serialized by a company/period advisory lock.
- The exact code/test commit `55b0ceece8e728089e9c225d7c3b65284b7f588d` passed all four automatic checks. Backend Tests included the PT/TDS/LWF/Reports sensitive-route assertions, Form 16 locked/published query contract, LWF draft rejection and concurrent ensureFilings integration test.
- No further source changes were needed for these four findings in this batch. GAP-0196 through GAP-0199 have exact-head CI evidence recorded; authenticated API acceptance and deployment/runtime evidence remain separate.


### Batch 151 — Payroll joining-date proration verification (2026-12-26)

- Reconciled GAP-0189 against current Payroll source and integration coverage. `processRun` clips eligible paid dates to `date_of_joining` while retaining the full month's scheduled-working-day denominator; pre-joining attendance/leave/overtime do not inflate payable days.
- The retained Payroll PostgreSQL integration fixture creates a mid-month joiner and asserts paid days start on joining date, basic/HRA are prorated against full-month working days, and manual LOP edits preserve the joining-date baseline.
- Exact code/test commit `55b0ceece8e728089e9c225d7c3b65284b7f588d` passed Backend Tests, Frontend Build, Tenant Migration PostgreSQL Integration and Tenant PostgreSQL Baseline Generation. No payroll run was executed against customer data.


### Batch 152 — Organization-unit deletion and Recruitment references (2026-12-26)

- Department, Designation and Branch deletion now counts same-company, non-deleted requisitions in active workflow states (`pending_approval`, `approved`, `posted`) and returns `HAS_REQUISITIONS` rather than soft-deleting a referenced unit. Existing employee-count guard remains first; all checks and soft deletion execute in the existing Serializable transaction.
- Controller returns a validation response explaining that active Recruitment requisitions reference the organization unit.
- Added a shared regression matrix for all three organization-unit types proving active requisitions block deletion and the delete update is never reached. Existing ownership-count fixtures now return zero requisitions.
- Exact-head CI pending; no real requisition or organization unit was changed.


### Batch 153 — Settings department deletion fixture correction (2026-12-26)

- The automatic Backend Tests run on source head `376fb305b23359ce8e3bee12b0ec93affae650ee` passed 1,024 tests and failed one focused Settings unit test: the existing department-deletion fixture did not mock the newly added `job_requisitions.count` transaction query, so it failed before reaching its ownership assertion.
- Updated `backend/test/settings-department-count-ownership.test.js` to assert the company-scoped active-requisition query and return zero for the foreign-employee positive deletion case. No application source behavior was changed in this follow-up.
- Test-fixture commit: `099bd4001487b3501b3a65ffef01ad66ea4667da`. Exact-head automatic CI verification is pending; do not mark GAP-0181 CI-verified until the new Backend Tests run passes.
- No real organization unit or requisition was changed.


### Batch 154 — ESS payslip and weekly attendance contracts (2026-12-26)

- **GAP-0179:** corrected the ESS dashboard's latest-payslip request from the unmounted singular endpoint to the mounted `/payroll/my-payslips` list endpoint. The separate payslip-list page was already using the plural endpoint.
- **GAP-0180:** Attendance list now accepts a complete, valid ISO `from`/`to` pair, applies an inclusive date window using `gte from` and `lt (to + 1 day)`, and preserves company/employee filters. Partial, malformed, reversed and conflicting ranges fail with HTTP 400.
- Added `backend/test/attendance-list-date-range.test.js` for inclusive range, company/employee scoping and invalid-range rejection. Exact-head automatic CI is pending; no employee attendance or payslip data was changed.
- Source/test commits: `d902ec8bcf0253927097cf57311cc37e23316305`, `ce776797a220886e7ff7d9c31089e720d2d7ce69`, `e5f4512ac63bfd21794516749ec2a96ddfda7be0`, `9eb87a5e4664701aa6e0d0349729839eda7e71a8`.


### Batch 155 — Register-wide owner review and self-contained correction tranche (2026-12-26)

- Completed a register-wide count of 200 historical IDs: 182 remain canonical tracking rows and 18 are aliases/duplicate/residual references. The first-pass open/partial worklist contained 36 distinct items (30 Open + 7 Partial, with GAP-0010 overlapping the two labels). After this tranche, ten previously Open/Partial IDs have source corrections recorded; they remain pending exact-head CI/browser verification and are not marked Verified Closed.
- Owner-facing classification: 18 workstreams are suitable for independent source/test work; 18 require owner decision, infrastructure/provider access, schema/migration/deployment approval or independent operational evidence. GAP-0006 and GAP-0193 are in the latter group because restore/backup proof and F&F asset-recovery schema/accounting semantics cannot be safely closed by application code alone.
- Corrected/advanced GAP-0071, GAP-0112, GAP-0165, GAP-0167, GAP-0168, GAP-0172, GAP-0173, GAP-0182, GAP-0183 and GAP-0200. GAP-0006's row was corrected to acknowledge the existing isolated encrypted restore CLI/service; independent restore proof and full Central/MinIO/shared coverage remain open. GAP-0019's row was corrected to acknowledge the existing Playwright-enabled frontend test workflow.
- Main source/test changes include Attendance shift wrapper order; fail-closed Employee PII unmask audit; least-privilege Employee role seeding and login assignment; terminal employment/login/restore guards; serialized partial Employee updates; ESS self-profile and annual CTC endpoint; HR Documents/Bank list loading with masked account values; employee-specific verification consent wording; nested profile-request application; and Employee/exit date chronology validation.
- Regression coverage updated/added in backend/test/employee-service-ownership.test.js, employee-sensitive-read.test.js, employee-sensitive-permissions.test.js, hrms-gap-regression-contracts.test.js, and tenant-registration-http-postgres.integration.test.js. Automatic CI was triggered by source/test commits; exact-head results are pending. No production/customer DB, migration, deployment, external provider, manual workflow dispatch, destructive operation or PR merge was performed.


### Batch 156 — ESS response-contract and browser-journey tranche (2026-12-26)

- Found and corrected an additional API response-normalization defect: the shared Axios interceptor already unwraps the standard { success, data } envelope, while ESS and Employee Profile components were reading a second .data layer. ESS Dashboard/Leave/Payslips/Profile and EmployeeProfilePage now accept the normalized payloads; payslip list, latest payslip, CTC, profile, education/family/experience, documents, bank accounts and PII unmask display no longer depend on a redundant nested data property.
- Added Playwright browser journey frontend/test/ess.browser.test.js using an Employee account with employees.view=false. It verifies the identity-bound self-profile and annual CTC/payslip pages render and call only the employee-scoped API routes. Expanded the frontend E2E workflow contract to require this test.
- GAP-0012 is now Partially addressed, not closed: complete HR business-flow E2E and responsive coverage remain. GAP-0019 remains Partially addressed because CI runs the browser tests but not every end-to-end module journey.
- Automatic Frontend Build, Backend Tests, Tenant Migration PostgreSQL Integration and baseline-generation workflows were triggered by the latest source/test commits; exact-head results are pending. No live employee/payroll data was read or changed; no production DB, migration, deployment, payment, manual workflow dispatch or merge was performed.


### Batch 157 — Customer-managed database destination hardening (2026-12-26)

- The shared tenant storage resolver now blocks known cloud metadata/link-local destinations, requires an exact comma-separated CUSTOMER_DATABASE_ALLOWED_HOSTS entry for external_cloud and explicitly configured cloud DB URLs, and rejects private/reserved literal IP targets for external-cloud connections. Customer local mode retains private-LAN/loopback support for customer-controlled servers while still rejecting metadata/link-local destinations.
- Added regression cases for allowed host, non-allowlisted host, metadata IP and private external IP. Documented the allowlist in backend/.env.example and HRMS_Blueprint/25_TENANT_STORAGE_RESOLVER.md.
- This does not close GAP-0042: a hostname allowlist cannot prevent DNS rebinding or pin the destination address. CUSTOMER_DATABASE_CONNECTIONS_ENABLED must remain false until deployment egress firewall policy is verified. No customer DB connection, DNS lookup, production configuration change or network test was performed.


### Batch 158 — Payroll/Compliance employee identity binding (2026-12-26)

- GAP-0046 was advanced to Partial: Payroll self-payslip/CTC and Compliance TDS declaration GET/POST now independently resolve the authenticated employee using employee_id + company_id + deleted_at IS NULL + status IN (active, probation, notice) before child-table access or write. TDS controller returns 403 for a missing/inactive/foreign employee instead of a generic 500.
- Added backend/test/compliance-tds-declaration-ownership.test.js for positive company-bound reads and negative foreign/deleted/terminal cases, including no child read/write on failed Employee validation.
- The wider 88-model scalar-reference inventory remains open; this batch does not close GAP-0046. Automatic Backend CI is pending for the new commit.


### Batch 159 — TDS ownership, ESS leave browser journey and payroll retry hardening (2026-12-26)

- Extended GAP-0046 to require active/probation/notice, non-deleted Employee ownership under authenticated company for both TDS declaration GET and POST. Added 403 handling and backend/test/compliance-tds-declaration-ownership.test.js. Payroll self-payslip/CTC already use the shared active-session Employee check.
- Extended the ESS Playwright browser journey to submit a leave request using a mocked employee session with employees.view=false; it now covers self-profile, payslip/CTC and leave submission in one Employee browser flow. Frontend Build run 1749 passed after the leave journey was added.
- Exact-head Backend run 4826 exposed a serializable P2034 conflict during leave-encashment payroll reprocessing. Updated processRun to retry five times with bounded exponential backoff and added payroll-serializable-retry.test.js. This is a targeted concurrency-hardening change; the reprocessing integration case must pass on the new exact head before GAP-0106 is verified.
- No production payroll run, live TDS declaration, employee record or customer database was accessed or modified. No schema/migration/deployment/payment/provider operation or PR merge was performed.


### Batch 160 — Authentication employee lifecycle binding (2026-12-26)

- Authentication now uses one shared hasActiveEmployee guard for password login, OTP login and refresh. A linked employee must exist, be non-deleted and have status active/probation/notice; resigned, retired, terminated, unknown or missing linked Employee rows fail closed. Existing hasValidCompanyRelations continues to enforce employee.company_id == user.company_id and role company/global-system ownership.
- GAP-0167 and GAP-0046 rows updated to include password/OTP/refresh boundaries. Added static auth contract assertions in backend/test/auth-company-selection.test.js. Automatic Backend CI is pending for the new auth commits.


### Batch 161 — Exact-head test evidence and payroll reprocessing recovery (2026-12-26)

- Backend Tests run 51974264776 (#4833) passed 1,053/1,053, 0 failed, 0 skipped, 0 cancelled and 0 todo on source head 300d6032d159f04913d707635ab74a0ddc982b64. The previously failing leave-encashment reprocessing case passed after bounded serialization retry/backoff; the new retry tests also passed.
- Frontend Build run 51974264848 (#1754) passed 12/12 tests, 0 skipped, and the production build. This includes the Employee self-profile/Payslips/CTC/leave browser journey and Platform Admin browser test.
- On the same source head, Tenant Migration PostgreSQL Integration run 51974264793 and Tenant PostgreSQL Baseline Generation run 51974264831 both completed successfully. No migration or database operation was run against customer/production data; these were disposable CI jobs.
- Subsequent auth lifecycle guard commits were pushed after this evidence; their exact-head Backend/Frontend/PostgreSQL reruns are pending. Do not treat the earlier green SHA as proof of the later auth changes.


### Batch 162 — Backend zero-skip proof and final auth rerun (2026-12-26)

- GAP-0031 is Partially addressed after Backend Tests run 51974264776 (#4833) passed 1,053/1,053, 0 failed, 0 skipped, 0 cancelled and 0 todo. This is the current-branch zero-skip proof for the expanded backend suite; coverage-depth concerns remain.
- The subsequent auth employee-state guard commit has passed Frontend Build run 51974651518 (#1757), 12/12 tests, 0 skipped, production build passed; Tenant Migration PostgreSQL Integration run 51974651467 and Tenant PostgreSQL Baseline Generation run 51974651479 also succeeded. Backend Tests run 51974651470 (#4836) is still in progress at the time of this update.
- Current distinct unresolved worklist remains 26 (19 Open + 7 Partial); no GAP was marked Verified Closed solely from aggregate CI.


### Batch 163 — Auth guard syntax correction and CI rerun (2026-12-26)

- Backend run 51974651470 (#4836) caught a syntax error in the refresh-route guard introduced while replacing the legacy terminal-status condition. The failure was a parser error, not a failing identity assertion. Corrected the conditional to `if (!authService.hasActiveEmployee(user))` in backend/modules/auth/auth.routes.js.
- The correction is committed as 39169eebbeaa170023cd35e8563fdc9ac29f206b. New automatic runs are queued: Backend Tests #4840, Frontend Build #1761, Tenant Migration PostgreSQL Integration #4181 and Tenant PostgreSQL Baseline Generation #937. Do not mark GAP-0167/GAP-0046 verified until the exact-head backend run passes.


### Batch 164 — 88-model inventory evidence refresh (2026-12-26)

- Appended current source/test evidence to 13 Operational model manifest rows: employees, users, roles, employee_exits, employee_bank_accounts, employee_addresses, employee_education, employee_family, employee_prev_employment, employee_salaries, attendance, tds_declarations and shifts. Their status remains NEEDS_RECHECK; evidence notes are not model verification.
- Preserved all 88 model rows and current ledger counts 71 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED. The 17 unassessed models are explicitly listed in GAP-0002. Several appear legacy, dormant or deferred, but those classifications require owner disposition and were not silently changed.
- The static inventory test still requires deterministic ownership disposition for all 88 models and the inventory remains copyAllowed=false / inventoryOnly=true. No customer/production catalog was queried, and no migration/copy operation was performed.


### Batch 164 — Employee photo metadata stripping regression coverage (2026-12-26)

- Added backend/test/employee-photo-metadata-stripping.test.js. It exercises all four accepted formats: JPEG APP1/APP13/COM removal, PNG eXIf/text chunk removal, WebP EXIF/XMP removal plus VP8X metadata flag clearing, and GIF comment/XMP removal while retaining image payload/trailer. Malformed and over-5-MiB input must fail closed.
- Updated the 88-model manifest note for employee_photo_consents and GAP-0037 evidence. The model remains NEEDS_RECHECK and GAP-0037 remains Partial because consent withdrawal, legacy-photo migration, retention/deletion and live MinIO/ClamAV deployment proof are still outstanding.
- Four CI workflows passed on the immediately preceding source head c98fbf6ffda36a488e1ccf7b25b0330ee50f61c. No CI run/status is yet visible for the new photo-test commit; do not claim this new test is passing until exact-head CI reports.


### Batch 165 — Customer database IPv6 destination hardening (2026-12-26)

- Hardened tenantStorageResolver host classification using Node's IP parser. IPv4 parsing no longer accepts malformed dotted strings; external targets now reject private/reserved/documentation/benchmarking IPv4 literals, IPv4-mapped/compatible IPv6 loopback/private addresses, non-global-unicast IPv6, ULA, link-local, multicast, documentation, benchmarking, discard-only and ORCHID ranges.
- Explicitly block AWS IPv6 metadata endpoint fd00:ec2::254 in local as well as external modes. Added tests for public global IPv6 allow, mapped loopback, ULA, link-local, multicast, documentation prefix and local metadata block. Updated resolver policy documentation.
- GAP-0042 remains Partial: DNS rebinding and deployment egress firewall enforcement still require infrastructure evidence. New exact-head CI is not yet visible; no live/customer DB connection was attempted.


### Batch 166 — IPv6 link-local prefix correction (2026-12-26)

- Review found the first local-mode IPv6 link-local check only matched the `fe80` first hextet, which missed the rest of the `fe80::/10` range (for example `fe90::1`). Updated the mask to block the full prefix and added a local-mode regression case alongside the AWS IPv6 metadata endpoint test.
- This is a source/test correction only. The current head still has no reported CI run/status; the preceding `c98fbf6` four-workflow green result does not cover these later photo/IPv6 changes.


### Batch 167 — Master gap count reconciliation (2026-12-26)

- Recounted the canonical master table directly: 200 historical IDs represented, 182 canonical rows and 18 aliases/residual duplicates. Current unresolved canonical work is 37 distinct IDs: 18 Open, 8 Partial and 11 source-fixed/implemented but still awaiting verification or acceptance evidence. This replaces the stale 26 count.
- Current 88-model status remains 71 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED (88 Operational models; 20 Central models tracked separately). No model status was promoted by this batch.
- Reconciled independent work split to 19 self-contained source/test workstreams and 18 owner/operations-dependent workstreams. The latter include paid promotion, migration/deployment lifecycle, restore proof, product scope, UIDAI trust anchor, DNS/SSL provider, holiday-calendar authority and F&F accounting semantics.


### Batch 168 — ESS attendance dashboard browser journey (2026-12-26)

- Extended frontend/test/ess.browser.test.js so the restricted Employee browser session (employees.view=false) loads the ESS dashboard, requests company/employee-scoped attendance, renders a present attendance row, then proceeds through self-profile, Payslips/CTC and leave application.
- Updated GAP-0012/GAP-0019 evidence. This remains a mocked browser integration journey; it does not replace a real authenticated HTTP/PostgreSQL two-company integration test. Exact-head CI is still not visible for the later test commits.


### Batch 169 — Exact green CI checkpoint reconciled (2026-12-26)

- Source head `c98fbf6ffda36a488e1ccf7b25b0330ee50f61c` has four successful workflows: Backend Tests #4843 (1,053/1,053, 0 failed, 0 skipped, 0 todo), Frontend Build #1764 (12/12, 0 skipped, production build passed), Tenant Migration PostgreSQL Integration #4184 and Tenant PostgreSQL Baseline Generation #940.
- Updated GAP-0012, GAP-0019, GAP-0031, GAP-0046 and GAP-0106 to point to that exact green source head. Subsequent employee-photo, IPv6 destination and ESS attendance browser test commits are later than c98 and have no reported workflow runs/status yet. No green result is attributed to those later commits.


### Batch 170 — Customer-local IPv6 URL formatting correction (2026-12-26)

- The IPv6 metadata/link-local tests exposed a separate local URL construction concern: raw IPv6 literals must be bracketed when assigned to a WHATWG URL hostname. `buildLocalPostgresUrl` now detects IPv6 via `net.isIP` and writes `[address]`, preserving IPv6 customer-hosted PostgreSQL support while the resolver blocks metadata/link-local ranges. Added a positive ULA formatting test.
- GAP-0042 remains Partial pending exact-head CI and deployment egress/DNS-rebinding controls. No local/customer database connection was attempted.


### Batch 171 — IPv6 CI failure triage and correction (2026-12-26)

- Backend run #4847 (source head `61bf74e6f80366d06aa78d93e1aadec5d4074701`) executed 1,060 tests: 1,058 passed, 2 failed, 0 skipped. Both failures were confined to the new IPv6 resolver tests: the private mapped-loopback target hit the allowlist rejection before the blocked-address check, and the local-mode test omitted the injected decryptor required by the local credential contract.
- Corrected the resolver to reject private/reserved literal IPs before allowlist matching, corrected test fixtures to inject an identity decryptor, and corrected local IPv6 URL formatting to bracket literals. Latest source/test head is `42e0e1b213a4d4fbf0351845f538d96c3d8b7244`; no exact-head workflow run is reported yet.
- On the same failed-test source head `61bf74e`, Frontend Build, Tenant Migration PostgreSQL Integration and Tenant PostgreSQL Baseline Generation all passed. These green results do not replace the failed Backend Tests result.


### Batch 172 — IPv6 documentation-prefix regression correction (2026-12-26)

- Backend Tests run #4862 on source head `61bf74e6f80366d06aa78d93e1aadec5d4074701` exposed one remaining IPv6 regression: the special-purpose check rejected the low 2001::/23 ranges but did not explicitly reject the documentation prefix `2001:db8::/32`; the allowlisted literal `2001:db8::1` therefore passed unexpectedly.
- Updated `backend/shared/utils/tenantStorageResolver.js` to reject the full `2001:db8::/32` documentation prefix. The existing `tenant-storage-resolver.test.js` regression fixture already includes `2001:db8::1` and now passes without weakening the allowlist or customer-local IPv6 behavior.
- Exact corrected source head `8f86fe64a572e0488b6ac57e10e19a8e1f02119f` passed all four automatic PR workflows: Backend Tests #4862 (1,061/1,061, 0 failed), Frontend Build #1783 (12/12 tests, 0 skipped, production build passed), Tenant Migration PostgreSQL Integration #4203, and Tenant PostgreSQL Baseline Generation #959. This is exact-head evidence for the code correction; it does not establish DNS-rebinding or deployment egress-firewall controls, so GAP-0042 remains Partial.
- No manual workflow dispatch/rerun, customer/production database connection, migration, deployment, or PR merge was performed.


### Batch 173 — GAP-0001 HTTP/PostgreSQL authentication acceptance (2026-12-26)

- Existing disposable HTTP/PostgreSQL acceptance coverage was confirmed running in the exact-head Backend Tests workflow: password login, OTP send/verify, tenant/company identity binding, concurrent refresh rotation/replay rejection, logout revocation and password-change token-version revocation.
- Backend Tests #4862 on source head `8f86fe64a572e0488b6ac57e10e19a8e1f02119f` passed 1,061/1,061 with zero failures. The two relevant integration subtests passed (subtests 92 and 117); neither was skipped. GAP-0001 is now Verified Closed for this stated auth acceptance scope.
- This used disposable Central and Operational PostgreSQL test databases only. No production/customer data, deployment or migration was involved.


### Batch 174 — GAP-0043 / GAP-0044 legacy DB-config retirement verification (2026-12-26)

- The existing regression suite was confirmed on exact source head `8f86fe64a572e0488b6ac57e10e19a8e1f02119f`: all three legacy DB-config handlers return HTTP 410; the routes remain wired only to disabled handlers; the Settings controller no longer opens direct Prisma connections or reads/writes `tenant_db_config`; and the obsolete tenant Settings database tab is removed.
- Backend Tests #4862 passed 1,061/1,061 with 0 failures; focused subtests 452–454 passed. GAP-0043 and GAP-0044 are marked Verified Closed for the reviewed legacy Settings API surface.
- No live/customer database connection or production operation was performed.


### Batch 175 — Multi-tenant password reset and OTP verification (2026-12-26)

- Exact-head Backend Tests #4862 verified the multi-workspace password-reset selection helper and route contract (subtests 542–548 and 85–86), tenant/company-scoped OTP identity and send/verify consistency (subtests 520–525), plus the real HTTP/PostgreSQL OTP login flow (subtests 92 and 117).
- The backend suite passed 1,061/1,061 with zero failures. GAP-0065, GAP-0067 and GAP-0069 are marked Verified Closed for their recorded workspace-selection, tenant/company OTP namespace and forgot-password resolver-binding root causes. This does not assert any production email delivery; email adapters were stubbed in disposable integration tests.
- No production/customer DB, deployment, migration or live email delivery was used.


### Batch 176 — Close the 18 self-contained module corrections (2026-12-26)

- Confirmed the existing source corrections and focused regression coverage for GAP-0182–GAP-0192 and GAP-0194–GAP-0200 on exact source head `8f86fe64a572e0488b6ac57e10e19a8e1f02119f`. Their relevant backend unit, route-contract and disposable PostgreSQL subtests passed in Backend Tests #4862 (1,061/1,061, 0 failures, 0 skipped); the ESS/browser-related coverage also passed in Frontend Build #1783 (12/12, 0 skipped, production build passed).
- These 18 self-contained items are now recorded Verified Closed. GAP-0193 remains open because the F&F asset-recovery amount affects settlement/accounting semantics and needs the owner's decision; it is not silently included in this closure.
- Together with GAP-0001 (Batch 173), this closes 19 independently actionable code/test workstreams. This does not close unrelated platform/operations dependencies or authorize schema changes, migrations, deployments or production/customer data operations.


### Batch 177 — Owner-approved Option A release migration groundwork (2026-12-27)

- The owner selected Option A: versioned PostgreSQL migrations are to run before each application release.
- Moved the existing Central schema migration invocation out of the ordinary Railway `startCommand` and into `deploy.preDeployCommand` in both `railway.json` and `backend/railway.json`. The app start commands now only launch `server.js`, avoiding repeated DDL attempts on each app instance/restart.
- Added the matching one-time `release` process to `backend/Procfile`; its `web` process remains migration-free.
- Added `backend/test/migration-release-stage.test.js` to enforce the Railway and Procfile boundaries.
- Updated the migration README and controlled-rollout note with the owner-approved policy and the remaining gates.
- This is release-stage groundwork, not completion of GAP-0003: the existing script still applies one Central SQL file; there is no complete checksum-tracked Central + per-tenant Operational migration history yet. The generated Operational baseline remains review-only because its RLS/security bootstrap and existing-install adoption path are incomplete.
- No production/customer database, schema, migration, deployment, restore or manual workflow dispatch/rerun was performed. Automatic CI after the push must be checked on the exact new source head before this batch is called verified.


### Batch 178A — Finance approval workflow for asset FnF recovery (2026-12-27)

- Implemented the owner's Option 2: recovery requests require a dedicated Payroll permission, the requester cannot approve, Finance may approve or reject, and only approved same-company returned allocations are included in the F&F draft snapshot.
- The Accountant and Super Admin templates receive the explicit `payroll.approve_asset_recovery` permission; HR Admin, Manager and Employee remain denied by default. The Roles UI exposes the permission only under Payroll.
- Added Prisma fields and an additive Operational SQL migration. Existing historical deduction flags are converted to pending review rather than silently deducted.
- Tests added for amount validation, F&F arithmetic, route permission boundaries and role templates. CI pending; no database migration or production action was performed.


### Batch 178B — versioned PostgreSQL migration runner (2026-12-27)

- Added a source-controlled runner with explicit Central/Operational targets, target-specific connection URLs, explicit Operational schema, advisory locking, target-specific migration ledgers, transactional execution, SHA-256 checksums and checksum-drift rejection.
- Added tests for explicit target/URL selection, migration naming, transactional ledger writes, idempotent repeat execution and checksum mismatch.
- The Central migration stream is intentionally empty and fails closed pending historical SQL reconciliation. The Operational runner targets one named schema/database at a time; it is not yet a tenant-wide orchestrator.
- The runner is deliberately not wired to Railway pre-deploy. No live database or Railway account was used.


### Batch 178C — all-tenant Operational migration orchestration (2026-12-27)

- Added a sequential code-level orchestrator that reads Central tenants with ready storage, resolves their PostgreSQL target through the audited tenant resolver, deduplicates identical database/schema targets, and applies migrations separately to each target's Operational ledger.
- Shared tenants on the same public schema are migrated once; dedicated schemas/databases are isolated. The process aborts on the first failure and closes each pool.
- Changed advisory locking to transaction-scoped locking and `SET LOCAL search_path` so the migration and ledger write remain pinned to one transaction, including when a transaction-pooling proxy is used.
- Tests cover deduplication, per-target isolation, sequential application and cleanup. This is not yet wired into Railway; Central migration history and baseline/security adoption remain blockers. No database was connected to or changed.


### Batch 178D — Finance review tests and release-migration status reconciliation (2026-12-27)

- Added focused Finance-review unit tests: separate requester/approver, approval/rejection reviewer audit fields, and blocking any review after the F&F draft exists.
- Added a pending Finance Review queue in the Assets UI and explicit status messaging on the Asset Return form. The review API is guarded by the dedicated Payroll permission.
- Added one-time settlement linkage to approved asset allocations so a recovery cannot be deducted again in a later F&F cycle.
- GAP-0003 now includes a ready-tenant orchestration layer in code. It remains not release-ready until Central migration history, Operational security baseline, populated-database adoption and final release integration are proven.


### Batch 178E — migration manifests and mandatory baseline adoption (2026-12-27)

- Added ordered, separate manifests for 18 Central and 13 Operational PostgreSQL migrations. Manifests reference existing root SQL files; they do not duplicate source SQL. Read-only inventory scripts and the overlapping consolidated Central upgrade are explicitly excluded.
- The migration runner normalizes only an outer BEGIN/COMMIT wrapper, then executes the SQL and checksum ledger entry in one transaction.
- Added a schema fingerprint covering tables, columns, constraints, indexes, RLS flags/policies, triggers, routines, table grants and enum labels. Migration execution now fails closed until a reviewer explicitly adopts an exact fingerprint for that database/schema.
- Added CLI paths to print a fingerprint and adopt a baseline with a named reviewer and expected SHA-256. No baseline has been adopted and no live database was accessed.
- Hardened Central/tenant separation and removed the development database fallback from production orchestration.


### Batch 178H — exact-head CI verification for Finance workflow and migration framework (2026-12-27)

- Exact source head: `027d8b8474a9ab44a182d4ce29cd8093cd09d1de`.
- Backend Tests #4899 (run 52061582738): 1,087/1,087 passed, 0 failed, 0 skipped.
- Frontend Build #1820 (run 52061582668): passed.
- Tenant Migration PostgreSQL Integration #4240 (run 52061582670): passed.
- Tenant PostgreSQL Baseline Generation #996 (run 52061582634): passed.
- Backend PostgreSQL CI applied the Finance asset-recovery migration twice, employee-photo-consent migration twice, and refresh-token replay-guard migration twice; all idempotency steps passed.
- Finance approval, separation-of-duties, rejection audit, post-draft lock, F&F one-time snapshot, migration baseline/version tests and migration-manifest checks passed in the backend suite.
- No live Central/tenant database, production migration, Railway account, deployment or billing action was used.


### Batch 179A — HRMS-managed encrypted backup provider (2026-12-27)

- Added `hrms` as a third backup destination without removing optional Google Drive or OneDrive.
- HRMS-managed backups use AES-256-GCM encrypted artifacts in a separate private MinIO/S3-compatible bucket (`MINIO_BACKUP_BUCKET`, default `hrms-backups`).
- Object names are tenant-UUID scoped; retention cleanup cannot list/delete other tenant prefixes. Added tenant-scoped download helper for future restore workflows.
- Account backup setup UI now offers HRMS Managed Encrypted Storage without customer cloud credentials.
- Added tests for tenant-prefix isolation, private-bucket upload metadata, retention and tenant-restricted download.
- Source-level provider implementation only. Durable object-store capacity, backup key custody/rotation, all-storage-tier coverage and automated restore drills remain open. Do not treat this as a production backup SLA or enable destructive deletion.


### Batch 179 — GAP-0170 annual holiday date safety

- Removed guessed fixed dates for movable lunar festivals from the annual loader. Good Friday is computed from the Gregorian Easter algorithm; Holi and Diwali are deferred until a verified year-specific calendar is supplied.
- Only Republic Day, Independence Day and Gandhi Jayanti are labelled `national`; other fixed-date observances and Good Friday are `optional`. State-specific dates are deferred until the company's state and authoritative annual notification are available.
- Settings UI reports deferred dates instead of implying every festival date was loaded.
- Added regression tests for multiple Easter years, Good Friday dates, national/optional classification and fail-safe deferral.
- This is a targeted correctness fix, **not closure of GAP-0170**. Company/branch calendar selection, mandatory-holiday legal guardrails, approval/versioning, floating-holiday quotas and publication remain open.
- Verification: tests added but not personally run in this chat; normal PR CI will provide automatic evidence. No workflow was manually dispatched or rerun.


### Batch 180 — Shift policy vs operational assignment authority (2026-12-28)

- Kept GAP-0073 as the canonical shift-authorization root; did not create a duplicate GAP ID.
- Added a dedicated Attendance policy guard: only trusted system Super Admin and HR Admin roles (or verified Platform Admin) can create/update/delete shift and holiday policy. HR Manager, Manager and other display-name-only roles do not inherit policy authority.
- Day-level shift assignment now uses the existing Attendance approval permission and accepts Manager, Supervisor or Plant Manager actors only when their authenticated employee identity is valid. The service resolves descendants recursively from `employees.reporting_to`, enforces same-company and same-branch scope, and also enforces same-department scope except Plant Manager branch-wide scope. Mixed or out-of-scope employee selections fail atomically.
- Added a scoped employee-list endpoint for the Shift Assignment screen; managers no longer need the company-wide employee list for this workflow.
- Shift assignment requires an explicit valid effective date and writes one attendance audit record per employee in the same transaction. Audit failure rolls back the assignment.
- Employee shift swap workflow was not found in the current mounted routes; no unapproved swap process or schema was invented. Leave approval remains in its existing separately scoped workflow and was not modified in this Attendance batch.
- Verification at source SHA `3ed9f979f5fca17ec71e93cfa57119d035f9d787`: Backend Tests run #4911 passed **1,100/1,100 (0 failed)**; Frontend Build #1832 passed; Tenant Migration PostgreSQL Integration #4252 passed; Tenant PostgreSQL Baseline Generation #1008 passed. The two Leave-module route tests were updated to assert the already-mounted trusted-HR-data guard; no Leave production behavior was changed.
- No manual workflow dispatch/rerun, production database migration, deployment, or live customer operation performed. PR #34 remains open and unmerged.

- Residual boundary: this batch audits operational employee shift assignments, not shift/holiday policy CRUD itself. Policy versioning/scheduled effective dates and policy-mutation audit records remain open; no schema change was made. The current shift-swap workflow is not present in mounted routes, so no workflow was fabricated. Leave-policy route enforcement remains a separate Leave-module pass.


### Batch 181 — GAP-0166 fail-closed employee data read gates

- Added a shared middleware that trusts only a system role resolved from the active Operational database (or the explicit platform-admin flag). It does not trust a tenant-controlled display label or a permission object alone.
- Applied the gate to ten unscoped company-wide read routes: Attendance list, unmarked records, pending regularizations, pending overtime and monthly report; Leave calendar, list, all balances, accrual log and report.
- Employee self-service endpoints for own Leave dashboard, applications and balances were not changed.
- Manager access to these ten broad reads is temporarily denied until the query paths enforce direct-report/department scope. This is intentional fail-closed behavior, not the final manager experience.
- Payroll, Expenses, Assets, Training, remaining Attendance/Leave endpoints and role-template drift remain open under GAP-0166.
- Verification: no tests or additional audit were run, per the owner's explicit instruction. Code-only correction based on the existing GAP audit.


### Batch 182 — GAP-0166 Payroll, Expenses and Assets actor scope (2026-12-28)

- Added shared `employeeDataScope.js`: trusted HR system roles retain company-wide access; Employees are limited to their own employee-linked record; Manager/Supervisor are limited to self plus direct reports in the same branch and department; Plant Manager is limited to self plus direct reports in the same branch. Missing or invalid employee identity fails closed.
- Payroll: added trusted-HR data guard to dashboard, run list/detail, payslip list/detail, employee-salary detail and monthly employee-level report. Employee self-service `/my-salary` and `/my-payslips` routes remain unchanged. Salary structures and already-sensitive statutory report gates remain unchanged.
- Expenses: claim list now returns only self/direct-report claims; pending approvals exclude the actor's own claim and are limited to scoped reports; claim detail and receipt presigned URL require the claim employee to be in the same actor scope. Employee projections remain limited to ID, name, employee code and department ID.
- Assets: asset list current-holder details, asset detail allocation history and by-employee allocation reads now use the same actor scope. Non-HR projections omit Full & Final deduction/recovery fields and return only operational allocation identifiers/dates plus minimal asset/employee fields.
- Training and Performance direct-report/team scopes were already implemented in Batches 135 and 133; no additional changes were made to those modules in this batch.
- This is a code-only correction batch based on previously recorded GAP-0166 findings. Per the owner's instruction, no tests, audits, new checks, live tenant reads, production database changes, migrations, deployments or manual workflow dispatch/reruns were performed.


### Batch 183 — GAP-0169 dedicated approval permissions (2026-12-28)

- Replaced generic `edit` permission with the dedicated `approve` permission on nine mounted routes: Leave pending approvals, Leave approve/reject, Expenses pending approvals, Expenses approve/reject, Attendance regularization approve/reject and Attendance overtime approve.
- This aligns route authorization with the seeded Manager and Accountant permission model, where approval authority can be granted without general edit authority. A user with edit but not approve can no longer use these decision routes.
- Recruitment requisition approve/reject routes already use `recruitment.approve`; they were left unchanged.
- GAP-0169 remains partially open: Performance approval-path review and role-template parity remain outstanding. This batch does not claim full closure.
- Per owner instruction, no tests, new audit, live tenant role/request, production database, migration, deployment or manual CI workflow dispatch/rerun was performed.


### Batch 184 — GAP-0169 Performance and seeded-role approval parity (2026-12-28)

- Confirmed the mounted Performance goal-approval and appraisal-finalization routes already require `performance.approve`; no duplicate route change was made.
- Updated the role-service HR Admin and Manager templates to include `performance.approve`. HR Manager receives the same HR Admin permission set through the existing seed definition.
- Updated seeded HR Admin and Manager permissions with `performance.approve`; updated the seeded Super Admin's Recruitment and Performance permission objects with explicit `approve: true`, matching the existing full-access role-service template.
- Preserved least privilege: Employee and Recruiter do not receive Recruitment/Performance approval; Accountant retains Expenses approval only. Existing Leave, Attendance and Expenses approval grants remain unchanged.
- Batch 183's nine Leave, Expenses and Attendance route corrections are retained. Recruitment's routes already required `recruitment.approve`; Performance's routes already required `performance.approve`.
- This is a source-only correction to the recorded approval-action/template mismatch. No tests, new audit, live role changes, tenant database operations, migrations, deployment or manual workflow dispatch/reruns were performed. Exact-head runtime role-matrix verification remains pending.


### Batch 185 — GAP-0166 Reports attendance actor scope (2026-12-28)

- The Reports monthly attendance endpoint previously filtered only by company and optional department, allowing a Manager with `reports.view` to retrieve every employee's attendance summary in the same company.
- Reused the existing `employeeDataScope` resolver: trusted HR retains company-wide scope; non-HR actors are filtered to their authenticated employee identity and direct reports within the helper's branch/department rules. An actor without a valid employee-linked identity receives an empty result set.
- Removed work email from the non-HR database projection and response; HR may continue to see it under the existing sensitive-data policy. Department filtering remains an additional intersection, not a scope override.
- The monthly payroll summary route already has the dedicated `employees.view_sensitive` guard; no duplicate change was made there. Dashboard stats/activity are separately guarded under GAP-0178.
- This is a targeted code-only correction within the recorded GAP-0166 finding. No tests, new audit, live tenant reads, production database changes, migrations, deployment or manual workflow dispatch/reruns were performed.


### Batch 186 — GAP-0166 Attendance and Leave dashboard hierarchy scope (2026-12-28)

- Attendance Dashboard now resolves the authenticated actor's employee-data scope before querying. Total-active count, today's attendance records, unmarked employee list and unmarked count are all restricted to the same allowed employee IDs for non-HR actors; trusted HR retains company-wide scope. The controller passes the operational role and platform-admin context rather than relying on a display label.
- Leave Dashboard team pending count and team-on-leave list now use the shared employee-data scope. Managers see only direct reports within the resolver's same-branch and same-department rules; Plant Manager scope follows its branch rule. Non-manager employees receive no team-wide records; their own balances and leave applications remain unchanged. Trusted HR retains company-wide scope.
- Leave pending approvals now use the same scoped employee ID set, excluding the approver's own employee record. This replaces the previous `reporting_to`-only filter, which did not enforce branch/department boundaries.
- This is a source-only correction based on previously recorded GAP-0166 findings. Existing company-wide Attendance/Leave list/report routes remain fail-closed where query scoping is not yet implemented. No tests, new audit, live tenant reads, production database changes, migrations, deployment or manual workflow dispatch/reruns were performed.


### Batch 187 — GAP-0170 Holiday Calendar policy write safeguards (2026-12-28)

- Re-read the latest branch and current holiday/settings sources before editing; no concurrent changes were present at the captured head.
- Holiday create/update now require a real Gregorian YYYY-MM-DD date, derive the stored year in UTC, enforce the existing four supported types, and reject invalid or cross-company/inactive branch IDs. Update now persists date/year and branch applicability, with same-company duplicate-date protection.
- Holiday create/update/soft-delete write an audit row in the same transaction as the mutation. The annual candidate loader now uses a transaction-scoped advisory lock and records each inserted candidate, preventing concurrent duplicate calendar loads and ensuring audit failure rolls back the batch.
- Existing authorization remains restricted to the Attendance policy-admin role and dedicated Attendance action permissions. No employee RH quota, freeze/version, publication, or legal-state selection behavior was fabricated; the current schema cannot safely persist those approved requirements without a separately authorized schema change.
- Code-only change. No tests, new audit, schema changes, migrations, seed operations, live tenant reads/writes, deployment, or manual CI dispatch/reruns were performed.


### Batch 188 — GAP-0166 Leave Dashboard and approval workflow end-to-end scope alignment (2026-12-28)

- Corrected the Leave Dashboard data contract: the Pending Approvals card now renders a dedicated `pendingApprovalItems` collection from the team approval scope, rather than incorrectly rendering the employee's own `myPending` applications as approvable requests.
- The dashboard's approval collection is limited to trusted HR's company scope or the manager's already-resolved direct-report scope (same branch/department; Plant Manager branch scope). The actor's own application is excluded from approval counts, cards and pending-approval lists.
- The pending approvals API and both approve/reject mutations now use the same resolved employee-ID set. The service rechecks that exact set in the database transaction; the previous `reporting_to`-only mutation predicate is removed, so a request outside the manager's branch/department scope cannot be decided by bypassing the list.
- Preserved the route-level `leave.approve` permission guard and the existing transactional pending-state claim, balance updates, attendance linkage and notification behavior.
- Frontend Dashboard and Leave Approvals views now invalidate each other's React Query data after a decision and surface API error messages; this prevents stale approval counts/lists after approve/reject.
- No schema migration was needed: the existing employee/application relations and employee IDs are sufficient for the scope predicates. No new database objects or data changes were introduced.
- This is a source-only correction based on previously recorded GAP-0166 findings. No tests, new audit, live tenant reads, production database changes, migrations, deployment or manual workflow dispatch/reruns were performed. Exact-head CI remains unverified.


### Batch 189 — GAP-0166 Leave calendar and application list hierarchy scope (2026-12-28)

- Implemented server-resolved employee scope for the Leave Calendar and Leave Applications list. Trusted HR retains company-wide access; Manager/Supervisor receive only direct reports within the employee-data resolver's same-branch/same-department boundary; Plant Manager receives only the resolver's branch-scoped direct reports; actors without an eligible manager/HR scope receive no team records.
- The scope is applied inside the Prisma employee relation predicate for both queries. Client-supplied employeeId remains only an additional filter and cannot widen the server-resolved scope. List page size is bounded to 1–100 records.
- Restored the Calendar and List routes from the temporary trusted-HR-only gate to the existing leave.view permission, because both endpoints now enforce row-level scope in their database queries. Other broad Leave endpoints (all balances, accrual log, reports) remain fail-closed behind trusted-HR middleware until their own query-level scope is implemented.
- Updated the HR Leave Management frontend to refresh the leave list, dashboard and approval queues together after approve/reject, prevent duplicate decision clicks while a mutation is pending, and display actionable load/decision errors.
- No database migration was required: existing employee/application relations and IDs support the server-side predicates. No schema, seed, tenant data or operational configuration was changed.
- Source-only correction based on previously recorded GAP-0166 findings. No tests, new audit, live tenant reads, production database changes, migrations, deployment or manual CI dispatch/reruns were performed. Exact-head CI remains unverified.


### Batch 190 — GAP-0073 Shift and Leave policy audit/immutability (2026-12-28)

- Added transaction-atomic audit records for shift policy create/update/soft-delete, including before/after policy snapshots and authenticated actor/IP.
- A shift definition with any assignment history is now immutable. Policy changes must create a new shift definition and use the existing employee-shift effective-date assignment path; this avoids rewriting the meaning of historical assignments. Existing shift assignment audit and hierarchy checks are preserved.
- Added transaction-atomic audit records for Leave-type policy create/update/soft-delete, with a whitelist of policy fields only. Leave-type mutation routes now require the trusted Super Admin/HR Admin policy role in addition to their existing module action permission and setup gate.
- Existing holiday policy audit from Batch 187 remains intact. No Shift Swap workflow was fabricated.
- Leave-type effective-date/version behavior remains open because the current leave_types schema has no policy effective-date/version fields; recording a future date in an audit log alone would not enforce it. No schema changes/migrations authorized.
- No tests, new audit, live tenant reads/writes, production DB changes, migrations, seed operations, deployment, or manual CI dispatch/reruns were performed.


### Batch 191 — GAP-0166 consolidated employee-data scope completion (2026-12-28)

- Attendance list, unmarked employees, pending regularizations, pending overtime and monthly attendance report now resolve the authenticated actor through the shared employee-data scope helper and apply the resulting employee IDs inside database queries. Trusted HR retains company-wide access; managers receive self/direct-report scope for ordinary reads and direct reports only for approval queues; employees without manager authority receive no team approval rows.
- Attendance correction updates, bulk attendance marking, regularization approve/reject and overtime approval now recheck the same server-resolved employee scope in service/database predicates. Out-of-scope correction/decision targets are returned as not found; mixed bulk-mark requests are rejected before any record is written. Existing transaction, audit and compare-and-set behavior is preserved.
- Leave Reports now use the same manager hierarchy scope. Non-HR Leave application list/report projections omit free-text reasons because they can contain health or other sensitive personal details; dates, status, leave type and minimal employee identity remain available.
- Restored manager-capable Attendance read routes and Leave Reports from temporary trusted-HR-only gates to their existing module `view` permission only after query-level scope was added. Attendance Dashboard frontend now uses dedicated `attendance.approve` for approval panels and `attendance.create` for bulk-mark controls, and refreshes related attendance views after decisions.
- Leave All Balances remains trusted-HR-only because its current screen is an HR-wide balance/adjustment interface; individual leave balances and adjustment authority are not exposed to managers without an approved field-level/adjustment contract. Leave Accrual Log remains trusted-HR-only because audit rows identify the accrual actor rather than each affected employee. These are deliberate least-privilege boundaries, not unimplemented broad-read routes.
- No database migration is required: existing employee relations/foreign keys support the scope predicates. No schema, seed, tenant data or operational configuration changed.
- This is one consolidated source-code batch based on existing GAP-0166 findings. No tests, new audit, production/customer database access, migration, deployment, live tenant read/write or manual CI workflow dispatch/rerun was performed. Exact-head CI and runtime behavior remain unverified. GAP-0166 source remediation for the recorded surfaces is complete; runtime verification remains outstanding.


### Batch 192 — GAP-0002 Central membership revocation enforcement (2026-12-28)

- Protected Operational requests previously treated a signed Central tenant claim as sufficient when the active central_user_index lookup returned zero or multiple rows. That allowed an already-issued JWT to continue past the Central-membership lookup after the matching index row was deactivated or removed, provided the Operational user row remained active.
- backend/shared/middleware/auth.js now requires exactly one active Central principal matching the authenticated user and the token's signed tenant/principal binding before continuing. Missing, inactive, or ambiguous membership returns 401. If Central cannot be queried, the request fails closed with 503 rather than treating the JWT as an alternative source of membership authority.
- Existing Operational requireCompanyContext checks remain in place and continue to validate the active user, role and Employee binding inside the selected Operational company. This change does not replace those checks or claim full 88-model isolation.
- No schema or migration change was needed. No tests, new audit, live tenant reads/writes, production database operations, migrations, deployment, manual CI dispatch/rerun or merge was performed. GAP-0002 / Issue #18 remains OPEN P0; the 88-model matrix remains 71 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED.


### Batch 193 — GAP-0002 Central-to-Operational company identity binding (2026-12-28)

- Source review found that `central_user_index` membership was matched to a Central tenant and Operational user ID, but the login resolver did not verify that the returned Operational user row belonged to that tenant's immutable `tenants.operational_company_id`. In a shared Operational schema, a misbound Central index row could therefore select a different company's user record.
- `backend/modules/auth/auth.service.js` now joins the Central tenant row, requires an assigned immutable Operational company identity, and fetches the Operational user only where `users.company_id` equals that identity. `backend/shared/middleware/auth.js` independently enforces the same company binding on every protected request, including already-issued access tokens; absent or mismatched mapping fails closed.
- This uses the existing Central mapping column and migration; no schema or migration was added. It deliberately blocks legacy tenants whose mapping is still NULL until their identity is audited and mapped.
- The existing schema supports only one Operational company per Central tenant. The approved multi-company-per-tenant membership workflow is not representable by the current `central_user_index` structure; it remains a schema/architecture blocker and is not simulated with the single-company mapping.
- No tests, new audit, live tenant reads/writes, production database operations, migration, deployment, manual CI dispatch/rerun or merge was performed. GAP-0002 / Issue #18 remains OPEN P0; the 88-model matrix remains 71 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED.


### Batch 194 — GAP-0010 Excel workbook import/export completion (2026-12-29)

- Expanded the XLSX create-only commit from the Employees master sheet to the supported relational sheets: ContactDetails, Addresses, Family, Education and PreviousEmployment. All rows are committed in one Serializable transaction; any employee/reference/child-row/nominee validation or audit failure rolls back the complete workbook.
- Contact details are written to the employee master record; address, family, education and previous-employment rows are created against the newly created employee IDs. Manager references may resolve to another employee in the same workbook or an existing active employee in the same company; workbook-local manager dependencies are created topologically and cycles fail closed.
- Added nominee percentage aggregate validation, one local/permanent address per employee per workbook, safe boolean/date/number mapping and rupee-to-paise conversion for previous-employment CTC.
- XLSX export now includes Employees, ContactDetails, Addresses, Family, Education and PreviousEmployment, while continuing to omit Aadhaar, bank credentials, identity-verification assertions, document binaries/indexes and employment-lifecycle events. Existing export permission plus sensitive-data permission remain required; export remains company-scoped and capped at 2,000 employees.
- Update-only and upsert remain preview-only. Create-only import never updates existing employee or child records. Read-only worksheets remain excluded from commit.
- No database migration required: all imported fields map to existing employee and child models. No tests, new audit, live tenant access, production database changes, migration, deployment or CI dispatch/rerun was performed, as instructed. Runtime behavior remains unverified.


### Batch 195 — GAP-0010 update-only and upsert import (2026-12-29)

- Enabled server-side update-only and upsert commit paths for the supported workbook sheets: Employees, ContactDetails, Addresses, Family, Education and PreviousEmployment.
- Employee identity is resolved by company-scoped Employee Code. Update-only rejects missing employees; upsert creates missing employees and updates existing matches. Employee Code, employment status, leaving/confirmation lifecycle dates and identity-verification assertions remain immutable/read-only through workbook import; joining date may be set only for newly created employees.
- Exported child rows now include stable Record IDs. Update-only requires Record IDs for child rows; upsert updates by supplied Record ID, creates missing child rows, and uses employee + address type or defined natural keys for matching. All child updates are constrained by employee ownership and company context; no bulk replacement/deletion is performed.
- Blank optional employee and child-detail cells preserve existing values during update/upsert. Sensitive Family disability-status values still require the separate sensitive-data edit permission. Aadhaar/PAN/bank fields and read-only sheets remain excluded.
- Added signed, 15-minute preview approval tokens bound to company, uploader, mode and exact workbook SHA-256, with a nonce recorded atomically in the import audit row to reject token replay. All commit modes require the uploader's preview token, a different authenticated approver with Employees Edit permission, and the exact workbook SHA-256. Commit revalidates current data and runs in one Serializable transaction.
- A missing signing secret fails closed. No database migration required.
- No tests, audit, CI dispatch/rerun, live DB access, deployment or customer data operation was performed per owner instruction. Runtime behavior remains unverified.

### Batch 196 — GAP-0042 customer-cloud PostgreSQL TLS enforcement (2026-12-29)

- Retained the existing customer DB feature gate, exact hostname allowlist, metadata/link-local destination rejection, private/reserved IPv4/IPv6 literal checks and customer-local IPv6 URL construction.
- The shared tenant storage resolver now forces `sslmode=verify-full` for `external_cloud` and explicitly configured cloud PostgreSQL URLs. This prevents weaker or absent SSL modes from silently downgrading cloud transport and requires certificate-chain plus hostname verification.
- The resolver rejects any explicit Prisma `sslaccept` value other than `strict`, including invalid-certificate and invalid-hostname acceptance overrides. Customer-local PostgreSQL remains governed by the customer-managed private-network/VPN boundary and is not forced into public-cloud TLS semantics.
- Added source regression cases for external-cloud and configured-cloud TLS enforcement, insecure Prisma SSL overrides and the local-network exception. These tests were added but not executed, per owner instruction.
- DNS rebinding remains unresolved by application source because the managed Prisma query engine performs hostname resolution at connection time; the resolver does not pin the resolved socket address. Deployment egress firewall and customer VPN/private-network enforcement therefore remain mandatory external evidence blockers. Keep `CUSTOMER_DATABASE_CONNECTIONS_ENABLED=false` until those controls are installed and independently evidenced.
- No tests, new audit, DNS lookup, network probe, external/customer/production DB connection, production configuration change, migration, deployment, manual CI dispatch/rerun or merge was performed. GAP-0042 remains Partial pending infrastructure evidence; it is not Verified Closed.


### Batch 197 — GAP-0042 duplicate TLS-override parameter hardening (2026-12-29)

- The customer-cloud TLS guard now reads all sslaccept query-parameter occurrences instead of only the first. Any non-empty value other than strict is rejected, closing the duplicate-parameter ordering ambiguity before the Prisma URL is returned.
- Added regression cases for insecure duplicate values in both parameter orders. Tests were not run, per owner instruction.
- GAP-0042 application-source correction scope is now complete to the extent safely enforceable without changing the Prisma connection architecture or deployment network. DNS rebinding cannot be reliably closed by the current resolver because Prisma performs hostname resolution at connection time; deployment egress firewall and customer VPN/private-network controls remain mandatory infrastructure dependencies.
- CUSTOMER_DATABASE_CONNECTIONS_ENABLED=false must remain in force until those controls are installed and independently evidenced. GAP-0042 remains Partial, not Verified Closed. No tests, CI, DNS/network probe, external/customer/production DB connection, production configuration change, migration, deployment, manual workflow dispatch/rerun or merge was performed.


### Batch 198 — GAP-0006 encryption keyring, recovery journal and production staging controls (2026-12-29)

- New backup writes use an HRMSBK03 envelope with AES-256-GCM and authenticated tenant + key-ID binding. A configurable versioned keyring supports rotation while retaining historical IDs; HRMSBK01/HRMSBK02 readers remain supported through the legacy key setting. Backup receipts expose encryption version and key ID without exposing key material.
- Added a strict shared-tier backup contract gate requiring per-model verified ownership predicates, explicit backup disposition and dependency group. The current 88-model inventory has no backup-verified entries, so shared export remains blocked; no unsafe whole-schema dump or speculative generic row exporter was enabled. Legacy/unclassified storage remains blocked.
- Added an append-only JSONL recovery journal with sequence, previous hash, SHA-256 chain and independent HMAC. Restore stages now record artifact retrieval, envelope authentication, bundle checksums, Operational restore, Central restore, optional MinIO restore, completion and partial failure. Added a verifier CLI.
- Added a production-only staged recovery runner. It requires a short-lived approval bound to tenant, artifact and isolated targets, signed by two distinct operators with incident_commander and data_owner roles. It restores only to isolated restore targets and never performs live routing/cutover. The non-production drill CLI now requires the authenticated evidence journal.
- Added environment contract and operator runbook for historical key retention/rotation, external escrow, evidence anchoring, dual control, RPO/RTO, acceptance and cutover procedure.
- No tests, CI, source audit, provider access, database connection, restore drill, migration, deployment, live cutover or customer-data operation was performed, as instructed. GAP-0006 remains Partial / P0 because shared/legacy row-level export/import, external key escrow, immutable off-host evidence anchoring and independent full recovery evidence remain outstanding.


### Batch 199 — GAP-0005 provisioning queue eligibility alignment (2026-12-29)

- Corrected the Platform Admin provisioning queue predicate to match the recovery service's actual lease-claim contract. Failed records are listed only when no lease token remains and the lease expiry is absent or expired; provisioning records are listed only when a token and expiry exist and that expiry has passed.
- The queue now excludes tenants at the five-attempt retry limit, matching the service's bounded retry policy and preventing a misleading Review/recovery entry for exhausted records.
- Added regression assertions for the exact lease-state predicates and retry limit. Test source was added but not run, per owner instruction.
- Incomplete bootstrap reconstruction (missing company, admin user, role, Central identity or password) remains deliberately fail-closed; this needs a separate credential-safe support recovery process and owner-approved identity-proof policy. No external provider/account access or schema change is needed for the queue correction.
- GAP-0005 remains Partial pending support recovery design and later disposable PostgreSQL concurrency/crash-window evidence. No tests, CI, DB, migration, deployment or production operations were performed.


### Batch 200 — GAP-0169 / GAP-0170 / GAP-0173 source-scope reconciliation (2026-12-29)

- GAP-0169: corrected the two remaining Attendance pending-decision queue route guards (`/regularize/pending` and `/overtime/pending`) from `attendance.view` to `attendance.approve`. Existing service-side company and employee-scope filtering is unchanged. The other mounted decision routes and built-in role/seed grants were reviewed and found aligned with dedicated approval actions.
- GAP-0170: re-reviewed the annual candidate algorithm, holiday CRUD validation/audit/locking, controller error mapping and both Attendance/Settings route families. The existing-schema source scope has no further safe deterministic correction: lunar/state dates need authoritative year-specific data; calendar freeze/versioning, floating quota, legal guardrails and formal approval/publication need an approved persistence/product model. These are recorded as explicit blockers, not guessed implementations.
- GAP-0173: re-reviewed the main Employee update service/route and Employee update-request approval path. The primary update already locks before reading its snapshot; the request-approval path applies only supplied columns. No second stale full-row snapshot path in this scope was found, so no duplicate or speculative lock was added.
- No schema, seed, tenant data, migration, production/customer DB, deployment or infrastructure changes. No tests, CI, runtime checks, new audit or manual workflow dispatch/rerun were performed. Source-level completion is distinct from runtime verification; GAP-0169 and GAP-0173 await their exact-head role/concurrency evidence, and GAP-0170 retains the stated schema/policy/calendar dependencies.


### Batch 201 — GAP-0005 ambiguous administrator identity fail-closed hardening (2026-12-29)

- Email-based bootstrap recovery now queries up to two active, non-deleted administrator candidates in the tenant's immutable Operational company and proceeds only when exactly one candidate exists and it is the expected Super Admin.
- Central identity preflight now fetches up to two matching inactive `central_user_index` rows and issues no token unless exactly one row matches. Recovery completion repeats the exact-one Central identity check while holding the token and tenant locks, before changing the Operational password.
- Added a small cardinality predicate and focused regression tests for zero, one and multiple matches. The existing database uniqueness constraints remain the primary integrity control; these checks also fail closed if legacy catalog drift or inconsistent data bypasses those constraints.
- Missing company/user/role/password reconstruction remains intentionally unsupported until an approved credential-safe support identity-proof policy exists. No identity or credential is guessed or recreated.
- Code-only correction. No tests, CI, runtime validation, DB/catalog connection, migration, deployment, SMTP delivery, customer-data operation or merge was performed.


### Batch 202 — GAP-0151 unverified KYC persistence boundary (2026-12-29)
- Added a shared fail-closed middleware contract requiring a server-created UIDAI verification attestation before either root or nested `save-after-review` route can persist KYC data.
- Both save routes now consume parsed KYC fields and Aadhaar hash only from `req.uidaiVerifiedKyc`; nested route no longer accepts client-supplied mobile/email as trusted KYC source values.
- The middleware does not claim to verify XMLDSig. No verifier currently attaches the attestation, so persistence remains blocked with HTTP 503. Both existing UIDAI release gates remain hard-disabled.
- GAP-0151 remains Open / P1 until authoritative UIDAI trust-anchor/certificate-chain validation and server-side signed-payload binding are implemented. No tests, CI, runtime checks, UIDAI interaction, production DB, migration, deployment or merge were performed.


### Batch 203 — GAP-0040 disposition and GAP-0093 in-app announcement feed wiring (2026-12-29)

- GAP-0040: closed the historical signature-mismatch finding as a false positive against the current controller/service contract. Check-in still calls `checkIn(db, companyId, employeeId)`; location latitude/longitude and IP remain explicitly null. No location/IP capture was enabled.
- GAP-0093: mounted the existing company-scoped announcement feed service/controller through authenticated routes; added list, unread count, mark-one-read, mark-all-read and publish endpoints. Publishing is restricted to the existing trusted Attendance policy administrator guard. Added an Announcements page and navigation entries in both tenant layouts. The implemented scope is in-app only; no outbound email/SMS/WhatsApp broadcast was added.
- Updated the single canonical GAP rows. No tests, frontend build, CI, runtime checks or live notification delivery were run. No production/customer DB, migration, deployment, merge or main-branch change was performed.


### Batch 204 — GAP-0073 and GAP-0151 exact residual owner dependencies (2026-12-29)

- GAP-0073: retained the already-approved authority boundary (Super Admin/HR Admin for policy-level rules; Supervisor/Manager/Plant Manager for hierarchy-scoped day-level work). The current schema has neither Leave policy version/effective-date columns nor a Shift Swap request model. The detailed Shift Swap approval sequence and effective-date semantics are not recorded as owner-approved decisions. Do not create an arbitrary approval workflow or mutate historical leave policy references. The implementation can proceed immediately after the one workflow confirmation requested from the owner.
- GAP-0151: UIDAI's official Offline e-KYC material identifies the current public verification certificate as `uidai_offline_publickey_2026.cer` (validity shown through 03 February 2029) and requires verification of the signed XML. The current code still has no XML signature verifier; the previously committed attestation middleware is only a fail-closed persistence boundary. The exact public certificate must be provisioned as a controlled application trust anchor, and the implementation must bind the verified upload to the reviewed payload before any KYC persistence. Consent and revocation/deletion handling must also be part of the release design.
- No tests, CI, runtime checks, production database access, migration execution, deployment or merge performed.


### Batch 205 — GAP-0073 approved workflow implemented in source (2026-12-29)

- Implemented employee Shift Swap: same-company, same-branch and same-department active employees with date-specific shift assignments; requester submits; target employee accepts/declines; only an authorized reporting Supervisor/Manager/Plant Manager can approve/reject within the recursive reporting hierarchy. Approval writes two one-day overrides and an audit event; it does not rewrite the historical or standing shift assignment.
- Added an Employee Self-Service Shift Swap page, eligible-colleague lookup, own-request list and scoped manager approval inbox. Attendance check-in/out now resolve the date override before the standing shift; Leave working-day calculation also honors the swapped shift's week-off rules.
- Added immutable effective-dated Leave policy versions. Existing policies are backfilled as version 1; matching historical applications are linked where dates allow. New applications persist the policy version effective on their start date. Policy edits create a new version effective from the next day by default (or a later supplied date); old applications retain their original version. Manual accrual uses the policy effective today.
- Added and registered two additive Operational PostgreSQL migrations. They are not executed. Existing migration runner baseline-adoption and per-tenant rollout gates remain mandatory.
- Owner confirmed the peer-acceptance then manager-approval workflow. No further business workflow decision is currently required for this GAP.
- No tests, Prisma client generation, frontend build, CI or runtime verification run. No live DB, deployment, merge or main-branch change.

### Batch 206 — GAP-0006 annual archive retention extended to eight years (2026-12-29)

- Applied the owner's clarification: yearly legal archive retention is now eight years, replacing the earlier seven-year platform baseline. Daily (30 days), weekly (12 weeks) and monthly (12 months) windows are unchanged.
- Updated GFS filename class from `y7` to `y8`, the expiry calculation, backup scheduler tagging, GAP-0006 runbook and canonical GAP-0075 register row. The yearly archive remains fail-closed from automatic deletion until auditable legal-hold/release controls, record-class statutory overrides and remote read-back integrity verification are implemented.
- Eight years is the standard annual archive target; any longer applicable statutory/customer requirement or legal hold continues to override. This does not change the separate seven-tax-year requirement for covered records under the Income-tax Rules, 2026.
- Code/documentation only. No tests, CI dispatch/rerun, provider operation, backup execution, deletion, DB migration, production change, deployment or merge was performed.


### Batch 207 — final PR #34 interlinked dependency map and Security Gate scope decision (2026-12-29)

- Added `HRMS_Blueprint/43_INTERLINKED_RELEASE_DEPENDENCY_MAP.md` to document the cross-GAP dependency graph, synchronization contracts, source-vs-release status, release blockers, safe execution order and non-negotiable production boundaries.
- Consolidated dependency chain: GAP-0002 identity/isolation ↔ GAP-0102 full model/reference inventory ↔ GAP-0003 migration/baseline/RLS foundation ↔ GAP-0004 tenant promotion; GAP-0006 backup/restore additionally depends on ownership inventory, encryption/key custody, provider configuration, tenant topology and migration readiness. GAP-0005 recovery depends on Central identity + Operational company binding. GAP-0073/0166/0170 share hierarchy, effective-date, policy and audit contracts. GAP-0151 depends on upload scanning, trusted XMLDSig verification, reviewed-payload attestation and consent/retention.
- Owner approved Security Gate Management to support both company-employed guards and outsourced security-agency guards in the same tenant. Outsourced is the expected common case. Internal guards link to employee identity; agency guards retain agency/contract identity without a false employee record. This is a separately scoped future GAP, not code-implemented in this PR.
- Reconciled the current source claims in the dependency map: GAP-0073 Shift Swap/Leave versioning source implementation exists with two registered but unexecuted Operational migrations; GAP-0093 feed wiring exists in current source while older register entries remain contradictory; GAP-0040 location/IP capture remains disabled.
- No tests, CI, Prisma validation/generation, frontend build, runtime verification, production/customer DB access, migration execution, baseline adoption, provider operation, deployment, merge or main-branch change was performed. PR #34 remains for owner review/merge.


### Batch 208 — final pre-merge schema, fixture and migration corrections (2026-12-29)

- GAP-0073: corrected the malformed Prisma reverse-relation declaration for `leave_policy_versions` in `backend/prisma/schema.prisma`; this addresses the exact Prisma P1012 parse failure at line 525 observed in automatic CI.
- GAP-0005 / provisioning queue regression fixture: added `storage_lease_token` to the disposable `tenants` fixture and supplied a non-null lease token for the expired-provisioning row. The query itself already correctly requires a lease token for expired in-progress claims; the fixture now models that contract.
- GAP-0075: corrected the Central backup-retention migration's SHA-256 constraint expression to require exactly 64 lowercase hexadecimal characters with a properly terminated SQL string.
- Automatic CI on prior source head `f0656e7eab4f24e8cb5fa9a62245f4fb7dcfd9bb` exposed these three blockers: Prisma schema parse failure; provisioning integration fixture missing `storage_lease_token`; and the archive digest constraint typo was found by source review. The latest source commits for these corrections are `f967b445d05cb2b58a4ddf6baffd0b31caa97ac1`, `a2d2d9b121b8ede879cbc77862518443198feb12`, and `670404cd5479f4f6584c89c92bc96f9a6bdc3d18`.
- No tests or manual verification were run. New automatic CI may be triggered by branch updates; its result must be checked on the final branch head before merge. No migration was executed, no database or production environment was accessed, and no deployment or merge occurred.
- Remaining non-code/release dependencies are unchanged: GAP-0003 baseline adoption/security bootstrap/forward recovery and rollout; GAP-0004 safe copy/cutover/rollback engine; GAP-0006 shared/legacy backup and full restore evidence; GAP-0013 deployment monitoring/alerts/staging acceptance; GAP-0049 live catalog/query-plan measurement before any index DDL; GAP-0075 record-class/jurisdiction retention overrides and provider restore evidence; GAP-0078 independently reviewed baseline adoption and release acceptance; GAP-0160 DNS ownership + Cloudflare/customer-DNS + SSL readiness lifecycle. GAP-0014 remains broad product-completeness analysis, not a single self-contained code defect.


### Batch 208 — GAP-0002 / GAP-0102 / GAP-0003 shared-chain source reconciliation (2026-12-29)

- Reconciled the static Operational model ledger to the current `backend/prisma/schema.prisma`: all 91 models are now represented (previous ledger omitted the three GAP-0073 models `shift_swap_requests`, `employee_shift_overrides` and `leave_policy_versions`). Updated snapshot to 74 NEEDS_RECHECK / 17 NOT_ASSESSED; no model was promoted to VERIFIED.
- Reconciled the Central model ledger to the current `backend/prisma/central.prisma`: all 23 models are now represented, including `backup_retention_holds`, `backup_retention_archive_evidence` and `tenant_migration_job_state`.
- Reconciled owning-side Prisma relation manifests to current schemas: 77 Operational and 13 Central relations. Added the missing employee photo-consent and Leave policy-version relations, GAP-0073 shift-swap/override relations, Central tenant retention relations and migration-job-state relation. Schema blob snapshots now match the current Prisma schema files.
- Added same-company compound ownership checks for every Shift Swap requester/target employee and both shifts, and for each employee shift override's employee, shift and source swap request. Direct company-scoped compound checks now filter on the child `company_id`, so rows with all foreign parents cannot disappear from the check merely because none of their parents belongs to the requested company.
- Repaired the Central backup-retention SQL migration: completed the truncated SHA-256 CHECK expression, removed the duplicated trailing SQL fragment, and added tenant foreign keys with RESTRICT delete behavior for legal holds and archive evidence. Added matching Central Prisma relations and Central inventory required-column/reference checks for retention records and migration-job state.
- Static source inspection resolved all 34 migration manifest file paths. This is path existence only, not SQL execution or proof of a valid live schema.
- No tests, CI, Prisma validation/generation, frontend build, DB/catalog inventory invocation, migration execution, baseline adoption, production/customer DB access, deployment or merge. `inventoryOnly: true`; `copyAllowed: false`. GAP-0002, GAP-0102 and GAP-0003 remain open/release-gated pending the next verification and owner-approved baseline/rollout steps.


## Batch 209 — code corrections for GAP-0013 / GAP-0014 / GAP-0075 / GAP-0078 / GAP-0160 (2026-12-29)

- GAP-0013: `/ready` now bounds the Central DB probe, disables caching on readiness responses, and logs only a sanitized error code.
- Cross-cutting retention safeguard: added a reusable legal-minimum retention resolver; the approved eight-year minimum and 8–100-year limit are applied to the backup annual-retention extension path. This does not satisfy GAP-0014, whose canonical HRMS-B-017 scope is module completeness.
- GAP-0075: annual archive evidence now requires a valid tenant, supported destination, non-empty artifact identifier, SHA-256 digest, and verification timestamp before it can authorize cleanup.
- GAP-0078: release preflight statically validates both Central and Operational manifests before any migration database connection or mutation begins. This is not a rollback implementation.
- GAP-0160: added tenant-bound TXT DNS ownership challenge endpoints, audit evidence and Admin UI controls. Tenant routing now requires a successful TXT check and HTTPS for custom-domain requests. SSL provisioning/readiness and Cloudflare provider integration remain open.
- No tests, builds, CI dispatch/reruns, database connections, migrations, provider operations, live DNS/SSL changes, deployments or merges were performed in this batch. Automatic CI may run after the branch commits; it is not yet claimed as passed.
- All changes remain on the existing PR #34 branch. `main` is untouched; PR #34 remains unmerged.


## Batch 210 — continuation of code corrections for GAP-0013 / GAP-0014 / GAP-0075 / GAP-0078 / GAP-0160 (2026-12-29)

- GAP-0013: /ready now performs a bounded, read-only MinIO bucket probe in addition to the Central DB probe; readiness still does not create storage buckets.
- GAP-0014: added a protected source-grounded module capability inventory and Admin API. It reports module availability and separate FE/API/DB/RBAC/import-export/test/integration/E2E/operations evidence dimensions, and explicitly marks unwired announcements/surveys and temporary report exports unavailable. Narrower module defects remain linked to their canonical GAP IDs. The separately owner-approved retention helper is retained as a cross-cutting safeguard, not counted as the GAP-0014 module-completeness fix.
- GAP-0075: cleanup no longer bypasses same-provider annual archive evidence for expired annual backups. The evidence lookup year now matches the prior India calendar year represented by the GFS annual archive.
- GAP-0078: release preflight no longer imports the migration runner. It independently checks both manifests, migration filename/order, path containment (including symlinks), file existence and non-empty SQL before the migration commands run.
- GAP-0160: added durable Central DNS/SSL lifecycle columns and migration; custom-domain changes reset prior DNS/SSL state, successful TXT checks persist tenant-bound verification with an atomic Platform Admin audit, and routing requires persisted ownership plus live TXT resolution over HTTPS. Cloudflare can provision the TXT challenge and, only when an explicit canonical ingress target is configured, an idempotent CNAME in the tenant-mapped zone; conflicting DNS records are never overwritten. Production challenge generation requires a dedicated 32-byte verification secret.
- Added focused regression test files for domain TXT challenge/production-secret handling, Cloudflare TXT/CNAME setup and conflict handling, custom-domain migration/schema parity, retention-policy resolution, release-migration preflight and module-capability disclosure. Tests were authored but not executed; the separate verification pass remains responsible for execution.
- Updated backend/.env.example with dedicated verification secret, tenant-to-zone map, scoped Cloudflare token, optional canonical CNAME target and readiness timeout configuration. Cloudflare operations are invoked only by an explicit Platform Admin action; no Cloudflare API calls, DNS changes, SSL provisioning, database connections, migrations, deployments or production operations were performed. The custom-domain migration is authored and registered but not executed.
- No merge. All changes remain on the existing PR #34 branch.


### Batch 210 — Platform Admin and deployment-readiness audit opened (2026-12-31)

- Opened draft PR #35 on one new branch from current `main`: `audit/platform-admin-and-deployment-readiness-2026-12-31`.
- All historical PRs are closed; PR #35 is the only open PR. This does not close historical GAP records or prove their acceptance criteria.
- Platform Admin first-pass UI/API/service/Central mapping is recorded in `HRMS_Blueprint/46_PLATFORM_ADMIN_AND_DEPLOYMENT_READINESS_AUDIT.md`.
- Corrected the Platform Admin logout redirect, removed the unused duplicate admin route registry, reconciled stale provisioning recovery documentation, and added the Backup Retention hold UI/API/audit path.
- Further route parity found the guarded `/admin/pricing` route missing despite its sidebar item and imported page; it is now registered and included in the route test inventory. Platform Admin route inventory is 13 sidebar destinations, 30 core admin routes, 17 plan routes and 15 brand/document routes.
- Platform Admin tenant profile update could change `tenants.admin_email` without updating the Operational Super Admin and Central user index, breaking recovery identity matching. Direct primary admin email changes are now rejected until a verified cross-database identity-rebind workflow exists; regression test added.
- Legacy tenant Operational-company mapping now requires exactly one active same-company Super Admin matching the registered tenant admin email and exactly one active Central user-index row for that user before the immutable mapping/audit write. Missing or ambiguous identity fails closed; regression tests added.
- Tenant signup's 12-table `public` smoke check was replaced with full catalog preflight against the resolved target schema. Backend Tests on code head `874c33b` passed 1,139/1,139 (0 failures), including the disposable tenant-registration HTTP/PostgreSQL integration.
- Development seed is explicitly local-only and fail-closed, requires externally supplied credentials, binds the UUID Operational company to Central, and activates only after successful Operational admin setup. This is not a production first-Platform-Admin bootstrap.
- Corrected Central retention Prisma/SQL index and native-type parity; made retention check constraints idempotently installable on tables created by Prisma; added restricted-role RLS/constraint integration coverage.
- Added disposable Central and Operational clean-install integration paths and Prisma catalog parity checks. On code head `874c33b`, Operational passed 91 models / 1,150 fields and Central passed 23 models / 369 fields, including field presence, nullability and supported native UDT types. Backend Tests passed 1,139/1,139 with 0 failures; Frontend Build and Tenant Migration PostgreSQL Integration passed. The verifier extension also checks every owning-side Prisma relation against ordered PostgreSQL foreign-key column mappings. On exact PR #35 head `bb7f1b5`, Backend Tests passed 1,145/1,145 with 0 failures; Operational catalog parity passed 91 models / 1,150 fields / 77 owning relations; Central catalog parity passed 23 models / 369 fields / 13 owning relations; Frontend Build passed; Tenant Migration PostgreSQL Integration passed. This includes full tenant-registration schema preflight and primary-admin identity guards. Defaults, indexes, FK actions/deferrability, check constraints, RLS and all SQL-only objects still need full inventory parity. These checks do not prove the production baseline-adoption release command or full Operational RLS security bootstrap.
- Current manifests: 20 Central and 15 Operational migrations. Operational Prisma model inventory: 91 models; Central Prisma: 23 models.
- Open P0/release blockers remain: GAP-0002 / issue #18 (Operational tenant-isolation proof), GAP-0003 (baseline adoption and release-ready security bootstrap), GAP-0004 (automated safe tenant promotion/copy/cutover/rollback), GAP-0005 (production-safe recovery/bootstrap evidence), and GAP-0006 (complete restore/provider evidence). Issue #17 (Employee Exit/FnF authorization/lifecycle) also remains open pending its own end-to-end proof.
- 24 legacy branches remain in addition to `main` and the current PR #35 branch (26 refs total). Several contain unique commits not reachable from main; no branch pointer has been deleted because branch deletion is not available through the connected GitHub actions and blanket deletion would discard unmerged history.
- No production/customer database, live migration, deployment, DNS/SSL, provider action or destructive data operation was performed. No GAP was marked Verified Closed solely to empty the tracker.


## 52. Owner instruction — consolidated deployment-readiness audit on PR #35 (2026-12-31)

The owner has superseded the historical PR #34-only instructions above. Current work must use exactly one new audit branch, `audit/platform-admin-and-deployment-readiness-2026-12-31`, and PR #35 against `main`. `main` remains untouched. Audit order is Platform Admin first, then HRMS modules sequentially. Each module is one end-to-end contract across frontend, middleware/API, backend/service, Prisma, SQL/database objects and first-install/upgrade behavior. Correct only source-evidenced defects; preserve existing GAP IDs and extend the matching root-cause entry rather than creating duplicate GAPs. Keep this file as the single canonical issue register. No production/customer DB access, migration execution, deployment, DNS/SSL, provider/payment operation, destructive action or manual workflow dispatch/rerun is authorized.

### Repository/work-item reconciliation
- PRs #1–#34 are closed; PR #34 is merged. PR #35 is the only open PR and remains draft during audit.
- GitHub reports 26 branch refs: `main`, the PR #35 branch, and 24 legacy branches. Some legacy branches contain unique commits, including branches associated with open issues #17 and #18. The connected GitHub integration does not expose branch deletion; no legacy branch has been deleted or force-moved.
- Preserve the 200 historical GAP IDs and their aliases. Do not bulk-close unresolved GAPs. Open issue #18 (Operational tenant isolation) and #17 (Employee Exit/FnF) remain release blockers until their acceptance criteria are met.

### Platform Admin first-pass findings and corrections
- Enumerated 13 sidebar destinations against 30 core admin routes, 17 plan routes and 15 brand/document routes. Corrected the missing guarded `/admin/pricing` child route and expanded route-coverage assertions.
- Corrected Central backup-retention migration collision where a Prisma-created standalone unique index and the SQL-owned unique constraint attempted to use the same PostgreSQL relation name.
- Added shared Prisma/PostgreSQL catalog parity verification for all scalar/enum columns, physical nullability and supported native UDT types. The first run found `backup_config.id` and `tenant_db_config.id` declared as default Prisma strings while canonical Central SQL uses UUID. Added `@db.Uuid` to both Prisma fields; SQL was unchanged.
- Disposable fresh-install evidence on commit `fc451ae`: Operational catalog parity passed for 91 models / 1,150 fields; Central catalog parity passed for 23 models / 369 fields. Backend Tests passed 1,139/1,139 with 0 failures; Frontend Build and Tenant Migration PostgreSQL Integration passed on that code head.
- Hardened the development seed: explicit development-only opt-in; Central and Operational development URLs required; external admin email/password required (minimum 16 characters); Central errors abort; no hard-coded default password or `prisma db push` instruction. It uses a UUID Operational company ID, writes the Central tenant-to-company mapping, starts the Central development tenant inactive/incomplete and activates it only after Operational company/roles/admin are seeded. This remains development-only, not a production Platform Admin bootstrap.
- Replaced signup's former 12-table `public` smoke check with full Prisma catalog preflight against the resolved Operational schema (91 models, scalar/enum column presence, nullability and supported native type parity). Missing schema or connection errors fail closed with redacted responses. Exact-head Backend Tests / Frontend Build / Tenant Migration PostgreSQL Integration on head `874c33b` are running; do not mark this correction verified until they pass.

### Remaining Platform Admin / deployment blockers
- No production-safe owner-authorized first Platform Admin bootstrap ceremony exists. Tenant Super Admin recovery (GAP-0005) must not be repurposed to grant global Platform Admin authority. Owner approval of the initial global-admin authority/approval model is required.
- `migrate:release` requires an adopted baseline; there is no explicit clean-install bootstrap that initializes Central SQL and Operational Prisma baseline, computes catalog fingerprints, adopts baseline records with an auditable installer identity and then applies/records all versioned migrations. Existing populated/unbaselined DBs must never be auto-adopted. This is a GAP-0003 release-foundation residual.
- Current catalog parity checks do not yet compare every default, index, relation/FK, check constraint, SQL-only object, grant, trigger, function or RLS policy. Continue explicit Prisma-managed versus SQL-managed object inventory and adversarial runtime-role verification under GAP-0002/GAP-0102.
- Tenant registration full catalog preflight does not itself prove migration baseline adoption or every SQL-only security object.
- Keep PR #35 open/draft while Platform Admin exit criteria and the next HRMS module audits remain incomplete. Do not merge or deploy based only on source changes or partial CI.



## 53. Expense Management source-audit reconciliation — 2026-12-31

**Audited source:** `0894c9ecf74510ec0166d0c3f35da266ec58db8f`  
**Current branch head after documentation-only Compliance checkpoint:** `e390fabdeb93ff718b9b2b72e21fe5ee10306942`  
**Scope:** Expense claim submission, policy enforcement, receipt lifecycle, approval/rejection, hierarchy authorization, Payroll linkage, frontend/API/service/schema/migration/test parity.

### New source-confirmed findings

#### GAP-0201 — Expense claim UI sends rupees into paise storage without conversion (P1)

- `ExpensesPage.jsx` labels the input “Amount (₹)” and sends the raw item amount through `submitClaim` and `expensesApi.createClaim`.
- The controller forwards the body unchanged. `expenses.service.js::createClaim` stores `parseInt(item.amount)` directly in `expense_items.amount` and sums it into `expense_claims.total_amount`; no rupee-to-paise conversion occurs.
- The page renders stored claim/item amounts divided by 100. Existing PostgreSQL tests use values such as 12,500 as paise, and policy amounts are also compared directly to stored integers.
- A user entering ₹100 therefore sends 100, which is later rendered as ₹1. The same mismatch makes max-amount and receipt-threshold comparisons operate on inconsistent units.
- The server also lacks strict positive-safe-integer validation for submitted claim amounts; `parseInt` accepts prefixes and negative integers.
- **Required acceptance:** define one explicit wire/storage unit, convert exactly once at the boundary, validate safe positive integer paise server-side, and add UI→API→DB→render and policy-threshold tests for whole and fractional rupee inputs.

#### GAP-0202 — Unvalidated expense categories allow category-policy bypass (P1)

- The UI exposes a fixed category list, but `createClaim` does not validate the submitted category against that list or another server-owned category catalogue.
- It queries active policies using caller-supplied categories and applies a policy only when `policy.category === item.category`.
- A direct API caller can submit an unrecognized or differently-cased category and avoid the configured category-specific maximum and receipt threshold because no matching policy is selected.
- **Required acceptance:** validate/normalize categories against the approved server-side company category catalogue, fail closed for unknown categories, and add tests showing that case/whitespace/unknown-category variants cannot bypass max-amount or receipt-required policy.

#### GAP-0203 — Receipt-required policy null/zero semantics contradict the UI (P2)

- The Policies tab renders a falsy `receipt_required_above` value (including null) as “Always”.
- `createPolicy` converts a falsy `receiptRequiredAbove` (including zero, the natural representation for “required above ₹0”) to null.
- `createClaim` enforces receipt presence only when `receipt_required_above != null` and amount is above the threshold. A null threshold therefore means no receipt enforcement, not “Always”.
- The current API cannot persist the zero threshold needed to represent “always required”, while the UI tells the user that this policy is always enforced.
- **Required acceptance:** define explicit policy states for always/threshold/never, persist them unambiguously, align UI labels and backend enforcement, and test null/zero/positive thresholds.

### Existing cross-cutting GAPs revalidated — no duplicate IDs

- **GAP-0009 P1 — approval object/actor scope:** `pendingApprovals` applies `resolveEmployeeDataScope`, but `approveClaim` and `rejectClaim` receive only company/claim/approver IDs and do not re-check the acting employee's hierarchy or exclude self-approval. Seeded Manager and Accountant roles both have `expenses.approve`. A manager can therefore submit a direct decision for a same-company claim outside the manager's visible reporting scope; the service also does not enforce the self-claim exclusion applied by the pending list. Extend the existing cross-cutting RBAC/object-ownership acceptance; do not create a duplicate route-permission GAP.
- **GAP-0028 P1 — receipt lifecycle remains partial:** server-side permission, 5 MiB/one-file limit, PDF/JPEG/PNG signature checks, fail-closed ClamAV scan, company-prefixed UUID object key validation and company/claim/item-bound five-minute signed reads are present. However, the active Expenses page has no receipt upload or receipt-preview caller, so employees cannot attach a receipt through the normal UI even when a configured policy requires one. Claim deletion removes item rows but does not delete associated MinIO objects; abandoned uploads/orphan cleanup and retention remain unverified.
- **GAP-0056 — route helper fix retained:** `expensesApi.uploadReceipt` now posts to `/expenses/upload` with multipart field `file`, matching the backend. The helper is not called by the active Expenses page; do not treat API helper parity as completed user workflow.
- **GAP-0083 P1 — source correction retained:** current approval validates the complete supplied item-ID set against the selected claim, rejects duplicate IDs, updates by `id + claim_id`, and performs item/claim state transition in one transaction with a pending-state compare-and-set. Current exact-head CI expense subtests passed. No new finding was added for the historical item-to-claim defect.
- **GAP-0046 / GAP-0102:** claim creation now validates employee ID + authenticated company + non-deleted state; claim detail/approval/rejection resolve ownership by joining Employee to the authenticated company. The schema still stores `expense_claims.employee_id` and `payslip_id` as scalar references without a declared Employee/Payslip relation or direct company key; retain the existing cross-module reference/ownership workstream and do not duplicate it.
- **GAP-0014 P1 — module completeness:** the active UI has no receipt upload/preview, no per-item partial approval/rejection UI, no policy create/update interface (only active-policy listing), and no expense reports, department budget-vs-actual, or per-diem workflow. The service/controller also has no manager notification call on claim creation. The backend has a partial-approval API path, but the page's Approve action sends no `approveItems` payload and approves the full claim. Track these as capability gaps under the existing module-completeness umbrella; do not claim them implemented from schema fields or unused API helpers.
- **Payroll reimbursement remains a candidate, not a new confirmed GAP:** current `payroll.service.js` has no `expense_claims` consumer and does not read approved unreimbursed claims or write `payslip_id/reimbursed_at`. The Blueprint describes reimbursement linkage, but prior Phase 53 left launch/deferred product scope Unknown / Not Verified. Preserve that disposition until the approved scope is clarified.

### Positive controls

- Expense router is mounted and applies authentication, company context, module entitlement and explicit action permissions.
- Claim creation verifies the authenticated employee belongs to the authenticated company and is not deleted.
- Claim listing/detail and receipt reads use company/hierarchy scope; company ownership is resolved before sensitive claim/item reads.
- Approval/rejection are transactional and conditionally transition only pending claims; submitted item IDs are bound to the claim.
- Receipt upload is bounded, signature-validated, scanned before MinIO storage, and signed reads are short-lived and ownership-bound.
- Expense policy reads/writes are company-scoped.

### Schema, migration and test evidence

- Prisma contains `expense_claims`, `expense_items` and `expense_policies`. `expense_items.claim_id` has a Prisma relation to its claim; claim employee/payslip and policy company references remain scalar.
- The current Operational manifest has 15 additive migrations and no Expense-specific migration. The legacy Prisma migration directory is SQL Server/MSSQL and is not a valid PostgreSQL migration history. The migration README still states that a fully verified empty Central + Operational PostgreSQL clean-install/bootstrap sequence is not established; keep the global GAP-0003 baseline/release blocker open.
- Inspected tests: `expenses-company-ownership.integration.test.js`, `expenses-company-query-ownership.test.js`, and `expenses-receipt-upload.test.js`. They cover company ownership, claim/item binding, approval amount bounds, receipt signatures, object-key ownership, route permission and scan ordering. They do not cover currency conversion, category-policy bypass, null/zero receipt-threshold semantics, manager hierarchy approval, page-level receipt upload, partial approval UI or policy administration UI.
- Exact source HEAD CI run (Backend Tests run `52934354322`, job `163884688899`): Expense subtests 420–425 and the expense-reference integration subtest 934 passed. Overall Backend Tests: 1,143 passed, 2 failed, 1 skipped; the two failures were Central KYC upgrade RLS and migration-manifest count, outside Expenses. Frontend Build and Tenant Migration PostgreSQL Integration passed. No tests were manually executed in this audit.
- No source/test/schema/SQL changes, live MinIO/ClamAV operations, production/customer DB access, migration execution, deployment, payment or destructive operation was performed.

**Expense Management source-analysis status:** complete for the bounded source scope above. This is not remediation, runtime-provider acceptance, browser E2E certification or production-readiness approval.


## 54. Performance Management source-audit reconciliation — 2026-12-31

**Audited branch HEAD:** `2513d64aadcc41b5242121f5add90e3ffa207364` (Performance application source is unchanged from `0894c9ecf74510ec0166d0c3f35da266ec58db8f`; intervening commits update audit documentation only).  
**Scope:** appraisal cycle setup/activation/closure, goal creation/update/approval, self and manager appraisal submission, finalization, dashboard/team visibility, frontend/API wiring, Prisma schema, Operational migration manifest, and existing Performance tests.

### New source-confirmed findings

#### GAP-0204 — Appraisal cycle workflow deadlines are stored but not enforced (P1)

- `appraisal_cycles` stores `goal_setting_end`, `self_appraisal_start`, `self_appraisal_end` and `manager_review_end`; the cycle-creation UI collects these dates.
- `createGoal` / `updateGoal` validate company/cycle ownership and goal weightage but do not enforce the goal-setting deadline or cycle status.
- `submitSelfAppraisal` selects the active cycle but does not enforce `self_appraisal_start` or `self_appraisal_end`.
- `submitManagerAppraisal` selects the active cycle but does not enforce the manager-review deadline.
- Consequently, direct API requests can create or modify goals outside the configured goal window and submit self/manager appraisals before or after their configured review windows. UI-side state does not provide server-side enforcement.
- **Acceptance evidence required:** endpoint-level tests for before/inside/after each configured window, boundary timestamps, absent optional deadlines, and attempts against upcoming/closed cycles; verify rejected requests leave existing rows unchanged.

#### GAP-0205 — Configurable appraisal rating scale is not applied consistently (P2)

- Cycle creation persists caller-supplied `ratingScale` using `parseInt(...) || 5`, without validating a positive supported scale.
- The self-appraisal UI computes `overallRating` as average achievement divided by 20, which hardcodes a 5-point scale regardless of `appr.cycle.rating_scale`.
- `submitSelfAppraisal` and `submitManagerAppraisal` persist `parseFloat(data.overallRating)` without checking it against the cycle's rating scale; goal-rating payloads are serialized without validating their values or goal membership.
- `finalizeAppraisal` does validate its final overall rating against the cycle scale, so the same appraisal lifecycle currently applies different validation rules at submission and finalization.
- **Impact:** a cycle configured with a non-5 scale can receive self-ratings calculated on a 5-point basis, while direct API self/manager submissions can persist out-of-scale or malformed rating data. The final record may then be normalized from inconsistent source inputs.
- **Acceptance evidence required:** validate cycle scale at creation/update, enforce the same scale and valid goal-ID set on self/manager/final submissions, and add UI→API→DB tests for each supported scale and malformed/out-of-range values.

### Existing GAPs revalidated — no duplicate root-cause IDs

- **GAP-0166 P1 — actor hierarchy scope:** current Performance dashboard, team-goal/appraisal reads, manager appraisal submission, goal approval and finalization use authenticated manager employee identity and direct-report scope; trusted HR retains company-wide scope. This is the Phase 133 source correction. It remains subject to the broader GAP-0166 role/hierarchy acceptance and is not re-opened as a new finding here.
- **GAP-0169 P1 — approval action permission:** current goal-approval and appraisal-finalization routes require `performance.approve`; the role-template/seed parity correction is recorded in Batch 184. No new route-permission finding.
- **GAP-0191 P2 — finalization lifecycle:** current finalization creates a separate `type='final'` record, requires submitted self and manager records, validates the final rating against the cycle scale, serializes finalization and rejects a second final record. Existing two-company integration coverage verifies preservation of the source records and dashboard final count. Keep the existing verified-closed disposition; the new GAP-0205 concerns upstream rating validation, not the finalization root cause.
- **GAP-0133 — appraisal submission concurrency:** self/manager submission paths use transaction-scoped advisory locks. Existing concurrency evidence/remaining acceptance stays with GAP-0133.
- **GAP-0134 — goal weightage concurrency:** goal create/update use transaction-scoped advisory locks and enforce a 100% ceiling. Existing concurrency evidence/remaining acceptance stays with GAP-0134.
- **GAP-0046 / GAP-0002 — relational and database tenant isolation:** `performance_goals` and `appraisals` store scalar `employee_id` references and rely on company-owned cycle relations plus service predicates; there is no declared composite same-company Employee↔Cycle constraint. The current company-ownership integration covers corrupted foreign employee references at service level. Retain the broader existing ownership/RLS workstreams; do not add duplicate Performance-specific ownership IDs.

### Module-completeness residual under GAP-0014

- Blueprint Section B and `06_MODULES.md` describe manager appraisal, HR rating normalization/bell-curve distribution and salary increment linked to rating. The current `PerformancePage.jsx` provides Overview, My Goals, My Appraisal, Team (read-only status/rating table) and Cycles; it has no manager-rating submission form or HR finalization/normalization interface.
- `performanceApi.submitManagerAppraisal` and `performanceApi.finalizeAppraisal` exist, and backend routes/services are mounted, but the active Performance page does not call either method.
- The Blueprint's `pip_plans` table is not present in the current Prisma schema; no mounted PIP route/service/UI was found.
- No Performance service consumer or salary-revision write path was found for `increment_recommended`; the field is carried from manager appraisal to the final appraisal record only. No evidence of an approved increment-to-`employee_salaries` workflow was found.
- Keep these capability/lifecycle omissions under the existing cross-cutting **GAP-0014** product-completeness workstream. Do not count them as extra standalone GAPs until product scope and dependency handoff are reconciled.

### Schema, migration and test evidence

- Prisma models `appraisal_cycles`, `performance_goals` and `appraisals` exist. The child models have a relation to `appraisal_cycles`; employee references remain scalar fields. No `pip_plans` model is present.
- The current Operational migration manifest contains 15 additive migrations and no Performance-specific migration. The legacy Prisma initial migration is SQL Server/MSSQL and is not a valid PostgreSQL clean-install history. Performance schema availability therefore remains inside the global GAP-0003 baseline/clean-install acceptance boundary; no Performance migration was created or executed.
- Inspected tests: `backend/test/performance-tenant-ownership.test.js` and `backend/test/performance-company-ownership.integration.test.js`. They cover company/cycle ownership, manager direct-report scope, foreign employee rejection, dedicated approval-route guards, final-record creation/preservation and duplicate finalization. They do not cover configured workflow deadlines, configurable rating-scale consistency, manager/HR page journeys, bell-curve normalization, PIP lifecycle or salary-increment handoff.
- No tests, CI workflows, builds, Prisma commands or runtime operations were executed in this audit. No source, test, schema or SQL files were changed. No appraisal/goal records were created or modified; no production/customer database, live migration, deployment or provider operation was accessed.

**Performance Management source-analysis status:** complete for the bounded source scope above. This is not remediation, browser/API E2E certification, clean-install certification or production-readiness approval.


## 55. Training & Development source-audit reconciliation — 2026-12-31

**Audited branch HEAD:** `e81643b89eb9111125a70932970194991ec3cf27`.  
**Scope:** Training route/controller/service, active Training page and API client, training schema/models, Operational migration manifest, Training ownership/count/capacity tests, prior Training ownership remediation and existing GAP history.

### New source-confirmed findings

#### GAP-0206 — Attendance submission marks a training completed regardless of session state or completeness (P2)

- `training.service.js::markAttendance` validates that the Training exists, all submitted Employee IDs belong to the company, and every submitted employee has a nomination.
- After processing only the records supplied in that request, the method unconditionally updates the parent Training status to `completed`.
- It does not check whether the training's start/end dates have passed, whether all nominated participants have attendance rows, or whether the request represents the final attendance batch.
- The API accepts a subset of nominated employees; therefore a partial attendance call can complete the Training while other nominated participants have no attendance record. A future-dated session can also be completed through an early attendance request.
- The current UI normally submits a batch built from all nominations shown in the detail view, but that does not enforce completeness or session timing at the server boundary. The existing integration test asserts completion after attendance is marked, but does not test partial batches or future-dated sessions.
- **Acceptance evidence required:** lifecycle tests for partial and complete attendance batches, zero-attendance sessions, future/current/past dates, repeat attendance edits and attempts after completion; verify that status changes only under the intended completion rule.

#### GAP-0207 — Training feedback rating values are not range-validated (P2)

- `training.service.js::submitFeedback` parses `contentRating`, `trainerRating`, `venueRating` and `overallRating` with `parseInt`, then persists them without checking integer range or allowed values.
- The active UI limits the three visible rating controls to 1–5, but the API route accepts authenticated requests and the service has no equivalent server-side validation. Direct API callers can persist values outside the stated 1–5 rating scale; malformed and fractional strings are also silently coerced by `parseInt`.
- The service correctly checks same-company Training and Employee ownership, nomination and attended status, and binds an existing feedback update to the same feedback/Training/Employee IDs. Those controls do not validate the rating domain.
- **Acceptance evidence required:** reject missing/invalid/out-of-range/non-integer ratings according to the product's required-field policy; test all four rating fields through the service and authenticated API, and verify invalid requests do not create or mutate feedback rows.

### Existing GAPs revalidated — no duplicate root-cause IDs

- **GAP-0026 P1 — Training ownership and lifecycle acceptance:** selected source corrections and exact-head CI for ownership writes remain recorded. Current service still validates company-owned Training/Employee references for nomination, attendance and feedback; reads scope manager-visible participants to direct reports. The GAP remains open for authenticated API E2E and the certificate lifecycle disposition. Do not create a duplicate ownership GAP.
- **GAP-0192 P2 — nomination capacity:** current `nominate` uses a company/training-scoped transaction advisory lock and enforces `max_participants` against active same-company nominations. The existing integration test covers sequential and concurrent over-capacity attempts. Retain the existing verified-closed disposition; no new capacity finding.
- **GAP-0166 P1 — actor hierarchy scope:** current Training list/detail/nomination/attendance paths derive manager scope from the authenticated manager employee identity and direct reports; trusted HR retains company-wide scope. Existing restricted-role integration exercises manager participant visibility and rejects self/out-of-scope nomination and attendance writes. Keep the broader cross-module GAP disposition; no duplicate Training scope finding.
- **GAP-0046 / GAP-0002 — relational and database tenant isolation:** Training child models relate to the parent Training, while employee references remain scalar fields. Service-level same-company checks and restricted-role integration cover selected paths; they do not create a composite same-company database constraint. Keep this within the existing broader relational/RLS workstreams.
- **GAP-0014 — product completeness:** no new standalone IDs for missing module capabilities below; retain the cross-cutting completeness workstream.

### Module-completeness residual under existing GAPs

- Blueprint Section C specifies a monthly Training Calendar, audience targeting by Department/Designation/All, employee self-nomination, post-training feedback across content/trainer/venue/overall, certificate generation and employee-document availability, employee skill matrix and training cost tracking.
- The active page provides Upcoming, All and My Trainings list tabs, a create form, HR/manager nomination, attendance marking and feedback. It does not provide a monthly calendar, employee self-nomination, designation-based targeting, certificate issue/download UI, skill matrix or training-cost reporting.
- Backend routes/services expose Training CRUD, nominations, attendance, feedback and employee history. No active certificate issue/list/download route or service method exists. The Prisma `training_certificates` model is schema-only in the inspected mounted module; this was previously documented and remains an explicit GAP-0026 residual, not a new active endpoint defect.
- The Training update service only updates a subset of fields and the active page exposes no edit workflow. This remains part of GAP-0014 module completeness rather than a separate defect in this audit.

### Schema, migration and test evidence

- Prisma declares `trainings`, `training_nominations`, `training_attendance`, `training_feedback` and `training_certificates`. Child rows relate to Training; employee IDs are scalar references. `training_certificates` remains without a mounted lifecycle.
- The current Operational migration manifest contains 15 additive migrations and no Training-specific migration. No Training migration was created or executed. Clean-install/bootstrap parity remains under global GAP-0003.
- Inspected tests include `backend/test/training-tenant-ownership.test.js`, `backend/test/training-company-ownership.integration.test.js` and `backend/test/training-list-count-ownership.test.js`. They cover company-bound Training writes, foreign Employee rejection, manager-scoped participant reads/writes, feedback ownership, list counts and sequential/concurrent nomination capacity. They do not cover partial/future attendance completion semantics or feedback rating-domain validation.
- Historical CI evidence for GAP-0026 / Training ownership is exact to source/test head `815317a6e36665d69fe30ef02983928c699393c0`: Backend Tests 819/819 passed, Frontend Build passed and Tenant Migration PostgreSQL Integration passed. This is historical evidence only, not a CI claim for the currently audited HEAD.
- No tests, CI workflows, builds, Prisma commands or runtime operations were executed in this audit. No source, test, schema or SQL files were changed. No training, nomination, attendance or feedback records were created or modified; no production/customer database, live migration, deployment or provider operation was accessed.

**Training & Development source-analysis status:** complete for the bounded source scope above. This is not remediation, authenticated API/browser E2E certification, certificate lifecycle acceptance, clean-install certification or production-readiness approval.


## 56. Assets Management source-audit reconciliation — 2026-12-31

**Audited branch HEAD:** `b1e1a0c64264732035cf639001c7ee676c4b1289`.  
**Scope:** Assets routes/controller/service, active Assets page and API client, asset and allocation Prisma models, Operational migration manifest, Blueprint asset lifecycle, Employee Exit/Full & Final integration, existing Asset tests and prior GAP history.

### New source-confirmed findings

#### GAP-0208 — Full & Final can proceed while assets remain allocated to the exiting employee (P1)

- Blueprint Section D states that all company assets must be returned before Full & Final.
- `employees.exit.service.js::calculateFnF` reads returned asset allocations only when calculating approved and pending recovery amounts. It does not query active allocations (`returned_at: null`).
- `employees.exit.service.js::processSettlement` checks exit completion state, checklist completion and prior settlement; it then collects approved returned-asset recoveries. It does not verify that the employee has returned all allocated assets.
- No other consumer in the inspected Employee Exit service adds an active-allocation blocker. Therefore, if the exit checklist is marked complete, a draft F&F settlement can be created while an asset remains assigned to the employee.
- This is distinct from GAP-0193: that GAP covers approval and one-time accounting of returned-asset recovery amounts. GAP-0208 concerns the missing outstanding-asset clearance gate.
- **Acceptance evidence required:** tests for one/multiple active allocations, fully returned assets, soft-deleted assets, foreign-company/corrupt allocations, concurrent return vs settlement, and unchanged settlement state when clearance fails.

#### GAP-0209 — Asset purchase price and condition/category values lack server-side domain validation (P2)

- `assets.service.js::create` stores `purchasePrice` using `parseInt` without validating a positive safe integer or rejecting malformed suffixes; values such as a numeric prefix followed by non-numeric text are silently truncated, and negative values are accepted by this path.
- The service also accepts caller-supplied category and condition strings without checking the active UI's supported values. `update` accepts arbitrary condition values, and `allocate` accepts arbitrary `conditionAtAlloc` values.
- The frontend's fixed dropdown options are not a server-side boundary; direct API callers can persist inconsistent inventory classifications and invalid purchase-price values.
- **Acceptance evidence required:** service/API tests for missing, malformed, negative, fractional, unsafe, and valid purchase prices; category and condition allowlists; and no-write assertions for rejected values.

### Existing GAP reconciliation

- **GAP-0027 P1 — asset return ownership:** current branch source includes the company-owned asset and company-owned allocated Employee checks before mutation. The restricted-role PostgreSQL corruption test covers rejection without changing the foreign Employee allocation. The historical CI evidence in the existing row is for code head `908b659a...`; no exact-current-head CI was run during this audit. Do not duplicate.
- **GAP-0084 P2 — branch ownership:** source validates supplied branch ID against authenticated company, active state and non-deleted state before asset creation. Existing test covers foreign-branch rejection and same-company success. Existing source disposition remains complete; no new branch ownership defect was found in asset creation.
- **GAP-0193 P2 — FnF asset recovery:** current source includes Finance permission-gated pending recovery queue, requester/reviewer separation, approved-only F&F calculation, and one-time settlement linkage. Keep open only for controlled live-tenant migration/acceptance as recorded; do not reopen the old missing-consumer finding.
- **GAP-0166 P1 — employee hierarchy scope:** current `list`, `get` and `byEmployee` paths call `resolveEmployeeDataScope`; non-HR allocation reads are limited to scoped employee IDs and projections omit recovery fields. No duplicate same-company actor-scope finding was confirmed in these inspected paths.
- **GAP-0046 / GAP-0002:** `asset_allocations.asset_id` has a Prisma relation to `assets`; `employee_id` and `assets.company_id/branch_id` remain scalar references without a composite same-company database constraint. Keep this in the broader relational/RLS workstreams; do not create an Asset-only duplicate.
- **GAP-0014 — module completeness:** the Blueprint calls for an `asset_maintenance` history model and workflow, allocation-letter PDF generation and employee digital acknowledgement. Current Prisma schema has no `asset_maintenance` model; no mounted maintenance route/service or active maintenance UI exists. Damaged returns can set status to `under_repair`, but the mounted service has no repair-completion or retirement transition, and generic update explicitly rejects status changes. The allocation schema has `allocation_letter_url`, but no active generation/signature workflow was found. Retain these capability gaps under GAP-0014 rather than splitting them into standalone IDs.

### Schema, migration and test evidence

- Prisma declares `assets` and `asset_allocations`. The allocation model relates to the parent Asset; Employee, allocator/reviewer identities and branch references remain scalar fields. No maintenance-history model is present.
- Operational migration manifest contains 15 additive migrations, including `20261227090000_asset_fnf_recovery_finance_approval.sql`; no separate Asset maintenance or allocation-letter lifecycle migration exists. The global GAP-0003 clean-install/bootstrap boundary remains open. No migration was created or executed.
- Inspected tests: `backend/test/assets-tenant-ownership.test.js`, `backend/test/assets-company-ownership.integration.test.js` and `backend/test/asset-fnf-recovery.test.js`. They cover foreign-company Employee/Branch references, return atomicity and rollback, allocation/return ownership, FnF amount validation, dedicated Finance permission and requester/reviewer separation. They do not cover active-asset F&F blocking, asset purchase-price/category/condition domain validation, maintenance lifecycle, repair completion, retirement or allocation-letter acknowledgement.
- No tests, CI workflows, builds, Prisma commands or runtime operations were executed in this audit. No source, test, schema or SQL files were changed. No assets were created, allocated, returned, repaired or retired; no F&F settlement or finance decision was created; no production/customer database, live migration, deployment or provider operation was accessed.

**Assets Management source-analysis status:** complete for the bounded source scope above. This is not remediation, authenticated API/browser E2E certification, live-tenant rollout acceptance, clean-install certification or production-readiness approval.


## Batch 211 — Document Management source audit (2026-12-31)

**Audited source HEAD:** `31379e77dba8778fdee9386ac4333fe396da0b74`  
**Audit report:** `HRMS_Blueprint/57_DOCUMENT_MANAGEMENT_MODULE_SOURCE_AUDIT.md`  
**Status:** Static source audit complete; no application code changed.

- **GAP-0210 P2 — Employee document object retention/cleanup lifecycle:** `employees.service.js::deleteDocument` performs a conditional soft-delete of the `employee_documents` row only. It does not delete or enqueue cleanup of the associated MinIO object. The upload controller's object deletion is only failure compensation after a metadata insert failure. No employee-document retention/purge worker was found. Define legal-minimum/customer retention and legal-hold behavior, then implement audited, idempotent, retryable cleanup; do not equate soft-delete with immediate irreversible deletion.
- **GAP-0211 P2 — Employee document expiry alerts missing:** `expiry_date` is persisted and displayed, but no employee-document expiry worker/scheduler or deduplicated HR/employee notification path was found. `HRMS_Blueprint/12_EMPLOYEE_FLOWS.md` specifies a daily BullMQ expiry-alert job. Add configurable horizon, date/timezone semantics, deduplication, retry and company-scoped notification audit.
- **GAP-0014 residual:** no complete document template/versioning, HR letter generation/bulk generation, digital-signature/acknowledgement, bulk vault download or employee self-service document view/download workflow was found. Keep these capability omissions under GAP-0014 rather than creating duplicate narrow IDs.
- **GAP-0033 revalidated:** superseded at source level. `brand.routes.js` now implements tenant company-document upload/list/download and Platform Admin review queue/download/history/review routes matching the frontend paths. Runtime/storage/browser verification remains pending.
- Revalidated positive controls and existing findings: GAP-0011 (fail-closed upload scanning), GAP-0136 (sensitive document read permission), GAP-0137 (dedicated verification permission), GAP-0176 (actor-attributed sensitive-read audit) and GAP-0177 (sensitive permission configuration). No duplicate root-cause IDs were created.
- Inspected tests: employee-document ownership/security, candidate-onboarding document access and company-document storage ownership. Existing tests do not cover GAP-0210/0211 or the GAP-0014 lifecycle capabilities.
- No tests, CI workflows, builds, Prisma commands or runtime operations were executed. No source/test/schema/SQL file was changed. No production/customer DB, live document, object storage, migration or deployment was accessed.

**Document Management source-analysis status:** complete for the bounded source scope above. This is not remediation, runtime/browser acceptance, clean-install certification or production-readiness approval.


## Batch 212 — Communication module source audit (2026-12-31)

**Audited source HEAD:** `6111159897a92fd00bef9c2442a60bbd08ba93df`  
**Status:** Static source analysis complete for mounted Communication/Notifications paths; no application source/test/schema/SQL changes.

### Current implementation confirmed

- `backend/server.js` mounts `/api/v1/notifications` to `notifications.routes.js`; it also mounts notification configuration at `/api/v1/config/notifications`.
- Feed endpoints are active: `GET /feed`, `GET /feed/unread-count`, `POST /feed/read-all`, `POST /feed/:id/read`, and `POST /feed`. All require authentication and company context; publish additionally requires `requireAttendancePolicyAdminRole`.
- `frontend/src/App.jsx` mounts `/notifications` in both tenant route trees. `HRLayout.jsx` and `MainLayout.jsx` contain the Announcements navigation item.
- Announcement service validates selected user IDs as active, non-deleted users belonging to the authenticated company. Reads filter by company and audience; `markRead` checks exact membership for specific-user audiences. WebSocket delivery filters exact tenant + company identity.
- Notification configuration read/write is company-scoped through `notification.config.service.js`; encrypted email/SMS/WhatsApp credential fields are stored without returning secrets. Existing company-ownership tests cover conditional config writes.

### GAP-0093 residual — announcements are only partially implemented

- Current service supports audience types `all` and `specific` (explicit user IDs). It does not resolve department/branch/designation audiences. The active publish UI sends title/body/type/priority only and offers no targeted audience picker.
- `announcement_reads` provides a read receipt, but there is no separate acknowledgement state/action, acknowledgement version/text, or HR acknowledgement report.
- Prisma includes `attachment_url`, `is_pinned`, `expiry_date`, `notify_email` and `notify_whatsapp`; the active create service does not persist these options. The list/unread SQL does not filter `expiry_date`, so expiry does not auto-hide records.
- Manual announcement creation only creates an in-app announcement and WebSocket push. It does not queue/send email or WhatsApp. Generic event-notifier paths can send email/SMS for selected internal events, but are not an announcement broadcast delivery pipeline.
- WhatsApp test route explicitly returns HTTP 501; no WhatsApp send path was found in `event-notifier.service.js`.
- Survey schema models (`surveys`, `survey_questions`, `survey_responses`) exist, but no active survey routes, controller, service or UI workflow was found. Create/respond/results/anonymous response handling/response-rate reporting/export are not implemented.
- Blueprint B2 birthday/anniversary daily communication automation was not found in the active notification worker/scheduler source inventory.
- `backend/modules/platform/moduleCapabilities.js` still reports Communication as unavailable and says notification feed APIs are not mounted, which conflicts with the current mounted feed source. Its capability inventory is stale and should be reconciled with source evidence.
- Operational migration manifest has 15 entries and no notification/announcement/survey-specific additive migration. The legacy Prisma initial migration is SQL Server/MSSQL history and is not valid PostgreSQL deployment evidence. Physical PostgreSQL table/constraint parity and clean-install/upgrade behavior remain under GAP-0003; no DDL was run.

### Existing GAP reconciliation

- **GAP-0093 P2:** downgrade prior “complete at source” claim to **Partially implemented**. The in-app company/specific-user feed is wired; the owner-approved branch/department announcement scope, acknowledgements, survey lifecycle and external broadcast delivery remain incomplete. No new GAP ID.
- **GAP-0085 P3:** old “dormant/unmounted” description is stale. Feed read routes are now mounted and service validates company + specific audience. Preserve old phase notes as historical; exact-head CI and authenticated route acceptance remain pending.
- **GAP-0009 P1:** frontend `canPublish` includes `admin`, while backend allows only trusted `super_admin` and `hr_admin`. Record as cross-cutting UI/server RBAC mismatch under GAP-0009, not a new ID.
- **GAP-0034 P2:** frontend notification-settings paths now match the mounted `/api/v1/config/notifications/notifications` routes; existing focused ownership tests are present. Exact-head verification remains pending.
- **GAP-0020 P0:** source WebSocket helpers filter exact tenant/company identity and fake-socket tests cover that boundary. Real endpoint/upgrade, ticket expiry/replay, reconnect and multi-replica routing remain unverified; no closure claimed.
- **GAP-0014 P1:** keep broad product completeness and stale capability inventory reconciliation cross-cutting; do not create duplicate standalone module IDs.

### Tests and safety boundary

Inspected `notifications-company-ownership.integration.test.js`, `notifications-mark-read-audience.test.js`, `notifications-websocket-scope.test.js`, `event-notifier-company-ownership.integration.test.js`, and notification-config unit/integration tests. They cover selected service-level company/audience isolation, WebSocket tenant/company filtering and notification-config conditional writes. They do not certify complete route-level role matrix, survey workflows, branch/department audiences, acknowledgement, expiry, attachment, outbound announcement delivery or WhatsApp integration.

No tests, builds, CI workflows, Prisma commands, runtime/browser operations or database operations were executed. No source, test, schema or SQL was changed. No migration was created or executed; no production/customer database, provider, payment, deployment or destructive action was touched.

**Communication module source-analysis status:** complete for the bounded current source scope above. Feature completeness remains partial; no release/runtime acceptance is implied.


## Batch 213 — Browser Automation module source audit (2026-12-31)

**Audited source HEAD:** `fca2a7d11bdba28b1a3b4ba4ebf0581f569a3f4c`  
**Status:** Static source analysis complete for the mounted Automation/GST and canonical KYC task paths; no application source/test/schema/SQL changes.

### Active route and capability inventory

- `backend/server.js` mounts GST directly at `/api/v1/gst` and mounts the shared Automation router through `safeUse('/api/v1/automation', './modules/automation/index')`.
- `backend/modules/automation/index.js` mounts the canonical root Automation router, Management router and GST router. The legacy nested KYC router is deliberately not mounted; `uidai-automation-release-gate.test.js` asserts this topology.
- `frontend/src/pages/automation/AutomationPage.jsx` exposes GST central lookup, live lookup trigger and status polling. Aadhaar OTP/CAPTCHA portal controls are absent; the page presents candidate-led identity guidance.
- GST lookup uses Playwright against the official GST portal, with an assisted CAPTCHA browser-session path. No active EPFO/ESIC/LWF portal automation, generic portal credential CRUD/consumer, or scheduled automation reader/writer was found. `automation_credentials` and `automation_schedules` remain schema/blueprint-only in the active route/service inventory; their model-manifest entries remain NOT_ASSESSED. Do not report the blueprint's EPFO/ESIC scheduled flows as implemented.
- UIDAI portal automation is independently hard-disabled in the root routes, Management routes and worker. The UI does not expose HR-operated OTP/CAPTCHA submission. XML upload/save routes are also blocked by the release gate while signature-verification capability remains unavailable.

### GAP-0150 residual — GST task boundary and lifecycle (P1; partially implemented)

- The previous unauthenticated-route claim is stale. GST router now applies router-wide `auth`, `requireCompanyContext` and `checkModuleEnabled('compliance')`; action routes apply compliance view/create permission checks.
- Lookup and status routes apply express-rate-limit middleware (30 reads/minute and 10 lookups/hour per default limiter key). These limiters use the default in-process store; no shared Redis/distributed limiter or explicit tenant/GSTIN composite key was found.
- GST task cache is capped at 500 entries and pruned after 24 hours; assisted-session owner metadata is capped at 100 entries and expires after 10 minutes. This resolves the former unbounded-retention claim at the single-process source level.
- Triggered task metadata stores both `companyId` and `userId`, but `GET /automation/status/:taskId` checks only `task.companyId === req.user.companyId`; it does not compare the stored userId with the authenticated user. The current API therefore provides company-level visibility to users with compliance.view, not creator-only task ownership. The intended audience policy is not established by a source contract.
- GST task and assisted-session stores, and the underlying Playwright assisted-session map, are process-local. Status/session continuity is not shared across replicas and is lost on process restart. The active UI's “Cancel” action only clears the task ID/polling state; it does not cancel the background scrape. No cancellation endpoint exists for a triggered scrape task (assisted CAPTCHA session cancellation is a separate endpoint).
- Audit attribution no longer accepts request-body tenantId in the active GST route calls; metadata is derived from the authenticated tenant/user context. No caller-controlled tenant attribution was found in the inspected active trigger/assisted/lookup paths.
- **Disposition:** retain GAP-0150 as partially implemented rather than complete. Residual acceptance: decide company-wide versus creator-only task visibility; test foreign company and unauthorized actor reads; establish shared/distributed rate limits and concurrency/resource bounds; define restart/multi-replica behavior; and make the UI cancellation action cancel the actual scrape or label it accurately as “stop monitoring”. No duplicate GAP ID created.

### GAP-0061 — KYC queue durability

- Current `automation.queue.js` uses BullMQ with Redis; no in-memory fallback exists. It configures three attempts, exponential backoff, bounded completed/failed job retention and worker concurrency. Job payload stores Aadhaar encrypted; worker resolves the tenant DB by Central tenant ID and revalidates tenant, active company, active originating user and task/company/triggered_by binding.
- Worker task updates use task ID + company ID. Log/screenshot writes revalidate and lock the parent task with `SELECT ... FOR SHARE` inside a transaction. Focused source tests cover missing context, worker DB binding, child-write ownership and reassignment. Historical CI evidence exists at PR head `b82e053691c7b8671b2381e05a990f420e07ebf5`, not at the current audit HEAD.
- Server starts the worker and has graceful shutdown handling. However, worker startup occurs after HTTP listen and a missing Redis URL is caught as a warning; the application continues serving. The `/ready` probe does not include Redis/Automation worker health. KYC enqueue then fails closed when the queue is unavailable, but readiness can still report the application ready. Redis restart/stalled-job recovery, dead-letter/retry behavior and multi-replica runtime coordination remain unverified.
- **Disposition:** keep GAP-0061 as “Complete (code changed)” with runtime/recovery/readiness acceptance outstanding; do not claim durable queue runtime verification.

### Existing GAP reconciliation

- **GAP-0088:** source revalidated. Root task list requires trusted HR and excludes `aadhaar_kyc`; root task detail requires trusted HR and is blocked by the UIDAI release gate. Management routes are router-wide HR-only. Generic task result exposure is therefore restricted at current source; restricted-role HTTP verification at current HEAD remains unexecuted.
- **GAP-0089:** source revalidated. Root and Management cancellation both require trusted HR and update by task ID + authenticated company + active task statuses; affected-row count rejects completed/replayed cancellation. Existing tests cover company-scoped helper behavior; no current-HEAD concurrent HTTP cancellation test was executed.
- **GAP-0148:** source revalidated. Both active XML/ZIP upload handlers authorize HR before Multer persistence, use bounded upload limits and finally cleanup. UIDAI route release gates remain closed.
- **GAP-0149:** source revalidated. Root upload handler checks entry count, aggregate expansion, per-XML expansion and compression ratio. Shared worker ZIP reader additionally checks compressed file size before parsing, entry count, total expansion, exactly one XML entry, per-entry size/ratio and returned buffer length. Dedicated ZIP fixture/runtime tests were not executed in this audit.
- **GAP-0151:** remains Open / release-blocked. `requireVerifiedUidaiPayload` requires a server-created attestation but explicitly does not verify XMLDSig; no authoritative UIDAI signature verifier/trust-anchor verification is wired. Keep UIDAI automation disabled.
- **GAP-0152:** source revalidated; canonical root router is mounted and duplicate nested KYC router is not mounted.
- **GAP-0014:** retain umbrella residual for absent EPFO/ESIC/LWF portal automation, portal credential lifecycle, scheduled automation and owner-approved module completeness. Do not create duplicate feature IDs from schema-only tables.

### Verification boundary

- Inspected current route mounts, frontend Automation page, GST routes/service, BullMQ queue/worker wiring, KYC route gates, ZIP safety helper, task ownership helper, Prisma/model inventory excerpts and focused tests.
- Tests inspected: `automation-worker-company-context.test.js`, `automation-task-child-write-ownership.test.js`, `automation-task-update-ownership.test.js`, `automation-task-company-ownership.integration.test.js`, `automation-role-authorization.test.js`, `uidai-automation-release-gate.test.js` and `operational-route-company-context.test.js`.
- No tests, CI workflows, builds, browser/runtime requests, Prisma commands, SQL/DDL or migrations were executed. No GST scrape, CAPTCHA session, UIDAI workflow, KYC task, provider call, customer data or production database was accessed.
- No new GAP ID was assigned. GAP-0150 was reclassified from “Complete (code changed)” to **Partially implemented** because creator-level task visibility, distributed resource controls, process-local state and truthful cancellation remain unresolved.

**Browser Automation source-analysis status:** complete for the bounded current mounted source scope above. This is not runtime acceptance, legal approval to enable UIDAI automation, EPFO/ESIC portal implementation, migration certification or production-readiness approval.


## Batch 214 — Reports & Analytics module source audit (2026-12-31)

**Audited source HEAD:** `df3fff4d04777b59c48be3636c92864c88a765f7`  
**Status:** Static source analysis complete for the active Reports, Dashboard and Payroll report paths. No application source/test/schema/SQL changes.

### Active route and capability inventory

- `backend/server.js` mounts `/api/v1/reports` and `/api/v1/dashboard`. The Reports router applies authentication, company context and Reports module entitlement. Its only mounted handlers are `GET /attendance/monthly` and `GET /payroll/summary`.
- The active Reports controller implements only those two summary queries. Attendance summary applies `resolveEmployeeDataScope`; payroll summary filters employee rows by authenticated company and optional department, but does not apply `resolveEmployeeDataScope` or a trusted-HR role gate. The route requires `reports.view` and explicit `employees.view_sensitive`.
- Payroll has a separate Reports UI at `/payroll/reports` with Monthly Summary, Bank Transfer, PF Statement and ESI Statement. These call four payroll endpoints, not the Reports module API. Monthly report requires `requireTrustedHRDataAccess`; bank-transfer, PF and ESI routes require `payroll.view` plus `employees.view_sensitive`, but do not apply `requireTrustedHRDataAccess` or an employee hierarchy scope. Their service queries are company-wide. Bank Transfer decrypts and returns primary bank account numbers; PF/ESI statements decrypt and return UAN/IP identifiers. This is a sensitive-data authorization/scope residual under GAP-0166, not a new report-specific GAP.
- The general Reports Center, report categories/history/favorites, employee master report, statutory report catalogue, custom report builder, generic preview/export routes, PDF/XLSX/CSV file generation, scheduled reports and recurring email delivery described in `17_REPORTS_FLOWS.md` were not found as active mounted routes or UI journeys. The main application has a payroll reports route, but no corresponding general `/reports` page was found in the active route declarations inspected.
- Dashboard routes are mounted separately. They require `requireSettingsAdminRole` and `reports.view`; stats/activity queries are company-scoped. Dashboard currently exposes employee count, present/leave/pending counts, open positions, upcoming birthdays and recent audit activity; it does not implement the Blueprint's full analytics set (attrition, payroll cost trend, leave trend, department strength and date-range chart suite).
- Prisma contains `temp_exports` with company_id, file_url, file_name, format, expires_at, created_by and created_at only. No active writer, signed-download reader, expiry/cleanup lifecycle or report-export route was found. `custom_reports`, `scheduled_reports` and `report_history` were not found as Prisma models or active persistence consumers. No scheduled-report queue/worker path was found.
- Platform capability inventory already reports Reports as limited, with summary queries only and import/export unavailable. Its Reports entry has no related GAP IDs; reconcile the module-level omissions under existing GAP-0014 rather than creating duplicate IDs.

### Existing GAP reconciliation

- **GAP-0014 P1 — module completeness:** retain the Reports Center, general report catalogue, custom builder, generic previews, PDF/XLSX/CSV exports, scheduled reports/email, report history/favorites and missing dashboard analytics as module-completeness residuals. Do not treat the `temp_exports` schema row or payroll-specific report UI as evidence that the general export/scheduling lifecycle exists.
- **GAP-0166 P1 — employee-data access:** Reports payroll summary and Payroll bank-transfer/PF/ESI endpoints use explicit sensitive permission but do not enforce the trusted-HR system-role gate or hierarchy-scoped employee data access in their route/controller/service paths. A custom role granted the sensitive permission can reach company-wide records unless another upstream control prevents it; no source contract here narrows those queries by manager/supervisor scope. Bank account numbers and statutory identifiers are returned decrypted. Keep this within GAP-0166's existing role + hierarchy + permission workstream; no duplicate GAP ID.
- **GAP-0009 — RBAC:** existing report routes have permission middleware, but the above scope issue is not merely a missing action permission. Keep it with GAP-0166's employee-data scope contract rather than duplicate RBAC findings.
- **GAP-0010 / GAP-0011:** no new Excel import/export or upload-scanning finding from this module audit. General Reports export is absent, not a partially wired upload path; existing controlled employee workbook import/export remains separately scoped under GAP-0010.
- **GAP-0046 / GAP-0102:** payroll/report employee references are scalar-linked in places and rely on company predicates. No new relational-integrity ID is assigned; retain broader cross-module same-company reference work under the existing ownership/RLS ledgers.

### Tests and verification boundary

- Inspected `backend/test/reports-sensitive-access.test.js`, `backend/test/dashboard-company-ownership.integration.test.js`, `backend/test/payroll-bank-transfer.test.js` and `backend/test/payroll-integration.test.js`.
- Existing Reports sensitive-access test asserts the payroll-summary sensitive permission middleware but does not exercise manager/supervisor hierarchy scope. Dashboard integration source covers company isolation for dashboard stats/activity and attendance summary. Payroll bank-transfer tests assert explicit sensitive permission and decryption behavior; PF/ESI tests assert sensitive permission and decryption, but do not test trusted-HR role or hierarchy restrictions.
- Payroll integration source includes company-isolation and monthly-report relation-sanitization cases. No test was executed during this audit; historical CI was not treated as current-head evidence.
- No tests, CI workflows, builds, browser/runtime requests, Prisma commands, SQL/DDL or migrations were executed. No customer data, production database, export artifact, signed URL, email delivery or provider was accessed.
- No new GAP ID was assigned. No existing GAP was closed or reclassified in this batch.

**Reports & Analytics source-analysis status:** complete for the bounded active Reports, Dashboard and Payroll report paths above. This is not runtime acceptance, export/scheduling delivery acceptance, dashboard analytics completeness, or production-readiness approval.


## Batch 215 — System & Configuration module source audit (2026-12-31)

**Audited source HEAD:** `72c4f59e1a2204f28eea9e5120db566c8a39bb17`  
**Status:** Static source analysis complete for tenant Settings, organization configuration, Roles, tenant/platform notification configuration, Platform Admin settings, audit-log access, backup configuration and related retention/activation helpers. No application source/test/schema/SQL changes.

### Active surface and architecture

- `backend/server.js` mounts tenant `/settings`, `/roles`, `/audit-logs`, `/config/notifications`, Platform Admin `/platform/admin` and other platform configuration routes. The tenant Settings router is auth + company-context bound. The Platform Admin settings router is protected by auth + `requirePlatformAdmin`.
- Tenant Settings currently exposes company profile, departments, designations, branches, shifts, holidays and account-deletion readiness/permanent deletion. Legacy tenant DB-config GET/PUT/test routes remain mounted only to return HTTP 410; no direct database connection or credential persistence is performed.
- Platform Admin Settings reads environment/database configuration, recursively masks secret-bearing fields, validates section/field allowlists and bounded nested values, encrypts SMTP/SMS/GST secrets, and records a Central Platform Admin audit event with section and changed-field names. Platform Admin route remains platform-admin-only.
- Tenant notification settings use company-bound reads/writes and encrypted secret fields. Test-email uses the shared guarded SMTP transport builder. The frontend settings API path now matches the mounted `/config/notifications/notifications` routes.
- Roles CRUD is mounted under auth + company context and settings permissions; create/update/delete/assignment also require setup-complete and the HR settings-admin role. Service writes are company-bound, system roles are immutable, role assignment rejects self-assignment and restricts Super Admin assignment, and permission ceilings are checked when actor permissions are supplied.
- Audit-log list/export/detail routes require settings permissions and bind the company ID; sensitive values are restricted to trusted system roles. Company actor lookups are also company-scoped.
- Backup execution uses Central `backup_config`, encrypted backup envelopes/keyring, staged recovery helpers, tenant object-key validation, retention holds and archive evidence. Scheduler source has a startup integration and schema-aligned daily/weekly/monthly IST evaluation. These source paths do not establish production provider, key-custody or restore-drill acceptance.

### New confirmed finding — GAP-0212 P1: active tenant Settings route renders a stale, nonfunctional HRSettings surface

- On tenant domains, `frontend/src/App.jsx` mounts `/settings` to `frontend/src/pages/hr/HRSettings.jsx`. The fuller `frontend/src/pages/settings/SettingsPage.jsx` is mounted only in the separate `IS_PLATFORM_ROOT` route tree; it is not the tenant-domain Settings page.
- In the active tenant `HRSettings` component, the Company Profile form's “Save Changes” button has no click handler and the component does not call `PUT /settings/company`; entered company name/email/phone/address are local React state only and are never persisted.
- The tenant page's Shifts tab is an explicit placeholder (“Connect backend to configure work shifts”) even though authenticated shift list/create/update/delete and assignment APIs are mounted.
- The tenant page exposes a holiday type option `regional`, but the backend accepts only `national`, `state`, `optional` and `company`; submitting the visible Regional option is rejected by `normalizeHolidayType` as `INVALID_HOLIDAY_TYPE`.
- The active tenant Settings page does not expose the mounted Branches management surface. It also provides only add/list affordances for several organization settings rather than the fuller management operations available in the other Settings component.
- **Impact:** Tenant administrators are routed to a stale Settings UI that cannot persist core company-profile changes, cannot manage shifts from this screen, omits branch management and offers a holiday option that the API rejects. This is an active frontend/backend contract and product-operability defect, not merely an unimplemented blueprint item.
- **Acceptance:** Connect the tenant Company Profile form to the company API with server response/error handling; expose supported branch and shift configuration journeys with role-aware affordances; align holiday type values to the backend's canonical enum and cover every visible option with API contract tests; add tenant-domain route/component tests. Do not change production settings or customer data as part of the audit.
- No duplicate GAP ID was found in the current Master GAP Register before assigning GAP-0212.

### Existing GAP reconciliation

- **GAP-0087 P2:** current Settings GET routes for departments, designations and branches require `settings.view`. Retain “Complete (code changed)” source disposition; role-matrix/HTTP verification remains deferred. No duplicate read-permission issue.
- **GAP-0071:** current Attendance shift wrapper argument-order correction is separate from tenant Settings. Do not reopen it based on the legacy HRSettings placeholder; current canonical Settings shift APIs and service methods are present.
- **GAP-0034:** frontend notification settings calls `/config/notifications/notifications`, matching the active server mount and route. Retain “Complete (code changed)”.
- **GAP-0128 / GAP-0129 / GAP-0153:** current shared SMTP transport builder enables TLS verification, validates host/port and guards DNS destinations; notification config create/update invalidates the shared transporter cache. Keep GAP-0128 consolidated under GAP-0153 and GAP-0129 source-complete. Test and deployment DNS/egress evidence remain deferred; no SMTP connection was made.
- **GAP-0147:** current logger hardening remains source-present; nested/provider-path tests and deployment log-access/retention review are still separate acceptance items.
- **GAP-0153:** retain “Complete (code changed)” for source hardening; do not infer managed-cloud egress policy is operationally deployed.
- **GAP-0160:** remains partial. The current audit did not make DNS/SSL changes or contact Cloudflare; certificate provisioning, ingress target and deployment integration remain outside this source-only review.
- **GAP-0006:** remains Partial / P0 and paused by owner instruction. Do not resume backup/restore code corrections. Current backup retention helpers do not prove provider access, key custody, shared-tenant backup coverage or a production restore drill.
- **GAP-0076 / GAP-0077:** retain “Complete (code changed)” source disposition for scheduler startup and configured-time/frequency handling; multi-replica coordination and missed-window behavior remain unverified. No scheduler was started in this audit.
- **GAP-0170:** current holiday source supports branch applicability and atomic actor-attributed audit records, but this review did not find a maker-checker approval workflow or an immutable legal/statutory exception process for changing mandatory holidays. Retain this residual within GAP-0170; do not create a duplicate holiday-policy ID.
- **GAP-0014:** retain remaining Settings Blueprint capabilities not found as active journeys, including approval-workflow builder, custom-field builder, general integration lifecycle, notification template/rule builder and the full settings navigation/role-scope UX. Do not treat Central platform settings or schema-only references as customer-facing implementation.
- **GAP-0166 / GAP-0177:** role permission and sensitive-field configuration remain tied to the existing role/hierarchy/sensitive-permission workstreams. Current Roles service contains permission-ceiling and sensitive-default logic, but the audit does not claim complete usable-role UI coverage or end-to-end role matrix verification.

### Tests and verification boundary

- Inspected focused source tests: `settings-company-ownership.integration.test.js`, `attendance-settings-admin-guard.test.js`, `attendance-settings-route-policy.test.js`, `settings-department-count-ownership.test.js`, `settings-org-reference-count-ownership.test.js`, `settings-shift-assignment-ownership.test.js`, `legacy-db-config-disabled.test.js`, `platform-admin-settings-security.test.js`, `platform-settings-validation.test.js`, `tenant-activation-policy.test.js`, `retention-policy.test.js`, `minio-config.test.js`, `notification-config-company-ownership.test.js` and `notification-config-company-ownership.integration.test.js`.
- The inspected Settings ownership integration covers company isolation for department/designation/branch/shift/holiday paths; it does not cover the active tenant `HRSettings` UI contract. Platform settings tests cover recursive secret masking and section validation. Notification tests cover company-bound writes and transporter cache behavior; SMTP transport tests exist but were not executed.
- No tests, CI workflows, builds, browser/runtime requests, Prisma commands, SQL/DDL or migrations were executed. No tenant setting was changed, no backup was run, no provider/SMTP/DNS/SSL request was made, no customer data or production database was accessed, and no deletion/recovery workflow was invoked.
- One new finding, GAP-0212 P1, was assigned. No existing GAP was closed or reclassified in this batch.

**System & Configuration source-analysis status:** complete for the bounded active surfaces above. This is not end-to-end Settings UI acceptance, role-matrix verification, backup/restore acceptance, DNS/SSL rollout, or production-readiness approval.


## Batch 216 — SaaS Platform Layer module source audit (2026-12-31)

**Audited source HEAD:** `bb834a603862f9150835f4792dd0f7ecd0668926`  
**Status:** Static source analysis complete for the bounded SaaS Platform Layer paths covering tenant registration/provisioning and recovery, Central tenant identity and storage resolution, plan/entitlement configuration, paid subscription checkout/verification, payment webhook processing, billing renewal, migration inventory/job-state controls, custom-domain lifecycle surfaces and Platform Admin provisioning UI. No application source/test/schema/SQL changes.

### Active platform controls and positive evidence

- Tenant registration validates company identifiers, subdomain/custom-domain syntax and database mode; it performs PostgreSQL catalog preflight, creates a Central tenant and inactive Central user index under a bounded provisioning lease, provisions the operational company/admin bootstrap, and activates the tenant/index only after the seed path succeeds.
- Tenant resolution separates Central `tenants.id` from operational `companies.id`. Ordinary authenticated users resolve Central tenant identity from the authenticated identity context rather than selecting a tenant by request-host fallback. Tenant middleware resolves the storage descriptor and blocks inactive/suspended tenant access except the explicit invoice-recovery paths.
- Paid subscription checkout calculates price server-side, requires an active tenant and verified dedicated paid storage, persists a server-created Razorpay order and immutable pricing snapshot, and rejects non-Razorpay checkout. Verification re-fetches the gateway order/payment and checks amount, currency, tenant notes, captured status and the stored order snapshot before atomically recording the captured ledger, activating plan/module entitlements, updating backup retention and creating the paid invoice.
- Razorpay webhook handling verifies the raw-body signature and event ID, stores a durable Central event-inbox record, checks payload hash, atomically claims processing with a lease, and fences terminal updates to the claim owner. PhonePe and JioPay checkout/callback paths are explicitly disabled rather than accepting unverified state mutation.
- Plan configuration and Platform Admin mutations are permission-gated and audited. Plan saves validate slugs, module catalogue membership, pricing integer bounds and trial metadata. Current price calculation has removed employee overage from the fixed plan calculation; Trial entitlement construction now enables the standard trial module set independently of the selected paid plan and stores no employee cap/overage.
- Provisioning recovery now has a guarded Platform Admin review/retry path. It claims only eligible failed/expired leases, limits attempts, checks existing company/admin/Super Admin role and Central identity linkage, and refuses to create missing users, roles or passwords. Permanent tenant deletion fails closed pending independently verified restore and approval controls.
- Migration job-state helpers implement conditional queue/lease/heartbeat/phase transitions with hashed lease tokens and `SKIP LOCKED`; enqueue/claim remain restricted to inventory records explicitly marked copy-eligible with no blockers. The current migration inventory and source do not establish a live shared-to-dedicated data-copy/cutover/rollback workflow.

### Existing GAP reconciliation

- **GAP-0003 P0 — PostgreSQL release baseline:** remains Open. The active operational Prisma migration history still contains the legacy MSSQL initial migration, while the separate release-migration framework/manifests and Central/Operational additive migrations do not by themselves establish a reviewed clean-install baseline plus populated-tenant adoption and rollback evidence. No migration command or database was run.
- **GAP-0004 P0 — paid tenant promotion:** remains Open / release-blocking. Checkout is deliberately gated by `isPaidStorageReady`; current migration inventory/job-state code only admits copy-eligible, blocker-free inventory and does not establish the owner-approved fully automated shared-to-dedicated copy, reconciliation, atomic cutover and rollback lifecycle. Do not treat the paid checkout guard or migration lease primitives as completed migration automation.
- **GAP-0005 P1 — provisioning recovery:** remains Partially Implemented. Guarded manual recovery/reclaim and exact-one existing identity checks are now present in the Platform Admin UI/service. Missing or inconsistent bootstrap records still require credential-safe support recovery; no automatic creation/reset of company, role, user or password is performed. Runtime concurrency/crash-window acceptance remains deferred.
- **GAP-0006 P0 — backup/restore:** remains Partial / release-blocking under its existing scope. Tenant deletion is fail-closed before backup or database wipe because a completed backup is not treated as proof of a successful independent restore. Shared/Central/MinIO restore coverage and owner-approved restore drills remain outside this source audit.
- **GAP-0042 — customer-owned PostgreSQL:** registration accepts customer-managed modes only when the deployment feature gate is enabled and routes through the storage resolver. This does not prove the approved allowlisted TLS/VPN/private-connectivity policy is deployed or verified for customer networks. Keep the existing operational/network acceptance residual; no customer DB connection was attempted.
- **GAP-0079 P1 — fixed-plan employee pricing:** current `savePlan` forces `employee_cap = null` and `per_employee_excess_paise = 0`; `calculatePriceFromCatalog` sets employee excess to zero while allowing selected per-employee add-ons to be priced from the contracted workforce snapshot. Retain the existing **implementation-complete for source** disposition; exact-current-head tests and downstream commercial reconciliation are not claimed by this audit.
- **GAP-0080 P1 — full-feature Trial:** current `buildTrialPlanEntitlements` uses the standard module catalogue plus valid selected optional modules, preserves the registration-owned trial expiry and persists null employee cap/zero overage. Retain **Complete (code changed)** source disposition; no test execution is claimed.
- **GAP-0078 / GAP-0003 — release migration stage:** the release runner and separate migration stage are distinct from application startup, but the underlying reviewed PostgreSQL operational baseline/adoption prerequisite remains the GAP-0003 blocker. No release migration was invoked.
- **GAP-0160 P2 — DNS/SSL:** custom-domain lifecycle and ownership verification source exists, including the previously documented Cloudflare integration surface. Certificate provisioning, approved ingress target, provider credential/zone rollout and deployment integration remain open. No DNS, Cloudflare or SSL provider call/mutation was made.
- **GAP-0014 P1 — platform capability completeness:** retain only the broader remaining capability/operational lifecycle scope not already represented by the narrower canonical GAPs. Platform Admin capability inventory and provisioning UI do not establish completion of the full SaaS customer journey, customer-facing lifecycle and operational acceptance. Do not create duplicate IDs for the residuals above.

### Tests and verification boundary

- Inspected source/test coverage includes `tenant-registration-http-postgres.integration.test.js`, `auth-provisioning-readiness.test.js`, `tenant-provisioning-lease-schema.test.js`, `provisioning-recovery.service.test.js`, `provisioning-recovery.audit.test.js`, `tenant-activation-policy.test.js`, `subscription-entitlements.test.js`, `subscription-calculator.test.js`, `subscription-payment-verification.test.js`, `razorpay-payment-verification.test.js`, `razorpay-webhook-claim.test.js`, `platform-tenant-billing.integration.test.js`, `platform-plan-transaction.test.js`, `tenant-migration-inventory.test.js`, `tenant-migration-job-state.test.js` and `tenant-migration-jobs-trigger.integration.test.js`.
- These tests were inspected as source only. No tests, CI workflows, builds, browser/runtime requests, Prisma commands, SQL/DDL or migrations were executed. No tenant was registered, activated, suspended, deleted or migrated; no payment/order/invoice was created; no gateway/provider, DNS/SSL or customer database was contacted; no customer or production data was accessed.
- No new GAP ID was assigned. GAP-0003, GAP-0004 and GAP-0006 remain blockers; GAP-0005 remains partial; GAP-0079 and GAP-0080 were revalidated against current source without changing their existing source dispositions.

**SaaS Platform Layer source-analysis status:** complete for the bounded active surfaces above. This is not tenant migration acceptance, payment-provider certification, restore-drill acceptance, network-policy deployment verification, DNS/SSL rollout or production-readiness approval.


## Batch 217 — GAP-0003 code-correction start (2026-12-31)

**Working branch:** `audit/platform-admin-and-deployment-readiness-2026-12-31`  
**Starting code head:** `7f651ed40c303e0b1809328583533db2a2a3dc3e`  
**Correction commit:** `526376e6831803b78ff60e0e78e7dc319e36f7f3`

- Corrected the stale Central migration-manifest regression assertion in `backend/test/migration-manifests.test.js`: expected manifest count changed from 20 to 22, matching the current canonical Central manifest. No migration SQL or runtime behavior was changed.
- This is a narrow source-test correction under existing GAP-0003 release-manifest evidence; no new GAP ID was created.
- **GAP-0003 remains Open / P0.** The clean-install baseline bootstrap/adoption path, reviewed PostgreSQL Operational baseline including SQL-owned security objects, safe populated-schema adoption, and upgrade/rollback acceptance remain unresolved. Do not claim the release baseline complete from this assertion correction.
- No test, build, Prisma command, CI workflow, database connection, SQL/DDL, migration, deployment, provider action or production/customer operation was executed. Any CI triggered automatically by the commit is separate evidence and has not been asserted here.
- Next code-correction step remains GAP-0003 only. Continue from existing audit evidence; do not start GAP-0002 until GAP-0003 is corrected as far as safely possible or its exact remaining owner/runtime dependency is recorded.


## Batch 218 — GAP-0003 migration target configuration correction (2026-12-31)

**Working branch:** `audit/platform-admin-and-deployment-readiness-2026-12-31`  
**Starting head:** `deaf2c4678a8bacbc2f1e48adb884bad4a6f249c`  
**Source correction commits:** `77bf7e0f3345b934d8640f32ed4c6f5458886692`, `5e3314cd726e27c090fa931d7460bdd0cf25f27e`, `deaf2c4678a8bacbc2f1e48adb884bad4a6f249c`

- Updated `backend/scripts/migration-runner.js` to consume the documented `CENTRAL_DATABASE_DIRECT_URL` first, with the existing `CENTRAL_DIRECT_URL` and `CENTRAL_DATABASE_URL` compatibility fallbacks retained.
- Removed the shared `MIGRATION_SCHEMA` selection from target resolution. Central now uses `CENTRAL_MIGRATION_SCHEMA` (default `public`); Operational uses `OPERATIONAL_MIGRATION_SCHEMA` and still requires an explicit schema. The CLI `--schema` argument remains a per-invocation override and no longer mutates a shared environment variable.
- Added source regression coverage for Central/Operational schema separation, direct URL precedence and the explicit CLI override; documented the target-specific variables in `backend/.env.example`.
- This corrects the source-level configuration mismatch recorded as AUD-DB-012. It does not prove the Railway release orchestration, least-privileged migration identity, or disposable PostgreSQL behavior. No test/build/Prisma command or database operation was run in this batch.
- **GAP-0003 remains Open / P0.** The reviewed Central and Operational clean-install baseline orchestration, complete SQL-owned security-object baseline, first Operational schema bootstrap, safe populated-schema adoption and upgrade/rollback acceptance remain unresolved. No new GAP ID was created and GAP-0002 was not started.


## Batch 219 — GAP-0003 baseline/bootstrap correction and disposable acceptance (2026-12-31)

**Verified source head:** `0159edb256f50bb0e12a85ce08b50f813f0ac4d6`  
**Disposition:** Source correction complete for canonical Central and shared/dedicated-schema Operational baseline paths; production release remains gated by existing dedicated-database migration-credential and release-governance residuals. No new GAP ID.

- Added an atomic empty-Central bootstrap from `backend/prisma/central_schema.sql` and an Operational PostgreSQL baseline generated from the current Prisma schema under the selected schema search path. Both apply their ordered manifests (22 Central, 15 Operational) through the checksum-protected runner.
- Added schema fingerprinting for relational and security catalog surfaces, explicit baseline records, populated-schema fingerprint adoption, checksum-ledger validation, migration-order validation and fail-closed behavior when a schema is non-empty but unbaselined.
- The direct migration runner now refuses a missing baseline before creating any metadata tables. Production release validates separate Central/Operational migration URLs, validates direct/runtime database-name parity, and performs read-only Central target-tier preflight before schema changes.
- Shared and dedicated-schema managed Operational targets use the direct migration identity. Production release rejects ready dedicated-database targets until per-target migration credentials are implemented; it does not fall back to customer/runtime credentials.
- `npm run migrate` now delegates to `npm run migrate:release`, which validates manifests, preflights targets, bootstraps Central and Operational, then runs ready-tenant migrations.
- Disposable PostgreSQL CI on the verified code head passed: Backend Tests 1,165 passed / 0 failed / 1 skipped; Frontend Build passed; Tenant PostgreSQL Baseline Generation passed; Tenant Migration PostgreSQL Integration passed. Backend CI includes fresh bootstrap/repeat-run, injected transaction rollback/replay, populated-schema fingerprint mismatch refusal and successful reviewed adoption.
- No production/customer database, live infrastructure, deployment or customer data was accessed. No production migration was executed. PR #35 remains unmerged.

**GAP-0003 status:** The code correction and disposable acceptance are complete for the canonical baseline path. Keep production rollout blocked until the dedicated-database migration-credential contract and separate production release approvals are satisfied. GAP-0002 was not started in this batch.


## Batch 220 — GAP-0002 same-company Shift Swap referential integrity (2027-01-01)

- Added composite PostgreSQL foreign keys so a Shift Swap request's company must match both employee references and both shift references. This closes a concrete cross-company reference gap without changing the approved tenant topology or relying on a session GUC.
- Added the matching Prisma compound relations and the (company_id, id) unique key for shifts.
- Registered the additive Operational migration 20270101000000_shift_swap_company_integrity.sql; catalog guards make it compatible with clean-install baselines generated from the current Prisma schema. Existing cross-company data causes the migration to fail closed rather than being silently rewritten.
- Added manifest regression assertions and advanced the Operational manifest count from 15 to 16.
- GAP-0002 / Issue #18 remains OPEN / P0. This correction covers Shift Swap references only; it does not prove the 91-model matrix, implement Operational RLS, or verify runtime-role isolation. No tests/Prisma generation/build/CI result is claimed in this batch. No database was connected or migrated.


### Batch 221 — GAP-0002 Attendance regularization company ownership (2027-01-01)

- Added an explicit `company_id` owner key to `regularization_requests` and a composite PostgreSQL foreign key to `employees(company_id, id)`. The migration backfills ownership only from the referenced employee, rejects orphaned or cross-company references, then enforces NOT NULL and the FK.
- Added the corresponding Prisma relation, updated regularization submission/list/approval/rejection and notification lookup paths to bind to the request company, and retained employee-company verification in the joins and compare-and-set writes.
- Updated the Operational migration manifest to 17 entries and adjusted the schema, employee-binding, notification, integration and manifest regression tests.
- Source commit: `26c5b8454bbf016a8337a8e03b582878f2ba0f48`; test-assertion follow-up: `95251f3cbef76d1d3aabee9ed9ba7742bcc30d39`.
- GAP-0002 / Issue #18 remains OPEN / P0. This closes one explicit child-to-parent ownership reference only; it does not verify the 91-model matrix, implement Operational RLS, or establish restricted runtime-role guarantees. No production/customer database was accessed and no migration was executed.

- Follow-up commit `32b765155f95e1b8532cbd11ecd4009455978822` also scopes the regularization duplicate-pending lookup by `company_id` and updates its regression assertion.

- Final regression follow-up commit `029038cc98348b5c78dca61011ff34bf09faf45a` aligns the compare-and-set test with the company-bound lookup and asserts `company_id` in the approval write.


### Batch 222 — GAP-0002 Leave Encashment company ownership (2027-01-01)

- Added required `company_id` to `leave_encashments` and Prisma relations/composite foreign keys to the same-company employee and leave type. Added an employee-bound optional payslip relation so an encashment cannot be linked to another employee's payslip.
- Added Operational migration `20270101010000_leave_encashment_company_integrity.sql`, registered as migration 18. Existing company ownership is derived from the employee only; orphaned/cross-company leave types, orphaned payslips and cross-employee payslip links fail closed. No employee or leave-type reference is silently rewritten.
- Updated Payroll processing/reprocessing/delete predicates to include `company_id`; retained parent-row locking and ownership checks as defense in depth. Updated disposable PostgreSQL integration cases to assert invalid cross-company references are rejected by database constraints.
- Updated the 91-model ownership inventory and model verification matrix: `leave_encashments` now has direct `company_id`, but remains NEEDS_RECHECK (not VERIFIED).
- Source commit: `89442bb149ed34ac820546c37347ce9881979c63`. GAP-0002 / Issue #18 remains OPEN / P0. This does not complete the 91-model access-path review, Operational RLS or restricted runtime-role proof. No production/customer DB, migration or deployment was accessed or executed.

- Batch 222 follow-up: `14295e8162487b3e13b66ddd0d58208e07b40c10` restores the disposable payroll integration test's next-run fixture and updates the ownership inventory to include Batch 221's `regularization_requests` company_id classification. Neither model is promoted to VERIFIED.

- Batch 222 inventory reconciliation commit: `a5bb820c17d84466c6055e08ea958b85efcf8840` updates the executable migration model scope, Prisma relation manifest/snapshot, and compound-reference evidence for the two newly company-bound models. Direct/dependent inventory is reconciled; GAP-0002 remains OPEN/P0.

- Batch 222 clean-baseline FK naming follow-up: `c14b12504ac1e61580b063e6aa6b448d8ceb059f` aligns Prisma `@relation(map: ...)` names with the additive Shift Swap, Regularization and Leave Encashment SQL migration constraint names. Tenant-migration schema blob pins were refreshed. This avoids duplicate equivalent FK creation on clean baseline replay; Prisma validation and migration integration remain pending automatic CI.


### Batch 223 — GAP-0002 Payroll Bonus company ownership (2027-01-01)

- Added mandatory `company_id` to `payroll_bonuses` with composite same-company foreign keys to `payroll_runs(company_id, id)` and `employees(company_id, id)`. The additive migration `20270101013000_payroll_bonus_company_integrity.sql` backfills company_id from the referenced payroll run and fails closed for orphaned or cross-company run/employee references. Operational migration manifest count is 19.
- Updated Payroll process, add/remove bonus and delete-run reads/writes to include company ownership; added PostgreSQL integration assertions that invalid cross-company bonus inserts fail at the database boundary.
- Reconciled executable scope/relation/reference manifests and the 91-model ownership inventory. `payroll_bonuses` is Direct company_id / NEEDS_RECHECK, not VERIFIED. Inventory: 43 direct / 36 inherited / 12 unlinked; Operational Prisma relation count: 83.
- Corrected the Prisma relation map names for employee photo consent and regularization so they match the existing SQL migration constraint names.
- A prior exact-head Backend CI failure exposed a clean-baseline Shift Swap unique-index guard defect. It now uses `CREATE UNIQUE INDEX IF NOT EXISTS` so the Prisma baseline's pre-existing index is recognized.
- Batch 223 source/test work is committed on PR #35. Automatic CI on the current source/test head was observed running; no results are claimed until all workflows complete. GAP-0002 / Issue #18 remains OPEN / P0. No production/customer database, manual migration, deployment or infrastructure action was performed.

### Batch 224 — GAP-0002 TDS declaration company ownership correction (2027-01-01)

- Added mandatory `company_id` to `tds_declarations`, the composite Prisma relation/FK to `employees(company_id, id)`, and the additive Operational migration `20270101020000_tds_declaration_company_integrity.sql` (manifest count 20). Existing orphaned or cross-company employee references fail closed; company ownership is backfilled only from the referenced Employee.
- TDS self-service reads, existing-row lookup, update, return lookup and create now carry the authenticated `company_id` in addition to the validated active Employee. Added positive create/update unit assertions and a migration idempotency CI step.
- Reconciled tenant-migration model scope, Prisma relation and logical-reference manifests, model inventory tests and the 91-model matrix. TDS is Direct company_id / NEEDS_RECHECK. Matrix counts: 44 direct / 36 inherited / 11 unlinked; executable tenant model scope: 44 direct / 40 dependent / 1 keyed / 3 global-reference / 2 retained-shared / 1 root; Operational Prisma relation count: 84.
- Batch 223 regression follow-ups: Shift Swap's clean-baseline unique index guard now uses `CREATE UNIQUE INDEX IF NOT EXISTS`; attendance regularization and payroll bonus regression assertions were aligned with company-bound predicates; migration counts were corrected; the multi-hop leave-encashment fixture now includes `company_id`; the manual-accrual assertion uses the IST year to avoid UTC/IST year-boundary drift.
- Exact-head automatic CI is running/queued on `00dccf13b2f4eddbedc1f549a0d204a7586c8849`: Backend Tests #5638, Frontend Build #2557, Tenant PostgreSQL Baseline Generation #1463, Tenant Migration PostgreSQL Integration #4979. Do not claim success until all four complete on the exact final HEAD.
- GAP-0002 remains OPEN / P0. `tds_declarations` remains NEEDS_RECHECK, not VERIFIED. Operational RLS and runtime-role architecture remain unapproved; do not implement them. No production/customer database, migration execution, deployment or infrastructure action was performed.
- Next candidate: active `expense_claims` ownership boundary. Keep `fnf_settlements` dormant/unmounted unless a mounted caller is established. Continue GAP-0002 only; do not advance to GAP-0102.

### Batch 224 follow-up — clean-baseline index naming and CI checkpoint

- The TDS composite index now has an explicit Prisma `map: "tds_declarations_company_employee_idx"` matching the additive SQL migration. The model/relation manifest schema blob pins were refreshed; clean Prisma baselines and migration replay therefore use the same index name without creating an equivalent duplicate index.
- Latest code commit: `0e99d9dd8662e3048ab5b918742f5ef20ecfb6a4`; documentation/pin commit: `abcfa2cb1b4dfe7b2ed83d303630a4dc9edd9334`. Automatic exact-code-head CI was queued at last poll: Backend Tests #5642, Frontend Build #2561, Tenant Migration PostgreSQL Integration #4983, Tenant PostgreSQL Baseline Generation #1467. Older runs on code head `00dccf13b2f4eddbedc1f549a0d204a7586c8849` had Frontend Build and Baseline Generation pass, while Backend Tests and Tenant Migration Integration were still running; those are not final-head certification.
- Continue GAP-0002 only. The next active employee-owned scalar candidate is `expense_claims`; inspect its mounted reader/writer and payslip linkage before changing schema. `fnf_settlements` remains dormant/unmounted in the available source evidence. Do not implement RLS/runtime-role design without owner approval, and do not run production/customer migrations or deployments.

### Batch 224 route-inventory correction — FnF is active, not dormant

- Correction to the preceding note that called `fnf_settlements` dormant/unmounted: the current branch's `backend/modules/employees/employees.routes.js` mounts GET preview and POST finalize/approve/payment routes (lines 271–274) to `employees.exit.controller`, which calls `employees.exit.service`. The older Phase 72 disposition is superseded by this current route evidence.
- `fnf_settlements` is an active Employee Exit/Payroll data path. It is the next GAP-0002 ownership correction after TDS; bind the settlement's company and employee, its Exit to the same employee, and optional Payslip to the same employee. Update all mounted service paths, asset FnF recovery lookup, PostgreSQL integration fixtures, model/relation manifests and handover.
- `expense_claims` remains a later active candidate. Do not mark FnF dormant or skip it based on the older audit note. GAP-0002 remains OPEN/P0; no RLS/runtime-role architecture approval is inferred.

### Batch 225 — GAP-0002 active Employee Exit / FnF ownership correction (2027-01-01)

- Reconciled the active route tree: `employees.routes.js` mounts FnF preview, finalize, approve and payment endpoints to `employees.exit.controller` / `employees.exit.service`. The earlier Phase 72 dormant disposition is superseded.
- Added mandatory `company_id` to `fnf_settlements`; composite PostgreSQL/Prisma constraints bind (1) settlement company + employee to `employees(company_id,id)`, (2) settlement exit + employee to `employee_exits(id,employee_id)`, and (3) optional payslip + employee to `payslips(id,employee_id)`. Added mapped unique/index names and the additive migration `20270101023000_fnf_settlement_company_integrity.sql` (Operational manifest count 21). Migration fails closed for orphaned or cross-employee legacy references.
- Updated mounted Employee Exit service settlement lookup, create, approve and payment CAS predicates to include authenticated company; updated the asset FnF recovery lookup and the legacy lifecycle helper's settlement read/write paths. Existing separation-of-duties and state-transition rules remain intact.
- Reworked restricted-role PostgreSQL integration coverage: DB rejects cross-company employee/exit settlement and foreign-employee payslip linkage; same-company create → approve → pay remains exercised. Updated unit tests, asset recovery tests, migration manifest assertions and a CI double-apply idempotency step.
- Reconciled tenant migration model, schema-relation and multi-hop reference manifests. `fnf_settlements` is Direct company_id / NEEDS_RECHECK. Current 91-model matrix: 45 direct / 36 inherited / 10 unlinked; executable model-scope counts: 45 direct / 39 dependent / 1 keyed / 3 global-reference / 2 retained-shared / 1 root; Operational Prisma relation count: 87.
- Exact code commit `d51f683dc9f9fe38fd6525eea090c09606538bcf` has automatic CI queued at last poll: Backend Tests #5668, Frontend Build #2587, Tenant PostgreSQL Baseline Generation #1493, Tenant Migration PostgreSQL Integration #5009. No pass/fail conclusion yet. Earlier TDS Backend Tests failure was a compliance integration fixture missing the newly required `company_id`; the fixture now supplies the employee's Company B ID and is included in this exact-code-head CI.
- GAP-0002 remains OPEN / P0; no model is promoted to VERIFIED. Operational RLS/runtime-role architecture remains unapproved. No production/customer DB, migration execution, deployment or infrastructure action was performed.
- Next active scalar-only candidate after FnF is `expense_claims`; inspect all mounted service and receipt/reimbursement paths, including optional payslip pairing. Continue GAP-0002 only; do not switch to GAP-0102.

### Batch 226 — GAP-0002 Expense Claim company ownership correction (2027-01-01)

- Added mandatory `company_id` to `expense_claims`; composite PostgreSQL/Prisma FK binds (company_id, employee_id) to `employees(company_id,id)`, and optional (payslip_id, employee_id) to `payslips(id,employee_id)`. Added mapped indexes and additive migration `20270101030000_expense_claim_company_integrity.sql` (Operational manifest count 22). Existing orphaned/cross-company employee or cross-employee payslip references fail closed.
- Updated mounted expense list/detail/create/approve/reject/delete and receipt-ownership paths to include the authenticated company in database predicates. Claim item operations remain behind the company-validated parent claim.
- Added PostgreSQL integration assertions that direct cross-company claim inserts and foreign-employee payslip links are rejected; updated model/relation/reference manifests, inventory tests and 91-model matrix. `expense_claims` is Direct company_id / NEEDS_RECHECK. Current matrix: 46 direct / 36 inherited / 9 unlinked; executable scope counts: 46 direct / 38 dependent / 1 keyed / 3 global-reference / 2 retained-shared / 1 root; Operational Prisma relation count: 89.
- The prior Batch 225 exact-head CI had Frontend Build, Tenant PostgreSQL Baseline Generation and Tenant Migration PostgreSQL Integration pass; Backend Tests failed because the synthetic multi-hop fixture omitted new direct `company_id` columns on `fnf_settlements` and `expense_claims`. The fixture now supplies both columns and the correct company ID in commit `a7426714a23fd2857105ca36e5386ed0d9de3409`. A fresh exact-head CI result is not yet available; do not claim Backend Tests passed.
- GAP-0002 remains OPEN / P0; these models remain NEEDS_RECHECK, not VERIFIED. RLS/runtime-role architecture remains unapproved. No production/customer DB, migration execution, deployment or infrastructure action was performed.
- Next candidate is not selected yet: inspect the remaining unlinked employee-related models and prove their mounted call paths before changing them. Continue GAP-0002 only; do not switch to GAP-0102.

### Batch 226 verification checkpoint — exact code head passed

- Exact code commit `a7426714a23fd2857105ca36e5386ed0d9de3409` passed all four automatic workflows:
  - Backend Tests — run #5685, success.
  - Frontend Build — run #2604, success.
  - Tenant PostgreSQL Baseline Generation — run #1510, success.
  - Tenant Migration PostgreSQL Integration — run #5026, success.
- Backend Tests included the full Operational clean-install baseline/manifest verification, idempotency replay of the TDS, FnF and Expense Claim migrations, and the backend test suite. Tenant Migration PostgreSQL Integration passed with the direct company columns in the synthetic multi-hop fixtures.
- Documentation-only commits after `a7426714...` do not change the tested code. Do not treat this as production migration or deployment approval.

### Batch 226 — GAP-0002 Expense Claim company ownership correction (2027-01-01)

- Added mandatory `company_id` to `expense_claims`; Prisma/PostgreSQL composite FK binds (`company_id`, `employee_id`) to `employees(company_id,id)`. Optional (`payslip_id`, `employee_id`) is bound to `payslips(id,employee_id)`. Mapped names and supporting indexes are aligned.
- Added additive migration `20270101030000_expense_claim_company_integrity.sql`; it backfills from the employee, fails closed on orphaned or mismatched employee/payslip references, then enforces NOT NULL and composite FKs. Operational migration manifest now contains 23 migrations.
- Updated mounted Expense service list/detail/create/approve/reject/delete/receipt ownership paths to include authenticated company_id. HR-scoped lists now filter claims by company and visible employee IDs; claim create persists company_id; status transitions use conditional company-bound writes. Existing item-level claim ownership checks and receipt validation remain in place.
- Added restricted-role PostgreSQL integration assertions for cross-company Employee and foreign-employee Payslip rejection, while retaining existing same-company positive controls, receipt validation, employee visibility, claim-item substitution and approval/rejection checks. Migration manifest tests and CI double-apply idempotency step include the new migration.
- Updated tenant model-scope, Prisma relation and multi-hop reference manifests and the 91-model verification matrix. `expense_claims` remains NEEDS_RECHECK, not VERIFIED. Matrix: 47 direct / 35 inherited / 9 unlinked; executable scope manifest: 47 direct / 37 dependent / 1 keyed / 3 global-reference / 2 retained-shared / 1 root; Operational Prisma relation count 89.
- Exact PR head `a14f66d16c0e25a583018ae313d20d50e60aec4f` has all four automatic CI workflows successful: Backend Tests #?; Frontend Build; Tenant PostgreSQL Baseline Generation; Tenant Migration PostgreSQL Integration. This head includes the Batch 226 Expense changes and later same-branch schema/manifest reconciliation. No failing or pending workflow was reported at this exact head.
- GAP-0002 remains OPEN / P0. No model is promoted to VERIFIED. RLS/runtime-role architecture remains unapproved. No production/customer DB, migration execution, deployment or infrastructure action was performed.
- Next in-scope candidates remain under GAP-0002; inspect the current schema and mounted paths before selecting the next scalar-reference model. Continue this GAP only; do not switch to GAP-0102.

### CI checkpoint clarification for Batch 226

- The four CI workflows were confirmed successful on code head `a14f66d16c0e25a583018ae313d20d50e60aec4f`: Backend Tests, Frontend Build, Tenant PostgreSQL Baseline Generation and Tenant Migration PostgreSQL Integration.
- The subsequent documentation-only handover commits move PR #35 to `f5358d95b565f34692a33488b981431dff2d32bc`. Automatic workflows for this newer exact PR head are queued/in progress at the current checkpoint; do not treat the earlier green result as final-head certification.

### Batch 227 — GAP-0002 Employee Salary company-integrity correction (2027-01-01)

- Added mandatory `company_id` to `employee_salaries`. Prisma/PostgreSQL composite FKs bind (`company_id`, `employee_id`) to `employees(company_id,id)` and (`company_id`, `salary_structure_id`) to `salary_structures(company_id,id)`. Added the mapped composite unique index on Salary Structures and mapped FK/index names aligned with the additive SQL migration.
- Added `20270101040000_employee_salary_company_integrity.sql`; it backfills company ownership from Employee, fails closed for orphaned Employee/Salary Structure references and cross-company pairings, then enforces NOT NULL, composite indexes and both FKs. Operational migration manifest count is now 24.
- Updated Payroll salary assignment/read/count/update/delete/LOP lookup paths, Employee lifecycle salary-revision close/create paths, and Attendance overtime salary lookup to persist/filter the authenticated company_id. Existing salary structure and Employee ownership checks remain defense in depth.
- Updated PostgreSQL integration fixtures and adversarial cases: cross-company salary/structure links now fail at the DB boundary; same-company promotion salary revision and normal payroll/attendance paths remain covered. Updated salary structure unit predicates, model ownership inventory, migration/relation/multi-hop manifests, migration-count tests and CI migration double-apply idempotency.
- 91-model matrix now records 48 direct / 34 inherited / 9 unlinked; executable model scope manifest: 48 direct / 36 dependent / 1 keyed / 3 global-reference / 2 retained-shared / 1 root; Operational Prisma relation count 91. `employee_salaries` remains NEEDS_RECHECK, not VERIFIED. No model has been promoted to VERIFIED.
- Exact PR #35 head `a1e021bd8db446a479213f76107e9e03b7d345df`: all four automatic CI workflows passed — Backend Tests run 5744, Frontend Build run 2663, Tenant PostgreSQL Baseline Generation run 1569, Tenant Migration PostgreSQL Integration run 5085. This head includes the Batch 227 schema, migration, service, test and manifest corrections.
- GAP-0002 remains OPEN / P0. RLS/runtime-role architecture remains unapproved. Only disposable CI PostgreSQL databases were used; no production/customer database migration, deployment or infrastructure action was performed.
- Continue GAP-0002 only. Next candidate selection must follow a fresh scan of remaining active model paths; do not switch to GAP-0102.

### Batch 228 — GAP-0002 Leave Balance and Leave Application ownership correction (2027-01-01)

- Added mandatory `company_id` to `leave_balances` and `leave_applications`. Composite Prisma/PostgreSQL FKs bind each row's company + employee and company + leave type to the same-company parent. Leave Applications additionally bind optional (`leave_type_id`, `policy_version_id`) to a version belonging to that exact Leave Type.
- Added additive migration `20270101050000_leave_balance_application_company_integrity.sql`. It backfills company_id from Employee, fails closed for orphan/cross-company Employee or Leave Type references and policy-version/leave-type mismatch, then enforces NOT NULL, indexes and five composite FKs. Operational migration manifest count is now 25.
- Updated Leave service dashboard/list/calendar/apply/approve/reject/cancel/correct/read/accrual/balance adjustment paths to include company_id. Updated Attendance comp-off accrual, Payroll leave deductions and Employee Exit/FnF leave balance reads. Existing employee/leave-type parent locks and policy snapshot checks remain.
- Updated PostgreSQL fixtures and tests for direct DB rejection of cross-company Employee/Leave Type links and cross-Leave-Type policy snapshots; retained same-company leave lifecycle, manual accrual, transactional rollback, dashboard isolation and attendance/FnF/Payroll controls. Updated migration inventory, Prisma relation inventory, compound reference manifest, 91-model matrix and migration idempotency CI step.
- Matrix: 50 direct / 32 inherited / 9 unlinked. Executable model scope manifest: 50 direct / 34 dependent / 1 keyed / 3 global-reference / 2 retained-shared / 1 root. Operational Prisma relation count 96. `leave_balances` and `leave_applications` remain NEEDS_RECHECK, not VERIFIED; `leave_policy_versions` remains inherited and NEEDS_RECHECK.
- Exact PR #35 code head `6a98e7a102a597aabae628f9f07e8f3f57fd1604`: all four automatic CI workflows passed — Backend Tests #5774, Frontend Build #2693, Tenant PostgreSQL Baseline Generation #1599, Tenant Migration PostgreSQL Integration #5115. This exact head includes Batch 228 schema, migration, service, fixtures, manifest and test changes.
- GAP-0002 remains OPEN / P0. RLS/runtime-role architecture remains unapproved. Only disposable CI PostgreSQL databases were used; no production/customer database migration, deployment or infrastructure action was performed.
- Continue GAP-0002 only. Re-scan remaining active scalar/reference paths before selecting the next correction; do not switch to GAP-0102.


### Batch 229 — GAP-0002 Employee Shift and Shift Swap override company ownership (2027-01-01)

- Added direct `company_id` ownership to `employee_shifts` and `employee_shift_overrides`. Composite PostgreSQL/Prisma foreign keys bind standing assignments to the same-company Employee and Shift; overrides additionally bind to the same-company source Shift Swap Request and its employee/shift pairing.
- Added `20270101060000_employee_shift_company_integrity.sql`; Operational migration manifest count is now 26. Existing orphaned, cross-company and mismatched override references fail closed.
- Updated Settings shift assignment writes, Employee soft-delete assignment closure, and Attendance, Leave and Payroll shift readers to use authenticated company ownership. Added restricted-role PostgreSQL integration coverage for cross-company assignment rejection and foreign-shift reader isolation.
- Reconciled the 91-model ownership inventory: 52 direct company-scoped / 30 inherited / 9 unlinked. Both shift models remain NEEDS_RECHECK, not VERIFIED. No model is promoted to VERIFIED.
- Exact PR #35 head `a437de051239e5b916f2164fa6c30f52517685e2` has Frontend Build, Tenant PostgreSQL Baseline Generation and Tenant Migration PostgreSQL Integration successful; Backend Tests failed with seven stale test/fixture assertions, including the migration count (25→26), the two shift-model ownership classifications, company-bound query expectations and a Shift Swap negative fixture reusing a unique employee/date pair. Regression follow-up commit `2bcfdf400dfb906900fb45f2cff36b53bbe64eeb` updates these test/fixture expectations; automatic CI was in progress when the handover was updated, so no green Backend Tests result is claimed yet.
- GAP-0002 / Issue #18 remains OPEN / P0. Operational RLS/runtime-role architecture remains unapproved. No production/customer database, migration execution, deployment or infrastructure action was performed.


### Owner decision 1 — GAP-0002 Operational RLS architecture (2027-01-01)

- **APPROVED: Option A — Automated Hybrid RLS + Tenant Runtime Roles.** This supersedes earlier statements in this document/register that the Operational RLS/runtime-role architecture was awaiting owner approval.
- Free/Trial tenants sharing a database/schema must use tenant-specific least-privileged PostgreSQL runtime roles with database-enforced RLS. Do not rely solely on a user-settable custom GUC or application predicates as the tenant-isolation boundary.
- Standard Paid tenants using separate schemas must use schema-limited runtime roles. Enterprise/Premium tenants using dedicated databases must use dedicated database credentials.
- Provisioning/administrative credentials must be separate from application runtime credentials. Role creation, rotation, revocation and connection-pool lifecycle/selection must be automated and fail closed.
- Runtime roles must not be SUPERUSER, BYPASSRLS, table owners of protected objects, or members of other tenants' runtime roles. Tenant-to-role binding and policy enforcement must be verified against actual PostgreSQL privileges and pooled/concurrent connection behavior.
- This is an architecture approval for source implementation and disposable dummy-data testing only. It does **not** authorize production/customer DB access, live grants/role changes, migrations, deployment or infrastructure changes. Those remain separately gated.
- GAP-0002 remains OPEN / P0 until all 91 model dispositions, ownership paths, actual role privilege checks, Operational RLS policies and adversarial two-company PostgreSQL tests are evidenced and accepted. Do not mark models VERIFIED without the full matrix evidence.

### Owner decision 2 — First Platform Admin bootstrap authority (2027-01-01)

- **APPROVED by owner: assistant-recommended Option A — one-time bootstrap with dual security approval.** The owner delegated technical architecture choices to the assistant's recommendations, with explicit priorities of product safety, legal-risk reduction and near-zero recurring cost.
- After the Central baseline is established, the first production Platform Admin must be enrolled through a separate, owner-authorized, one-time ceremony. Use an offline/CLI-generated, short-lived, single-use bootstrap token with anti-replay protection; verify the owner/authorized authority and registered email; require MFA and re-authentication; and require approval by an independent authorized security custodian.
- No public signup, hard-coded/default credential, reusable bootstrap secret or unilateral support-staff bootstrap. Record the initiating authority, approving custodian, identity/verification evidence references, token lifecycle, timestamps, outcome and relevant security events in immutable audit history. Do not place raw tokens or secrets in logs.
- Keep this production first-Platform-Admin ceremony distinct from tenant Super Admin recovery (GAP-0005) and emergency backup-key recovery. Do not reuse the development seed as a production bootstrap path.
- Prefer standard PostgreSQL/application cryptography, existing HRMS-controlled infrastructure and open-source components. Do not introduce a paid identity/KYC/security vendor or recurring per-admin service dependency unless a separate legal/security assessment proves it necessary and the owner approves it. MFA delivery/provider cost must be evaluated before implementation; provide a secure, low-cost option without weakening MFA or identity assurance.
- This is approval to implement and test the source design using disposable environments and dummy data only. It does **not** authorize production/customer database access, bootstrap execution, live credentials/role changes, deployment or infrastructure changes. Production launch remains gated on legal review, threat-model validation, operational runbooks and explicit release authorization.


### Batch 230 — GAP-0002 OTP explicit tenant/company ownership (2027-01-01)

- Operational `otp_store` now has explicit required `tenant_id` and `company_id`, a same-company FK, identifier/ownership CHECK and composite index. Legacy identifier parsing is strict; malformed or orphaned records fail closed.
- OTP create, resend, verify, failed-attempt and consume operations include explicit tenant/company predicates. Added schema, migration, auth-service and manifest contract tests.
- Migration manifest count: 27. `otp_store` is Direct company_id / NEEDS_RECHECK; no false VERIFIED promotion. GAP-0002 remains OPEN / P0 pending complete model-path, runtime-role/RLS and adversarial two-company evidence.
- Source implementation and disposable CI testing only; no production/customer database or infrastructure action.


### Batch 230 verification — exact code head passed

- Exact code head: `3a2ce9a8cfe9a0c833b36337b372aa08ee739010`.
- Backend Tests — run `53117924986`, success: 1,171 passed, 0 failed, 1 skipped (1,172 total). The OTP tenant/company migration was applied twice successfully by the explicit idempotency step.
- Frontend Build — run `53117924909`, success.
- Tenant PostgreSQL Baseline Generation — run `53117924908`, success.
- Tenant Migration PostgreSQL Integration — run `53117924899`, success.
- The migration clean-install bootstrap, manifest replay and OTP migration idempotency checks passed on this exact code head. These are disposable CI database results only, not production migration/deployment authorization.
- GAP-0002 remains OPEN / P0; `otp_store` remains NEEDS_RECHECK, not VERIFIED. PR #35 remains Draft and unmerged.

 
### Batch 237 — GAP-0002 unlinked-model source dispositions (2027-01-01)

- Extended `backend/db-migrations/operational/tenant-ownership-inventory.json` with source-backed evidence, tenant-isolation requirements and bounded next actions for all seven previously unlinked models.
- `temp_auth_tokens`: identified as a dormant user-derived record; the migration reference manifest maps `user_id` to `users.id`, so tenant scope must derive from the parent user's company. No active Operational auth consumer was found; do not expose it to tenant runtime until the FK/catalog and lifecycle are reconciled.
- `compoff_records`: identified as a dormant employee-derived record; the migration reference manifest maps `employee_id` to `employees.id`. No mounted Comp-Off route/service was found. No company_id or FK was blindly added.
- `pt_slabs` and `lwf_rules`: confirmed compliance-service state-based reads; retained as global-reference candidates with tenant writes excluded pending explicit disposition.
- `portal_urls`: retained as a dormant global-reference candidate; no active consumer or tenant mutation path was evidenced.
- `sync_conflict_logs` and `system_logs`: retained as dormant shared-source records; tenant runtime access remains excluded because no reliable tenant ownership key/lifecycle exists.
- Extended `backend/test/tenant-ownership-inventory.test.js` with a source-contract assertion that every unlinked model has evidence, isolation requirements and a bounded action, while the RLS generation gate remains closed.
- No model schema, database migration, FK, role grant or RLS policy was changed. No tests/builds/Prisma commands/manual CI were run. No database or production operation was performed.
- GAP-0002 remains OPEN / P0. Next: verify concrete parent FK/catalog paths for inherited and dormant parent-derived tables, then build complete explicit RLS predicates and worker/raw-SQL coverage before enabling any policy.

### Batch 238 — GAP-0002 runtime-role identity binding integration (2027-01-01)

- Connected the existing protected Operational role-to-tenant/company mapping to the Standard Paid dedicated-schema runtime-role provisioner.
- Provisioning now refuses a tenant without a resolved operational_company_id, returns that company identity in the lease claim, and binds the deterministic PostgreSQL login through bindTenantRuntimeRole after privilege post-checks and before Central credentials can transition to ready.
- The mapping remains keyed by PostgreSQL session_user; the runtime login receives no mapping-table privileges. A conflicting role-to-tenant/company mapping fails closed through the existing immutable binding helper.
- Added a source-contract assertion for the company prerequisite and ordering of identity binding before runtime credential activation.
- This does not implement Free/Trial shared-schema provisioning, does not enable Operational RLS, and does not prove the per-table policy set or complete pool/worker coverage. GAP-0002 remains OPEN / P0; no activation readiness claim is made.
- No tests, builds, Prisma commands or manual CI were run. No database connection, migration execution, role/grant operation, production/customer DB access or infrastructure action was performed.

### Batch 239 — GAP-0002 ownership inventory category reconciliation (2027-01-01)

- Reconciled the 91-model inventory into mutually exclusive source categories: 1 tenant root, 53 direct company-scoped, 30 Prisma-relation inherited, 2 logical-parent-scoped, 3 global-reference candidates and 2 retained shared-source records. Total remains 91.
- Reclassified temp_auth_tokens and compoff_records as logical-parent-scoped rather than Prisma-inherited: each has a scalar parent key but no Prisma @relation. Their company ownership still depends on a verified database FK/catalog and lifecycle contract; this correction does not mark either RLS-ready.
- Classified pt_slabs, lwf_rules and portal_urls separately as global-reference candidates, and sync_conflict_logs/system_logs as retained shared-source records. No global-reference write access or retained-shared tenant access is authorized by this inventory.
- Updated inventory source-contract tests for exclusive counts and logical-parent FK prerequisites. RLS remains NOT_ENABLED and policy generation remains blocked.
- No tests/builds/Prisma commands/manual CI were run; no database, migration, role/grant, production/customer or infrastructure operation was performed.

### Batch 241 — GAP-0002 runtime-role failure cleanup hardening (2027-01-01)

- Added exact-tuple deactivation for protected runtime identity mappings: role name, Central tenant UUID and Operational company ID must all match before the mapping can be disabled.
- Dedicated-schema provisioning now attempts to deactivate its protected mapping if identity binding succeeded but Central credential persistence or lease completion later fails. Cleanup failure is surfaced through a non-secret failure code in Central rather than silently discarded.
- This prevents a failed finalization path from leaving an active session_user-to-company mapping behind. It does not revoke/drop the PostgreSQL role or replace complete rotation/revocation lifecycle work; runtime credentials remain fail-closed through Central status and mapping state.
- Added source-contract coverage for exact-tuple deactivation and cleanup ordering. No tests/builds/Prisma/manual CI were run; no database connection, migration, role/grant, production/customer DB or infrastructure operation was performed.


### Batch 242 — GAP-0002 provisioning cleanup ownership guard (2027-01-01)

- Corrected the dedicated-schema runtime-role failure path to track whether the current provisioning attempt successfully bound the protected tenant/company/session_user mapping.
- Cleanup deactivation now runs only after this attempt's bind succeeded. Failures before binding no longer deactivate a pre-existing mapping belonging to an earlier successful runtime-role generation or concurrent recovery path.
- Kept exact-tuple matching and the existing fail-closed Central lease/status behavior. This is a source-level race/outage hardening correction; it does not implement PostgreSQL role revocation/rotation lifecycle or shared-schema RLS.
- No tests, builds, Prisma commands, manual CI, database connections, migrations, role/grant operations, production/customer DB or infrastructure actions were performed.


### Batch 243 — GAP-0002 runtime identity rollback ownership (2027-01-01)

- Hardened `bindTenantRuntimeRole` to serialize per-role binding with a transaction-scoped advisory lock, lock/read the existing exact mapping, reject tenant/company conflicts before mutation, and commit the activation atomically.
- The binding result now reports whether this attempt changed an inactive/missing mapping to active. Provisioner cleanup deactivates only when that flag is true; an already-active mapping from a prior valid runtime generation is preserved if later Central credential persistence or lease finalization fails.
- Added source-contract coverage for advisory-lock/transaction ordering and preservation of an already-active mapping. The change does not add shared-schema provisioning, RLS policies, PostgreSQL role revocation, or complete pool/worker isolation.
- No tests/builds/Prisma commands/manual CI were run; no database connection, migration, role/grant execution, production/customer DB or infrastructure action was performed.


### Batch 244 — GAP-0002 schema-correct runtime identity binding (2027-01-01)

- Corrected the protected Operational runtime identity mapping migration: removed its hard-coded foreign key to `public.companies`. A single database-level mapping table serves both the shared `public` schema and Standard Paid dedicated tenant schemas; a fixed-schema FK cannot validate company rows stored in different tenant schemas.
- Added `assertOperationalCompanyExists(client, schemaName, companyId)` to the privileged dedicated-schema runtime-role provisioner. It validates the company against the safely quoted, resolved tenant schema and parameterizes the company ID before any PostgreSQL role mutation or protected identity binding. Missing company rows fail closed with `TENANT_RUNTIME_ROLE_COMPANY_NOT_FOUND`.
- Preserved the protected `session_user` mapping, immutable tenant/company tuple, restricted role privileges, and the existing activation/cleanup sequence. This is not RLS policy coverage and does not enable shared-schema tenant access.
- Added source-contract tests for removal of the fixed `public.companies` dependency, schema-qualified company lookup, parameter binding, missing-company rejection and preflight ordering.
- Source files updated on the existing PR #35 branch. Tests, builds, Prisma commands and CI were not run, per the current session restriction. No database connection, migration execution, role/grant operation, production/customer DB or infrastructure action was performed.
- GAP-0002 remains OPEN / P0. Next: continue explicit per-table RLS predicate design only after reconciling the complete ownership graph and catalog/FK prerequisites; do not enable policies from schema-graph classification alone.


## GAP-0002 — Batch 245 inherited ownership-path reconciliation

- Reconciled all 30 `inherited_company_scoped` Prisma models into explicit parent paths ending at a direct company-scoped ancestor; the source graph contains 32 relation edges.
- The ownership predicate contract for each inherited row is recursive: the complete enforced parent chain must resolve to a direct company-scoped ancestor whose `company_id` equals `hrms_security.current_runtime_company_id()`. A missing, ambiguous, or cross-company parent must deny access.
- This is not proof of PostgreSQL FK catalog integrity. The Prisma relations are not uniformly tenant-composite, and some paths pass through inherited parents (for example exit checklist items and interview feedback). `attendance` also has a composite relation to leave applications; both child-to-parent column pairs must be preserved exactly.
- Explicit blockers: compare deployed FK definitions/validation/actions to the Prisma relation graph; verify every parent key and recursive path; inspect write services for cross-company parent references; and build adversarial two-company tests before any RLS policy generation.
- `backend/db-migrations/operational/tenant-ownership-inventory.json` now carries per-model ownership paths and predicate contracts, with source schema blob SHA. `policy_generation_allowed` remains `false`; Operational RLS remains disabled. No migration, database connection, test, build, Prisma command, or CI workflow was run.


### Batch 246 — GAP-0002 complete relation/FK inventory and organization integrity correction (2027-01-01)

- Corrected the Prisma relation parser to include named relations such as the employee reporting hierarchy and department hierarchy. The source inventory now records **all 91 owning-side Prisma relation edges**, their ordered child/parent columns, declared delete/update actions, constraint names and company-scope classifications.
- Added an inventory of **69 scalar identifier-like fields across 47 models** that are not covered by owning-side Prisma relations. These are deliberately classified as unverified candidates, not assumed foreign keys; service, worker, queue, export and raw-SQL writer/reader traces remain required.
- Added a 91-model RLS design matrix: tenant root, direct company scope, inherited parent-chain guards, logical-parent scope, global-reference candidates and platform-only retained shared tables. It is design-only. `policy_generation_allowed=false` and Operational RLS remains disabled.
- Reconciled the seven company-qualified organization/employee relationships in Prisma: department parent, employee branch/department/designation/manager, user-to-employee and onboarding-draft-to-employee. Added unique company-qualified parent keys and the idempotent migration `20270101130000_company_organization_reference_integrity.sql`, with preflight rejection of missing or cross-company references, replacement of the old single-column FKs and seven composite FKs. Registered it as Operational migration 29.
- Five direct-to-direct references remain explicitly under review: `users.role` (global system-role exception), leave-encashment/payslip, payroll-publication-delivery/payslip, FnF/payslip and expense-claim/payslip. The latter four have potentially transitive employee/payroll-run company guarantees, but those must be confirmed against actual FK catalog and write paths. Do not flatten or remove their composite column mappings.
- Added `backend/test/tenant-ownership-path-contract.test.js` to protect full relation inventory parity, scalar candidate coverage, inherited paths, logical-parent gating, the seven composite FK declarations, policy-matrix completeness and runtime identity security contracts. The test file was added/updated but **not executed** under the current no-test/no-build instruction.
- Source-only limitation: Prisma declarations and migration source do not prove the deployed PostgreSQL catalog, constraint validation/actions, existing data compatibility, effective role privileges, or application/worker isolation. The shared-schema runtime-role provisioning and RLS enforcement lifecycle still need exact end-to-end source/runtime proof. No Operational RLS policy migration was generated or enabled.
- No tests/builds/Prisma commands/CI, database connection, migration execution, role/grant operation, production/customer database access or infrastructure action was performed. GAP-0002 remains **OPEN / P0**; PR #35 remains draft/open/unmerged.


- **Batch 246 addendum — shared runtime role gate:** `tenantStorageResolver.js` requires a ready tenant runtime login for managed cloud routing, while the inspected `tenantRuntimeRoleProvisioner.js` claims only `storage_tier='dedicated_schema'` and grants all tables in that schema. A shared-schema Free/Trial role lifecycle is therefore not evidenced in the inspected path. The existing resolver fails closed when credentials are not ready; this behavior is preserved. Do not reuse the dedicated-schema grant-all provisioner for the shared `public` schema. A separate RLS-bound shared role lifecycle remains a P0 completion blocker; a static regression contract was added, not executed.

### Batch 247 — GAP-0002 scalar-reference source trace and direct payslip-link reconciliation (2027-01-02)

- Added a source-trace ledger for 22 scalar-reference groups drawn from the 69 identifier-like fields across 47 models. The reviewed groups distinguish:
  - same-company scalar parent candidates (departments.head_id, compliance_files.filing_id, candidate_onboarding_invites.created_by, audit_logs.user_id);
  - JSON actor/audience collections (interviews.interviewer_ids, interview_feedback.interviewer_id, announcements.audience_ids, surveys.audience_ids);
  - polymorphic audit/shared-record identifiers (audit_logs.record_id, sync_conflict_logs.record_id);
  - cross-database/provider identifiers (employees.central_kyc_id, notification provider IDs, backup provider IDs); and
  - dormant logical-parent references (temp_auth_tokens.user_id, compoff_records.employee_id); and
  - authenticated workflow actor scalars in photo consent, attendance regularization, leave approval/policy versioning, payroll processing, employee exit/FnF and recruitment approval.
- The trace records the source contract and required next control for each group. A service-side same-company check or manifest entry is not treated as a database FK; JSON arrays and polymorphic IDs are not assigned naive FKs; dormant records remain gated. All unlisted scalar candidates remain UNVERIFIED_NEEDS_WRITER_AND_DOMAIN_TRACE.
- Reconciled the four payslip-related items from Batch 246's direct-to-direct review against current schema and migration source:
  - leave_encashments.payslip_id is paired with employee_id and references payslips(id, employee_id);
  - fnf_settlements.payslip_id is paired with employee_id and references payslips(id, employee_id);
  - expense_claims.payslip_id is paired with employee_id and references payslips(id, employee_id); and
  - payroll_publication_deliveries binds (company_id, payroll_run_id) to the same-company Payroll Run and (payroll_run_id, payslip_id) to the Payslip from that exact run.
- These composite mappings are retained in their exact ordered column pairs. They are source-level guarantees only until the deployed PostgreSQL catalog, constraint validation and migration execution are verified. The three employee-mediated links and delivery ledger do not need duplicate single-column constraints.
- users.role is now the sole remaining item in this direct-to-direct review. The application role catalogue/assignment boundary permits company-owned roles and explicitly global system roles (company_id IS NULL AND is_system = true), but the Prisma relation is still users.role_id -> roles.id only. A naive composite FK would reject legitimate global roles. A database design must enforce both membership and role-scope changes transactionally; this remains unresolved.
- Added regression contracts for the 22 scalar source-trace groups, retained unresolved candidates and exact composite payslip column mappings. Tests were authored but NOT executed. No tests/builds/Prisma commands/manual CI were run.
- Shared-schema Free/Trial runtime-role provisioning remains unevidenced. No shared-schema runtime role, Operational RLS policies, grants, database roles or migrations were created or activated in this batch. policy_generation_allowed=false; Operational RLS remains NOT_ENABLED.
- No database connection, migration execution, production/customer DB access, role/grant operation, deployment or infrastructure change was performed. GAP-0002 remains OPEN / P0; PR #35 remains draft/open/unmerged.

### Batch 248 — GAP-0002 scalar-reference expansion and asset actor tenant guards (2027-01-02)

- Expanded the source-trace ledger from 22 to **51 reviewed groups**, covering all **69 unique scalar identifier-like fields** across 47 models. Each candidate now has one source/domain disposition; this is source classification, not deployed-catalog certification. Newly classified source paths include Training trainer/department references, nomination actors, attendance attribution, feedback/certificate employee IDs, asset branch and allocation references, performance approver/self-submitter identifiers, and Recruitment actor fields.
- Corrected important identifier semantics rather than treating every `_by` field as a user FK: `appraisals.submitted_by` is populated with the same employee ID as `appraisals.employee_id`; `training_attendance.marked_by` is not populated by the mounted attendance writer; and `asset_allocations.deduction_fnf_settlement_id` has no active writer/reader in the inspected service path.
- Added active same-company user validation to Asset allocation/FnF recovery actors, Employee Lifecycle probation/transfer/exit/FnF/checklist actors, payroll bonus creators, Shift Swap create/respond/decision actors, Notification read-receipt users, Employee Onboarding draft creators (creator row held `FOR SHARE` in the insert transaction), and Expense claim approvers for both approve/reject. Expense and Asset controllers supply authenticated `req.user.id` values.
- Added focused source tests for foreign/same-company Asset actors, foreign FnF reviewer/requester, foreign Expense approver, and expanded master source-contract assertions for all new actor guards and 69 scalar dispositions. Updated PostgreSQL onboarding-draft and Expense integration fixtures to create and use real same-company creator/approver users. Tests were authored/updated but **not executed** under the current instruction.
- The source review classified `otp_store.tenant_id` as a Central tenant UUID (not an Operational FK), `appraisals.submitted_by` as an employee ID equal to `employee_id`, and `training_attendance.marked_by`, `asset_allocations.deduction_fnf_settlement_id`, `leave_encashments.approved_by`, `compliance_filings.filed_by`, `temp_exports.created_by`, Comp-Off actor metadata and survey models as dormant/unwritten in the inspected paths. `job_postings.external_ids` is an opaque external identifier. Recruitment requisition organization references are validated; Performance, Training, Asset and Automation employee/actor references have corresponding company-scoped service or worker checks. The 69 fields are now classified exactly once; deployed FK catalog proof remains outstanding.
- `users.role` remains the single direct-to-direct relationship exception: service assignment locks and validates a company-owned role or an explicitly global system role and locks the target user in the same transaction, but the database still has only `users.role_id -> roles.id`. Database enforcement must preserve legitimate global roles and protect role-scope changes; no unsafe composite FK was added.
- Shared-schema Free/Trial runtime-role provisioning and complete Operational RLS remain unimplemented. No policy generation, RLS enablement, database role/grant operation, migration execution or production/customer DB access occurred. `policy_generation_allowed=false`; RLS remains `NOT_ENABLED`.
- No tests, builds, Prisma commands or CI were run. GAP-0002 remains **OPEN / P0**; PR #35 remains Draft/Open/Unmerged.


### Batch 249 — GAP-0002 role-scope writer trace (2027-01-02)

- Re-traced the remaining `users.role` direct-to-direct exception across the current Prisma schema, role service, employee account-creation path and development seed. The schema has a nullable `roles.company_id` and the only declared relation is `users.role_id → roles.id`; it does not encode the company/global-role exception.
- Confirmed the active role-assignment service takes a transaction-scoped row lock on an eligible role (same-company role or explicitly global system role), locks the destination user under the authenticated company, then updates only that company-owned user. The role service also scopes role edits/removal to company-owned non-system roles and serializes those operations with assignment.
- Confirmed employee account creation resolves the role within the current company before creating the user. The development seed upserts its role templates with the tenant's company ID; it is explicitly development-only. These writer checks reduce application-path exposure but do not protect direct SQL, unreviewed workers, or a future writer that bypasses the service.
- Did not add a naive composite FK or speculative trigger. A valid database guard must allow `roles.company_id IS NULL AND roles.is_system = true`, reject every other cross-company role assignment, and remain correct when role ownership/system/deletion state changes. Trigger visibility and privileged execution must be designed against the eventual RLS policy model; otherwise a trigger can either reject legitimate global roles or silently miss cross-tenant memberships.
- Inventory status is updated to `WRITER_TRACE_COMPLETE__APPLICATION_GUARDS_PRESENT__DATABASE_COMPANY_BINDING_UNRESOLVED`. This is not catalog verification. The shared-schema runtime-role lifecycle is still absent from the inspected dedicated-schema-only provisioner; do not reuse its grant-all behavior for `public`.
- No tests/builds/Prisma/CI were run. No SQL migration was added or executed, no database role/grant was provisioned, no RLS policy was generated/enabled, and no production/customer database or infrastructure was touched. `policy_generation_allowed=false`; Operational RLS remains `NOT_ENABLED`; GAP-0002 remains **OPEN / P0**.


### Batch 250 — GAP-0002 shared-schema runtime-role gate hardening (2027-01-02)

- Rechecked the complete managed-cloud storage resolver and runtime-role provisioner boundary. The resolver requires `runtime_role_status=ready`, an encrypted runtime connection URL, a recorded PostgreSQL role name, and an exact URL-username/recorded-role match before routing. This same gate applies to Free/Trial shared `public` tenants; a shared storage descriptor alone does not authorize a database connection.
- Added a focused resolver regression contract for shared-schema tenants: Free/shared/public routing must reject pending runtime-role status, missing encrypted runtime credentials, and a credential username that does not match the recorded role. The test was authored but **not executed**.
- Reconfirmed that the only current provisioning entry point claims `db_mode='cloud'` and `storage_tier='dedicated_schema'`. It provisions a role scoped to that tenant schema and grants all tables/sequences in that schema. The provisioner explicitly excludes shared-schema roles. Widening this claim or reusing its grant-all behavior for `public` would create a cross-company privilege boundary failure.
- Rechecked protected identity binding: the role map is resolved from PostgreSQL `session_user`; binding uses a deterministic role identity and only reactivates an existing mapping when both Central tenant UUID and Operational company UUID match. It does not rewrite either mapping identity on conflict. The runtime role is not granted direct access to the mapping table.
- Expanded the static source-contract test to protect the dedicated-schema-only claim, its schema-wide grant boundary, immutable tenant/company mapping behavior, and `session_user` identity lookup. Tests remain authored only and were not run.
- Expanded `backend/db-migrations/operational/tenant-ownership-inventory.json` with Batch 250 evidence and the explicit shared-role activation prerequisites: complete 91-model policy semantics, catalog/FK verification, ENABLE+FORCE RLS for all tenant-visible tables, non-owner/no-BYPASSRLS least-privilege login, no memberships/object ownership/cross-schema grants, verified HTTP/worker/pool/raw-SQL identity propagation, and adversarial two-company PostgreSQL proof.
- **No shared-schema provisioner was implemented or activated.** Policy semantics and deployed catalog state are not yet sufficiently proven to grant any tenant role access to shared `public`. No RLS policies/migration, role/grants, DB connection, migration execution, production/customer DB access or infrastructure changes occurred.
- `policy_generation_allowed=false`; Operational RLS remains `NOT_ENABLED`; GAP-0002 remains **OPEN / P0**. No tests/builds/Prisma/CI were run.

### Batch 251 — GAP-0002 complete 91-model policy-design disposition recheck (2027-01-02)

- Reconciled the explicit policy-design matrix against the current Operational Prisma schema. It contains exactly 91 unique model entries and matches the 91 declared Prisma models. Scope counts: 1 tenant root, 52 direct company-scoped, 1 direct company-scoped with the global-role exception, 30 inherited, 2 logical-parent, 3 global-reference candidates and 2 retained-shared/platform-only.
- Rechecked the two logical-parent tables. `temp_auth_tokens.user_id` derives ownership from `users.company_id`, but the table has no Prisma relation, no verified PostgreSQL FK and no active Operational auth consumer in the current model manifest. `compoff_records.employee_id` derives ownership from `employees.company_id`, but has no Prisma relation/verified FK and no mounted Comp-Off route/service in the current model manifest; current overtime comp-off accrual writes company-owned `leave_balances` instead. Both remain denied to tenant runtime pending catalog and lifecycle proof. No speculative FK or company column was added.
- Rechecked global-reference candidates. The mounted Compliance routes expose GET-only PT slab and LWF rule lookups; the inspected service methods perform state-filtered/ordered reads. These remain blocked from tenant-runtime SELECT until their global statutory-reference/read-only domain disposition is confirmed; tenant writes remain denied. `portal_urls` has no active backend module consumer recorded in the current model manifest; its automation references are blueprint-only in the inspected evidence, so tenant SELECT and writes remain denied.
- `sync_conflict_logs` and `system_logs` remain platform-only/retained-shared: no active Operational model consumer is recorded, and neither has a tenant/company ownership key. Tenant-runtime SELECT and writes remain denied.
- Preserved the `roles` global-system-role exception. Company-owned roles remain tenant scoped; global system-role rows are only a read-only candidate. The `users.role_id` database invariant remains unresolved because a naive composite FK would reject legitimate global roles. Application writer guards do not establish a database invariant.
- Added Batch 251 evidence to `backend/db-migrations/operational/tenant-ownership-inventory.json` and expanded `backend/test/tenant-ownership-path-contract.test.js` to assert exact 91-model/schema parity, all seven scope counts, blocked logical/global scopes, platform-only exclusions and the unresolved global-role exception.
- These are source and static-contract changes only. No deployed PostgreSQL catalog/FK proof, RLS policy, role/grant, migration execution, database connection or production action was performed. Tests were authored but not run; no build, Prisma or CI was run.
- `policy_generation_allowed=false`; Operational RLS remains `NOT_ENABLED`; GAP-0002 remains **OPEN / P0**.

### Batch 252 — GAP-0002 database guard contract for the global system-role exception (2027-01-02)

- Rechecked the current `users` and `roles` Prisma models. `users.company_id` and `users.role_id` are both required, but the declared role relation is only `role_id → roles.id`. `roles.company_id` is nullable and `is_system` defaults false; this nullable company scope is intentional for approved global system roles.
- Reconciled active source writers:
  - `roles.service.assignRole` locks a destination role only when it is company-owned by the target company or is explicitly global with `company_id IS NULL AND is_system = true`; it locks the target user under the same company and updates `role_id` in one transaction.
  - Employee login creation selects a company-owned, non-deleted system Employee/Staff role and creates the user with that role.
  - The development seed creates company-owned role templates; its role upsert updates permissions only, and the admin-user upsert updates password only.
  - The application source guards do not cover direct SQL, external DB clients or future unreviewed writers. No active additional application role_id writer was evidenced in the source paths searched.
- Specified the required database invariant in the inventory: a user may reference only a role owned by the same company, or a global role whose company_id is NULL and is_system is true. New assignments must reject missing/deleted/foreign/non-system-global roles. Role scope/system/deletion changes must be rejected if they invalidate existing user assignments. Assignment and role-scope mutation must serialize against concurrent direct SQL.
- Documented why a naive composite FK is unsafe: global system roles have NULL company_id, and PostgreSQL composite FK NULL semantics can bypass a simple company-pair check unless a separate invariant is enforced. A NOT NULL roles.company_id change would also violate the approved global-role exception.
- **No trigger migration was created.** The trigger needs a privileged execution model that can safely inspect all existing user assignments even after ENABLE/FORCE RLS. The actual migration/function owner, BYPASSRLS/row-security behavior, table ownership, catalog state and effective privileges have not been verified. Guessing these could create a bypass or a false sense of database enforcement.
- Added a static regression contract for the current Prisma relation, application writer predicates, employee login creation, seed behavior and the required future DB guard. Tests were authored but not run.
- No database connection, catalog inspection, migration execution, RLS policy, role/grant, build, Prisma or CI action occurred. No production/customer infrastructure was touched.
- `policy_generation_allowed=false`; Operational RLS remains `NOT_ENABLED`; GAP-0002 remains **OPEN / P0**.


### Batch 253 — GAP-0002 concrete runtime-role privilege correction (2027-01-02)

- Implemented a concrete least-privilege correction in `backend/shared/utils/tenantRuntimeRoleProvisioner.js`: both the existing-role preflight and the post-provision verification now reject runtime roles with `CREATE` on the PostgreSQL `public` schema or `CREATE` on the current database. These capabilities are unnecessary for tenant DML and could let a tenant role create objects outside its dedicated schema or create additional schemas.
- The same preflight/postcheck now explicitly verifies `NOINHERIT` and `LOGIN`, alongside the existing superuser, database/role creation, replication, BYPASSRLS, membership, object ownership, target-schema CREATE and cross-schema object-access checks.
- Added a static regression contract in `backend/test/tenant-ownership-path-contract.test.js` covering the public/database CREATE checks and NOINHERIT/LOGIN verification. The test is authored only and was not run.
- Recorded the correction and its exact scope in `backend/db-migrations/operational/tenant-ownership-inventory.json`. No migration is required for this provisioner-side guard; no database role was inspected or changed.
- This is a completed code correction for the existing dedicated-schema role lifecycle. It does **not** provision shared-schema roles, enable Operational RLS or resolve the privileged `users.role` database trigger owner. Those remain genuine security blockers; no speculative trigger or public-schema grant was added.
- No tests/builds/Prisma/CI, database connection/catalog inspection, migration execution, production/customer DB access or infrastructure changes occurred. GAP-0002 remains **OPEN / P0** until shared-schema RLS and the remaining database-enforced isolation evidence are completed.


### Batch 254 — GAP-0002 centralized runtime-role privilege contract (2027-01-02)

- Refactored the dedicated-schema runtime-role provisioner to use one fail-closed `hasUnsafeRuntimeRolePrivileges(role)` predicate for both existing-role preflight and post-provision verification. This prevents the two security gates from drifting as privilege checks evolve.
- The shared predicate rejects absent role state, SUPERUSER, CREATEDB, CREATEROLE, REPLICATION, BYPASSRLS, INHERIT, NOLOGIN, any role membership, owned objects, CREATE on the target tenant schema, CREATE on `public`, CREATE on the database, and any detected table/sequence access outside the tenant schema. Post-provision verification separately requires target-schema USAGE.
- Added unit coverage in `backend/test/tenant-runtime-role-provisioner.test.js` for the safe least-privilege login shape, every prohibited flag/privilege class and missing role state. Updated `backend/test/tenant-ownership-path-contract.test.js` to assert the same predicate is used at both gates. Tests were authored but not run.
- Updated the ownership inventory with Batch 254 implementation and test status. No migration is needed for this application-side predicate refactor.
- This closes a concrete maintainability/security-contract gap in the existing dedicated-schema provisioner. It does not implement shared-schema provisioning or RLS, and it does not claim to resolve the privileged `users.role` trigger-owner issue. Those remain explicit blockers rather than reasons to grant unsafe privileges.
- No tests/builds/Prisma/CI, database connection/catalog inspection, migration execution, role/grant change, production/customer DB access or infrastructure changes occurred. GAP-0002 remains **OPEN / P0**.
### Batch 255 — GAP-0002 deterministic runtime-role tenant binding (2027-01-02)

- Hardened managed-cloud tenant routing so the accepted PostgreSQL runtime role name is derived from the immutable Central tenant UUID using the same deterministic naming convention as the privileged provisioner.
- Previously, the resolver checked only that the decrypted URL username matched the Central row's runtime_role_name. A consistently misbound pair of Central role-name and encrypted URL could therefore pass that comparison even when the role name belonged to a different tenant UUID.
- The resolver now rejects a role-name/tenant-UUID mismatch with TENANT_RUNTIME_ROLE_TENANT_MISMATCH before decrypting or using the runtime credential. The existing URL-username-to-recorded-role comparison remains in place as a second identity check.
- Added regression coverage for a URL username and Central role-name that agree with each other but both belong to another tenant. Added a static source-contract assertion and recorded the correction in the Operational ownership inventory.
- Corrected the production tenant middleware to pass req/res into resolveTenantDB. This enables the existing bounded Prisma pool's active-request lease tracking in production; previously, an in-flight production client could remain marked idle and become eligible for eviction under pool pressure. Added a source-contract assertion for the production call and finish/close release hooks.
- Tests were authored but not run. No database connection/catalog inspection, migration, role/grant change, production/customer DB access, build, Prisma or CI action occurred.
- This is a concrete application-side tenant credential binding correction. GAP-0002 remains **OPEN / P0** because shared-schema RLS and its full database-enforced ownership prerequisites remain incomplete.

### Batch 256 — GAP-0002 external-schema CREATE privilege denial (2027-01-02)

- Extended `hasUnsafeRuntimeRolePrivileges(role)` to reject CREATE privilege on every non-target, non-system PostgreSQL schema, not only the target schema, `public`, and the current database.
- Both existing-role preflight and post-provision verification now query the same `external_schema_create` condition using `has_schema_privilege(role, schema_oid, 'CREATE')`. This closes the gap where a runtime role could retain CREATE on a custom platform/extension schema outside its assigned tenant schema.
- Added unit coverage for the new unsafe privilege flag and a source-contract assertion that the SQL query and centralized predicate remain wired together.
- Updated the Operational ownership inventory. Tests were authored but **not run** under the current instruction. No tests/builds/Prisma/CI, database connection/catalog inspection, migration execution, role/grant change, production/customer DB access or infrastructure action occurred.
- Scope is dedicated-schema runtime-role privilege hardening only. Shared-schema provisioning and Operational RLS remain blocked until the full policy, catalog/FK and runtime propagation prerequisites are complete. GAP-0002 remains **OPEN / P0**.


### Batch 257 — GAP-0002 external routine EXECUTE privilege denial (2027-01-02)

- Extended the centralized dedicated-schema runtime-role privilege predicate to reject executable routines outside the assigned tenant schema. Both the preflight and post-provision catalog queries inspect `pg_proc` joined to `pg_namespace`, excluding the assigned tenant schema and PostgreSQL system schemas, and reject any routine for which `has_function_privilege(role, routine.oid, 'EXECUTE')` is true.
- Added unit coverage for the new `external_routine_execute` unsafe flag and a source-contract assertion that both catalog query paths feed the same fail-closed predicate.
- Rationale: table/sequence ACL checks did not cover functions or procedures. An externally owned SECURITY DEFINER routine could expose operations beyond the tenant's dedicated schema even when table and sequence grants were clean.
- This is a provisioner-side source guard only. It does not remove PUBLIC routine grants or prove deployed ACLs; no role catalog was queried and no role/grant was changed. Shared-schema provisioning and Operational RLS remain blocked. The privileged `users.role` database invariant remains unresolved.
- Tests were authored but **not run**. No build, Prisma, CI, database connection, migration execution, production/customer DB access or infrastructure action occurred. `policy_generation_allowed=false`; Operational RLS remains `NOT_ENABLED`; GAP-0002 remains **OPEN / P0**.


### Batch 258 — GAP-0002 runtime identity cleanup row-version fencing (2027-01-02)

- Corrected a concurrency hazard in the existing dedicated-schema runtime-role lifecycle. A provisioning lease can expire while the earlier worker is still active; a newer worker may rebind the same deterministic role and persist fresh credentials before the older worker reaches its failure cleanup.
- Previously, cleanup deactivated the mapping using only role name, tenant UUID and company UUID. Those values are intentionally stable across retries, so stale cleanup could deactivate the newer worker's mapping.
- Runtime identity binding now returns the mapping row's PostgreSQL `xmin` transaction-version token. The provisioning worker retains that exact token and supplies it to cleanup. Deactivation now requires the exact `xmin::text` value in addition to the role/tenant/company tuple; if a newer bind has changed the row version, stale cleanup affects zero rows. Deactivation fails closed when the version token is missing.
- Added unit coverage for version propagation, stale-version no-op behavior and missing-token rejection; added a source-contract assertion for production bind-to-cleanup propagation. Tests were authored but **not run**.
- No schema migration is required. No database connection/catalog inspection, migration execution, role/grant change, production/customer DB access, build, Prisma or CI action occurred. Operational RLS remains `NOT_ENABLED`, `policy_generation_allowed=false`, and GAP-0002 remains **OPEN / P0**.


## GAP-0002 — Batch 259: runtime identity mapping transactional lifecycle

- Scope completed at source-review/regression-contract level: the existing dedicated-schema mapping bind/deactivate path was traced across input validation, transaction boundaries, role-scoped advisory serialization, row locking, tenant/company collision rejection, upsert row-version return, rollback, and exact-version cleanup fencing.
- Added regression cases for fresh mapping activation and version return, cross-tenant role collision with rollback/no INSERT, mapping-write failure rollback, and missing provisioning-client rejection. Added a source-contract test tying the transactional and row-version guarantees to the implementation.
- No production/customer database, PostgreSQL catalog, role/grant, migration, build, Prisma or CI action was performed. Tests were authored but not run by owner instruction.
- This batch closes only the source/test-contract review of the mapping transaction lifecycle; it does not certify live PostgreSQL behavior, actual runtime privileges, RLS activation, or shared-schema runtime-role provisioning. GAP-0002 remains OPEN / P0.


## GAP-0002 — Batch 260: protected runtime identity SQL-object contract

- Reviewed the existing Operational migration and its manifest entry as one SQL-object boundary: mapping-table keys/check/index, deliberate absence of a fixed-schema company FK, session_user-based active mapping lookup, SECURITY DEFINER attributes and fixed search path, and PUBLIC table/function/schema grants.
- Added regression assertions for the SQL DDL/function/grant contract and manifest ordering. Documented the remaining deployment dependency: actual SECURITY DEFINER function owner, role memberships, effective ACLs and catalog state must be verified in disposable PostgreSQL before Operational RLS can be enabled.
- No migration SQL was changed or executed. No production/customer database, role/grant, build, Prisma or CI action was performed. Tests were authored but not run under owner instruction.
- Batch 260 completes source-level review of this SQL-object contract only; live catalog/owner/ACL proof and Operational RLS remain outstanding. GAP-0002 remains OPEN / P0.


### GAP-0002 — Batch 261: Operational tenant RLS policy source set (2027-01-02)
- Added `backend/db-migrations/operational/20270101140000_operational_tenant_rls_policies.sql` as a complete source-level policy set. It is deliberately **not registered** in the release manifest yet.
- The migration covers all 91 Operational Prisma models and applies both `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` to every table.
- Policy coverage: company-root predicate for `companies`; mapped `company_id` predicates for direct company-scoped tables; all-parent-path predicates for 30 inherited tables; explicit parent predicates for `temp_auth_tokens` and `compoff_records`; read-only global-system-role exception; explicit deny policies for three unresolved global-reference candidates and two retained platform-only log tables.
- The migration preflights all 91 expected tables and the protected `hrms_security.current_runtime_company_id()` function before policy DDL. No application-supplied GUC is trusted; tenant identity remains derived from protected `session_user` mapping. It is held out of the release manifest because shared tenants still use a generic DB login; applying FORCE RLS before per-tenant login roles exist would deny all shared-tenant requests.
- Added `backend/test/operational-rls-policy-migration.test.js` for source-level coverage of manifest order, all-model RLS/FORCE coverage, direct and inherited predicates, logical-parent predicates, role exception and default-deny dispositions. Tests were authored but not run, per owner instruction.
- **Not certified or enabled:** no migration was executed and no PostgreSQL catalog was queried. `rls_status` remains `NOT_ENABLED`; policy execution and manifest registration remain gated. Disposable PostgreSQL catalog/ACL checks, actual SECURITY DEFINER owner and runtime role verification, shared-schema runtime-role lifecycle, adversarial two-company tests, and the separate `users.role` database guard remain outstanding. No production/customer DB or infrastructure was changed.


### GAP-0002 — Batch 262: Shared runtime identity lifecycle, role guard and RLS postflight (2027-01-02)
- Extended `backend/shared/utils/tenantRuntimeRoleProvisioner.js` to provision managed-cloud tenants in both `shared/public` and `dedicated_schema` allocations. Both use deterministic per-tenant login names and the protected `session_user` → tenant/company mapping.
- Shared runtime roles receive DML only on the exact 91 inventoried Operational Prisma tables and USAGE/SELECT/UPDATE only on sequences owned by those tables. Shared default privileges and Operational migration-ledger/SQL-only object grants are withheld. Dedicated-schema role grants remain schema-local.
- Fixed the external-routine privilege preflight to allow only the protected `hrms_security.current_runtime_company_id()` function while still rejecting other external routine execution.
- Integrated managed-cloud tenant registration: storage is marked ready while the tenant remains inactive, runtime login/mapping/encrypted Central credential are provisioned, and only then can the tenant and Central admin index be activated. Failed role provisioning leaves the tenant inactive and its runtime-role state retryable.
- Added `backend/scripts/provision-tenant-runtime-roles.js`: dry-run by default; `--apply` additionally requires `TENANT_RUNTIME_ROLE_PROVISIONING_ENABLED=true`. It pre-stages existing shared/dedicated managed tenants and reports any active managed tenant still missing a ready runtime role. The script was not run.
- Completed the `users.role` database guard source: preflight rejects cross-company/missing assignments; serialized SECURITY INVOKER triggers validate user assignments and role classification. Company-owned seeded system roles (including Super Admin/Employee) remain valid; global roles require `company_id IS NULL` and `is_system=true`.
- Added an atomic SQL postflight to the RLS migration verifying ENABLE + FORCE and at least one policy for all 91 tables, both role-guard triggers, and SECURITY DEFINER/non-runtime ownership of the protected company lookup function.
- Added/updated source regression contracts for shared grants, provisioning order, pre-stage gating, role-scope enforcement and RLS catalog postflight. Tests remain authored but not run.
- **Still not activated/certified:** the RLS migration remains outside the release manifest. Existing active tenants have not been pre-staged; no PostgreSQL catalog/ACL/ownership/BYPASSRLS proof or adversarial two-company integration has been run. Background workers/non-HTTP database consumers and password-rotation rollback still need explicit verification. `rls_status` remains `NOT_ENABLED`, `policy_generation_allowed=false`, and GAP-0002 remains OPEN/P0. No production/customer DB, migration, grant, deployment or PR merge was performed.


- Batch 262 follow-up: runtime-role provisioning is now wired into new managed-cloud tenant registration before activation; legacy `not_configured` tenants are included in the dry-run/apply pre-stage. Rotation/finalization failure cleanup captures and fences the exact prior active identity mapping version before changing a role password. The internal SECURITY INVOKER role-guard trigger function has PUBLIC EXECUTE revoked. These remain source-only corrections; concurrency, lost-commit and live PostgreSQL behavior are unverified.

- Runtime-role privilege postchecks additionally reject executable SECURITY DEFINER routines in the target tenant schema; only the exact protected company lookup helper is allowlisted outside the tenant schema. Shared grant helper validates role-name/storage-tier inputs before emitting explicit table/sequence grants.
