# HRMS — Recruitment Module Source Audit

- **Document ID:** HRMS-AUDIT-REC-001
- **Date:** 2026-12-31 (Asia/Kolkata)
- **Repository:** `Krinki-dev/HRMS`
- **Branch:** `audit/platform-admin-and-deployment-readiness-2026-12-31`
- **Baseline commit:** `863615f768d704d326fcd2295fa256ed65003e78`
- **Mode:** Source-deficiency analysis only.
- **Status:** In progress — initial cross-layer pass.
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
