# Cycle 01 Phase 123 — Candidate onboarding mainline integration

**Date:** 2026-12-15
**Repository:** Krinki-dev/HRMS
**Integration branch:** integration/hrms-candidate-onboarding-2026-12-15 (created from main)
**Draft PR:** #14 — Candidate onboarding and conversion
**Verified head:** ac34e82f1b51f2dc9ce1ec8cb6c10cd418860fd3
**Status:** Exact-head CI green; production and restricted-role acceptance gates remain open.

## 1. Why this is a separate integration slice

The old employee-joining branch is 462 commits ahead and 227 behind main and is not mergeable. Its candidate onboarding capability is valuable, but its Recruitment, Payroll, Attendance and Employee service files overlap newer mainline implementations. This slice was built on a fresh main-based branch and ports only candidate onboarding/relational integrity plus narrowly related Recruitment security fixes.

## 2. Data model and migration

Added Prisma models for candidate onboarding invitations, versioned consent and private candidate documents. Added company-scoped composite keys and relations for employee, job requisition → job posting, job posting → candidate, candidate → converted employee, candidate → invite/consent/document, invite → consent/document, and candidate document → converted employee.

Migration 20261210_candidate_employee_conversion.sql preflights cross-company references and fails closed before adding composite constraints. It is idempotent and applied twice in CI. The isolated PostgreSQL integration verifies same-company references succeed and cross-company references fail at the database boundary.

## 3. Candidate self-service onboarding

- HR can create/revoke a candidate invitation; the 256-bit random token is hashed at rest and returned once to authorized HR.
- Candidate token is sent only in the Authorization header, never an API query string. The link uses a fragment; the browser removes it from the address bar and retains the token only in tab-scoped session storage so page refresh works. LocalStorage is not used.
- Public endpoints require tenant context and an enabled Recruitment entitlement, and are rate-limited. The public router is mounted before authenticated Recruitment routes. The dedicated public prefix is exempted from the global CSRF check because each state-changing request requires the high-entropy bearer token in a custom Authorization header; CORS remains origin-controlled.
- Candidate chooses ZIP upload or an explicitly pending web-automation option. No browser automation or external website is launched.
- ZIP processing validates signature, file extensions, archive paths, symlinks, encryption, compressed/uncompressed size, compression ratio and entry count. The archive and extracted documents are scanned by ClamAV.
- Documents are stored in private MinIO with unique company-prefixed object keys. HR document listing requires sensitive Recruitment permission, records an access audit event and returns short-lived presigned download URLs.
- Candidate consent, invite revocation and method changes are serialized with PostgreSQL row locks. Final metadata persistence locks invite, candidate and active consent, rechecks quota/count under the candidate lock and cleans up MinIO objects if the transaction fails.
- MinIO no longer silently relies on default credentials in deployed environments.

## 4. Candidate conversion and Recruitment boundary hardening

- Candidate creation validates that the selected active job and requisition belong to the authenticated company.
- Candidate conversion is transactional and idempotent, creates Employee Master plus an onboarding draft, attaches candidate documents and updates candidate stage/requisition counts.
- Employee code allocation uses PostgreSQL numeric-suffix MAX rather than lexical ordering; bounded retries handle known unique/serialization conflicts, including codes above 9999.
- Interview detail/update/cancel and offer acceptance/decline are scoped through the authenticated company's active candidate.
- Interview feedback requires Recruitment edit permission and the authenticated user must be an assigned interviewer.
- Offer accept/decline are status-guarded single-winner transactions; final-state offers cannot be overwritten.
- Existing Candidate Verification routes and UI were preserved. This generic document onboarding flow does not perform Aadhaar verification and does not collect Aadhaar numbers, OTPs, share phrases, raw XML or biometric data.

## 5. CI reliability adjustment

Database setup/migration scripts previously lived under backend/test/ci, where Node's --test auto-discovery could execute them a second time concurrently with explicitly configured workflow steps. That caused an intermittent Central bootstrap deadlock. Executable scripts were moved to backend/scripts/ci; workflow steps invoke them explicitly once. SQL fixtures remain under test/ci.

## 6. Exact-head verification

At ac34e82f1b51f2dc9ce1ec8cb6c10cd418860fd3:
- Backend Tests: 545 passed, 0 failed, 0 skipped — run 49440966101.
- Tenant Migration PostgreSQL Integration: passed — run 49440966109.
- Frontend Build: passed — run 49440966420.
- Prisma client generation/schema validation passed.
- Candidate conversion migration applied twice; isolated candidate onboarding migration integration passed, including cross-company FK rejection.

The PR is 58 commits ahead and 0 behind main, with 25 changed files. GitHub reports it mergeable. It remains Draft.

## 7. Remaining release gates

1. Add authenticated HTTP integration tests for invite create/revoke, missing/disabled Recruitment entitlement, candidate/job cross-company IDs, sensitive document listing and download.
2. Run candidate read/write tests under the restricted non-owner Operational application role, not only the CI admin role.
3. Reconcile migration against the canonical Operational PostgreSQL baseline and populated-data inventory.
4. Review existing candidate/employee data for cross-company references before rollout.
5. Confirm employee-code allocation is compatible with every other employee-creation path and shared allocator/unique-index behavior.
6. Keep shared Operational public-schema isolation, canonical migration baseline and tenant storage lifecycle P0 release gates open.

No production/customer database, MinIO bucket, external identity service or deployment was accessed or changed.