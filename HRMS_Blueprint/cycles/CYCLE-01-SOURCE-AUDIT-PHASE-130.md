# Cycle 01 — Source Audit Phase 130: Reports, employee file visibility, audit logs and notifications

Date: 2026-12-01 (Asia/Kolkata)
Branch: architecture/postgres-tenant-isolation
Mode: Static route, controller, service, server-mount and test-inventory review
Protected main: untouched
Application source/tests/schema/SQL: unchanged

## Scope

Continue the sensitive-response review outside Employees/Payroll/KYC. Inspect mounted report and export routes, employee photo/document file access, audit-log list/detail/export, and notification response/delivery boundaries. Reuse canonical GAP IDs; do not create duplicates for the same root cause.

## Evidence inspected

| Artifact | SHA | Review |
|---|---|---|
| backend/server.js | 681496f2a86b4ca6ed7d17eb5c91ecae6a63b06c | Static uploads mount and mounted module paths |
| backend/modules/reports/reports.routes.js | 4cc0ec5173eb7fb35a030cdcddda7f063030ed47 | Mounted report route permission |
| backend/modules/reports/reports.controller.js | 972228fd71f362761cb08b2182a4067a54e41f67 | Attendance and payroll summary projections |
| backend/modules/employees/employees.routes.js | e778d21fa4b368fa3dd387b27e19b56c13c166c6 | Photo/document route guards and Multer storage |
| backend/modules/employees/employees.controller.js | 9177cfaf8439dca730fb299a575f8863cfefc7de | Photo/document response delegation and CSV export |
| backend/modules/employees/employees.service.js | 1ba30c3b9e438998a74c0865f9dabe31b6412fad | Document ownership and stored file metadata |
| backend/modules/audit/audit.routes.js | 86000c349edfafd70776a060508e60da30e35d07 | Audit list/count/detail/export filters and response fields |
| backend/modules/notifications/notifications.routes.js | ef0555fd5e9f7702777276e04411d5858a6ab9d0 | Notification settings and test-send endpoints |
| backend/modules/notifications/notifications.service.js | 4231cfd50440492e3af451d3759bbcb5bde20378 | Notification storage, audience filtering and WebSocket identity |
| backend/modules/notifications/notification.routes.js | 67c42ce109d88ac8286a73808ce7d1a186dddd37 | Alternate notification-config route mount |
| HRMS_Blueprint/37_MASTER_GAP_AND_RISK_REGISTER.md | 08ba97e1ed73a60aef51d7338370c32fe53131e1 | Canonical GAP cross-reference |

## Findings and dispositions

### Reports — existing GAP-0086 / GAP-0046; no duplicate

- Mounted Reports routes require authentication, Reports module entitlement and `reports.view`.
- Monthly attendance summary resolves authenticated companyId and filters attendance by company_id; employee details are included in the response. The independent employee/company relational-integrity concern remains GAP-0046.
- Payroll summary resolves the payroll run by company_id, but then fetches payslips using payroll_run_id only. Included employee rows are not independently constrained to the authenticated company. This is the same report-child reader defect already recorded under GAP-0086; no duplicate assigned.
- The mounted Reports module inspected here exposes JSON attendance/payroll summaries only. No PDF/CSV download route was found in these two route/controller files. Do not infer that a documented/exported feature is wired merely because a blueprint describes it.

### Employee photos and documents — existing GAP-0037 / GAP-0136 / GAP-0137

- Employee photo upload writes files to `backend/uploads/employees`; the standard server mounts the entire `backend/uploads` directory through `express.static` before API tenant middleware. This static path has no authentication or company/document ownership check. This is the existing public-photo exposure **GAP-0037 P1**, not a new finding. Product owner must decide whether employee photos are intentionally public avatars; absent explicit consent and documented policy, private authenticated delivery is the safer default.
- The photo route itself requires employee edit permission and validates image MIME labels and a 5 MB size limit. That protects upload initiation, not subsequent reads through the public static mount. MIME values are client-supplied metadata; content-signature validation was not established in this review.
- Employee document list requires only employees.view and returns raw document rows including document_number and file_url. This remains **GAP-0136 P1**. Document creation permits caller-supplied isVerified, remaining **GAP-0137 P2**.
- Document metadata is created from a caller-provided fileUrl; no mounted private document-upload/download handler or short-lived signed-download flow was found in the inspected Employees route set. Do not claim a server-side private file object was directly downloadable without evidence. Require authenticated download authorization and avoid returning raw private object locations.
- Employee photo and document services validate the parent employee against companyId in their inspected reads/writes; this positive service-layer ownership check does not make the static photo directory private or resolve sensitive-field permissions.

### Audit log list, detail and export — existing GAP-0108 / GAP-0097 / GAP-0009

- Audit module is mounted through safeUse at `/api/v1/audit-logs`; the list endpoint requires authentication and settings.view.
- **Scope expansion of GAP-0108:** audit list count and row queries omit company_id entirely, despite deriving req.user.companyId. Non-sensitive users have view_sensitive actions excluded, but ordinary action rows can be read across companies within the same tenant database. Audit detail correctly filters by id + company_id; export correctly filters by company_id. This is the same missing company predicate root cause as the existing dashboard activity reader under GAP-0108; no new ID assigned. Add company_id to both count and list predicates and test two companies for list, count, cursor pagination and search filters.
- Audit export is capped at 5,000 rows and company-scoped. Its CSV helper quotes values and doubles quotes but does not neutralize spreadsheet formula prefixes. This is the existing CSV formula-injection root cause under **GAP-0097**; add audit export fields and attacker-controlled audit metadata to the acceptance matrix rather than creating a duplicate.
- Sensitive audit values are redacted for users outside the hard-coded ADMIN_ROLES role-name allowlist; list/detail/export use role-name checks rather than a dedicated sensitive-audit permission. Keep policy alignment under the broad RBAC review **GAP-0009**; do not infer that every listed role should or should not have sensitive access without an explicit product policy.

### Notifications — positive controls and scope limits

- Notification settings GET/PUT and test-send endpoints are mounted under configuration prefixes and use settings.view/edit. Stored SMTP/SMS/WhatsApp secrets are encrypted; GET returns presence booleans rather than plaintext secret values. Configuration reads/writes resolve by authenticated companyId.
- WebSocket registration requires verified user, tenant and company identity; user and company pushes fail closed when tenant/company context is missing and match the full tenant/company tuple before delivery. This is a positive cross-workspace control. Existing GAP-0098 concerns process-local ticket availability across replicas, not a cross-tenant notification broadcast.
- The notifications controller and the list/mark-read/send service functions exist in the repository, but the inspected standard server mounts do not mount a corresponding feed controller/router; the mounted notification routes are configuration/test-send routes. Treat the feed methods as dormant/unwired until a live mount is identified, not as confirmed exposed endpoints. In the dormant markRead helper, notification ID is not company/audience-validated; if it is ever mounted, require an announcement lookup bound to company and recipient audience before upserting a read marker.
- Test-email and test-SMS endpoints accept a recipient supplied by the settings editor. This is an intentional administrative test-send surface in the inspected route contract; enforce operational rate limits and recipient policy separately, but no unauthorized send path was established in this static review.

## Canonical GAP dispositions

- **No new GAP IDs.**
- Revalidated / scope-expanded:
  - **GAP-0108 P1:** add the mounted audit-log list/count reader as another company-scope omission alongside Dashboard activity.
  - **GAP-0086 P2:** Reports payroll-summary child payslips remain filtered by payroll_run_id only.
  - **GAP-0037 P1:** employee photo files remain served from unauthenticated public /uploads static path.
  - **GAP-0136 P1 / GAP-0137 P2:** employee document sensitive metadata and caller-asserted verification remain.
  - **GAP-0096 P1:** employee CSV export permission remains employees.view rather than employees.export.
  - **GAP-0097 P2:** audit CSV export also uses quoting without formula neutralization; same canonical CSV injection root cause.
  - **GAP-0009:** sensitive audit value visibility still relies on role-name allowlist rather than a separately explicit sensitive-audit permission policy.
  - **GAP-0098:** WebSocket cross-replica ticket availability remains an availability concern; tenant/company tuple delivery check is a positive control.
- No PDF/CSV report download route was found in the mounted Reports controller/routes inspected. This is a static inventory result, not proof that no other export implementation exists elsewhere in the repository.

## Test and execution limits

- No tests were executed. No authenticated HTTP requests, browser session, server boot, database/catalog query, SQL/migration, object-store operation, deployment, payment/provider operation or customer-data operation was performed.
- Static source, server mount, service and test-inventory review only. No application source, tests, Prisma schema or SQL changed; documentation-only audit; copyAllowed=false; protected main untouched.
- No module sign-off is granted. Runtime proof of audit company isolation, photo access policy, private document delivery, CSV spreadsheet behavior and notification behavior remains outstanding.

## Next recommended audit

Continue Phase 131 with remaining file ingress/egress and generated artifacts: Expenses receipt upload/download, Assets attachments, recruitment/application documents, training certificates, backup/export artifacts and any shared storage middleware. Trace every upload to its read path, authorization, company binding, content validation, retention and deletion lifecycle. Reuse GAP-0028, GAP-0035, GAP-0037, GAP-0076, GAP-0086, GAP-0097, GAP-0108 and GAP-0136 where the root cause matches.
