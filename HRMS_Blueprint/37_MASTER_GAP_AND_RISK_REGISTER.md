# HRMS — Master Gap and Risk Register

> Governed by `35_MASTER_PROJECT_EXECUTION_AND_CONTINUITY_PLAN.md`.  
> Initial register created 2026-11-27. This is a controlled findings ledger; entries require fresh evidence before being marked current or closed.

## Status and severity
- Severity: P0 Critical, P1 Core product, P2 Product completeness, P3 Optimization.
- Status: Open, In Analysis, Planned, Plan Verification, In Progress, Fixed — Awaiting Verification, Verified Closed, Blocked, Accepted Risk, Superseded.
- A commit or code change alone does not close a finding. Closure requires the acceptance test and evidence.

## Finding template
| Field | Required content |
|---|---|
| Finding ID | Stable ID, e.g. GAP-0001 |
| Date / cycle | Discovery date and cycle number |
| Stream / module | A–F and exact module |
| Severity / status | Controlled values above |
| Finding | Clear, reproducible problem |
| Evidence | Current source path, test, schema, CI run and commit SHA |
| Impact | Customer, data, security, compliance or operational impact |
| Root cause | Confirmed cause or explicitly Unknown |
| Recommendation | Proposed fix |
| Dependencies | Task IDs, decisions, infrastructure or owner approval |
| Acceptance criteria | Objective verification conditions |
| Verification evidence | Tests, environment, CI IDs and resulting SHA |
| Disposition | Closed/blocked/deferred reason and date |

## Initial known items — revalidate during Cycle 01

These are inherited from prior source-audit notes and must be rechecked against current branch source. They are **not** a claim that every item remains unchanged at the time of the next audit.

| ID | Stream | Known area to revalidate | Initial severity | Initial status | Required audit focus |
|---|---|---|---|---|---|
| GAP-0001 | D | Central tenant UUID vs operational company UUID separation | P0 | Open — Revalidate | JWT/context contract, company switching, all consumers |
| GAP-0002 | D | Shared public-schema tenant/company isolation | P0 | Open — Revalidate | Full table inventory, RLS policies, DB role, CRUD cross-tenant tests |
| GAP-0003 | D | Canonical PostgreSQL tenant migration baseline | P0 | Open — Revalidate | Existing MSSQL migration history, clean baseline and safe provisioning |
| GAP-0004 | C/D | Free/Trial shared vs Paid UUID-schema lifecycle routing | P0 | Open — Revalidate | Signup, resolver, provisioning, auth and upgrade/promotion paths |
| GAP-0005 | C | Provisioning retry/recovery and idempotency | P1 | Open — Revalidate | Lease ownership, retry, compensation and admin recovery |
| GAP-0006 | F | Backup restore verification and shared-tenant backup | P0 | Open — Revalidate | Actual restore drill, ownership, retention and deletion gate |
| GAP-0007 | A | Core HR workflow integration/E2E | P1 | Open — Revalidate | Employee → Attendance → Leave → Payroll → Compliance |
| GAP-0008 | C | Payment webhook idempotency/reconciliation | P1 | Open — Revalidate | Razorpay event ledger, replay, amount/tenant binding and activation |
| GAP-0009 | B | Full RBAC and self-service ownership audit | P1 | Open — Revalidate | Every route/service, object-level access and sensitive fields |
| GAP-0010 | F | Complete CSV and relational XLSX pipeline | P2 | Open — Revalidate | Preview, validation, transaction, audit and roundtrip tests |
| GAP-0011 | F | MinIO/ClamAV staging validation | P1 | Open — Revalidate | Fail-closed storage/scanner integration and download authorization |
| GAP-0012 | E | Full frontend/browser E2E and responsive audit | P1 | Open — Revalidate | All routes, forms, permissions, errors, accessibility and mobile widths |
| GAP-0013 | C/F | Staging/deployment/monitoring readiness | P1 | Open — Revalidate | Env validation, health, alerts, rollback and runbooks |
| GAP-0014 | B | Module-level functionality gaps outside core HR | P1 | Open — Revalidate | Recruitment, performance, training, assets, expenses, reports, docs |
| GAP-0015 | E | Tenant-domain HR frontend uses legacy /hr API endpoints not mounted by current backend | P1 | Open | HRDashboard, HREmployees, HRAttendance, HRLeaves, HRPayroll versus server.js route mounts |
| GAP-0016 | E | Tenant HR sidebar links and active App route paths are inconsistent | P1 | Open | /leave vs /leaves and visible links without tenant route declarations |
| GAP-0017 | E | ESS nested absolute child routes do not begin with /ess | P1 | Open — Runtime Verify | App.jsx ESS route tree; reproduce with React Router v6 build/runtime test |
| GAP-0018 | A | Attendance approval endpoints lack explicit permission checks; reject mutation omits company scope | P1 | Open | attendance.routes.js, attendance.controller.js and attendance.service.js approval/rejection paths |
| GAP-0019 | F | CI has frontend build but lacks browser E2E and does not execute optional DB integration tests | P1 | Open | frontend-build.yml exists; add browser E2E and DB jobs that prove tests ran rather than skipped |
| GAP-0020 | B/F | Company WebSocket broadcast ignores companyId and sends to every connected socket | P0 | Open | notifications.service.js pushToCompany and server.js socket registration; cross-company disclosure risk |
| GAP-0021 | C/F | Subscription route registers paymentController.handleWebhook, which is not exported | P0 | Open — Boot Verify | subscription.routes.js + payment.controller.js exports; backend startup smoke test required |
| GAP-0022 | A | Leave application list returns company-wide records without leave.view permission | P1 | Fixed — Awaiting CI/E2E verification | Current leave.routes.js GET / applies leave.view; leave-company-scope.test.js asserts the route gate. Phase 42 source audit; full authenticated E2E pending |
| GAP-0023 | A | Leave balances controller omits req.db and accepts arbitrary employeeId query | P1 | Fixed — Awaiting CI/E2E verification | Current controller passes req.db; self-service identity is authenticated, HR override is role-gated and service validates company ownership; Phase 42 tests inspected |
| GAP-0024 | B | Recruitment interview and offer operations now enforce company-scoped candidate/interview/offer ownership; feedback requires active same-company assigned interviewer and filters foreign-company feedback authors; routes use action permissions | P1 | Fixed at source; CI Verified at `84f3e857` | Phase 146; `recruitment-ownership.test.js` covers foreign IDs, assigned interviewer, controller context and feedback filtering; Backend Tests 814/814, Frontend Build and Tenant Migration Integration passed; authenticated API E2E remains |
| GAP-0025 | B | Performance cycle close and goal approval now validate company-owned cycle/employee/approver and use conditional company-scoped writes; appraisal finalization remains company/cycle/employee scoped | P1 | Fixed at source; Backend CI Verified at `c0f3554d` | Phase 147; `performance-tenant-ownership.test.js` covers foreign cycle close, foreign goal approval, foreign employee approval and finalization; Backend Tests 817/817, 0 failed, 0 skipped; authenticated API E2E remains |
| GAP-0026 | B | Training lifecycle ownership writes and child mutation atomicity | P1 | Source fixed; exact-head CI verified — authenticated API E2E / certificate lifecycle assessment pending | Phase 148 exact code/test head `815317a6e36665d69fe30ef02983928c699393c0`: Backend Tests 819/819, 0 failed/skipped; Frontend Build passed; Tenant Migration PostgreSQL Integration passed. Do not close until authenticated API evidence and certificate lifecycle disposition are complete. |
| GAP-0027 | B | Asset return now validates same-company active employee and atomically updates the active allocation plus company-owned asset state with concurrency guards | P1 | Fixed at source; CI Verified at `84f3e857` | Phase 145; `assets.service.js` transaction + conditional updateMany; foreign employee and rollback tests; Backend Tests 814/814, Frontend Build and Tenant Migration Integration passed; authenticated API E2E remains |
| GAP-0028 | F | Expenses receipt upload partially hardened: explicit `expenses.create`, 5 MiB limit, PDF/JPEG/PNG signature checks, fail-closed ClamAV call, company-scoped MinIO UUID keys, claim/item ownership checks and 5-minute signed reads | P1 | Open — Partial Mitigation; CI Verified at `d39ec080` | Phase 144; `expenses.routes.js`, `expenses.controller.js`, `expenses.service.js`, `expenseReceiptValidation.js`; tests 812/812; real MinIO/ClamAV runtime, browser E2E and orphan cleanup/retention remain unverified |
| GAP-0029 | A | Payroll payslip GET/update and bonus delete controller contract and ownership checks | P1 | Fixed — Awaiting E2E | Phase 28: req.db contract corrected; run/employee/bonus ownership scoped; regression tests pass CI; authenticated API E2E remains |
| GAP-0030 | D | Shared operational public schema has no demonstrated company/tenant RLS coverage | P0 | Open | Operational Prisma table inventory + SQL RLS policy scan + non-owner runtime role tests |
| GAP-0031 | F | RLS/auth/payroll/compliance PostgreSQL integration suites are not configured in standard backend CI | P1 | Open | Test README env requirements vs backend workflow; configure disposable DB roles/services and fail on required skips |
| GAP-0032 | E | Onboarding wizard calls missing progress/save/complete endpoints and mismatched payroll salary-components endpoint | P1 | Open | OnboardingWizard API calls vs platform/subscription/payroll mounted routes |
| GAP-0033 | E | Company document upload/review UI endpoints are absent despite Central metadata tables | P1 | Open | CompanyDocumentsStep/AdminDocuments/adminApi vs platform/admin mounted routes; secure file workflow absent |
| GAP-0034 | E | Notification settings frontend URL differs from mounted notification config route | P2 | Open | settingsApi/adminApi /settings/notifications vs server mount /config/notifications |
| GAP-0035 | F | PostgreSQL backup dumps are gzip-compressed but not application-layer encrypted before cloud upload | P1 | Open | backupService.js pg_dump/gzip → Google Drive/OneDrive upload; design key management and restore/decrypt tests |
| GAP-0036 | A | Employee bank/document update/delete service methods omit company ownership checks | P1 | Fixed — Awaiting E2E | Phase 28 validates parent employee company before child lookup/write; negative regression tests pass CI; authenticated API E2E remains |
| GAP-0037 | E/F | Employee photo reads have a partial private-read guard on PR #24; upload validates image signatures and uses fail-closed ClamAV scanning; local-disk storage remains and metadata stripping/consent-revocation controls are incomplete. Source paths show `backend/uploads` static root differs from repository-root `uploads/employees`; public reachability needs runtime verification | P1 | Open — Partial Mitigation; CI Verified at `1eb90d23` | Authenticated `GET /employees/:id/photo` requires `employees.view`, same-company active Employee and safe Employee-bound filename; upload signature + malware scan + read-time signature validation added; verify deployed symlink/mount topology; object-storage migration, metadata stripping and consent/revocation remain open; Backend Tests 806/806, Frontend Build and Tenant Migration Integration passed at exact code/test head `1eb90d23` |
| GAP-0038 | F | Relational XLSX schema/validator is not wired to actual workbook import/export; current employee pipeline is JSON bulk import + CSV | P2 | Open | No XLSX parser/writer or transactional reusable import/export route; add end-to-end roundtrip tests |
| GAP-0039 | F | Employee CSV export quotes fields but does not neutralize spreadsheet formula injection | P1 | Open | downloadExportCsv escapeCsv helper; formula-leading/control-character export tests |

| GAP-0040 | A | Attendance check-in controller passes companyId in the service's data argument position, so request geolocation/IP metadata is silently ignored | P2 | Open | Align controller/service signature and test request metadata propagation plus self-service ownership |

## Cycle 01 disposition
- Phase 1–11 source audit evidence is recorded in HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-1.md through CYCLE-01-SOURCE-AUDIT-PHASE-11.md.
- New source findings currently recorded: GAP-0015 through GAP-0040. All remain Open; GAP-0017 and GAP-0021 require runtime/boot reproduction. GAP-0020 is a source-confirmed unscoped WebSocket broadcast. GAP-0030 is a confirmed absence of operational HR-table RLS coverage in the inspected SQL migrations and test documentation.
- Existing inherited findings GAP-0001 through GAP-0014 remain open until each is revalidated and consolidated against current source.
- Full audit: In Progress. Remaining work includes finishing route → controller → service → model → tests tracing for every module, full operational table/FK and RLS matrix, runtime reproduction/boot verification of provisional findings, frontend route/browser/E2E tests, deployment and operations runbooks, and final evidence reconciliation.
- Duplicate/root-cause consolidation: Pending.
- Cycle 01 improvement plan: Not drafted.
- Independent plan verification: Pending.
- No application implementation may begin until the audit is complete and the plan passes independent verification.
- Do not close inherited findings until revalidated with current evidence.


## Cycle 01 Phase 12 exact-head revalidation — 2026-11-27

- Evidence: HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-12.md; inspected source SHA cd400a602eb255029c1daeeae1d35f0c7b7ee948.
- GAP-0020: revalidated source-confirmed P0 — WebSocket company broadcast ignores companyId and sends to every registered socket; server tickets carry userId only. Runtime Company A/B negative test pending.
- GAP-0021: revalidated source-confirmed P0 candidate — subscription router references paymentController.handleWebhook, which is not defined/exported; server directly requires this router. Isolated boot reproduction pending.
- GAP-0031: revalidated source-confirmed P1 — backend CI omits environment variables for RLS/auth/payroll/compliance PostgreSQL suites that auto-skip; migration CI runs only migration-inventory integration.
- GAP-0022, GAP-0029 and GAP-0040 were also rechecked against current route/controller/service source and remain open.
- Do not close any item based on source inspection alone where runtime/integration acceptance tests are required. Do not start implementation before full audit and independent plan verification.
- Exact-head GitHub Actions runs were not returned; two external Railway statuses were successful but are not test evidence.

## Cycle 01 Phase 13 — PostgreSQL migration baseline

- Evidence: HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-13.md.
- **GAP-0041 (P1):** operational Prisma schema targets PostgreSQL, while the documented legacy tenant migration directory has an MSSQL migration provider and SQL Server syntax. The repository migration README explicitly prohibits running that history against PostgreSQL and requires a reconciled PostgreSQL baseline. No live DB state was inspected in this phase.
- Tenant migration inventory remains intentionally inventory-only (`copyAllowed: false`); this is a safety gate, not a verified data-copy/cutover capability.
- GAP-0020 and GAP-0021 were re-fetched and remain open; runtime reproductions are still pending.
- No app code, test, DB, migration, deployment, payment or customer-data operation was performed. Do not start implementation before full audit and independent plan verification.


## Cycle 01 Phase 14 — tenant routing / customer DB security review

- Evidence: HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-14.md.
- **GAP-0042 (P1 security review):** `customerDatabaseConnectionsEnabled` is defined/exported, but the inspected tenant storage resolver does not enforce it directly before accepting `external_cloud` / `local` routing. The helper's own comment identifies customer-supplied hosts as an SSRF boundary requiring verified outbound network policy.
- Exploitability is NOT established: DB configuration write permissions, flag state, provisioning paths and deployment egress policy still require inspection. Do not describe this as a confirmed exploitable SSRF vulnerability.
- Source confirms auth tenant-context matching and transaction-scoped central RLS helper patterns; runtime tests remain unexecuted. GAP-0031 CI skip concern remains.
- Keep customer-managed DB modes disabled until application gate and outbound network controls are verified.


## Cycle 01 Phase 15 — customer database configuration paths (2026-11-28)

- Evidence: [CYCLE-01-SOURCE-AUDIT-PHASE-15.md](cycles/CYCLE-01-SOURCE-AUDIT-PHASE-15.md).
- **Correction to GAP-0042:** `platform.service.js` does enforce `customerDatabaseConnectionsEnabled()` during new tenant registration before customer-supplied PostgreSQL preflight. The storage resolver itself remains policy-agnostic, so every caller still needs an explicit gate.
- **GAP-0043 (P1):** active `POST /settings/db-config/test` accepts request-supplied DB connection details and connects with Prisma without the customer DB feature-flag check or visible destination allow/deny policy. Route is protected by auth + `settings.edit`, with built-in admin-role bypass. Potential SSRF/network reachability is not runtime-proven.
- **GAP-0044 (P1):** legacy `tenant_db_config` writes cloud URLs and local DB passwords without encryption; GET removes local password but returns `cloud_db_url` unredacted to callers with `settings.view` or built-in admin role.
- **GAP-0045 (P1/P2):** legacy Settings UI/API writes `tenant_db_config`, while active tenant routing reads the canonical `tenants` storage fields. The UI also advertises SQL Server/MySQL while current Prisma and storage policy are PostgreSQL-only. Treat as conflicting/stale configuration until retired or reconciled.
- Registration lifecycle has a 30-minute lease, atomic tenant seed, failed state/lease cleanup, and token/expiry-checked activation. A separate recovery worker was not verified.
- Deployment flag value and provider-level egress controls remain unknown; `backend/.env.example` does not document the flag and `railway.json` contains no egress policy evidence.
- No runtime tests, server boot, browser, DB, network, migration, payment or deployment action was performed. No app code changed; main untouched.
- Keep customer-managed DB connections disabled until every connection path and deployment egress controls are verified. Cycle 01 plan and independent verification remain pending.


## Cycle 01 Phase 16 — PostgreSQL integrity and RLS coverage (2026-11-28)

- Evidence: [CYCLE-01-SOURCE-AUDIT-PHASE-16.md](cycles/CYCLE-01-SOURCE-AUDIT-PHASE-16.md).
- **GAP-0046 (P1):** operational schema has multiple company-owned parent/child relations where FKs reference only parent id, not parent id + company_id. Examples include employees→branches/departments/designations, job_postings→job_requisitions, candidates→job_postings, employee_shifts→employees/shifts, leave_balances→employees/leave_types, employee_salaries→employees/salary_structures, performance child rows→employees/cycles, and expense claims/items→employees/claims. Several normal service writers validate parents, but schema constraints do not consistently enforce same-company relationships and selected read paths rely on those rows already being consistent. Phase 45 also found direct employee create/update methods accept department_id, designation_id and branch_id without explicit same-company parent validation; the bulk-import path resolves these from company-filtered maps, but direct API writes do not. Actual cross-company rows and deployed constraints were not inspected. See Phases 43 and 45 for employee-owned child and direct-reference reviews.
- **GAP-0047 (P1):** central RLS coverage is incomplete in reviewed migrations for tenant-specific legacy `backup_config` and `tenant_db_config`; `payment_webhook_events` and `billing_events` also lack policies in reviewed SQL and need explicit access classification. Live DB catalog not inspected.
- **GAP-0048 (P1):** `backend/prisma/central_schema.sql` bootstrap contains no RLS enable/force/policy statements. Fresh install applying only this bootstrap would not receive the separate RLS policy set.
- **GAP-0049 (P2):** static scan found 30 of 55 declared operational Prisma relations with FK columns lacking a declared index/unique index. Verify actual catalog and query plans; do not blindly add all.
- Operational Prisma schema: 82 models, 33 with direct company_id, 55 declared relations. Central schema: 17 models.
- Frozen decisions explicitly state tenant operational tables have no RLS and rely on company_id filtering; central RLS owner/superuser bypass remains a release validation requirement. Production connection role not verified.
- No database, tests, server, browser or production operation performed; no application code changed; main untouched.


## Cycle 01 Phase 17 — backup/restore, API mapping and deployment (2026-11-28)

- Evidence: [CYCLE-01-SOURCE-AUDIT-PHASE-17.md](cycles/CYCLE-01-SOURCE-AUDIT-PHASE-17.md).
- **GAP-0050 (P1):** backup scheduler is not started by the inspected server bootstrap; when invoked, it compares `backup_time` although Prisma/SQL define `schedule_time`. The `schedule` frequency field is also not evaluated. Automatic backups are not demonstrated to run.
- **GAP-0051 (P1):** Railway start command runs a Central SQL migration on each deploy; the script catches migration errors and does not exit non-zero, so server startup can continue after a failed migration.
- **GAP-0052 (P1):** tenant backup only supports ready dedicated storage. It does not cover Central DB or MinIO files; `include_files` is unused; no restore implementation/drill exists. Permanent deletion correctly remains blocked pending verified restore and approval.
- **GAP-0053 (P1, revalidates GAP-0035):** PostgreSQL dump is gzip-compressed but not application-layer encrypted before Google Drive/OneDrive upload. Encryption primitive is used for provider credentials, not the dump artifact.
- **GAP-0054 (P2, revalidates GAP-0034):** frontend calls `/settings/notifications`, while inspected backend mounts notification handlers under different prefixes; no matching mounted route was found.
- Backend CI, frontend build CI, and tenant migration integration workflow definitions were inspected. Current-HEAD workflow success was not verified.
- Wider all-module API route/payload/permission mapping remains incomplete. No app code, tests, server, DB, migration, backup, restore, deployment or payment operation was performed; main untouched.


## Cycle 01 Phase 18 — frontend/backend API contract mapping (2026-11-28)

- Evidence: [CYCLE-01-SOURCE-AUDIT-PHASE-18.md](cycles/CYCLE-01-SOURCE-AUDIT-PHASE-18.md).
- **GAP-0055 (P2):** frontend requests `GET /employees/:id/addresses`; backend only declares `GET /:id/addresses/:type`.
- **GAP-0056 (P1):** expense receipt frontend calls `/expenses/claims/upload-receipt` with multipart field `receipt`; backend declares `POST /expenses/upload` and accepts field `file`.
- **GAP-0057 (P1):** Partially addressed on PR #24: `frontend/src/services/employeeApi.js` now uses PUT to match backend `PUT /:id/photo`; `backend/test/employee-photo-route-contract.test.js` guards the method, route and multipart field. Exact PR head `f3768e8985337b2f07aa446871ea9e847815d50a`, Backend Tests run `50037983171` (#3916): 801 passed, 0 failed, 0 skipped. Authenticated multipart API E2E and invalid-image/permission/foreign-employee/persistence cases remain pending. Public photo delivery, content validation, malware scanning and consent remain GAP-0037.
- Core route prefixes and reviewed endpoint paths for auth, attendance, leave, payroll, compliance, dashboard, recruitment, performance, training, assets, settings and reports were compared. This is static path matching only; payload/response, permissions, object ownership and browser behavior remain unverified.
- GAP-0034/GAP-0054 notification settings mismatch revalidated. No app code, tests, browser, DB or deployment action performed; main untouched.


## Cycle 01 Phase 19 — onboarding, billing and platform API contracts (2026-11-28)

- Evidence: [CYCLE-01-SOURCE-AUDIT-PHASE-19.md](cycles/CYCLE-01-SOURCE-AUDIT-PHASE-19.md).
- **GAP-0058 (P1):** tenant Billing page sends `planId/period` while backend subscription order requires `planSlug/selectedAddons/billingMonths`; Billing and onboarding also double-read `response.data.data` after the global Axios interceptor has already unwrapped the response.
- **GAP-0059 (P1):** onboarding payroll step calls `POST /payroll/salary-components`, but the mounted payroll router has no such route. GAP-0032 is narrowed to this remaining gap.
- **GAP-0060 (P1):** global API interceptor unwraps `response.data.data`, while dashboard, onboarding and Billing consumers still double-unwrap. Expected impact includes undefined payloads, failed resume and checkout; runtime reproduction pending.
- **GAP-0032 correction:** onboarding progress/save-step/complete routes now exist in mounted `brand.routes.js`; only salary-components remains missing. Mark prior broad “all onboarding endpoints missing” description as partially superseded.
- **GAP-0033 correction:** tenant company-document upload/list/download and platform review routes exist in mounted `brand.routes.js`, and the frontend upload field matches. Mark prior “no matching backend endpoints” description as superseded at source level; runtime storage/review verification remains pending.
- Registration, plan list/calculate/promo, subscription trial/order/verify and platform admin settings paths were also checked at route-presence level.
- No app code, test, browser, payment, DB, migration or deployment operation was performed; main untouched.


## Cycle 01 Phase 20 — background jobs and runtime configuration (2026-11-28)

- Evidence: [CYCLE-01-SOURCE-AUDIT-PHASE-20.md](cycles/CYCLE-01-SOURCE-AUDIT-PHASE-20.md).
- **GAP-0061 (P1):** KYC automation uses a module-local in-memory task queue; persisted task rows are not recovered on worker startup. Phase 44 revalidated that `enqueue()` pushes to a process-local array and invokes processing immediately, while `startWorker()` only logs and returns. A restart can discard queued payloads while DB task rows remain non-terminal; active worker count is per process, not global across replicas. Design durable claims/leases, stale-task reconciliation, idempotent retries, global concurrency and graceful shutdown before implementation. No restart or multi-replica runtime test was performed.
- **GAP-0062 (P1):** `.env.example` omits active runtime variables including ClamAV, customer DB gating, cloud tenant DB URL and Central direct URL; Razorpay keys remain commented under an outdated note. Actual deployment values unknown.
- **GAP-0063 (P1):** MinIO silently falls back to `minioadmin/minioadmin`; production startup does not reject missing/default MinIO credentials. Deployment reachability/exploitability not tested.
- `/health` is process liveness only; it does not establish DB/object-store/scanner/worker readiness. ClamAV intentionally fails uploads closed when unavailable.
- No service, queue, DB, browser, test, backup, restore, migration or deployment was executed; main untouched.


## Cycle 01 Phase 21 — authentication identity and encryption reconciliation (2026-11-28)

- Evidence: [CYCLE-01-SOURCE-AUDIT-PHASE-21.md](cycles/CYCLE-01-SOURCE-AUDIT-PHASE-21.md).
- **GAP-0064 (P1):** shared encryption helper silently falls back to a hard-coded source-code key when ENCRYPTION_KEY is absent. Main server startup validates production configuration, but direct scripts/workers can bypass that bootstrap. Production use of fallback is unknown.
- **GAP-0065 (P1):** email lookup and tenant DB resolution select an unordered `LIMIT 1` row from central_user_index although schema permits same email in multiple tenants. Lookup returns one subdomain without explicit tenant choice.
- Positive control: current authStore persistence excludes accessToken; token is held in memory and legacy stored values are cleared. Correct the stale statement in frozen decisions; retain memory-only requirement and add regression tests.
- No code, credentials, DB, browser, test, migration or deployment operation performed; main untouched.


## Cycle 01 Phase 22 — P0 revalidation and gap deduplication (2026-11-28)

- Evidence: [CYCLE-01-SOURCE-AUDIT-PHASE-22.md](cycles/CYCLE-01-SOURCE-AUDIT-PHASE-22.md).
- GAP-0020 remains P0: WebSocket company broadcast still ignores companyId and sends to all connected sockets.
- GAP-0021 remains P0: subscription.routes.js passes undefined paymentController.handleWebhook; server mounts this router directly. Boot failure is expected but not runtime reproduced.
- **GAP-0030 disposition correction:** operational DB RLS is not required by frozen architecture. Tenant business tables intentionally rely on tenant DB/schema routing plus mandatory company_id filters. Mark the original “missing operational RLS” finding Superseded / Not a defect under frozen design. GAP-0002 remains P0 until shared-schema scoping and negative integration tests pass. Central RLS gaps GAP-0047/0048 remain open.
- Deduplication: GAP-0053 rolls into GAP-0035; GAP-0054 rolls into GAP-0034; GAP-0052 expands GAP-0006; GAP-0059 is residual GAP-0032; GAP-0058 is billing request payload only and GAP-0060 is response unwrapping; GAP-0033 is superseded at source level.
- No boot, test, DB, WebSocket, webhook, payment, migration, deployment or application code operation performed; main untouched.


## Cycle 01 Phase 23 — implementation and CI evidence (2026-11-28)

- Detailed report: [CYCLE-01-IMPLEMENTATION-PHASE-23.md](cycles/CYCLE-01-IMPLEMENTATION-PHASE-23.md).
- **GAP-0020 (P0):** WebSocket ticket/socket identity and user/company delivery now use the verified Central tenant ID + operational company ID pair. Focused unit tests passed at backend CI SHA `97c60ad1ed3549d4c780c8506f871ada8e7cd1bb`. Status: Fixed — Awaiting real WebSocket integration verification.
- **GAP-0021 (P0):** current payment controller exports `handleWebhook`; subscription router registers a callable handler; router-load test passed. The missing-export defect is Verified Closed. Full successful settlement/replay tests remain in HRMS-C-002.
- **GAP-0066 (P0, new):** `payment.controller.js` had an unterminated `createPhonePeOrder` function because the closing brace was inside a block comment. CI reported `SyntaxError: Unexpected end of input`. Dead commented code was removed and the disabled handler properly closed. Status: Verified Closed by backend CI at SHA `97c60ad1ed3549d4c780c8506f871ada8e7cd1bb`.
- Backend Tests workflow run [46103433237](https://github.com/Krinki-dev/HRMS/actions/runs/46103433237): success; 171 discovered, 166 passed, 0 failed, 5 skipped.
- This CI result is for the exact SHA above, not the latest branch HEAD. Later auth/session and documentation commits were still running CI at report time. Five skipped tests mean PostgreSQL/RLS integration is not fully proven.
- No live WebSocket network test, production server boot, database migration, production payment or deployment was performed; main untouched.


## Cycle 01 Phase 24 — explicit tenant selection and refresh binding (2026-11-28)

- Evidence: [CYCLE-01-IMPLEMENTATION-PHASE-24.md](cycles/CYCLE-01-IMPLEMENTATION-PHASE-24.md).
- **GAP-0001 (P0):** access and refresh tokens now carry Central tenant UUID and operational company UUID separately; login request includes selected tenant UUID; backend rejects body/request tenant mismatch. Refresh resolves the signed tenant UUID directly and checks company identity. Status: Fixed — Awaiting real login/OTP/refresh E2E verification.
- **GAP-0065 (P1):** email lookup returns sorted eligible workspace choices; ambiguous memberships require explicit selection; no arbitrary LIMIT 1 selection. Status: Fixed — Awaiting E2E and legacy membership backfill verification.
- Backend Tests run [46103861483](https://github.com/Krinki-dev/HRMS/actions/runs/46103861483) passed at SHA `3f495f016e8e56ecb6fc63770c836fc6e292ac7c`: 177 tests, 172 pass, 0 fail, 5 skipped.
- Frontend Build run [46103852916](https://github.com/Krinki-dev/HRMS/actions/runs/46103852916) passed at SHA `2b27b3c8a319f02a16b01f2fb9fd092d0cff380b`.
- Tenant migration inventory integration run [46103861464](https://github.com/Krinki-dev/HRMS/actions/runs/46103861464) passed at SHA `3f495f016e8e56ecb6fc63770c836fc6e292ac7c`; this is not Central RLS integration.
- No live auth browser test, DB migration, production token change or customer-data operation performed; main untouched.


## Cycle 01 Phase 25 — Central RLS policy completion status (2026-11-28)

- Evidence: [CYCLE-01-IMPLEMENTATION-PHASE-25.md](cycles/CYCLE-01-IMPLEMENTATION-PHASE-25.md).
- **GAP-0047:** Central RLS policy source coverage is now prepared for all 17 Central Prisma models, including backup_config, tenant_db_config, payment_webhook_events and billing_events. Backend static policy-parity tests passed at SHA `865d5f5d567f49b70967dbd82923047e7a870311`. Live DB catalog/role verification and migration execution remain pending.
- **GAP-0048:** `central_schema.sql` now contains the same policy set as the incremental migration. Clean-install execution remains untested.
- Rollout blockers: deployed Central application role ownership/BYPASSRLS is unknown; legacy Settings DB-config endpoints still use a direct Prisma client without transaction-scoped tenant RLS. Migrate or disable those paths before rollout.
- No production DB, customer DB, migration, role/grant, deployment or customer-data operation performed; main untouched.


## Cycle 01 Phase 25 — Central RLS parity and PostgreSQL CI (2026-11-28)

- Evidence: [CYCLE-01-IMPLEMENTATION-PHASE-25.md](cycles/CYCLE-01-IMPLEMENTATION-PHASE-25.md).
- **GAP-0031:** backend CI now provisions disposable PostgreSQL 16 Central/tenant databases and executes the five formerly skipped DB suites. Backend run [46104242869](https://github.com/Krinki-dev/HRMS/actions/runs/46104242869) passed 210/210 with zero skips at SHA `c3790b43c30b5895fd2eb9b156ef939a54db2055`. Frontend E2E remains GAP-0019.
- **GAP-0047:** source migration and bootstrap now contain explicit policies for all 17 Central models; static parity and real non-owner `hrms_app` RLS pooling tests pass. Live deployed role/catalog verification remains pending.
- **GAP-0048:** migration/bootstrap source parity is tested across all 17 Central tables. Clean-install/upgrade catalog comparison remains pending.
- Central RLS migration `20261128_central_rls_policy_completion.sql` was applied only to the disposable CI database. No production DB was accessed.
- **Important rollout blocker:** legacy Settings DB-config endpoints still create a direct Prisma client and query `tenant_db_config` without RLS context. Resolve/disable that path and verify app role is not owner/superuser/BYPASSRLS before applying Central RLS to production.
- No production migration, deployment, customer-data operation or payment; main untouched.


## Cycle 01 Phase 26 — PostgreSQL migration baseline and deployment gate (2026-11-28)

- Evidence: [CYCLE-01-IMPLEMENTATION-PHASE-26.md](cycles/CYCLE-01-IMPLEMENTATION-PHASE-26.md).
- **GAP-0003 / GAP-0041:** the operational Prisma schema is PostgreSQL, but the legacy migration history sits in a directory literally named `migrations     11223`; its lock provider is `mssql` and its initial SQL uses SQL Server syntax. No discoverable canonical `backend/prisma/migrations` history exists.
- **GAP-0051:** Railway starts `apply_canonical_schema_migration.js` before the app. The script applies one Central SQL file on every deploy and catches errors without failing startup. This is not a controlled, fail-closed migration release gate.
- Recommended D-005 architecture: independent Central and tenant Prisma schemas/migration histories, generated baselines, read-only existing-schema adoption, serialized migration worker for shared/dedicated targets, and deploy readiness gated on schema version.
- No baseline was generated, no database was connected, no migration or deploy executed. Railway config remains unchanged pending approval.

---

## Cycle 01 Phase 28 — gap dispositions and residuals

- **GAP-0018 remains Open:** Phase 28 fixed the holiday deletion company-scope subpath and added 404 handling. The original attendance approval/rejection permission and company-scope audit is not fully closed.
- **GAP-0026 remains Open:** training detail now filters employee joins by company and removes foreign-company nomination/attendance rows. Continue full training lifecycle/source audit before closure.
- **GAP-0029 is Fixed — Awaiting E2E:** payroll controller DB arguments corrected; payslip/run/employee and bonus/run/employee ownership checks added; CI regression tests pass. Authenticated API E2E remains.
- **GAP-0036 is Fixed — Awaiting E2E:** employee bank/document child mutation methods validate the parent employee company; CI regression tests pass. Authenticated API E2E remains.
- **GAP-0065 — password-reset residual addressed in source, verification pending:** Phase 29 removes the unordered `LIMIT 1` fallback, requires a selected eligible workspace for ambiguous memberships, binds reset-token persistence and email delivery to the same tenant DB, and adds selector/regression tests. Status: Fixed — Awaiting Verification; exact-head CI and authenticated password-reset E2E are still pending.
- HRMS-A-010 and HRMS-D-004 remain In Progress. Do not close the broader task based on this increment.


## Cycle 01 Phase 29 — password-reset workspace binding

- Evidence: `cycles/CYCLE-01-IMPLEMENTATION-PHASE-29.md`.
- **GAP-0065:** source-level arbitrary workspace fallback removed. Multi-membership forgot-password now requires an explicit eligible workspace; request-host/body tenant mismatch is rejected; reset token and email use the same selected tenant DB.
- Added `backend/shared/utils/passwordResetWorkspace.js` and `backend/test/password-reset-workspace.test.js`; added a workspace chooser to `ForgotPasswordPage.jsx`.
- Status: **Fixed — Awaiting Verification**. Regression tests and exact-head CI have not yet been observed passing; authenticated password-reset E2E remains unrun.
- No production DB, migration, deployment, real payment or customer-data operation performed; `main` untouched.


## Cycle 01 Phase 30 — PostgreSQL ownership inventory and OTP isolation

- **GAP-0067 (P1, Auth/Database): OTP lookup namespace is shared across tenants in public operational storage.** The operational `otp_store` model had no tenant/company key. `sendOtp` stored raw email and `verifyOtp` queried raw email + purpose; Free/Trial tenants share the public operational schema, so same-email OTP requests could overwrite/interfere across tenant contexts.
- Phase 30 source correction: `backend/shared/utils/otpIdentity.js` namespaces the existing identifier with the immutable Central tenant UUID and normalized email; OTP create and verify both use the helper, and verification now receives the resolved tenant UUID.
- Regression tests: `backend/test/otp-tenant-isolation.test.js` covers tenant separation, normalization, missing-context fail-closed behavior, shared helper use and request-tenant mismatch guard.
- Status: **Fixed — Awaiting Verification**. Tests committed; execution and exact-head CI remain pending. No schema migration was made.
- Ownership inventory: `cycles/CYCLE-01-POSTGRES-OWNERSHIP-INVENTORY-PHASE-30.md` records all 82 operational models and 17 Central models. Static inventory is not a runtime query-scope certification.
- HRMS-D-003 and HRMS-D-004 remain In Progress. Query-by-query operational audit, cross-company integration tests, composite-FK feasibility, and Central app-role/catalog proof remain open.
- No production/customer DB, migration, deployment, payment, deletion or customer-data operation; `main` untouched.


## Cycle 01 Phase 30 full re-analysis — GAP-0068

- **GAP-0068 (P1, Auth/Identity): same email can map to multiple operational companies inside one Central tenant, but authentication/reset selects an arbitrary user.**
- Evidence:
  - `backend/prisma/schema.prisma` defines `users @@unique([company_id, email])`, which permits the same email under different operational companies.
  - `backend/prisma/central.prisma` defines `central_user_index @@unique([email, company_id])`; its `company_id` is the Central tenant UUID, not the operational `companies.id`, so it cannot represent multiple operational-company memberships for the same email within one tenant.
  - `authService.validateUserLogin` uses `users.findFirst({ where: { email } })` without operational company ID.
  - OTP login uses `users.findFirst({ where: { email } })` without operational company ID.
  - Forgot-password uses `users.findFirst({ where: { email } })` after selecting only the Central tenant, so duplicate operational-company accounts remain ambiguous.
- Impact: login, OTP login or password reset can bind to an arbitrary company account within the selected tenant. The Phase 30 OTP namespace fixes cross-tenant collisions but does not solve same-tenant multi-company ambiguity.
- Recommendation: add an explicit operational-company selection within the selected Central tenant; bind companyId through password login, OTP, password reset, access/refresh tokens, WebSocket tickets and all relevant route context. Reject ambiguous requests rather than selecting first.
- Status: **Open — In Analysis**. No code change has been made for this finding. A company-selection contract and E2E acceptance plan must be verified before implementation.
- Keep HRMS-D-003 In Progress. This finding takes precedence over continuing deeper D-004 query work because authentication identity must be unambiguous first.


### GAP-0067 / GAP-0068 — Phase 31 identity re-analysis correction

- **GAP-0067:** OTP identifier now includes Central tenant UUID + operational company UUID + normalized email. OTP create and verify use the same helper. Status remains Fixed — Awaiting Verification; focused tests and exact-head CI have not yet been run/observed.
- **GAP-0068:** the earlier Phase 30 observation is confirmed. Password login, OTP login and forgot-password must not search shared public operational `users` by email alone. Phase 31 source now anchors the selected operational user through `central_user_index.user_id` for the selected Central tenant, then validates the operational `company_id`. This prevents arbitrary cross-tenant user selection.
- **Remaining blocker:** Central `central_user_index` has one row per email + Central tenant and only one `user_id`; it cannot represent the same email as separate user accounts in multiple operational companies inside that tenant. Full company-choice support requires an explicit Central tenant-user-company membership mapping and legacy backfill, coordinated with HRMS-D-005. Status: **Open — Blocked on schema/migration design**.
- The first draft of the Phase 31 plan proposed enumerating operational users by email. That approach was rejected before finalization because the shared public schema contains users from multiple SaaS tenants and has no tenant_id on those rows. Do not reintroduce that query.


## Cycle 01 Phase 31 source disposition

- **GAP-0067:** OTP identity now includes Central tenant UUID + operational company UUID + normalized email in both send and verify. Status Fixed — Awaiting Verification; tests/CI pending.
- **GAP-0068:** Login, OTP and forgot-password now anchor the operational user through Central `central_user_index.user_id` for the selected tenant and bind the resolved operational companyId. The unsafe alternative of searching all shared-public operational users by email was rejected.
- **GAP-0068 remains Open / Blocked on schema mapping:** Central index uniqueness `(email, Central tenant_id)` supports only one operational userId for an email/tenant. Multi-company same-email selection requires a Central tenant-user-company mapping and legacy backfill under HRMS-D-005. No migration was created.
- Phase 31 evidence: `cycles/CYCLE-01-IMPLEMENTATION-PHASE-31.md`.


## Cycle 01 Phase 33 — GAP-0069 forgot-password identity resolver argument mismatch

- **GAP-0069 (P1, Auth/Identity):** the forgot-password handler called `resolveCompanyForEmail(activeDb, normalizedEmail, requestedCompanyId)`, but the helper requires `(activeDb, tenantId, email, requestedCompanyId)`. The call shifted the values and omitted the normalized email, preventing correct tenant-indexed user resolution.
- Evidence: `backend/modules/auth/auth.routes.js` helper declaration and forgot-password handler; `backend/modules/auth/auth.service.js` resolver signature; `backend/test/auth-company-selection.test.js` previously asserted helper presence but not exact ordered arguments.
- Fix: pass `activeDb, tenantId, normalizedEmail, requestedCompanyId`; add a regression assertion for the exact ordered call.
- Commits: route `3ea6243b82d7233cace326d55e4525263af720aa`; regression test `5fcb3f7d36bcc392cb5f14837ac6aee2dbb82d45`; report `07d5973b6fcd4d989c6a890671d6e07684ef77df`.
- Status: **Fixed — Awaiting Verification**. Post-commit source re-fetch confirms the new call, absence of the old call, and regression assertion. Node test runner, full suite, exact-head CI and authenticated E2E have not been run/verified.
- This does not resolve GAP-0068's multi-company mapping blocker. No DDL, migration, DB connection, deployment or customer-data operation; `main` untouched.


---

## Cycle 01 Phase 34–36 — Attendance schema, endpoint and ownership findings (2026-11-30)

- **GAP-0070 (P1, Attendance/Schema contract): Fixed — exact-head CI verified.** Attendance service/notifier used undeclared Prisma fields/relations for regularization, shift assignments, holidays and comp-off. Source was aligned to the current Prisma models without DDL. Regression tests and a PostgreSQL-backed pending-regularization join test passed on head 32573389b9e1a5cfee00d24a54ff4dade179aa08.
- **GAP-0071 (P1, Attendance/API contract): Fixed — exact-head CI verified.** ShiftAssignmentPage uses canonical Settings shift routes. Attendance `updateShift`/`deleteShift` delegate to Settings, and the missing `loadNationalHolidays` delegate is now implemented. A controller/service contract test checks every `svc.*` call against the exported service. Exact PR #29 head `6670031aad3fb7c00965cf4602c7381a7c1cb835`: Backend Tests 883/883, 0 failed/skipped; Tenant Migration PostgreSQL Integration passed. Legacy Attendance compatibility routes remain; GAP-0073 separately tracks route authorization/setup-policy differences.
- **GAP-0072 (P1, Attendance/Authorization): Fixed — exact-head CI verified.** Settings shift assignment previously validated the shift company but not each employee's company. The service now validates the entire employee ID set against employees.company_id, active status and deleted_at within a Prisma transaction, rejects mixed/foreign lists before writes, and checks existing cross-company assignments. Regression tests passed.
- Exact-head evidence at source head 32573389b9e1a5cfee00d24a54ff4dade179aa08: Backend Tests 296/296 passed, 0 skipped (run 46314175038); Tenant Migration PostgreSQL Integration 1/1 passed (run 46314175021); Frontend Build passed (run 46314175073).
- HRMS-D-004 remains **In Progress**. Attendance fixes close only these scoped findings; the 82-model query-by-query audit, background workers, reports/exports, WebSockets, composite same-company FK feasibility and Central deployed-role/catalog proof remain open.
- GAP-0068 remains Open / Blocked on Central multi-company membership mapping and trusted legacy backfill. HRMS-D-005 remains Blocked on the canonical PostgreSQL migration baseline.
- No DDL, migration, production database, deployment or customer-data operation occurred; main untouched.


## Cycle 01 Phase 37 — GAP-0071 caller inventory refinement (2026-11-30)

- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-37.md`.
- The current `/attendance/shifts` frontend route renders ShiftAssignmentPage, which now uses `/settings/shifts` and `/settings/shifts/:id/assign`.
- The current SettingsPage uses canonical `/settings/holidays` and `/settings/shifts` CRUD/load routes.
- The inspected AttendanceDashboardPage uses only attendance-record helpers from attendanceLeaveApi; no shift or holiday helper is invoked there.
- attendanceLeaveApi still exports legacy shift/holiday helpers. A complete branch-wide consumer inventory and external-client compatibility review are not yet proven; do not remove the helpers or routes yet.
- Attendance controller handlers for updateShift, deleteShift and loadNationalHolidays still invoke methods absent from attendance.service.js. Equivalent canonical Settings operations exist.
- GAP-0071 remains **Open**, now narrowed to legacy API duplication, missing handler implementations and final caller/compatibility inventory. Do not duplicate business logic in Attendance.
- The docs checkpoint `8c963c8e5b057307440a6a735796a1aac8aa317f` has successful Backend Tests (run `46314386450`) and Tenant Migration PostgreSQL Integration (run `46314386447`). Phase 36 source head `32573389b9e1a5cfee00d24a54ff4dade179aa08` also passed frontend build. No Phase 37 application source changed.
- HRMS-D-004 remains In Progress. No DDL, migration, production DB, deployment or customer-data operation. `main` untouched.


- **GAP-0073 (P1, Attendance/Authorization): Open / In Analysis.** Legacy Attendance shift/holiday write routes enforce only attendance module permissions, while canonical Settings routes additionally require setup completion, a hard-coded admin-role allowlist and Settings permissions. Seeded role labels, permission middleware bypass names, Settings allowlist values and role-service templates are inconsistent. HR Admin/HR Manager seeded permissions allow attendance writes but deny Settings; Manager template and seed permissions differ. Source evidence and remediation design: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-38.md`. Runtime role impact and intended policy require verification; do not claim a live exploit. No code change or DB operation.

- **GAP-0073 verification addendum:** The role-management UI consumes `svc.getTemplates()`, lets an administrator select the Manager template, and submits its permissions to `roles.service.create`, which persists them without a policy allowlist. The Manager template grants `attendance.create=true` while Settings permissions are false. Thus the first-party UI can create a Manager role that passes legacy Attendance shift/holiday create guards but not the canonical Settings policy. Seeded role labels also do not match Settings `requireAdminRole` identifiers, while auth places role.name directly into the token. See the Phase 38 verification addendum. Runtime HTTP/deployed-role verification is still required; do not claim a live production exploit.


## Cycle 01 Phase 39 — Backup/recovery evidence (2026-11-30)
- **GAP-0006 update:** `getSafeBackupTarget` rejects shared and legacy storage; Free/Trial use shared public schema. The inspected per-tenant backup service therefore cannot back up Free/Trial tenants. Keep the shared-storage safety guard; design a separate tenant-aware backup/restore method.
- **GAP-0035 update:** backupService writes gzip-compressed SQL dumps and uploads them directly; the imported `encrypt` helper is not applied to the dump. OAuth credential encryption is separate and does not encrypt backup artifacts.
- **GAP-0074 (P1, Backup/Integration): Open / In Analysis.** OneDrive integration obtains a client-credentials app-only token but calls Microsoft Graph `/me/drive` for upload and retention. Microsoft documents that `/me` requires delegated user context and cannot be used with client-credentials tokens; use a supported app-only resource path or delegated auth. Source/API evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-39.md` and Microsoft Learn.
- **GAP-0075 (P1, Backup/Architecture evidence): Open / In Analysis.** The inspected UI, tenantDeletion service and backupService support only Google Drive and OneDrive; no Syntern-managed provider appears in this application path. A separate infrastructure-level service may exist but needs evidence for coverage, retention, encryption and restore tests.
- Permanent tenant deletion remains deliberately blocked by `RESTORE_VERIFICATION_REQUIRED` before database URL resolution or backup execution. Keep this fail-closed gate until independently verified restore and approval workflows exist.
- No live drive, production DB, infrastructure or customer data was accessed. No DDL, migration or deployment; `main` untouched.


## Cycle 01 Phase 40 — Backup scheduler activation and schedule precision (2026-11-30)

- **GAP-0076 (P1, Backup/Operations): Open.** The standard backend `npm start` entry point runs `backend/server.js`. That startup starts the automation worker and billing cron but does not import or call `backupService.scheduleAll()`. No separate backup scheduler entry point appears in the inspected repository tree. This confirms the application-level scheduler is not activated by the standard backend process; an external deployment scheduler or infrastructure-managed backup service remains unverified.
- **GAP-0077 (P1, Backup/Scheduling): Open.** `scheduleAll()` ticks at minute 00 of each hour and matches `backup_time` against the current `HH:mm`. Configured times with a non-zero minute (e.g. 02:30) can never match. Runtime scheduling was not exercised.
- Do not wire the scheduler into production until lifecycle, duplicate execution, missed runs, time-zone behavior and schedule-selection tests are designed and verified.
- Phase 40 is source-only. Exact source-head CI at `e9953447c885e29adf2d2a507720faca23957bba`: Backend Tests run `46327509480` success; Tenant Migration PostgreSQL Integration run `46327509588` success. These do not test scheduler runtime or backup restoration.
- Existing shared-schema guard and permanent-deletion restore-verification gate remain unchanged.


- **GAP-0078 (P1, Deployment/Database safety): Open.** `railway.json` chains `backend/scripts/apply_canonical_schema_migration.js` before `node server.js`. The script reads the Central GST/backup-config compatibility SQL, may replace `CENTRAL_DATABASE_URL` with `CENTRAL_DIRECT_URL`, executes statements through separate Prisma calls without a guaranteed single-connection transaction, and catches errors without failing startup. This is not the D-005 tenant migration baseline. No deployment or SQL was executed; runtime impact is unverified. Remove schema mutation from ordinary startup, add an explicit migration stage/ledger, guarantee transaction semantics where supported, and fail deployment on required migration failure. Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-40.md`.


## Cycle 01 Phase 41 — current-source reconciliation

### GAP-0077 strengthened — Backup scheduler configuration contract (P1 / Open)

The current Central Prisma model defines `backup_config.schedule` and `backup_config.schedule_time`; `backupService.scheduleAll()` reads the nonexistent `config.backup_time`. Therefore no configured backup time can match the current model result. The cron callback also runs only at minute 00 and does not honor the daily/weekly/monthly `schedule` field. Standard `server.js` startup does not activate this scheduler (GAP-0076). Treat these as combined source-confirmed defects; runtime behavior remains untested. Do not activate until schema contract, cadence, time zone, lock, idempotency, missed-run and health behavior are fixed and tested.

### GAP-0079 (P1) — Fixed subscription pricing still accepts employee caps and overage

- **Area:** SaaS pricing / subscription / billing.
- **Status:** Open — source-confirmed conflict with owner-approved policy.
- **Owner policy:** fixed plans have no employee-count ceiling, overage charge or employee-count-driven upgrade. Differentiate plans by features/modules, workflow/admin capability, integrations and support; keep measurable infrastructure fair-use separate.
- **Evidence:** `backend/modules/platform/plans.service.js` default Free plan sets `employee_cap: 200` and `per_employee_excess_paise: 5000`; `savePlan()` validates and persists those fields; `calculatePriceFromCatalog()` adds employee overage above the cap. `payment.controller.js` counts operational employees for checkout pricing. `billing.service.js` uses Central `tenant.max_employees` as the monthly renewal count, while signup initializes that field from legacy plan configuration or a high sentinel value. The checkout and renewal count sources are therefore inconsistent as well as contrary to the approved fixed-plan policy.
- **Impact:** a Free/paid catalog entry can still impose an employee cap or overage; initial checkout and renewal may calculate from different counts. Current live catalog/customer pricing values were not inspected.
- **Required fix:** remove cap/overage/employee-triggered upgrade behavior from new catalog validation, checkout and renewal; audit every consumer of `employee_cap`, `per_employee_excess_paise`, `max_employees` and per-employee module pricing; preserve historical invoice/order snapshots; define feature matrix and transparent infrastructure fair-use separately; add tests proving employee count does not change fixed plan price.
- **Safety:** do not mutate live customer pricing records or recalculate historical invoices without explicit review and approval.

### Phase 41 source correction notes

- Current `tenant.js` imports and calls `resolveTenantStorageTarget`; current registration uses storage descriptors, a provisioning lease, atomic operational seed, and a lease-guarded ready/activation transition. Earlier statements that resolver/local URL support are absent are stale. Paid promotion, legacy classification, recovery/reclaim and network egress verification remain open.
- Current auth token signing carries Central `tenantId` separately from operational `companyId`. The remaining multi-company same-login membership limitation under GAP-0068 remains open.
- Central RLS source covers 17 Central Prisma models; deployed role ownership/BYPASSRLS and live catalog evidence remain unverified. Do not conflate Central RLS with operational company_id ownership controls.
- See `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-41.md`, `cycles/CYCLE-01-PLAN-PHASE-41.md` and `cycles/CYCLE-01-PLAN-VERIFICATION-PHASE-41.md`.


### GAP-0080 (P1) — Trial entitlement set is narrower than owner-approved full-feature Trial

- **Area:** Onboarding / subscription entitlements / module access.
- **Status:** Open — source-confirmed mismatch; runtime behavior not exercised.
- **Owner policy:** 90-day Trial with all product features enabled and no feature restrictions; Trial remains in shared `public`. Infrastructure fair-use is separate from product feature availability.
- **Evidence:** `subscriptionEntitlements.js::buildTrialPlanEntitlements()` uses selected plan `included_modules` plus only user-selected `selectedAddons`. `subscription.controller.js::activateTrial()` applies that subset and deactivates modules outside it. `PlanSelectionStep.jsx` starts with an empty add-on list and lets the user opt into add-ons.
- **Impact:** Trial users may not receive all modules/features automatically, contrary to owner direction.
- **Required fix:** define server-owned all-feature Trial entitlements for all launch-supported modules; separate fair-use controls from feature entitlements; preserve Trial expiry and Free conversion; add entitlement and expiry regression tests.
- **Safety:** do not infer module access from client-selected add-ons; do not silently grant deprecated/unsupported modules without classifying them.



## Cycle 01 Phase 42 — Operational ownership batch 1

- **GAP-0081 (P1, Payroll): Fixed for reviewed salary-structure ownership paths on PR #24; full Payroll certification remains separate.** `setEmployeeSalary` validates the target Employee and Salary Structure by authenticated company and non-deleted state before salary-history mutation; `getEmployeeSalary` filters current/history rows through a company-owned, non-deleted Salary Structure. Salary Structure list/update/delete assignment counts now all include only Employee rows belonging to the authenticated company, so a corrupted foreign Employee → Salary Structure scalar reference cannot inflate counts or block the owning company's update/soft-delete. Unit and restricted-role PostgreSQL corruption tests cover the foreign reference and same-company positive control. Exact code/test head `4ad8537f91c1d88faea6146cf915ff37455b4e08`; Backend Tests run `49969766338`: **770 passed, 0 failed, 0 skipped**; Tenant Migration PostgreSQL Integration run `49969766467`: **passed**. Remaining Payroll endpoints and full Issue #18 model/route matrix are not certified. See Phase 143.
- **GAP-0024 strengthened:** recruitment interview get/update/cancel, feedback and offer accept/decline are ID-only at service/controller boundary; feedback route has auth without recruitment permission and no assigned-interviewer validation. Keep Open.
- **GAP-0022 / GAP-0023:** current Leave source and tests indicate the older findings are addressed; status is Fixed — Awaiting CI/E2E verification, not Production Ready.
- **GAP-0026:** current Training service and ownership tests indicate company checks are present; status is Fixed — Awaiting CI/E2E verification.
- Attendance employee-shift lookup still needs defensive same-company shift integrity review. HRMS-D-004 remains In Progress; no app code or DB changes in Phase 42.


## Cycle 01 Phase 42 — Operational ownership batch 2 (2026-11-30)

- **GAP-0082 (P1, Employees): Open.** Extended address, education, family/nominee and previous-employment endpoints pass URL employee IDs into child-table services without first validating that the parent employee belongs to authenticated companyId. Global auth/module/permission middleware does not establish parent ownership. Add company-owned employee guard before every read/write/bulk operation and foreign-ID negative tests.
- **GAP-0083 (P1, Expenses): Fixed — exact-head CI verified.** `approveClaim` resolves ownership with an employee/company join, validates every supplied item ID against the selected claim before any write, scopes item updates by `id + claim_id`, and wraps item/claim state changes in one transaction with a pending-state compare-and-set. The mixed valid/foreign-item PostgreSQL test proves no partial writes. Exact head `a4f3aa79fe20ab07669ceb01bae6423583698451`: Backend Tests 881/881, 0 failed/skipped; Tenant Migration PostgreSQL Integration passed. The defensive employee summary is derived from the company-filtered ownership result and the subsequent claim read is bound to that employee ID.
- **GAP-0084 (P2, Assets): Fixed — merged in PR #24.** Asset create validates supplied branch IDs against `branches.id + company_id + is_active + deleted_at IS NULL` before writing. Restricted-role PostgreSQL tests prove foreign-branch rejection and same-company success; exact head `a4f3aa79fe20ab07669ceb01bae6423583698451` passed Backend Tests 881/881 and Tenant Migration PostgreSQL Integration.
- **GAP-0085 (P3, Notifications): Dormant code hazard — not mounted in standard server route tree.** notifications.service.markRead upserts announcement_reads by notificationId + userId without company/audience validation; controller does not pass companyId. Current backend/server.js mounts notifications.routes.js (settings/config only), not notifications.controller.js. Do not wire this handler without company/audience validation.
- **GAP-0086 (P2, Reports/Payroll): Open — conditional relational-integrity exposure.** Payroll report resolves a company-owned run but fetches payslips by payroll_run_id alone and includes employee data without an employee-company predicate. The schema lacks a composite same-company FK between run and employee on payslips. Add defensive relation filter and verify payroll-generation integrity.
- Performance primary ownership paths reviewed in this partial pass are company-bound at the cycle/employee level; this is not module sign-off. HRMS-D-004 remains In Progress.
- Evidence: HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-42-BATCH-2.md.


- **GAP-0087 (P2, Settings/Authorization): Open.** settings.routes.js applies auth globally but GET /departments, GET /designations and GET /branches omit checkPermission('settings','view'), unlike other Settings GET routes. Their services remain company-scoped; this is a permission-policy inconsistency, not a confirmed cross-company data leak. Add view guards and route tests. Evidence: cycles/CYCLE-01-SOURCE-AUDIT-PHASE-42-BATCH-3.md.


## Cycle 01 Phase 42 — Compliance and Automation/KYC batch 4 (2026-11-30)

- **GAP-0086 strengthened (P2, Reports/Payroll/Compliance): Open — conditional relational-integrity exposure.** Compliance dashboard, PF, ESI, PT, TDS and LWF summaries, plus Reports payroll summary, resolve a company-owned payroll run but fetch child payslips by payroll_run_id alone and include employee identity/statutory data without employee.company_id predicate. Existing compliance integration test proves run-selection isolation but does not seed a mismatched run/employee payslip. Add defensive relation filters and same-company payroll-generation integrity checks; composite FK feasibility belongs to D-005.
- **GAP-0088 (P1, Automation/KYC): Open.** Authenticated automation task list/detail/input routes lack HR/permission/creator restrictions; task formatting returns result_data/logs and detail may return captcha image. Any authenticated user in the company can inspect/interact with company KYC tasks. Restrict to HR/authorized creator and minimize sensitive output.
- **GAP-0089 (P1, Automation): Open.** POST /task/:taskId/cancel updates automation_tasks by ID only, without company_id or task-owner predicate. Add company and actor authorization before update.
- **GAP-0090 (P1, Central KYC): Open.** Both KYC verify-contact handlers lack HR role check and expose a mobile/email match oracle to any authenticated user in the Central tenant. Add KYC permission/HR gate, audit and negative tests.
- **GAP-0091 (P1, Central KYC/company identity): Open.** KYC link handlers validate the Central tenant's KYC record but do not validate supplied employeeId belongs to authenticated operational companyId before Central employee_id update. Validate employee id + company_id + active state and test cross-company IDs within one Central tenant.
- Evidence: cycles/CYCLE-01-SOURCE-AUDIT-PHASE-42-BATCH-4.md. Compliance run lookup fix is present; do not downgrade prior integration evidence, but note its test does not cover intentionally mismatched child rows.


## Cycle 01 Phase 42 — Dashboard and Communication batch 5 (2026-11-30)

- **GAP-0092 (P1, Dashboard/Authorization): Open.** dashboard.routes.js reads authenticated companyId but omits it from employee, attendance, leave, job_requisition and audit_log queries. In shared public storage this aggregates/exposes other companies' counts, employee names/codes/birthdays and activity records. Add company_id or company-owned relation predicates and two-company integration tests.
- **GAP-0093 (P2, Communication/Feature wiring): Open — Not Wired / Not Verified.** server.js mounts notification configuration routes only; notifications.controller.js announcement handlers are not mounted, and no communication/survey route/service/controller was found in inspected backend tree despite communication tables and documented API flows. Confirm launch scope; wire a canonical company-scoped router with audience authorization/tests or explicitly defer/hide the feature.
- Evidence: cycles/CYCLE-01-SOURCE-AUDIT-PHASE-42-BATCH-5.md. GAP-0085 remains a dormant markRead helper hazard; standard server does not mount it.


## Cycle 01 Phase 43 — Employee-owned child records and relational integrity (2026-11-30)

- **GAP-0094 (P2, Attendance/Leave): Open — defensive same-company integrity gap.** `employee_shifts` has scalar employee_id/shift_id fields but no declared employee relation or company_id. Attendance check-in and Leave working-day calculation load a shift by employee ID/effective date and include the related shift without a `shift.company_id` predicate. Phase 36 reviewed the standard Settings assignment writer as company-validating, so this is not proof that normal writes create a foreign-company mapping. Validate employee and shift under the same company on reads; inventory all writers/importers and add a deliberately mismatched two-company fixture test. No DDL before D-005.
- **GAP-0046 strengthened:** Phase 43 adds employee-owned child relationships to the same-company relational-integrity review, including employee_shifts, leave_balances/leave_types, employee_salaries/salary_structures, performance employee/cycle rows and expense claim/item/employee rows. These are conditional data-integrity concerns, not evidence of existing cross-company rows.
- **GAP-0081 strengthened:** salary-history reads include salary_structure without a company predicate; assess existing mismatched relations as well as preventing new foreign structure assignments.
- **GAP-0083 strengthened:** employee summary reloads after company-scoped claim selection should also retain company_id as defense in depth.
- Static schema scan found 82 operational models and 31 with an employee_id field. The 31-model list and focused query observations are recorded in `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-43.md`. This is not 82-model query certification.
- No application source, tests, DB, SQL/DDL, migration, deployment, payment, credentials or customer data changed. No tests executed; `main` untouched. HRMS-D-004 and full source audit remain In Progress.


## Cycle 01 Phase 44 — Background workers and scheduler lifecycle (2026-11-30)

- **GAP-0061 strengthened (P1, Automation/Operations):** `automation.queue.js` keeps queue and active-worker state in process memory; `enqueue()` immediately invokes processing; `startWorker()` is log-only and does not poll or recover persisted rows. A process restart can lose queued payloads while DB tasks remain running/input-waiting. Concurrency is per process, not distributed across replicas. Durable queue/lease, restart reconciliation, idempotency, global concurrency and graceful shutdown design/tests are required. Runtime behavior was not executed.
- **GAP-0076 revalidated (P1):** standard `server.js` calls the automation startup hook and billing cron but does not import/call `backupService.scheduleAll()`. External scheduler/infrastructure backups remain Unknown / Not Verified.
- **GAP-0077 revalidated (P1):** backup scheduler still ticks hourly at minute 00 and reads `backup_time`, while current Central Prisma exposes `schedule_time` and `schedule`; no runtime scheduling test was run.
- Billing cron source registers daily renewal at 00:05 and overdue checks at 01:00 without an explicit timezone option. Deployment timezone, replica count and actual execution remain Unknown / Not Verified; no invoice/payment was touched.
- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-44.md`. No application source/tests/DB/SQL/DDL/migration/deployment/payment/credential/customer-data change. `main` untouched.


## Cycle 01 Phase 45 — Platform privilege boundary, WebSockets and employee data exchange (2026-11-30)

- **GAP-0095 (P1, Platform authorization): Open — source-confirmed privilege escalation path.** `admin.routes.js` accepts either Central `req.user.is_platform_admin` OR JWT-derived `req.user.role === 'super_admin'`. Access-token signing copies the operational `user.role.name` verbatim; tenant role creation accepts arbitrary non-empty names and tenant role assignment can assign a company-owned role to the caller. A tenant user able to create/assign roles can therefore create `super_admin`, assign it to self, re-login and satisfy the platform-admin gate without Central platform-admin status. Make Central `is_platform_admin` the sole platform-admin authority, reserve the name as defense in depth, and add regression tests. Runtime exploit not executed.
- **GAP-0096 (P1, Employee data export authorization): Open.** `GET /api/v1/employees/export.csv` checks `employees.view`, not the distinct `employees.export` permission. The CSV contains names, phone, personal/work email, DOB, joining date and employment/organization details for up to 2,000 company-scoped employees. Roles with view but no export permission can bulk-download this personal data. Require export permission and define sensitive-column authorization; add role and two-company tests.
- **GAP-0097 (P2, CSV formula injection): Open.** CSV serializer quotes cells and doubles embedded quotes but does not neutralize spreadsheet formula prefixes (`=`, `+`, `-`, `@`) or leading control/whitespace variants. User-controlled employee text is exported. Add spreadsheet-safe text-cell encoding and prefix/control-character regression tests.
- **GAP-0098 (P2, WebSocket ticket availability): Open.** WS ticket issuance and consumption use a process-local Map with 15-second TTL and one-time semantics. Authenticated issuance verifies active user/company membership and notification delivery matches exact tenant/company tuple, but cross-replica routing is not guaranteed; ticket issued on one process will fail if upgrade reaches another. This is an availability issue, not a tenant broadcast bypass. Use verified sticky routing or a shared atomic ticket store; test multi-instance and replay/expiry behavior.
- **GAP-0099 (P2, Public branch-link request abuse): Open — potential denial-of-service vector.** `POST /api/v1/platform/link-branch` has no route-level auth; it accepts targetTenantId and GSTIN from the caller. Service validates GSTIN syntax and PAN match to the target tenant, but does not authenticate requester membership/admin authority or verify control of the GSTIN before inserting a pending Central row. The duplicate check rejects any existing branch-link row for that GSTIN, so fabricated pending requests may block legitimate requests until manually resolved. Require verified tenant admin identity or an explicit proof-of-control flow, rate limits, expiry and audited review. No data disclosure or automatic approval is asserted.
- Employee direct create/update accepts branch/department/designation IDs without explicit same-company parent validation, strengthening **GAP-0046**. The bulk-import path resolves names through company-filtered lookup maps; do not treat that positive path as proof that direct API writes are safe.
- Standard employee import is JSON bulk import (max 1,000 rows) with create permission and sensitive-payload checks. Workbook schema/validator files are present but no XLSX route/service wiring was found in the inspected standard server route tree; classify workbook import/export as Not Wired / Not Verified, not an active feature.
- Selected Central raw SQL review found parameter binding and fixed SQL identifier fragments in the inspected platform/admin builders; no injection was identified in those selected paths. This is not repository-wide SQL certification.
- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-45.md`. No application code/tests/DB/SQL/DDL/migration/deployment/payment/credential/customer-data change. No tests executed; `main` untouched. HRMS-D-004 and full audit remain In Progress.


## Cycle 01 Phase 46 — Platform admin route coverage and subscription tenant binding (2026-11-30)

- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-46.md`.
- **GAP-0095 strengthened (P1):** the same tenant-role/JWT `super_admin` alternative remains in `plans.routes.js` and `brand.routes.js` document-review authorization, in addition to `admin.routes.js`. A tenant-created `super_admin` role can therefore satisfy multiple platform-only gates. Central `is_platform_admin` must be the sole authority; centralize and regression-test the guard.
- **GAP-0100 (P1, Subscription/Central tenant authorization): Open.** Subscription administration routes accept `restrictTo('super_admin', 'Admin')`, then use caller-supplied `:tenantId` to establish `withTenantRLS` context. The helper scopes data to that ID but does not authorize the caller to choose it. A tenant Admin can therefore target another tenant's pricing configuration, invoices and invoice PDF; PATCH can modify another tenant's pricing. Require Central platform-admin identity for platform administration or bind tenant self-service strictly to the authenticated tenant. Runtime exploit/request test not run.
- Positive pattern: tenant self-service subscription endpoints resolve the Central tenant ID from authenticated context rather than accepting an arbitrary target.
- No application source/tests/DB/SQL/DDL/migration/deployment/payment/credential/customer-data operation. No tests executed; `main` untouched. HRMS-D-004 and full source audit remain In Progress.


## Cycle 01 Phase 47 — Billing/payment review (2026-11-30)

- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-47.md`.
- **GAP-0101 (P2, Billing date arithmetic): Open.** Paid subscription activation uses `Date.setMonth` for `plan_expires_at`; month-end dates can overflow into the following month (e.g. Jan 31 + one month can become Mar 3 in a non-leap year). Existing renewal helper `addCalendarMonthsClamped` clamps calendar months, but initial paid activation does not use it. Unify initial and renewal date policy and test month ends/leap years/timezones. No historical billing record changed.
- GAP-0100 P1 revalidated in mounted subscription routes/controller: tenant role `Admin` passes route guard and URL tenantId is used as RLS context without caller/target binding.
- Positive static findings: Razorpay order snapshot, gateway-side captured-payment checks, tenant-bound stored order lookup, raw-body webhook signature verification and durable event inbox are present. No live payment or webhook tested.
- Bank-detail/bank-transfer helper exports were not mounted in the inspected standard subscription route tree; treat as dormant pending future route-wiring verification.
- No tests executed; no app code/DB/SQL/DDL/migration/deployment/payment/credentials/customer data changed. `main` untouched; full audit In Progress.


## Cycle 01 Phase 48 — Migration inventory and deletion safety (2026-11-30)

- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-48.md`.
- **GAP-0102 (P2, Migration inventory completeness): Open.** Migration inventory cross-tenant checks inspect declared PostgreSQL FKs only. Direct company-scoped rows are counted by `company_id`, but scalar logical references without declared FKs (e.g. `assets.branch_id`, `employee_shifts.employee_id/shift_id`) are not checked for same-company ownership by this inventory. Add reviewed expected-reference manifest and checks; keep migration copy disabled until every relation is verified or explicitly exempted.
- Positive controls: inventory remains `inventoryOnly: true`, `copyAllowed: false`; identifier/value handling is constrained; unclassified/ambiguous/unowned/invalid/cross-tenant FK findings block. Permanent deletion throws restore-verification-required before DB resolution, backup or destructive SQL.
- No tenant DB connection/inventory run, tests, app code, DB, SQL/DDL, migration, deployment, payment, credentials or customer data changed. `main` untouched; full audit In Progress.


## Cycle 01 Phase 49 — Platform tenant administration and company configuration (2026-11-30)

- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-49.md`.
- **GAP-0103 (P2, Company configuration ownership): Open.** Platform tenant notification GET/PUT/test handlers use unqualified `notification_config.findFirst()`; create uses `companies.findFirst()` and falls back to the Central tenant ID as operational `company_id` when no company is found. This conflicts with the approved multi-company workspace model and distinct Central tenant/operational company IDs. Require explicit validated companyId or a separately modeled tenant-wide configuration; test two-company isolation.
- Revalidated GAP-0095 P1 platform role-name bypass and GAP-0100 P1 subscription target-tenant authorization. Both remain open.
- Selected admin raw SQL builders use fixed SQL fragments/column allowlists and bound values; no injection identified in the inspected subset. Repository-wide SQL review remains incomplete.
- No tests executed; no app code, DB, SQL/DDL, migration, deployment, payment, credential or customer-data changes. `main` untouched; full audit In Progress.


## Cycle 01 Phase 50 — Operational scalar-reference audit: Recruitment and Training (2026-11-30)

- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-50.md`.
- **GAP-0104 (P1, Recruitment organization references): Open.** Mounted requisition create/update paths write caller-supplied department/designation/branch IDs without same-company validation. Candidate conversion copies requisition department/designation IDs into a new employee under the current company. Validate all parent IDs at write and conversion; add two-company tests.
- **GAP-0105 (P2, Training references): Open.** Mounted training creation writes `trainer_employee_id` and `target_dept_id` without validating same-company employee/department ownership. Add active/non-deleted company-scoped validation and negative tests.
- Schema-led scan found 29 candidate models with scalar ID-like fields lacking local Prisma relation declarations. This is a discovery list only; 27 candidates were not certified in this batch and no inferred relationship was added to the migration inventory.
- Existing training nomination company checks and requisition parent-row company checks are positive controls; they do not validate the scalar references above.
- No tests executed; no application code, DB, SQL/DDL, migration, deployment, payment, credentials or customer data changed. `main` untouched; full audit In Progress.


## Cycle 01 Phase 51 — Attendance/Leave references and Payroll/FnF lifecycle (2026-11-30)

- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-51.md`.
- **GAP-0106 (P1, Payroll processing atomicity): Open.** `processRun` separately deletes existing payslips, creates replacements, updates payroll run totals/status, and marks encashments paid without a transaction. A failure between writes can leave payroll data incomplete/inconsistent. Require atomic transaction, run-state/concurrency protection, rollback/fault-injection and reprocessing tests.
- **GAP-0107 (P2, Leave encashment payslip traceability): Open.** Payroll consumes approved, add-to-payroll encashments with `payslip_id: null`, includes amounts in earnings, and marks rows paid without persisting the generated payslip ID. Encashment creation currently fails closed with `ENCASHMENT_POLICY_REQUIRED`; impact is conditional on legacy/pre-existing rows.
- Positive controls: regularization submit/approve/reject validates employee company; pending regularization uses parameterized SQL join to employees by company. Overtime approval scopes attendance through employee company and selects the CO leave type by company. Bonus create/remove validates both payroll run and employee company.
- `compoff_records` is schema-only/dormant in searched executable paths; active overtime-to-comp-off credits leave_balances instead. Employee exit/FnF helper remains unmounted/unreferenced and company-blind; do not wire before adding company context/ownership checks.
- Employee-shift query ownership remains open under GAP-0094. Salary structure ownership remains open under GAP-0081.
- No tests executed; no app code, DB, SQL/DDL, migration, deployment, payment, credentials or customer data changed. `main` untouched; full audit In Progress.


## Cycle 01 Phase 52 — Remaining scalar references and mounted route paths (2026-11-30)

- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-52.md`.
- **GAP-0108 (P1, Audit-log list company isolation): Open — source-confirmed.** Mounted `GET /api/v1/audit-logs/` list/count query builds optional filters without `company_id = req.user.companyId`; the same router's export and individual-record endpoints do include the company predicate. Require unconditional authenticated company scope for list/count and two-company tests.
- **GAP-0046 P1 revalidated:** normal employee create/update still accepts caller-supplied department, designation, branch and reporting-manager IDs without same-company parent validation. Bulk import's company-filtered lookup maps are a positive control only for that separate path.
- **GAP-0102 P2 revalidated:** migration inventory follows company-owned columns and declared validated FKs; it cannot certify scalar logical references without a declared FK. Examples include employee organization IDs, `expense_claims.payslip_id`, `compliance_files.filing_id`, audit user/record IDs, announcement-read user ID and survey employee ID. Inventory remains `inventoryOnly: true`, `copyAllowed: false`; no inventory/database run.
- Expense claim detail uses same-company scope, but makes same-company claims readable to every user with `expenses.view`; whether this is intended HR visibility remains pending authoritative role-matrix review. No new gap assigned.
- Compliance filing reads/writes are company-filtered. `compliance_files` is schema-only in the inspected mounted compliance path; no writer/reader or file CRUD route was found.
- Announcement `markRead` controller/service helper lacks company/audience validation, but the standard server mounts a different config/test router and does not wire that controller. Treat as dormant/unwired until an active caller is found. Survey routes/module were not found in the inspected standard module tree/server route list; retain GAP-0093 and do not classify dormant schema as active API.
- Backup helper still conflates its `companyId` argument with Central `tenants.id`; the scheduler was previously found unmounted and schema-field mismatched under GAP-0076/GAP-0077. Revalidated as dormant-risk; do not activate before resolving Central tenant vs operational company identity.
- Exact starting commit `281751c2bb73fb513e478ab58b5ac3c199af31a1` returned no combined CI status entries and no commit-associated PR workflow runs. No tests were executed. Source audit and implementation planning remain In Progress. `main` untouched; no application or database changes.


## Cycle 01 Phase 53 — Payroll reimbursement and audit writer trace (2026-11-30)

- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-53.md`.
- **GAP-0108 P1 remains Open:** audit-log list/count still lacks authenticated company scope; Phase 53 writer review does not change this read-side defect.
- **GAP-0046 P1, GAP-0102 P2 and GAP-0107 P2 remain Open.**
- Expense `expense_claims.payslip_id` and `reimburse_in_payroll` are schema/blueprint candidates only in the inspected backend: payroll `processRun` reads leave encashments and bonuses, not expense claims, and does not write expense reimbursement fields. Whether this is deferred or a launch requirement is Unknown / Not Verified; no gap ID added pending owner product-scope decision.
- Active employee, attendance, automation/KYC and employee-update-request audit writers inspected in this batch set company and actor IDs. Generic `shared/utils/auditLog.js` omits company ID and writes field names inconsistent with current Prisma schema; no branch-local caller was established, so treat as legacy/dormant, not active.
- Automation index mounts root automation and KYC routers; their KYC audit helper writes company and user IDs. Standard notification event notifier calls service `create` with company context and stakeholder IDs from company-filtered user queries. The controller's mark-read methods remain unmounted by standard HTTP routes.
- Payroll integration test and WebSocket scope test inspected but not executed. Payroll integration test does not cover expense reimbursement linkage. No database or runtime operation performed; `main` untouched.

## GAP-0109 — Superseded duplicate of GAP-0091 (KYC employee link ownership)

- **Priority:** P1
- **Status:** Superseded — duplicate of canonical GAP-0091; no separate remediation item
- **Module / stream:** Automation / KYC; Central-to-operational identity boundary
- **Evidence:** `backend/modules/automation/kyc/kyc.routes.js`, `backend/modules/automation/automation.routes.js`, `backend/shared/utils/centralDb.js::linkKycToEmployee`, `backend/modules/automation/index.js`, `backend/server.js`, and `backend/prisma/central.prisma::central_kyc_records`. Detailed trace: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-54.md`.
- **Finding:** Both registered KYC link handlers accept a request-supplied `employeeId`, verify the KYC record under the authenticated Central tenant, and persist the employee UUID. Neither verifies that the employee exists in the operational database under `company_id = req.user.companyId`. The Central record stores `employee_id` without an operational `company_id`; there is no cross-database FK. Tenant scoping alone does not establish same-company ownership in a workspace with multiple legal companies.
- **Impact:** A KYC record can be linked to an employee UUID from another operational company in the same workspace, or to a nonexistent employee. The stored link does not independently preserve which operational company owns it.
- **Required fix:** Validate employee ID + authenticated company ID against the operational DB before linking; reject deleted/missing/foreign-company employees; define and persist explicit company context for the Central link; apply the same contract to both route paths or safely consolidate the duplicate legacy handler.
- **Acceptance tests:** same-company link succeeds; foreign-company, nonexistent and deleted employee IDs fail; KYC record from another Central tenant fails; multi-company workspace link preserves company identity; both effective route paths enforce identical authorization.
- **Verification:** Static source audit only. No runtime request or tests executed. No database operation performed.

## GAP-0110 — Tenant payment signature failures lose Central billing-event attribution

- **Priority:** P2
- **Status:** Open — source-confirmed
- **Module / stream:** Platform Billing / Central billing security events
- **Evidence:** `backend/shared/services/billingLogger.js::logInvalidSignature`, both call sites in `backend/modules/platform/payment.controller.js::verifyPayment` and `verifySubscription`, and `backend/prisma/central.prisma::billing_events`. Detailed trace: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-55.md`.
- **Finding:** The generic billing logger accepts `tenantId` and stores it in nullable `billing_events.tenant_id`, but `logInvalidSignature` does not accept/forward it. Both tenant payment verification handlers have already resolved `tenantId` when they call the wrapper, but pass only gateway and request. The event is therefore persisted with `tenant_id = null`.
- **Impact:** Rejected signature attempts cannot be reliably attributed to the affected tenant through the Central billing-event tenant index/filter, weakening tenant-specific security investigation and audit history.
- **Required fix:** Accept/forward `tenantId` in `logInvalidSignature`; pass the resolved Central tenant UUID from both call sites. Preserve null only for deliberately global events. Keep sensitive signature/secret/payment credentials out of metadata.
- **Acceptance tests:** Invoice verification invalid-signature event persists correct tenant UUID; subscription verification invalid-signature event persists correct tenant UUID; explicit global event remains nullable; metadata sanitizer removes sensitive keys.
- **Verification:** Static source audit only. No tests or database operations executed.


## Phase 56 revalidation — 2026-11-30

- **GAP-0108 P1 remains Open:** mounted audit-log list/count query still lacks unconditional authenticated `company_id` scope; export/detail remain company-scoped positive controls. Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-56.md`.
- **GAP-0095 P1 remains Open:** platform admin guard accepts JWT-derived `role === 'super_admin'` as an alternative to Central `is_platform_admin` identity.
- **GAP-0100 P1 remains Open:** subscription admin routes use JWT role-name `restrictTo` checks and accept a target `tenantId`; full actor/target-tenant contract still requires review.
- **GAP-0102 P2 remains Open:** scalar logical-reference coverage remains incomplete; Phase 50's 29-model candidate list is not a certified manifest.
- Phase 56 did not assign a duplicate/new gap. Operational audit writers inspected in employee, employee-update-request, attendance, leave and automation paths include company and actor context; legacy generic `shared/utils/auditLog.js` remains unverified/dormant.


## Phase 57 revalidation — 2026-11-30

- **GAP-0024 P1 remains Open:** mounted recruitment feedback route has authentication only; feedback service does not prove interview company ownership or assigned-interviewer authorization.
- **GAP-0094 P1 remains Open:** attendance shift lookup reads employee-shift assignment by employee ID/effective dates without explicit shift-company predicate; settings writer has positive same-company validation.
- **GAP-0106 P1 / GAP-0107 P2 remain Open:** payroll multi-write process lacks an encompassing transaction; consumed leave encashments are marked paid without generated payslip linkage.
- FnF service remains dormant/unwired in the inspected standard employee routes; compliance-file CRUD writer/reader was not established. Do not classify dormant candidates as active API defects.
- Phase 57 assigned no duplicate/new gap ID. Full expected-reference ledger remains incomplete under GAP-0102.


## Phase 58 revalidation — 2026-11-30

- **GAP-0026:** Training service now has company-owned training/employee checks on nomination, attendance, feedback and self-service reads; existing tests cover selected negative cases. Retain Fixed — Awaiting CI/E2E until exact-head tests and complete lifecycle verification.
- **GAP-0027 P1 remains Open pending full verification:** asset allocate/by-employee paths contain company checks and return first resolves company-owned asset; return does not independently verify the active allocation's employee company and schema integrity still needs corruption tests.
- **GAP-0028 P1 revalidated:** expenses upload route uses unbounded Multer memory storage with no content filter; service does not invoke ClamAV.
- **GAP-0046 P1 strengthened:** expense claim creation writes caller's `req.user.employeeId` without passing/validating `req.user.companyId` in the service. Company-owned employee reference remains schema-level concern.
- **GAP-0083 P1 revalidated:** claim approval scopes claim to company but updates caller-supplied expense item IDs without verifying `item.claim_id`; selected writes are not one transaction. Defensive employee-summary reload lacks repeated company predicate.
- **GAP-0084 P2 revalidated:** asset create writes caller-supplied `branchId` without same-company active-branch lookup.
- **GAP-0105 P2 revalidated:** training create writes `trainer_employee_id` and `target_dept_id` without same-company active ownership validation.
- Notification announcement-read controller/helper remains unmounted in inspected server tree; FnF remains dormant. Do not classify dormant code as active endpoint defect.
- OTT tenant binding remains a follow-up candidate, not a confirmed gap. No new gap ID assigned in Phase 58.


## GAP-0111 — OTT tenant-switch token is not bound to authenticated user or target membership

- **Priority:** P1
- **Status:** Open — source-confirmed identity/tenant binding defect; live exploitability not runtime-tested
- **Module / stream:** Authentication / cross-domain tenant switch
- **Evidence:** `backend/modules/auth/auth.routes.js::POST /ott/create` and `POST /ott/exchange`; `backend/shared/middleware/auth.js`; `backend/shared/utils/tenantResolver.js`; `backend/server.js`; `frontend/src/pages/auth/SmartLoginPage.jsx::redirectWithOTT`. Detailed trace: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-59.md`.
- **Finding:** Authenticated OTT creation accepts body-supplied `userId`, `subdomain` and `accessToken`, checks only presence, and stores them without comparing `userId` to `req.user.id`, binding a verified Central tenant + operational company, validating approved target membership, or verifying token claims. Unauthenticated exchange ignores the stored subdomain, queries the current request DB by `userId` alone, and can sign fresh tokens for a matching active row without proving the creator has that membership. If no user is found or no DB is attached, it returns the client-supplied access token without verifying it in this handler. The OTT record itself contains no immutable tenant/company identity.
- **Impact:** A caller who can seed an OTT with another active user's ID may be able to cause the exchange request to mint a session for that user in the destination database context. This bypasses the approved requirement that company switching must verify explicit active/approved membership. Live exploitability is not asserted until controlled tests.
- **Required fix:** Bind creation to authenticated principal; resolve target using trusted server-side selection; persist Central tenant ID + operational company ID + user ID + audience/expiry; revalidate active approved membership and exact tenant/company at exchange; never return a client-supplied token fallback; use atomic cross-replica one-time consumption.
- **Acceptance tests:** creator/user mismatch; cross-tenant and wrong-subdomain exchange; unauthorized/revoked company membership; missing/inactive user; replay/expiry; legitimate same-user company switch; multi-instance atomic consumption.
- **Verification:** Static source audit only. No tests or runtime requests executed.


## Phase 60 revalidation — 2026-11-30

- No new gap ID assigned. `compoff_records`, surveys, `sync_conflict_logs` and `training_certificates` exist in operational Prisma schema, but no active writer/reader was established in the inspected standard module tree; classify as schema-only/unwired until a full caller search confirms otherwise.
- `announcement_reads` helper/controller remains unmounted in inspected standard server routes and is already covered by dormant hazard GAP-0085 P3.
- Operational and Central `backup_config` models coexist; inspected backup helper reads Central model and compares `backup_time` while Central schema declares `schedule_time`. This remains under GAP-0050/GAP-0052/GAP-0006; no duplicate.
- GAP-0102 remains open: migration/reference manifest must explicitly classify dormant, opaque and global IDs instead of assuming every Prisma scalar is an active company relation.


## Phase 61 revalidation — 2026-11-30

- **GAP-0095 P1 broadened/revalidated:** the same JWT role-name fallback (`req.user.role === 'super_admin'`) exists in `admin.routes.js::superAdmin`, `plans.routes.js::superAdmin`, and `brand.routes.js::requireDocumentReviewer`. These are one root cause; all three guards must rely only on trusted Central platform-admin identity.
- **GAP-0100 P1 revalidated:** subscription administration uses JWT role-name `restrictTo('super_admin', 'Admin')` and caller-supplied `:tenantId` to set tenant RLS context. Tenant RLS is not authorization; target tenant must be bound to a verified platform-admin or authenticated self-service context.
- Fixing only the main admin router is insufficient; Plans and document-review routers have separate duplicated guards. No new gap ID assigned.


## GAP-0112 — Attendance and Leave audit writers use a non-existent Prisma field

- **Priority:** P2
- **Status:** FIXED — schema-valid audit payloads, explicit failure reporting and exact-head CI verified (2026-12-19).
- **Module / stream:** Attendance / Leave / operational audit trail
- **Evidence:** `backend/modules/attendance/attendance.service.js::bulkMark`; `backend/modules/attendance/attendance.controller.js::bulkMark`; `backend/modules/leave/leave.service.js::manualAccrue`; `backend/modules/leave/leave.controller.js::manualAccrue`; `backend/prisma/schema.prisma::audit_logs`; `backend/test/attendance-tenant-ownership.test.js`; `backend/test/leave-company-scope.test.js`. Exact code/test head `c8fddd5fbcbce3bd2606ef204bd22292ab55b613`.
- **Finding at discovery:** The original audit found an invalid `meta` field in the writers and silent/best-effort error handling. The current branch already serializes event details into the declared `new_values` field; the remaining defect was that Attendance silently swallowed audit-store failure and Leave only logged it without surfacing the result to the caller.
- **Impact:** An audit-store outage can still leave the business operation completed without a corresponding audit row. This is now explicit and observable; the business operation is intentionally not rolled back after partial attendance/balance writes.
- **Correction:** Both writers use schema-declared `new_values` JSON and preserve `company_id`, authenticated `user_id`, module/action and record attribution. Both now log structured audit-write failures and return `auditLogFailed`; the controllers return an explicit warning message while preserving the completed business operation. No Prisma schema field was added.
- **Acceptance / verification:** Tests assert the schema-valid payload, absence of `meta`, company/user attribution and JSON event details for both writers. Failure tests inject audit-store errors and verify attendance/balance changes remain completed while `auditLogFailed=true` is returned. Exact-head Backend Tests run `50425673422` (#4019): **845 passed, 0 failed, 0 skipped**; Frontend Build run `50425673386` (#979): **passed**; Tenant Migration PostgreSQL Integration run `50425673331` (#3360): **passed**. This is a source/application closure; no production migration or deployment was performed.
## Phase 62 revalidation — 2026-11-30

- **GAP-0110 P2 remains Open:** Razorpay invalid-signature wrapper and both call sites omit already-resolved Central tenantId; Central billing_events also has no actor-principal field. Stable actor attribution remains a design-contract decision.
- **GAP-0095 P1 remains Open:** three duplicated platform guards accept JWT role `super_admin`; this also affects administrative tenant migration history/preview routes protected by the main admin router.
- **GAP-0100 P1 remains Open:** subscription admin routes accept tenant Admin/super_admin and caller-selected tenant IDs.
- **GAP-0099 P2 remains Open:** public branch-link request accepts targetTenantId without authenticating/authorizing target control; GSTIN/PAN match alone is not authorization.
- **GAP-0108 P1, GAP-0109 P1, GAP-0111 P1 and GAP-0046 P1 remain Open** as recorded in prior phase reports.
- Central tenant migration job actor attribution remains email-only (`requested_by_email`); no stable actor UUID contract has been owner-approved, so no additional gap was assigned.
- Phase evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-62.md`. Documentation-only; no tests executed.


## Phase 63 revalidation — 2026-11-30

- **GAP-0095 P1, GAP-0100 P1, GAP-0099 P2** revalidated against mounted route files and `backend/server.js` route mounts. No duplicate root-cause IDs added.
- **GAP-0108 P1, GAP-0110 P2, GAP-0112 P2** revalidated. Phase 63 confirms active KYC root/nested routers and Central billing event writer/call-site inventory.
- Central `billing_events` currently has one application writer (`billingLogger.log`); the only observed application calls are two invalid-signature Razorpay handlers. No successful billing lifecycle producer was found in inspected branch source. Treat expected event taxonomy as an owner-approved design decision, not a numbered gap until scope is approved.
- Central `billing_events` has no actor principal field; migration jobs persist requester email only. Actor namespace/retention remains an owner decision. Central document review has positive reviewer UUID attribution.
- Phase evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-63.md`. Documentation-only; no tests executed.


## Phase 64 revalidation — 2026-11-30

- **GAP-0061 P1 remains Open:** branch-source inspection confirms the KYC queue is a module-local in-memory array; `startWorker()` only logs and does not reclaim persisted tasks. Per-process concurrency is not global across replicas. Durable claims/leases, stale-task recovery, idempotent retry and graceful shutdown remain required.
- **GAP-0088 P1 strengthened, remains Open:** the mounted root Automation task list/detail endpoints require authentication and company scope but do not enforce HR/module permission/task creator. `fmtTask()` returns `result_data` even for list responses; the worker persists a review payload containing UID/reference identifiers, name, DOB, contact fragments, address components, photo data and share code. Restrict access and minimize/expire sensitive payloads; add safe-response and negative authorization tests.
- **GAP-0089 P1 remains Open:** root Automation cancellation updates by task ID only, without company or actor predicate. Add same-company and authorized-caller checks.
- **GAP-0076 P1 remains Open:** standard `server.js` starts Automation queue and Billing cron but does not start `backupService.scheduleAll()`. External scheduler/infrastructure backup remains Unknown.
- Billing cron writes Central invoices and tenant suspension state under Central platform-admin RLS; it does not call `billingLogger`. Manual renewal and duplicate invoice protection are present in source. Timezone/replica execution remains runtime/deployment Unknown.
- KYC queue DB URL fallback differs between root and nested KYC start routes; if no URL is supplied, queue passes a null DB helper and worker creates default PrismaClient. Effective datasource binding is configuration-dependent and requires resolver/environment trace; no cross-tenant incident is asserted and no new ID is assigned yet.
- Phase evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-64.md`. Source-only; no tests or runtime requests executed.

## GAP-0113 — KYC worker datasource propagation

- **Priority:** P1
- **Status:** Source defect FIXED on PR #24; deployment-topology/runtime acceptance remains open.
- **Module / stream:** Automation / Aadhaar KYC in-process queue and worker / tenant database routing.
- **Evidence:** `backend/shared/middleware/tenant.js::resolveTenantDB/getTenantDB`; `backend/modules/automation/automation.routes.js::POST /kyc/start-otp`; `backend/modules/automation/kyc/kyc.routes.js::POST /start-otp`; `backend/modules/automation/automation.queue.js::runWorker`; `backend/modules/automation/kyc/kyc.worker.js::run/pollForInput`.
- **Original finding:** Tenant middleware resolved the classified, ready tenant storage target and attached its Prisma client as `req.db`, but the KYC routes tried to recover the URL from undocumented Prisma `_datasources` internals. The nested route also fell back to `DATABASE_URL` / `DEV_TENANT_DATABASE_URL`. The queue constructed a second Prisma client from that URL. A wrong or unavailable fallback could send task operations to a different datasource than the one that created the task. The worker task helper paths also needed explicit company predicates. No deployed cross-tenant read or data disclosure was demonstrated.
- **Fix on PR #24:** Both mounted KYC start routes now pass the exact middleware-resolved `req.db` object to the in-process queue. The queue no longer reads private Prisma state, accepts URL-only payloads, falls back to generic environment URLs, or constructs a second Prisma client. `runWorker` fails closed without a DB handle and company ID; worker status updates, input polling, logs and screenshots are scoped through the same client and task/company predicates. The queue does not disconnect the middleware-owned cached client.
- **Verification:** Exact code/test head `54b28ae6cac397672d833eecd73297c1d56dcd8e`; Backend Tests run `49968840900`: **768 passed, 0 failed, 0 skipped**; Tenant Migration PostgreSQL Integration run `49968840950`: **passed**. Unit coverage proves URL-only queue payloads are rejected, both mounted routes pass the exact middleware-resolved DB object, the nested route checks context before task creation, and the worker rejects missing DB context. Existing restricted-role PostgreSQL integration coverage proves cross-company task IDs cannot be updated or receive logs/screenshots.
- **Remaining acceptance:** Runtime tests across shared schema, dedicated schema, dedicated database, external-cloud and customer-local topologies were not run. The current queue remains process-local and is not a durable distributed worker queue. UIDAI automation remains disabled by its release gate.
- **Disposition:** The source-confirmed datasource propagation defect is fixed for the current in-process queue implementation. Keep deployment-topology and future multi-process queue verification as an explicit residual; do not describe this as a complete Operational tenant-isolation certification. Issue #18 remains OPEN P0.


## Phase 65 revalidation — 2026-11-30

- Added GAP-0113 P1 for KYC worker datasource propagation: request middleware resolves tenant-specific storage, but both mounted KYC routes attempt to recover the URL through undocumented req.db._datasources and fall back to global environment variables. The queue creates a second Prisma client for worker task reads/writes.
- The root route falls back to DEV_TENANT_DATABASE_URL; nested KYC falls back to DATABASE_URL then DEV_TENANT_DATABASE_URL. Operational Prisma schema datasource default is DEV_TENANT_DATABASE_URL.
- No runtime cross-tenant access was demonstrated; the risk is wrong-database routing and potential task ID access without company scope. Runtime behavior/deployment environment remains unverified.
- Existing GAP-0061, GAP-0088 and GAP-0089 remain separate and open. No existing gap closed.
- Phase evidence: cycles/CYCLE-01-SOURCE-AUDIT-PHASE-65.md. Source-only; no tests executed.

## Phase 66 revalidation — 2026-11-30

- Operational audit writer inventory revalidated against the working-branch tree: active writers remain Employees, Employee Update Requests, Attendance, Leave, root Automation/KYC and nested KYC. Audit Logs and Dashboard paths are readers; the generic legacy audit helper remains dormant in inspected caller context.
- GAP-0112 P2 remains Open for Attendance/Leave writers using the non-existent Prisma meta field. GAP-0108 P1 remains Open for Audit Logs list/count company scoping.
- Central billing_events remains one writer (billingLogger.log) with two observed invalid-signature Razorpay call sites; GAP-0110 P2 remains Open because tenantId is not forwarded. Successful billing lifecycle event taxonomy remains an owner decision.
- payment_webhook_events has one active writer path in payment.controller.handleWebhook. Inbox operations use withPlatformAdminRLS; settlement uses tenant-scoped transactions and conditional state transitions. No new functional defect was assigned. End-to-end duplicate/concurrency/RLS tests are missing and should be acceptance criteria.
- Selected Central raw SQL writes in platform.service, plans.service and admin.routes use withPlatformAdminRLS; tenant provisioning seed writes use a separate tenant DB transaction. Migration preview remains email-attributed only, as previously recorded.
- GAP-0113 P1 remains Open; Phase 66 does not alter the KYC worker datasource propagation finding.
- Phase evidence: cycles/CYCLE-01-SOURCE-AUDIT-PHASE-66.md. Tree enumerated at 526 blobs (not truncated); source-only review; no tests executed.

## Phase 67 route authorization matrix — 2026-11-30

- Standard server mounts and all 27 discovered module route files were inventoried from the working branch; tree contained 614 blobs and was not truncated. Phase report: cycles/CYCLE-01-SOURCE-AUDIT-PHASE-67.md.
- Revalidated GAP-0095 (platform admin JWT role-name fallback), GAP-0099 (public branch-link request), GAP-0100 (subscription admin target tenant not bound to actor), GAP-0108 (audit list company scope), GAP-0109 (KYC employee company ownership), GAP-0111 (OTT identity binding), and GAP-0113 (KYC worker datasource propagation). No existing finding closed.
- Route-level middleware is not treated as proof of row ownership. Leave and Performance self-service samples derive employee identity from the token and validate company-owned employee/cycle; settings master-data mutations use setup/admin/action guards and company-scoped service methods.
- GST module routes have no route-level auth. This may be an intentional public lookup API, so no new gap ID assigned pending owner confirmation. However, GST persistence accepts request-body tenantId for optional gst_lookup_log attribution when ENABLE_GST_AUDIT_LOG=true. This attribution is caller-controlled on unauthenticated routes; derive from verified identity or keep null for anonymous requests. Public API contract and resource limits require explicit review.
- Phase 67 is a static route inventory and sampled service trace only; no runtime two-company tests or CI/tests executed.

## Phase 68 — expected-reference ledger initial classification (2026-11-30)

- Evidence: cycles/CYCLE-01-SOURCE-AUDIT-PHASE-68.md. Parsed 83 operational Prisma models and 17 Central Prisma models; compared relevant Central SQL baseline and additive migrations.
- GAP-0102 P2 remains Open. The operational schema has numerous scalar logical references without Prisma relation declarations (including employee_shifts.employee_id, leave_encashments references, payroll_bonuses references, fnf_settlements references, training employee/trainer/department references, asset branch/employee references, expense_claims references, audit/polymorphic IDs and opaque audience/interviewer ID lists). These require source-writer/reader and DDL reconciliation; schema-only/dormant references are not automatically defects.
- Single-column FKs do not enforce same-company equality. Existing GAP-0046, GAP-0084, GAP-0105 and other owner-scoped risks remain open.
- Confirmed identity naming trap: Central central_user_index.company_id and Central backup_config.company_id / tenant_db_config.company_id reference tenants.id, not operational companies.id. GAP-0103 and backup risks remain open.
- Central KYC global unique in baseline central_schema.sql is removed by 20261125_central_kyc_tenant_isolation.sql and replaced with (tenant_id, aadhaar_hash), matching central.prisma. The baseline alone is not the final schema.
- Central payment_orders tenant_id and invoice_id have SQL FKs but no Prisma relation declarations; do not mistake this for absent database FKs. Service must still enforce invoice/order tenant equality.
- No new gap ID assigned; no risk closed. No tests or runtime DB checks executed.

## GAP-0114 — Recruitment interview/offer controller-service argument mismatch

- **Priority:** P2
- **Status:** FIXED — controller/service contract, two-company PostgreSQL tests and exact-head CI verified (2026-12-19).
- **Module:** Recruitment / interviews and offers
- **Evidence:** `backend/modules/recruitment/recruitment.routes.js`, `recruitment.controller.js`, `recruitment.service.js`; `backend/test/recruitment-ownership.test.js`; `backend/test/recruitment-interview-company-ownership.integration.test.js`; `backend/test/recruitment-interviewer-company-ownership.integration.test.js`; Phase 69 trace. Exact code/test head `cd86d161b281f69bd64e5761cca5b5a1d48d8ba6`.
- **Correction:** All six mounted controller actions now pass the request-scoped Prisma client and authenticated company ID in the declared service argument order. Service reads/writes scope interview and offer targets through the company-owned candidate; feedback additionally checks the assigned active same-company interviewer. Conditional state transitions prevent overwriting decided offers.
- **Impact:** Interview retrieval/update/cancel/feedback and offer accept/decline workflows are functionally broken at the service boundary. If corrected without also adding operational company and target-object scope, the by-ID methods could expose cross-company objects; no exploit is claimed because runtime was not executed and current argument wiring is already defective.
- **Required fix:** Pass request-scoped db and authenticated operational companyId; scope interviews through candidate.company_id and offers through candidate.company_id; feedback must verify interviewer assignment/approved reviewer authority; use scoped target resolution and safe state transitions.
- **Acceptance / verification:** Controller/service argument contract tests passed; two-company PostgreSQL integration verifies Company A cannot read/update/cancel/submit feedback for Company B interviews or accept/decline Company B offers, with persisted state unchanged. Interviewer assignment/company checks are separately covered. Exact-head Backend Tests run `50425171038` (#4013): **842 passed, 0 failed, 0 skipped**; Frontend Build run `50425171082` (#973): **passed**; Tenant Migration PostgreSQL Integration run `50425171307` (#3354): **passed**. GAP-0024 interviewer authorization remains separately tracked; this closure does not close it.
- **GAP-0024 P1 remains open:** feedback authorization/assigned-interviewer/company ownership is a separate authorization concern and is not closed by correcting the parameter contract.


## Cycle 01 Phase 70 — SQL DDL / Prisma / migration control reconciliation (2026-11-30)

- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-70.md`.
- Compared 17 Central Prisma models with 17 Central bootstrap table declarations; static field-name reconciliation found no missing fields. The Central RLS completion artifact enables RLS on all 17 models. This does not prove live catalog state, PostgreSQL type/constraint equivalence or deployed-role safety.
- **GAP-0115 P1 added:** malformed PL/pgSQL dollar delimiter in `backend/db-migrations/20261125_tenant_migration_jobs.sql` line 40 and `backend/prisma/central_schema.sql` line 618. Both define the immutable migration-job trigger function with `AS $` / `$;` instead of a valid matching dollar-quote delimiter. The standalone migration transaction cannot complete; the fresh-install bootstrap fails at the function definition. No SQL was executed.
- **GAP-0003 P0 revalidated:** operational Prisma targets PostgreSQL, but the checked-in migration lock remains `provider = "mssql"` and its initial SQL uses SQL Server syntax. No canonical PostgreSQL tenant baseline/upgrade chain exists. The package `migrate` script still invokes `prisma migrate dev`; do not use it until the migration history and guarded workflow are replaced.
- Central KYC uniqueness remains baseline-plus-migration dependent: `central_schema.sql` global Aadhaar uniqueness is replaced by tenant-scoped uniqueness in `20261125_central_kyc_tenant_isolation.sql`, matching current `central.prisma`.
- Central upgrade, KYC isolation, employee link, migration-job table, provisioning lease and RLS completion remain separate migration artifacts with dependencies; a single authoritative versioned migration manifest/drift gate is still required.
- No existing finding closed. No tests, Prisma validation, SQL execution, DB catalog inspection or runtime verification. No application/schema/SQL/migration changes; `main` untouched.


## GAP-0115 — malformed PL/pgSQL delimiter in Central migration-job trigger DDL

- **Priority:** P1
- **Status:** FIXED — both upgrade migration and fresh-install bootstrap applied successfully; immutable trigger and RLS policy contract verified in disposable PostgreSQL/CI (2026-12-19).
- **Module:** Central database schema / tenant storage migration audit
- **Evidence:** `backend/db-migrations/20261125_tenant_migration_jobs.sql:37-43`; `backend/prisma/central_schema.sql:615-621`; phase report `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-70.md`.
- **Finding at discovery:** Both files previously defined `public.prevent_tenant_migration_job_mutation()` with a malformed lone-dollar body delimiter. The current branch uses the valid matching `$` delimiter in both install paths.
- **Impact:** Before correction, the standalone upgrade migration could not commit the migration-job table, indexes, RLS policy or immutable trigger; the fresh-install bootstrap failed at the same function definition.
- **Correction:** Corrected the delimiter to `AS $ ... $;` in both `backend/db-migrations/20261125_tenant_migration_jobs.sql` and `backend/prisma/central_schema.sql`; both definitions are aligned. No production database or migration was run.
- **Verification:** Backend Tests run `50425950342` (#4021) on exact documentation head `3d2052ab96c85cd5ba117c5ad5af6481ffd42a91`: **847 passed, 0 failed**. The run applied `20261125_tenant_migration_jobs.sql` on the upgrade fixture, applied `central_schema.sql` to a fresh Central database, and executed `tenant-migration-jobs-trigger.integration.test.js` (test `ok 672`) to prove INSERT succeeds and UPDATE/DELETE are rejected by the trigger. `central-rls-policy-parity.test.js` verifies RLS is enabled and the `tenant_migration_jobs_platform_admin` policy is present and gated by `jwt.claims.is_platform_admin`. Frontend Build run `50425950361` (#981) and Tenant Migration PostgreSQL Integration run `50425950402` (#3362) both passed. This closes the malformed-DDL defect; it does not claim a separate production-role deployment test.
- **No production impact is asserted:** neither artifact was executed in this audit.


## Cycle 01 Phase 71 — datasource lifecycle and Prisma client pooling (2026-11-30)

- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-71.md`.
- Revalidated **GAP-0113 P1**: tenant middleware resolves the correct storage URL but does not propagate a supported explicit datasource descriptor; both KYC start routes inspect private `req.db._datasources` and fall back to environment URLs. Queue creates a second client; worker defaults to `new PrismaClient()` if no db is supplied. No runtime cross-tenant access demonstrated.
- **GAP-0116 P2 added:** `tenant.js:getTenantDB` stores one PrismaClient per unique full datasource URL in an unbounded process-local map with no eviction, active-use tracking, disconnect-all or shutdown cleanup. Dedicated schema URLs and customer-managed DB URLs are tenant-specific, so cache/pool count can grow with distinct tenant targets. Three separate Central Prisma singleton factories also target the same Central URL. No runtime exhaustion or incident is claimed.
- Auth and platform admin temporary tenant clients generally include explicit disconnects in inspected paths; normalize cleanup with `finally` and include exceptional branches in tests.
- `tenantSessionMiddleware` remains an intentional no-op: operational tables use tenant-specific DB/schema routing; Central RLS tables use transaction-scoped helpers. No gap assigned for this design.
- GAP-0061 process-local KYC queue, GAP-0005 provisioning recovery, GAP-0088 sensitive KYC result authorization and GAP-0089 task cancellation scoping remain open.
- No existing finding closed. No tests, Prisma validation, runtime requests, DB probes, SQL/DDL/migrations, backup/restore, deployment, provider calls, payments, credentials or destructive operations. No app source/test/schema/SQL changes; `main` untouched.


## GAP-0116 — unbounded tenant Prisma client cache and connection-pool lifecycle

- **Priority:** P2
- **Status:** Open — source-confirmed unbounded client lifecycle; runtime scale impact not measured
- **Module / stream:** Tenant routing / Prisma connection pooling / process lifecycle
- **Evidence:** `backend/shared/middleware/tenant.js:19-32`; `backend/shared/utils/tenantStorageResolver.js:53-127`; `backend/shared/utils/tenantStorageConfig.js:80-112`; Central client factories in `backend/shared/utils/centralPrisma.js`, `backend/shared/middleware/auth.js:7-19`, and `backend/shared/middleware/tenant.js:33-44`.
- **Finding:** `dbPool` retains one PrismaClient per unique full database URL indefinitely. Tenant-specific schema URLs differ by the `schema` query parameter; dedicated customer databases differ by host/database credentials. The map has no upper bound, idle eviction, reference count, disconnect-all export or server shutdown cleanup. Each Prisma client has its own connection-pool lifecycle. The process also constructs three separate Central Prisma singletons for the same Central database URL.
- **Impact:** As the number of distinct paid/customer-managed tenant targets grows, cached Prisma clients and their potential connection pools can grow without bound. This can consume application memory and exhaust PostgreSQL connection capacity; the exact rate depends on traffic, Prisma pool behavior and deployment sizing. No runtime exhaustion or production incident is claimed.
- **Required fix direction:** Define a connection budget per process and per database; centralize Central client creation; implement bounded tenant-client lifecycle (for example safe idle eviction with active-use protection and explicit disconnect); cap per-client pool size where supported; expose health/metrics; add graceful shutdown that disconnects all clients. Do not evict a client while an in-flight request/job is using it.
- **Acceptance tests:** simulate many distinct schema/database URLs and prove the active client count remains bounded; verify idle eviction disconnects clients and active requests are not interrupted; verify shutdown disconnects all tenant and Central clients; assert request and KYC worker use the same resolved datasource descriptor; exercise concurrent requests across shared, dedicated-schema, dedicated-database, external-cloud and local modes; assert no fallback to global/default URLs.


## Cycle 01 Phase 72 — Employee nested-resource ownership review (2026-11-30)

- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-72.md`.
- **GAP-0117 disposition correction:** this Phase 72 finding duplicates the earlier canonical GAP-0082 (Phase 42) for the same mounted Employee nested address, education, family and previous-employment routes. GAP-0082 remains Open; GAP-0117 is Superseded and is not a separate active finding.
- Affected operations include address list/upsert/copy, education list/create/update/delete/bulk, family list/create/update/delete/bulk/nominee check, and previous-employment list/create/update/delete/bulk.
- GAP-0009 P1 (full RBAC/object ownership), GAP-0046 P1 (same-company relational integrity) and canonical GAP-0082 P1 remain open; the duplicate GAP-0117 does not create another work item.
- Positive control: Compliance `updateUAN` uses both employee ID and authenticated company ID in its update predicate. Payroll-dependent payslip reads remain an expected-reference equality test under GAP-0046/GAP-0102.
- Notifications feed controller is not mounted in standard server routes; service notifications are emitted by internal event-notifier callers with company-scoped recipient lookup. Do not classify unmounted controller body fields as an active public route.
- Employee exit/FnF service file has no active mounted caller established; retain as dormant/schema-only until route wiring is proven.
- No existing risk closed. No tests/runtime/DB/SQL/migration/deployment operations; no application source/test/schema/SQL changes; `main` untouched.


## GAP-0117 — Superseded duplicate of GAP-0082 (Employee nested-resource ownership)

- **Priority:** P1
- **Status:** Superseded — duplicate of the earlier canonical GAP-0082; do not count or track as a separate active finding
- **Module:** Employees / addresses, education, family and previous employment
- **Evidence:** `backend/modules/employees/employees.routes.js` nested routes at lines 217-298; `backend/modules/employees/employees.extended.controller.js` handlers around lines 132-290; `backend/modules/employees/employees.extended.service.js` address, education, family and previous-employment services around lines 188-545; phase report `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-72.md`.
- **Finding:** The request path supplies `req.params.id` as employeeId. Route middleware authenticates the caller and checks Employees module/view/edit permissions, but does not bind that employee ID to `req.user.companyId`. The controller does not perform a parent employee ownership lookup and does not pass companyId. Services query child rows by `employee_id` only and create child rows with the supplied employee ID. Update/delete methods constrain child ID plus employee ID but still do not prove the parent employee belongs to the caller's company.
- **Affected operations:** address list/upsert/copy-local; education list/create/update/delete/bulk replace; family list/create/update/delete/bulk replace/nominee check; previous-employment list/create/update/delete/bulk replace.
- **Impact:** In shared operational schema storage, a user with the required Employees permission and knowledge of a foreign employee UUID may read or mutate that employee's nested records. This also applies to multiple legal companies sharing one tenant's dedicated schema. Family data includes sensitive personal/family/nominee details. No runtime exploit or production access is claimed.
- **Required fix:** Pass authenticated companyId to each nested service; resolve parent employee with `id + company_id` before all reads/writes; perform parent and child checks in one transaction where practical; bind child updates/deletes to both parent and child IDs; never trust request-supplied company ID; return 404/403 for foreign or missing objects.
- **Acceptance tests:** two-company same-schema fixture; negative tests for every affected GET/POST/PUT/DELETE/bulk/nominee-check route using a foreign employee UUID; assert no returned data and no mutation/insert; verify same-company success; test child-ID substitution across employees; run against shared public schema and Paid multi-company dedicated schema.
- **Related risks remain separate:** GAP-0009 P1 full RBAC/object ownership and GAP-0046 P1 same-company relational integrity remain Open.


## Cycle 01 Phase 73 — Payroll and Expenses scalar-reference review (2026-11-30)

- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-73.md`.
- **GAP-0046 P1 revalidated:** Expenses claim creation inserts the token employeeId without companyId validation; Payroll employee salary assignment validates employee company but does not validate that the supplied salary_structure_id belongs to the same company.
- **GAP-0083 P1 revalidated:** Expense approval validates the parent claim but updates caller-supplied item IDs by item ID alone without verifying item.claim_id matches claimId; item and claim writes remain non-transactional.
- **GAP-0028 P1 revalidated:** Expenses receipt upload uses unbounded Multer memory storage, no file filter and no ClamAV scan. The mounted upload route also lacks an explicit Expenses permission guard; expected permission policy needs owner confirmation.
- **GAP-0102 P2 revalidated:** Payroll bonus/run/employee, payslip/run/employee and salary/employee/structure same-company relationships are not all enforced by schema constraints or every reader.
- **GAP-0106 P1 and GAP-0107 P2 remain open:** payroll multi-write processing lacks an encompassing transaction; consumed leave encashments are not linked to generated payslip IDs.
- Positive controls: Payroll run lookups use id + company_id; bonus writer validates run and employee; bonus removal validates run/bonus/employee; salary structure CRUD is company-scoped; Expenses parent approval/rejection lookups scope through employee.company_id.
- No new gap ID assigned; no existing risk closed. No tests/runtime/DB/SQL/migration/deployment operations. No app source/test/schema/SQL changes; `main` untouched.


## Cycle 01 Phase 74 — Recruitment, Training, Assets and Attendance references (2026-11-30)

- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-74.md`.
- **GAP-0102 P2 revalidated:** Recruitment requisition create/update copies department_id, designation_id and branch_id without same-company validation; candidate conversion propagates requisition department/designation into employee records.
- **GAP-0114 P1 revalidated:** six Recruitment interview/offer controller methods still omit req.db when calling services that require db first. Intended service methods also need candidate/company scope; argument wiring alone is not sufficient.
- **GAP-0024 P1 revalidated:** interview feedback lacks explicit interview company ownership and assigned-interviewer authorization.
- **GAP-0105 P2 revalidated:** Training create copies trainer_employee_id and target_dept_id without same-company validation. Selected nomination/attendance/feedback writers validate training and employee company.
- **GAP-0084 P2 revalidated:** Asset create copies branch_id without same-company active-branch validation.
- **GAP-0027 P1 revalidated:** Asset return scopes asset but active allocation lookup/update does not independently verify allocation employee company.
- **GAP-0094 P1 revalidated:** Attendance check-in/check-out resolve employee-shift assignment by employee ID/effective date without explicit shift.company_id predicate.
- **GAP-0112 P2 revalidated:** Attendance bulkMark still attempts nonexistent audit_logs.meta and swallows the failure.
- Positive controls: Recruitment postJob/candidate creation validate company-owned parents; Training nomination/attendance/feedback validate employee company; Asset allocate validates asset + employee; Attendance regularization list joins employees with company predicate.
- No new gap ID assigned; no existing finding closed. No tests/runtime/DB/SQL/migration/deployment operations. No app source/test/schema/SQL changes; `main` untouched.


## Cycle 01 Phase 75 — onboarding draft and actor-reference review (2026-11-30)

- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-75.md`.
- **GAP-0118 P2 added:** mounted onboarding draft save-step accepts optional request-body employeeId and writes it to employee_onboarding_draft.employee_id after scoping only the draft company. It does not validate that the employee belongs to the same company. Prisma has only a single-column employee FK; no company equality constraint. Cross-company draft-to-employee association and migration-copy integrity risk; no direct employee disclosure is asserted.
- **GAP-0046 P1 / GAP-0102 P2 revalidated:** onboarding draft employee_id is an active same-company reference. TDS self-service relies on JWT employeeId and the users.employee_id ↔ users.company_id invariant; TDS service itself does not re-check employee company.
- Employee update-request submit/approval paths positively validate employee id + company_id and scope audit logs by company; actor user ID comes from authenticated req.user.id.
- Event-notifier active recipients are company-filtered; WebSocket delivery checks Central tenant + operational company. Legacy in-app feed controller and compliance-file/survey references remain unmounted/dormant pending caller evidence.
- No existing risk closed. No tests/runtime/DB/SQL/migration/deployment operations; no app source/test/schema/SQL changes; `main` untouched.


## GAP-0118 — onboarding draft employee reference lacks same-company validation

- **Priority:** P2
- **Status:** FIXED — same-company employee binding, malformed UUID rejection, serializable save and migration-inventory cross-reference checks verified (2026-12-19).
- **Module:** Employees / onboarding drafts / tenant migration inventory
- **Evidence:** `backend/modules/employees/employees.routes.js:83-94`; `backend/modules/employees/employees.extended.controller.js:56-83`; `backend/modules/employees/employees.extended.service.js:117-141`; `backend/prisma/schema.prisma`, `model employee_onboarding_draft`; phase report `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-75.md`.
- **Finding at discovery:** Mounted `POST /drafts/:draftId/step/:step` accepts optional `employeeId` from the request body. The current service now resolves the employee by `id + company_id + deleted_at IS NULL` and active employment status before assigning the link.
- **Schema:** `employee_onboarding_draft.company_id` is scalar; `employee_id` is optional and has a single-column FK to `employees.id`. The FK proves existence, not company equality.
- **Impact:** An authenticated caller with Employees create permission can associate a company-owned onboarding draft with another company's employee in the same operational schema. This creates an invalid ownership graph and may misdirect onboarding/KYC reconciliation or break tenant migration/copy assumptions. No direct foreign employee record read or mutation is established by this writer alone.
- **Correction:** `saveStep` validates employeeId as a UUID before any Prisma call; resolves an active, non-deleted employee scoped to the authenticated company; then reads and updates the company-owned draft in one Serializable Prisma transaction. The final conditional update must affect exactly one company-owned draft row. The controller returns HTTP 400 for malformed UUIDs. Foreign/missing/inactive employees fail closed. No request-supplied company ID is trusted.
- **Verification:** Unit tests cover foreign/inactive employee rejection before draft writes, valid same-company link, malformed UUID rejection before database access, and Serializable transaction configuration. Disposable PostgreSQL integration `employee onboarding drafts cannot link an employee from another company in shared PostgreSQL` proves malformed UUID rejection, Company A cannot attach Company B's employee, and Company A can attach its own active employee. The tenant migration inventory PostgreSQL integration now includes a company-A onboarding draft referencing company-B employee and verifies that this cross-tenant reference is reported as a blocker. Exact code/test head `d6662b87d1f5c9deea0088e7e6f38610a19e4d2c`: Backend Tests run `50427124704` (#4026) **849 passed, 0 failed, 0 skipped**; Frontend Build run `50427124707` (#986) **passed**; Tenant Migration PostgreSQL Integration run `50427124678` (#3367) **passed**. No production/customer database or deployment was used.
- **Related risks remain separate:** GAP-0046 P1 same-company relational integrity and GAP-0102 P2 expected-reference/migration inventory remain Open.


## Cycle 01 Phase 76 — expected-reference manifest and inventory boundary (2026-11-30)

- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-76.md`; draft manifest `38_EXPECTED_REFERENCE_MANIFEST_DRAFT.md`.
- Created a consolidated expected-reference manifest draft from the Phase 68 ledger and Phases 72–75 active writer/reader deltas. It is not a migration-ready allowlist.
- Corrected Phase 68 operational model count: current operational Prisma schema has 82 model declarations, not 83; the earlier count included the scalar field named `model` inside `assets`. Central schema has 17 model declarations. Erratum appended to Phase 68 report.
- Revalidated inventory boundary: read-only, `inventoryOnly=true`, `copyAllowed=false`; direct company roots and validated FK-dependent paths are classified, but scalar/no-FK, JSON, polymorphic and cross-database references remain outside the FK graph.
- Inventory does not consume the manifest and does not prove same-company equality for single-column FKs. PostgreSQL integration test is conditional on `TENANT_MIGRATION_TEST_DATABASE_URL`; no tests or CI run performed.
- GAP-0102 remains open; GAP-0115, GAP-0116 and GAP-0118 remain open. GAP-0117 is superseded as a duplicate of GAP-0082. No new gap ID assigned and no existing risk closed.
- No tests/runtime/DB/SQL/migration/deployment operations. No application source/test/schema/SQL changes. `main` untouched.


## Phase 77 — independent gap consistency and duplicate review (2026-11-30)

### Duplicate / superseded ID dispositions

- **GAP-0041 → GAP-0003:** duplicate tracking ID for the same PostgreSQL operational migration-baseline defect (MSSQL lock/history versus PostgreSQL datasource). GAP-0003 P0 is canonical; GAP-0041 is Superseded. Preserve the historical ID in phase records but do not create a separate roadmap task.
- **GAP-0117 → GAP-0082:** Phase 72 re-discovered the same mounted Employee nested-resource ownership defect already recorded in Phase 42. GAP-0082 P1 is canonical; GAP-0117 is Superseded. Phase 72 source evidence remains useful, but no second remediation task is required.
- **GAP-0053 → GAP-0035:** backup dump encryption issue is consolidated under GAP-0035.
- **GAP-0054 → GAP-0034:** notification settings route mismatch is consolidated under GAP-0034.
- **GAP-0059 → GAP-0032:** salary-components endpoint is the remaining onboarding API residual.
- **GAP-0052 expands GAP-0006:** retain its Central/MinIO backup coverage evidence as scope under the backup/restore umbrella; do not create a duplicate top-level implementation stream.
- **GAP-0030:** Superseded / Not a defect under the frozen architecture; operational business tables use tenant DB/schema routing plus company_id filters, not operational RLS.
- **GAP-0033:** Superseded at source level because matching document upload/list/download/review routes now exist; runtime storage/review verification remains a separate acceptance item.
- **GAP-0104 remains distinct from GAP-0102:** GAP-0104 tracks active Recruitment requisition create/update writer validation; GAP-0102 tracks the completeness of the expected-reference/migration inventory. Both are required in the roadmap.
- **GAP-0081 remains distinct from GAP-0046:** GAP-0081 is the specific Payroll salary_structure_id writer/read-path defect; GAP-0046 is the broader same-company relational-integrity umbrella.
- **GAP-0086 remains distinct from GAP-0102:** GAP-0086 tracks active Reports/Compliance payslip reader scoping; GAP-0102 tracks manifest coverage.
- **GAP-0093 remains distinct from GAP-0085:** GAP-0093 is feature wiring/launch-scope absence for communication/surveys; GAP-0085 is a dormant announcement-read helper that must not be wired without ownership checks.

### Phase 69–75 cross-reference corrections

- Phase 72's Employee nested-resource finding is now linked to canonical GAP-0082; GAP-0117 is superseded.
- Phase 73 salary-structure validation is tracked under GAP-0081 as well as the broader GAP-0046/GAP-0102 integrity work. Payroll report/Compliance payslip reads by payroll_run_id without employee-company filtering are tracked under GAP-0086.
- Phase 74 Recruitment requisition department/designation/branch writer validation is tracked under GAP-0104 and GAP-0102 (distinct scopes).
- Phase 75 confirms GAP-0093 communication/survey routes remain unmounted; announcement-read helper remains dormant under GAP-0085.
- These corrections do not close any canonical open finding. Acceptance criteria remain required.


## GAP-0119 — migration inventory double-counts nullable references as orphan rows

- **Priority:** P2
- **Status:** FIXED — PostgreSQL regression coverage confirms nullable references and non-NULL dangling references are classified separately (2026-12-19).
- **Module:** Platform / tenant migration inventory
- **Evidence:** `backend/modules/platform/tenantMigrationInventory.js`, `buildDependentInventoryQuery()` lines 108–121; `backend/test/tenant-migration-inventory.integration.test.js` lines 44–47, 84–88 and 113–117; Phase 78 report `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-78.md`.
- **Finding at discovery:** The dependent inventory SQL counted a missing joined root as an orphan even when the child FK itself was NULL. It separately counted NULL child FK values as nullable references, double-counting the same row.
- **Impact:** Diagnostic counts overlap and overstate orphan rows. Inventory remains fail-closed and copyAllowed=false; no unsafe copy path is enabled by this finding.
- **Correction:** `buildDependentInventoryQuery()` now excludes rows with any NULL child FK component from `orphan_rows`, while retaining the independent `nullable_reference_rows` count. A non-NULL reference whose parent is missing/unowned remains an orphan. The existing fail-closed `copyAllowed=false` behavior and NOT VALID-FK blocker are unchanged.
- **Verification:** Disposable PostgreSQL integration test `inspects real PostgreSQL FK ownership, cross-tenant links and orphan rows` passes on exact code/test head `084a778e50ffd354bcd455462bb19bcf395dc481`. It asserts a NULL attendance.employee_id row yields `orphanRows=0` and `nullableReferenceRows=1`, and separately executes the dependent inventory query against a non-NULL dangling parent fixture to prove `orphan_rows=1` and `nullable_reference_rows=0`. The NOT VALID FK remains a blocker; inventory remains `inventoryOnly=true` and `copyAllowed=false`. Backend Tests run `50426306838` (#4023): **847 passed, 0 failed, 0 skipped**; Frontend Build run `50426306898` (#983): **passed**; Tenant Migration PostgreSQL Integration run `50426307244` (#3364): **passed**. No production database or copy operation was used.


## Cycle 01 Phase 78 — independent manifest and inventory contract review (2026-11-30)

- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-78.md`.
- Reconciled Phase 77 duplicate dispositions: GAP-0117 is superseded by canonical GAP-0082; GAP-0041 by GAP-0003; other consolidated/overlapping IDs remain as recorded in this register and manifest.
- Verified Phase 77 checkpoint entries and dedicated report are present in the handoff, module tracker, progress tracker, risk register and manifest. The report was retrieved from its recorded creation commit after an earlier lookup returned 404; this was a transient retrieval failure, not a missing artifact.
- Added **GAP-0119 P2**: migration inventory counts nullable child references in both orphan_rows and nullable_reference_rows. The integration fixture explicitly expects both counts for the same NULL attendance.employee_id row.
- No existing canonical finding closed. GAP-0102 and all unresolved P0/P1/P2 items remain open. No tests/runtime/DB/SQL/migration/deployment operations; no application source/test/schema/SQL changes; `main` untouched.
- Next: finish independent row-by-row manifest/DDL reconciliation across 82 operational and 17 Central models, then finalize and independently verify the dependency-ordered implementation roadmap and acceptance suite. Keep `copyAllowed=false`.


### Status precedence correction — Phase 77

The initial register table and the early sentence stating inherited GAP-0001 through GAP-0014 remain open are historical baseline snapshots only. They are superseded by later phase dispositions and exact-head evidence. For example, GAP-0001 is Fixed — Awaiting real login/OTP/refresh E2E verification; GAP-0021 is Verified Closed for the missing handler export; GAP-0030 is Superseded / Not a defect. Do not infer current status from the initial table alone. The normalized canonical status matrix remains a required deliverable.


### Phase 78 continuity correction — Phase 77 report now present (2026-11-30)

The Phase 78 report originally recorded that the dedicated Phase 77 report was not retrievable at that checkpoint. The current branch now contains and has re-fetched `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-77.md` (file SHA `13817464d12be37d5d4793a1cdbe4f533a301b58`). Treat the earlier missing-report statement as historical; Phase 77 traceability is now present. GAP-0119 remains Open pending diagnostic predicate correction and disjoint tests.


## Cycle 01 Phase 79 — canonical status matrix and GAP-0119 revalidation (2026-11-30)

- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-79.md`; matrix `39_GAP_STATUS_MATRIX_DRAFT.md`.
- Created a provisional 119-row gap status/disposition matrix for GAP-0001 through GAP-0119. It is not authoritative until each active P0/P1 and migration blocker is re-fetched against current source/test evidence.
- Revalidated GAP-0119: current dependent inventory SQL counts a NULL attendance.employee_id row as both orphan_rows and nullableReferenceRows; integration fixture explicitly expects both. The diagnostic categories overlap. No code/test was executed or changed; GAP-0119 remains Open.
- Refined GAP-0031 (backend DB CI exists but skip/coverage and current exact-head proof remain), GAP-0042 (registration gate exists; caller-wide/network policy review pending), GAP-0047 (deployed role/catalog verification pending), GAP-0048 (clean-install/upgrade catalog comparison pending), and GAP-0117 (Superseded duplicate of GAP-0082).
- Phase 77 report is now present and re-fetched; Phase 78 missing-report note is corrected.
- No new gap ID assigned; no canonical open finding closed. No tests/runtime/DB/SQL/migration/deployment operations; no app source/test/schema/SQL changes; `main` untouched.


## Cycle 01 Phase 80 — inherited P0 and backup blocker review (2026-11-30)

- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-80.md`.
- **GAP-0001 P0 remains Fixed — Awaiting Verification:** tenant/company-scoped login lookup, OTP namespace and refresh-token checks are present; current tests are source-inspecting/static patterns and helper unit tests, not live HTTP/PostgreSQL/browser E2E. Employee relation company equality remains GAP-0046.
- **GAP-0002 P0 remains Open:** operational isolation uses tenant DB/schema routing plus application company_id predicates; no operational RLS is intended. Ownership regression tests use mocked Prisma objects; exhaustive two-company PostgreSQL/HTTP proof is not established.
- **GAP-0003 P0 remains Open:** only checked-in Prisma migration folder has a whitespace suffix, lock provider is MSSQL and initial SQL is SQL Server syntax; no canonical PostgreSQL operational migration history.
- **GAP-0004 P0 remains Partially Implemented / Open:** storage resolver, registration preflight/lease and paid-storage checkout guard exist; automated shared-to-dedicated promotion/data-copy and full E2E are absent. Paid checkout fails closed until dedicated storage is prepared.
- **GAP-0005 P1 remains Open:** provisioning lease, inactive user index and atomic seed exist; no recovery worker or failure-injection/retry E2E.
- **GAP-0006 P0 and GAP-0076 P1 remain Open:** backup helper supports dedicated targets only, shared Free/Trial backup and restore workflow are absent; scheduleAll exists but standard server does not start it. External scheduler contract not established in repository.
- No new gap ID assigned and no canonical open finding closed. No tests/runtime/DB/SQL/migration/backup/restore/deployment/payment operations. No application source/test/schema/SQL changes; `main` untouched.


## GAP-0120 — Central KYC RLS policy and uniqueness parity

- **Priority:** P1
- **Status:** FIXED — upgrade and fresh-bootstrap PostgreSQL RLS/uniqueness behavior verified on exact code/test head (2026-12-19); deployed Central role/catalog inspection remains a rollout gate.
- **Module:** Central database / KYC authorization / RLS migration parity
- **Evidence:** `backend/shared/utils/centralDb.js` uses `withTenantRLS` and explicit `tenant_id` predicates; `backend/prisma/central.prisma` defines `@@unique([tenant_id, aadhaar_hash])`; Phase 140 implementation report.
- **Root cause:** Three contracts had drifted: tenant-scoped KYC service calls, platform-admin-only fresh/final policies, and a global Aadhaar unique constraint in the SQL bootstrap. The 2026-11-25 migration introduced tenant policy/composite uniqueness, but the 2026-11-28 completion migration replaced the policy and fresh bootstrap did not match the tenant uniqueness.
- **Design correction implemented:** KYC rows are tenant-owned. The final upgrade migration drops both historical policy names and recreates one policy allowing platform-admin context OR matching `app.current_tenant`. Fresh bootstrap now uses the same policy. Rows with `tenant_id IS NULL` remain invisible to tenant contexts and visible only to platform admins. Fresh SQL bootstrap and Prisma now use `(tenant_id, aadhaar_hash)` uniqueness, matching the upgrade migration.
- **Regression coverage added:** static bootstrap/upgrade/Prisma parity; disposable PostgreSQL upgrade path applies 2026-11-25 then 2026-11-28; non-owner/non-superuser/non-BYPASSRLS role; `pg_policies` single-policy assertion; tenant A/B read isolation; tenant-owned insert/update; foreign-row update rejection; legacy NULL row visibility; platform-admin access; same Aadhaar hash allowed across separate tenants.
- **Verification:** Exact code/test head `d6662b87d1f5c9deea0088e7e6f38610a19e4d2c`. Backend Tests run `50427124704` (#4026): **849 passed, 0 failed, 0 skipped**. Both disposable PostgreSQL tests passed: `Central KYC upgrade path enforces tenant CRUD isolation` and `Central KYC fresh bootstrap enforces tenant CRUD isolation`; these exercise non-owner/non-superuser/non-BYPASSRLS roles, tenant A/B isolation, tenant-owned insert/update, foreign-row update rejection, legacy NULL-tenant visibility, platform-admin visibility, and the single intended policy. Static parity tests confirm Prisma, upgrade migration and fresh bootstrap use tenant-scoped `(tenant_id, aadhaar_hash)` uniqueness and the same policy contract. Frontend Build run `50427124707` (#986) and Tenant Migration PostgreSQL Integration run `50427124678` (#3367) also passed. Deployed Central role attributes and live `pg_policies` remain a separate approved production-rollout check; no production database was accessed.
- **Safety boundary:** no production/customer database, migration, backup or deployment operation was performed. Code and disposable-CI acceptance are closed; production rollout inspection remains pending.


## Cycle 01 Phase 81 — KYC authorization, Central RLS and tenant privilege revalidation (2026-11-30)

- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-81.md` and the Phase 81 section in `38_EXPECTED_REFERENCE_MANIFEST_DRAFT.md`.
- Revalidated as Open/source-confirmed: GAP-0088 (Automation task result confidentiality/authorization), GAP-0089 (unscoped cancel), GAP-0090 (KYC contact-verification oracle), GAP-0091 (KYC employee link company validation), GAP-0095 (tenant role-name platform privilege path), GAP-0100 (subscription admin caller-selected tenant context), GAP-0108 (audit list/count company scope), GAP-0111 (OTT principal/target/token binding), GAP-0113 (KYC worker datasource propagation).
- Added **GAP-0120 P1**: Central KYC RLS policy differs between fresh bootstrap and upgrade chain. Tenant KYC helper uses withTenantRLS; tenant-isolation migration creates a tenant policy; fresh bootstrap is platform-admin-only; final RLS migration fails to drop the differently named tenant policy. Owner decision and disposable PostgreSQL catalog/CRUD parity tests are required.
- No canonical gap closed. No tests, runtime HTTP, SQL parsing/execution, DB/catalog query, migration, backup/restore, deployment, payment/provider, credential or destructive operation. No app source/test/schema/SQL changes; `main` untouched. `copyAllowed=false`.


### Phase 81 additional current-source revalidation

- Revalidated **GAP-0096 P1** employee CSV export uses `employees.view` instead of `employees.export`; personal data export is company-scoped but permission scope is too broad.
- Revalidated **GAP-0097 P2** CSV escaping only quotes/doubles quotes and does not neutralize spreadsheet formula prefixes.
- Revalidated **GAP-0098 P2** WebSocket ticket store is a process-local Map; multi-replica ticket availability is not guaranteed.
- Revalidated **GAP-0099 P2** public branch-link request accepts caller-supplied targetTenantId and relies on GSTIN PAN match without proving requester authority.
- Revalidated **GAP-0101 P2** initial paid activation uses Date.setMonth despite existing clamped calendar-month helper for renewals.
- Revalidated **GAP-0110 P2** invalid-signature billing logger call sites omit tenantId, causing NULL/global attribution.
- All remain Open; no additional gap ID assigned. See Phase 81 report and expected-reference manifest. No tests/runtime/DB/SQL/migration/payment/provider/destructive operations; `main` untouched; `copyAllowed=false`.


## Cycle 01 Phase 81 — Central RLS, KYC and identity-route consistency review (2026-11-30)

- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-81.md`.
- **GAP-0109 superseded as duplicate of canonical GAP-0091.** Phase 42 already documented both effective KYC link handlers accepting employeeId without validating employee.company_id. Phase 54 re-discovered the same issue.
- **GAP-0090 impact correction:** both effective verify-contact handlers lack an HR role gate, but the current `findKycById` SELECT does not return the hash fields used by the handler (`rec.m`, `rec.e`, `mobile_hash`, `email_hash`). The current code therefore does not substantiate the recorded mobile/email match oracle; it returns false for supplied checks (while still distinguishing an existing KYC UUID from a missing one). Keep the authorization/route-contract defect open and review severity; do not claim a confirmed contact-match oracle.
- **GAP-0047 expanded:** `central_kyc_records` has a platform-admin-only RLS policy, but active KYC helpers `findKycByHash`, `findKycById`, create/upsert and link use `withTenantRLS`, which sets only `app.current_tenant`. With a non-owner/non-BYPASS application role, tenant KYC queries are denied; with an owner/BYPASS role, RLS is bypassed. Align policy and helper context and verify using the actual restricted app role.
- **GAP-0048 source correction:** `central_schema.sql` and `20261128_central_rls_policy_completion.sql` now both contain RLS enablement/policies for all 17 Central models; `central-rls-policy-parity.test.js` checks source-text parity. The test is static and does not prove a clean install, upgrade catalog or deployed role. Reclassify as Fixed at source — Awaiting clean-install/upgrade and live catalog verification; do not mark fully closed.
- GAP-0101 remains Open: initial paid activation still uses `expiry.setMonth(expiry.getMonth() + billingMonths)`; the new `addCalendarMonthsClamped` helper and tests cover renewal periods only, not initial paid activation.
- GAP-0088/0089, GAP-0095/0096/0097/0098/0099/0100/0101, GAP-0108, GAP-0110/0111/0113 and GAP-0061 were re-fetched. No canonical open finding was closed.
- KYC record detail and duplicate-check endpoints return tenant-level KYC data to HR-role users; company-level authorization intent for multiple operational companies within one Central tenant remains an owner decision under GAP-0088/GAP-0091, not a new numbered finding.
- No tests/runtime/DB/SQL/migration/deployment/payment operations. No app source/test/schema/SQL changes; `main` untouched.


## Cycle 01 Phase 82 — operational core reference revalidation (2026-11-30)

- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-82.md` and Phase 82 section in `38_EXPECTED_REFERENCE_MANIFEST_DRAFT.md`.
- Revalidated **GAP-0046 P1**: Employee create/update accepts branch, department, designation and reporting_to IDs without same-company parent lookup; Prisma uses independent single-column relations, not composite company-parent constraints.
- Revalidated **GAP-0094 P2**: Settings shift assignment writer checks employee/shift company, but Attendance check-in's employee_shifts reader does not independently constrain the included shift to the authenticated company.
- Revalidated **GAP-0118 P2**: onboarding draft saveStep writes body employeeId after checking only the draft company, not the employee's company/active state.
- All remain Open. No new gap ID assigned and no canonical gap closed. Operational PostgreSQL physical DDL remains unverified because of GAP-0003 P0. No tests/runtime/DB/SQL/migration/deployment operations; `copyAllowed=false`.


## GAP-0121 — Recruitment candidate can reference another company's job posting

- **Priority:** P1
- **Status:** FIXED — source correction and exact-head CI verified (2026-12-19). No production deployment or migration performed.
- **Module:** Recruitment / candidate-job ownership
- **Evidence:** `backend/prisma/schema.prisma` composite company/job relation; `backend/modules/recruitment/recruitment.service.js::addCandidate`, `listCandidates`, `getCandidate`, `convertToEmployee`; `backend/test/recruitment-company-ownership.integration.test.js`; `backend/test/recruitment-ownership.test.js`; Phase 82 report. Code/test head `cd86d161b281f69bd64e5761cca5b5a1d48d8ba6`.
- **Finding at discovery:** Candidate creation accepted caller-supplied jobId without checking job_postings.company_id; list/detail followed the linked job/requisition and conversion copied requisition organization IDs. The current Prisma schema declares the composite `(company_id, job_id)` to `(company_id, id)` relation; the application-layer guards below are retained as defense in depth for corrupted/legacy relation states.
- **Impact:** A candidate row for company A can be linked to a posting/requisition in company B. This can expose foreign job/requisition details in candidate views and propagate foreign organization IDs during employee conversion.
- **Correction:** Candidate creation resolves an active posting by `id + authenticated company_id` and rejects missing, foreign or deleted requisitions. List/detail sanitize nested job/requisition data against the authenticated company, hiding corrupt cross-company relations. Conversion rechecks posting/requisition ownership and validates referenced department/designation/branch before creating the employee. The existing Prisma composite company/job relation is retained; no new production DDL was introduced.
- **Acceptance / verification:** Two-company PostgreSQL candidate ownership integration test plus focused list/detail sanitization, same-company relation retention and conversion rejection tests passed. Exact-head Backend Tests run `50425171038` (#4013): **842 passed, 0 failed, 0 skipped**; Frontend Build run `50425171082` (#973): **passed**; Tenant Migration PostgreSQL Integration run `50425171307` (#3354): **passed**. The backend run included candidate onboarding migration integration and the recruitment ownership suite. Keep `copyAllowed=false`; no production migration/deployment was performed.


## Cycle 01 Phase 82 — operational ownership and relational integrity review

- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-82.md` and Phase 82 expected-reference manifest sections.
- Revalidated **GAP-0046 P1** (Employee parent IDs), **GAP-0094 P2** (shift assignment read ownership), **GAP-0118 P2** (onboarding draft employee reference), **GAP-0081 P1** (salary structure ownership), **GAP-0086 P2** (payslip/report employee company scope), **GAP-0104 P1** (requisition organization references), **GAP-0106 P1** (payroll process atomicity), **GAP-0107 P2** (encashment/payslip traceability), **GAP-0024 P1** (interview ID-only operations), **GAP-0105 P2** (training trainer/department refs), **GAP-0084 P2** (asset branch ref), **GAP-0083 P1** (expense item/claim binding and atomicity).
- Added **GAP-0121 P1**: candidate creation accepts job posting ID without checking job_postings.company_id; candidate list/detail and conversion follow that relation. Two-company validation required.
- No existing canonical gap closed. No tests, Prisma validation, SQL parsing/execution, DB/catalog query, migration, backup/restore, deployment, payment/provider, credential or destructive operation. No app source/test/schema/SQL changed; `main` untouched. `copyAllowed=false`.


## Cycle 01 Phase 83 — Compliance and Automation reference revalidation (2026-11-30)

- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-83.md` and Phase 83 expected-reference manifest section.
- Revalidated **GAP-0086 P2**: Compliance dashboard, PF, ESI, PT, TDS and LWF payslip child queries use payroll_run_id only after resolving a company-scoped payroll run; Form 16 is a positive control with employee.company_id filter.
- Expanded **GAP-0088 P1**: both root `automation.routes.js` and nested `management/management.routes.js` are mounted; both expose task list/detail and captcha/OTP/confirm inputs with authentication but no HR/creator authorization. Task formatter exposes resultData/logs and detail captcha image.
- Expanded **GAP-0089 P1**: both root and nested management cancellation endpoints update by task ID only, without company/actor/status predicates.
- Revalidated **GAP-0113 P1**: KYC queue still reads undocumented Prisma datasource internals and falls back to global/default environment URLs; worker task operations are task-ID-only.
- Revalidated **GAP-0090 P1**: root and nested KYC verify-contact handlers remain authenticated-only without HR/permission gate.
- No new gap ID assigned and no canonical gap closed. No tests/runtime/DB/SQL/migration/deployment/provider/credential/destructive operation. No application source/test/schema/SQL changes; `main` untouched. `copyAllowed=false`.


## Cycle 01 Phase 84 — Employee self-service and shift-reader acceptance expansion

- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-84.md` and Phase 84 expected-reference manifest section.
- **GAP-0046 P1 expanded:** Payroll `/my-payslips` and Compliance `/tds/declaration` derive employee ID from authenticated `req.user.employeeId` but do not independently verify that the linked employee is active and belongs to authenticated operational company. Client cannot choose arbitrary employee ID; the paths depend on the canonical user↔employee/company invariant. Require explicit ID + company + active-state validation and mismatch tests.
- **GAP-0094 P2 expanded:** Attendance check-in and Leave `calculateDays` both load employee shift by employee ID/effective date and include shift without explicit `shift.company_id` predicate. Settings assignment writer validates employee and shift company; preserve this positive control and test deliberately mismatched assignment rows in both readers.
- No new gap ID assigned and no canonical finding closed. No tests/runtime/DB/SQL/migration/deployment/payment/provider/credential/destructive operation. No app source/test/schema/SQL changes; `main` untouched. `copyAllowed=false`.


## Cycle 01 Phase 87 — Communication and dormant reference revalidation

- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-87.md` and Phase 87 expected-reference manifest section.
- Revalidated **GAP-0085 P3**: `notifications.controller.js` is not mounted in the standard server route tree; mounted notification routers expose config/test only. `notifications.service.markRead` remains an unmounted helper and has no company/audience validation.
- Revalidated **GAP-0093 P2**: no standard `/api/v1/communication` mount; announcements/surveys APIs are not wired; frontend announcements path remains a placeholder in reviewed route file.
- `temp_exports`, `accounting_integrations`, `sync_conflict_logs` and operational `tenant_branding` are schema/docs-only in reviewed backend. Reports routes currently expose monthly attendance and payroll summary only.
- No new gap ID assigned and no canonical gap closed. No tests/runtime/DB/SQL/migration/deployment/provider/credential/destructive operation. No app source/test/schema/SQL changes; `main` untouched; `copyAllowed=false`.


## GAP-0122 — Leave application, balance and attendance transitions are not atomic

- **Priority:** P1
- **Status:** FIXED — transactional state/balance/attendance writes and concurrency/fault-injection behavior verified in disposable PostgreSQL CI (2026-12-19); authenticated HTTP E2E and production rollout remain separate release gates.
- **Module:** Leave / entitlement balance / attendance
- **Evidence:** `backend/modules/leave/leave.service.js::apply`, `approveLeave`, `rejectLeave`, `cancelLeave`, `_updateBalance`, `_markAttendanceOnLeave`; Phase 88 report.
- **Finding at discovery:** Leave application creation, balance reservation, approval/rejection/cancellation status transitions, balance deltas and attendance provenance were not consistently atomic. The current implementation combines each state transition and its dependent writes in one Prisma transaction with conditional expected-status claims.
- **Correction:** `apply` creates the application and reserves pending balance in one transaction, serialized by the per-employee `employee_leave_locks` row and protected by the active-date exclusion constraint. `approveLeave`, `rejectLeave` and `cancelLeave` use Serializable transactions and conditional expected-status updates; balance deltas and attendance mark/restore operations are in the same transaction. Company-scoped employee and leave-type validation remains in place. Duplicate/replayed transitions cannot apply balance deltas twice.
- **Verification:** Disposable PostgreSQL lifecycle integration `Leave application, approval, rejection and cancellation transitions are atomic and single-winner in PostgreSQL` passes on exact code/test head `ec8d0d4bd21a7cfe486b9e949c6425a2aad9ae7c`. Fault injection proves rollback when application balance reservation, approval balance movement, approval attendance marking, rejection/cancellation balance release, and approved-cancellation attendance restoration fail. Concurrency tests prove one winner for overlapping applications, one-day balance reservation, approval and cancellation; repeated decisions fail without duplicate balance changes. Existing two-company employee/leave-type ownership tests remain in the Backend suite. Backend Tests run `50428021952` (#4032): **854 passed, 0 failed, 0 skipped**; Frontend Build run `50428022063` (#992): **passed**; Tenant Migration PostgreSQL Integration run `50428022018` (#3373): **passed**. No production database or live payroll operation was used.

## GAP-0123 — Attendance regularization and overtime approvals are not atomic

- **Priority:** P2
- **Status:** Open — source-confirmed multi-write integrity defect; no runtime failure reproduced
- **Module:** Attendance / regularization / overtime comp-off
- **Evidence:** `backend/modules/attendance/attendance.service.js::approveRegularization`, `rejectRegularization`, `approveOvertime`; Phase 88 report.
- **Finding:** approveRegularization uses Promise.all for attendance upsert and request status update without transaction or conditional pending-state transition. approveOvertime updates attendance then separately upserts company-owned CO leave balance, also without transaction/idempotent state guard. A partial failure can desynchronize request/attendance or approve overtime without accrual; retries can double-credit comp-off.
- **Required fix:** Transactionally combine attendance + request state update and overtime status + comp-off balance update; conditional expected-status transition; idempotent accrual.
- **Acceptance:** Fault injection at each write boundary, concurrent/replayed approvals, and two-company negative tests in disposable PostgreSQL after baseline approval.


## GAP-0124 — platform-admin identity lookup is not bound to Central tenant

- **Priority:** P1
- **Status:** FIXED — tenant-bound Central principal identity is signed and revalidated across password login, OTP, refresh, middleware and OTT exchange; duplicate-ID collision regression passed (2026-12-19).
- **Module:** Authentication / Central user index / platform authorization
- **Evidence:** `backend/prisma/central.prisma::central_user_index`; `backend/modules/auth/auth.service.js::isPlatformAdmin`; `backend/shared/middleware/auth.js`; `backend/modules/auth/auth.routes.js` login/OTP/refresh; `backend/modules/platform/admin.routes.js`; Phase 89 report.
- **Finding at discovery:** Central user index has unique (email, company_id), not global user_id uniqueness. Operational user IDs are tenant-database-local. Unscoped user_id-only platform-admin lookups could select another tenant's admin row. The corrected implementation now binds each auth session to a globally unique `central_user_index.id` principal plus its signed Central tenant ID and operational user ID.
- **Correction:** `central_user_index.id` is carried as the signed `centralPrincipalId` in access and refresh JWTs. Password login, OTP login and refresh resolve the principal using `(company_id, user_id)` and, when present, exact principal ID; zero or multiple matches fail closed. Auth middleware requires a signed/request Central tenant binding and filters by `(company_id, user_id, principalId)` before setting `is_platform_admin`; it never grants admin status without a unique row. OTT exchange preserves the verified principal. `isPlatformAdminByEmail` is also tenant-scoped. Suspended tenants remain eligible for their bound platform-admin principal so an administrator can reactivate them; soft-deleted tenants do not.
- **Verification:** Disposable Central/PostgreSQL regression creates two active tenant memberships with the same operational `user_id` but opposite `is_platform_admin` flags. It verifies tenant A's password login, OTP login, refresh rotation and authenticated middleware all bind to tenant A's own Central principal (non-admin); direct lookup confirms tenant B's principal remains admin; missing tenant binding returns false. The middleware ignores tenant-local role claims and requires the signed tenant/principal. HTTP tenant-registration integration also proves a bound Central platform admin can reactivate a suspended tenant. Exact code/test head `23b64ff61e0eb571ac49b9bd0890dcd95498165b`: Backend Tests run `50428940153` (#4039): **854 passed, 0 failed, 0 skipped**; Frontend Build run `50428940149` (#999): **passed**; Tenant Migration PostgreSQL Integration run `50428940095` (#3380): **passed**. No production database or user records were inspected.

## GAP-0125 — refresh token blacklist and rotation are not enforced

- **Priority:** P1
- **Status:** Open — source-confirmed session revocation defect; no token replay executed
- **Module:** Authentication / refresh-token lifecycle
- **Evidence:** `backend/modules/auth/auth.routes.js::POST /logout` writes token_hash to `token_blacklist`; `POST /refresh` verifies and rotates token but never checks blacklist or revokes presented token; `backend/modules/auth/auth.service.js::signRefreshToken`; Phase 89 report.
- **Finding:** Logout blacklists refresh token, but refresh does not consult token_blacklist. Rotation does not invalidate the old refresh token. Logged-out/rotated tokens remain usable until expiry; concurrent replay can mint multiple token pairs.
- **Required fix:** Verify token hash is not revoked; atomically consume/revoke presented token and issue replacement; track jti/session family; detect replay; fail closed if revocation storage unavailable; define all-session revocation on password reset/change.
- **Acceptance:** logout then refresh denied; old token replay after rotation denied; concurrent refresh one winner; blacklist storage failure denies refresh; tenant-bound token tests.

## GAP-0126 — password-reset token consumption is not atomic

- **Priority:** P2
- **Status:** Open — source-confirmed concurrent replay race; no concurrent request executed
- **Module:** Authentication / password recovery
- **Evidence:** `backend/modules/auth/auth.routes.js::POST /reset-password`; Phase 89 report.
- **Finding:** Handler reads unused/unexpired reset record, updates password, then separately marks token used. Concurrent requests can both read unused token and both write passwords, last writer wins.
- **Required fix:** Conditional one-time token consume and password update in one transaction; exactly one consume succeeds; apply session revocation per GAP-0125.
- **Acceptance:** Concurrent same-token requests yield exactly one success; failure injection rolls back; used/expired/cross-tenant tokens denied.


## Cycle 01 Phase 90 — Authentication and system-reference reconciliation (2026-12-01)

- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-90.md`.
- Independently re-fetched current auth service/routes, auth middleware, tenant identity/OTP helpers, operational and Central Prisma schemas, selected auth tests and platform admin routes.
- Revalidated **GAP-0124 P1**: platform-admin lookup still queries tenant-local `user_id` without signed Central tenant binding; Central schema has no global user_id uniqueness.
- Revalidated **GAP-0125 P1**: logout writes refresh-token blacklist rows, but refresh does not check blacklist or atomically consume/revoke the presented token during rotation.
- Revalidated **GAP-0126 P2**: reset token read, password update and used flag remain separate non-transactional operations.
- Revalidated **GAP-0095 P1**: platform admin guard still accepts JWT/tenant role name `super_admin` as an alternative to Central `is_platform_admin`. Existing finding only; no duplicate created.
- OTP tenant/company/email namespace is a positive source control; helper/source tests inspected but not executed.
- No new canonical finding; no closure/downgrade. No runtime, tests, SQL/DB, migration, deployment, payment, credential or destructive operations. No application source/test/schema/SQL changed; `main` untouched; `copyAllowed=false`.


## Phase 107 current-source revalidation — GAP-0020 (2026-12-01)

- Current source correction: `notifications.service.js` now requires verified userId/tenantId/companyId at socket registration and filters both `pushToUser` and `pushToCompany` by exact tenantId + companyId. `notifications-websocket-scope.test.js` covers the service-level exact-pair negative cases using fake sockets. This supersedes the historical source description that company broadcasts ignored companyId.
- Remaining status: **P0 / Open — awaiting real integration**. `wsTicket.js` stores 15-second single-use tickets in a process-local Map; `server.js` consumes them during upgrade without validating the expected path or Origin. Existing `ws-ticket.test.js` does not test expiry or a real endpoint/upgrade. No cross-replica ticket behavior is proven.
- Acceptance remains: real authenticated ticket endpoint + WebSocket handshake; expiry/replay/reconnect; Company A/B and cross-tenant socket isolation; explicit path/Origin checks; shared atomic ticket store or verified sticky-routing topology; exact-head CI with no skipped required suite.
- Evidence: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-107.md`. No runtime tests were executed and no finding is closed.


## GAP-0127 — OTP verification can consume a one-time code concurrently more than once

- **Priority:** P1
- **Status:** Open — source-confirmed race window; no runtime replay reproduced
- **Module:** Authentication / OTP / Sessions
- **Evidence:** `backend/modules/auth/auth.service.js::verifyOtp`; `backend/modules/auth/auth.routes.js::POST /verify-otp`; `backend/prisma/schema.prisma::otp_store`; Phase 108 report.
- **Finding:** OTP verification reads the latest unexpired record, validates the hash in application code, and deletes the record in a separate operation. Two concurrent requests can both read the same valid record before either deletion completes, both return valid, and (for login purpose) both issue access/refresh credentials. Invalid-attempt tracking is also a read-then-set update and can lose increments under concurrency. Existing `otp-tenant-isolation.test.js` covers tenant/company/email/purpose namespacing and helper wiring, not concurrent one-time consumption.
- **Required fix:** atomically consume the exact OTP row using a conditional mutation on record ID, hash and unexpired timestamp; require exactly one affected row before returning valid. Make attempt counting atomic/serialized and preserve tenant/company/purpose scoping.
- **Acceptance:** two concurrent correct verifications of one OTP yield exactly one valid result and one session; sequential replay/expired OTP fail; invalid-attempt counter increments atomically and enforces threshold; cross-tenant/company/purpose attempts fail. Use a deterministic concurrency barrier against disposable PostgreSQL.
- **No runtime test executed; no finding closed.**


## Cycle 01 Phase 108 — Authentication and one-time-token lifecycle

- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-108.md`.
- Revalidated GAP-0124 P1 (platform-admin lookup remains unbound to signed Central tenant), GAP-0125 P1 (refresh ignores blacklist; logout swallows blacklist write failure), and GAP-0126 P2 (reset token consume and password update are separate writes). Added GAP-0127 P1 for concurrent OTP consumption/attempt-counter race.
- Existing tests inspected: auth refresh test checks tenant/company binding only; auth middleware integration fixture has one tenant; reset test checks workspace selection; OTP test checks identifier namespacing. None covers the newly identified lifecycle replay/concurrency acceptance.
- Static source/test-inventory inspection only; no tests, auth requests, token replay/concurrency simulation, server boot, DB/catalog, SQL/migration or deployment operation. No application code/schema/test changes; `main` untouched; `copyAllowed=false`.


## Cycle 01 Phase 109 — Leave and Attendance atomicity revalidation

- Evidence: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-109.md`.
- GAP-0122 P1 remains Open: Leave apply creates an application and separately reserves balance; approve/reject/cancel combine status, balance and attendance through independent writes without transaction or conditional prior-state transition. Concurrent applications may pass overlap/balance checks before either reservation; concurrent transitions may apply duplicate deltas.
- GAP-0123 P2 remains Open: Attendance regularization approval writes attendance and request status separately; overtime approval updates status and separately increments comp-off balance without requiring `ot_status = pending`. Repeated approval can increment accrual more than once.
- Existing company/employee scope and route permission controls were observed. No new cross-company finding or canonical closure. Static source/test-inventory inspection only; no tests, HTTP, DB/catalog, SQL/migration or deployment operation; no application source/test/schema changes; `main` untouched; `copyAllowed=false`.


## GAP-0128 — SMTP TLS certificate verification is disabled

- **Priority:** P1
- **Status:** Open — source-confirmed insecure transport configuration; no live interception test performed.
- **Module:** Notifications / email transport security.
- **Evidence:** `backend/shared/utils/emailService.js` blob SHA `e62ebc76d0c5a0669ede23f1afe93e22faccc2eb`, `getTransporter()` sets Nodemailer `tls.rejectUnauthorized = false`; `backend/modules/notifications/notifications.routes.js` blob SHA `ef0555fd5e9f7702777276e04411d5858a6ab9d0`, SMTP test-email handler independently sets the same option.
- **Finding:** SMTP certificate-chain and hostname validation are disabled for normal shared email delivery and the test-email route. An attacker able to intercept/redirect the connection may present an untrusted certificate and potentially observe SMTP credentials and message content. Network reachability/exploitability was not tested.
- **Required fix:** Enable standard TLS certificate/hostname validation. If private CAs are required, support explicit trusted CA configuration; do not globally disable verification.
- **Acceptance:** tests prove invalid/expired/wrong-host certificates are rejected for both transport paths and a configured trusted CA succeeds; no credentials/message are sent on validation failure.

## GAP-0129 — SMTP transporter cache does not reflect credential or TLS-setting changes

- **Priority:** P2
- **Status:** Open — source-confirmed cache-key/invalidation defect; no live SMTP credential-rotation test performed.
- **Module:** Notifications / email delivery configuration.
- **Evidence:** `backend/shared/utils/emailService.js` blob SHA `e62ebc76d0c5a0669ede23f1afe93e22faccc2eb`; `getCacheKey()` includes host, port and username but omits password and secure/TLS mode. `backend/modules/notifications/notifications.routes.js` blob SHA `ef0555fd5e9f7702777276e04411d5858a6ab9d0`; PUT `/notifications` updates encrypted credentials and TLS mode without invalidating the shared email-service cache.
- **Finding:** Changing only the SMTP password or secure/TLS mode preserves the cache key; subsequent email sends can keep using the old transporter configuration.
- **Required fix:** Include a non-reversible configuration version/fingerprint in cache identity or invalidate the company's cached transport after successful configuration changes. Never place raw credentials in cache keys or logs.
- **Acceptance:** password rotation, TLS-mode change, host/port change and concurrent send/config-update tests prove the next send uses the new saved configuration.

## Cycle 01 Phase 110 — cross-phase deduplication and Notifications transport audit

- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-110.md`.
- Reconciled historical identity: 127 distinct GAP IDs through GAP-0127 is an ID count, not a root-cause count. At least GAP-0041, GAP-0109 and GAP-0117 are explicitly superseded duplicate IDs; GAP-0053/0054 are consolidated and GAP-0059 is residual under GAP-0032. GAP-0030 and GAP-0033 have separate superseded dispositions. Exact canonical root-cause count remains unverified.
- Revalidated without duplicate IDs: Reports payroll-child reader remains GAP-0086; Expense approval item/claim binding remains GAP-0083; upload controls remain GAP-0028; employee linkage remains GAP-0046; Settings GET permission omissions remain GAP-0087.
- Added GAP-0128 P1 for disabled SMTP TLS certificate validation and GAP-0129 P2 for stale cached SMTP transport after credential/TLS-setting changes.
- Phase 108/109 are revalidation passes, not full module coverage. No module status promoted. No tests/runtime/provider/DB/SQL/migration/deployment operations; no application source/test/schema/SQL changed; main untouched; copyAllowed=false.

## GAP-0130 — Dashboard statistics are not scoped to the authenticated company

- **Priority:** P1
- **Status:** Open — source-confirmed missing company predicates; no two-company HTTP reproduction performed.
- **Module:** Dashboard / company data isolation.
- **Evidence:** `backend/modules/dashboard/dashboard.routes.js` blob SHA `051672ef1f1351cf51f0b45887437258b667612a`; `backend/server.js` blob SHA `681496f2a86b4ca6ed7d17eb5c91ecae6a63b06c`; Phase 111 report.
- **Finding:** The authenticated `/stats` handler reads `req.user.companyId` but does not apply it to active employee count, present-today attendance, approved leave, open requisitions, pending leave, or upcoming-birthday employee queries. In a tenant DB shared by multiple operational companies, returned totals and birthday names can include another company's data. Authentication is present; company ownership predicates are missing. Explicit Dashboard module/permission policy is also absent from the reviewed router and requires owner/product-policy confirmation.
- **Required fix:** Scope every company-owned query to authenticated operational companyId; for models without direct company_id, use validated company-owned relations. Fail closed without company identity. Enforce the intended module/role permission policy.
- **Acceptance:** Disposable PostgreSQL + authenticated HTTP tests with two companies in one tenant DB prove each company sees only its own counts and birthday identities, including inactive/deleted/null-DOB and date-boundary cases.

## GAP-0131 — Dashboard panels call API methods that do not exist

- **Priority:** P2
- **Status:** Open — source-confirmed frontend/API contract mismatch; no browser test performed.
- **Module:** Dashboard / frontend integration.
- **Evidence:** `frontend/src/services/dashboardApi.js` blob SHA `60176ad72d936afe2202a012165e895beea2fc18`; `frontend/src/pages/dashboard/DashboardPage.jsx` blob SHA `acc5354c8b74cbd6b8c1eaa30e6db649dc58d882`; `backend/modules/dashboard/dashboard.routes.js` blob SHA `051672ef1f1351cf51f0b45887437258b667612a`; Phase 111 report.
- **Finding:** dashboardApi exports `getStats` and `getActivity`, but DashboardPage calls optional `getRecentActivities` and `getUpcomingBirthdays`, which do not exist. Optional chaining silently resolves each query to an empty array. The backend returns activity from `/activity` and birthdays inside `/stats`, but the UI does not consume either payload for those panels.
- **Required fix:** Align API method names and response envelopes; consume the existing activity endpoint and stats birthday list or provide explicit wrappers.
- **Acceptance:** Frontend tests and browser E2E prove populated, empty, loading and error states for both panels.

## GAP-0108 — Phase 111 scope expansion

- Dashboard `GET /api/v1/dashboard/activity` fetches latest audit_logs without company_id or company-owned actor scoping. Treat this as an additional reader path under GAP-0108; do not create a duplicate ID.
- Evidence: `backend/modules/dashboard/dashboard.routes.js` blob SHA `051672ef1f1351cf51f0b45887437258b667612a`; Phase 111 report.

## GAP-0132 — Candidate conversion writes a field absent from the Employee Prisma model

- **Priority:** P1
- **Status:** Open — source/schema contract mismatch confirmed; runtime reproduction not executed.
- **Module:** Recruitment → Employee lifecycle.
- **Evidence:** `frontend/src/pages/recruitment/CandidateDetailPage.jsx` SHA `1c7eed46b65c97f3ea0b34615e4f8240b794cc60`; `frontend/src/services/recruitmentApi.js` SHA `3fc8128b40ee0a2a090aae03df37960f9acf8c07`; `backend/modules/recruitment/recruitment.routes.js` SHA `29bf8fbf994019e6dc97c68e17008d7717a7cdcd`; `backend/modules/recruitment/recruitment.controller.js` SHA `405dd6bdac73f371e05564309d71720de2bac2f3`; `backend/modules/recruitment/recruitment.service.js` SHA `434d38de4b783ec5aee21c845e5117dd1d09d3f2`; `backend/prisma/schema.prisma` SHA `39fb35175b4daa6767d1575bc6f8eef8e3449066`; Phase 112 report.
- **Finding:** Candidate Detail exposes a conversion action and POSTs to the mounted conversion route. The service's `employees.create()` payload includes `candidate_id`, but the checked-in Prisma `employees` model declares no such field or relation. A Prisma Client generated from the checked-in schema rejects the unknown argument before conversion completes.
- **Additional lifecycle risk:** after employee creation, candidate stage, stage history and requisition filled_count are updated in separate writes without a transaction or one-time conditional transition. Employee code is generated from company employee count + 1, which is race-prone against the schema's unique `(company_id, employee_code)` constraint. Keep these in the same conversion-lifecycle acceptance scope; do not split into duplicate IDs before the primary contract is corrected.
- **Required fix:** Decide the canonical candidate/employee relationship; align Prisma schema, generated client and PostgreSQL migration history. Make conversion atomic/idempotent, increment requisition filled_count exactly once, and allocate employee codes concurrency-safely. Validate candidate/job/requisition and copied organization references against company ownership; GAP-0121 and GAP-0102 remain separately open.
- **Acceptance:** Disposable PostgreSQL + authenticated HTTP/browser tests prove conversion success, repeated/concurrent request idempotency, rollback after injected failure at each write, employee-code collision handling and rejection of cross-company references.
- **No runtime reproduction or tests executed.**

## GAP-0133 — Concurrent appraisal submissions can create duplicate records

- **Priority:** P2
- **Status:** Open — source/schema race window confirmed; no runtime concurrency reproduction performed.
- **Module:** Performance / appraisal lifecycle.
- **Evidence:** `backend/modules/performance/performance.service.js` SHA `8e3cef15dff7e8335532cc608009314e785c699a`; `backend/prisma/schema.prisma` SHA `39fb35175b4daa6767d1575bc6f8eef8e3449066`; `backend/test/performance-tenant-ownership.test.js` SHA `de3c6fed0d97f30ea1ed288eedac7220e640d3bd`; Phase 113 report.
- **Finding:** Self and manager appraisal submission use findFirst followed by create when no row exists, or update when one exists. The Prisma appraisals model has no unique constraint on `(employee_id, cycle_id, type)`. Concurrent first submissions can create duplicates; concurrent resubmissions can overwrite ratings/comments last-writer-wins.
- **Required fix:** Enforce a database unique key after duplicate-data reconciliation; use atomic upsert/unique-conflict handling; define and enforce resubmission/finalization state policy.
- **Acceptance:** Disposable PostgreSQL concurrency tests prove one row per employee/cycle/type and deterministic resubmission/finalized-state behavior.

## GAP-0134 — Concurrent goal creation can exceed 100% cycle weightage

- **Priority:** P2
- **Status:** Open — source-confirmed check/insert race; no runtime concurrency reproduction performed.
- **Module:** Performance / goal-weightage integrity.
- **Evidence:** `backend/modules/performance/performance.service.js` SHA `8e3cef15dff7e8335532cc608009314e785c699a`; `backend/prisma/schema.prisma` SHA `39fb35175b4daa6767d1575bc6f8eef8e3449066`; `backend/test/performance-tenant-ownership.test.js` SHA `de3c6fed0d97f30ea1ed288eedac7220e640d3bd`; Phase 113 report.
- **Finding:** createGoal reads and sums existing employee/cycle goal weightage, checks the 100% cap, then creates in a separate operation. Concurrent requests can both pass based on the same prior sum and jointly exceed 100%. The schema has no database constraint enforcing the aggregate.
- **Required fix:** Serialize/lock weightage allocation per employee/cycle or use a maintained aggregate with atomic conditional update; validate finite/nonnegative/bounded values and correctly account for goal edits.
- **Acceptance:** Disposable PostgreSQL test seeds 80%, submits two concurrent 15% goals, and proves exactly one succeeds and total remains ≤100%; add concurrent edit/delete and invalid-boundary cases.

## GAP-0135 — Concurrent asset allocation can create multiple active allocations

- **Priority:** P2
- **Status:** Open — source-confirmed check/write race; no runtime concurrency reproduction performed.
- **Module:** Assets / allocation lifecycle.
- **Evidence:** `backend/modules/assets/assets.routes.js` SHA `9cdc158f353b949524a2afc47a9cda68e7774620`; `backend/modules/assets/assets.controller.js` SHA `0d160d6d98cf5fcafc358f2cd86ee2b84a26093b`; `backend/modules/assets/assets.service.js` SHA `8d1b2dfd29dfa301c052687b3f9e330145ed5a07`; `backend/prisma/schema.prisma` SHA `39fb35175b4daa6767d1575bc6f8eef8e3449066`; `backend/test/assets-tenant-ownership.test.js` SHA `8572ae5f4e239ba33e3c056ee8c3a4763fb7de95`; Phase 114 report.
- **Finding:** allocate reads asset status, validates employee, creates an allocation row, then separately marks the asset allocated. There is no transaction/conditional state transition or DB uniqueness mechanism for one active allocation per asset. Concurrent requests can both observe available state and create multiple active allocations. Removal similarly checks for active allocation and separately soft-deletes, allowing allocation/delete interleaving.
- **Required fix:** Serialize/atomically condition allocate, return and delete; enforce one active allocation per asset with a database constraint such as a partial unique index where supported; commit allocation and asset status together. Retain GAP-0027 for return employee/company integrity and GAP-0084 for branch reference validation.
- **Acceptance:** Disposable PostgreSQL tests prove concurrent allocations yield exactly one active allocation; allocation/delete cannot produce deleted-but-allocated state; concurrent return consumes one active allocation once; failure injection rolls back both writes.

## GAP-0136 — Employee document metadata is exposed without sensitive-data permission

- **Priority:** P1
- **Status:** Open — source-confirmed permission/data-shape mismatch; no authenticated API reproduction performed.
- **Module:** Employees / document confidentiality.
- **Evidence:** `backend/modules/employees/employees.routes.js` SHA `e778d21fa4b368fa3dd387b27e19b56c13c166c6`; `backend/modules/employees/employees.controller.js` SHA `9177cfaf8439dca730fb299a575f8863cfefc7de`; `backend/modules/employees/employees.service.js` SHA `1ba30c3b9e438998a74c0865f9dabe31b6412fad`; `backend/prisma/schema.prisma` SHA `39fb35175b4daa6767d1575bc6f8eef8e3449066`; Phase 115 report.
- **Finding:** `GET /employees/:id/documents` requires only `employees.view` and returns raw employee_documents rows, including `document_number` and `file_url`. Adjacent bank-account and PII-unmask readers require `view_sensitive`, but document listing has no equivalent gate or field redaction. Company scoping is present; role/field confidentiality is not.
- **Required fix:** Classify document types; gate document numbers/private file locations behind a sensitive/document permission; redact sensitive fields for ordinary profile viewers; ensure downloads use authenticated company/employee/document ownership and short-lived signed URLs.
- **Acceptance:** Role-matrix and authenticated API tests prove ordinary viewers cannot receive sensitive document identifiers or private file access; authorized sensitive viewers can; cross-company/employee IDs fail.

## GAP-0137 — Employee document creator can self-assert verification

- **Priority:** P2
- **Status:** Open — source-confirmed trust-boundary defect; no runtime request executed.
- **Module:** Employees / document verification.
- **Evidence:** `backend/modules/employees/employees.routes.js` SHA `e778d21fa4b368fa3dd387b27e19b56c13c166c6`; `backend/modules/employees/employees.service.js` SHA `1ba30c3b9e438998a74c0865f9dabe31b6412fad`; `backend/prisma/schema.prisma` SHA `39fb35175b4daa6767d1575bc6f8eef8e3449066`; Phase 115 report.
- **Finding:** Document creation requires only `employees.edit` and persists caller-supplied `isVerified` into `is_verified`. A profile editor can mark a document verified without a separate verifier permission, reviewer identity or verification workflow.
- **Required fix:** Force new documents to unverified; add a dedicated verification permission/action with reviewer identity, timestamp and audit history; prevent ordinary edit paths from changing verification status.
- **Acceptance:** Tests prove ordinary editor cannot set/change verification; authorized verifier can transition pending to verified/rejected with an auditable reviewer and timestamp; cross-company/document references fail.

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 116 checkpoint (2026-12-01)

- **Phase 116 report:** `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-116.md`; branch `architecture/postgres-tenant-isolation`; protected `main` untouched.
- **GAP-0138 P1:** Payroll `updatePayslip` accepts manual `lop_days` changes but recalculates only total deductions/net salary; it does not recalculate paid days, prorated earnings, gross, PF/ESI or parent run aggregates. A manual LOP correction can leave a mathematically inconsistent payslip and incorrect net/statutory bases. Require canonical full recalculation and aggregate reconciliation tests.
- **GAP-0139 P2:** Payroll `publishRun` leaves run status locked and sends emails on every call; no already-published guard or durable per-recipient delivery/idempotency ledger. Repeated requests can resend payslip emails. This is duplicate notification risk, not evidence of duplicate salary payment.
- Revalidated existing GAP-0106 (processRun multi-write atomicity), GAP-0107 (encashment-to-payslip traceability), GAP-0081 (salary structure ownership), GAP-0086 (payroll report child-reader scope). No duplicate IDs created.
- Only `backend/test/payroll-integration.test.js` was identified as a dedicated Payroll integration test. It documents initial calculation, PF/ESI, multi-company isolation and basic lifecycle coverage; it does not cover manual LOP edits, aggregate reconciliation, repeat/concurrent publication, delivery idempotency or processing fault injection. It skips without `PAYROLL_TEST_TENANT_DATABASE_URL`. No tests executed.
- Static source/schema/test-inventory review only; no HTTP/browser/DB/SQL/migration/payment/provider/deployment/backup operations. No application source/test/schema/SQL changes; `copyAllowed=false`.
- Payroll remains Not Assessed pending full module evidence and exact-head integration/E2E verification. Continue with PostgreSQL tenant/RLS and backup/restore release gates; preserve all P0/P1 blockers.

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 117 checkpoint (2026-12-01)

- Phase 117 report: HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-117.md; branch architecture/postgres-tenant-isolation; protected main untouched.
- GAP-0140 P2: backupService.cleanOldBackups reads only the first Google Drive files.list page and first OneDrive /children page; neither nextPageToken nor @odata.nextLink is followed. Older backups beyond the first page can survive configured retention. Require complete paginated cleanup tests for both providers.
- Revalidated without duplicates: GAP-0006 P0 restore/shared-storage/Central+MinIO coverage and permanent-deletion fail-closed gate; GAP-0035 unencrypted dump artifacts; GAP-0050/GAP-0052 scheduler and coverage limitations; GAP-0074 OneDrive app-only token vs /me endpoint; GAP-0075 absence of evidenced managed backup provider; GAP-0076/GAP-0077 dormant/mismatched scheduler.
- Positive safety controls remain: shared/legacy/unready tenant targets rejected; dedicated schema must match tenant UUID; permanent deletion remains blocked before DB resolution or destructive work pending independent restore verification.
- Backup target unit test exists but does not cover provider pagination, dump/upload, restore, Central/MinIO completeness, scheduler runtime or deletion approval. No tests executed.
- Static source/schema/test-inventory review only; no backup/restore/provider/DB/SQL/migration/deployment/credential/destructive operations. No application source/test/schema/SQL changes; copyAllowed=false.
- Backup/restore remains P0 release-blocking. Never remove deletion guard without independently verified restore and ownership/approval evidence.
## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 118 checkpoint (2026-12-01)

- Phase 118 report: HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-118.md; branch architecture/postgres-tenant-isolation; protected main untouched.
- No new gap ID. Revalidated P0 GAP-0002 (operational companyId isolation proof), GAP-0003 (MSSQL historical lock/SQL; no canonical PostgreSQL operational baseline), GAP-0004 (storage classification/promotion/recovery incomplete), GAP-0047/GAP-0048 (Central RLS/deployed role/bootstrap verification), GAP-0120 (stale Central KYC permissive tenant policy can survive upgrade but not fresh bootstrap), and GAP-0124 (Central platform-admin lookup by user_id alone remains tenant-ambiguous).
- GAP-0030 remains superseded/not a defect under frozen architecture: operational HR data uses tenant DB/schema routing plus company_id predicates, not operational RLS.
- Positive controls: Central vs operational IDs are distinct; tenant resolver fails closed on unclassified/non-ready storage; RLS context is set and queried in one transaction. These controls do not replace exhaustive company ownership tests or live role/catalog verification.
- CI provisions disposable Postgres and runs static Central policy parity plus selected integration tests, but tenant migration workflow runs inventory-only test; db push is not a canonical migration chain. No live production DB/catalog/role inspection or test execution.
- Static source/schema/migration/CI review only; no app source/test/schema/SQL changes; copyAllowed=false. All P0 release gates remain open.
## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 119 checkpoint (2026-12-01)

- Phase 119 report: HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-119.md; branch architecture/postgres-tenant-isolation; protected main untouched.
- No new gap ID. Revalidated GAP-0003 P0 (operational Prisma migration history is MSSQL, no canonical PostgreSQL baseline), GAP-0047/GAP-0048 (Central live role/catalog and fresh-vs-upgrade verification), GAP-0078 (Railway startup migration is non-fatal and statement-by-statement), GAP-0115 (historical Central SQL syntax issue remains separate/open), GAP-0120 (stale KYC tenant policy may survive upgrade), and GAP-0004 (paid storage promotion/recovery incomplete).
- Migration inventory found component Central SQL artifacts plus a consolidated Central upgrade. README explicitly says not to separately rerun component migrations after consolidated upgrade; no machine-enforced Central migration ledger/manifest was found.
- Read-only tenant inventory and classification-preview SQL are diagnostics, not schema/data migrations. The only operational Prisma migration directory has MSSQL lock/history; package migrate script still invokes prisma migrate dev and is unsafe until the baseline is reconciled.
- railway.json chains a Central-only compatibility helper before server startup; helper applies only the 20260813 file statement-by-statement and swallows errors, matching existing GAP-0078. No migration or SQL was executed.
- Static inventory/config review only; no app source/test/schema/SQL changes; copyAllowed=false. Do not execute migrations without verified backup, dependency review and approval.
## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 120 checkpoint (2026-12-01)

- Phase 120 report: HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-120.md; branch architecture/postgres-tenant-isolation; protected main untouched.
- No new gap ID. GAP-0003 P0 strengthened: current operational Prisma schema has 82 models, while the only checked-in initial migration declares 76 tables. Six models are absent from that legacy SQL: backup_config, employee_addresses, employee_education, employee_family, employee_prev_employment and employee_onboarding_draft.
- The same legacy migration lock says MSSQL and SQL uses SQL Server dialect; no canonical PostgreSQL operational migration directory/upgrade chain exists. CI db push is disposable schema setup, not migration-chain evidence.
- This is a name-level source comparison only; it does not prove these tables are absent from a live DB. No database/catalog query or migration was performed. Keep GAP-0003 P0 Open.
## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 121 checkpoint (2026-12-01)

- Phase 121 report: HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-121.md; branch architecture/postgres-tenant-isolation; protected main untouched.
- No new gap ID. The six models absent from the legacy initial migration were traced: employee_addresses, employee_education, employee_family, employee_prev_employment and employee_onboarding_draft have active service/controller/route usage; operational backup_config exists in Prisma but inspected backup executor reads Central backup_config via centralPrisma, so operational model active use remains uncertain/dormant pending complete reference classification.
- GAP-0003 P0 remains open; GAP-0082 P1 nested Employee ownership and GAP-0118 P2 onboarding draft employee/company reference remain open. No duplicate IDs.
- No dedicated nested Employee route/service ownership test file was found in backend/test directory listing. No tests executed; static source/schema/test-inventory only; no DB/SQL/migration/deployment/backup/restore operations; no app source/test/schema/SQL changes.
## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 122 checkpoint (2026-12-01)

- Phase 122 report: HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-122.md; branch architecture/postgres-tenant-isolation; protected main untouched.
- GAP-0141 P1: Employee education, family/nominee and previous-employment bulkReplace methods soft-delete all active rows first, then insert replacements sequentially without an encompassing transaction. A later insert failure leaves old rows hidden and only a partial replacement set visible. Require full payload validation and transactional delete+insert with failure-injection rollback tests.
- GAP-0082 remains separately open for parent employee company ownership; GAP-0046/GAP-0102 and GAP-0118 remain open. No duplicate ID.
- employee-workbook-schema.test.js validates workbook schema/references, not API bulk replacement transaction rollback; no dedicated Employee extended-service bulk test found. No tests executed.
- Static source/controller/route/test inventory only; no app source/test/schema/SQL changes; copyAllowed=false; main untouched.

## Cycle 01 Phase 123 — Employee/company reference matrix (2026-12-01)

- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-123.md`.
- **No new GAP ID.** Matrix review across Leave, Attendance and Payroll reconfirmed application-level company checks in selected paths while database foreign keys remain ID-only for multiple employee/leave-type/salary-structure relations. This is already captured by GAP-0046; do not create one duplicate finding per model.
- Revalidated GAP-0081 salary-structure ownership, GAP-0086 Payroll report child readers, GAP-0094 employee-shift reader company predicate, GAP-0106 Payroll processing atomicity, GAP-0122 Leave application/balance/attendance atomicity, GAP-0123 Attendance regularization/overtime atomicity and GAP-0002 exhaustive two-company isolation proof.
- Positive controls and test-inventory limits are recorded in the Phase 123 report. No tests executed; no app source/test/schema/SQL changed; protected main untouched.


## Cycle 01 Phase 124 — Workforce reference matrix (2026-12-01)

- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-124.md`.
- **No new GAP ID.** Revalidated GAP-0046, GAP-0027, GAP-0083, GAP-0084, GAP-0105, GAP-0133, GAP-0134 and GAP-0135. Existing IDs remain the canonical remediation records; do not split same-company FK weaknesses into per-model duplicates.
- Performance dashboard aggregates appraisals/goals through a company-owned active cycle but child predicates are cycle-ID-only; malformed persisted cross-company employee references could contaminate aggregates. This is recorded under GAP-0046, not a new finding.
- Expense approval still updates caller-supplied expense item IDs without claim_id binding and without one encompassing transaction (GAP-0083). Asset return allocation employee ownership remains GAP-0027; branch validation GAP-0084; Training trainer/department validation GAP-0105.
- Employee exit/FnF helper was found but no active standard route/controller exposure established; no active endpoint finding assigned. GAP-0026 remains Fixed — Awaiting CI/E2E verification.
- Static review only; no tests executed; no app source/test/schema/SQL changed; protected main untouched.


## Cycle 01 Phase 125 — Compliance, onboarding and import/export (2026-12-01)

- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-125.md`.
- **GAP-0142 (P2, Compliance): Open.** Mounted PUT /pf/uan validates only that the updates array is non-empty, then sequentially updates each employee by id + company_id without prevalidating all targets or wrapping the batch in a transaction. A later missing/foreign employee or database failure can leave earlier UAN changes committed while the endpoint returns a generic 500. Validate all IDs and UAN payloads before writing, then transact the batch (or document and return explicit per-row partial-success outcomes); add failure-injection rollback and foreign/missing-ID tests.
- **GAP-0086 P2 revalidated:** Compliance and Reports resolve a company-owned payroll run, then fetch payslips by payroll_run_id alone and include employee data without an employee.company_id predicate. Existing Compliance integration test covers company-scoped run selection but not a deliberately mismatched payslip employee/run company.
- **GAP-0118 P2 revalidated:** onboarding draft saveStep checks draft ID + company but accepts optional employeeId without validating employee company and active/deleted state.
- **GAP-0096 P1 / GAP-0097 P2 revalidated:** employee CSV export still uses view permission rather than export permission; CSV formula prefixes remain unneutralized.
- **GAP-0046 P1 revalidated:** direct employee create parent organization IDs remain without same-company validation. Standard JSON bulk import resolves organization names from company-filtered lookup maps and returns explicit row-level partial-success results; do not confuse that contract with Compliance's all-or-error batch response.
- Employee workbook schema/validator has relational Employee Code checks and static tests, but no mounted standard XLSX import/export route was found. Treat as Not Wired / Not Verified, not a confirmed active import endpoint.
- No tests executed; no app source/test/schema/SQL changed; docs only; protected main untouched.


## Cycle 01 Phase 126 — Bulk contracts and Attendance / Leave / Payroll (2026-12-01)

- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-126.md`.
- **No new GAP ID.** Revalidated GAP-0046, GAP-0081, GAP-0086, GAP-0094, GAP-0106, GAP-0112, GAP-0122, GAP-0123, GAP-0138, GAP-0139 and GAP-0142.
- Attendance bulkMark validates each employee by id + company_id and returns per-row `saved`/`errors`, an explicit partial-success contract. Its audit write still attempts nonexistent `audit_logs.meta` and suppresses the failure (GAP-0112).
- Leave apply/approve/reject/cancel still separate application status, balance and attendance writes; GAP-0122 remains open. Attendance regularization/overtime status and attendance/comp-off writes remain non-atomic; GAP-0123 remains open.
- Payroll processRun deletes existing payslips, creates replacements, updates run totals/status and marks encashments paid as separate writes; GAP-0106 remains open. Salary structure ownership remains GAP-0081; self-payslip user/employee company binding GAP-0046; report child payslip scope GAP-0086.
- Employee JSON import and Attendance bulkMark expose per-row partial-success outcomes. Compliance UAN batch does not expose such a contract and may partially commit before returning 500; this is GAP-0142. Do not classify intentional partial-success APIs as all-or-nothing transaction defects without a stated contract.
- Static review only; no tests executed; no app source/test/schema/SQL changed; docs only; protected main untouched.


## Cycle 01 Phase 127 — Mounted route and permission matrix (2026-12-01)

- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-127.md`.
- **No new GAP ID.** Revalidated GAP-0009, GAP-0024, GAP-0025, GAP-0026, GAP-0028, GAP-0087, GAP-0088, GAP-0089, GAP-0095, GAP-0096, GAP-0099, GAP-0108 and GAP-0130.
- GAP-0009 strengthened with exact policy review targets: Expenses POST /upload is auth + module-entitlement guarded but has no explicit expenses.create action guard; confirm whether employee self-service upload is intended and bind it to the employee/claim workflow. Roles and Audit module-entitlement policy also require owner confirmation. Performance goal mutations and Training feedback/my-training routes are auth-only but their inspected services bind to the authenticated employee/company; do not treat those intended self-service routes as confirmed unscoped access.
- GAP-0024 revalidated: Recruitment interview feedback remains auth-only without assigned-interviewer authorization. GAP-0087 revalidated: Settings departments/designations/branches GETs omit settings.view. GAP-0095 revalidated: platform admin helper accepts role name super_admin. GAP-0096 revalidated: employee CSV export permission. GAP-0099 revalidated: public branch-link requester proof. GAP-0130 revalidated: Dashboard lacks company predicates and explicit module/action guard. GAP-0088/0089 Automation task authorization/cancellation remain open.
- module-entitlements.test.js covers middleware behavior, not every mounted route. ownership-regression.test.js covers selected service/controller contracts; no comprehensive route-matrix test was found in the inspected backend/test inventory. No tests executed; no route-level RBAC sign-off.
- Static review only; no app source/test/schema/SQL changed; docs only; protected main untouched.


## GAP-0143 — Employee bank-account mutations lack dedicated sensitive-write permission

- **Priority:** P1
- **Status:** Open — source-confirmed authorization inconsistency; no authenticated HTTP reproduction.
- **Module:** Employees / bank details / Payroll bank-transfer output.
- **Evidence:** `backend/modules/employees/employees.routes.js` SHA `e778d21fa4b368fa3dd387b27e19b56c13c166c6`; `backend/shared/middleware/permission.js` SHA `abd655f6c82bcf9728639cefe0b993712e654130`; `backend/modules/employees/employees.service.js` SHA `1ba30c3b9e438998a74c0865f9dabe31b6412fad`; `backend/modules/payroll/payroll.service.js` SHA `5426fe5692d9df9a767504b140b27d83dd11ac2c`; `backend/test/module-entitlements.test.js` SHA `25c8cdbe53887e50e05747f408ff88eb6f7c140d`; `backend/test/ownership-regression.test.js` SHA `779096d14539fb0f5883026c7a4375af223a7863`; Phase 128 report.
- **Finding:** GET bank accounts requires `employees.view_sensitive`, but POST/PUT/DELETE bank-account routes require only ordinary `employees.edit`. The sensitive permission middleware deliberately does not grant built-in tenant admin roles an implicit bypass; ordinary permission middleware does. Bank-account creation accepts an account number, encrypts it, and defaults the new account to primary while demoting existing primary rows. Payroll bankTransferReport consumes the primary non-deleted bank account.
- **Impact:** A user with ordinary employee-edit permission but no explicit sensitive-write permission can alter the bank destination represented in payroll bank-transfer output. This is a material financial-integrity/fraud exposure. No actual payment diversion or bank transfer was performed or established.
- **Positive control:** Service methods bind the parent employee to authenticated companyId; update/delete also bind the child row to that employee. Existing ownership tests cover foreign-company parent rejection. This does not address route-level permission tier.
- **Required fix:** Require explicit `employees.edit_sensitive` (or a separately approved equivalent bank-details permission) for bank create/update/delete; preserve company/employee/child checks; do not let ordinary tenant-admin role bypass grant sensitive write access; audit actor/time and before/after metadata without logging plaintext account numbers.
- **Acceptance:** Route-level tests deny ordinary `employees.edit` and built-in tenant admins lacking explicit sensitive permission; authorized sensitive editors can perform permitted actions; platform-admin policy is separately tested; foreign employee/bank IDs fail; plaintext account numbers never appear in logs or ordinary API responses; bank-transfer output reflects only the authorized primary account.

## Cycle 01 Phase 128 — Sensitive financial-data write authorization (2026-12-01)

- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-128.md`.
- **GAP-0143 P1 added:** Employee bank-account POST/PUT/DELETE routes use ordinary `employees.edit`, while bank-account GET requires `employees.view_sensitive`. The middleware has a stricter explicit sensitive-permission model; bank-account creation accepts an account number and makes the new row primary by default. Payroll bankTransferReport consumes the primary bank account. This creates a sensitive financial-write authorization gap; no real bank transfer or payment diversion is claimed.
- Positive controls: service layer verifies company-owned parent employee and update/delete child ownership. Existing ownership tests cover those checks, not route permission parity.
- Revalidated without duplicates: GAP-0009, GAP-0046, GAP-0088, GAP-0090, GAP-0091, GAP-0136 and GAP-0137.
- Static source/test-inventory review only; no tests executed; no application source/test/schema/SQL changes; docs only; `copyAllowed=false`; protected `main` untouched.


## Cycle 01 Phase 129 — Payroll, TDS and KYC sensitive-response principal binding (2026-12-01)

- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-129.md`.
- **No new GAP ID.** Payroll self-payslip and TDS declaration endpoints derive employeeId from authenticated `req.user.employeeId`, but do not independently verify active employee + authenticated company ownership; this remains GAP-0046. Payroll payslip detail returns a raw row while list uses an explicit projection; no cross-employee access via client-selected employee ID was established.
- Revalidated **GAP-0088**: root and nested KYC task list/detail routes are authentication-only, company-filter task rows, but return resultData/logs (and detail captcha image) without HR/creator authorization; worker result payload can contain sensitive Aadhaar/KYC data.
- Revalidated **GAP-0089**: task cancellation writes by task ID without company predicate; captcha/OTP/confirm actions pre-read by company but then update by task ID alone.
- Revalidated **GAP-0090**: root/nested KYC verify-contact routes lack HR/permission gate. Current Central lookup does not return the hash aliases consumed by the route, so a successful match oracle is not established; retain authorization/contract defect without overstating impact.
- Revalidated **GAP-0091**: HR-gated KYC link still accepts employeeId without validating operational company ownership. KYC detail/duplicate-check company-scope ambiguity remains under GAP-0088/GAP-0091.
- Static source/schema/test-inventory review only; no tests executed; no application source/test/schema/SQL changes; docs only; `copyAllowed=false`; protected `main` untouched.


## Cycle 01 — Phase 130: Reports, employee file visibility, audit logs and notifications (2026-12-01)

- Evidence: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-130.md`.
- **No new GAP ID.** Scope expansion of **GAP-0108 P1**: mounted `GET /api/v1/audit-logs` list and count queries omit `company_id`, although the detail and export endpoints include it. Add the authenticated company predicate to both list and count; test two-company list/count/search/cursor isolation. This is the same company-scope root cause as Dashboard activity; do not duplicate.
- Revalidated **GAP-0086 P2**: Reports payroll summary selects a company-owned payroll run but fetches payslips by `payroll_run_id` only, without an independent employee.company_id predicate.
- Revalidated **GAP-0037 P1**: employee photos are stored under `backend/uploads/employees`; server.js exposes the entire uploads directory through unauthenticated `express.static`. Product visibility/consent decision remains outstanding; private authenticated delivery is the safer default absent explicit public-avatar consent.
- Revalidated **GAP-0136 P1 / GAP-0137 P2**: employee document list returns raw document_number/file_url under employees.view; document creation still accepts caller-supplied isVerified. No private document download route was found in the inspected Employees route set.
- Revalidated **GAP-0096 P1 / GAP-0097 P2**: employee export still uses employees.view rather than employees.export; audit CSV export also quotes/doubles quotes but does not neutralize spreadsheet formula prefixes, same canonical CSV-injection root cause.
- Revalidated **GAP-0009**: sensitive audit values are exposed based on a hard-coded role-name allowlist rather than a separately explicit sensitive-audit permission policy. Revalidated **GAP-0098** as availability-only: WebSocket pushes match the full tenant/company tuple; process-local ticket storage remains a multi-replica availability concern.
- Notification configuration secrets are encrypted and GET returns presence flags, not plaintext secrets. Notification feed controller/service methods appear unwired in standard server mounts; do not treat dormant markRead helper as an exposed endpoint. If mounted later, bind announcement ID to company and recipient audience before marking read.
- Reports module's inspected mounted routes provide JSON summaries; no PDF/CSV report download route was found in the inspected Reports route/controller. This is a static inventory observation only.
- No tests executed; no HTTP/server/DB/SQL/object-store/deployment/payment/provider/customer-data operations. No app source/test/schema/SQL changed; documentation only; `copyAllowed=false`; protected `main` untouched.



## Cycle 01 — Phase 131: File ingress/egress, shared storage and backup artifacts (2026-12-01)

- Evidence: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-131.md`.
- **No new GAP ID.** Revalidated **GAP-0028 P1**: Expenses receipt upload uses Multer memoryStorage without size/type limits, does not invoke the available fail-closed ClamAV helper and has no explicit missing-file guard. Extend the same receipt lifecycle acceptance scope to validate that caller-supplied `receiptUrl` belongs to the authenticated company’s private MinIO object prefix and a successful upload; do not create a duplicate receipt-upload ID.
- Revalidated **GAP-0009**: mounted Expenses receipt upload is auth + module-entitlement guarded but lacks explicit `expenses.create`; owner must decide whether employee self-service upload is intended and constrain it to employee/claim workflow.
- Positive MinIO controls: UUID object key under company/module prefix, private/empty bucket policy and default one-hour presigned GET. Runtime bucket policy, credentials and URL expiry were not tested. MinIO helper defaults to minioadmin/minioadmin when environment values are absent; production credential state remains unverified, so no new production-compromise finding assigned.
- Assets routes/service and Asset model expose no active attachment upload/download path in the inspected files. Recruitment persists caller-supplied candidate `resume_url` but has no app-managed upload/download handler. Training schema has `training_certificates.certificate_url`, but inspected Training routes/service have no certificate operations; treat as dormant/unwired, not a live exposure.
- Revalidated **GAP-0035 P1**: backup dump is gzip-compressed but not application-layer encrypted before cloud upload. Revalidated **GAP-0074 P1**: OneDrive client-credentials token is used with Graph /me/drive. Revalidated **GAP-0076 P1 / GAP-0077 P1**: standard server does not start backup scheduler; hourly schedule misses non-zero minute configured times.
- No tests executed; no file upload/scan, MinIO/provider connection, DB/pg_dump, backup/restore, SQL/migration/deployment or customer-data operation. No app source/test/schema/SQL changed; docs only; `copyAllowed=false`; protected `main` untouched.



## GAP-0144 — Form 16 bulk response lacks a dedicated sensitive-export permission

- **Priority:** P1
- **Status:** Open — source-confirmed route permission/data-classification mismatch; no authenticated HTTP reproduction.
- **Module:** Compliance / TDS / Form 16.
- **Evidence:** `backend/modules/compliance/compliance.routes.js` SHA `ff820d673f9e210a63a3739290818328a0968220`; `backend/modules/compliance/compliance.controller.js` SHA `5866217fe794424514e3570063e5bb8f2658ae5c`; `backend/modules/compliance/compliance.service.js` SHA `4e914e8fcdcbc2043c8bac2695f7ce7b22a7f52b`; `backend/modules/employees/employees.service.js` SHA `1ba30c3b9e438998a74c0865f9dabe31b6412fad`; Phase 132 report.
- **Finding:** Mounted `POST /api/v1/compliance/tds/form16` requires only `compliance.create`. The controller returns a JSON array covering every company employee with employee code, name, email and annual gross/basic/HRA/PF/PT/TDS/net salary aggregates. This is sensitive bulk payroll/tax data, but the route does not require a dedicated sensitive-read/export permission. Company filtering is present; role-level confidentiality is not.
- **PAN qualification:** Employee creation encrypts PAN using the shared encryption helper. Form16 returns `employee.pan_number` unchanged rather than decrypting it. The current path therefore may return stored ciphertext rather than printable PAN; do not claim plaintext PAN disclosure. Fix the output contract as part of the same endpoint remediation.
- **Required fix:** Require a dedicated `compliance.export_sensitive` (or explicitly approved equivalent) permission at route and service boundaries. Do not treat generic create permission as authority to export payroll/tax data. Return only necessary Form16 fields and decrypt PAN only within the authorized output path.
- **Acceptance:** Create-only role denied; authorized sensitive exporter allowed; two-company isolation; no unapproved PAN/salary fields in ordinary responses; encrypted and legacy plaintext PAN fixtures produce correct authorized output; audit export actor, scope and period without logging sensitive values.

## Cycle 01 — Phase 132: Platform invoices, payslips, compliance filings and Form 16 output (2026-12-01)

- Evidence: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-132.md`.
- **GAP-0144 P1 added:** Form16 bulk JSON response returns employee identity and annual salary/tax aggregates under `compliance.create`, without a dedicated sensitive-read/export permission. Employee PAN is encrypted at write but Form16 passes the stored value through unchanged; do not assert plaintext PAN exposure.
- Revalidated GAP-0009, GAP-0046, GAP-0086 and GAP-0136 response-minimization context. Payslip list/detail remain principal-bound to req.user.employeeId; detail returns raw row including pdf_url, but no active payroll PDF generation/download route was found in the inspected Payroll service/router.
- Positive control: platform invoice PDF route is platform-admin guarded and fetches invoice by invoiceId + tenantId under tenant RLS. Tenant invoice list derives tenant from authenticated token. Compliance filing file_url is returned as metadata; no upload/download handler was found in inspected Compliance routes/service.
- No tests executed; no HTTP/PDF/employee-data/DB/SQL/object-store/provider/deployment/customer-data operation. No app source/test/schema/SQL changed; docs only; `copyAllowed=false`; protected `main` untouched.



## GAP-0145 — Payroll publication email omits the payslip PDF attachment

- **Priority:** P2
- **Status:** Open — source-confirmed caller/template contract mismatch; no email sent.
- **Module:** Payroll / payslip publication email.
- **Evidence:** `backend/modules/payroll/payroll.service.js` SHA `33328b0977fd4959cbacc0435dc1ff9499f49600`; `backend/shared/utils/emailService.js` SHA `e62ebc76d0c5a0669ede23f1afe93e22faccc2eb`; Phase 133 report.
- **Finding:** `emailService.sendPayslip` builds an attachment only when `pdfBuffer` is provided and the email body states that the payslip is attached. `payrollService.publishRun` calls it with email, name, month, year and netSalary but never supplies pdfBuffer; no PDF generation/buffer path appears in the inspected publishRun implementation. The active publication email therefore has no payslip attachment.
- **Required fix:** Either generate/obtain the correct employee-specific PDF and pass its buffer, or change the email copy to accurately direct the employee to the portal without claiming an attachment. Keep PDF generation bound to the same company, employee and payslip.
- **Acceptance:** Unit/integration test asserts correct employee-specific PDF attachment bytes, filename and content type; or, if no attachment is intended, asserts the email copy does not claim one. Include two-employee/two-company recipient isolation and publication retry behavior under GAP-0086/GAP-0139.

## GAP-0146 — User-controlled values are interpolated into outbound HTML email without escaping

- **Priority:** P2
- **Status:** Open — source-confirmed HTML template sink; no email sent or delivered exploit established.
- **Module:** Shared email service / notification event templates.
- **Evidence:** `backend/shared/utils/emailService.js` SHA `e62ebc76d0c5a0669ede23f1afe93e22faccc2eb`; `backend/modules/notifications/event-notifier.service.js` SHA `2384abc8eee86c055f8ea07fe1403d9ec4857827`; Phase 133 report.
- **Finding:** Shared HTML email templates interpolate dynamic values such as employee names, email addresses, leave/expense rejection reasons and other profile text directly into HTML strings. No common contextual HTML-escaping helper is applied to these text/attribute values. If markup is stored in one of these fields, it is emitted as markup in outbound email.
- **Required fix:** Apply a shared HTML text/attribute escaping helper to all untrusted values; validate URL schemes and attributes separately; preserve trusted structural HTML only. Review every email template and event-notifier emailHtml call site.
- **Acceptance:** Tests with angle brackets, quotes, ampersands and event-handler/URL payloads prove values render as inert text; trusted links retain only allowlisted schemes; verify no raw user input reaches HTML attributes or markup. No test email should be sent to real recipients.

## Cycle 01 — Phase 133: Employee exports, dashboard payloads and payroll/email delivery (2026-12-01)

- Evidence: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-133.md`.
- **GAP-0145 P2 added:** Payroll publishRun calls sendPayslip without pdfBuffer, while the template says the PDF is attached; attachment list is empty. Fix generation/buffer delivery or correct the email copy.
- **GAP-0146 P2 added:** user-controlled employee names/reasons and other values are interpolated into outbound HTML email templates without contextual escaping. Add a shared escaping helper and template regression tests.
- **GAP-0086 P2 expanded:** payroll publication fetches payslips by payroll_run_id only and uses included employee email as recipient without an employee.company_id predicate; same child-row company-integrity root as Reports/Compliance readers.
- Revalidated GAP-0139 (repeat publish emails), GAP-0096 (employee CSV export uses employees.view), GAP-0039/GAP-0097 (CSV formula injection), GAP-0108 (audit activity scope), GAP-0130 (Dashboard company predicates), and GAP-0144 (Form16 sensitive export policy).
- No Form16 PDF/email delivery path found in inspected Compliance module. No tests executed; no CSV/email/SMS/WebSocket/PDF/Form16/database/SQL/deployment/customer-data operation; no app source/test/schema/SQL changed; docs only; `copyAllowed=false`; protected `main` untouched.



### Phase 133 supplemental SMTP transport revalidation

- Revalidated **GAP-0128 P1**: shared email transport and SMTP test-email handler continue to set `tls.rejectUnauthorized = false`; certificate-chain/hostname verification remains disabled.
- Revalidated **GAP-0129 P2**: shared transporter cache key omits password and secure/TLS mode; notification configuration updates do not invalidate the cached transport. No SMTP connection or interception test was performed.



## GAP-0147 — Application logs contain unmasked personal identifiers

- **Priority:** P2
- **Status:** Open — source-confirmed logging/minimization issue; deployed log access and retention not inspected.
- **Module:** Shared logging / Employees / Notifications.
- **Evidence:** `backend/shared/utils/logger.js` SHA `a248c0c057aba2bce1fe049af2624d88b937184e`; `backend/modules/employees/employees.service.js` SHA `1ba30c3b9e438998a74c0865f9dabe31b6412fad`; `backend/shared/utils/emailService.js` SHA `e62ebc76d0c5a0669ede23f1afe93e22faccc2eb`; `backend/modules/notifications/event-notifier.service.js` SHA `2384abc8eee86c055f8ea07fe1403d9ec4857827`; Phase 134 report.
- **Finding:** Employee creation logs full employee name at info level; employee search logs raw search text at debug level (which may be an email address or phone); EmailService logs recipient email; EventNotifier logs recipient email/phone in provider failure metadata. Winston serializes metadata to console/file logs and no central PII/secret redaction is configured. Log rotation limits size/count but does not establish access controls or secure retention.
- **Required fix:** Mask or replace direct identifiers with opaque correlation IDs; centrally redact email, phone, PAN, Aadhaar, bank/account, token and password fields in message strings, nested metadata and error/provider objects. Keep operationally necessary identifiers only where explicitly justified and access-controlled.
- **Acceptance:** Logger tests prove sensitive values do not appear in console/file output, including nested error metadata and debug paths; correlation remains possible through opaque IDs; deployment separately verifies log-file access permissions, shipping and retention.

## Cycle 01 — Phase 134: Logging, audit payloads and provider error handling (2026-12-01)

- Evidence: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-134.md`.
- **GAP-0147 P2 added:** employee names, email addresses and phone numbers are emitted in routine/error logs without central PII redaction.
- Revalidated **GAP-0128 P1 / GAP-0129 P2**: SMTP certificate verification remains disabled; transporter cache omits password and TLS mode. Revalidated **GAP-0146 P2** email template escaping.
- Generic `auditMiddleware` stores whole req.body but repository call-site search found only its own definition/export; treat it as dormant, not an active raw-request audit sink. Active employee audit writer uses selective fields; unmask log records field names, not plaintext values. GAP-0112 Attendance metadata mismatch is carried forward from prior evidence.
- No tests executed; no log files, email/SMS/provider/SMTP connection, database/audit data, deployment filesystem or customer data accessed. No app source/test/schema/SQL changed; docs only; `copyAllowed=false`; protected `main` untouched.



## GAP-0148 — KYC upload persists files before HR authorization and leaks temp files on early returns

- **Priority:** P1
- **Status:** Open — source-confirmed middleware-order and cleanup defect; no upload executed.
- **Module:** Automation / Aadhaar KYC XML upload.
- **Evidence:** `backend/modules/automation/kyc/kyc.routes.js` SHA `9597a8b15c50ad807fbb6534b036690f4d7f3202`; `backend/server.js` SHA `681496f2a86b4ca6ed7d17eb5c91ecae6a63b06c`; Phase 135 report.
- **Finding:** `POST /upload-xml` executes Multer diskStorage before checking the HR role. An authenticated non-HR user can cause a file write and then receive 403; this branch does not unlink the file. Unsupported extension, ZIP with no XML and ZIP decrypt-failure early returns also bypass unlink. Success and thrown-error paths attempt cleanup. The temp path is repository-root `uploads/kyc_temp`, not the standard `backend/uploads` static directory; public exposure was not established.
- **Required fix:** Check HR role before Multer; allow only XML/ZIP; wrap all processing in try/finally and unlink every uploaded temp file; add bounded orphan TTL cleanup and monitoring.
- **Acceptance:** non-HR requests create no file; HR success/failure/invalid extension/invalid ZIP/no XML/wrong share code all leave no temp artifact; repeated invalid uploads do not grow disk usage.

## GAP-0149 — KYC ZIP processing lacks decompressed-size and archive complexity limits

- **Priority:** P1
- **Status:** Open — source-confirmed parser resource-boundary gap; no archive constructed or processed.
- **Module:** Automation / Aadhaar KYC ZIP parser.
- **Evidence:** `backend/modules/automation/kyc/kyc.routes.js` SHA `9597a8b15c50ad807fbb6534b036690f4d7f3202`; Phase 135 report.
- **Finding:** Multer caps compressed upload at 20 MB, but AdmZip reads a selected entry fully into memory and no expanded XML size, aggregate expanded size, entry-count, compression-ratio or processing-time cap is enforced in the inspected handler. A compressed archive may expand to a much larger Buffer/string and exhaust process memory/CPU.
- **Required fix:** Enforce compressed and expanded limits before full read; reject excessive entry counts and compression ratios; select only the expected XML entry; parse in a bounded worker with timeout and memory budget.
- **Acceptance:** reject oversized expanded entries, high-ratio archives, excessive entry counts and malformed/encrypted archives within bounded memory/time; valid Aadhaar XML/ZIP remains supported.

## GAP-0150 — GST automation endpoints are unauthenticated and retain unbounded scrape tasks

- **Priority:** P1
- **Status:** Open — source-confirmed route/mount/task-lifecycle issue; no endpoint invoked.
- **Module:** Automation / GST lookup.
- **Evidence:** `backend/server.js` SHA `681496f2a86b4ca6ed7d17eb5c91ecae6a63b06c`; `backend/modules/automation/gst/gst.routes.js` SHA `859f6449fe0959ed7c602ad977bef183efacc2ff`; `backend/modules/automation/gst/gst.service.js` SHA `ca8a215580a64cb28c4d81c48858a031c0db4538`; Phase 135 report.
- **Finding:** Server mounts GST router directly at `/api/v1/gst`; the router imports auth but never applies it or route-level auth/permission checks. Cached lookup, Playwright scrape trigger, assisted CAPTCHA sessions and task status are public and lack rate limits. Each trigger adds a UUID task to a process-local Map; completed/failed tasks have no expiry/eviction. Status returns logs/result to anyone with the task UUID. GST registry data is public business information; no confidential employee-data disclosure is claimed. Trigger/submit pass caller-supplied `req.body.tenantId` into optional GST audit metadata, so if audit logging is enabled tenant attribution can be spoofed.
- **Required fix:** Decide which cached lookup is intentionally public; authenticate/authorize scrape and assisted flows or apply strict public rate/cost controls. Derive audit tenant/user identity only from verified claims; rate-limit by IP/tenant/GSTIN; cap concurrent browser tasks; add TTL/eviction and owner binding for status/result retrieval.
- **Acceptance:** unauthenticated scrape/session calls denied or rate-limited under an explicit public contract; caller cannot set audit tenant attribution; task concurrency and Map size stay bounded; expired/foreign task IDs return 404/403; multi-instance behavior tested.

## Cycle 01 — Phase 135: KYC uploads, GST public endpoints and inbound trust boundaries (2026-12-01)

- Evidence: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-135.md`.
- **GAP-0148 P1 added:** KYC upload writes to disk before HR authorization; non-HR and several early-return paths leave temp files behind.
- **GAP-0149 P1 added:** KYC ZIP entry is read fully into memory without expanded-size/entry-count/compression-ratio bounds.
- **GAP-0150 P1 added:** GST router is mounted without auth/rate limits; Playwright tasks are stored in an unbounded Map; status lacks owner binding; optional audit tenant attribution is caller-supplied.
- Positive control: Razorpay webhook verifies HMAC over raw request bytes and uses a durable event inbox with payload digest/event ID conflict handling. Revalidated GAP-0099 as related but distinct public branch-link abuse.
- No tests executed; no file upload/ZIP parse/GST lookup/browser automation/webhook/provider/DB/audit-data operation. No app source/test/schema/SQL changed; docs only; `copyAllowed=false`; protected `main` untouched.



## GAP-0151 — Aadhaar Offline e-KYC XML signature is not verified before KYC data is accepted

- **Priority:** P1
- **Status:** Open — source-confirmed absence of XML signature verification in the reviewed upload/save path; no forged XML submitted.
- **Module:** Automation / Aadhaar KYC authenticity.
- **Evidence:** `backend/modules/automation/kyc/kyc.worker.js` SHA `26ae5280edba2de48cf520ff6c5832a842b8427b`; `backend/modules/automation/kyc/kyc.routes.js` SHA `9597a8b15c50ad807fbb6534b036690f4d7f3202`; `backend/modules/automation/automation.routes.js` SHA `8a1d3599a6149e26edbaa358cab4d5363d87689d`; Phase 136.
- **Finding:** `parseKycXml` extracts fields with regular expressions and does not validate XML Digital Signature, signed payload, UIDAI certificate or certificate validity. Both upload handlers call this parser. Both save-after-review handlers accept client-supplied `kycData` and `aadhaarHash` and persist them without binding to a server-held verified file digest/result. Contact mobile/email hash matching is optional and is not a substitute for verifying the UIDAI signature.
- **Impact:** A forged or modified XML can be presented and persisted as Aadhaar offline e-KYC data after HR review. No forged file or exploitation was attempted.
- **External basis:** UIDAI's official Offline Paperless e-KYC technical guidance describes the XML as digitally signed and specifies signature validation with UIDAI's public certificate before relying on its demographic data.
- **Required fix:** Verify XMLDSig using the current UIDAI certificate set and a hardened XML parser; reject unsigned/invalid/altered documents; bind review and save to a server-held verified document digest and actor/company context; persist only server-verified parsed fields.
- **Acceptance:** official valid XML passes; modified fields/photo/digest/signature, unsigned XML, invalid/expired/untrusted certificates and signature-wrapping cases fail; client cannot alter KYC data between upload/review/save; no record is saved unless verification succeeds.

## GAP-0152 — Duplicate KYC route implementations shadow the nested KYC router

- **Priority:** P2
- **Status:** Open — source-confirmed duplicate route declarations and mount order; no HTTP route trace executed.
- **Module:** Automation / KYC route ownership.
- **Evidence:** `backend/server.js` SHA `681496f2a86b4ca6ed7d17eb5c91ecae6a63b06c`; `backend/modules/automation/index.js` SHA `3cbdc27fe387779101889f6b3aba75e271d08344`; `backend/modules/automation/automation.routes.js` SHA `8a1d3599a6149e26edbaa358cab4d5363d87689d`; `backend/modules/automation/kyc/kyc.routes.js` SHA `9597a8b15c50ad807fbb6534b036690f4d7f3202`; Phase 136.
- **Finding:** Automation index mounts `automation.routes.js` at root before mounting `kyc.routes.js` at `/kyc`. Both declare overlapping effective endpoints, including upload and save-after-review. The earlier root router has matching handlers and sends a response, so the nested KYC handlers are shadowed for these paths. The duplicate implementations have drifted in datasource fallback and payload handling.
- **Impact:** Maintainers can patch the nested module while requests continue to execute the earlier root implementation. This makes security fixes and behavior difficult to reason about; it compounds GAP-0148 and GAP-0113 but is a distinct route-ownership defect.
- **Required fix:** Remove duplicate KYC endpoint declarations from the shared automation router and keep one canonical KYC router. Keep task list/input routes in the shared router only.
- **Acceptance:** route tests prove every KYC URL reaches one canonical handler; upload authorization/cleanup and worker datasource propagation are tested against that handler.

## Cycle 01 — Phase 136: Aadhaar XML authenticity and KYC route ownership (2026-12-03)

- Evidence: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-136.md`.
- Added GAP-0151 P1 (missing UIDAI XML signature verification and unbound client-supplied save payload) and GAP-0152 P2 (duplicate KYC endpoint implementations with root-router shadowing).
- Reinforced GAP-0148 (upload-before-HR/cleanup), GAP-0149 (ZIP resource limits), GAP-0113 (worker datasource propagation), GAP-0042 (customer DB outbound network boundary), and GAP-0010/GAP-0038 (no actual XLSX pipeline).
- Negative scope check: Playwright CAPTCHA image fetch occurs in the browser page context against a DOM image source, not as a Node arbitrary-URL fetch; no new SSRF finding assigned from that line.
- Static review only; no tests, uploads, XML/ZIP parsing, arbitrary URL fetch, database access, deployment, payment or customer-data operation. No app source/test/schema/SQL changed; `main` untouched.


## GAP-0153 — Tenant SMTP configuration can initiate outbound connections to unvalidated destinations

- **Priority:** P1
- **Status:** Open — source-confirmed missing destination/egress policy; no private address contacted.
- **Module:** Notifications / SMTP / outbound network security.
- **Evidence:** `backend/modules/notifications/notification.routes.js` SHA `67c42ce109d88ac8286a73808ce7d1a186dddd37`; `backend/modules/notifications/notification.config.service.js` SHA `7a963f1b197d1a4668b7ebdae3ea753c42f41dd6`; `backend/shared/utils/emailService.js` SHA `e62ebc76d0c5a0669ede23f1afe93e22faccc2eb`; Phase 137.
- **Finding:** Tenant users with `settings.edit` can save arbitrary SMTP host/port values. The test-email service constructs Nodemailer directly from those persisted values and calls `verify()`/ `sendMail()` without rejecting private, loopback, link-local, metadata or otherwise unauthorized destinations. Routine email delivery uses the same verified tenant SMTP host. The permission gate limits who can configure the endpoint but does not constrain network destinations.
- **Impact:** A tenant administrator may cause the shared application runtime to initiate SMTP connections to internal/private destinations, creating an SSRF/network-probing boundary. Actual reachability depends on deployment egress controls and was not tested.
- **Required fix:** Enforce an operator-controlled SMTP destination policy in both test and delivery paths; validate DNS A/AAAA results and re-check at connection time; block loopback/private/link-local/metadata/reserved destinations in managed SaaS; constrain ports/timeouts; support private SMTP only through an explicit deployment-controlled customer-hosted policy. Keep TLS certificate verification enabled under GAP-0128.
- **Acceptance:** blocked IP ranges and DNS rebinding are rejected; permitted public SMTP works; settings-save and test routes cannot bypass policy; customer-hosted private SMTP requires an explicit deployment flag; no network request is made to blocked destinations.

## Cycle 01 — Phase 137: Tenant SMTP outbound destination boundary (2026-12-03)

- Evidence: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-137.md`.
- Added GAP-0153 P1: tenant-configurable SMTP host/port can cause outbound connections to destinations without an explicit egress/host allow-deny policy.
- GAP-0128 (SMTP TLS certificate verification) and GAP-0129 (transport cache invalidation) remain separate findings.
- Static review only; no SMTP connection, DNS lookup, private-network probe, email/SMS send, test or customer-data access. No app source/test/schema/SQL changed; `main` untouched.


## GAP-0154 — Historical alias of GAP-0089: KYC automation task cancellation ownership

- **Historical observation priority:** P2
- **Current disposition:** Superseded duplicate/subset of canonical GAP-0089 (P1). Phase 138 re-discovered the same task-ID-only cancellation update already recorded under GAP-0089; preserve GAP-0154 for traceability but do not create a second remediation item.
- **Module:** Automation / KYC task lifecycle / authorization.
- **Evidence:** `backend/modules/automation/automation.routes.js` SHA `8a1d3599a6149e26edbaa358cab4d5363d87689d`, lines 488–495; Phase 138. `backend/server.js` SHA `681496f2a86b4ca6ed7d17eb5c91ecae6a63b06c` mounts `/api/v1/automation`.
- **Finding:** `POST /task/:taskId/cancel` directly updates `automation_tasks` by ID only. Unlike task list/detail and other input handlers, it does not first bind the task to `req.user.companyId`, does not apply a company predicate at the write boundary, and has no explicit role/permission gate or cancellable-state guard.
- **Impact:** An authenticated user who obtains another company's task ID can attempt to cancel its KYC automation task, creating cross-company workflow disruption. IDs are not authorization credentials.
- **Required fix:** Require the intended KYC/HR permission; perform a company-scoped lookup and conditional company-scoped state transition; reject terminal/replayed transitions; verify worker cancellation and resource cleanup.
- **Acceptance:** Two-company negative test proves foreign task cancellation is rejected; unauthorized same-company actor is rejected; authorized active-task cancellation succeeds; completed/failed/repeated cancellation cannot rewrite terminal state; worker stops and releases browser/temp resources.

## Cycle 01 — Phase 138: KYC automation task ownership and cancellation

- Evidence: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-138.md`.
- Phase 138 originally recorded GAP-0154 P2 for the unscoped KYC task cancellation update. Subsequent Module 00 duplicate adjudication maps it to existing GAP-0089 P1; preserve GAP-0154 as a historical alias. GAP-0089's broader scope also covers CAPTCHA/OTP/confirm writes that pre-read company ownership but update by task ID alone.
- Static source review only; no HTTP requests, task mutation, cross-company test, database access or worker execution. No app source/test/schema/SQL changed; `main` untouched.


## 2026-12-03 Module 00 duplicate adjudication — GAP-0154 → GAP-0089

- Phase 138's GAP-0154 is not an independent defect. Phase 42 and subsequent reviews already record the same KYC automation task cancellation endpoint updating by task ID without company/actor predicates under GAP-0089 P1.
- GAP-0089 additionally records CAPTCHA/OTP/confirmation writes that pre-read by company and then update by task ID only. Keep the broader GAP-0089 scope and extend its acceptance to company-scoped conditional writes, permission checks, cancellable-state transitions, replay/terminal-state behavior and worker cleanup.
- Preserve GAP-0154 as a historical alias with its original P2 observation; current disposition is Superseded duplicate/subset. One remediation task only: GAP-0089. No cross-company runtime test or task mutation was performed.


## Mainline status reconciliation — 2026-12-16

The following dispositions supersede older snapshot statements above where they conflict. Historical findings are retained for audit traceability.

- **GAP-0002 / Issue #18 — OPEN P0.** Shared Operational-schema tenant isolation is not signed off. A complete 82-model/API/service/raw-SQL/worker/export audit and adversarial two-company PostgreSQL tests under the restricted application role remain required.
- **GAP-0018 — FIXED (source + exact-head CI).** Attendance approval/rejection routes enforce Attendance permissions; service checks authenticated company ownership and uses conditional transactional state claims.
- **GAP-0071 — PARTIALLY REMEDIATED / OPEN.** Legacy Attendance shift/holiday handlers now delegate to company-scoped Settings service operations. Duplicate route compatibility and full external-caller inventory remain.
- **GAP-0073 — PARTIALLY REMEDIATED / OPEN.** Legacy and canonical shift/holiday writes share the setup-complete and HR-admin guard plus Attendance permission. Broader role taxonomy and deployed-JWT/runtime verification remain.
- **GAP-0081 — FIXED for salary-structure writer/read ownership (source + PostgreSQL rejection tests).** Salary structure is checked by ID, company and active/deleted state before salary-history mutation.
- **GAP-0082 — SOURCE REMEDIATION PRESENT / API ACCEPTANCE OPEN.** Nested Employee services validate the parent Employee against authenticated company before child reads/writes. Authenticated two-company API/PostgreSQL proof remains.
- **GAP-0123 — TRANSACTIONAL REPLAY/ROLLBACK FIX VERIFIED in prior exact-head CI and disposable PostgreSQL tests.** Conditional claims prevent duplicate regularization/overtime decisions and comp-off credits. The additional HTTP conflict-response mapping is now on main; latest Backend CI is pending.
- **GAP-0138 — FIXED (source + exact-head CI and disposable PostgreSQL).** Manual LOP edits recalculate payslip components and payroll-run aggregates transactionally.
- **GAP-0141 — PARTIALLY REMEDIATED.** Employee education/family/previous-employment bulk replacements use transactions and regression tests; full payload validation and real PostgreSQL rollback acceptance remain.
- **GAP-0136 / GAP-0137 — SOURCE GUARDS PRESENT; ROLE/RESPONSE ACCEPTANCE OPEN.** Sensitive employee-document listing is permission-gated and callers cannot self-assert document verification. Complete authenticated role-matrix, response-minimization and audit verification remains.
- **GAP-0139 — DELIVERY LEDGER IMPLEMENTED on main with the newer 20261215 migration and PostgreSQL migration/integration tests.** SMTP semantics remain at-least-once, not exactly-once; operational monitoring and production rollout are separate gates.
- Payroll, Employee, Recruitment and Attendance are not globally production-signed-off by these scoped fixes. No production/customer database was accessed or migrated.

## 2026-12-16 Phase 143 follow-up — Issue #18 and shift-reader disposition

This is the latest source/CI reconciliation and supersedes older snapshot wording where it conflicts. Historical phase records remain unchanged for traceability.

- **GAP-0002 / Issue #18 — OPEN P0.** The current Operational Prisma inventory is 87 models, not the earlier 82-model snapshot. Backend Tests run 3677 passed 713/713 with zero skips; Tenant Migration PostgreSQL Integration run 3018 passed. These runs verify the current PR #24 head only; the complete 87-model × mounted API/service/worker/raw-SQL/import/export matrix and full adversarial coverage remain incomplete.
- **GAP-0094 — FIXED for reviewed Attendance and Leave shift-reader paths (source + restricted-role PostgreSQL corruption test).** Attendance check-in and Leave working-day calculation both require the related Shift to have company_id equal to the authenticated company. A two-company PostgreSQL fixture deliberately links a Company A Employee to a Company B Shift and verifies neither reader uses the foreign shift. The employee_shifts table still has scalar employee_id/shift_id references and no composite same-company FK; no DDL change was made. This fix is on PR #24 and pending merge.
- Attendance regularization approval compare-and-set now includes the employee_id whose company ownership was validated before the update. A regression test simulates reassignment between read and update and proves no attendance write occurs.
- Focused Operational raw SQL review found company predicates in Attendance pending regularization join, Employee code allocator, Recruitment candidate conversion allocator and Leave employee mutex lock. Employee CSV export and bulk import use the authenticated company context and company-scoped reference maps. This is not a repository-wide SQL certification.
- The 15 models without direct company_id or a Prisma relation remain classified as root, global, employee/parent-owned, or dormant; OTP identifiers are explicitly namespaced by tenant + company + normalized email. No dormant table was deleted.
- GST public lookup remains outside Issue #18's Operational isolation proof and is separately tracked under GAP-0150 for public-route rate/cost/task-lifecycle controls. No GST route policy was changed.
- No production/customer database, migration, deployment, live provider operation or customer data was touched. PR #24 remains open and unmerged.


## 2026-12-16 — parent-owned child reader follow-up (PR #24)

- **Training:** `training.service#get` now filters feedback rows by independently verified company-owned Employee IDs. Previously the Training parent was company-scoped, but the feedback author `employee_id` was scalar-only and unfiltered. Unit regression added; exact code/test head `ec6107d715ed1c97931c0157fd2c386738d43ab7`; Backend Tests run 3682 passed 715/715 with zero skips.
- **Assets:** `assets.service#get/list` now filter child allocations by independently verified company-owned Employee IDs. This avoids returning foreign Employee allocation rows and their FnF deduction metadata through a Company A Asset. Unit regression added; CI not yet observed for this head.
- These are selected reader-path remediations, not full module certification. Restricted-role PostgreSQL corruption tests for these two child references remain outstanding. Tenant Migration PostgreSQL Integration run 3023 also passed on the exact code/test head. GAP-0002 / Issue #18 remains OPEN P0. No production/customer database, migration or deployment was touched.


## 2026-12-16 — parent-owned child readers and Expense decision atomicity (PR #24)

- **Training feedback:** `training_feedback.employee_id` is scalar-only; the Training detail reader now independently filters feedback authors by Employee company. Same-company historical feedback is retained for soft-deleted employees; foreign-company feedback is omitted. Restricted-role PostgreSQL corruption test and unit regression passed in Backend Tests run 3694.
- **Asset allocations:** Asset detail/list independently filter child allocations by Employee company. Restricted-role PostgreSQL corruption test proves a Company A Asset linked to a Company B Employee does not expose the allocation or FnF deduction metadata. Backend Tests run 3694 passed.
- **Recruitment interview feedback:** Interview detail/list and Candidate detail now filter feedback rows by the feedback author's user company; historical inactive same-company users remain visible. Unit and restricted-role PostgreSQL corruption test passed in Backend Tests run 3694.
- **Expenses / GAP-0083:** approval validates all supplied item IDs belong to the selected claim before writes, uses item ID + claim ID predicates, and wraps item and claim decisions in one transaction. The final claim CAS binds to validated employee ID + pending status. Rejection uses the same owner/status CAS. Mixed valid/foreign item fixture proves rollback. `ITEM_NOT_FOUND` maps to 404; stale/non-pending decision maps to 409. Exact-head Backend Tests run 3694 passed 722/722 with zero skips.
- **Exact code/test head:** `34e820c00d33afaa4ac01e2c90b6146957a90ca9`; Tenant Migration PostgreSQL Integration run 3035 passed.
- These are selected path fixes only. GAP-0002 / Issue #18 remains OPEN P0; the full 87-model matrix and complete adversarial coverage remain outstanding. PR #24 remains open and unmerged. No production/customer DB, migration or deployment was touched.


## 2026-12-17 — GAP-0002 selected Department aggregate follow-up

- `settings.listDepartments` and `settings.deleteDepartment` previously used unfiltered relation counts for employees. A corrupted foreign-company Employee → Department scalar reference could inflate the displayed count or block the owning company's Department soft-delete.
- Replaced the relation counts with explicit `employees.company_id = authenticated company_id` group/count queries.
- Added unit tests and restricted-role PostgreSQL corruption coverage in `settings-company-ownership.integration.test.js`: Company B Employee → Company A Department does not affect Company A's count or prevent Company A from retiring the Department.
- Exact code/test head `85252e3be138a2a3151cf64b6c8166a947516386`: Backend Tests run 3774 **750 passed, 0 failed, 0 skipped**; Tenant Migration PostgreSQL Integration run 3115 **passed**.
- This is one selected aggregate-reader/lifecycle fix. GAP-0002 / Issue #18 remains OPEN P0; the full 87-model × mounted API/service/worker/raw-SQL/import/export matrix and full adversarial coverage are not certified. No production/customer DB, migration or deployment was touched.


## 2026-12-17 — GAP-0002 Training and Payroll aggregate follow-up

- Training list totals previously counted all nomination/attendance child rows by training ID, even if a corrupted scalar `employee_id` referenced another company. The service now groups child rows only for Employee IDs belonging to the authenticated company.
- Payroll salary-structure lists previously counted every employee-salary row referencing a structure. The service now groups rows only where the related Employee belongs to the authenticated company.
- Added unit coverage and restricted-role PostgreSQL corruption fixtures for both paths. Company B nomination/attendance rows on Company A training and Company B salary rows referencing Company A's salary structure do not affect Company A's displayed totals.
- Exact code/test head `c148807f8644ef978266d6543f89d1c45c88ae11`: Backend Tests run 3782 **754 passed, 0 failed, 0 skipped**; Tenant Migration PostgreSQL Integration run 3123 **passed**.
- These close selected aggregate projections only. GAP-0002 / Issue #18 remains OPEN P0; the complete 87-model × mounted API/service/worker/raw-SQL/import/export matrix is not certified. No production/customer DB, migration or deployment was touched.


## 2026-12-17 — GAP-0002 Settings org-reference aggregate follow-up

- Shift list/deletion counts now scope `employee_shifts` through Employee IDs owned by the authenticated company; a foreign-company Employee Shift assignment cannot inflate or block the owning company's Shift lifecycle.
- Designation and Branch list/deletion counts now scope Employee aggregates by `employees.company_id` plus the relevant designation/branch scalar reference.
- Restricted-role PostgreSQL corruption coverage deliberately links a Company B Employee to Company A Department, Designation and Branch and creates a Company B Employee Shift assignment to Company A Shift. Company A counts remain unaffected and the foreign references do not block Company A soft-deletion.
- Exact code/test head `fe875ca1551bd640c465e8eb66749c6c88f9e390`: Backend Tests run 3788 **760 passed, 0 failed, 0 skipped**; Tenant Migration PostgreSQL Integration run 3129 **passed**.
- These close selected Settings aggregate/count paths only. GAP-0002 / Issue #18 remains OPEN P0; the full 87-model × mounted API/service/worker/raw-SQL/import/export matrix is not certified. No production/customer DB, migration or deployment was touched.


## 2026-12-17 — GAP-0002 Employee document object-key ownership follow-up

- Employee-document downloads previously trusted raw `employee_documents.file_url` after validating only the Employee/document database parent. MinIO object reads did not verify that the object key belonged to the authenticated company.
- Added a company-prefix validator for the MinIO key layout `${companyId}/employee-documents/`. Document creation rejects foreign keys; metadata responses redact foreign keys; download returns 404 before MinIO access if the key is not owned by the authenticated company.
- Tests cover the helper, actual controller behavior with MinIO read stubbed, create-time rejection and metadata redaction. Existing restricted-role PostgreSQL parent-ownership coverage remains green.
- Exact code/test head `7f36e921b305f1140738c2445799a81a637e93b7`: Backend Tests run 3801 **764 passed, 0 failed, 0 skipped**; Tenant Migration PostgreSQL Integration run 3142 **passed**.
- Legacy document rows with non-prefixed object keys are now redacted/unavailable until reconciled; no backfill was performed. Other storage domains remain to be reviewed. GAP-0002 / Issue #18 remains OPEN P0. No production/customer storage or database was touched.


## 2026-12-17 — GAP-0002 Central company-document object-key ownership follow-up

- Central `company_documents` downloads previously trusted `object_key` after row-level tenant lookup/RLS but did not validate that the key belonged to the row's tenant. The platform-admin review-download path also did not validate the object key against the row's `tenant_id`.
- Added a tenant-prefix validator for `${tenantId}/company-documents/`. Tenant-facing download checks the resolved tenant ID; platform-admin review download selects and checks the row's own tenant ID before generating a presigned URL. Invalid keys return 404.
- Added helper and source-order regression coverage for both paths. No real MinIO object was accessed.
- Exact code/test head `b2721be2abdc4cd367db77da53f000a72758257a`: Backend Tests run 3808 **767 passed, 0 failed, 0 skipped**; Tenant Migration PostgreSQL Integration run 3149 **passed**.
- This closes selected Central company-document object-key paths only. Other storage domains and the full Operational isolation matrix remain open. Issue #18 remains OPEN P0; no production/customer storage or database was touched.

## 2026-12-17 — Phase 143 continued: shift and payroll query-boundary verification

- **GAP-0094 — FIXED for reviewed Attendance and Leave readers; exact-head restricted-role PostgreSQL corruption test passed.** The fixture links a Company A employee to a Company B shift whose schedule would alter both attendance timing/overtime and leave working days. Attendance check-in/check-out and Leave calculation ignore that foreign shift. Attendance/Leave readers also exclude soft-deleted assignments; Settings shift replacement excludes soft-deleted assignments from its lookup and update. The scalar `employee_shifts.employee_id` / `shift_id` relationship still lacks a composite same-company FK; this is a service/query-boundary fix, not a schema-level guarantee.
- **Payroll bonus ownership hardening:** `removeBonus` now reads only bonus identifiers before validating its scalar `employee_id` under the authenticated company, then deletes. Payroll processing and run deletion use identifier-only preflight for bonuses and linked encashments before ownership validation. Restricted-role PostgreSQL tests cover foreign-company rejection and same-company positive controls.
- **Candidate onboarding:** added a regression proving an invite whose candidate belongs to a different company fails closed before touching the invitation or consent.
- **Exact-head CI:** code/test head `4c965c20c6a1454cb21c50078ddb8592c03c78c5`; Backend Tests run `49983403201` (**783 passed, 0 failed, 0 skipped**); Tenant Migration PostgreSQL Integration run `49983403177` (**passed**).
- **GAP-0002 / Issue #18 remains OPEN P0.** The 87-model matrix is maintained at `cycles/CYCLE-01-87-MODEL-VERIFICATION-MATRIX.md`: **70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED**. Selected module and query-boundary proofs do not certify all routes, workers, raw SQL, import/export paths, physical constraints or runtime grants. No production/customer DB or deployment was used.

### Payroll employee-shift soft-delete reader — 2026-12-17

- Payroll `processRun` now excludes soft-deleted `employee_shifts` rows. The restricted-role PostgreSQL payroll integration fixture creates a later-effective soft-deleted all-days-off assignment and proves it does not override the employee's active shift.
- Exact-head code/test run: Backend Tests `49983887039` (#3882), **783 passed / 0 failed / 0 skipped**; Tenant Migration PostgreSQL Integration `49983887042` (#3223), **passed**.
- This extends the GAP-0094 shift-reader remediation across Attendance, Leave and Payroll; it does not establish a composite same-company FK or certify every 87-model access path.


## Follow-up source reconciliation — Training and Assets (2026-12-17)

- Current branch source now contains same-company active-parent validation in training.service.create: trainer employee lookup requires authenticated company_id, deleted_at: null, and active/probation/notice status; target department lookup requires authenticated company_id, is_active: true, and deleted_at: null, all before the training insert in one Prisma transaction. Historical Phase 50/82/124 descriptions that say these checks are absent are stale relative to the current branch source.
- Added focused regression tests in backend/test/training-tenant-ownership.test.js for a foreign trainer, inactive/deleted trainer (not returned by the active lookup), foreign department, and valid same-company references. GAP-0105 is source-fixed with tests added; pending exact-head CI and restricted-role PostgreSQL evidence; not closed. Scalar fields still have no composite same-company database constraint.
- Current branch source also validates an asset's optional branch at create time by id + company_id + is_active + deleted_at: null inside a transaction. Added tests in backend/test/assets-tenant-ownership.test.js for foreign branch rejection and valid same-company branch selection.
- Asset return now checks the active allocation's employee by id + company_id + deleted_at: null before mutation. Added a corrupted foreign-employee allocation regression proving neither allocation nor asset is updated. GAP-0027 remains open for full atomicity/concurrency and restricted-role lifecycle evidence; GAP-0084 is source-fixed with focused tests added but pending exact-head CI and DB-level constraints.
- No 87-model status was promoted. No production/customer DB, migration, or deployment was used.


## Audit-log list query ownership follow-up — 2026-12-17

- Current source binds the mounted audit-log root list/count to req.db and authenticated company_id; the exact same company-scoped where object is passed to count and findMany. Actor hydration independently scopes Users and Employees to that company. Export and detail are also company-scoped. Earlier Phase 52/53 source descriptions are stale relative to current branch source.
- Extracted the list filter construction into backend/modules/audit/auditQuery.js and added backend/test/audit-query-ownership.test.js covering unconditional company binding, optional filter composition and non-admin exclusion of sensitive events.
- GAP-0108 is source-fixed with focused query-builder tests added; route-level two-company list/count/cursor/API and restricted-role PostgreSQL evidence remain pending. Not closed.
- No production/customer database, migration or deployment was used.


## Recruitment requisition parent-ownership verification — 2026-12-17

- Current source validates non-null requisition department, designation and branch IDs through assertRequisitionReferences using authenticated company_id, active state and deleted_at:null. Create/update execute the validation and write in a transaction; candidate conversion revalidates inherited requisition references before Employee creation. Earlier Phase 50/82 statements that these validations were absent are stale relative to current branch source.
- Added tests in backend/test/recruitment-candidate-conversion.test.js for foreign department on create, foreign branch on update, valid same-company department/designation/branch references; existing candidate-conversion foreign/inactive organization-reference test remains.
- GAP-0104 is source-fixed with focused regression evidence; restricted-role PostgreSQL proof remains pending. Not closed.
- Combined current code/test head c56dbea1f13ae045d73711b5ee7a84c4dbf9ccef also includes Training trainer/department, Asset branch/corrupted return, and Audit list filter regressions. Backend Tests run 50029000751 (#3898): 797 passed, 0 failed, 0 skipped. Tenant Migration PostgreSQL Integration run 50029000784 (#3239): passed.
- No 87-model inventory status was promoted. No production/customer database, migration or deployment was used.


## Restricted-role scalar parent ownership verification — 2026-12-17

- Added backend/test/scalar-parent-reference-company-ownership.integration.test.js. It connects using OPERATIONAL_RESTRICTED_TEST_DATABASE_URL (the non-owner Operational application role), creates two companies in one disposable Operational database, and verifies foreign trainer/department references in Training and foreign Branch references in Asset are rejected while same-company references succeed.
- Exact PR-head verification at 4f1b6df1f045481ec8a218835a48cdb2f5c1aea0: Backend Tests run 50029760149 (#3903), **800 passed, 0 failed, 0 skipped**; Tenant Migration PostgreSQL Integration run 50029760289 (#3244), **passed**. A prior attempt failed in an unrelated Payroll publication fixture with ALREADY_EXISTS; rerunning the same exact-head Backend Tests passed, confirming a transient existing test collision rather than a failure in the new ownership suites.
- GAP-0105 and GAP-0084 now have restricted-role two-company PostgreSQL evidence for the reviewed create paths. They remain not closed because their scalar parent references still lack schema-level composite same-company guarantees and broader lifecycle coverage is incomplete.
- GAP-0104 Recruitment has create/update/conversion source checks and unit regressions; its restricted-role PostgreSQL fixture remains pending. GAP-0108 Audit list/count has company-scoped query-builder tests; route-level two-company list/count/cursor API proof remains pending.
- No model was promoted to VERIFIED. Issue #18 remains OPEN P0; PR #24 remains open and unmerged. No production/customer database, migration or deployment was used.


## Audit-log pagination regression follow-up — 2026-12-17

- Extended backend/test/audit-company-ownership.integration.test.js to seed two Company A audit events and one Company B event with deterministic timestamps. Through the actual mounted list handler and restricted Operational PostgreSQL role, the test now asserts Company A-only count, first-page ordering, hasMore/cursor, second-page results and no Company B rows; export and foreign detail checks remain.
- This closes the prior test-inventory gap for route-level list/count/cursor pagination evidence in the disposable restricted-role environment, pending exact-head CI. Production role/catalog validation remains outside this CI proof.


## Audit pagination defect fix and exact-head verification — 2026-12-17

- The expanded two-company restricted-role audit integration test exposed that GET /audit cursor pagination reused the cursor row because the query omitted skip: 1. Fixed the mounted query to skip the cursor row and use deterministic created_at DESC, id DESC ordering.
- backend/test/audit-company-ownership.integration.test.js now proves the count excludes Company B rows, Company A first-page ordering/cursor, second-page non-duplication and completion, plus export and foreign detail rejection. The test passed in the exact-head run.
- Exact code/test head bc8cf3e06435f5243e8b0975cd86154a554e3986: Backend Tests run 50031192564 (#3910), **800 passed, 0 failed, 0 skipped**; Tenant Migration PostgreSQL Integration run 50031192479 (#3251), **passed**.
- GAP-0108 now has restricted-role route-level list/count/cursor/export/detail proof in disposable CI. Live deployed Operational role/catalog verification and remaining wider audit lifecycle/permission checks are still not certified.


## GAP-0001 — Central tenant UUID / Operational company UUID separation — VERIFIED CLOSED (2026-12-18)

- Current source reviewed: `backend/modules/auth/auth.routes.js`, `backend/modules/auth/auth.service.js`, `backend/shared/utils/tenantStorageResolver.js`, `backend/shared/utils/tenantSelection.js`, and the selected-workspace frontend login flow.
- Added `backend/test/auth-tenant-company-binding.integration.test.js`. This starts the real Express authentication router against disposable Central and Operational PostgreSQL databases and verifies:
  - Password login resolves the Central tenant's indexed Operational user and emits distinct `centralTenantId` / `tenantId` and `companyId` JWT claims.
  - A request whose selected Central tenant conflicts with the middleware-resolved tenant is rejected.
  - OTP send and verify use the resolved Central tenant + Operational company context and issue the same correctly separated token identity.
  - Refresh works without request tenant/DB context by resolving the signed Central tenant UUID, retains the Operational company UUID, rotates the refresh token and blacklists the consumed token.
  - A refresh token from one Central tenant is rejected under a different tenant context.
- Existing `auth-company-selection.test.js`, `auth-refresh-tenant-binding.test.js`, and `tenant-selection.test.js` remain in place as focused contract/regression checks.
- **Exact verification SHA:** `b6a3c33c4127c033e614a811f4dec11958b6eb99`.
- **Backend Tests:** run `50215163756` — completed successfully. The workflow uses `node --test` and provides both disposable Central and Operational PostgreSQL URLs, so this DB-backed test is enabled rather than skipped.
- **Frontend Build:** run `50215163773` — completed successfully.
- **Tenant Migration PostgreSQL Integration:** run `50215163774` — completed successfully.
- **Disposition: VERIFIED CLOSED.** The finding's acceptance scope—separate immutable Central tenant identity and Operational company identity through password login, OTP login, refresh and tenant-context mismatch rejection—is now verified at the exact PR head. This does not close separate findings for same-email multi-company membership design, WebSocket delivery, or other downstream ownership controls.
- All test data is created in disposable CI PostgreSQL databases. No production/customer database, migration, deployment, or live email provider was used.


## 2026-12-18 — GAP-0002 Automation task write-boundary correction (PR #24)

- Revalidation found four nested Automation Management handlers (CAPTCHA, OTP, confirm and refresh-captcha) that first loaded a task using `id + authenticated company_id`, but then updated it using only the task ID. This left a read/write ownership race if the task's company association changed between those operations.
- Added shared `backend/modules/automation/taskOwnership.js`; both root Automation and nested Management task updates now use conditional `updateMany` with `id + company_id`, rejecting a zero-row result as `TASK_NOT_FOUND`.
- Added unit tests for company-bound predicates, foreign/reassigned task rejection and missing company context; added restricted-role two-company PostgreSQL coverage for foreign rejection and same-company success; added a route-source guard requiring all four nested Management writes to use the helper.
- **Code/test head:** `d8450e67327f1834c11866391bf808ece851c513`. Backend Tests, Frontend Build and Tenant Migration PostgreSQL Integration were queued at this exact PR head when recorded; final conclusions must wait for all three exact-head runs.
- This is one scoped GAP-0002 correction only. It does not certify the remaining 87-model access paths or close GAP-0002. No production/customer database, migration, deployment or live provider operation was used.


## 2026-12-18 — GAP-0002 exact-head verification: Automation writes + 87-model matrix parity

- **Exact code/test head:** `d08cb40fdf4f5cae6b934e88d0260366bc38befa`.
- **Backend Tests:** run `50217506515` — **825 passed, 0 failed, 0 skipped**. The log confirms the new company-bound Automation helper test, the nested Management route guard test, the matrix/schema parity test, and the restricted-role PostgreSQL automation task test all executed and passed.
- **Frontend Build:** run `50217506600` — **passed**.
- **Tenant Migration PostgreSQL Integration:** run `50217506519` — **passed**.
- The matrix now has an automated exact-set check against the 87-model Operational Prisma schema. The Automation Management write race is fixed by conditional `id + company_id` updates and has positive/negative test evidence.
- **GAP-0002 remains OPEN P0.** Matrix parity does not certify all 87 models' mounted API/service/worker/raw-SQL/import/export paths, and the existing `NOT_ASSESSED` dispositions and remaining adversarial coverage still require resolution. No production/customer database, migration, deployment or live provider operation was used.
- **Current PR-head revalidation (2026-12-18):** head `7ea66754761dfc63e84179786308a644b8c073a2`; Backend Tests run `50222558977` (#3976) **825 passed, 0 failed, 0 skipped**; Frontend Build run `50222558990` (#936) **passed**, including frontend/Platform Admin browser tests and production build; Tenant Migration PostgreSQL Integration run `50222559057` (#3317) **passed**. The exact-head Backend job created disposable Central/Operational PostgreSQL databases and the restricted `hrms_operational_app` role; all setup/test steps completed successfully. The four commits after `d08cb40` include the restricted-role grant/ownership/inheritance checks plus documentation/matrix reconciliation. This revalidation does not promote any model to VERIFIED.


## 2026-12-18 — GAP-0002 Automation child-write reassignment race

- Further review of `backend/modules/automation/automation.queue.js` found that `addTaskLog()` and `saveScreenshot()` checked task ownership before inserting child rows, but the check and insert were not atomic. A task could be reassigned to another company between those operations.
- Added `withCompanyTaskLock()`: inside one Prisma interactive transaction it executes `SELECT id FROM "automation_tasks" WHERE id = $taskId AND company_id = $companyId FOR SHARE`, then creates the log/screenshot using that same transaction. `FOR SHARE` is held through insertion and conflicts with a concurrent update of the task's `company_id`. Screenshot capture remains outside the transaction; ownership is rechecked under lock immediately before persistence.
- Added `backend/test/automation-task-child-write-ownership.test.js`; isolated Node execution passed **5/5**. Extended `backend/test/automation-task-company-ownership.integration.test.js` with a restricted-role PostgreSQL regression that reassigns the task after screenshot preflight and proves no stale-company screenshot/log is written.
- **Code/test head:** `2afc53dae592b310afdaf4b6a0cce0bd43a3b2ea`; the CI-verified head is `b7b0fdcc700fb68a016d7b89f0ea7073e12c6e75`. All commits after that CI head are documentation-only and do not change application code or tests. The focused unit tests passed locally **5/5**.
- **Exact PR-head CI at `b7b0fdcc700fb68a016d7b89f0ea7073e12c6e75`:** Backend Tests run `50236138275` (#3985) **830 passed, 0 failed, 0 skipped**; logs confirm the new child-write unit cases and restricted-role PostgreSQL reassignment integration test executed and passed (not skipped). Frontend Build run `50236138379` (#945) **passed**; Tenant Migration PostgreSQL Integration run `50236138326` (#3326) **passed**.
- **GAP-0002 remains OPEN P0.** This verifies the identified Automation child-write race only; it does not certify the full 87-model access-path matrix. Matrix remains **70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED**. No production/customer database, migration, deployment or live provider operation was used.


## 2026-12-18 — GAP-0002 notification_config tenant-write boundary

- Revalidated the two mounted tenant configuration route families: `/api/v1/notifications` (`notifications.routes.js`) and `/api/v1/config/notifications` (`notification.routes.js`). Their config service previously read by `company_id` and then updated the selected row by `id` alone. The plural router also duplicated the save implementation and marked SMTP config verified by ID alone after sending the test email.
- Centralized the plural router save path through `notification.config.service.js`. Added `updateConfig(db, companyId, configId, data)` using conditional `updateMany({ where: { id, company_id } })`; zero affected rows fail with `NOTIFICATION_CONFIG_NOT_FOUND`. Both service `saveConfig` and `sendTestEmail`, plus the plural route's post-test verification write, now use this helper. `getConfig`, `saveConfig`, `sendTestEmail`, and `updateConfig` fail closed when company context is absent.
- Added `backend/test/notification-config-company-ownership.test.js` (7 focused tests) and `backend/test/notification-config-company-ownership.integration.test.js` (restricted-role PostgreSQL two-company reassignment and positive-control coverage). Local isolated unit execution passed **7/7**. **Exact PR-head CI:** head `beb90c50370affa7ac4b6de5c47478a981573b78`; Backend Tests run `50237029114` (#4001) **838 passed, 0 failed, 0 skipped**; logs confirm the restricted-role notification-config PostgreSQL test and both Automation ownership integration tests executed and passed. Frontend Build run `50237028938` (#961) **passed**; Tenant Migration PostgreSQL Integration run `50237029162` (#3342) **passed**. Nodemailer is stubbed in the unit test; no real email/SMS provider was contacted.
- **Scope boundary:** `backend/modules/platform/admin.routes.js` still contains separate Platform Admin tenant-notification lookups/writes that require the distinct existing GAP-0103 remediation. Those handlers were not changed under this GAP-0002 batch. `notification_config` therefore remains NEEDS_RECHECK, not VERIFIED.
- GAP-0002 remains OPEN P0. No production/customer database, migration, deployment or live provider operation was used.


## 2026-12-19 — Reconciled GAP-0155–GAP-0157 workstreams

These three IDs were added in the consolidated register after the earlier 37_MASTER_GAP_AND_RISK_REGISTER snapshot. Preserve their existing IDs; do not create replacements. Their earlier scoped code/test checkpoint is `404959b64fc2dfce2f7d536db746500f877115f1` (Backend Tests 706/706, 0 failed, 0 skipped; Tenant Migration PostgreSQL Integration passed). These findings are not promoted to Verified Closed by the historical checkpoint alone; retain the current acceptance boundary and the newer GAP-0156 write-boundary addendum below.

### GAP-0155 — FnF settlement employee-reference ownership (P1)
- Scoped implementation in PR #24 validates settlement employee_id against the authenticated company's selected exit and constrains salary-structure and leave-type inputs to the same company.
- Restricted-role PostgreSQL coverage exercises corrupted settlement employee references and foreign salary/leave references.
- Status: Fixed in PR #24 — retain pending final canonical acceptance/closure reconciliation. Do not treat this note as a production rollout approval.

### GAP-0156 — Leave-type ownership across applications, balances and leave-type administration (P1)
- Existing scoped implementation constrains leave application/balance reads and decisions by both authenticated-company Employee and Leave Type; balance writes validate the leave type. Restricted-role PostgreSQL tests cover deliberately corrupted foreign leave-type references.
- Additional GAP-0002 impact-scoped review on 2026-12-19 found a preflight-read/write race in leave_types update/delete: the read used id + company_id but the subsequent mutation used id alone.
- The update/delete paths now use conditional updateMany predicates containing id + authenticated company_id and require exactly one affected row. Unit tests assert the exact predicate and zero-row fail-closed behavior; restricted-role PostgreSQL coverage adds foreign-company rejection, unchanged foreign-row assertions and same-company positive controls.
- Exact code/test head `accb5a73a36845eb3da7275fd7bedb9d73656ab7` passed Backend Tests run `50434579794` (#4079): **857/857, 0 failed, 0 skipped**; Frontend Build run `50434579750` (#1039): passed; Tenant Migration PostgreSQL Integration run `50434579770` (#3420): passed; Tenant PostgreSQL Baseline Generation run `50434579763` (#297): passed. Logs confirm leave update/delete unit tests and the restricted-role two-company PostgreSQL CRUD subtest executed and passed.
- Status: Fixed — Awaiting Verification for the additional CRUD mutation boundary. Keep leave_types at NEEDS_RECHECK; do not close GAP-0156 or GAP-0002 until exact-head CI and remaining path evidence pass.

### GAP-0157 — Payroll bonus and leave-encashment scalar ownership (P1)
- Scoped implementation in PR #24 validates bonus employee ownership and leave-encashment employee + leave-type ownership during processing, reprocessing and run deletion. Restricted-role PostgreSQL tests prove foreign rows fail closed and remain unchanged.
- Status: Fixed in PR #24 — retain pending final canonical acceptance/closure reconciliation. This does not close separate Payroll processing atomicity or payslip traceability findings.