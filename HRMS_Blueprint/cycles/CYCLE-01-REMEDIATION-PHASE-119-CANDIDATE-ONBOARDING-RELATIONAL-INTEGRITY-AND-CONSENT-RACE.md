# Cycle 01 Phase 119 — Candidate onboarding relational integrity and consent-safe document finalization

**Date:** 2026-12-15  
**Repository:** Krinki-dev/HRMS  
**Branch:** feature/employee-joining-onboarding  
**Scope:** GAP-0121 candidate-to-job company ownership; composite company-scoped references for candidate onboarding; consent/revocation/quota race protection.  
**Status:** Source remediation and exact-head CI verified; authenticated route tests and release gates remain open. Do not close GAP-0121 or approve release from source changes alone.

## 1. Findings

The candidate creation service already resolved an active job posting and its requisition under the authenticated Operational company. However, the relational schema still represented several important links using a single-column ID foreign key:
- job posting → requisition;
- candidate → job posting;
- candidate onboarding invite → candidate;
- onboarding consent → candidate and invite;
- candidate document → candidate and invite.

Those relations carried a company_id column but did not make the company identity part of the database foreign key. A direct SQL writer, an older service path, or inconsistent legacy row could therefore create a cross-company reference even when the current candidate-create service was correctly scoped.

The candidate document upload flow also performed its final invitation/consent check outside the transaction that inserted document metadata. Consent withdrawal, HR invitation revocation, or another concurrent upload could race between the check and commit. The storage quota check also needed a serialized final check.

## 2. Source remediation

### A. Company-scoped relational constraints

Updated `backend/prisma/schema.prisma` to define composite unique keys and relations for:
- job requisitions and job postings;
- job postings and candidates;
- candidates and onboarding invitations;
- candidates and onboarding consents;
- invitations and consents;
- candidates and candidate documents;
- invitations and candidate documents;
- candidate documents and the converted employee.

Updated `backend/db-migrations/20261210_candidate_employee_conversion.sql`:
- adds the required composite unique indexes;
- checks for existing cross-company references and fails closed with a specific migration error;
- removes legacy single-column foreign keys where the composite replacement is required;
- adds company-scoped composite foreign keys idempotently;
- preserves the existing candidate-to-employee and candidate-document-to-employee company binding.

The migration remains gated on the canonical PostgreSQL operational baseline and populated-data review. It has not been run against production or customer data.

### B. PostgreSQL migration acceptance

Expanded `backend/test/ci/candidate-onboarding-migration.integration.js` to apply the migration twice in a disposable schema and verify:
- same-company job, requisition, candidate, invite, consent, document and employee references succeed;
- cross-company job/requisition, candidate/job, invite/candidate, consent/invite, document/candidate, document/invite and document/employee references are rejected by PostgreSQL foreign keys.

### C. Consent, revocation and quota serialization

Added `persistUploadedDocuments()` to `backend/modules/recruitment/candidate-onboarding.service.js`. After file scanning and private storage upload, it now uses one Prisma transaction and row locks to:
1. lock and revalidate the active company-scoped invitation;
2. lock and revalidate the active candidate;
3. lock and revalidate active ZIP consent;
4. recalculate document count and storage quota while holding the candidate lock;
5. insert all document metadata in the same transaction.

If the final authorization/quota checks or metadata writes fail, the existing upload cleanup removes the already-uploaded MinIO objects. Added focused service tests for the transaction locks, withdrawn-consent rejection and serialized document-count quota check.

### D. Entitlement fail-closed behavior

The public candidate onboarding router now rejects requests when the tenant's Recruitment entitlement is missing or does not explicitly include Recruitment. Missing entitlement context no longer falls through as an allow.

## 3. Verification evidence

- Schema generation and disposable tenant schema push passed on the earlier exact head containing the composite Prisma relations.
- Candidate onboarding migration integration passed after applying the updated SQL twice; all same-company/cross-company assertions passed.
- Full HRMS Validation on exact head `e8bb00e4ca055c6e9af49211b206da18e824d941`: all five jobs passed; Backend Tests **536 passed, 0 failed, 0 skipped**; Frontend Build, Tenant Migration PostgreSQL Integration, Tenant PostgreSQL Baseline Generation and Infrastructure Compose Validation passed.
- Exact-head Full HRMS Validation run `49435000628` on `a163496e39f12d9229556c4ac65479e76a097219`: **all five jobs passed**. Backend Tests: **539 passed, 0 failed, 0 skipped**; Frontend Build, Tenant Migration PostgreSQL Integration, Tenant PostgreSQL Baseline Generation and Infrastructure Compose Validation all passed.
- This verifies the source changes through `a163496e39f12d9229556c4ac65479e76a097219`. Subsequent commits are documentation-only; keep the PR draft until branch reconciliation, authenticated route tests and P0 release gates are complete.

## 4. Remaining acceptance gates

1. Confirm all five checks pass on the latest exact head, with zero unexpected skipped tests.
2. Add authenticated HTTP route tests for foreign-company candidate/job IDs, invitation access, document view permissions and disabled/missing Recruitment entitlement.
3. Run two-company PostgreSQL tests under the restricted non-owner Operational application role for candidate list/detail/conversion and onboarding document access.
4. Reconcile the operational migration against the canonical PostgreSQL baseline and populated-data profile before any deployment migration.
5. Keep GAP-0002 shared-public Operational isolation, GAP-0003 canonical migration baseline and GAP-0004 tenant storage lifecycle gates open until their full acceptance matrices pass.

## 5. Safety

- No production/customer database was accessed or changed.
- No production migration, deployment, payment, email or external identity-verification action was performed.
- No branch was deleted and `main` was not modified.
- PR #7 remains Draft and not mergeable pending branch reconciliation and release-gate review.
