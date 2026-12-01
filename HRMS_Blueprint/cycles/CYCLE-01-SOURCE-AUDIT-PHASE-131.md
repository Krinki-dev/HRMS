# Cycle 01 — Source Audit Phase 131: File ingress/egress, shared storage and backup artifacts

Date: 2026-12-01 (Asia/Kolkata)
Branch: architecture/postgres-tenant-isolation
Mode: Static route, controller, service, storage-helper, schema and test-inventory review
Protected main: untouched
Application source/tests/schema/SQL: unchanged

## Scope

Continue Phase 130 across remaining file ingress/egress and generated artifacts: Expenses receipts, Assets, Recruitment candidate resumes, Training certificates, MinIO shared storage and PostgreSQL backup artifacts. Trace upload guards, content validation, company/object binding, download lifetime, retention and cleanup. Reuse canonical GAP IDs.

## Evidence inspected

| Artifact | SHA | Review |
|---|---|---|
| backend/modules/expenses/expenses.routes.js | ab1630796fe0c29505c88057c2a9010b1aa0efc6 | Receipt upload route and Multer config |
| backend/modules/expenses/expenses.controller.js | 9891eb69e204cf2381e3225e5a5d85749840ffa0 | Upload handler and claim principal |
| backend/modules/expenses/expenses.service.js | 075d2922f0d83ea572994eb62cf516a80b182ccc | MinIO upload, presigned URL and receipt reference |
| backend/modules/assets/assets.routes.js | 9cdc158f353b949524a2afc47a9cda68e7774620 | Mounted asset route inventory |
| backend/modules/assets/assets.service.js | 8d1b2dfd29dfa301c052687b3f9e330145ed5a07 | Asset fields and file attachment absence |
| backend/modules/recruitment/recruitment.routes.js | 29bf8fbf994019e6dc97c68e17008d7717a7cdcd | Candidate/interview/offer route inventory |
| backend/modules/recruitment/recruitment.service.js | 434d38de4b783ec5aee21c845e5117dd1d09d3f2 | Candidate resume_url persistence |
| backend/modules/training/training.routes.js | b6cf54913ca6a7c2a4f0d095bb39e8f9185b484a | Training route inventory |
| backend/modules/training/training.service.js | 92df2cc033b0be83889ee1f4a42438599ee6ce03 | Training service; no certificate operations |
| backend/prisma/schema.prisma | 39fb35175b4daa6767d1575bc6f8eef8e3449066 | Expense receipt, candidate resume and training certificate fields |
| backend/shared/utils/minio.js | 32d6c3cdc73721226ab6f35829829398e8ab41d0 | Private bucket policy, object naming and signed URL lifetime |
| backend/shared/utils/clamavScanner.js | 96f835ad52eb5a35a10aa88440f2419f25e37944 | Fail-closed scanner helper |
| backend/shared/utils/backupService.js | 3f53798810aa5b38056027316009ceb0139beab2 | Dump, cloud upload, retention and local cleanup |
| backend/shared/utils/tenantStorageResolver.js | 4e75dc5cf4bb651a716d8e2b5002189fb11ad238 | Classified tenant database target resolution |
| backend/shared/utils/tenantStorageConfig.js | 442c8f7bb349429cbf38e94e35d982ef132a85db | PostgreSQL storage mode and URL validation |

## Findings and dispositions

### Expenses receipt upload — existing GAP-0028 P1 and GAP-0009

- Mounted `POST /api/v1/expenses/upload` is behind authentication and the Expenses module entitlement, but the route has no explicit `expenses.create` action permission. This is the already-recorded route-policy question under **GAP-0009**; product owner must decide whether this is intentionally available as employee self-service and constrain it to a valid employee/claim workflow.
- Multer uses memoryStorage with no file-size limit and no MIME/file-type filter. The controller delegates `req.file` without checking its presence. The service writes the entire buffer to MinIO using the client-supplied original filename extension and MIME type metadata.
- The expense upload route/service do not call the available ClamAV `scanBuffer` helper. The helper itself is fail-closed when scanner configuration or response is missing, but no invocation was found in the inspected upload path/repository search.
- These are the same ingress-control defects already captured by **GAP-0028 P1**; no duplicate ID. Required controls: explicit action/self-service policy, bounded upload size, allowlisted content types validated by file signature, fail-closed malware scan before storage, safe extension/content metadata, and tests for missing file, oversized payload, spoofed MIME, malware and scanner outage.
- MinIO does provide useful positive controls: object names use a UUID and company/module prefix; bucket policy is set to empty/private; uploads return a presigned GET URL with a default one-hour expiry. This is temporary bearer access, not authenticated per-request access. Ensure the signed URL is not logged or persisted indefinitely.
- Claim creation accepts caller-supplied `receiptUrl` and persists it to `expense_items.receipt_url`; no validation binds that URL/objectName to the authenticated company’s `companyId/expenses/` prefix or to a successful upload created for that claim. The receipt upload endpoint returns both objectName and signed URL, but the claim writer does not verify either. This remains within the existing receipt lifecycle hardening scope **GAP-0028** for now; add tests proving cross-company object references and arbitrary external URLs are rejected. Do not claim another tenant’s file is automatically readable absent a valid URL/token.
- Claim controller derives employeeId from the authenticated principal for creation, a positive target-identity control. Other company/claim item binding and approval item atomicity remain separately tracked (GAP-0046 / GAP-0083).

### Assets, Recruitment and Training file surfaces — no active attachment endpoint found

- Assets mounted routes expose CRUD/allocation/return/dashboard only. The inspected asset service writes descriptive fields and notes; no attachment upload/download handler or file field was found in the checked-in Prisma Asset model. Do not invent an attachment vulnerability for a route that is not present.
- Recruitment candidate create/update accepts a caller-supplied `resumeUrl` and persists `resume_url`; candidate reads are through company-scoped Recruitment routes. No resume upload/download endpoint or server-side fetch of the URL was found. Treat resume URL as untrusted external metadata; if a private resume workflow is introduced, use a private object key bound to company/candidate and an authorized short-lived download path. No new GAP assigned.
- Prisma declares `training_certificates.certificate_url` and a relation from trainings, but the inspected Training routes and service contain no certificate CRUD, upload or download implementation. This is a schema-only/dormant surface in the reviewed module, not an active certificate-download vulnerability. Confirm product wiring before implementing or exposing it.

### Shared MinIO storage — positive controls; deployment verification outstanding

- Shared MinIO helper generates UUID object names under `companyId/module/`, attaches company metadata, configures an empty/private bucket policy and issues presigned GET URLs (default 3,600 seconds). It does not implement its own file-size, file-signature or malware validation; callers must enforce those controls.
- MinIO client defaults to `minioadmin/minioadmin` when environment values are absent. This phase did not verify production environment, deployment secret configuration, MinIO network reachability, bucket policy in a live instance or whether default credentials are active. Record as a deployment/configuration verification item, not a source-confirmed production compromise. Do not add a GAP without checking existing MinIO credential hardening records and deployment evidence.
- The available ClamAV helper rejects empty/oversized buffers and fails closed if not configured, but this phase did not find it invoked by the Expenses receipt upload path. No upload or scan was executed.

### PostgreSQL backup artifacts — existing GAP-0035 / GAP-0074 / GAP-0076 / GAP-0077

- Backup service uses `pg_dump` and gzip, validates non-empty gzip output, uploads to Google Drive or OneDrive, records provider file URL and removes the local temporary dump in a finally block. It does not apply application-layer encryption to the gzip artifact before cloud upload; this remains **GAP-0035 P1**. Gzip is compression, not encryption.
- OneDrive obtains a client-credentials token but uses Microsoft Graph `/me/drive` for upload/list; this remains **GAP-0074 P1**. No provider call was made.
- The standard server does not start `backupService.scheduleAll()`; **GAP-0076 P1** remains open. The scheduler's hourly cron expression checks configured HH:mm values, so non-zero minute schedules cannot be reached; **GAP-0077 P1** remains open.
- Backup service resolves a classified tenant storage target and refuses unclassified/not-ready storage via the resolver. The helper validates PostgreSQL URLs, schema names and storage tier/mode. This is a positive configuration guard, but no DB connection, dump, cloud upload, retention delete or restore was run.
- Temporary dump cleanup is attempted in finally after a backup attempt. Cloud retention deletes old backup objects based on provider timestamps; actual retention and restore integrity remain unverified without a controlled provider test.

## Canonical GAP dispositions

- **No new GAP IDs.**
- Revalidated:
  - **GAP-0028 P1:** Expenses upload lacks Multer bounds/type validation and ClamAV scan; extend acceptance to company-bound receipt URL/object reference.
  - **GAP-0009:** Expenses receipt upload has no explicit expenses.create guard; confirm intended self-service policy and employee/claim binding.
  - **GAP-0035 P1:** PostgreSQL dump is gzip-compressed but not application-layer encrypted before cloud upload.
  - **GAP-0074 P1:** OneDrive client-credentials token is used with /me/drive endpoint.
  - **GAP-0076 P1 / GAP-0077 P1:** backup scheduler is not started by standard server and minute-specific configured times are missed by hourly scheduler.
- No active Assets attachment endpoint or Training certificate upload/download route found in the inspected modules. Recruitment resume_url is metadata supplied by caller, not an app-managed upload flow.

## Test and execution limits

- No tests were executed. No file upload, ClamAV scan, MinIO connection, object read/delete, database connection, pg_dump, cloud-provider request, backup, restore, SQL/migration, deployment or customer-data operation was performed.
- Static source/schema/server-mount/test-inventory review only. No application source, tests, Prisma schema or SQL changed; documentation-only audit; copyAllowed=false; protected main untouched.
- No module sign-off is granted. Live verification of MinIO private policy, scanner enforcement, signed URL access/expiry, cloud backup encryption/restore and scheduler operation remains outstanding.

## Next recommended audit

Continue Phase 132 with shared export and generated-document paths outside these modules: platform/company documents, PDF generation and download controllers, payroll payslip PDFs, compliance attachments, any object-store read/delete routes, and backup restore tooling. Trace access-control principal, company/object binding, signed URL issuance, artifact encryption, retention and deletion. Reuse GAP-0033, GAP-0035, GAP-0037, GAP-0074, GAP-0076, GAP-0077 and GAP-0136 where the root cause matches.
