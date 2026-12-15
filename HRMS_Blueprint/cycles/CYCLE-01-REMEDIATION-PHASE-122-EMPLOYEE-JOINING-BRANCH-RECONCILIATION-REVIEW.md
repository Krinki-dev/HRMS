# Cycle 01 Phase 122 — Employee joining / candidate onboarding branch reconciliation

**Date:** 2026-12-15  
**Repository:** Krinki-dev/HRMS  
**Reviewed branch:** `feature/employee-joining-onboarding`  
**PR:** #7 — Build candidate-led joining and onboarding flow  
**Reviewed head:** `9cffa2e43748d7a0451c0b701441f6d2455f48b4`  
**Disposition:** Do not merge the branch wholesale. Preserve the useful capabilities as separate main-based integration slices.

## 1. Divergence and validation

- GitHub compare reports **462 commits ahead and 227 behind main**; the branch is diverged and PR #7 is not mergeable.
- The exact reviewed head passed Full HRMS Validation run `49436210549` with all five jobs successful: Backend Tests, Frontend Build, Tenant PostgreSQL Baseline Generation, Infrastructure Compose Validation and Tenant Migration PostgreSQL Integration.
- Backend Tests run `49436210572`: **540 passed, 0 failed, 0 skipped**.
- A green CI run proves the branch's own snapshot is internally tested; it does not make a 462-ahead/227-behind whole-branch merge safe.

## 2. Distinct capabilities worth preserving

### A. Candidate self-service onboarding and private documents

The branch adds public candidate onboarding routes and UI, hashed invitation tokens, explicit versioned ZIP-upload consent, consent withdrawal, ClamAV scanning, archive path/type/size/compression checks, private MinIO storage, and candidate document access with short-lived presigned URLs and sensitive-access audit logging.

The service rechecks invite, candidate and active consent under PostgreSQL row locks before metadata commit, and rechecks document-count/storage quota while holding the candidate lock. Upload cleanup removes stored objects if metadata finalization fails.

### B. Candidate conversion and company-scoped relational ownership

The branch adds company-scoped composite relations for requisition → job posting → candidate and candidate → employee, invite, consent and document references. Its migration preflights existing cross-company links and the PostgreSQL integration test exercises same-company success and cross-company FK rejection.

Candidate conversion is transactional and idempotent for an already-linked candidate; it creates the Employee Master record and onboarding draft, attaches candidate documents, updates stage history and requisition fill count.

### C. Additional separate slices

- Payroll publication delivery ledger and related atomicity work.
- Employee lifecycle service/controller and associated onboarding changes.
- Attendance approval and legacy-admin safeguards.
- Operational PostgreSQL CI/baseline and infrastructure workflow updates.

These capabilities overlap with main in multiple shared services and workflows. Each requires an independent source-level diff and acceptance suite before porting.

## 3. Integration risks and constraints

- Do not copy the feature branch's Recruitment, Payroll, Attendance or Employee service files wholesale; main contains newer implementations in those areas.
- Port candidate onboarding only on a fresh main-based branch, with isolated Prisma model additions, additive PostgreSQL migration, narrowly merged Recruitment service methods/routes, public route mounting and corresponding frontend entry points.
- Keep Recruitment entitlement fail-closed. Public endpoints must remain behind tenant context and must not expose invitation tokens in URLs or logs.
- Preserve the employee-scoped composite FK constraints and the transaction-locked consent/revocation/quota finalization.
- Add authenticated route tests for invite creation/revocation, sensitive document listing, tenant/module entitlement, and candidate/job company ownership.
- Add a restricted Operational role PostgreSQL test for candidate/document reads and writes; review the canonical operational migration baseline before deployment.
- Employee code generation on conversion needs a concurrency-safe allocation/retry policy; a serializable transaction that aborts a competing conversion must return a controlled retryable response.

## 4. Recommendation

1. Keep PR #7 Draft and do not merge it wholesale.
2. Port candidate onboarding and candidate relational ownership as a dedicated main-based integration PR after the leave lifecycle slice is settled.
3. Review payroll publication and employee lifecycle as separate follow-on slices.
4. Preserve the branch as historical source until all required unique capabilities are either safely ported or explicitly retired.

## 5. Safety

No branch was deleted. No PR was merged. No production/customer database was accessed or changed.
