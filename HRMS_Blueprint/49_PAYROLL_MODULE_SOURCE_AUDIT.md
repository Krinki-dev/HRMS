# Payroll Module Source Audit

**Audit checkpoint:** 2026-12-31  
**Repository:** `Krinki-dev/HRMS`  
**Review branch:** `audit/platform-admin-and-deployment-readiness-2026-12-31`  
**Scope:** Payroll run lifecycle, salary structures/assignments, payroll calculations, payslips, bonus, publication delivery, bank/PF/ESI reports, tenant-domain and platform-root UI integration.  
**Mode:** Analysis-only. No application, test, schema, migration, workflow, tenant data or infrastructure changes.

## 1. Audit boundary and positive controls

- Reviewed Payroll routes/controllers/service, salary structure and salary assignment UI, payroll dashboard/run/reports UI, tenant-domain legacy Payroll page, Payroll API helper, Payroll blueprint, Prisma models and relevant tests.
- Positive controls confirmed: payroll run creation uses a unique company/month/year key and serializable transaction; processing uses a compare-and-set state claim and serializable retry; company ownership checks protect employee-linked bonuses and leave encashments; payroll run lock is conditional; payslip edits serialize against lock/publication; publication delivery uses per-payslip claim tokens and expiring leases; bank/PF/ESI reports require separate sensitive-data permission and set no-store headers; self-service payslip reads are bound to the active session employee and published payslips only.
- No runtime tests were executed in this pass. Test observations below are source inspection only.

## 2. Findings

### AUD-PAY-001 — Payroll processing silently skips employees without an effective salary and has no pre-payroll blocker check
**Severity: P1 — payroll can be marked processed with an incomplete employee population and no visible exception list.**

- The Payroll blueprint specifies a pre-payroll checklist with blockers for missing salary/bank details, incomplete attendance and pending leave applications; it expects processing to return processed/error details.
- No `/pre-check` route or equivalent service is present in the active Payroll routes. `processRun` selects active, probation and notice employees, then executes `if (!salary) continue` when the employee has no overlapping salary row.
- The run is still marked `processed` and `total_employees` is set to the number of payslips created. The skipped employees are not returned as errors or blockers.
- `getDashboard` counts missing salary only for `status='active'`, while `processRun` also includes probation and notice. Therefore the dashboard can under-report the missing-salary population that the processing loop will silently skip. The Salary Setup employee picker also requests only `status='active'`, so probation/notice employees included by payroll processing cannot be assigned salary through that UI.
- The payroll process also has no server-side precheck that all leave applications are finalized or that required bank details exist before lock/publication.

**Evidence:** `backend/modules/payroll/payroll.routes.js`, `backend/modules/payroll/payroll.service.js::getDashboard/processRun`, `backend/modules/payroll/payroll.controller.js`, `HRMS_Blueprint/15_PAYROLL_FLOWS.md` Step 4.1.

### AUD-PAY-002 — PF and ESI amounts saved at full monthly salary are reused as fixed overrides after LOP/partial-month proration
**Severity: P1 — employee/employer statutory contributions can remain at the unprorated amount when gross/basic wages are reduced.**

- `setEmployeeSalary` calculates and persists `pf_employee`, `pf_employer`, `esi_employee` and `esi_employer` on the full monthly salary assignment. The Salary Setup UI does not expose PF/ESI override inputs, so these saved values are normally the service-generated full-month amounts.
- During payroll processing, basic/gross are prorated by `paidDays / workingDays`, but `_calcPF(basic, salary.pf_employee)` and `_calcESI(gross, salary.esi_employee)` return the stored override unchanged whenever it is non-null. Employer PF/ESI follow the same path.
- The LOP-edit recalculation path repeats this behavior. A payslip can therefore show reduced gross/basic with the original full-month PF/ESI amounts. If full-month gross was above the ESI threshold and stored ESI as zero, a prorated wage below the threshold can still retain zero.
- Existing `payroll-lop-recalculation.test.js` uses a salary fixture with null PF/ESI overrides; it does not exercise the normal persisted values created by `setEmployeeSalary`.

**Evidence:** `backend/modules/payroll/payroll.service.js::setEmployeeSalary/processRun/updatePayslip/_calcPF/_calcESI`, `frontend/src/pages/payroll/SalarySetupPage.jsx`, `backend/test/payroll-lop-recalculation.test.js`.

### AUD-PAY-003 — A salary change effective part-way through a month is applied to the entire payroll month
**Severity: P1 — the run can overpay or underpay an employee when a salary revision starts mid-period.**

- `setEmployeeSalary` accepts an arbitrary effective date and closes the previous salary row at the new row's effective date.
- `processRun` fetches all salary rows overlapping the payroll month, orders by `effective_from desc`, and takes only one row. It then applies that selected row's monthly components to all eligible working days in the month.
- The payroll calculation prorates only for joining date and LOP; it does not split the month into the previous-salary and revised-salary date segments or prorate each segment separately.
- A revision effective on (for example) the 15th is therefore applied as if it were effective from the first day of the month.

**Evidence:** `backend/modules/payroll/payroll.service.js::processRun/setEmployeeSalary`, `backend/prisma/schema.prisma::employee_salaries.effective_from/effective_to`, `frontend/src/pages/payroll/SalarySetupPage.jsx`.

### AUD-PAY-004 — Payroll working-day calculation ignores date-specific employee shift overrides
**Severity: P2 — a shift swap can change the employee's effective workday/week-off pattern without changing the payroll denominator or scheduled hours.**

- Attendance's effective-shift resolver and shift-swap workflow use `employee_shift_overrides` for date-specific shifts.
- `processRun` loads only `employee_shifts` base assignments and derives working dates, weekly offs and scheduled hours from those base rows. It never reads `employee_shift_overrides`.
- The resulting payroll working-day count and overtime hourly rate can therefore disagree with the employee's actual date-specific shift after an approved swap. In particular, an override that changes a week-off can make payroll count a different number of scheduled working days.

**Evidence:** `backend/modules/payroll/payroll.service.js::processRun`, `backend/modules/attendance/attendance.service.js::getEffectiveShift`, `backend/modules/attendance/shiftSwap.service.js`, `backend/prisma/schema.prisma::employee_shift_overrides`.

### AUD-PAY-005 — Tenant-domain Payroll UI cannot complete the Payroll lifecycle or assign salaries
**Severity: P1 — tenant HR users lack supported UI access to essential payroll setup, review, lock, publish and reporting actions.**

- In the tenant-domain route tree, `/payroll` mounts only legacy `HRPayroll`. That page can create/process a run and display up to 200 payslips, but exposes no salary structure/employee salary setup, detailed payslip review/edit, lock, publish, retry-delivery or report actions.
- `SalarySetupPage`, `PayrollRunPage` and `PayrollReportsPage` are registered only in the platform-root route tree. No tenant-domain route mounts them.
- The backend APIs exist, but the ordinary tenant HR application does not expose the complete operational workflow through its route tree. This is a UI availability gap, not a claim that the backend endpoints are absent.

**Evidence:** `frontend/src/App.jsx` tenant-domain and platform-root route branches, `frontend/src/pages/hr/HRPayroll.jsx`, `frontend/src/pages/payroll/SalarySetupPage.jsx`, `frontend/src/pages/payroll/PayrollRunPage.jsx`, `frontend/src/pages/payroll/PayrollReportsPage.jsx`.

### AUD-PAY-006 — Payslip search is applied after pagination and the run UI cannot load more than 200 records
**Severity: P2 — employees beyond the first 200 payslips are invisible in the run review UI, and search can miss matches on later pages.**

- `listPayslips` caps the requested limit at 200 and fetches a single cursor page. It applies the `search` filter in memory after the database `take`, so matching employees outside the fetched page are not returned by a search request.
- `PayrollRunPage` requests `limit: 500`, but the service silently caps this to 200. The page does not use the returned cursor/hasMore fields or expose a next-page control.
- The tenant legacy `HRPayroll` page also requests only 200 records and has no pagination.
- For tenants with more than 200 payslips, review/reporting UI can omit records and totals calculated from the loaded page can be incomplete.

**Evidence:** `backend/modules/payroll/payroll.service.js::listPayslips`, `frontend/src/pages/payroll/PayrollRunPage.jsx`, `frontend/src/pages/hr/HRPayroll.jsx`.

### AUD-PAY-007 — Payroll financial mutations have no consistent durable audit trail and publication does not record its actor
**Severity: P2 — salary, bonus, payslip and publication changes cannot be reconstructed reliably by actor from the Payroll audit surface.**

- The Payroll service does not write `audit_logs` for salary structure create/update/delete, employee salary assignment/revision, payslip edits, bonus add/remove, payroll processing, locking, publication or deletion.
- `payroll_runs` stores `processed_by` and `locked_by`, but has no `published_by` field. The publication controller does not pass `req.user.id` to `publishRun`, and the service records no actor in the publication delivery ledger.
- `payroll_bonuses` has `created_by`, but no corresponding decision/removal audit history. `employee_salaries` has no actor/change reason fields.
- The Payroll blueprint explicitly calls for audit logging at salary assignment and payroll lock. Existing tests verify transaction/state and delivery controls, not actor-attributed audit events for these financial mutations.

**Evidence:** `backend/modules/payroll/payroll.service.js`, `backend/modules/payroll/payroll.controller.js::processRun/lockRun/publishRun/setEmployeeSalary/addBonus/removeBonus/updatePayslip`, `backend/prisma/schema.prisma::payroll_runs/employee_salaries/payroll_bonuses/payroll_publication_deliveries`, `HRMS_Blueprint/15_PAYROLL_FLOWS.md`.

### AUD-PAY-008 — Payroll engine does not calculate or populate several statutory deductions defined in the Payroll blueprint
**Severity: P1 — payslips can omit statutory components or use manually entered flat values instead of configured statutory rules.**

- `processRun` sets `lwf_employee` and `lwf_employer` to zero for every payslip.
- Professional Tax and TDS are copied from fixed `employee_salaries.pt_monthly` and `tds_monthly` values. The Payroll calculation path does not look up state PT slabs or employee tax declarations to calculate the period amount.
- The Payroll blueprint describes PT state-slab lookup, TDS based on declarations and LWF based on state rules as calculation inputs. Those calculation sources are not consumed by `processRun`.
- Compliance reports may summarize amounts already present on payslips, but that does not itself calculate the underlying statutory deductions.

**Evidence:** `backend/modules/payroll/payroll.service.js::processRun/setEmployeeSalary`, `backend/prisma/schema.prisma::payslips/employee_salaries`, `HRMS_Blueprint/15_PAYROLL_FLOWS.md` Step 4.2.

### AUD-PAY-009 — Payroll bank-transfer report does not validate missing bank details or generate a bank-specific transfer file
**Severity: P2 — the report can silently contain blank bank destinations and the documented bank-file workflow is not available.**

- `bankTransferReport` selects only primary, non-deleted bank accounts and returns the decrypted account number; it does not check that every payable employee has a primary account or return a blocker list.
- The tenant/platform report UI displays blank values when an employee has no bank account. No backend route/service for bank-specific file generation, file storage or download was found in the active Payroll routes.
- The Payroll blueprint requires missing-bank-detail blockers and describes bank-specific transfer file generation. The current endpoint is a report, not a validated bank-file generation workflow.
- The route does require the separate sensitive employee-data permission and the controller sets private no-store headers; those controls are retained as positive safeguards.

**Evidence:** `backend/modules/payroll/payroll.service.js::bankTransferReport`, `backend/modules/payroll/payroll.routes.js`, `backend/modules/payroll/payroll.controller.js::bankTransferReport`, `frontend/src/pages/payroll/PayrollReportsPage.jsx`, `HRMS_Blueprint/15_PAYROLL_FLOWS.md` Section 7.

## 3. Verification notes and remaining audit passes

- Existing tests inspected include payroll LOP recalculation, processing compare-and-set, serializable retry and publication delivery integration. They provide useful coverage for transaction/state and email-delivery controls, but the LOP fixture uses null PF/ESI overrides and does not prove correct statutory contribution recalculation with persisted salary values.
- No tests were executed in this pass. Source observations are not a claim of runtime reproduction.
- No employee salary, payslip, bank account, tax, payroll run or payment data was accessed or modified. No application source, test, schema, migration, workflow or production infrastructure was changed.
- This is an in-progress source audit. Additional checks for payroll report authorization, salary setup response contracts, employee self-service payslip visibility and compliance integration remain before Payroll can be declared complete.

### AUD-PAY-010 — Payroll run detail and report navigation targets do not match the registered React routes
**Severity: P1 — the modern payroll run detail and period report pages cannot be opened at the URLs generated by their own navigation controls.**

- `PayrollDashboard` navigates to `/payroll/runs/:runId` for View Payslips and to `/payroll/reports/:month/:year` for reports. `PayrollRunPage` reads `runId` from `useParams()`; `PayrollReportsPage` instead uses internal month/year state and does not consume URL params.
- `App.jsx` registers the detail component only at static `/payroll/run` and the reports component only at static `/payroll/reports`; it does not register the parameterized paths used by navigation.
- Consequently, neither generated URL matches the registered route. Even if the detail component were opened at the static path, `runId` would be undefined. The report page's static route can be opened separately, but the dashboard's period-specific navigation URL is not registered.

**Evidence:** `frontend/src/App.jsx` platform-root payroll routes, `frontend/src/pages/payroll/PayrollDashboard.jsx` navigation actions, `frontend/src/pages/payroll/PayrollRunPage.jsx::useParams`, `frontend/src/pages/payroll/PayrollReportsPage.jsx::useParams`.

### AUD-PAY-011 — Tenant Payroll create-and-process action creates a draft but does not process the new run
**Severity: P2 — first-time processing requires an undocumented second click and the UI reports a completed mutation while the run remains draft.**

- In `HRPayroll.jsx`, when no run exists, the mutation assigns `selectedRun = (await api.post('/payroll/runs', ...)).data`. The create controller uses `sendSuccess`, whose response body wraps the run under `data`; therefore `selectedRun` is the response envelope, not the run object.
- The subsequent `selectedRun.status` check is undefined, so the mutation does not call `POST /payroll/runs/:runId/process` for the newly created run. It returns success and invalidates the query, leaving the run in draft state.
- The page labels this action “Create & Process Payroll”; a second click after the draft is loaded is needed to reach the processing branch.

**Evidence:** `frontend/src/pages/hr/HRPayroll.jsx::process mutation`, `backend/modules/payroll/payroll.controller.js::createRun`, `backend/shared/utils/response.js::sendSuccess`.

### AUD-PAY-012 — Bonus add/remove is allowed on processed runs but does not update existing payslips or run totals
**Severity: P2 — a bonus can be recorded or removed after processing while the payslip and net payout remain stale until a separate full reprocess.**

- `addBonus` and `removeBonus` both allow run status `processed` as well as `draft`.
- Bonus amounts are only incorporated into payslips when `processRun` builds its bonus map. The add/remove methods only insert/delete the `payroll_bonuses` row; they do not update the affected payslip's `other_earnings`, `net_salary` or the payroll run totals.
- The modern `PayrollRunPage` has no bonus add/remove UI and, for a processed run, exposes Lock rather than a reprocess action. A direct API mutation can therefore succeed while the payroll review screen continues to show the old amount and the run can subsequently be locked with stale payslip totals.

**Evidence:** `backend/modules/payroll/payroll.service.js::addBonus/removeBonus/processRun`, `backend/modules/payroll/payroll.routes.js::/runs/:runId/bonuses`, `frontend/src/pages/payroll/PayrollRunPage.jsx`.

### AUD-PAY-013 — Bonus taxable flag is ignored when calculating payslips
**Severity: P2 — taxable and non-taxable bonus amounts are treated identically and the bonus does not feed the payroll TDS calculation.**

- `payroll_bonuses` persists a `taxable` Boolean, and `addBonus` accepts/persists it.
- `processRun` loads only bonus id, employee id and amount; it does not select or branch on `taxable`. All bonus amounts are added to `other_earnings` identically.
- TDS is copied from the employee's fixed `tds_monthly` salary value and is not recalculated based on taxable bonus income or the employee's tax declaration. The stored taxable flag therefore has no effect on the payslip calculation.

**Evidence:** `backend/prisma/schema.prisma::payroll_bonuses.taxable`, `backend/modules/payroll/payroll.service.js::addBonus/processRun`, `backend/modules/payroll/payroll.service.js::setEmployeeSalary`, `HRMS_Blueprint/15_PAYROLL_FLOWS.md` Bonus & Incentive Processing.

### AUD-PAY-014 — Payroll review UI is read-only and does not expose the payslip correction/bonus workflows described in the blueprint
**Severity: P2 — HR cannot correct LOP/earnings/deductions or manage bonuses through the active payroll review page.**

- Backend routes expose payslip update and bonus add/remove operations for draft/processed runs.
- `PayrollRunPage` loads payslips and opens a read-only modal; it does not render editable LOP, earnings, deductions, arrears or bonus controls, nor does it call `updatePayslip`, `addBonus` or `removeBonus`.
- The tenant-domain `HRPayroll` page is also read-only after processing and does not expose those mutations. The Payroll blueprint explicitly describes individual payslip edits, bonus/incentive entry and recalculation before lock.
- Therefore the backend capabilities cannot be completed through the currently mounted payroll review UI, even if the route mismatch in AUD-PAY-010 is addressed.

**Evidence:** `backend/modules/payroll/payroll.routes.js::PUT /runs/:runId/payslips/:empId/POST|DELETE /runs/:runId/bonuses`, `frontend/src/pages/payroll/PayrollRunPage.jsx`, `frontend/src/pages/hr/HRPayroll.jsx`, `HRMS_Blueprint/15_PAYROLL_FLOWS.md` Step 4.3.

### AUD-PAY-015 — ESS “YTD TDS paid” sums the latest 24 payslips instead of the current financial year
**Severity: P2 — the employee-facing year-to-date tax figure can include prior financial years and is not a valid YTD total.**

- `GET /payroll/my-payslips` returns the latest 24 published payslips without a financial-year filter.
- `ESSPayslips` computes `ytdTDS` by summing `tds` across the entire returned array, while displaying the result as “YTD TDS paid”. It does not filter payslips to the current financial year (or use a dedicated financial-year summary endpoint).
- For employees with more than one year of payslip history, the displayed amount can include up to 24 months of TDS rather than only the current FY-to-date amount.

**Evidence:** `backend/modules/payroll/payroll.routes.js::GET /my-payslips`, `frontend/src/pages/ess/ESSPages.jsx::ESSPayslips`.

### AUD-PAY-016 — Payroll report page supports browser print only, not the documented PDF/Excel/CSV export formats
**Severity: P3 — HR cannot generate reusable structured payroll report files from the Reports page.**

- `PayrollReportsPage` exposes Generate Report and a `window.print()` action only. No CSV, XLSX or PDF export handler or report-file endpoint is present in the Payroll route/controller/service path.
- The Payroll blueprint specifies PDF/Excel/CSV report generation. The separate ESS CSV download is a limited employee payslip export and does not provide these HR report formats.

**Evidence:** `frontend/src/pages/payroll/PayrollReportsPage.jsx`, `backend/modules/payroll/payroll.routes.js`, `backend/modules/payroll/payroll.controller.js`, `backend/modules/payroll/payroll.service.js`, `HRMS_Blueprint/15_PAYROLL_FLOWS.md` Section 8.

### AUD-PAY-017 — Soft-deleted employees' payslips are included in publication but excluded from review/reports and run deletion
**Severity: P2 — payroll records for employees deleted after processing become inconsistently visible and can block deletion of an otherwise deletable run.**

- `publishRun` deliberately selects payslips for employees in the company without filtering `employee.deleted_at`; the publication integration test explicitly asserts that payslips for employees soft-deleted after processing still receive delivery-ledger rows.
- In contrast, `listPayslips`, `getPayslip`, `monthlyReport` and `bankTransferReport` filter employees to `deleted_at: null`, so those same payslips disappear from HR review and financial reports after employee soft deletion.
- `deleteRun` also selects/deletes only payslips whose employee is not soft-deleted. Because the payslip-to-run relation uses `onDelete: Restrict`, an otherwise deletable draft/processed run with a retained soft-deleted employee payslip can fail when the run delete is attempted.
- The module therefore has no consistent policy for whether processed payroll records remain visible/retained after an employee is soft-deleted.

**Evidence:** `backend/modules/payroll/payroll.service.js::publishRun/listPayslips/getPayslip/monthlyReport/bankTransferReport/deleteRun`, `backend/prisma/schema.prisma::payslips.payroll_run`, `backend/test/payroll-publication-delivery.integration.test.js` subtest for soft-deleted employees.

## 4. Cross-reference and non-duplication notes

- **GAP-0138:** AUD-PAY-002 is recorded as a residual, not a duplicate of the existing manual-LOP recalculation correction. The service does recalculate PF/ESI when salary override fields are null; the residual is that normal Salary Setup persists non-null full-month values and the calculation helper then returns those values unchanged after proration. The existing LOP unit fixture uses null statutory overrides.
- **GAP-0189:** AUD-PAY-003 is distinct from the verified joining-date proration rule. Joining-date proration is present; mid-month salary revision proration across two effective salary rows is not.
- **GAP-0015:** AUD-PAY-005 does not dispute that the legacy tenant Payroll page calls the mounted Payroll APIs. It records that the tenant route tree exposes only a limited legacy page and does not mount the full salary setup/review/lock/publish/report workflow.
- **GAP-0196 / GAP-0198:** AUD-PAY-008 is about the payroll calculation inputs and zero/fixed deduction values, not the separate sensitive-report route guards or the LWF draft-run filing-state check.
- **GAP-0200:** AUD-PAY-015 is a YTD calculation defect in the ESS payslip summary, not an identity-binding or response-envelope defect.

## 5. Current Payroll source-analysis checkpoint — 2026-12-31

- **Findings recorded so far:** 19 distinct source-confirmed findings — P1: 7, P2: 11, P3: 1. (The exact finding list is AUD-PAY-001 through AUD-PAY-019.) One separate Form 16 output candidate (AUD-PAY-CAND-001) is retained for regulatory/product-scope confirmation and is not included in the confirmed count.
- **Audit status:** still in progress. Additional Payroll/compliance integration and self-service checks remain before the module can be declared complete.
- **Verification boundary:** no tests were run manually by this analysis pass. On earlier documentation-only checkpoint `136985016d2b34a8b5fd7443b1f352b75ab082a4`, Frontend Build passed and Tenant Migration PostgreSQL Integration passed. Backend Tests completed with 1,143 passed / 2 failed / 1 skipped; both failures were outside Payroll: (1) `central-rls-policy-upgrade.integration.test.js` reports RLS disabled on `tenant_migration_job_state`; (2) `migration-manifests.test.js` expected 20 Central migrations but found 22. The Payroll publication delivery integration test passed in that run. No workflow run was returned for the latest documentation-only head `81d9a28dcac972c9f188a63d858300e54143499e`; do not describe this as exact-latest-head CI.
- **Code/data boundary:** no Payroll application source, tests, schema, migrations, workflows, employee salary, payslip, bank, tax or payroll-run data was changed or accessed. No production infrastructure or live tenant action was performed.

### AUD-PAY-018 — ESS payslip list/detail queries filter on a non-existent `payslips.deleted_at` Prisma field
**Severity: P1 — both authenticated Employee self-service payslip endpoints are expected to fail Prisma query validation and return HTTP 500.**

- `GET /my-payslips` and `GET /my-payslips/:month/:year` both include a top-level `deleted_at: null` predicate in `req.db.payslips.findMany/findFirst`.
- The current `payslips` model in `backend/prisma/schema.prisma` has no `deleted_at` field; its declared fields end with `created_at` and `updated_at`. The related `employees` relation does have a `deleted_at` predicate, but that does not make the top-level payslip predicate valid.
- Both route handlers catch all errors and return a generic HTTP 500. The ESS Payslips page calls the list endpoint, so it cannot load published payslips through this path when using the generated Prisma client matching the checked-in schema.
- Existing `payroll-bank-transfer.test.js` checks that the helper binds the authenticated Employee/company and that the serializer omits internal fields, but does not execute these Prisma queries against the generated schema. This is a residual runtime-contract gap despite the existing GAP-0200 source disposition.

**Evidence:** `backend/modules/payroll/payroll.routes.js::GET /my-payslips and GET /my-payslips/:month/:year`, `backend/prisma/schema.prisma::model payslips`, `frontend/src/pages/ess/ESSPages.jsx::ESSPayslips`, `backend/test/payroll-bank-transfer.test.js`.


### AUD-PAY-CAND-001 — “Form 16” generation currently returns a payroll-summary CSV rather than a statutory certificate package
**Status: Candidate only — not included in the 19 source-confirmed finding count.**

- The backend `generateForm16` aggregates payslips into employee-level gross/basic/HRA/PF/TDS/PT/net totals and returns a JSON list. It does not generate a statutory Form 16 document or separate Part A/Part B content, and it does not include employer TAN, deductor/certificate metadata, quarter-wise challan/deposit particulars or certificate identifiers.
- The TDS UI converts this response into a generic CSV with columns Code, Name, PAN, Gross Salary, Basic, HRA, PF, PT, TDS and Net Salary, then labels the download “Form 16 data”. It is not a generated Form 16 certificate.
- The service includes payslips from payroll runs with status `locked` or `published`, but no source path was found that joins the output to quarter-wise TDS deposit/challan evidence. This may be an intentional preliminary data export rather than a statutory certificate generator; the required compliance output and filing integration need confirmation before elevating this candidate to a confirmed finding.

**Evidence:** `backend/modules/compliance/compliance.service.js::generateForm16`, `backend/modules/compliance/compliance.routes.js::POST /tds/form16`, `frontend/src/pages/compliance/TDSPage.jsx::form16Mutation`, `backend/prisma/schema.prisma::model compliance_filings`.



### AUD-PAY-019 — Scheduling a future salary revision makes the current salary disappear from ESS and appear prematurely in HR salary setup
**Severity: P2 — current compensation can be shown as blank to the employee and the not-yet-effective revision can be shown as current to HR.**

- The Salary Setup UI accepts an editable `effectiveFrom` date and submits it without restricting future dates.
- When an employee already has an open-ended salary row, `setEmployeeSalary` closes that row by setting `effective_to` to the new `effectiveFrom` date, then creates the new salary row with `effective_to: null`. This is valid interval history for a future revision, but the read paths do not consistently resolve the row effective on today's date.
- `getEmployeeSalary` defines `current` only as the latest row with `effective_to: null`; it does not require `effective_from <= now`. As soon as a future revision is saved, HR Salary Setup treats that future row as the current salary and uses it to populate the current salary-dependent fields.
- Conversely, `GET /payroll/my-salary` requires both `effective_from <= now` and `effective_to: null`. Because the previous row has already been closed at the future date and the new row has not started, this query returns no salary and the ESS Annual CTC card becomes blank until the future effective date.
- This is distinct from AUD-PAY-003: that finding concerns how payroll calculates a month spanning a mid-month revision; this finding concerns the current-salary read contract immediately after scheduling a future revision.

**Evidence:** `backend/modules/payroll/payroll.service.js::setEmployeeSalary/getEmployeeSalary`, `backend/modules/payroll/payroll.routes.js::GET /my-salary`, `frontend/src/pages/payroll/SalarySetupPage.jsx::effectiveFrom/submitSalary`, `frontend/src/pages/ess/ESSPages.jsx::ESSPayslips`.


### Additional Payroll audit checkpoint — 2026-12-31

- Added AUD-PAY-019 after tracing future-dated salary assignment through the Salary Setup UI, `setEmployeeSalary`, `getEmployeeSalary`, and ESS `GET /my-salary`. This is separate from the mid-month payroll proration finding AUD-PAY-003.
- Added AUD-PAY-CAND-001 as an unconfirmed Form 16 output-scope candidate; it is explicitly excluded from the confirmed finding count pending regulatory/product-scope confirmation.
- Rechecked Compliance PF/ESI/PT/TDS/LWF summaries, filing routes, UAN missing-list route, Form 16 export, Payroll route guards, salary history/current-salary reads, and ESS payslip integration. Existing findings AUD-PAY-008, AUD-PAY-009, AUD-PAY-015 and AUD-PAY-018 remain distinct; no duplicate confirmed finding was added for the ECR missing-UAN path because the PF screen separately displays the missing-UAN count and offers a missing-UAN workflow.
- Latest docs-only commit: `81d9a28dcac972c9f188a63d858300e54143499e`. A workflow-run lookup for this exact commit returned no runs. No tests were executed manually, and no application/test/schema/migration/workflow or production resources were changed.


## 6. Payroll source-analysis completion checkpoint — 2026-12-31

- **Source-analysis status:** complete for Payroll run lifecycle, salary structures and effective-dated assignments, payroll calculation inputs, attendance/leave/shift consumption, bonus and leave-encashment linkage, payslip review/edit/lock/publication, delivery retries, HR reports, ESS salary/payslip routes, Compliance PF/ESI/PT/TDS/LWF summaries and filing routes, and the inspected Full & Final boundary.
- **Confirmed findings:** 19 distinct source-confirmed findings — P1: 7, P2: 11, P3: 1; IDs AUD-PAY-001 through AUD-PAY-019. AUD-PAY-CAND-001 (Form 16 statutory-certificate scope) remains a candidate only and is excluded from the confirmed count pending product/regulatory scope confirmation. No additional distinct finding was confirmed in the final cross-module pass; existing findings were not duplicated.
- **Final cross-module checks:** traced Payroll attendance/approved-leave/overtime consumption; approved leave encashments into payslip processing; Full & Final settlement as a separate approved/payment-recorded exit settlement rather than a payroll-run payslip input; compliance summaries back to locked/published payroll runs; and ESS self-service identity, publication visibility and salary effective-date reads. Existing company ownership checks, sensitive-report permission gates, no-store headers, serialized payroll state transitions and publication-delivery claim/lease controls were retained as positive controls.
- **Exact-head CI evidence:** on commit `350c386de24511f2c217e21a2009cd5f9636834d`, Frontend Build passed and Tenant Migration PostgreSQL Integration passed. Backend Tests failed with **1,143 passed, 2 failed, 1 skipped**. The two failures were `central-rls-policy-upgrade.integration.test.js` (RLS not enabled for `tenant_migration_job_state` in the Central KYC upgrade fixture) and `migration-manifests.test.js` (expected 20 Central manifest entries, actual 22). These are not Payroll test failures; the workflow did not provide a clean all-green backend certification. See https://github.com/Krinki-dev/HRMS/actions/runs/52932511238.
- **Verification boundary:** source-analysis completion only. The audit did not manually execute tests or connect to customer/production databases. Existing CI results were inspected. No application source, test, schema, migration, workflow, employee salary, payslip, bank, tax, payroll-run, or production infrastructure was modified.
- **Release status:** Payroll source-analysis is complete, but this is not a release approval. The two exact-head Backend CI failures and any separate statutory Form 16 scope decision remain outside the source-audit completion claim.
- **Next module:** proceed to the next module only after the owner confirms the next audit scope; do not start remediation as part of this analysis-only pass.
