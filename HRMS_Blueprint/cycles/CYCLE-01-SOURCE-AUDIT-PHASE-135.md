# Cycle 01 — Source Audit Phase 135: KYC uploads, GST public endpoints and inbound trust boundaries

Date: 2026-12-01 (Asia/Kolkata)
Branch: architecture/postgres-tenant-isolation
Mode: Static route, middleware-order, upload/parser, task-store and webhook review
Protected main: untouched
Application source/tests/schema/SQL: unchanged

## Scope

Review inbound trust boundaries and user-controlled inputs: Razorpay webhook signature/idempotency, GST automation endpoints and task lifecycle, Aadhaar KYC XML/ZIP upload authorization and temp-file cleanup, and parser resource limits.

## Evidence inspected

| Artifact | SHA | Review |
|---|---|---|
| backend/server.js | 681496f2a86b4ca6ed7d17eb5c91ecae6a63b06c | Global middleware and GST route mount |
| backend/modules/automation/gst/gst.routes.js | 859f6449fe0959ed7c602ad977bef183efacc2ff | Authentication, trigger/status/session routes |
| backend/modules/automation/gst/gst.service.js | ca8a215580a64cb28c4d81c48858a031c0db4538 | Central cache writes, task/session resource lifecycle |
| backend/modules/automation/kyc/kyc.routes.js | 9597a8b15c50ad807fbb6534b036690f4d7f3202 | Multer ordering, HR gate, temp-file cleanup |
| backend/modules/automation/kyc/kyc.worker.js | 26ae5280edba2de48cf520ff6c5832a842b8427b | XML parsing and browser worker resource behavior |
| backend/modules/platform/payment.controller.js | f54f35bfb8b973e8d3cadaa2d5470210613b2704 | Razorpay raw-body signature and durable event inbox |

## Findings and dispositions

### KYC XML/ZIP upload authorization and temp-file cleanup — GAP-0148 P1

- The KYC router applies authentication globally, but `POST /upload-xml` runs `upload.single('kycFile')` before the handler checks `HR.includes(req.user.role)`. Multer writes the uploaded file to disk before the role check. Any authenticated non-HR user can therefore cause a file to be written before receiving 403.
- The non-HR denial returns before the cleanup try/catch and does not unlink the file. Within the handler, early validation returns for ZIP without XML, ZIP decrypt failure and unsupported extension also return before unlink. The normal success path and thrown-error catch do attempt deletion.
- Multer limits compressed upload size to 20 MB and uses extension allowlist `.zip/.xml/.jpg/.jpeg/.png`; the handler only supports `.zip` and `.xml`. Image extensions pass the upload filter, are written to disk, then rejected by the handler without cleanup.
- The upload directory resolves to repository-root `uploads/kyc_temp`; the standard server static mount serves `backend/uploads`, not this path. This review did not establish that KYC temp files are publicly served. The confirmed risk is unauthorized disk write and retention/resource exhaustion, not public file disclosure.
- **GAP-0148 P1 added:** role authorization occurs after KYC file persistence, and denial/early-return branches leave uploaded files behind. Move HR authorization before Multer; restrict accepted extensions to XML/ZIP; place cleanup in a finally block that covers every outcome; add a bounded TTL cleanup job for orphaned files.

### KYC ZIP decompression resource limits — GAP-0149 P1

- ZIP handling instantiates AdmZip, enumerates entries and reads a selected entry fully into a Buffer. The only configured upload limit is 20 MB on the compressed archive. No maximum uncompressed XML entry size, aggregate expanded size, entry count, compression ratio or processing-time limit was found in the inspected handler.
- A small compressed archive can expand into a much larger in-memory buffer/string, potentially exhausting process memory or CPU. No ZIP bomb was constructed or processed in this review.
- **GAP-0149 P1 added:** KYC ZIP parser has no decompressed-size/entry-count/compression-ratio bounds. Enforce compressed and expanded size limits before reading, select only an expected XML entry, reject encrypted/unsupported archive structures safely, and use bounded parsing/worker isolation.

### GST automation routes are unauthenticated and task storage is unbounded — GAP-0150 P1

- `server.js` mounts the GST router directly at `/api/v1/gst`; global tenant middleware/session middleware does not authenticate the request. The GST router imports auth but never applies `router.use(auth)` or per-route auth/permission middleware.
- The route exposes cached GST lookup, automated scrape trigger, assisted CAPTCHA session start/submit/cancel and task-status endpoints without authentication or rate limiting. The automated trigger starts Playwright scraping in the background.
- The in-memory `taskStore` adds a UUID task for each trigger and retains completed/failed tasks; no TTL/eviction/delete path was found in the route file. Repeated unauthenticated triggers can consume browser/process resources and grow the Map without bound.
- Task status returns task logs/result to anyone who has the task UUID. GST registry data is generally public business information, so no confidential employee-data disclosure is claimed. However, lookup activity/result availability and resource abuse are not access-controlled.
- Trigger/assisted-submit pass `req.body.tenantId` to `saveGstData` metadata. If GST audit logging is enabled, that caller-controlled value is written to `gst_lookup_log.tenant_id`, allowing unauthenticated audit attribution spoofing. The central GST cache record itself is global and not tenant-owned.
- **GAP-0150 P1 added:** public GST automation endpoints lack authentication/rate limits and maintain an unbounded task store; task status has no caller ownership check. Define which cached lookup is intentionally public; require authentication/authorization for scraping and assisted sessions (or strict public rate/cost controls), derive tenant/user attribution only from verified identity, rate-limit by IP/tenant/GSTIN, and expire task records/results.

### Razorpay webhook — positive controls; existing ledger review continues

- Webhook requires configured secret, event ID and a valid HMAC signature over raw request bytes before parsing/processing. It stores a SHA-256 payload digest in the durable Central inbox and rejects reuse of the same event ID with a different payload.
- Existing event rows are checked for processed/in-progress states and duplicate insert races are handled via unique-conflict retry. Settlement is delegated to the same server-side payment/order verification paths; no client-side mock payment is accepted.
- This is a positive signature/idempotency control. Existing GAP-0110 billing attribution and payment-ledger acceptance work remain; no new webhook GAP assigned in this phase. No webhook was sent or replayed.

## Canonical GAP dispositions

- **GAP-0148 P1 added:** KYC role check happens after Multer writes to disk; non-HR authenticated uploads and early validation returns can leave temp files behind.
- **GAP-0149 P1 added:** KYC ZIP decompression lacks expanded-size/entry-count/compression-ratio limits.
- **GAP-0150 P1 added:** GST automation routes are mounted without authentication/rate limits; Playwright tasks are retained in an unbounded process-local Map; task status has no owner binding; audit tenant attribution can be caller-supplied when logging is enabled.
- Revalidated existing **GAP-0099** only as a related public-endpoint abuse pattern; its branch-link workflow remains a distinct issue and is not merged with GST.
- Razorpay webhook raw-body signature and event inbox controls are positive. Existing GAP-0110 remains a billing audit attribution issue.

## Test and execution limits

- No tests were executed. No KYC file was uploaded, no ZIP was parsed, no browser automation or GST lookup was triggered, no webhook/payment provider request was sent, and no DB/audit data was accessed.
- Static source/middleware-order/parser review only. No application source, tests, Prisma schema or SQL changed; documentation-only audit; copyAllowed=false; protected main untouched.
- No module sign-off is granted. Runtime authorization, temp-file cleanup, ZIP resource limits, public GST abuse resistance, task expiry and webhook replay behavior remain unverified.

## Next recommended audit

Continue Phase 136 with remaining inbound URL and parser consumers: file import parsers and CSV/JSON deserialization, redirects and callback URLs, user-configured webhooks, external URL fetches, KYC worker browser navigation/downloads, and any task status endpoints. Reuse GAP-0028, GAP-0088, GAP-0099, GAP-0148, GAP-0149 and GAP-0150 where the root cause matches.
