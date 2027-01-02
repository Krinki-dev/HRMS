# Attendance and Leave Module Source Audit

**Audit checkpoint:** 2026-12-31  
**Repository:** `Krinki-dev/HRMS`  
**Review branch:** `audit/platform-admin-and-deployment-readiness-2026-12-31`  
**Scope:** Attendance, Leave, shift assignment/swap, holiday calendar and tenant-domain HR UI integration.  
**Mode:** Analysis-only. No application, test, schema, migration, workflow, tenant data or infrastructure changes.

## 1. Audit boundary and positive controls

- Reviewed Attendance and Leave routes/controllers/services, shift-swap service, Settings shift/holiday service, Payroll attendance consumption, Prisma models, tenant-domain and platform-root React routes, legacy HR pages, modern Attendance/Leave pages, and relevant integration/unit tests.
- Positive controls confirmed: attendance manual correction records actor/reason and before/after values in a transaction; regularization and leave lifecycle use company/employee ownership checks; leave apply/approve/reject/cancel transitions are transactional and single-winner; leave approval records attendance provenance for cancellation restore; manager approval scope is hierarchy-aware; shift assignment checks branch/department hierarchy and writes audit rows; holiday branch IDs are validated by the Settings service; national holiday candidates avoid guessing lunar/state-specific dates.
- No tests were run in this pass. Test observations below are from source inspection only.

## 2. Findings

### AUD-ATT-001 — Attendance writes can overwrite leave-linked attendance without reconciling the Leave application
**Severity: P1 — approved leave balance and attendance provenance can diverge, and later cancellation can overwrite/delete a manual attendance correction.**

- Leave approval writes `attendance.leave_application_id` and `pre_leave_status`; cancellation uses those fields to restore the old row or delete a leave-created row.
- Attendance `checkIn`, `updateRecord`, `bulkMark` and `approveRegularization` do not reject records linked to an approved leave and do not clear/reconcile the leave provenance. They can change `on_leave` to `present` or another status while the leave application remains approved and the leave balance remains used.
- `bulkMark` also accepts `on_leave` as a status without requiring a leave application or writing `leave_application_id`, allowing an attendance-only leave mark with no corresponding leave balance/application.
- The reverse direction is also unsafe: `_markAttendanceOnLeave` overwrites an existing attendance status with `on_leave`/ `half_day` even when check-in/out times are already present; it preserves those times but does not reject or reconcile the worked attendance before consuming leave balance.
- If the approved leave is later cancelled, `_restoreAttendanceFromLeave` can restore the pre-leave status or delete the leave-created row, discarding the later attendance change.

**Evidence:** `backend/modules/attendance/attendance.service.js::checkIn/updateRecord/bulkMark/approveRegularization`, `backend/modules/leave/leave.service.js::_markAttendanceOnLeave/_restoreAttendanceFromLeave/cancelLeave`, `backend/prisma/schema.prisma::attendance`, `backend/test/leave-transactional-lifecycle.integration.test.js`.

### AUD-ATT-002 — Bulk Mark uses create permission but upserts and overwrites existing attendance
**Severity: P1 — a user with `attendance.create` can change an already-marked record without the correction permission/reason path.**

- `POST /attendance/bulk-mark` is guarded by `attendance.create`.
- `attendance.service.bulkMark` finds an existing employee/date row and updates it through upsert; it does not reject an existing row or require `attendance.edit` and a correction reason.
- The UI's `unmarked` query returns employees without attendance, but the API does not enforce that precondition. A caller can submit an already-marked employee/date and overwrite status/times through the create-only route.
- The separate `PUT /attendance/:id` correction path correctly requires `attendance.edit` and a non-empty reason.

**Evidence:** `backend/modules/attendance/attendance.routes.js::POST /bulk-mark/PUT /:id`, `backend/modules/attendance/attendance.service.js::bulkMark/updateRecord`, `backend/modules/attendance/attendance.controller.js::bulkMark`.

### AUD-ATT-003 — Attendance mutation paths do not check whether the relevant payroll period is locked
**Severity: P1 — attendance and overtime inputs can change after payroll has been processed/locked, leaving source attendance and payslip results inconsistent.**

- The Attendance blueprint explicitly requires bulk mark and regularization to reject dates in a payroll-locked period.
- `bulkMark`, `updateRecord`, `submitRegularization`, `approveRegularization` and `approveOvertime` do not query `payroll_runs` or call a payroll-lock guard.
- Payroll processing reads attendance status, overtime hours, overtime approval status and type to calculate payslips; Payroll then transitions runs through processed/locked/published states. Attendance mutations remain available after those transitions, with no reconciliation of the already-calculated payslip.
- The Attendance routes do not attach a payroll-period lock middleware.

**Evidence:** `backend/modules/attendance/attendance.service.js`, `backend/modules/attendance/attendance.routes.js`, `backend/modules/payroll/payroll.service.js::processRun/lockRun`, `HRMS_Blueprint/13_ATTENDANCE_FLOWS.md`.

### AUD-ATT-004 — Correcting attendance does not invalidate or reconcile previously approved overtime/comp-off
**Severity: P1 — edited overtime hours can retain old approval or leave an already-credited comp-off balance unchanged.**

- `updateRecord` recalculates `overtime_hours` but does not reset/revoke `ot_status` or `ot_type`, nor does it reverse/recalculate a comp-off balance already credited for that record.
- `bulkMark` resets `ot_status`/ `ot_type` based on the new hours but likewise does not reverse a previous comp-off credit.
- Payroll consumes overtime only when `ot_status='approved'` and `ot_type='pay'`; comp-off approval increments the leave balance. A later attendance correction can therefore change the underlying hours without a matching approval/ledger adjustment.

**Evidence:** `backend/modules/attendance/attendance.service.js::updateRecord/bulkMark/approveOvertime`, `backend/modules/payroll/payroll.service.js` overtime aggregation.

### AUD-ATT-005 — Overtime approval does not persist the approver or write an audit event
**Severity: P2 — a pay/comp-off approval has no durable actor/reason history in the Employee/Attendance audit trail.**

- `approveOvertime` conditionally changes `ot_status` and `ot_type`, and may increment a comp-off leave balance, but it does not accept an approver ID or write `audit_logs`.
- The Attendance record has no `approved_by` field for overtime. The route/controller does not add an audit event.
- Existing `attendance-approval-atomicity.test.js` proves one-winner approval and comp-off credit, but does not assert approver attribution or an audit event.

**Evidence:** `backend/modules/attendance/attendance.controller.js::approveOvertime`, `backend/modules/attendance/attendance.service.js::approveOvertime`, `backend/test/attendance-approval-atomicity.test.js`.

### AUD-ATT-006 — Bulk attendance audit records only a count, not the employees/statuses changed, and audit failure does not roll back the saved rows
**Severity: P2 — the audit trail cannot reconstruct individual bulk attendance changes.**

- Each bulk-marked row is committed in its own transaction. Afterward, one aggregate audit event records only `{ date, count }`, not employee IDs, prior status, new status, times or per-row outcome.
- If the aggregate audit insert fails, the service returns `auditLogFailed`; the controller still returns a successful bulk-mark response with a warning because the attendance rows have already committed.
- The source test `attendance-leave-audit-contract.test.js` explicitly asserts the count-only audit payload.

**Evidence:** `backend/modules/attendance/attendance.service.js::bulkMark`, `backend/modules/attendance/attendance.controller.js::bulkMark`, `backend/test/attendance-leave-audit-contract.test.js`.

### AUD-ATT-007 — Check-in/out does not capture geolocation or client IP, and no configured IP restriction is enforced
**Severity: P2 — the documented location/IP attendance controls are not implemented in the active request path.**

- The Attendance blueprint specifies browser geolocation, latitude/longitude/IP payload, employee-active verification and optional company IP-whitelist enforcement.
- The controller passes only company and employee IDs to `checkIn/checkOut`; the service writes `location_lat`, `location_lng` and `ip_address` as null.
- No IP allowlist check is performed in the Attendance controller/service path. The schema has location/IP columns, but the active check-in/out path does not populate or enforce them.

**Evidence:** `backend/modules/attendance/attendance.controller.js::checkIn/checkOut`, `backend/modules/attendance/attendance.service.js::checkIn/checkOut`, `backend/prisma/schema.prisma::attendance`, `HRMS_Blueprint/13_ATTENDANCE_FLOWS.md`.

### AUD-ATT-008 — Shift-swap service ignores effective shift overrides when finding an employee's shift
**Severity: P2 — requests can be offered/accepted against a stale base assignment and then fail during approval when an override already exists.**

- The Attendance service's effective-shift resolver checks `employee_shift_overrides` before the base `employee_shifts` assignment.
- `shiftSwap.service.js::getAssignment` reads only `employee_shifts`; it does not resolve an existing date-specific override.
- The shift-swap create/eligible paths can therefore treat the base shift as the employee's effective shift. If an override already exists for that employee/date, the approval path attempts to create another unique employee/date override and can fail after the request has reached pending approval.
- The service also checks duplicate requests only for the same requester/target pair/date, not all requests involving either employee on that date, so a user can create multiple competing requests to different targets.

**Evidence:** `backend/modules/attendance/attendance.service.js::getEffectiveShift`, `backend/modules/attendance/shiftSwap.service.js::getAssignment/create/decide`, `backend/prisma/schema.prisma::employee_shift_overrides/shift_swap_requests`.

### AUD-ATT-009 — Shift-swap eligible and request lists are hard-capped without pagination
**Severity: P2 — eligible coworkers and pending manager approvals beyond the fixed caps are invisible.**

- `shiftSwap.service.js::eligible` returns at most 200 eligible employees.
- `shiftSwap.service.js::list` returns at most 100 of the actor's requests and 200 manager-inbox requests.
- No cursor/page token or total/next-page metadata is returned, and the UI has no pagination control. Large branches/departments or approval backlogs can therefore hide eligible coworkers or pending requests.

**Evidence:** `backend/modules/attendance/shiftSwap.service.js::eligible/list`, `frontend/src/pages/ess/ESSShiftSwaps.jsx`.

### AUD-ATT-010 — Regularization accepts arbitrarily old dates and does not enforce the documented regularization window
**Severity: P2 — employees can submit and managers can approve corrections for dates far outside the intended review window.**

- `submitRegularization` rejects future dates and duplicate pending requests but does not enforce a maximum backdate window.
- The Attendance blueprint calls for a configured allowed window (example: last 30 days) and a payroll-lock check. No regularization-window setting or enforcement is present in the active service path.
- The request reason is checked for non-empty text but the blueprint's minimum-length rule is not enforced server-side.

**Evidence:** `backend/modules/attendance/attendance.service.js::submitRegularization`, `backend/modules/attendance/attendance.controller.js::regularize`, `HRMS_Blueprint/13_ATTENDANCE_FLOWS.md`.

### AUD-ATT-011 — Tenant-domain Attendance and Leave list pages treat the API response envelope as an array and crash
**Severity: P1 — the primary tenant-domain Attendance and Leave list pages cannot render their returned collections.**

- `App.jsx` mounts `HRAttendance` and `HRLeaves` on tenant-domain routes; the modern `AttendanceDashboardPage`, `LeaveDashboardPage`, `LeaveApprovalsPage` and `LeaveBalancePage` are mounted only in the platform-root route branch.
- `HRAttendance.jsx` stores the full Axios response body from `r.data` as the attendance collection and immediately calls `.filter` on it. The backend `sendSuccess` response is an envelope containing nested `data`, not an array.
- `HRLeaves.jsx` does the same for the Leave list and calls `.filter` on the envelope object.
- These are runtime render failures on the tenant-domain route, not merely missing pagination.

**Evidence:** `frontend/src/App.jsx`, `frontend/src/pages/hr/HRAttendance.jsx`, `frontend/src/pages/hr/HRLeaves.jsx`, `backend/modules/attendance/attendance.controller.js::list`, `backend/modules/leave/leave.controller.js::list`.

### AUD-ATT-012 — Tenant-domain routing does not expose the modern Attendance/Leave operational pages
**Severity: P1 — key HR workflows exist in the repository but are not reachable through the tenant-domain route tree.**

- The tenant-domain branch mounts only the legacy `HRAttendance` and `HRLeaves` pages for these module routes.
- The modern Attendance dashboard/correction and Shift Assignment pages, and modern Leave dashboard/approvals/balance pages, are registered only in the platform-root route branch.
- Tenant-domain `HRSettings` displays the Shifts tab as a “Connect backend to configure work shifts” placeholder, so tenant HR users have no UI path to create/manage shifts or use the newer shift-assignment workflow.
- The backend routes/services exist, but the tenant-facing route tree does not expose the modern workflows.

**Evidence:** `frontend/src/App.jsx`, `frontend/src/pages/hr/HRAttendance.jsx`, `frontend/src/pages/hr/HRLeaves.jsx`, `frontend/src/pages/hr/HRSettings.jsx`, `frontend/src/pages/attendance/AttendanceDashboardPage.jsx`, `frontend/src/pages/attendance/ShiftAssignmentPage.jsx`, `frontend/src/pages/leave/LeaveDashboardPage.jsx`, `frontend/src/pages/leave/LeaveApprovalsPage.jsx`, `frontend/src/pages/leave/LeaveBalancePage.jsx`.

### AUD-ATT-013 — Tenant HR Leave rejection UI does not send the mandatory rejection reason
**Severity: P2 — the tenant-domain Reject button always fails backend validation.**

- `HRLeaves.jsx` calls `PUT /leave/:id/reject` without a request body or reason input.
- `leave.controller.rejectLeave` requires a non-empty reason and returns `REJECTION_REASON_REQUIRED` when it is missing.
- The modern `LeaveApprovalsPage` has a reason flow, but it is not mounted on tenant-domain routes.

**Evidence:** `frontend/src/pages/hr/HRLeaves.jsx`, `frontend/src/pages/leave/LeaveApprovalsPage.jsx`, `backend/modules/leave/leave.controller.js::rejectLeave`, `backend/modules/leave/leave.routes.js`.

### AUD-ATT-014 — Tenant HR Settings holiday list query also mis-handles the API response envelope
**Severity: P2 — the Holidays tab cannot render the holiday list returned by the Settings API.**

- `HRSettings.jsx` stores `r.data` as the query result and calls `.map` on `holidays.data`.
- The Settings controller wraps the list in the standard `{ success, data }` response envelope, so `holidays.data` is the envelope object rather than the array.
- The same response extraction pattern is used by the Departments and Designations tabs in this legacy page.

**Evidence:** `frontend/src/pages/hr/HRSettings.jsx`, `backend/modules/settings/settings.controller.js::listHolidays/listDepartments/listDesignations`.

### AUD-ATT-015 — Tenant HR holiday form sends an unsupported “regional” type and cannot select applicable branches
**Severity: P2 — regional holiday creation fails, and holidays created through this UI default to company-wide applicability.**

- `HRSettings.jsx` offers holiday types `national`, `regional` and `optional`; the Settings service accepts `national`, `state`, `optional` and `company`. Selecting Regional therefore reaches the API as an invalid type.
- The UI sends only name/date/type and has no applicable-branch selector. The backend normalizes an omitted branch list to an empty list, which the Leave working-day resolver treats as global applicability.
- The Settings service supports validated `applicableBranches`, but the tenant-facing UI cannot configure the branch-specific holiday policy approved by the owner.

**Evidence:** `frontend/src/pages/hr/HRSettings.jsx::addHoliday`, `backend/modules/settings/settings.service.js::addHoliday/normalizeHolidayBranches`, `backend/modules/leave/leave.service.js::getWorkingDates`.

### AUD-ATT-016 — Statutory/national holiday changes lack the approved maker-checker and legal-protection workflow
**Severity: P1 — a single HR policy administrator can edit or delete a national/statutory holiday without higher-authority approval or supporting evidence.**

- `updateHoliday` can change the date, name, type and applicable branches of any holiday; `deleteHoliday` soft-deletes any holiday, including national/statutory entries.
- The routes require the policy-admin role, and the service writes an audit event, but there is no second approver, maker-checker state, supporting authorization document, immutable approval record or legal-minimum validation.
- The owner-approved holiday policy requires statutory holidays to be protected and any legally permissible exception/change to use maker-checker approval with supporting documents and immutable audit history.

**Evidence:** `backend/modules/settings/settings.routes.js`, `backend/modules/settings/settings.service.js::updateHoliday/deleteHoliday`, `HRMS_Blueprint/13_ATTENDANCE_FLOWS.md` and the owner-approved holiday-calendar policy.

### AUD-ATT-017 — Leave calendar returns every company holiday without filtering by the employee/branch applicability
**Severity: P2 — employees and managers see holidays that do not apply to their branch.**

- `leave.service.getWorkingDates` correctly filters holidays using `applicable_branches` and the employee's branch.
- `leave.service.calendar` fetches holidays by company/date range only and returns all of them, without filtering by the actor's branch or the branches represented in the scoped employee set.
- The Leave calendar can therefore display a branch-A holiday to branch-B employees even though the leave-day calculator correctly treats that date as a working day for branch B.

**Evidence:** `backend/modules/leave/leave.service.js::calendar/getWorkingDates`, `backend/modules/leave/leave.controller.js::calendar`, `backend/prisma/schema.prisma::holidays`.

### AUD-LEAVE-001 — Multi-day half-day leave deducts 0.5 days while marking every working day in the date range as half-day
**Severity: P1 — an API caller can reserve a multi-day absence for only half a day of leave balance.**

- `leave.service.calculateDays` immediately returns 0.5 whenever `halfDay` is true, without verifying that `fromDate` equals `toDate` or that the date is a working day.
- `leave.service.apply` accepts a multi-day range with `halfDay=true`, deducts/reserves only 0.5 days, and stores the full date range.
- On approval, `_markAttendanceOnLeave` iterates every working date in that range and marks each one `half_day`. The employee can therefore have multiple half-day attendance records for a 0.5-day balance reservation; half-day requests on a holiday/weekend also return 0.5 without checking the working-day calendar.
- The existing policy integration test checks that half-day is disallowed when the leave type forbids it, and the lifecycle test covers a single-day half-day. Neither tests a multi-day half-day range or a non-working date.

**Evidence:** `backend/modules/leave/leave.service.js::calculateDays/apply/_markAttendanceOnLeave`, `backend/test/leave-policy-enforcement.integration.test.js`, `backend/test/leave-transactional-lifecycle.integration.test.js`.

### AUD-LEAVE-002 — Leave balance cap and carry-forward policy fields are stored but not applied
**Severity: P1 — balances can exceed configured maximums and eligible carry-forward balances are not carried into the next year.**

- `max_balance`, `carry_forward` and `max_carry_forward` are included in the Leave policy snapshot but are not consumed by the accrual or year-transition logic in `leave.service.js`.
- `manualAccrue` increments accrued balance without capping it at `max_balance`. No year-end path moves eligible unused balance into the next year's opening balance, applies `max_carry_forward` or performs the blueprint's configured year-end lapse. The Leave Type schema has no `lapse_remaining` policy field.
- The Leave blueprint explicitly requires max-balance caps, carry-forward and year-end lapse processing.

**Evidence:** `backend/modules/leave/leave.service.js::LEAVE_POLICY_FIELDS/buildLeavePolicySnapshot/manualAccrue`, `backend/prisma/schema.prisma::leave_types/leave_balances`, `HRMS_Blueprint/14_LEAVE_FLOWS.md`.

### AUD-LEAVE-003 — Leave accrual start date and first-month proration settings are persisted but ignored
**Severity: P2 — employees can receive accrual outside the configured start/proration policy.**

- `accrual_from` and `prorate_first_month` are stored in Leave Type and policy snapshots but are not referenced by the accrual calculation.
- `manualAccrue` computes a monthly/yearly amount from `accrual_days` and the period; it does not apply a fixed accrual start date or first-month proration.
- The Leave Type configuration blueprint exposes both settings as operational accrual controls.

**Evidence:** `backend/modules/leave/leave.service.js::buildLeavePolicySnapshot/manualAccrue`, `backend/prisma/schema.prisma::leave_types`, `HRMS_Blueprint/14_LEAVE_FLOWS.md`.

### AUD-LEAVE-004 — The configured minimum gap between leave applications is never enforced
**Severity: P2 — employees can submit consecutive applications that violate the saved Leave Type gap policy.**

- `gap_between_apps_days` is included in the policy snapshot/field list but has no runtime reference in the Leave application path.
- `apply` checks overlapping requests, notice period, minimum/maximum duration, gender and document requirements, but does not query the employee's prior applications to enforce a minimum gap.
- The Leave blueprint explicitly specifies a gap check against previous approved applications.

**Evidence:** `backend/modules/leave/leave.service.js::LEAVE_POLICY_FIELDS/buildLeavePolicySnapshot/apply`, `HRMS_Blueprint/14_LEAVE_FLOWS.md`.

### AUD-LEAVE-005 — One-time Leave Types never receive an accrual and have no working balance-grant path
**Severity: P2 — an active one-time leave type is created with zero balance and remains unusable.**

- `manualAccrue` explicitly skips leave types whose `accrual_type` is `one_time`.
- New Leave Type creation seeds employee balance rows with zero opening/accrued values. There is no separate one-time grant service/route, and the Leave Balance adjustment UI endpoint is not implemented (AUD-LEAVE-008).
- Leave application requires available balance for non-LWP types, so employees cannot use the one-time leave type without a separate balance write.

**Evidence:** `backend/modules/leave/leave.service.js::manualAccrue/createLeaveType/apply`, `backend/modules/leave/leave.routes.js`, `frontend/src/pages/leave/LeaveBalancePage.jsx`.

### AUD-LEAVE-006 — Leave accrual has no in-repository scheduled job; it runs only through a manual API action
**Severity: P2 — monthly/quarterly/yearly accrual does not run automatically as specified in the Leave blueprint.**

- The only active accrual entry point is `POST /leave/accrue`, which invokes `manualAccrue`.
- No Leave accrual cron, BullMQ worker, scheduler or server startup registration invokes the service for monthly/quarterly/yearly periods.
- The service has idempotent period claims for concurrent manual invocations, which is a positive control, but idempotency does not provide automatic scheduling.

**Evidence:** `backend/modules/leave/leave.routes.js`, `backend/modules/leave/leave.controller.js::manualAccrue`, `backend/modules/leave/leave.service.js::manualAccrue`, repository scheduler/job inventory, `HRMS_Blueprint/14_LEAVE_FLOWS.md`.

### AUD-LEAVE-007 — Manual Leave accrual is guarded by a generic leave-create permission, not the approved HR policy-admin role
**Severity: P1 — a custom operational role granted `leave.create` can trigger company-wide balance accrual.**

- The `POST /leave/accrue` route uses `checkPermission('leave','create')` but does not use `requireAttendancePolicyAdminRole` or the trusted HR role check used by company-wide balance/accrual-log reads.
- The controller and service do not perform a second HR Admin/Super Admin role check.
- A custom role can be granted `leave.create` independently of its system role. The operation iterates company leave types and employees and changes balances across the company, so it is a policy-level/financial operation rather than ordinary employee leave creation.

**Evidence:** `backend/modules/leave/leave.routes.js::POST /accrue`, `backend/modules/leave/leave.controller.js::manualAccrue`, `backend/modules/leave/leave.service.js::manualAccrue`, `backend/modules/settings/settings.routes.js` policy-admin guard.

### AUD-LEAVE-008 — Leave Balance adjustment UI calls an API route that does not exist
**Severity: P2 — the Leave Balance “Adjust” action always fails at the route boundary.**

- `LeaveBalancePage.jsx` exposes an adjustment mutation that posts to `/leave/balances/adjust`.
- `leave.routes.js` has no `POST /balances/adjust` route and the Leave controller/service has no matching adjustment method.
- The missing route also leaves no supported way to seed opening balances or grant one-time leave, reinforcing AUD-LEAVE-005.

**Evidence:** `frontend/src/pages/leave/LeaveBalancePage.jsx::balanceApi.adjustBalance`, `backend/modules/leave/leave.routes.js`, `backend/modules/leave/leave.controller.js`, `backend/modules/leave/leave.service.js`.

### AUD-LEAVE-009 — Leave encashment is deliberately unavailable despite a route and schema model
**Severity: P2 — the advertised Leave encashment workflow cannot complete.**

- `POST /leave/encash` is routed to `leave.controller.encashLeave`, but `leave.service.encashLeave` unconditionally throws `ENCASHMENT_POLICY_REQUIRED`.
- The schema has a `leave_encashments` model with pending/approved/payroll fields, but no active request/approval lifecycle is exposed by the routes.
- The service comment says no approved company valuation policy exists and correctly refuses to invent a per-day rate. This is a safe fail-closed state, but the capability remains incomplete against the Leave blueprint.

**Evidence:** `backend/modules/leave/leave.routes.js::POST /encash`, `backend/modules/leave/leave.controller.js::encashLeave`, `backend/modules/leave/leave.service.js::encashLeave`, `backend/prisma/schema.prisma::leave_encashments`, `HRMS_Blueprint/14_LEAVE_FLOWS.md`.

### AUD-ATT-018 — Comp-off approval credits a balance but does not create or expire a comp-off ledger record
**Severity: P2 — approved comp-off has no worked-date/expiry ledger and cannot be automatically lapsed or reconciled.**

- `approveOvertime(type='comp_off')` increments the COMP_OFF leave balance but does not create a `compoff_records` row.
- The schema contains a `compoff_records` model, but no active comp-off apply/grant/expiry routes or service methods were found. No scheduled expiry/lapse or pre-expiry notification job exists in the repository.
- The Attendance blueprint requires comp-off worked-date verification, grant records, configurable expiry, automatic lapse and employee notification. The current implementation stores only a balance increment.

**Evidence:** `backend/modules/attendance/attendance.service.js::approveOvertime`, `backend/modules/attendance/attendance.routes.js`, `backend/prisma/schema.prisma::compoff_records/leave_balances`, `HRMS_Blueprint/13_ATTENDANCE_FLOWS.md`.

## 3. Verification notes and remaining audit passes

- The Attendance/Leave source review confirms transactional leave balance reservation/approval/rejection/cancellation and branch-aware working-day calculation. These positive controls should be preserved during any future remediation.
- The Leave policy integration test covers past-date, advance notice, half-day-disabled, min/max duration, gender and document rules, but not multi-day half-day, gap-between-applications, balance caps, carry-forward, accrual start/proration or one-time accrual.
- The Attendance audit contract test explicitly asserts count-only bulk audit data. The overtime approval atomicity test verifies balance credit but not approver attribution/audit.
- No runtime tests were executed in this pass. No employee attendance, leave balance, leave application, payroll, shift, holiday or comp-off data was accessed or modified. No application source, test, schema, migration, workflow or production infrastructure was changed.
- This document is an in-progress source audit. Further route/UI and policy checks remain before Attendance + Leave can be declared complete.

### AUD-ATT-019 — Attendance and Leave collection endpoints are unbounded or lack caller-controlled pagination
**Severity: P2 — large tenants can trigger oversized queries/responses and slow HR dashboards or approval queues.**

- Attendance `list` accepts a caller-supplied `limit` and passes `parseInt(limit)` directly to Prisma without a server-side maximum. Pending regularization and overtime queues have no take/cursor limit.
- Leave `list`, `getPendingApprovals` and `getAllBalances` use unbounded `findMany` calls and return all matching company records. No cursor/page metadata is returned for these collections.
- The tenant-domain HR pages also fetch the full collections in one request; the modern pages do not add server-side pagination.

**Evidence:** `backend/modules/attendance/attendance.service.js::list/getPendingRegularizations/getPendingOvertime`, `backend/modules/leave/leave.service.js::list/getPendingApprovals/getAllBalances`, `frontend/src/pages/hr/HRAttendance.jsx`, `frontend/src/pages/hr/HRLeaves.jsx`.

### AUD-LEAVE-010 — Leave Type and policy configuration has no tenant-facing UI route
**Severity: P2 — HR Admins cannot configure the Leave Types/policies exposed by the backend through the tenant application.**

- Backend Leave Type CRUD routes exist and are protected by the Attendance policy-admin role guard.
- The tenant-domain `HRSettings` tab list contains Company, Departments, Designations, Holidays and Shifts only; it has no Leave Types/policy tab or component. The Shifts tab is a placeholder, and the modern `LeaveBalancePage` itself says Leave Types are managed in Settings, but no corresponding tenant route/component is registered in `App.jsx`.
- The Leave policy fields and versioned API therefore have no supported tenant HR UI for routine configuration; an API/manual database path would be required.

**Evidence:** `backend/modules/leave/leave.routes.js::/types`, `frontend/src/pages/hr/HRSettings.jsx::TABS`, `frontend/src/pages/leave/LeaveBalancePage.jsx`, `frontend/src/App.jsx`.

### AUD-ATT-020 — Bulk attendance marking excludes probation/notice employees while self check-in accepts them
**Severity: P2 — the same employed person can use self check-in but is omitted/rejected by HR bulk attendance workflows.**

- `getUnmarked` and `bulkMark` select employees with `status='active'` only.
- The Employee lifecycle uses separate `active`, `probation` and `notice` statuses; probation/notice are not terminal employment states. The self check-in path locks the company employee row without the same `status='active'` filter, so a probation/notice employee can check in but cannot be returned by the unmarked list or bulk-marked by HR.
- This creates inconsistent attendance coverage and can omit employed staff from manual attendance completion/reporting. The policy needs an explicit eligible-employment-status set shared by self-service and HR workflows.

**Evidence:** `backend/modules/attendance/attendance.service.js::getUnmarked/bulkMark/checkIn`, `backend/modules/employees/employees.service.js::TERMINAL_EMPLOYMENT_STATUSES`, `backend/prisma/schema.prisma::employees.status`.

### AUD-LEAVE-011 — Quarterly Leave accrual types are processed as yearly accruals
**Severity: P2 — a configured quarterly Leave Type receives only one annual accrual claim instead of four quarterly claims.**

- `manualAccrue` builds a monthly period key only when `accrual_type === 'monthly'`; every other non-one-time value uses a year-only key and yearly legacy-period window.
- The accrual loop then increments `accrued` by `accrual_days` once for that period. A Leave Type configured as `quarterly` is therefore treated as yearly and cannot accrue once per quarter.
- The Leave policy model/blueprint supports monthly, quarterly, yearly and one-time frequencies, but the active service has no quarterly period calculation or quarter idempotency key.

**Evidence:** `backend/modules/leave/leave.service.js::manualAccrue`, `backend/prisma/schema.prisma::leave_types.accrual_type`, `HRMS_Blueprint/14_LEAVE_FLOWS.md`.

### AUD-LEAVE-012 — Leave Type create/update accepts invalid numeric and enum policy values without server-side validation
**Severity: P1 — malformed policy values can disable eligibility/document checks or corrupt leave accrual balances.**

- `createLeaveType` and `updateLeaveType` feed request values into `buildLeavePolicySnapshot`, which performs numeric coercion but no finite/range validation and no enum validation.
- Negative `accrual_days` is accepted and later applied as a negative increment to accrued balances. Negative `advance_notice_days` can effectively disable notice checks; negative/invalid duration limits can break application validation.
- Unsupported `document_required` values fall through the application logic as “no document required”; unsupported `gender_specific` values fall through as unrestricted; unsupported `accrual_type` values are treated as yearly by the accrual service.
- The Leave Type routes enforce HR policy-admin role and audit the mutation, but do not validate these policy contracts before versioning/persisting them. The inspected Prisma model and initial Leave Type table definition contain no corresponding CHECK constraints to reject negative numeric values.

**Evidence:** `backend/modules/leave/leave.service.js::buildLeavePolicySnapshot/createLeaveType/updateLeaveType/apply/manualAccrue`, `backend/modules/leave/leave.routes.js::/types`, `backend/prisma/schema.prisma::leave_types`.

### AUD-ATT-021 — Duplicate Attendance holiday endpoints bypass the validated/audited Settings holiday service
**Severity: P2 — a second policy-admin API can create duplicate/invalid holiday rows and delete holidays without a mutation audit event.**

- `POST /attendance/holidays` and `DELETE /attendance/holidays/:id` call `attendance.service.addHoliday/deleteHoliday`, not the more complete `settings.service.addHoliday/updateHoliday/deleteHoliday` implementation.
- The Attendance service writes branch IDs directly without checking that they belong to the company, does not validate holiday type/date/duplicate date, and writes no audit event for create/delete. The Settings service validates branch ownership and holiday type, checks duplicate dates and writes before/after audit events.
- Both endpoints are reachable to policy admins, so the less-validated route remains an alternate mutation path even if the tenant Settings UI is corrected.

**Evidence:** `backend/modules/attendance/attendance.routes.js::/holidays`, `backend/modules/attendance/attendance.service.js::addHoliday/deleteHoliday`, `backend/modules/settings/settings.service.js::addHoliday/updateHoliday/deleteHoliday`.

### AUD-LEAVE-013 — Minimum service-month eligibility is checked during accrual but not during leave application
**Severity: P2 — an employee can apply for a leave type before reaching its configured service eligibility threshold if a balance is otherwise available.**

- The Leave blueprint defines “Applicable after X months of joining” as an eligibility rule.
- `manualAccrue` checks `min_service_months` against `date_of_joining` before granting accrual, but `leave.service.apply` does not select/check the employee's joining date or enforce `min_service_months` from the effective policy snapshot.
- A balance created through opening data or a later adjustment can therefore be used before the configured service-month threshold. The policy is only partially enforced at accrual time.

**Evidence:** `backend/modules/leave/leave.service.js::manualAccrue/apply`, `backend/prisma/schema.prisma::leave_types.min_service_months`, `HRMS_Blueprint/14_LEAVE_FLOWS.md` Eligibility section.

### AUD-LEAVE-014 — Leave balances and accrual periods are hard-wired to calendar year rather than a company leave-year boundary
**Severity: P2 — companies using an April–March or other leave year can receive incorrect accrual/availability periods and year-end treatment.**

- `leave_balances` is keyed by an integer `year`; `manualAccrue` derives the year from the current calendar date, and `apply` selects the balance using `fromDate.getFullYear()`.
- No company/branch leave-year start setting is read in these paths. The Leave blueprint calls for configurable year-end lapse/carry-forward timing (for example, 31 December or 31 March per company), but the active balance/accrual model has no period boundary beyond calendar year.
- This is separate from the missing carry-forward/lapse processing in AUD-LEAVE-002: even if that processing is later added, the current period key cannot represent a non-calendar leave year.

**Evidence:** `backend/modules/leave/leave.service.js::manualAccrue/apply/getBalances`, `backend/prisma/schema.prisma::leave_balances`, `HRMS_Blueprint/14_LEAVE_FLOWS.md` year-end policy section.

### AUD-ATT-022 — Pending overtime has no reject/decline API or workflow
**Severity: P2 — HR can approve overtime or leave it pending, but cannot formally reject a submitted overtime request.**

- Attendance routes expose `GET /overtime/pending` and `PUT /overtime/:id/approve`; there is no reject/decline route or service method.
- The overtime approval path supports pay or comp-off, but there is no terminal rejected state, approver reason or rejection audit record for overtime requests.
- The Attendance blueprint explicitly includes both Approve and Reject actions for pending overtime.

**Evidence:** `backend/modules/attendance/attendance.routes.js`, `backend/modules/attendance/attendance.controller.js`, `backend/modules/attendance/attendance.service.js::approveOvertime`, `HRMS_Blueprint/13_ATTENDANCE_FLOWS.md`.

## 4. Attendance + Leave source-analysis completion checkpoint — 2026-12-31

- **Source-analysis status:** complete for the inspected Attendance, Leave, shift assignment/swap, holiday calendar, tenant HR UI, Payroll attendance-consumption and supporting schema/test surfaces.
- **Findings recorded:** 36 distinct source-confirmed findings — P1: 11, P2: 25. IDs: AUD-ATT-001 through AUD-ATT-022 and AUD-LEAVE-001 through AUD-LEAVE-014.
- **Highest-risk themes:** approved-leave/attendance provenance can be overwritten; attendance changes are not fenced by payroll lock; overtime corrections do not reconcile prior approval/comp-off; half-day leave can cover a multi-day range for 0.5 balance; statutory holiday changes lack maker-checker; company-wide manual accrual lacks the approved HR-only role guard; malformed Leave Type policy values are not rejected; tenant-domain Attendance/Leave pages are broken or do not expose modern workflows.
- **Positive controls preserved:** leave lifecycle transactions and provenance, hierarchy-aware approval scope, branch-aware leave-day calculation, shift assignment ownership checks, shift-swap approval CAS, HR-only balance reads and audited Settings holiday mutations.
- **Verification boundary:** no runtime tests were executed. Existing tests were inspected for coverage. No attendance, leave, payroll, shift, holiday or comp-off records were accessed or modified. No application source, tests, schema, migrations, workflows or production infrastructure were changed.
- **Release status:** source-analysis completion only; no release approval. Exact-head CI and browser/API acceptance remain separate verification steps.
- **Next scope:** Payroll module source analysis. No remediation has started.
