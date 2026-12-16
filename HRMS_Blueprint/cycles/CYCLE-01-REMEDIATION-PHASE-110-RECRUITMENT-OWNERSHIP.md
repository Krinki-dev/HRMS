# Cycle 01 Phase 110 — Recruitment interview and offer ownership remediation

**Date:** 2026-12-12  
**Branch:** `feature/employee-joining-onboarding`  
**Scope:** GAP-0024 recruitment interview/offer object ownership and interviewer authorization.  
**Status:** Source changes and regression tests committed; awaiting exact-head CI verification.

## Source finding

The recruitment controller previously invoked interview detail/update/cancel and offer accept/decline service methods with only a record ID. Those service methods queried or mutated by ID without verifying that the linked candidate belonged to the authenticated Operational company. Feedback submission also accepted any authenticated user and did not verify assignment to the interview.

The recruitment candidate creation service was also inspected. The current branch already validates the active job posting and linked requisition against the authenticated company inside a transaction. That existing control was preserved; no duplicate fix was added for GAP-0121.

## Changes made

- `recruitment.service.js`: interview detail, update and cancellation now resolve the interview through its candidate with `company_id` and active-record scope before returning or mutating it.
- `recruitment.service.js`: feedback submission first resolves the company-owned interview and checks that the authenticated user ID appears in the interview's assigned `interviewer_ids`. Unassigned users receive `INTERVIEWER_NOT_ASSIGNED`; feedback is not queried or written.
- `recruitment.service.js`: offer acceptance and decline now resolve the offer through a non-deleted candidate belonging to the authenticated company. Decline's offer and candidate-stage writes now run in one Prisma transaction.
- `recruitment.controller.js`: all six operations now pass `req.db` and `resolveCompanyId(req)`; feedback maps the unassigned-interviewer condition to HTTP 403.
- Added `backend/test/recruitment-ownership.test.js` with negative foreign-company tests for interview detail/update/cancel, feedback and offer accept/decline; also tests assigned-interviewer feedback and controller argument wiring.

## Verification boundary

- These changes are committed to the PR branch and trigger the configured GitHub Actions workflows.
- Do not mark GAP-0024 closed until exact-head Backend Tests pass, the PostgreSQL integration suite passes, and the full route-level authorization matrix is reviewed.
- Current new regression tests use service mocks. They are valuable unit regressions but do not replace real PostgreSQL A/B fixtures or authenticated HTTP route tests.
- No schema or migration change was made. No production/customer database was accessed or changed. No deployment or live integration was performed.

## Follow-up

1. Review exact-head CI and fix any failures.
2. Add authenticated HTTP route tests for foreign-company interview/offer IDs and unassigned interviewer feedback.
3. Add disposable PostgreSQL two-company fixtures covering interview, feedback and offer relations.
4. Continue the remaining GAP-0024 scope and the broader GAP-0002 shared-schema acceptance matrix.
