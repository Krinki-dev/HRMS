# Cycle 01 — Correction & Implementation Plan (Phase 141)

**Date:** 2026-12-07 (Asia/Kolkata)  
**Repository:** Krinki-dev/HRMS  
**Working branch:** architecture/postgres-tenant-isolation  
**Protected branch:** main — do not modify, push to, or merge into it  
**Plan status:** Ready for controlled source-code implementation  
**Implementation status:** Wave 0 / HRMS-CORR-001 completed and verified at code SHA `104fed94052ac9384acdcd636dc1c093c999b020`; proceed to HRMS-CORR-002. 
**Authority:** Current branch source → 35_MASTER_PROJECT_EXECUTION_AND_CONTINUITY_PLAN.md → 07_FROZEN_DECISIONS.md → 34_OWNER_DECISIONS_AND_RECOMMENDATIONS.md → current canonical GAP register and duplicate crosswalk.

---

## 1. Executive decision

Do not rewrite or re-scaffold HRMS. Implement corrections in the existing Node.js/Express + React/Vite modular monolith and PostgreSQL/Prisma architecture.

The audit inventory contains **154 historical GAP IDs**, reconciled into **143 canonical finding/workstream groups** after duplicate, subset, scope-expansion and supersession adjudication. This is not a count of 143 currently open defects. Each canonical item must be re-fetched from the current branch and assigned a current implementation disposition before coding. The module reconciliation is structurally complete; source/runtime verification and module sign-off are not.

**One remediation per canonical root cause.** Preserve duplicate IDs as historical aliases; do not create parallel fixes. In particular, GAP-0154 is a historical alias/subset of GAP-0089, not a separate task. Other crosswalks in the master register remain authoritative.

Phase 140 GAP-0120 is now **Verified Closed** for source + disposable PostgreSQL acceptance. At exact code SHA `104fed94052ac9384acdcd636dc1c093c999b020`, Backend Tests run 2096 passed (300/300, 0 failed/skipped) and Tenant Migration PostgreSQL Integration run 1444 passed. Both upgrade-path and fresh-bootstrap KYC RLS behavior tests passed. No production DB/catalog was accessed; production-role verification remains a separate release gate.

## 2. Non-negotiable architecture and safety rules

1. Work only on architecture/postgres-tenant-isolation; keep main untouched. No force-push.
2. PostgreSQL only. Keep Central tenant UUID and operational company UUID distinct.
3. Free/Trial shared-public operational storage requires explicit tenant/company predicates. Paid storage uses the approved UUID-derived dedicated schema. Do not introduce another database engine or microservices.
4. Do not run the legacy MSSQL migration history or blind Prisma migrate dev / db push against a data-bearing database. HRMS-D-005 canonical PostgreSQL migration baseline remains a separately gated foundation task.
5. Operational tables rely on resolved tenant storage plus explicit company_id scoping under the frozen architecture; Central tables use transaction-scoped RLS. Do not silently add operational RLS as a substitute for correct routing/company predicates.
6. Never trust caller-supplied tenant/company/user/object IDs as authorization. Enforce ownership at the query/write boundary and test foreign-object denial.
7. Sensitive identity, bank, salary, tax, KYC and document data must be explicitly permission-gated and minimized in responses, exports, email and logs.
8. File parsing, uploads, archive expansion, outbound HTTP/SMTP, webhooks, browser navigation and customer-provided database endpoints require bounded resource and network policies. Do not make live calls to prove them.
9. Never bypass CAPTCHA, UIDAI signature verification, payment-provider verification, legal hold or approval controls.
10. No production/customer database migration, destructive SQL, permanent tenant deletion, live payment, production credential change, deployment or customer-data operation without the separate owner approval and evidence required by the master execution plan.
11. Never ask the owner to paste secrets into chat. Use disposable PostgreSQL fixtures and CI wherever possible.
12. A code commit is not a fix. Completion requires tests on the exact code head, required CI, documented residual risk and a safe rollback path.

## 3. Execution protocol — every correction

For each task:

1. **Refresh:** fetch current branch head and relevant files; check for concurrent commits and user changes.
2. **Confirm:** map the GAP to its canonical root cause and duplicate crosswalk. Confirm the issue still exists in current source.
3. **Contract:** state expected behavior, affected routes/services/schema/UI and backward-compatibility constraints.
4. **Patch:** implement the smallest end-to-end correction. Avoid broad refactors and blind replacements.
5. **Tests:** add focused positive, negative, cross-tenant, permission, concurrency, failure-injection and regression tests as applicable.
6. **Validate:** run targeted tests, full backend tests, both Prisma client validation/generation, frontend build and disposable PostgreSQL integration suites when relevant.
7. **Review:** inspect diff for secrets, accidental generated artifacts, unsafe migrations, unrelated formatting and unintended API changes.
8. **Commit:** use a small descriptive commit on the working branch.
9. **CI:** wait for and verify every required workflow against the exact final SHA. A run for a parent or earlier SHA does not verify a later commit.
10. **Record:** update GAP register, status matrix, module tracker, implementation progress and cycle report. Status may become Fixed — Awaiting Verification, Verified Closed, Blocked or Open only with evidence.
11. **Rollback:** document revert/forward-fix and data compatibility. Do not delete or rewrite customer data to make tests pass.

No task may be marked complete if its acceptance criteria are unmet or its exact-head CI is pending/failing.

## 4. Ordered implementation waves

### Wave 0 — Establish the exact baseline and finish Phase 140 verification

**Gate:** Must be completed before the next code correction.

- Fetch the latest branch commit; confirm branch name and that main is unchanged.
- Inspect the current diff and recent commits; preserve all existing user work.
- Re-fetch Phase 140's changed Central KYC SQL migrations, bootstrap SQL, Prisma schema, RLS helper and tests.
- Verify the upgrade path applies the 2026-11-25 KYC migration before the 2026-11-28 completion migration.
- Verify fresh bootstrap policy parity and (tenant_id, aadhaar_hash) uniqueness parity.
- Require successful exact-head Backend Tests and Tenant Migration PostgreSQL Integration, including the disposable PostgreSQL behavior tests for non-owner role, tenant A/B isolation, own-row insert/update, foreign-row denial, NULL-tenant legacy isolation, platform-admin access and same-hash coexistence.
- Completed: corrected the fresh-bootstrap SQL function delimiters and function-before-trigger order, repaired the KYC RLS integration-test syntax, and reran both exact-head PostgreSQL workflows successfully. GAP-0120 closed only for the disposable PostgreSQL source acceptance scope.

**Deliverable:** exact-head CI and KYC behavior evidence recorded; GAP-0120 Verified Closed for source/disposable-PostgreSQL scope.

### Wave 1 — P0 tenant, identity, PostgreSQL and recovery foundation

**Priority:** Release-blocking. No P1/P2 sign-off can substitute for these gates.

Canonical source groups to revalidate and execute from the P0 register:

- GAP-0001–GAP-0006: identity/session contract, shared-schema isolation, PostgreSQL migration baseline, tenant storage lifecycle/promotion and backup/restore/deletion safety.
- Cross-cutting identity and authorization dependencies: GAP-0007, GAP-0012, GAP-0013, GAP-0014 and GAP-0019 where confirmed by the canonical register.
- Central RLS/bootstrap/upgrade and application-role verification: GAP-0047, GAP-0048 and GAP-0120 (Phase 140 awaiting verification).
- Provisioning, storage and migration safety: GAP-0004/0005, GAP-0076/0077, GAP-0115 and related canonical lifecycle findings.
- External database/customer-host connection boundary: GAP-0042 and related network-egress controls.

**Implementation order:**

1. Finish the explicit Central tenant vs operational company identity contract and exhaustive caller inventory (HTTP, background jobs, WebSockets, raw SQL and frontend auth context).
2. Prove shared-schema tenant/company isolation and Central RLS behavior with two-tenant/two-company disposable PostgreSQL fixtures and the actual non-owner application role.
3. Define and verify the canonical PostgreSQL migration baseline and upgrade/bootstrap parity. No production migration in this wave.
4. Complete retryable/compensating tenant provisioning and paid shared-to-dedicated promotion with idempotency, leases, crash-window tests and data reconciliation.
5. Complete storage-aware backup coverage, application-layer encryption and isolated restore validation. Keep permanent deletion disabled until independently verified restore + ownership + approval gates pass.
6. Verify customer-provided database connection egress policy before enabling that mode.

**Exit gate:** identity and storage routing tests, two-company isolation tests, Central RLS tests, migration-upgrade tests, provisioning failure/retry tests, backup/restore proof and rollback documentation all pass. Production DB changes remain separately gated.

### Wave 2 — Authentication, session, platform-admin and authorization

**Priority:** P1 security; start after Wave 1 dependencies are understood, while independent source-only test work may be prepared in parallel.

Canonical groups include GAP-0009 and applicable RBAC cross-cutting scope; GAP-0088/0089/0090/0091; GAP-0095; GAP-0100/0108/0111; GAP-0124/0125/0126/0127; GAP-0046; GAP-0130; GAP-0136/0137; GAP-0143/0144; GAP-0150/0151; and any related IDs in the live register.

**Required correction themes:**

- Build a mounted-route permission matrix for every active router; distinguish self-service from administrative actions. Enforce role, module entitlement, action permission and object ownership at the correct boundary.
- Automation/KYC: authorize task list/detail/result/log/captcha responses; bind every CAPTCHA/OTP/confirm/cancel write to tenant/company/task/actor; use conditional state transitions and prevent replay/terminal-state mutation; verify worker cancellation and cleanup. GAP-0154 remains an alias under GAP-0089.
- KYC contact verification and employee linking: enforce approved HR permission and validate active employee + company ownership.
- Platform admin: derive platform privilege from the trusted Central identity, not a tenant-controlled role name or ambiguous user ID.
- OTT/company switching: bind one-time tokens to the authenticated user, target tenant/company and approved active membership; reject replay and unauthorized exchange.
- Auth/session: enforce refresh-token blacklist and single-use rotation; make OTP consumption and password-reset token consumption atomic; test concurrent replay and revocation-store failures.
- Dashboard, audit, exports and sensitive employee document/bank/Form 16 responses: enforce company scope and explicit sensitive/export permission; minimize response fields.
- KYC authenticity: verify UIDAI XML digital signature and bind the saved payload to the verified uploaded document; never trust client-supplied parsed fields/hash.

**Exit gate:** route-level positive/negative authorization matrix; cross-company denial tests; privilege-escalation tests; concurrent token/OTP replay tests; sensitive-field response tests; exact-head CI.

### Wave 3 — Transaction integrity and HR workflow correctness

**Priority:** P1 financial/statutory/data integrity.

Canonical groups include GAP-0081–GAP-0086, GAP-0094, GAP-0104–GAP-0107, GAP-0112, GAP-0118/0119, GAP-0121/0122/0123, GAP-0132, GAP-0138/0139, GAP-0141/0142 and other related open canonical findings.

**Required correction themes:**

- Validate every parent/child relationship against the authenticated operational company before writes and reads.
- Use transactions and conditional state transitions for Leave application/balance/attendance changes, Attendance regularization/overtime accrual, Compliance UAN batches, Employee nested-resource replacement and Payroll process/publish/reconciliation.
- Add idempotency and database constraints where concurrency can bypass check-then-write logic.
- Correct Recruitment candidate/job/requisition ownership and candidate-to-employee Prisma contract.
- Correct Attendance/Leave audit Prisma field mismatches and migration inventory classification.
- Preserve financial/statutory audit trails; do not silently overwrite published payroll or statutory records.

**Exit gate:** transaction rollback/failure-injection tests, concurrent request tests, two-company ownership tests, reconciliation/idempotency tests and regression of core Employee → Attendance → Leave → Payroll → Payslip workflows.

### Wave 4 — Files, imports/exports, privacy and outbound integrations

**Priority:** P1 security and customer-data protection.

Canonical groups include GAP-0028, GAP-0035, GAP-0037, GAP-0039 (also historical alias GAP-0097), GAP-0042, GAP-0074–GAP-0077, GAP-0096, GAP-0128/0129, GAP-0146/0147/0148/0149/0153 and related canonical items.

**Required correction themes:**

- File uploads: authorize before disk write; enforce type/size/content validation; malware scanning fail-closed; deterministic temp-file cleanup on success, error and early return.
- ZIP/XML: cap compressed and expanded bytes, entry count, nesting, compression ratio, parsing time and memory; reject malformed/ambiguous archives.
- CSV/XLSX: server-side bounded parsing, formula-safe exports, preview/validate/confirm, tenant-bound references, duplicate detection, audit and transactional commit/rollback.
- Sensitive file delivery: private object storage, object ownership checks, short-lived signed URLs, least-privilege metadata and retention/deletion policy.
- SMTP: retain TLS certificate verification; invalidate/version transporter cache after config change; restrict outbound host/IP/port with DNS rebinding protection and explicit customer-hosted exception policy.
- Webhooks, redirects, callbacks and external URL consumers: allowlist scheme/host/port/path as appropriate, validate DNS/IP at connection time, block loopback/private/link-local/metadata/reserved destinations, enforce timeouts/response limits and safe redirect policy.
- Logs/email: redact PII/secrets from nested errors and structured metadata; contextually HTML-escape all untrusted template values; attach a real employee-specific payslip PDF or correct the message claim.
- Provider integrations: keep test fixtures offline; no real email/SMS/payment/provider request for regression testing.

**Exit gate:** malicious-file and archive-limit tests, SSRF/DNS-rebinding unit tests, formula-injection tests, sensitive download authorization tests, redaction/HTML escaping tests and disposable integration validation.

### Wave 5 — Module contract and product completeness

**Priority:** P2 after P0/P1 safety gates; do not treat a rendered screen or endpoint as completion.

- Dashboard frontend/API contract and company-scoped aggregates.
- Recruitment interview/offer controller-service contracts and lifecycle.
- Performance appraisal/goal concurrency and cycle integrity.
- Training, Assets, Expenses, Reports, Notifications and Compliance workflows.
- CSV + relational XLSX workbook engine with schema-driven templates, preview/confirm, import validation and safe exports.
- Accessibility, responsive behavior, performance/index tuning and visual consistency only after correctness/security gates.

**Exit gate:** per-module route/service/schema/UI matrix, permission and ownership tests, browser E2E for real workflows, documented module acceptance and no unresolved P0/P1 blocker for the release scope.

### Wave 6 — Release hardening and supervised rollout

- Run full backend tests, frontend build, Prisma validation/client generation and all required PostgreSQL integration workflows on the exact release SHA.
- Run browser E2E for signup → provisioning → plan/payment sandbox → onboarding → employee → attendance → leave → payroll → payslip.
- Verify Razorpay sandbox order/capture/webhook/replay/reconciliation; no live payment.
- Verify MinIO/private object storage and ClamAV fail-closed behavior.
- Restore backup artifacts into an isolated environment and verify integrity.
- Validate monitoring, readiness, logs, alerting, deployment and rollback runbooks.
- Obtain separate owner approval for production migration/deployment window. No production action is implied by a green CI run.

## 5. First implementation backlog — stable task IDs

| Task ID | Priority | Canonical scope | First deliverable / acceptance focus |
|---|---|---|---|
| HRMS-CORR-001 | P0 | Phase 140 / GAP-0120 | **Completed** — exact-head Backend Tests 300/300 and Tenant Migration PostgreSQL Integration passed; fresh-bootstrap + upgrade KYC behavior tests passed |
| HRMS-CORR-002 | P0 | GAP-0001–0006 | Current-source P0 disposition matrix; identity/storage/migration/provisioning/backup dependencies and gates |
| HRMS-CORR-003 | P1 | GAP-0088/0089/0090/0091/0113 | KYC automation task and worker authorization/datasource contract, including GAP-0154 alias |
| HRMS-CORR-004 | P1 | GAP-0095/0100/0111/0124–0127 | Platform identity, company switch, token/OTP/reset atomicity |
| HRMS-CORR-005 | P1 | GAP-0046/0081–0086/0094/0104–0107/0121–0123/0132/0141/0142 | Cross-module ownership and transactional integrity |
| HRMS-CORR-006 | P1 | GAP-0028/0035/0037/0039/0074–0077/0148/0149 | File/storage/backup/import safety |
| HRMS-CORR-007 | P1 | GAP-0096/0108/0130/0136/0137/0143/0144/0147 | Sensitive response, export, dashboard and log privacy |
| HRMS-CORR-008 | P1 | GAP-0128/0129/0153 and URL/webhook findings | SMTP and outbound network boundary |
| HRMS-CORR-009 | P1 | GAP-0150/0151/0152 | GST/KYC route protection, signature verification and route consolidation |
| HRMS-CORR-010 | P2 | Remaining active P2 canonical groups | Module contracts, concurrency and product completeness |
| HRMS-CORR-011 | Release | All accepted corrections | Exact-SHA integration/E2E, restore, rollback and release evidence |

Task IDs identify work packages, not proof that every listed GAP is still open. Revalidate each item at execution time and update the crosswalk if evidence changes.

## 6. Owner decisions and access required

**No new product decision is needed to start HRMS-CORR-001.** The existing owner-approved decisions remain binding: PostgreSQL-only, shared Free/Trial and UUID-derived dedicated paid schema, one workspace with multiple company memberships, admin-approved memberships, revoke-old/approve-new transfer semantics, fixed plans without employee-count caps, and the approved backup destination direction.

Owner action is needed only at the gates that require it:

- Approve a production migration/deployment window separately, after staging and rollback evidence.
- Provide staging/provider sandbox access through approved secret management when a workflow reaches that stage; do not paste secrets into chat.
- Resolve any genuinely open policy decision surfaced by the mounted-route matrix (for example, explicit policy for self-service vs admin-only route actions) before implementing a behavior that changes product access.
- Confirm availability before any owner-run local/staging or production operation is required.

No production DB URL, password, customer export, Aadhaar data, real OTP or live provider credential is required to begin source/test corrections.

## 7. Definition of done for the correction program

The correction program is complete only when:

- All 143 canonical finding/workstream groups have a current disposition: verified closed, fixed awaiting verification, open, blocked, accepted risk or not applicable, with evidence.
- Duplicate aliases remain cross-linked; no duplicate remediation is counted twice.
- Every P0 release gate passes.
- Every in-scope P1 has objective acceptance tests and exact-head CI proof.
- P2 module scope is explicitly accepted for the release; incomplete modules are not labelled complete.
- Full backend tests, frontend build, Prisma validation/generation and required PostgreSQL integration suites pass on the same final SHA.
- Browser E2E, backup restore, monitoring and rollback gates pass for the intended release scope.
- Module tracker, GAP register, status matrix, implementation progress, architecture audit, cycle report and handoff all agree.
- No production migration, deployment, destructive operation or live payment is performed without its separate explicit approval.

## 8. Immediate next action

**HRMS-CORR-001 is complete.** Next start **HRMS-CORR-002**: refresh the current-source P0 disposition for GAP-0001–0006, beginning with the canonical PostgreSQL migration baseline and its tenant identity/storage/provisioning dependencies. Do not skip directly to lower-priority module polish. Do not skip directly to lower-priority module polish.
