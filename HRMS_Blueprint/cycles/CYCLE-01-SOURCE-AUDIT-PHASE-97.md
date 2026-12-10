# Cycle 01 — Phase 97: P1 upload, malware scanning and private file delivery review

**Date:** 2026-12-01  
**Repository:** Krinki-dev/HRMS  
**Branch:** architecture/postgres-tenant-isolation  
**Scope:** Static upload/storage/route/test review for Expenses receipts, employee photos, ClamAV and MinIO. No file upload or provider operation.

## 1. Executive result

Phase 97 re-fetched the Expenses upload route/controller/service, employee photo route/controller, MinIO helper, ClamAV scanner and current tests. Four canonical findings were refined: GAP-0011, GAP-0028, GAP-0037 and GAP-0063.

A ClamAV helper exists and fails closed for missing configuration, invalid buffers and scanner failures, but the reviewed Expenses and employee-photo upload paths do not invoke it. Expenses upload also lacks a Multer size limit and an explicit permission middleware. MinIO bucket policy is private and presigned URLs are time-limited, but a complete authenticated object-download/parent-record ownership contract was not established. MinIO silently defaults to minioadmin credentials.

No new GAP ID was created and no finding was closed.

## 2. GAP-0011 — Malware scanning and authorized downloads

The standalone clamavScanner.scanBuffer helper sends bounded buffers to clamd using INSTREAM and rejects when the scanner is missing, unavailable, times out or returns invalid/infected output. The current clamav-scanner.test.js only tests missing scanner configuration and empty/oversized buffers; it does not test a clean response, FOUND response, timeout or malformed daemon response.

The Expenses receipt service calls minio.uploadFile directly and never calls scanBuffer. The reviewed employee-photo upload also writes directly to local disk and does not scan. Therefore the helper's fail-closed property is not inherited by actual upload paths.

MinIO creates a private bucket policy and returns presigned GET URLs. The reviewed Expenses service issues a URL immediately after upload; a full authorization check at later download time, bound to the company-owned claim/item, was not established.

**Acceptance:** integrate malware scanning before storage/availability for all uploads; add clean/infected/unavailable/timeout/invalid-response tests; prove object ownership and parent-record authorization before issuing a presigned URL; keep the bucket private and URLs short-lived.

## 3. GAP-0028 — Expenses receipt upload

The Expenses router uses Multer memoryStorage with upload.single('file') and no file-size limit. The route is behind authentication and module-enabled middleware, but it does not use the module's can('create') or can('edit') permission guard. The controller forwards req.file directly. The service uploads its buffer to MinIO with the caller-supplied MIME type and returns a presigned URL.

No actual content sniffing, malware scan, bounded streaming or receipt-to-claim ownership association is performed in this upload path.

**Acceptance:** bounded streaming/size limits, allowlisted content detection, ClamAV before upload, explicit upload permission, object-to-company/claim binding and authenticated short-lived download authorization. Add adversarial tests for oversized/malformed/infected files, unavailable scanner, role denial and foreign claim access.

## 4. GAP-0037 — Employee photo privacy and validation

The employee photo route limits size to 5 MiB and checks the declared MIME header against JPEG/PNG/WebP/GIF. It does not verify file signatures or scan content. The controller stores a path under /uploads/employees, while server.js exposes the whole /uploads tree through static middleware. Thus employee photos are publicly retrievable by URL, regardless of authenticated employee/company authorization. Product consent, visibility and revocation semantics remain unresolved.

**Acceptance:** default to private storage and authenticated company/employee-authorized delivery; obtain explicit owner approval if public avatars are intended. Validate actual image content, scan, strip metadata, define consent/revocation and test unauthenticated, foreign-company and deleted-employee access.

## 5. GAP-0063 — MinIO default credentials

The MinIO client constructor falls back to minioadmin/minioadmin when environment credentials are absent. The standard server startup calls ensureBucket and fails in production if bucket initialization throws, but the client can attempt to connect using the insecure fallback credentials before that failure.

**Acceptance:** remove defaults and reject missing/default credentials before constructing/using the production client; validate TLS and least-privilege bucket access. Add missing/default/valid configuration tests and readiness checks.

## 6. Test evidence and limitations

Current tests:
- clamav-scanner.test.js covers missing configuration and invalid buffer size only.
- no dedicated Expenses upload/permission/content/download integration test was found.
- no dedicated employee-photo content/consent/private-delivery test was found.
- no MinIO production-default credential validation test was found.

No tests were run and no file was uploaded. Source/test inventory only.

## 7. Safety

No application source, test, Prisma schema, SQL or migration file was changed. No test execution, server boot, HTTP request, database/catalog query, file upload, MinIO/ClamAV/provider call, backup/restore, payment, deployment, credential access or destructive operation occurred. Only audit documentation was updated. main remains untouched; copyAllowed=false.

**Phase 97 conclusion:** upload validation, malware scanning integration, object-level authorization and MinIO credential hardening remain open release work. Full audit and release readiness remain In Progress.
