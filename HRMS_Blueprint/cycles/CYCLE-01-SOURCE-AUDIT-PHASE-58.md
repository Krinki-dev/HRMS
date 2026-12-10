# Cycle 01 — Phase 58 source audit: Training, Assets, Expenses and remaining reference candidates

**Date:** 2026-11-30  
**Repository:** `Krinki-dev/HRMS`  
**Branch:** `architecture/postgres-tenant-isolation`  
**Starting head:** `857a71b0e6516474177fe8dd87cf9b04e679d5f5`  
**Scope:** Continue scalar-reference inventory and active route lifecycle tracing across Training, Assets, Expenses, Compliance, Notifications and selected Auth/Backup paths.

## 1. Executive result

Phase 58 added no new gap IDs. It confirmed active source evidence for existing **GAP-0028 P1**, **GAP-0046 P1**, **GAP-0083 P1**, **GAP-0084 P2**, **GAP-0105 P2**, and **GAP-0102 P2**. GAP-0026 and GAP-0027 were rechecked; source has meaningful ownership controls, but their closure evidence remains incomplete.

## 2. Training

- Standard server mounts `training.routes.js`; the service/controller paths reviewed are active.
- Training detail resolves the training by `id + company_id`, then loads employees by `id IN (...) + company_id` and filters foreign/unresolved nomination and attendance employee references before returning them.
- Nomination and attendance writers resolve the training under company and validate all employee IDs against the same company before child writes. Feedback resolves both training and employee under company. My-training reads validate the employee and constrain related trainings to company.
- These are positive source controls supporting the recorded **GAP-0026 Fixed — Awaiting CI/E2E verification** state. Existing `training-tenant-ownership.test.js` covers selected negative cases, but it was not run in this phase and does not prove every mounted lifecycle route or corrupted-reference read.
- Training creation still writes caller-supplied `trainer_employee_id` and `target_dept_id` without validating employee/department ownership and active state. This revalidates **GAP-0105 P2**. Add validation and two-company tests before closure.
- Training feedback is a self-service authenticated route and uses `req.user.employeeId`; service checks that employee belongs to the selected company. The route does not use the general module permission middleware, which may be intentional for employee self-service; confirm this against the approved permission contract rather than assuming it is a defect.

## 3. Assets

- Standard server mounts `assets.routes.js`.
- Allocation writer resolves the asset under `company_id`, then resolves the employee under the same company before creating an allocation. Employee-history reads validate the employee and constrain the related asset to the company.
- Return flow first resolves the asset under company and then loads the active allocation by that asset ID. It does not independently validate the allocation's employee company; schema-level same-company integrity remains part of GAP-0046 and must be covered by a corruption test.
- Existing `assets-tenant-ownership.test.js` tests cross-company employee allocation rejection, foreign-asset deletion/return rejection and employee-history access. It does not cover foreign-employee allocation corruption during return or all lifecycle races. Not run in Phase 58.
- Current service source has materially improved compared with the historical GAP-0027 description. Retain **GAP-0027 P1 Open pending complete regression/E2E evidence** rather than treating a partial mock suite as full closure.
- Asset creation still accepts `branchId` and writes `assets.branch_id` without checking a same-company active branch. This confirms **GAP-0084 P2**. It is a distinct reference field from the direct employee parent IDs already tracked by GAP-0046, but both need to be represented in the expected-reference ledger.

## 4. Expenses

- Standard server mounts `expenses.routes.js`.
- `createClaim` receives `req.user.employeeId` but does not pass company context to the service or independently verify that employee belongs to `req.user.companyId` before writing `expense_claims.employee_id`. This adds concrete writer evidence to the cross-company scalar-reference concern in **GAP-0046 P1**.
- `getClaim` uses an OR of the supplied employee ID and any employee belonging to the current company. This allows a user with `expenses.view` to read another employee's claim within the same company. This behavior was previously recorded as a permission-policy question; do not classify it as a cross-company disclosure or create a duplicate without the approved role matrix.
- `approveClaim` correctly resolves the claim under the authenticated company, but then updates each caller-supplied `expense_items.id` without proving that item belongs to the resolved claim. This confirms **GAP-0083 P1**. The claim and item writes are also not wrapped in one transaction in the inspected service method. Required remediation: validate every requested item against `claim.items`, update by `id + claim_id`, reject foreign/missing/duplicate item IDs, and transact the item + claim status changes.
- `listClaims` selects claims through the company-owned employee relation, but its defensive employee-summary reload uses IDs without repeating `company_id`; add company predicate as recorded in GAP-0083.
- Receipt upload route uses Multer memory storage without file size limits or content/magic-byte filter; service uploads directly to MinIO and does not call the ClamAV scanner. This revalidates **GAP-0028 P1** and its fail-closed upload requirement.
- Frontend/backend upload path and field mismatch remains separately tracked as GAP-0056.

## 5. Compliance, notifications, auth and backup candidates

- Compliance filing handlers reviewed use `company_id` for filing list/create/update. Payroll summaries first resolve payroll run under company and then read child payslips by run ID. Selected TDS declaration handlers derive employee ID from the authenticated user rather than accepting a caller-supplied employee ID. No new cross-company issue was established in these selected paths.
- Server mounts both notification configuration routes and the separate notification service route file. The `notifications.controller.js` methods for announcements/read receipts are not registered by the inspected standard server mount; treat the corresponding announcement-read scalar helper as dormant/unwired unless another mount is found. Do not classify dormant helpers as active API exposure.
- Backup scheduler/helper remains legacy-risk territory already recorded under GAP-0050/GAP-0052/GAP-0006: it compares `backup_time`, uses Central `backup_config`, and has not been shown to run/restore safely. No scheduler or backup operation was executed.
- Auth temporary one-time-token (OTT) code stores a user ID and token material in a process-local map; this batch did not complete the request-host/tenant binding trace or runtime exchange tests. Keep it as an explicit follow-up candidate; do not infer safety or exploitability from this partial inspection.

## 6. Scalar-reference ledger status

Updated evidence classification:
- **Active and already tracked:** training trainer/target department (GAP-0105), asset branch (GAP-0084), expense claim employee / item-to-claim ownership (GAP-0046 / GAP-0083), employee shifts and leave encashment (GAP-0094 / GAP-0107), recruitment feedback (GAP-0024), KYC employee link (GAP-0109).
- **Source-level positive controls, verification pending:** training nomination/attendance/feedback ownership (GAP-0026), asset allocate/by-employee company checks (GAP-0027), selected compliance filing and TDS declaration paths.
- **Dormant/unwired in inspected standard mounts:** announcement-read controller/helper and employee exit/FnF service.
- **Not yet fully traced:** OTT tenant binding, survey and sync-conflict references, all training certificate/attendance children, backup provider records, and remaining Phase 50 candidate fields.

The ledger is still not complete. Do not run migration inventory copy or introduce composite FK DDL until each candidate has verified semantics, all mounted writers/readers, ownership invariant, constraint feasibility and negative tests.

## 7. Tests and verification

Inspected:
- `training-tenant-ownership.test.js`
- `assets-tenant-ownership.test.js`
- Standard server mounts and the corresponding Training, Assets, Expenses, Compliance and Notifications routes/controllers/services.
- Selected Compliance, Auth OTT and backup scheduler paths.

No tests were executed. No DB/runtime requests, SQL/DDL, migrations, backups, restore drills, deployments, payments, credential changes or customer-data operations were performed. No application code changed.

## 8. Carry-forward and next batch

- GAP-0028 P1 — receipt upload lacks bounded content validation and ClamAV scanning.
- GAP-0046 P1 — company-owned scalar parent/child references; expense claim employee writer adds evidence.
- GAP-0083 P1 — expense approval trusts caller-supplied item IDs not proven to belong to claim.
- GAP-0084 P2 — asset branch ID lacks same-company active-branch validation.
- GAP-0105 P2 — training trainer employee and target department IDs lack same-company validation.
- GAP-0026/GAP-0027 remain pending complete verification; no tests run this phase.
- GAP-0102 P2 — expected-reference ledger and migration inventory completeness remain open.

Next:
1. Trace OTT create/exchange tenant binding end-to-end and inspect all auth/session token references.
2. Search Prisma schema and mounted routes for survey, sync-conflict, training certificates/attendance, comp-off, backup provider and announcement-read references; mark each active/dormant/external with evidence.
3. Finish platform-admin authorization inventory, especially `restrictTo('super_admin', ...)`, path tenant IDs and actor/target-tenant checks.
4. Finish audit-writer inventory and frontend/API route/payload matrix.
5. Only after coverage is complete, reconcile all findings, produce the verified implementation plan and then begin staged implementation.

**Safety:** Documentation-only audit. No application code changed. No tests executed. No database or production operation performed. `main` untouched.
