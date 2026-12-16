# Cycle 01 — Phase 111: Recruitment interview-feedback permission gate

**Date:** 2026-12-12  
**Branch:** `feature/employee-joining-onboarding`  
**Scope:** Recruitment interview-feedback route authorization  
**Related finding:** GAP-0024 — recruitment interview/offer ownership and authorization

## Source finding

A focused re-review of `backend/modules/recruitment/recruitment.routes.js` found that `POST /interviews/:id/feedback` was declared with `auth` as its route middleware. The router already applies authentication and the Recruitment module-enabled check globally, so the route-level `auth` did not enforce the Recruitment `edit` permission that protects the other interview mutations.

Authentication and module availability are not substitutes for action-level authorization. A signed-in user with access to the module could reach the feedback controller without the route's explicit Recruitment edit-permission gate. This was a source-level authorization gap; no exploit or HTTP request was performed.

## Remediation

- Replaced the redundant route-level `auth` middleware with `can('edit')`.
- Retained the router-wide authentication and module-enabled middleware.
- Extended `backend/test/recruitment-ownership.test.js` to assert that the feedback route is guarded by `can('edit')`.
- Preserved the Phase 110 company ownership and assigned-interviewer checks in the service/controller.

## Verification boundary

- Source change and regression assertion are committed on the feature branch.
- GitHub Actions were observed starting for the new exact head; results are pending at the time of this record.
- The permission assertion is a source-contract test, not a full authenticated HTTP integration test.
- No real PostgreSQL A/B test was added in this phase. GAP-0024 remains open pending exact-head CI, route-level authentication/authorization tests and disposable PostgreSQL two-company integration evidence.

## Safety

No production database, customer data, credentials, deployment, payment provider or destructive operation was accessed. PR #7 remains Draft; `main` is untouched.
