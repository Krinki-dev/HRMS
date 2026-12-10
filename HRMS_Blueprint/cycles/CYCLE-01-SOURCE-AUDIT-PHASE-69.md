# Cycle 01 — Phase 69 source audit: scalar-reference caller trace and Recruitment service contract

**Date:** 2026-11-30  
**Repository:** Krinki-dev/HRMS  
**Branch:** architecture/postgres-tenant-isolation  
**Starting HEAD:** ccd6d839ca32d0ab9b0d5986dfd928e3b7d80766  
**Scope:** Targeted writer/reader trace for high-risk scalar references and route-to-service contract verification. Static only.

## 1. Executive result

- Verified branch HEAD was identical to the Phase 68 handoff HEAD before work.
- Traced representative active paths in Assets, Expenses, Payroll, Recruitment, Training, Employees, Attendance and Leave.
- Confirmed existing scalar-reference risks remain material: assets.branch_id is accepted without same-company branch validation (GAP-0084); employee create/update accepts organization IDs without same-company validation (GAP-0046); training trainer/dept references are not validated on create (GAP-0105); payroll bonus and encashment references require stronger invariants already tracked under GAP-0106/GAP-0107; attendance employee-shift lookup lacks explicit shift company binding (GAP-0094).
- **New GAP-0114 P2 — Recruitment interview and offer controller/service argument contract mismatch.** Six mounted interview/offer handlers omit req.db when calling service functions whose first argument is db. The service then attempts Prisma access through the route ID string (or has shifted arguments), so get/update/cancel interview, submit feedback, accept offer and decline offer cannot execute as authored. This is a source/signature mismatch; runtime was not executed.
- These same handlers do not consistently pass the authenticated operational company ID to service methods. If argument wiring is corrected without adding company/object ownership predicates, interview/offer object-by-ID access could become cross-company. Treat this as a required security acceptance criterion, not a demonstrated exploit.
- GAP-0024 P1 remains open for interview feedback assignment/company authorization. No existing gap closed.

## 2. Evidence: Recruitment controller/service mismatch

Mounted route declarations in backend/modules/recruitment/recruitment.routes.js:
- GET /interviews/:id -> ctrl.getInterview
- PUT /interviews/:id -> ctrl.updateInterview
- PUT /interviews/:id/cancel -> ctrl.cancelInterview
- POST /interviews/:id/feedback -> ctrl.submitFeedback
- PUT /offers/:id/accept -> ctrl.acceptOffer
- PUT /offers/:id/decline -> ctrl.declineOffer

The router is mounted in the standard server under /api/v1/recruitment and applies auth, recruitment module enablement, and action permission middleware; feedback repeats auth but has no explicit action permission.

Controller calls in backend/modules/recruitment/recruitment.controller.js:
- getInterview calls svc.getInterview(req.params.id) — no req.db or company ID.
- updateInterview calls svc.updateInterview(req.params.id, req.body) — no req.db or company ID.
- cancelInterview calls svc.cancelInterview(req.params.id) — no req.db or company ID.
- submitFeedback calls svc.submitFeedback(req.params.id, req.user.id, req.body) — no req.db or company ID.
- acceptOffer calls svc.acceptOffer(req.params.id) — no req.db or company ID.
- declineOffer calls svc.declineOffer(req.params.id) — no req.db or company ID.

Service signatures in backend/modules/recruitment/recruitment.service.js:
- getInterview(db, id)
- updateInterview(db, id, data)
- cancelInterview(db, id)
- submitFeedback(db, interviewId, interviewerId, data)
- acceptOffer(db, id)
- declineOffer(db, id)

The first service argument is the Prisma db handle in every case. Controller invocation shifts the route ID into the db position. Static inspection therefore establishes an argument-contract defect. No runtime exception or endpoint response is claimed because no request was executed.

## 3. GAP-0114 — Recruitment interview/offer service argument mismatch

- **Priority:** P2
- **Status:** Open — source-confirmed static contract mismatch; runtime not executed
- **Affected paths:** GET/PUT/cancel/feedback interview routes and accept/decline offer routes.
- **Impact:** The six mounted actions are not wired to their service methods' declared parameter contracts; expected Prisma operations cannot run correctly. This blocks core interview scheduling follow-up and offer lifecycle operations.
- **Required fix direction:** Pass the actual request-scoped operational Prisma client to each service; resolve authenticated operational company ID; make every service method require companyId and scope the target interview through candidate.company_id and offer through candidate.company_id. Feedback additionally must prove the authenticated user is an assigned interviewer (or an explicitly approved reviewer) for that interview. Avoid direct unique-ID mutations without prior scoped target resolution or scoped updateMany semantics.
- **Acceptance tests:** each route executes with correct request-scoped db; unknown ID returns 404; another company's interview/offer cannot be read or changed; feedback from an unassigned user is denied; assigned interviewer feedback succeeds; interview update/cancel and offer accept/decline state transitions are valid and atomic where multiple rows change; two-company negative tests cover all six routes.

## 4. Scalar-reference caller trace — selected positive and negative evidence

### 4.1 Assets
- Asset list/get/detail paths filter assets by company; allocation validates the target employee under company_id.
- Asset creation copies data.branchId directly into assets.branch_id without checking that branch belongs to company_id. Existing GAP-0084 remains open.
- Return path scopes asset by company but looks up active allocation only by asset_id and returned_at; it does not independently validate the allocation employee against the same company. Existing GAP-0027 remains open.
- allocated_by is stored as a caller-supplied actor scalar; actor authorization contract requires explicit review.

### 4.2 Expenses
- Claim listing scopes claims through employee.company_id; claim creation stores employee_id supplied by controller/service and service does not independently validate employee/company. Existing GAP-0046 remains relevant.
- Approval first scopes claim through employee.company_id but updates caller-supplied expense item IDs using only item id, without proving item.claim_id equals the approved claim. Existing GAP-0083 remains open.
- Employee enrichment after claim listing fetches employees by IDs without company_id, although IDs originate from the already company-filtered claim result. Keep a defensive company predicate as an acceptance criterion; no separate gap assigned.
- Claim approval and related item writes are not one transaction; retain existing GAP-0083.
- Upload memory/content-filter issue remains GAP-0028.

### 4.3 Payroll
- Payroll run is resolved by runId + company_id before processing.
- Process selects active employees by company, filters attendance through employee.company_id, and selects leave encashments by employee IDs derived from that company-scoped employee set.
- Bonuses are read by payroll_run_id only; creation validates employee by company_id and run by company_id, but corrupted or manually inserted bonus rows could bind a different-company employee to a company payroll run. Add integrity/corruption tests and same-company composite invariant to GAP-0102 acceptance.
- Payslip generation uses the current run and company-scoped employees, but run/payslip/encashment writes are multiple non-transactional operations. GAP-0106 and GAP-0107 remain open; encashments are marked paid without payslip_id linkage.
- No new payroll gap assigned; no runtime corruption test executed.

### 4.4 Recruitment requisition references
- createRequisition and updateRequisition copy department_id, designation_id and branch_id into a company-owned requisition without querying each parent under the same company. The operational schema has no Prisma relations for these fields.
- GAP-0102 expected-reference ledger must include these active mutation paths. GAP-0046 currently concerns employee organization references; do not silently claim it covers recruitment requisition references. A dedicated acceptance test is required; whether to broaden an existing gap or assign a new one should follow full module-wide review.
- postJob validates requisition by id + company_id before creating a posting. Candidate creation validates job by company_id; these are positive controls for parent selection.

### 4.5 Training
- Training creation copies trainer_employee_id and target_dept_id without same-company validation; GAP-0105 remains open.
- Nomination, mark-attendance and feedback paths validate training and employee under the same company in the sampled service; these are positive controls.
- Training update does not currently modify trainer_employee_id or target_dept_id; no new write path identified there.

### 4.6 Employees, Attendance and Leave
- Employee create/update still writes branch_id, department_id, designation_id and reporting_to from request data without same-company parent validation; GAP-0046 remains open.
- Attendance and Leave resolve employees by company before most self-service operations. Employee-shift lookup in Attendance and Leave needs explicit company ownership on the linked shift; GAP-0094 remains open.
- Leave application paths validate leave type under company and employee via company-scoped relation; this is a positive control.

## 5. Risk register changes

- Add GAP-0114 P2 for Recruitment controller/service argument mismatch.
- Revalidate GAP-0024 P1, GAP-0027 P1, GAP-0028 P1, GAP-0046 P1, GAP-0083 P1, GAP-0084 P2, GAP-0094 P1, GAP-0102 P2, GAP-0105 P2, GAP-0106 P1 and GAP-0107 P2. All remain open.
- No existing gap closed.

## 6. Verification and safety

- Starting HEAD verified identical to ccd6d839ca32d0ab9b0d5986dfd928e3b7d80766.
- Read route, controller, service and Prisma schema sources for selected modules.
- No Recruitment-specific test file was present in the enumerated repository tree; absence is based on filename/path inventory, not a complete semantic test discovery.
- No tests, CI, Prisma validation, runtime requests, DB/SQL/DDL/migrations, backup/restore, deployment, provider calls, payments, credentials or destructive operations.
- No application source/test/schema/SQL file changed. Documentation only. main untouched.
- Next: continue source-side reference reconciliation for active recruitment/training/payroll/expense/asset mutation paths, then compare SQL DDL and migration scripts to Prisma models and complete datasource lifecycle review. Keep migration inventory copy disabled until expected-reference manifest is complete and independently verified.
