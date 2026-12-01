# Cycle 01 — Phase 104: Recruitment interview route, service contract and object-authorization review

**Date:** 2026-12-01  
**Repository:** Krinki-dev/HRMS  
**Branch:** architecture/postgres-tenant-isolation  
**Scope:** Static source and test-inventory review of Recruitment interview read/update/cancel/feedback endpoints. Documentation-only audit; no application changes.

## 1. Executive result

Phase 104 re-fetched the Recruitment routes, controller and service and compared their call signatures and tenant/object boundaries. GAP-0009 is strengthened with a concrete route/controller/service authorization and API-contract defect.

Six Recruitment controller actions call service methods without the required database argument: getInterview, updateInterview, cancelInterview, submitFeedback, acceptOffer and declineOffer. The service signatures all expect the database client as the first argument. The resulting arguments are shifted or missing, so these calls cannot correctly reach the intended Prisma model operations. This is a source-level contract defect; no HTTP request was made to observe runtime behavior.

Separately, even after correcting the missing database argument, the corresponding service methods do not consistently bind interview records to the authenticated company. getInterview, updateInterview and cancelInterview query/update by interview ID alone. submitFeedback checks only the interview ID and interviewer user ID for an existing feedback row; it does not verify that the interview belongs to the current company or that the current user is listed in interviewer_ids. The feedback route has authentication but no explicit recruitment permission guard. These are unresolved object-authorization requirements, not proof that a cross-company exploit was executed.

No new canonical GAP ID was created and no finding was closed.

## 2. Exact source evidence

- backend/modules/recruitment/recruitment.routes.js: GET /interviews/:id and PUT /interviews/:id, PUT /interviews/:id/cancel use the normal recruitment view/edit guards; POST /interviews/:id/feedback uses auth only.
- backend/modules/recruitment/recruitment.controller.js:
  - getInterview calls svc.getInterview(req.params.id).
  - updateInterview calls svc.updateInterview(req.params.id, req.body).
  - cancelInterview calls svc.cancelInterview(req.params.id).
  - submitFeedback calls svc.submitFeedback(req.params.id, req.user.id, req.body).
- backend/modules/recruitment/recruitment.service.js declares:
  - getInterview(db, id), querying interviews by { id } only.
  - updateInterview(db, id, data), updating by { id } only.
  - cancelInterview(db, id), updating by { id } only.
  - submitFeedback(db, interviewId, interviewerId, data), selecting/creating feedback without checking company ownership or interviewer_ids membership.
- By contrast, scheduleInterview(db, companyId, data) receives the database and company ID and first verifies that the candidate belongs to that company. This is a useful positive control showing the expected service contract pattern.
- The backend/test directory inventory contains ownership tests for several modules but no dedicated Recruitment route/controller/service test file. No Recruitment interview route-contract, tenant-isolation or assigned-interviewer test was identified in that inventory.

## 3. Required disposition and acceptance

GAP-0009 remains Open. Required implementation/verification work:
1. Correct controller/service argument contracts so each method receives req.db explicitly.
2. Pass the authenticated company ID and scope every interview lookup and mutation through the interview's candidate/company relationship; do not rely on globally unique IDs as an authorization boundary.
3. For feedback, verify the interview is in the current company and the authenticated user is an assigned interviewer (or enforce an owner-approved reviewer role); retain a unique/idempotent feedback rule per interview and interviewer.
4. Decide and document whether feedback is an explicit recruitment permission or a narrowly defined assigned-interviewer self-service exception.
5. Add route-level tests for correct service arguments, Company A/Company B foreign IDs, assigned and unassigned interviewers, view-only/edit-only/no-permission roles, and no-write assertions on denial.
6. Add API integration coverage for successful interview retrieval, update, cancel and feedback submission. Verify status transitions and response contracts.

Do not treat the source-level argument mismatch as proof of data disclosure; it is a separate functional contract failure. Do not close GAP-0009 until route-level negative and positive tests pass on the exact branch head.

## 4. Test evidence and limitations

- Static inventory of backend/test showed no dedicated Recruitment test file.
- Tests were not run. No HTTP/browser request, server boot, database query or exploit simulation was performed.
- The route/service call mismatches are established by direct source signature comparison only; runtime outcomes remain unobserved.

## 5. Safety and change boundary

Only this audit report and the existing audit matrix/index/handoff documents were updated. No application source, test, Prisma schema, SQL or migration file was changed. No database/catalog access, SQL execution, migration, deployment, provider call, payment, credential access, upload, backup/restore or destructive operation occurred. main remains untouched; copyAllowed=false.

**Phase 104 conclusion:** Recruitment interview and offer endpoints have confirmed source-level controller/service contract mismatches and unresolved tenant/object-level authorization. GAP-0009 remains Open; the overall audit and release readiness remain In Progress.
