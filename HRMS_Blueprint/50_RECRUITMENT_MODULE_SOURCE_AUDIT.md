# HRMS — Recruitment Module Source Audit

- **Document ID:** HRMS-AUDIT-REC-001
- **Date:** 2026-12-31 (Asia/Kolkata)
- **Repository:** `Krinki-dev/HRMS`
- **Branch:** `audit/platform-admin-and-deployment-readiness-2026-12-31`
- **Baseline commit:** `863615f768d704d326fcd2295fa256ed65003e78`
- **Mode:** Source-deficiency analysis only.
- **Status:** Source analysis complete — findings checkpointed; no remediation or runtime test execution performed.
- **Scope:** Requisitions and approvals; job postings; candidate records and pipeline; interviews and interviewer feedback; offers; candidate onboarding invitations, consent, document upload and secure document access; candidate identity-verification links; Candidate-to-Employee conversion; frontend/API/service/schema/migration/test parity.
- **Execution boundary:** No code correction, feature implementation, test execution, schema/migration edit, database write, deployment, or production operation is authorized or performed by this audit.

## 1. Audit rules

1. Record only current, source-confirmed deficiencies. Historical GAP entries are leads, not proof; revalidate them against the current branch before counting.
2. Trace each candidate finding through frontend → API route/controller → service → Prisma/schema/migration → existing tests where applicable.
3. Preserve working controls as positive evidence and do not turn product enhancements into defects.
4. Do not duplicate an existing confirmed root cause from another module. Cross-module relationships must be explicit.
5. Keep this module active until its bounded source surface has been inspected and the findings checkpoint is complete.

## 2. Initial source-confirmed findings

### AUD-REC-001 — Upcoming-interview view has no 30-day upper bound

- **Severity:** P2
- **Affected surface:** Recruitment → Interviews list (frontend/API/service).
- **Evidence:**
  - `frontend/src/pages/recruitment/JobsInterviewsPages.jsx`: the Interviews page describes its list as “Scheduled interviews in the next 30 days” and calls `recruitmentApi.listInterviews({ upcoming: true })`.
  - `frontend/src/services/recruitmentApi.js`: `listInterviews` forwards the supplied query parameters to `GET /recruitment/interviews`.
  - `backend/modules/recruitment/recruitment.controller.js`: `listInterviews` maps `upcoming === 'true'` to the service boolean.
  - `backend/modules/recruitment/recruitment.service.js`: `listInterviews` applies only `scheduled_at: { gte: new Date() }` when `upcoming` is true; no `lte` bound is applied.
- **Observed behavior:** The UI's “next 30 days” view can include every future scheduled interview, including interviews beyond 30 days. This is a concrete UI/API contract mismatch, not merely a suggestion.
- **Existing test gap:** Current inspected interview ownership tests validate company isolation and interviewer authorization; no inspected test asserts the 30-day upper boundary for the upcoming list.
- **Cross-layer disposition:** Source-confirmed; keep separate from interview authorization/ownership findings.
- **Status:** Open — audit finding only; no remediation performed.

## 3. Positive controls observed in the initial pass

- Recruitment routes are gated by authentication, company context, module entitlement and action permissions.
- Candidate onboarding document access has an additional sensitive permission and no-store/referrer protections.
- Candidate and job/requisition relationships are company-scoped in inspected service paths and use composite company relations in Prisma for core candidate/job ownership.
- Interviewer assignment is checked against active same-company users; feedback submission checks assignment and company membership; returned feedback is filtered against same-company users.
- Candidate conversion uses a Serializable transaction, company-scoped job/requisition references, an employee-code advisory lock, retry handling, idempotent existing-employee return, document linkage, onboarding-draft creation, candidate-stage history and audit logging.
- Candidate onboarding public endpoints use a token in the Authorization header, rate limiting, recruitment entitlement checks, upload limits and explicit consent checks. These are retained as positive evidence, not presumed perfect coverage.

## 4. Historical lead requiring current-source revalidation

- Historical GAP-0132 concerns Candidate-to-Employee conversion writing a field absent from the Employee Prisma model. Current conversion source and model mapping must be checked against the exact current Prisma schema and clean-install/upgrade migrations before deciding whether this historical lead is resolved, still open, or materially different. It is not counted as a new finding in this checkpoint.

## 5. Remaining audit work

- Finish requisition validation and approval-state transitions, job posting lifecycle and candidate duplicate handling.
- Finish candidate stage transitions, interview scheduling/update/cancel/feedback concurrency and offer lifecycle.
- Finish candidate onboarding invitation rotation/revocation, consent lifecycle, ZIP parsing and persistence, malware scanning, private object storage ownership, quota handling, and candidate verification session flows.
- Inspect frontend page/API contracts for candidate detail, onboarding, verification, pipeline, requisitions, dashboard and interview surfaces.
- Reconcile Employee conversion against employee onboarding draft, Employee schema and migrations, including current clean-install/upgrade parity.
- Inspect recruitment-specific tests and migration tests for both positive and negative cases. Do not run tests as part of this analysis-only pass.
- Check whether any findings overlap previously recorded Employee, privacy, identity-verification or platform findings; preserve canonical IDs and avoid duplicate counts.

## 6. Completion criteria

Recruitment may be marked source-analysis complete only after all remaining surfaces above are inspected, all historical leads are adjudicated, every finding has exact source evidence and severity, and a final count/checkpoint is recorded. Completion is not release approval and does not imply any defect has been fixed.


## 7. Further source-confirmed findings

### AUD-REC-002 — Offer creation can move a terminal candidate back into the active pipeline

- **Severity:** P2
- **Affected surface:** Candidate detail → create offer → recruitment service → candidate stage history.
- **Evidence:**
  - `frontend/src/pages/recruitment/CandidateDetailPage.jsx`: the normal UI exposes Generate Offer only while the candidate stage is `interview` and no current offer is present.
  - `backend/modules/recruitment/recruitment.routes.js`: `POST /offers` is available to an authenticated company user with Recruitment create permission.
  - `backend/modules/recruitment/recruitment.controller.js`: the controller validates only that `candidateId` is present before calling `svc.createOffer`.
  - `backend/modules/recruitment/recruitment.service.js`: `createOffer` checks candidate company ownership but does not reject candidate stages `joined` or `rejected`. It creates a generated offer and, whenever the current stage is not `offer`, updates the candidate stage to `offer`.
  - In contrast, `moveStage` explicitly treats `joined` and `rejected` as terminal, and `declineOffer` explicitly rejects terminal candidates.
- **Observed behavior:** A caller with the route permission can create an offer directly for a joined or rejected candidate; the service then moves that candidate back to `offer`. This bypasses the terminal-stage invariant enforced by the regular stage-transition path. The UI currently hides the action, but the API does not enforce the same invariant.
- **Test coverage:** Inspected conversion and offer-related test surface does not establish a negative assertion that offer creation rejects joined/rejected candidates.
- **Cross-layer disposition:** Independent state-transition deficiency; not a duplicate of AUD-REC-001.
- **Status:** Open — audit finding only; no remediation performed.

## 8. Schema, migration and conversion reconciliation

- Current Prisma schema contains `employees.employee_code`, `candidate_documents.employee_id`, the composite company-scoped candidate/job/requisition/document relations, and `employee_onboarding_draft` with `company_id`, `created_by`, `employee_id`, `current_step`, `completed_steps`, `step1_data`, and `expires_at`.
- Current `convertToEmployee` writes Employee fields that exist in the current Prisma Employee model and creates the onboarding draft using fields present in the current draft model. The previously noted GAP-0132 missing-Employee-field lead is therefore **not reproduced in the current Prisma schema/source mapping**.
- `backend/db-migrations/20261210_candidate_employee_conversion.sql` adds the conversion link and onboarding/document tables, and creates company-scoped composite foreign keys. The inspected CI migration integration script applies this migration twice in an isolated schema and asserts same-company links succeed while cross-company links fail. This supports migration idempotence and tenant-reference enforcement for the tested migration path.
- Candidate verification central schema is created by `20261210_candidate_verification_sessions.sql`; `20261216_candidate_verification_rls_policies.sql` applies tenant-scoped RLS and keeps consent events insert/select only. The service uses `withTenantRLS` for session operations.
- **Parity limitation:** This audit inspected the canonical Prisma model definitions and the relevant operational/central SQL migrations plus the migration integration script. It did not execute a clean-install or upgrade migration against a live database (and no test was run, per analysis-only scope). Do not interpret source inspection as a runtime migration pass.

## 9. Final test and cross-layer review

- Reviewed Recruitment frontend pages: `RecruitmentDashboard.jsx`, `RequisitionsPage.jsx`, `JobsInterviewsPages.jsx`, `CandidatePipelinePage.jsx`, `CandidateDetailPage.jsx`, `CandidateOnboardingPage.jsx`, and `CandidateVerificationPage.jsx`, together with `recruitmentApi.js`.
- Reviewed the Recruitment route/controller/service surfaces, Prisma models, operational and central migration manifests, candidate conversion and verification SQL migrations, and the candidate-onboarding migration integration script.
- Reviewed Recruitment tests: `recruitment-candidate-conversion.test.js`, `recruitment-ownership.test.js`, `recruitment-company-ownership.integration.test.js`, `recruitment-interview-company-ownership.integration.test.js`, `recruitment-interviewer-company-ownership.integration.test.js`, `candidate-onboarding-service.test.js`, `candidate-onboarding-routes.test.js`, `candidate-verification-link.test.js`, and `recruitment-onboarding-invite-revocation.test.js`.
- Confirmed both candidate-verification central migrations are present in the central manifest in dependency order, and candidate conversion migration is present in the operational manifest.
- Test coverage gap for AUD-REC-002: the inspected test set covers offer acceptance/decline and cross-company isolation, but does not assert that `createOffer` rejects candidates in terminal `joined` or `rejected` stages.
- Positive controls retained: requisition creator/approver separation and pending-state compare-and-set; revalidation of organization references at approval/posting; company-scoped candidate/job ownership; candidate-stage transition guards; interviewer ownership and assignment checks; offer decision compare-and-set; conversion transaction/idempotency; onboarding token hashing, consent gating, malware scanning, archive/path/size checks, row-locked quota and finalization; private company object-prefix validation and fail-closed sensitive-document access audit; verification session tenant RLS and append-only consent events.
- No tests were executed. No live database, production service, deployment or customer data was accessed or changed. Migration parity is source-reviewed, not runtime-certified.

## 10. Updated finding count and closure

- Confirmed findings: **2** (P2: 2; P1: 0; P3: 0).
- AUD-REC-001 — Upcoming-interview list lacks its 30-day upper bound.
- AUD-REC-002 — Offer creation can reopen a terminal candidate stage.
- Historical GAP-0132: not reproduced in current Prisma/source field mapping; migration/runtime parity is covered only to the extent described in Section 8.
- Source-analysis closure: **complete** for the bounded Recruitment surface listed in this document. Two source-confirmed findings remain open for a future separately authorized correction batch. This completion means analysis/checkpointing only; it is not defect remediation, test-pass certification, production-readiness approval, or release authorization.
