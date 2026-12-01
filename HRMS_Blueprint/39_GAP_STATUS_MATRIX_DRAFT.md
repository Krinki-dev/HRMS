# Master Gap Status and Disposition Matrix — Draft

**Date:** 2026-11-30  
**Repository:** Krinki-dev/HRMS  
**Branch:** architecture/postgres-tenant-isolation  
**Starting HEAD:** 8b371d130556ec3f05fe0a8afd71dd00f597f4d5  
**Status:** DRAFT — requires source-by-source verification; not a release sign-off

## 1. Purpose and precedence

This matrix normalizes the historical gap IDs found in the master risk register. It is a working index, not a replacement for the detailed evidence in the risk register and cycle reports.

- IDs are never reused.
- A superseded/merged ID remains visible for history but must not create a second implementation task.
- `Fixed — Awaiting Verification` is not `Verified Closed`.
- `Fixed — exact-head CI verified` is limited to the exact documented fix scope and does not close broader architecture or module risks.
- Any status not backed by a current source/test re-fetch remains provisional.
- The initial risk-register table is a historical snapshot; later phase notes and explicit dispositions take precedence.

## 2. Canonical identity and known dispositions

- Total canonical IDs: **126** (GAP-0001 through GAP-0126). Historical IDs and superseded dispositions remain cross-referenced.
- Initial structured table: 40 rows; later IDs are mainly narrative additions.
- Superseded duplicates: GAP-0041 → GAP-0003; GAP-0117 → GAP-0082.
- Consolidated findings: GAP-0053 → GAP-0035; GAP-0054 → GAP-0034; GAP-0059 residual under GAP-0032.
- Scope expansion: GAP-0052 under GAP-0006.
- Superseded/not a defect: GAP-0030.
- Superseded at source level: GAP-0033, with runtime acceptance tracked separately.
- Related-but-distinct: GAP-0081 vs GAP-0046; GAP-0086 vs GAP-0102; GAP-0104 vs GAP-0102; GAP-0093 vs GAP-0085.

## 3. Historical ID matrix

| Historical ID | Priority | Current disposition (provisional) | Canonical ID | Evidence location | Required next action |
|---|---|---|---|---|---|
| GAP-0001 | P0 | Fixed — Awaiting real HTTP/PostgreSQL/browser login, OTP and refresh E2E; current tests inspect source patterns | — | Initial structured risk row + Phase 24/80/89/90 notes | Run exact-head login/password/OTP/refresh/browser E2E in shared and dedicated tenant modes; verify signed Central tenant vs operational company claims, host/body mismatch, ambiguous workspace selection, user↔employee company equality and tenant A/B denial. |
| GAP-0002 | P0 | Open — selected mocked service tests exist; no exhaustive two-company PostgreSQL/HTTP isolation suite established | — | Initial structured risk row + Phases 30/80 and ownership inventory | Establish disposable PostgreSQL shared-schema tenant A/B fixtures; enumerate every company-owned table and mounted read/write path; test CRUD, nested resources, bulk operations, workers and exports against foreign IDs; verify operational design does not rely on absent operational RLS. |
| GAP-0003 | P0 | Open — migration folder has whitespace suffix, lock says mssql and initial SQL is SQL Server syntax; no canonical PostgreSQL history | — | Initial structured risk row + Phases 13/80/85 | Freeze legacy MSSQL history; design and review a canonical PostgreSQL baseline plus forward-only upgrade path; verify clean install, upgrade from supported snapshots, migration lock/provider, rollback/recovery and exact-head CI on disposable PostgreSQL before any customer DB. |
| GAP-0004 | P0 | Partially implemented — resolver and registration preflight/lease exist; automated paid promotion/data-copy and full E2E absent; checkout fails closed until dedicated storage ready | — | Initial structured risk row + Phases 80/82 storage lifecycle | Prove Free/Trial shared routing and Paid dedicated readiness end-to-end; design tenant promotion/data-copy, consistency/cutover, rollback and recovery; assert checkout remains blocked until target storage is provisioned and verified. |
| GAP-0005 | P1 | Open — lease and inactive-until-seeded safeguards exist, but recovery worker, compensation path and retry/failure-injection proof are absent | — | Risk register GAP-0005; Phase 80/90 handoff; provisioning lease and seed lifecycle described in current register | Specify idempotent lease expiry/reclaim, retry backoff, compensation and admin recovery; test duplicate signup, worker crash before/after seed, expired lease, partial seed and safe retry. Require no duplicate tenant/user records and an auditable terminal state. |
| GAP-0006 | P0 | Open — dedicated pg_dump path only; shared backup strategy and restore workflow absent; scheduler not started by standard server | — | Initial structured risk row + Phases 17/80/87 | Define and test backups for shared and dedicated tenant data, Central metadata and MinIO objects; prove scheduler invocation, encryption/key recovery, retention, tenant ownership, point-in-time/restore integrity and deletion-readiness gate using disposable data. |
| GAP-0007 | P1 | Open — core HR workflow remains an integration acceptance gate; no complete Employee → Attendance → Leave → Payroll → Compliance E2E evidence is recorded | — | Risk register GAP-0007; mounted module routes in `backend/server.js:136-150`; Phase 82–84 module/reference audits | Build a tenant-scoped end-to-end workflow using an employee created in the same company; verify attendance, leave balance/application/approval, payroll output and compliance reads remain consistent. Include role restrictions, negative cross-company IDs, error recovery and shared/dedicated storage modes. |
| GAP-0008 | P1 | Open — payment webhook idempotency, event replay handling, amount/tenant binding and subscription activation reconciliation remain unverified | — | Risk register GAP-0008; subscription route mount `backend/server.js:134`; `backend/modules/platform/subscription.routes.js` and payment-controller webhook contract | Define a durable provider-event ledger with unique provider event identity; test duplicate and out-of-order delivery, signature failure, amount/currency mismatch, tenant mismatch, replay, partial failure and activation reconciliation. Verify no duplicate entitlement or cross-tenant activation; do not perform live payment tests in this audit. |
| GAP-0009 | P1 | Open — route-wide RBAC and object-level ownership review remains incomplete; module permission middleware alone is not proof of record ownership or sensitive-field minimization | — | Risk register GAP-0009; route/controller/service review inventory; Phase 81–90 findings including GAP-0095 and GAP-0124 | Complete a route × role × action × object-ownership matrix for every mounted module; test deny-by-default, foreign-company identifiers, self-service versus HR overrides, field-level masking and export permissions. Reconcile overlaps with canonical child findings rather than creating duplicates. |
| GAP-0010 | P2 | Open — current source/status verification required | — | Initial structured risk row + later phase notes | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0011 | P1 | Open — fail-closed MinIO/ClamAV staging validation and authorized-download evidence are not established | — | Risk register GAP-0011; upload/storage validation gate; related receipt-upload evidence in Phase 73 and employee-document evidence in Phase 86 | Test missing/unavailable scanner, timeout, infected and malformed files, size/type limits, quarantine, object ownership and download authorization. Prove unscanned or rejected objects cannot be served and that cleanup/retry is safe; record supported storage/scanner deployment configuration. |
| GAP-0012 | P1 | Open — complete browser E2E and responsive coverage is not established; the current frontend workflow proves a production build, not user journeys | — | Risk register GAP-0012; `.github/workflows/frontend-build.yml`; current route tree `frontend/src/App.jsx` | Add browser-level tests for login, workspace selection, protected routes, primary HR journeys, permissions, validation/error states and mobile breakpoints. Require direct deep-link/refresh coverage and attach exact-head CI evidence; do not infer runtime correctness from compilation. |
| GAP-0013 | P1 | Open — staging/deployment/monitoring readiness remains a release gate; repository evidence does not establish a complete operational runbook | — | Risk register GAP-0013; server startup/health and workflow configuration; Phase 80–90 audit constraints | Document and validate environment-variable preflight, health/readiness probes, structured logs, alert ownership, secret rotation, deployment ordering, rollback/restore criteria and incident runbooks. Require a disposable staging rehearsal with observable pass/fail evidence before production approval. |
| GAP-0014 | P1 | Open — module-level product completeness outside core HR remains unresolved; specific module defects are tracked separately and must not be double-counted | — | Risk register GAP-0014; Phase 82 Payroll/Recruitment/Training/Assets/Expenses review; Phase 83 Compliance/Automation review; Phase 87 communication review | Create a capability inventory for Recruitment, Performance, Training, Assets, Expenses, Reports and Documents: mounted UI/API, authorization, persistence, lifecycle, tests and user-facing status. Mark dormant/schema-only or placeholder capabilities as unavailable; link each concrete defect to its canonical GAP ID and close this umbrella only after owner-approved scope and acceptance are met. |
| GAP-0015 | P1 | Open — current source confirms the five legacy HR pages still call `/hr/*`; standard server mounts module APIs under `/api/v1/*` and no `/hr` router | — | `frontend/src/pages/hr/HRDashboard.jsx`, `HREmployees.jsx`, `HRAttendance.jsx`, `HRLeaves.jsx`, `HRPayroll.jsx`; `backend/server.js:136-150` | Define one supported API contract for every legacy HR page action; either provide a deliberately scoped compatibility router or migrate each page to mounted module endpoints. Add route-contract tests for dashboard, employee CRUD, attendance, leave approval and payroll; verify tenant/company binding before removing dead UI paths. |
| GAP-0016 | P1 | Open — current HR navigation and route declarations use inconsistent leave paths across layouts | — | `frontend/src/components/hr/HRLayout.jsx` menu targets `/leave`; `frontend/src/App.jsx` declares `/leaves` in one tenant-domain HR route set and `/leave/*` in the other tenant route set | Establish a canonical path per layout, update menu/dashboard/action links to match the owning route tree, and add a route-map test that resolves every visible navigation destination and direct deep link without falling through to the login redirect. |
| GAP-0017 | P1 | Open — ESS nested route declarations contain absolute child paths outside the `/ess` parent prefix; runtime behavior remains unverified | — | `frontend/src/App.jsx` ESS route tree: parent `/ess`, child `dashboard`, absolute children `/leave-apply` and `/payslips` | Make child paths relative to `/ess` or use valid fully qualified paths; add React Router v6 tests for rendered URLs, sidebar navigation, direct URL entry, refresh and unknown-route handling. Do not mark resolved from static inspection or a successful bundle build alone. |
| GAP-0018 | P1 | Open — source shows `attendance.edit` guards on regularization/overtime approvals and company-bound employee checks in approval services; complete authorization and regression proof remains outstanding | — | `backend/modules/attendance/attendance.routes.js:21-27`; `attendance.controller.js:90-136`; `attendance.service.js:393-476`; Phase 28 residual note | Verify the exact approval policy (including whether generic edit permission is sufficient), every approve/reject route and all mutation predicates; add unauthorized-role and cross-company request-ID tests for regularization and overtime, including no-write assertions. Confirm rejection reason validation and state-transition behavior. Keep Open until exact-head tests prove the full surface. |
| GAP-0019 | P1 | Partially addressed — backend PostgreSQL test workflow exists and runs `npm test`; frontend workflow remains build-only with no browser E2E job | — | `.github/workflows/backend-tests.yml` provisions PostgreSQL 16, pushes disposable test schemas and runs backend tests; `.github/workflows/frontend-build.yml` runs `npm ci` and `npm run build` only | Add browser E2E coverage for login, tenant selection, core HR workflows and responsive navigation; make CI fail if required suites are skipped or report zero tests. Retain backend PostgreSQL jobs and publish exact-head run evidence for frontend build and browser E2E before changing status to verified. |
| GAP-0020 | P0 | Fixed — Awaiting real WebSocket integration verification | — | Initial structured risk row + Phase 12 and later ticket-scope reviews | Execute authenticated Company A/B socket integration tests for issue, consume, reconnect, room membership and notification delivery; prove no cross-company broadcast and verify ticket replay/expiry and multi-replica routing. |
| GAP-0021 | P0 | Verified Closed — missing handler export only | — | Initial structured risk row + Phase 23/24 implementation and router-load evidence | No further action for the missing-export defect. Keep successful settlement, signature, amount/tenant binding, replay/idempotency and reconciliation under GAP-0008; do not broaden this closure. |
| GAP-0022 | P1 | Fixed — Awaiting exact-head CI and authenticated API E2E; route permission guard and regression assertion are recorded | — | `backend/modules/leave/leave.routes.js` GET `/` applies `leave.view`; `backend/test` leave-company-scope regression evidence; Phase 42 disposition | Run the current test suite at the exact branch head and authenticated two-company API tests; verify a user without `leave.view` is denied, a permitted same-company user succeeds, and foreign-company records never appear. Keep this narrow route fix separate from broader Leave lifecycle risks. |
| GAP-0023 | P1 | Fixed — Awaiting exact-head CI and authenticated API E2E; controller DB wiring and self-service/HR identity checks are recorded | — | Leave controller/service current-source disposition and `leave-company-scope.test.js`/Phase 42 review | Verify controller passes the tenant DB, self-service identity comes from the authenticated employee, HR override is explicitly role-gated, and service rejects foreign-company employee IDs. Add API tests for self, authorized HR override, unauthorized override and cross-company IDs; no closure until exact-head evidence. |
| GAP-0024 | P1 | Open — strengthened source finding: interview/offer child operations use ID-only service lookups; feedback lacks assigned-interviewer and module-permission enforcement | — | `backend/modules/recruitment/recruitment.routes.js`, `recruitment.controller.js`, `recruitment.service.js`; Phase 42 and Phase 82 notes; related controller DB wiring GAP-0114 remains distinct | Pass authenticated companyId and DB context through every interview/offer operation; resolve interview/candidate/requisition ownership before read or mutation; require recruitment permission and assigned-interviewer authorization for feedback. Add foreign-ID and unassigned-interviewer tests for get/update/cancel/feedback/accept/decline; preserve GAP-0114 as a separate argument-wiring issue. |
| GAP-0025 | P1 | Open — Performance cycle, goal and appraisal mutation methods lack complete company-owned parent validation | — | Risk register GAP-0025 identifies `closeCycle`, `approveGoal` and `finalizeAppraisal`; Phase 82 Performance review | For each mutation, resolve cycle/goal/appraisal and linked employee by authenticated company before write; bind updates to both record and company, and transact related state changes. Add two-company negative tests for each operation, including child-ID substitution and no-write assertions. |
| GAP-0026 | P1 | Fixed — Awaiting exact-head CI/E2E and full lifecycle verification; selected service ownership checks and negative tests are recorded | — | Training service ownership checks and `training-tenant-ownership.test.js`; Phase 42 and Phase 58 dispositions | Run the exact-head training ownership suite and authenticated API E2E across nomination, attendance, feedback, detail, deletion and self-service reads. Include foreign training and employee IDs and verify no cross-company disclosure or mutation; do not treat selected unit tests as full lifecycle sign-off. |
| GAP-0027 | P1 | Open — allocation paths have selected company checks, but asset return does not independently validate the active allocation employee's company | — | Risk register GAP-0027; Phase 58 and Phase 74 asset-reference revalidation | On return, validate asset, active allocation and allocated employee all belong to authenticated company; constrain the update by allocation ID + asset ID + company-owned employee and handle corrupt/mismatched relations safely. Add cross-company allocation and corrupted-relation tests for allocate, return and by-employee views. |
| GAP-0028 | P1 | Open — receipt upload remains unbounded in memory, lacks content filtering and does not invoke ClamAV; upload permission policy also needs owner confirmation | — | `backend/modules/expenses` upload route/service and MinIO path; Phase 58 and Phase 73 revalidation | Require bounded streaming/storage, size and content-type validation, malware scanning before availability, quarantine and safe cleanup; confirm explicit Expenses upload permission. Test oversized, malformed, infected, scanner-unavailable and cross-company download cases; fail closed when scanning cannot complete. |
| GAP-0029 | P1 | Fixed — Awaiting authenticated API E2E; controller DB contract and run/employee/bonus ownership checks are recorded with CI regression tests | — | Payroll controller/service changes and regression tests; Phase 28 disposition and Phase 42 recheck | Run exact-head CI and authenticated API E2E for payslip read/update and bonus deletion across same-company and foreign-company run/employee IDs. Verify controller passes the correct tenant DB and no foreign record is returned or mutated; keep broader payroll atomicity under GAP-0106. |
| GAP-0030 | P0 | Superseded / Not a defect under approved architecture | — | Initial structured risk row + later phase notes | Track only under GAP-0030; no separate implementation task. |
| GAP-0031 | P1 | Open — PostgreSQL backend CI now provisions disposable databases, but later audit records test-suite skip/coverage concerns; exact-head zero-skip proof is pending | — | `.github/workflows/backend-tests.yml`; Phase 25 historical run 46104242869 at SHA `c3790b43c30b5895fd2eb9b156ef939a54db2055`; Phase 77 revalidation note | Reconcile every PostgreSQL suite's required environment variables with the workflow and test skip conditions; run the workflow at the current exact branch head and assert all required suites executed with zero skips. Preserve run URL, SHA and per-suite counts; distinguish this backend CI gap from frontend browser E2E under GAP-0019. |
| GAP-0032 | P1 | Open — onboarding UI calls progress/save-step/complete endpoints not present in the mounted platform router; salary-components API is also absent from mounted payroll routes | — | `frontend/src/pages/onboarding/OnboardingWizard.jsx:128-151,279-309`; `backend/modules/platform/platform.routes.js`; `backend/server.js:129-150`; `backend/modules/payroll/payroll.routes.js`; GAP-0059 is consolidated here | Either implement and mount tenant-scoped onboarding progress/save/complete handlers or remove/replace the calls with supported workflows; add `/payroll/salary-components` only if it is an approved API contract, otherwise map to existing salary-structure endpoints. Test resume, save, completion, tenant isolation and partial failure; keep GAP-0059 as a residual under this canonical item. |
| GAP-0033 | P1 | Superseded at source level; residual runtime acceptance tracked separately | — | Initial structured risk row + later phase notes | Track only under GAP-0033; no separate implementation task. |
| GAP-0034 | P2 | Open — frontend settings client calls `/settings/notifications`, but mounted backend notification configuration routes are under `/config/notifications/notifications` | — | `frontend/src/services/settingsApi.js`; `backend/server.js:151`; `backend/modules/notifications/notification.routes.js`; `backend/modules/settings/settings.routes.js` has no notifications handlers | Choose one canonical route prefix and align frontend client, server mount and route paths; remove duplicate/unmounted notification router ambiguity. Add authenticated GET/PUT/test-email contract tests with settings permissions and company-scoped config assertions. |
| GAP-0035 | P1 | Open — backup artifacts are gzip-compressed but are uploaded without application-layer encryption; credential encryption does not protect the SQL dump | — | `backend/shared/utils/backupService.js:7-9,57-104,114-196,279-328`; `backend/modules/platform/tenantDeletion.service.js:3-4,146-153`; Phase 23 consolidation | Encrypt the completed backup artifact with authenticated encryption before upload; define per-tenant key derivation/storage, rotation, recovery and access controls. Add round-trip decrypt/restore tests, wrong-key/tamper rejection, temporary-file cleanup and provider upload checks. Do not weaken the restore-verification deletion gate. |
| GAP-0036 | P1 | Fixed — Awaiting authenticated API E2E; parent employee company validation and negative regression tests are recorded | — | Employee bank/document service methods and Phase 28 source/test disposition; `backend/modules/employees/employees.service.js:447-550` | Run exact-head authenticated API E2E for bank/document update and delete using same-company and foreign employee/child IDs; assert foreign reads/writes fail without mutation and sensitive account data remains masked. Keep the broader employee ownership umbrella separate. |
| GAP-0037 | P1 | Open — employee photo files are stored below `/uploads/employees` and the server exposes the whole uploads directory through unauthenticated static middleware; product visibility/consent policy is unresolved | — | `backend/server.js:126`; `backend/modules/employees/employees.routes.js:15-31,160-168`; `backend/modules/employees/employees.controller.js:94-97` | Obtain an explicit product/privacy decision on whether employee photos are public. Default to private delivery with authorization and tenant/employee ownership checks; if public avatars are approved, require opt-in consent, safe metadata and revocation semantics. Test unauthenticated access, foreign-tenant access, deleted employee handling and cache behavior. |
| GAP-0038 | P2 | Open — relational XLSX validator/schema is not wired to a real workbook import/export pipeline; current employee import/export paths are JSON bulk import and CSV | — | Risk register GAP-0038; current employee import/export route and controller inventory; Phase 23/related data-pipeline review | Decide whether XLSX is in release scope; if retained, implement a bounded parser/writer with schema validation, preview, row-level errors, transactional import and export round-trip tests. If not in scope, remove misleading capability claims and retain CSV/JSON as the supported contract. |
| GAP-0039 | P1 | Open — employee CSV export quotes fields but does not neutralize spreadsheet formula-leading values | — | `backend/modules/employees/employees.controller.js:223-265` (`escapeCsv` only doubles quotes and wraps values); `backend/modules/employees/employees.routes.js:120`; risk register GAP-0039 | Neutralize formula-leading `=`, `+`, `-`, `@`, tab and carriage-return/newline payloads using a documented spreadsheet-safe export policy while preserving CSV quoting. Add adversarial tests for every exported text field and verify legitimate values round-trip without formula execution in supported spreadsheet clients. |
| GAP-0040 | P2 | Open — current check-in controller/service signatures now align and location/IP capture is intentionally disabled pending an approved privacy/consent policy; original argument-mismatch claim needs disposition | — | `backend/modules/attendance/attendance.controller.js:24-28`; `backend/modules/attendance/attendance.service.js:120-161`; Phase 11 original finding | Confirm with product/privacy owner whether geolocation/IP capture is required. If not, mark the old metadata-loss claim superseded/not a defect and retain explicit null capture; if required, approve purpose, notice, consent, retention and access controls before implementation, then add argument-propagation and privacy tests. |
| GAP-0041 | P1 | Superseded duplicate of GAP-0003 | GAP-0003 | Narrative risk entry / phase evidence; normalize exact source reference | Track only under GAP-0003; no separate implementation task. |
| GAP-0042 | P1 | Partially addressed — new-registration feature gate exists; caller-wide gate and outbound-network policy still require review | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0043 | P1 | Open — current source/status verification required | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0044 | P1 | Open — current source/status verification required | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0045 | P1 | Open — current source/status verification required | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0046 | P1 | Open — current source/status verification required | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0047 | P1 | Open — deployed role/BYPASSRLS unverified; central_kyc_records platform-only policy conflicts with KYC helpers using tenant RLS | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0048 | P1 | Fixed at source — bootstrap and migration policy parity present; clean-install/upgrade catalog and deployed role verification pending | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0049 | P2 | Open — current source/status verification required | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0050 | P1 | Open — current source/status verification required | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0051 | P1 | Open — current source/status verification required | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0052 | P1 | Scope expansion under GAP-0006 backup/restore umbrella | GAP-0006 | Narrative risk entry / phase evidence; normalize exact source reference | Track only under GAP-0006; no separate implementation task. |
| GAP-0053 | P1 | Consolidated under GAP-0035 | GAP-0035 | Narrative risk entry / phase evidence; normalize exact source reference | Track only under GAP-0035; no separate implementation task. |
| GAP-0054 | P2 | Consolidated under GAP-0034 | GAP-0034 | Narrative risk entry / phase evidence; normalize exact source reference | Track only under GAP-0034; no separate implementation task. |
| GAP-0055 | P2 | Open — current source/status verification required | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0056 | P1 | Open — current source/status verification required | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0057 | P1 | Open — current source/status verification required | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0058 | P1 | Open — current source/status verification required | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0059 | P1 | Residual under GAP-0032 | GAP-0032 | Narrative risk entry / phase evidence; normalize exact source reference | Track only under GAP-0032; no separate implementation task. |
| GAP-0060 | P1 | Open — current source/status verification required | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0061 | P1 | Open — current source/status verification required | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0062 | P1 | Open — current source/status verification required | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0063 | P1 | Open — current source/status verification required | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0064 | P1 | Open — current source/status verification required | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0065 | P1 | Fixed — Awaiting verification | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0066 | P0 | Verified Closed — payment controller syntax defect only | — | Phase 23/24 payment-controller syntax correction and exact documented CI evidence | No further action for the syntax-only defect. Keep payment success/failure, webhook settlement, replay and tenant/amount attribution acceptance under GAP-0008; do not treat syntax closure as payment-flow sign-off. |
| GAP-0067 | P1 | Fixed — Awaiting verification | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0068 | P1 | Open — current source/status verification required | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0069 | P1 | Fixed — Awaiting verification | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0070 | P1 | Fixed — exact-head CI verified (scoped Attendance schema contract) | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0071 | P1 | Open — current source/status verification required | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0072 | P1 | Fixed — exact-head CI verified (scoped shift assignment ownership) | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0073 | P1 | Open — current source/status verification required | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0074 | P1 | Open — current source/status verification required | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0075 | P1 | Open — current source/status verification required | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0076 | P1 | Open — scheduleAll exists but server startup does not invoke it; external scheduler contract not found in repository | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0077 | P1 | Open — current source/status verification required | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0078 | P1 | Open — current source/status verification required | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0079 | P1 | Open — current source/status verification required | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0080 | P1 | Open — current source/status verification required | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0081 | P1 | Open — revalidated Phase 82 | — | Phase 82; master risk register | setEmployeeSalary validates employee but not salary_structure_id company/active state; validate structure ownership before closing current salary history; add foreign-structure negative test. |
| GAP-0082 | P1 | Open — revalidated Phase 82 | — | Phase 82; master risk register | Mounted nested Employee routes use URL employee ID without consistently validating parent employee belongs to authenticated company; add parent guard to every read/write/bulk path and two-company tests. |
| GAP-0083 | P1 | Open — revalidated Phase 82 | — | Phase 82; master risk register | approveClaim accepts client-supplied item IDs without proving claim_id membership and splits writes; enforce claim-item ownership and atomic approval with replay/fault-injection tests. |
| GAP-0084 | P2 | Open — revalidated Phase 82 | — | Phase 82; master risk register | Asset create accepts branchId without same-company/active validation; validate branch before allocation and add foreign/inactive branch tests. |
| GAP-0085 | P3 | Open — dormant helper revalidated Phase 87 | — | Phase 87; master risk register | Announcement markRead controller remains unmounted; before wiring, resolve active announcement by company and verify audience membership before read-state write. |
| GAP-0086 | P2 | Open — revalidated/expanded Phases 82–83 | — | Phases 82–83; expected-reference manifest | Payroll and Compliance report child payslip queries use payroll_run_id without employee.company_id predicate; add employee-company filters to each report path and tenant A/B negative tests; preserve Form 16 positive control. |
| GAP-0087 | P2 | Open — current source/status verification required | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0088 | P1 | Open — revalidated/expanded Phase 83 | — | Phase 83; master risk register | Both root and /management automation task list/detail/input routes expose task data without HR/creator authorization; require task ownership/role policy and minimize resultData/log/captcha payloads. |
| GAP-0089 | P1 | Open — revalidated/expanded Phase 83 | — | Phase 83; master risk register | Both root and /management cancellation routes update by task ID only; require tenant/company + actor + permitted task state in a conditional update; add foreign-task and replay tests. |
| GAP-0090 | P1 | Open — verify-contact lacks HR gate, but current SELECT omits hash fields so a contact-match oracle is not substantiated; severity review needed | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0091 | P1 | Open — current source/status verification required | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0092 | P1 | Open — current source/status verification required | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0093 | P2 | Open — not wired revalidated Phase 87 | — | Phase 87; master risk register | No standard Communication mount; announcements/surveys remain schema/docs and placeholder UI. Product owner must defer/hide or approve full company/audience-scoped implementation. |
| GAP-0094 | P2 | Open — revalidated/expanded Phase 84 | — | Phase 84; master risk register | Attendance check-in and Leave calculateDays load employee shift without explicit shift.company_id predicate; add defensive reader checks and deliberately mismatched assignment-row tests. |
| GAP-0095 | P1 | Open — revalidated Phase 90 | — | Phases 45–46 and 90; master risk register | Platform admin guards accept tenant/JWT role super_admin as alternative to Central is_platform_admin; Central flag must be sole authority across Admin, Plans and Document Review; test role create/rename/self-assignment/re-login. |
| GAP-0096 | P1 | Open — source-confirmed; current status revalidation pending | — | Phase 45; master risk register | Employee CSV export checks employees.view instead of employees.export while returning personal data; require export permission and sensitive-column policy; test view-only role denial and company scoping. |
| GAP-0097 | P2 | Open — current source/status verification required | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0098 | P2 | Open — source-confirmed; runtime availability verification pending | — | Phase 56/87; master risk register | WebSocket ticket storage is process-local Map; adopt shared atomic store or documented single-replica affinity; test cross-replica issue/consume, replay and expiry. |
| GAP-0099 | P2 | Open — source-confirmed; abuse controls unverified | — | Phase 49; master risk register | Public branch-link request accepts targetTenantId; PAN equality does not prove requester authority/control; require verified tenant-admin membership or proof-of-control, rate limits, expiry and audited review. |
| GAP-0100 | P1 | Open — revalidated Phase 46 | — | Phase 46; master risk register | Subscription admin route accepts tenant Admin and caller path tenantId as RLS context; bind tenant self-service to authenticated tenant and require Central platform authority for cross-tenant administration. |
| GAP-0101 | P2 | Open — initial paid activation still uses Date.setMonth; clamped renewal helper does not cover this path | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0102 | P2 | Open — revalidated Phase 48/85 | — | Phases 48 and 85; expected-reference manifest | Declared-FK inventory misses logical scalar references; retain reviewed expected-reference manifest, classify every scalar candidate as active/dormant/external, and keep copyAllowed=false until source + physical PostgreSQL validation. |
| GAP-0103 | P2 | Open — revalidated Phase 49 | — | Phase 49; master risk register | Platform notification administration can fall back from company-specific config to Central tenantId as operational companyId; require explicit operational company mapping and tenant A/B tests. |
| GAP-0104 | P1 | Open — revalidated Phase 82 | — | Phase 82; master risk register | Recruitment requisition create/update accept department/designation/branch IDs without same-company validation and conversion propagates them; validate active parent ownership at write and conversion. |
| GAP-0105 | P2 | Open — revalidated Phase 82 | — | Phase 82; master risk register | Training create accepts trainer employee and target department IDs without same-company validation; validate both active parent records and add foreign-company tests. |
| GAP-0106 | P1 | Open — revalidated Phase 82 | — | Phase 82; master risk register | Payroll processRun mutates payslips, run and encashments across separate writes; use one transaction, conditional run-state transition and fault-injection/idempotency tests. |
| GAP-0107 | P2 | Open — revalidated Phase 51 | — | Phase 51; master risk register | Paid leave-encashment rows may not persist generated payslip ID; verify conditional legacy cases and add traceability/idempotency checks without assuming every row is affected. |
| GAP-0108 | P1 | Open — revalidated Phase 52 | — | Phase 52; master risk register | Mounted audit-log list/count omit company_id while export includes it; enforce company predicate in list/count/cursor and two-company tests. |
| GAP-0109 | P1 | Superseded duplicate of GAP-0091 | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0110 | P2 | Open — current source/status verification required | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0111 | P1 | Open — revalidated Phase 59 | — | Phase 59; master risk register | OTT creation trusts caller-supplied userId/subdomain/accessToken; exchange is unauthenticated and may return supplied token. Bind creator, target membership, tenant/company, audience and expiry; atomic distributed one-time consume; remove token fallback. |
| GAP-0112 | P2 | Open — current source/status verification required | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0113 | P1 | Open — revalidated/expanded Phase 83 | — | Phase 83; master risk register | KYC worker datasource depends on undocumented Prisma internals/global URL fallbacks and task-ID-only worker operations; propagate resolver-bound datasource and enforce tenant/company task ownership; add worker restart and cross-tenant tests. |
| GAP-0114 | P2 | Open — current source/status verification required | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0115 | P1 | Open — current source/status verification required | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0116 | P2 | Open — current source/status verification required | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |
| GAP-0117 | P1 | Superseded duplicate of GAP-0082 | GAP-0082 | Narrative risk entry / phase evidence; normalize exact source reference | Track only under GAP-0082; no separate implementation task. |
| GAP-0118 | P2 | Open — revalidated Phase 82 | — | Phase 82; master risk register | Onboarding draft saveStep accepts body employeeId after draft-only company check; validate employee active state and company ownership before persisting. |
| GAP-0119 | P2 | Open — migration inventory nullable/orphan diagnostic overlap | — | Narrative risk entry / phase evidence; normalize exact source reference | Re-fetch current source, confirm affected writer/reader, verify tests and acceptance criteria before roadmap approval. |

## 4. Verification gates

Before this matrix is considered authoritative:

1. Re-fetch the source path/line for every active P0/P1 and every migration blocker.
2. Confirm the current route/controller/service/worker caller and whether it is mounted.
3. Re-run or inspect exact-head test evidence; never inherit an old CI pass as proof for current HEAD.
4. Verify the fix's full acceptance scope and negative tests; distinguish static source fixes from runtime/E2E proof.
5. Obtain explicit owner decisions for ambiguous product/security policy.
6. Link every canonical gap to a row in `38_EXPECTED_REFERENCE_MANIFEST_DRAFT.md` where a data reference is involved.
7. Reconcile this matrix with the detailed risk register; no silent status changes or duplicate tasks.
8. Keep `copyAllowed=false`; no migration copy, production DB write, deployment or application implementation is authorized by this draft.


| GAP-0120 | P1 | Open — Central KYC RLS fresh-install/upgrade policy mismatch | — | `central_schema.sql`; `20261125_central_kyc_tenant_isolation.sql`; `20261128_central_rls_policy_completion.sql`; `centralDb.js`; Phase 81 | Owner must decide tenant-HR vs platform-only KYC access; align bootstrap/upgrade policy semantics and add disposable-PostgreSQL pg_policies + tenant A/B + legacy NULL + helper CRUD tests. |


## Phase 81 — current-source P1 revalidation delta (2026-11-30)

| Canonical gap | Priority | Phase 81 source disposition | Exact current evidence / acceptance gate |
|---|---:|---|---|
| GAP-0088 | P1 | Open — source-confirmed | Mounted automation task list/detail return resultData and logs without HR/creator authorization; minimize payload and authorize role/creator. |
| GAP-0089 | P1 | Open — source-confirmed | Mounted cancel update filters only by task ID; require company + actor + allowed active status in one conditional update. |
| GAP-0090 | P1 | Open — source-confirmed | Both root and nested KYC verify-contact handlers lack HR/permission gate; test ordinary employee denial and authorized HR access. |
| GAP-0091 | P1 | Open — source-confirmed | Both KYC link handlers write employee UUID without operational company/active-state validation; test foreign/missing/deleted IDs. |
| GAP-0095 | P1 | Open — source-confirmed | Platform admin guard accepts role claim; tenant role create/assignment can manufacture that role name. Central is_platform_admin must be sole authority. |
| GAP-0100 | P1 | Open — source-confirmed | Subscription admin route accepts tenant Admin and path tenantId controls RLS context; bind to authenticated tenant or require Central platform admin. |
| GAP-0108 | P1 | Open — source-confirmed | Audit list/count omit company_id; export includes it. Add unconditional company predicate and two-company tests. |
| GAP-0111 | P1 | Open — source-confirmed | OTT create trusts caller-supplied identity/target/token; exchange is unauthenticated with process-local store and unverified token fallback. |
| GAP-0113 | P1 | Open — source-confirmed | KYC worker uses undocumented Prisma datasource getter/environment fallbacks; propagate resolver-bound datasource and company-bound task context. |
| GAP-0120 | P1 | New — Open | Central KYC fresh bootstrap and upgrade policy semantics differ; owner decision + disposable PostgreSQL pg_policies and tenant CRUD parity required. |

This is a current-source checkpoint, not a complete P1 inventory or an authoritative closure matrix. No live exploit or runtime test was executed. `copyAllowed=false`.


### Phase 81 — additional P1/P2 source revalidation

| Canonical gap | Priority | Phase 81 source disposition | Acceptance gate |
|---|---:|---|---|
| GAP-0096 | P1 | Open — source-confirmed | Employee CSV export requires view instead of export permission; require export permission and sensitive-column policy. |
| GAP-0097 | P2 | Open — source-confirmed | CSV quoting does not neutralize formula prefixes/control whitespace; spreadsheet-safe encoding tests. |
| GAP-0098 | P2 | Open — source-confirmed | WebSocket tickets live in process-local Map; shared atomic store or single-replica affinity with cross-replica tests. |
| GAP-0099 | P2 | Open — source-confirmed | Public branch-link endpoint accepts targetTenantId; PAN equality does not prove requester authority. |
| GAP-0101 | P2 | Open — source-confirmed | Initial paid expiry uses Date.setMonth; align with clamped calendar-month policy and boundary tests. |
| GAP-0110 | P2 | Open — source-confirmed | Invalid-signature billing events omit tenantId and are stored as global NULL rows; add trusted tenant attribution. |


## Phase 82 — operational core source revalidation

| Canonical gap | Priority | Phase 82 source disposition | Acceptance gate |
|---|---:|---|---|
| GAP-0046 | P1 | Open — revalidated | Employee create/update accept branch/department/designation/manager IDs without same-company parent validation; validate all parent IDs and user↔employee company equality. |
| GAP-0094 | P2 | Open — revalidated | Settings shift writer validates company but Attendance assignment reader omits shift.company_id predicate; add defensive reader check and corrupt-row test. |
| GAP-0118 | P2 | Open — revalidated | Onboarding draft saveStep writes body employeeId after draft-only company check; validate employee company and active state. |

No new gap ID assigned. Operational physical PostgreSQL DDL remains blocked by GAP-0003 P0. `copyAllowed=false`.


### Phase 82 — Payroll and Recruitment source revalidation

| Canonical gap | Priority | Phase 82 source disposition | Acceptance gate |
|---|---:|---|---|
| GAP-0081 | P1 | Open — revalidated | setEmployeeSalary validates employee but not salary_structure_id company/active state; validate before closing current salary history. |
| GAP-0086 | P2 | Open — revalidated | Payroll reports resolve company run then fetch payslips by run ID alone; add employee company predicate. |
| GAP-0104 | P1 | Open — revalidated | Requisition create/update accept body department/designation/branch IDs without same-company validation; conversion copies requisition IDs. |
| GAP-0106 | P1 | Open — revalidated | processRun mutates payslips/run/encashments without one transaction; add atomicity and fault-injection tests. |
| GAP-0107 | P2 | Open — revalidated | Paid encashment rows may not persist generated payslip ID; add traceability and idempotency tests. |
| GAP-0024 | P1 | Open — revalidated | Interview service boundary uses ID-only lookups; scope via candidate.company_id for detail/mutation/feedback. |
| GAP-0121 | P1 | New — candidate job_id lacks same-company validation | Candidate create accepts foreign job posting ID; validate job company on create/list/detail/convert and add two-company tests. |


### Phase 82 — Training, Assets, Expenses and Compliance source revalidation

| Canonical gap | Priority | Phase 82 source disposition | Acceptance gate |
|---|---:|---|---|
| GAP-0105 | P2 | Open — revalidated | Training create writes trainer employee and target department IDs without same-company validation. |
| GAP-0084 | P2 | Open — revalidated | Asset create writes branchId without branch company/active validation. |
| GAP-0083 | P1 | Open — revalidated | Expense approveClaim updates client-supplied item IDs without claim_id membership check and without atomic transaction. |
| GAP-0086 | P2 | Open — revalidated | Compliance/Payroll report reads payslips by payroll_run_id without employee.company_id predicate. |


### Phase 82 — nested Employee and Performance source revalidation

| Canonical gap | Priority | Phase 82 source disposition | Acceptance gate |
|---|---:|---|---|
| GAP-0082 | P1 | Open — revalidated | Mounted nested Employee routes use URL employee ID; controllers/services do not verify parent employee belongs to authenticated company before child reads/writes/bulk operations. |

Performance goal/appraisal service has company employee/cycle checks in reviewed paths; no new gap assigned in this limited pass.


### Phase 83 — Compliance and Automation source revalidation

| Canonical gap | Priority | Phase 83 source disposition | Acceptance gate |
|---|---:|---|---|
| GAP-0086 | P2 | Open — revalidated/expanded | Compliance dashboard, PF, ESI, PT, TDS and LWF child payslip queries use payroll_run_id only; Form 16 is company-scoped. |
| GAP-0088 | P1 | Open — evidence expanded | Root and mounted /management automation routers both expose task list/detail/input without HR/creator checks and expose sensitive result/captcha data. |
| GAP-0089 | P1 | Open — evidence expanded | Root and /management cancel endpoints both update by task ID only. |
| GAP-0090 | P1 | Open — revalidated | Root and nested KYC verify-contact handlers remain authenticated-only without HR/permission gate. |
| GAP-0113 | P1 | Open — revalidated | Worker datasource still depends on undocumented Prisma internal and global/default URL fallbacks; worker task operations task-ID-only. |


### Phase 84 — Employee self-service identity and shift reader revalidation

| Canonical gap | Priority | Phase 84 source disposition | Acceptance gate |
|---|---:|---|---|
| GAP-0046 | P1 | Open — acceptance expanded | Payroll my-payslips and Compliance TDS declaration trust req.user.employeeId without local employee.company_id/active-state validation; require user↔employee company equality before self-service access. |
| GAP-0094 | P2 | Open — acceptance expanded | Both Attendance check-in and Leave calculateDays load shift without explicit shift.company_id predicate; test deliberately mismatched employee_shift/shift row. |


### Phase 87 — Communication and dormant reference revalidation

| Canonical gap | Priority | Phase 87 source disposition | Acceptance gate |
|---|---:|---|---|
| GAP-0085 | P3 | Open — dormant helper revalidated | notifications.controller remains unmounted; markRead helper lacks company/audience validation; do not wire until fixed. |
| GAP-0093 | P2 | Open — not wired revalidated | No /api/v1/communication mount; announcements/surveys remain schema/docs and placeholder UI; owner must defer or approve implementation. |


## Phase 88 — new state-transition integrity findings

| Canonical gap | Priority | Status | Acceptance gate |
|---|---:|---|---|
| GAP-0122 | P1 | New — Open | Leave application creation/approval/rejection/cancellation and entitlement/attendance changes are multi-write non-transactional; require transaction, conditional status transition, concurrency-safe balance reservation and fault-injection tests. |
| GAP-0123 | P2 | New — Open | Attendance regularization approval and overtime-to-comp-off split related writes; require transaction, conditional state transition, idempotent accrual and fault-injection tests. |


## Phase 89 — new Authentication security findings

| Canonical gap | Priority | Status | Acceptance gate |
|---|---:|---|---|
| GAP-0124 | P1 | New — Open | Platform-admin lookup uses tenant-local user_id alone despite Central index not globally unique; bind to signed Central tenant/global principal. |
| GAP-0125 | P1 | New — Open | Refresh does not check token_blacklist or revoke old token on rotation; enforce atomic rotation/replay detection/logout revocation. |
| GAP-0126 | P2 | New — Open | Password-reset token read/password update/used flag are non-atomic; conditional one-time consume + transaction. |


## Phase 90 — Authentication revalidation and matrix completeness checkpoint

| Canonical gap | Priority | Phase 90 disposition | Acceptance gate |
|---|---:|---|---|
| GAP-0095 | P1 | Open — platform route guard still accepts JWT/tenant role `super_admin` as alternative to Central platform-admin flag | Central flag only; test role creation, rename, self-assignment, re-login and all platform-only router guards. |
| GAP-0124 | P1 | Open — current source re-fetched; tenant-local user_id lookup remains unbound to signed Central tenant | Duplicate UUID A/B negative tests across login, OTP, refresh and middleware; disposable Central catalog proof. |
| GAP-0125 | P1 | Open — current source re-fetched; refresh ignores blacklist and does not consume old token on rotation | Logout/replay, rotate/replay, concurrent refresh one-winner and revocation-store failure tests. |
| GAP-0126 | P2 | Open — current source re-fetched; reset token consumption and password update remain separate writes | Concurrent same-token requests exactly one success; transaction rollback and cross-tenant/expiry tests. |

**Matrix quality gate:** The draft contains 126 unique IDs through GAP-0126, but after P0 and selected Phase 47–90 evidence normalization, 78 historical rows still use generic verification wording. This is not a finding count or a defect count. Each such row must be replaced with its specific source, status, evidence date, test/verification state, acceptance criteria and dependency before the matrix can be signed off. The expected-reference manifest is a selected reference inventory and is not required to contain every security/product/operational finding.

**Phase 90 evidence:** `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-90.md`. Static inspection only; no tests or runtime/database operations executed. No new gap ID; no closure; `copyAllowed=false`.
