# Cycle 01 — Source Audit Phase 133: Employee exports, dashboard payloads and payroll/email delivery

Date: 2026-12-01 (Asia/Kolkata)
Branch: architecture/postgres-tenant-isolation
Mode: Static route, controller, service and email-template review
Protected main: untouched
Application source/tests/schema/SQL: unchanged

## Scope

Continue Phase 132 across remaining sensitive exports and communication paths: employee CSV export, dashboard payloads, notification/email templates, payroll publication emails and Form16 delivery/rendering. Reconcile data classification, permission tier, recipient selection, redaction, logging and company binding.

## Evidence inspected

| Artifact | SHA | Review |
|---|---|---|
| backend/modules/employees/employees.routes.js | e778d21fa4b368fa3dd387b27e19b56c13c166c6 | Employee CSV export route guard |
| backend/modules/employees/employees.controller.js | 9177cfaf8439dca730fb299a575f8863cfefc7de | CSV cell serializer and fields |
| backend/modules/dashboard/dashboard.routes.js | 051672ef1f1351cf51f0b45887437258b667612a | Dashboard stats and activity data |
| backend/modules/payroll/payroll.service.js | 33328b0977fd4959cbacc0435dc1ff9499f49600 | Payroll publish recipient query and email call |
| backend/shared/utils/emailService.js | e62ebc76d0c5a0669ede23f1afe93e22faccc2eb | HTML templates and payslip attachment contract |
| backend/modules/notifications/event-notifier.service.js | 2384abc8eee86c055f8ea07fe1403d9ec4857827 | Dynamic notification/email payloads |
| backend/modules/compliance/compliance.routes.js | ff820d673f9e210a63a3739290818328a0968220 | Form16 endpoint availability |
| backend/modules/compliance/compliance.controller.js | 5866217fe794424514e3570063e5bb8f2658ae5c | Form16 response serialization |
| backend/modules/compliance/compliance.service.js | 4e914e8fcdcbc2043c8bac2695f7ce7b22a7f52b | Form16 generation is JSON aggregation, not PDF delivery |

## Findings and dispositions

### Employee CSV export and Dashboard — existing GAP-0096 / GAP-0039 / GAP-0130 / GAP-0108

- Employee `GET /export.csv` still requires `employees.view`, not `employees.export`, and exports names, contact details, date of birth, joining date and organization fields. This remains **GAP-0096 P1**.
- CSV serializer quotes values and doubles embedded quotes but does not neutralize formula-leading values or leading control/whitespace variants. This remains **GAP-0039 P1** for the employee CSV path and overlaps the broader canonical CSV injection **GAP-0097 P2**; retain canonical records rather than creating another ID.
- Dashboard activity still fetches audit logs without company_id, already tracked under **GAP-0108**.
- Dashboard stats employee birthday lookup and pending leave count are also not constrained by company_id in the inspected queries. This remains within the Dashboard company-scope/permission review **GAP-0130**; do not duplicate the same missing company-predicate root. Acceptance must cover birthdays and pending leave counts with two companies, not only activity logs.

### Payroll publish email — GAP-0086 expansion and new GAP-0145

- `publishRun` first resolves payroll run by runId + companyId, then loads published payslips using `payroll_run_id` only and includes employee work/personal email. It does not independently filter linked employee.company_id.
- If a malformed/cross-company payslip relation exists, the publication process may select a foreign employee recipient and email the payslip publication notice to that employee. No cross-company relation or email delivery was created in this review. This is the same child-row company-integrity root already recorded under **GAP-0086 P2**; expand its acceptance scope to payroll publication recipient selection.
- The call to `emailService.sendPayslip` passes email, name, month, year and netSalary but does not pass `pdfBuffer`. The template says the payslip is attached, while the attachment array is empty unless pdfBuffer is supplied. No PDF generation or buffer creation appears in the inspected publishRun path.
- **GAP-0145 P2 added:** Payroll publication email claims a payslip PDF is attached but the active publishRun caller never supplies the optional pdfBuffer, so the email is sent without an attachment. Either generate/obtain the employee-specific PDF and pass it, or change the template to accurately state that the payslip is available in the portal. Add tests asserting attachment filename/content for the first case or accurate email body for the second.
- Repeated publish behavior remains **GAP-0139 P2** (publishRun stays locked and can resend emails); no duplicate notification gap created.

### Shared email templates — new GAP-0146

- Shared email template functions interpolate dynamic data directly into HTML strings without a common HTML-escaping helper. Examples include employee name and email in welcome mail, employee name in payslip/leave templates, rejection reason in leave updates, and employee name/reason in event-notifier expense and attendance messages.
- These fields originate from application/database/user-entered values. If markup is stored in a name or reason field, it is inserted into email HTML as markup rather than escaped text. This is a source-confirmed HTML-injection sink; no email was sent and no delivered exploit was established.
- **GAP-0146 P2 added:** User-controlled HR/profile/reason values are interpolated into outbound HTML email templates without contextual escaping. Introduce a single HTML-text/attribute escaping helper and apply it to all dynamic text/attribute values; validate URL schemes and attributes separately; do not HTML-escape trusted structural template markup. Add regression tests with angle brackets, quotes, ampersands and event-handler/URL payloads, asserting they render as inert text.

### Form16 and notification delivery

- Form16 remains a JSON aggregate endpoint, not a generated PDF or email attachment workflow in the inspected Compliance routes/controller/service. **GAP-0144 P1** remains the sensitive-output permission issue; PAN remains passed through as stored encrypted value rather than decrypted.
- Notification dispatch selects recipients from company-scoped employee/user records in the inspected employee-created/updated, expense and leave events. WebSocket delivery checks tenant/company identity (Phase 130 positive control). Dynamic HTML interpolation is separately captured by GAP-0146.
- Email service logs recipient and subject when SMTP is not configured, not message body or attachment bytes. No plaintext payroll or PAN values were found in those fallback log statements in the inspected path.

## Canonical GAP dispositions

- **GAP-0145 P2 added:** payroll publish email says PDF is attached but publishRun does not provide pdfBuffer; attachment list is empty.
- **GAP-0146 P2 added:** dynamic user-controlled values are inserted into shared email HTML templates without contextual escaping.
- **GAP-0086 P2 expanded:** payroll publication payslip recipient query is runId-only and lacks employee.company_id binding.
- Revalidated GAP-0139 (repeat publish/email behavior), GAP-0096 (employee CSV permission), GAP-0039 / GAP-0097 (CSV formula injection), GAP-0108 (audit activity company filter), GAP-0130 (Dashboard stats/activity company scope), and GAP-0144 (Form16 sensitive export permission).
- No Form16 PDF/email delivery path found in the inspected Compliance module.

## Test and execution limits

- No tests were executed. No CSV export, email, SMS, WebSocket, PDF generation, Form16 request, employee data access, database query, SQL/migration, deployment or customer-data operation was performed.
- Static source/route/service/template review only. No application source, tests, Prisma schema or SQL changed; documentation-only audit; copyAllowed=false; protected main untouched.
- No module sign-off is granted. Runtime proof of export authorization, two-company dashboard and payroll recipient isolation, email escaping and payslip attachment delivery remains outstanding.

## Next recommended audit

Continue Phase 134 with security-sensitive audit/logging and messaging sinks: logger payloads and exception paths, audit before/after values, email/SMS provider error responses, upload/URL logging, and user-controlled HTML/URL fields across the remaining modules. Reuse GAP-0108, GAP-0112, GAP-0136, GAP-0144, GAP-0145 and GAP-0146 where the root cause matches.


### Phase 133 supplemental revalidation — SMTP transport

- The shared email transport and the SMTP test-email handler both still set `tls.rejectUnauthorized = false`; **GAP-0128 P1** remains Open. The transporter cache key still omits password and secure/TLS mode, and configuration updates do not invalidate the cache; **GAP-0129 P2** remains Open. No SMTP connection or interception test was performed. See the Phase 134 evidence review for the current shared email transport source.
