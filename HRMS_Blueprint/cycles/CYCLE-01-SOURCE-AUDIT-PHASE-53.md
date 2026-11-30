# Cycle 01 — Phase 53 source audit: payroll reimbursement and audit writer trace

**Date:** 2026-11-30  
**Repository:** `Krinki-dev/HRMS`  
**Branch:** `architecture/postgres-tenant-isolation`  
**Starting head:** `8098197786e023033b5f03177941bac4852f6c8c`  
**Scope:** Read-only source review of payroll/expense reimbursement, audit-log writer paths, notification helper callers, route mounting, and relevant tests.

## 1. Executive result

Phase 53 completed a bounded trace of expense/payslip linkage and several audit-log writers.

**No new confirmed vulnerability was added.** The payroll service does not read `expense_claims`, does not select approved/unreimbursed claims, and does not write `expense_claims.payslip_id` or reimbursement state. The schema has a nullable `expense_claims.payslip_id` and `reimburse_in_payroll` flag, while the older blueprint describes reimbursement-in-payroll as planned behavior. The field is therefore not an active implemented reimbursement linkage in the inspected backend service; it is an unimplemented/dormant functional reference candidate. Do not confuse this with GAP-0107, which concerns leave encashments, not expense claims.

Audit writer review found active writers that populate company ID and actor ID: employee service, attendance bulk-mark path, automation/KYC audit helper, and employee update-request flow. The generic `backend/shared/utils/auditLog.js` helper does not populate `company_id` and writes legacy field names (`table_name`, `changes`) that do not match the current Prisma `audit_logs` model (`module`, `old_values`, `new_values`). Its actual usage was not found in the branch files searched; treat it as a legacy/dormant helper until a caller is proven, not as a confirmed active writer defect.

The active automation router mounts both shared automation routes and the KYC subrouter. Their local audit functions include `company_id` and `user_id`. Attendance and employee service writers also include company ID. The audit-log list gap GAP-0108 remains active and unchanged.

Notification mark-read remains unmounted through the standard notification router. The event notifier does use `notifications.service.create` for in-app messages; recipient IDs are built from company-filtered stakeholder/user lookups in the inspected callers. The controller's general-purpose send method is not mounted by the standard server route.

## 2. Expense claim / payslip linkage

Files inspected:
- `backend/modules/expenses/expenses.routes.js`
- `backend/modules/expenses/expenses.controller.js`
- `backend/modules/expenses/expenses.service.js`
- `backend/modules/payroll/payroll.routes.js`
- `backend/modules/payroll/payroll.controller.js`
- `backend/modules/payroll/payroll.service.js`
- `backend/test/payroll-integration.test.js`
- `backend/prisma/schema.prisma`

The expense router is mounted at `/api/v1/expenses`. Claim create uses the authenticated employee ID; claim approval/rejection service queries the claim through an employee whose `company_id` matches the authenticated company. Claim deletion is employee-owned and pending-only. These are positive controls already recorded in Phase 52.

The payroll router is mounted at `/api/v1/payroll`. The process endpoint requires payroll create permission and passes `req.user.companyId` and `req.user.id` to `processRun`. The service loads the payroll run by both ID and company ID, selects employees by company ID, and loads attendance through company-owned employees.

The complete inspected `processRun` implementation selects `leave_encashments` with `status='approved'`, `add_to_payroll=true`, and `payslip_id=null`; it does not query `expense_claims`. It adds leave encashment amounts and bonus amounts to `other_earnings`. After creating payslips it marks leave encashments paid, but does not write their `payslip_id` (previous GAP-0107). No expense claim reimbursement selection, aggregation, `reimbursed_at` write, or `expense_claims.payslip_id` assignment exists in this service.

The schema's `expense_claims.payslip_id` and `reimburse_in_payroll` are therefore not exercised by the inspected operational payroll implementation. The older HRMS flow blueprint describes this behavior, but blueprint documentation is not proof of executable implementation.

The payroll integration test contains useful same-database/multi-company isolation and lifecycle checks, but it does not seed or assert expense claims, reimbursement inclusion, or expense-to-payslip linkage. The test is conditional on `PAYROLL_TEST_TENANT_DATABASE_URL`; it was inspected, not executed.

**Assessment:** No cross-company reimbursement writer was found because the reimbursement path itself is absent from the inspected payroll service. Treat the scalar as dormant/unimplemented and retain Unknown / Not Verified regarding intended launch scope. No new gap ID added. Implementation planning must decide whether reimbursement is a launch requirement before any code is written.

## 3. Audit-log writers and route trace

Files inspected:
- `backend/shared/utils/auditLog.js`
- `backend/modules/employees/employees.service.js`
- `backend/modules/employees/employees.update-request.js`
- `backend/modules/attendance/attendance.service.js`
- `backend/modules/automation/automation.routes.js`
- `backend/modules/automation/kyc/kyc.routes.js`
- `backend/modules/automation/index.js`
- `backend/modules/audit/audit.routes.js`
- `backend/server.js`
- `backend/prisma/schema.prisma`

### 3.1 Active company-scoped writers

- Employee service `writeAuditLog` writes `company_id`, `user_id`, module/action, record ID/type, old/new values and IP. Its call sites are employee create/update/delete/restore/unmask/photo/login-related operations.
- Employee update-request helper writes company ID and actor ID; its list and decision reads filter by company ID.
- Attendance bulk-mark audit writer writes company ID and user ID.
- Automation root router's KYC audit helper writes company ID and user ID. The helper is called from KYC record access/link/OTP/XML/review-confirm paths.
- `automation/index.js` mounts `automation.routes.js` at root and the KYC router at `/kyc`; `server.js` mounts the automation index at `/api/v1/automation`. Therefore these are mounted route paths, not merely orphan files.

The KYC nested router contains a near-duplicate audit helper and matching KYC operations. It also writes company and user IDs. No cross-company audit writer defect was identified in these active helper implementations during this batch.

### 3.2 Generic audit utility

`backend/shared/utils/auditLog.js` exposes `logAudit` and `auditMiddleware`. The helper's create payload writes `user_id`, `action`, `table_name`, `record_id`, `changes`, `ip_address`, but omits `company_id`. It also uses `table_name` and `changes`, while the current Prisma model has `module`, `old_values`, and `new_values` and no `table_name`/ `changes` fields. The helper catches errors and returns null. Repository search on the default branch surfaced only the utility itself for `auditMiddleware`/generic `logAudit`; branch-local source review did not establish a call site. This is a legacy helper risk if reintroduced, but no active mounted use was proven. Do not classify as a current active writer or wire it without redesign.

### 3.3 Audit reader

GAP-0108 remains confirmed: mounted audit-log list/count omits company filter while export/detail include it. The new writer trace does not mitigate that read-side isolation gap. Audit list company scoping remains required.

## 4. Notification helper callers

Files inspected:
- `backend/modules/notifications/notifications.service.js`
- `backend/modules/notifications/notifications.controller.js`
- `backend/modules/notifications/notifications.routes.js`
- `backend/modules/notifications/event-notifier.service.js`
- `backend/server.js`

The standard server mounts `notifications.routes.js` at `/api/v1/notifications`, and `notification.routes.js` at `/api/v1/config/notifications`. The first contains WebSocket registration/broadcast support and the second contains configuration/test routes. The standard server does not mount `notifications.controller.js`; therefore its `markRead`, `markAllRead`, `list`, and `send` HTTP methods are not proven reachable through the standard HTTP route tree.

The active event notifier imports `notifications.service.js` and calls its `create` method. The inspected callers pass tenant and company context; stakeholder user lookups filter `company_id`, `is_active`, and `deleted_at`. The in-app creation persists company ID and selected audience IDs. This is a positive control for the event-notifier call chain, not proof that every possible direct caller validates user IDs.

The `markRead` helper remains unsafe to wire as-is because it accepts announcement ID and user ID and upserts the read marker without checking announcement company or audience. It remains dormant in the standard HTTP route tree, so no new active endpoint gap is recorded.

## 5. Tests and verification

- `backend/test/payroll-integration.test.js` inspected. It covers same-tenant multi-company payroll isolation, employee/payslip inclusion, run mismatch and run lifecycle. It does not cover expense reimbursements or payslip foreign scalar linkage.
- `backend/test/notifications-websocket-scope.test.js` inspected. It covers exact tenant/company pair matching for socket broadcasts and fails closed when tenant identity is absent.
- No tests executed. Payroll test requires an explicit test database URL and may create/delete fixture rows; no DB operation was approved or attempted.
- No production database, SQL/DDL, migration, deployment, payment, credential, provider or destructive operation performed.

## 6. Updated risk posture

- **GAP-0108 P1:** remains Open; audit-log list/count missing company predicate.
- **GAP-0046 P1:** remains Open; employee parent-reference validation gap.
- **GAP-0102 P2:** remains Open; declared-FK migration inventory cannot certify scalar logical references.
- **GAP-0107 P2:** remains Open; leave encashments consumed by payroll are not linked to generated payslip.
- Expense `payslip_id`: schema/blueprint candidate only; no active reimbursement path found in payroll service. Unknown whether intended launch scope.
- Generic audit utility: company-blind and field-name incompatible with current schema, but no active caller established in branch-local review. Dormant/legacy risk.
- Notification `markRead`: lacks company/audience validation, but controller is not mounted by standard HTTP router. Dormant until wiring/caller is proven.

## 7. Remaining Unknown / Not Verified

1. Whether expense reimbursements in payroll remain a product requirement for launch or were intentionally deferred.
2. Whether any out-of-tree consumer, external worker or alternate server entrypoint calls the generic audit utility; only the standard server and inspected branch paths were reviewed.
3. Whether any other audit writers exist outside the inspected employee, attendance, automation/KYC and update-request paths; full 314-source-file exhaustive caller scan was not completed.
4. Whether nonstandard callers invoke notification controller methods directly; standard server route mount does not.
5. Exact runtime behavior and tests at current head; no tests run.
6. Full scalar-reference ledger and all 82 operational models remain incomplete.

## 8. Next batch

1. Continue full-source inventory of audit writers and readers, especially any platform/Central-context writer and nullable company IDs.
2. Inspect automation KYC identity boundaries in detail (Central KYC record tenant IDs vs operational company IDs), ensuring every employee link validates company ownership.
3. Continue the 82-model scalar-reference ledger, with active/dormant route evidence.
4. Reconcile expense reimbursement blueprint with owner-approved product scope; do not implement until decided.
5. Review relevant test suites and record exact current-head CI evidence.
6. Keep GAP-0108, GAP-0046, GAP-0102 and GAP-0107 open; do not modify application code.

**Safety:** Only source files and tests were read. No application code changed. No tests or database operations were run. `main` untouched.
