# Cycle 01 — Source Audit Phase 134: Logging, audit payloads and provider error handling

Date: 2026-12-01 (Asia/Kolkata)
Branch: architecture/postgres-tenant-isolation
Mode: Static logger, audit helper, service and provider-error path review
Protected main: untouched
Application source/tests/schema/SQL: unchanged

## Scope

Review logger serialization/redaction, file-log retention, active audit writers, legacy generic audit middleware, employee PII log statements, notification/email provider error paths and SMTP transport configuration. Separate active call sites from dormant helpers.

## Evidence inspected

| Artifact | SHA | Review |
|---|---|---|
| backend/shared/utils/logger.js | a248c0c057aba2bce1fe049af2624d88b937184e | Winston console/file formats, metadata and retention |
| backend/shared/utils/auditLog.js | 86f9501b7af115163cb3eecc4e6774d3a19a5da5 | Generic audit middleware request-body serialization |
| backend/modules/employees/employees.service.js | 1ba30c3b9e438998a74c0865f9dabe31b6412fad | Employee create/search logs and selective audit values |
| backend/shared/utils/emailService.js | e62ebc76d0c5a0669ede23f1afe93e22faccc2eb | Recipient logging and SMTP errors |
| backend/modules/notifications/event-notifier.service.js | 2384abc8eee86c055f8ea07fe1403d9ec4857827 | Email/SMS dispatch error metadata |
| backend/modules/notifications/notifications.routes.js | ef0555fd5e9f7702777276e04411d5858a6ab9d0 | SMTP test handler TLS configuration |
| Prior audit evidence | See canonical GAP-0112 and earlier phase reports | Attendance audit metadata mismatch is carried forward; source file was not re-fetched in this phase |

## Findings and dispositions

### Application logs contain unmasked personal data — GAP-0147 P2

- Winston logger writes JSON file logs to `logs/error.log` and `logs/combined.log`; console metadata is JSON-stringified. No common field redaction, PII masking or secret scrubber is configured in the logger.
- Employee creation logs the employee's full first and last name at info level. Employee list search logs the raw search string at debug level; that string may be an email address or phone number. EmailService logs raw recipient email addresses and subjects on normal send/fallback paths. EventNotifier logs raw recipient email addresses and phone numbers when email/SMS dispatch fails.
- File rotation limits file sizes/counts, but that is not a PII minimization or access-control policy. This review did not inspect live filesystem permissions, log shipping, access roles, backups or actual retention in deployment.
- **GAP-0147 P2 added:** application logs persist or emit unmasked employee names, email addresses and phone numbers in routine and error paths, with no central redaction policy. Replace raw identifiers with masked values or stable opaque IDs; keep only the minimum correlation metadata; add secret/PII redaction at the logger boundary and review all structured metadata/error serialization.
- **Acceptance:** unit tests prove email/phone/PAN/Aadhaar/bank/account/token/password fields are masked or removed from console/file logs and nested error metadata; tests verify correlation IDs remain useful; inspect log file access/retention separately in deployment. Do not log request bodies or provider payloads wholesale.

### Legacy generic audit middleware — dormant, not an active finding

- `auditMiddleware(tableName)` wraps res.json and serializes the entire request body into audit_logs.changes. If mounted on sensitive write routes, it could persist passwords, bank/PII values, uploaded URLs or other request secrets.
- Repository call-site search found only the function definition/export in `auditLog.js`; no active route mount or caller was found in the inspected branch. Do not claim that raw request bodies are currently being written by this helper.
- Employee service's active `writeAuditLog` helper records selected fields (e.g. employee code/name, changed field names, photo path); its PII unmask audit records only the names of fields viewed, not the decrypted Aadhaar/PAN values. These are positive data-minimization controls.
- Required guard before future reuse: allowlisted audit-field projection and explicit secret/PII exclusion; never persist req.body wholesale. Existing **GAP-0112** remains an Attendance audit schema mismatch, not a generic raw-body logging finding.

### Provider error handling and SMTP transport — existing GAP-0128 / GAP-0129

- EmailService and EventNotifier log recipient addresses and error messages; this is part of GAP-0147's PII logging scope. Provider error strings should be sanitized before logging because upstream response bodies may include identifiers or request metadata.
- Revalidated **GAP-0128 P1**: shared SMTP transport and test-email route both set `tls.rejectUnauthorized = false`, disabling certificate-chain/hostname verification.
- Revalidated **GAP-0129 P2**: transporter cache key omits password and secure/TLS mode; changing those settings does not invalidate the cached transporter.
- No SMTP connection, credential rotation, provider request or interception test was performed.

## Canonical GAP dispositions

- **GAP-0147 P2 added:** unmasked employee names, email addresses and phone numbers appear in routine and error logs; logger has no central PII/secret redaction.
- Revalidated **GAP-0128 P1 / GAP-0129 P2** SMTP certificate verification and transporter cache invalidation.
- Revalidated **GAP-0112 P2** Attendance audit writer's nonexistent metadata field remains a separate audit persistence defect.
- Revalidated **GAP-0146 P2** email HTML interpolation; no common escaping helper was found in the shared email template path.
- Legacy generic audit middleware is dormant in the inspected branch; no new finding assigned for its potential raw-request-body persistence until an active mount exists.

## Test and execution limits

- No tests were executed. No log files were opened, no email/SMS/provider request was sent, no SMTP connection/rotation/interception was tested, no database query or audit-log data was accessed, and no deployment filesystem permission/retention check was performed.
- Static source and call-site review only. No application source, tests, Prisma schema or SQL changed; documentation-only audit; copyAllowed=false; protected main untouched.
- No module sign-off is granted. Runtime logger redaction, log-file access/retention, provider error payload contents and SMTP certificate validation remain unverified.

## Next recommended audit

Continue Phase 135 with the remaining inbound trust boundaries and user-controlled URL/HTML fields: webhook payload/error handling, import parsers, KYC upload temp-file lifecycle, user profile links, external URL consumers, redirects and provider callbacks. Reuse GAP-0028, GAP-0099, GAP-0112, GAP-0128, GAP-0129, GAP-0146 and GAP-0147 where the root cause matches.
