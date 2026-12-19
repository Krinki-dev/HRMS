# CYCLE-01 REMEDIATION PHASE 144 — EXPENSES RECEIPT UPLOAD HARDENING

**Date:** 2026-12-18  
**Repository:** Krinki-dev/HRMS  
**Branch:** fix/role-tenant-isolation-ci  
**PR:** #24 (open; not merged)  
**Verified code/test head:** `d39ec0805c4fe44b26f89eaeb1f67d42cd80fc09`

## Scope

Continue the existing Expenses receipt findings GAP-0028 P1, GAP-0056 P1 and the route-specific GAP-0009 permission question. No new duplicate GAP ID was created.

## Source changes

- The mounted receipt upload is `POST /api/v1/expenses/upload`, multipart field `file`. The frontend `expensesApi.uploadReceipt` helper now uses that path and field; the old `/claims/upload-receipt` + `receipt` mismatch is removed.
- The route is behind authentication, company context, Expenses module enablement and explicit `expenses.create` permission. This is the conservative default for receipt upload; the global GAP-0009 RBAC review remains open for other routes.
- Multer remains memory-backed but is bounded to one file and 5 MiB. MIME allowlist is PDF, JPEG and PNG; controller-side signature validation rejects MIME spoofing and empty/oversized buffers.
- The controller calls the existing fail-closed ClamAV `scanBuffer` before MinIO upload. Malware returns a validation error; missing/unavailable/invalid scanner responses fail closed with service unavailable.
- MinIO object names continue to use the private company/module prefix and UUID filename. The service normalizes extension from the validated MIME type and returns a five-minute presigned URL for immediate upload confirmation/preview.
- Claim creation accepts only a receipt object key under the authenticated company's `expenses/` prefix, validates its UUID filename, and confirms the object exists before persisting the key. Arbitrary external URLs, path traversal and another company's object prefix are rejected.
- Added `GET /claims/:id/items/:itemId/receipt` behind `expenses.view`. It verifies the claim belongs to the authenticated company, the item belongs to that claim, the object key belongs to the same company and the object exists, then issues a five-minute presigned URL.
- The upload API helper was corrected. The inspected Expenses page currently has no active page-level receipt upload UI caller; no browser multipart upload flow was claimed.

## Tests and verification

At exact code/test head `d39ec0805c4fe44b26f89eaeb1f67d42cd80fc09`:

- Backend Tests run `50205050403`: **812 passed, 0 failed, 0 skipped**.
- Frontend Build run `50205050363`: **passed**.
- Tenant Migration PostgreSQL Integration run `50205050437`: **passed**.
- New receipt tests cover PDF/JPEG/PNG signatures, size bounds, UUID/company object-key validation, permission/route/field contract, ClamAV-before-MinIO ordering, and company/claim/item-bound signed reads.
- Existing Expenses company-ownership integration tests now reject arbitrary/external and foreign-company receipt references and reject receipt URL lookup for a foreign-company claim.

## Remaining work — GAP-0028 stays OPEN

- No real MinIO upload, stat, presign or delete operation was performed; provider credentials, bucket policy and runtime behavior were not verified.
- No live ClamAV network scan was executed. The code path is wired to the existing fail-closed helper, but scanner configuration/outage behavior still needs a controlled runtime test.
- No browser multipart upload/download E2E was executed. The existing Expenses page has no active receipt upload UI flow; the API helper is corrected but UI lifecycle remains unverified.
- Receipt object cleanup on claim deletion, abandoned upload/orphan cleanup, retention and employee/company data deletion lifecycle remain outstanding.
- No production/customer storage, database, migration, deployment or provider operation was accessed.

## Disposition

- **GAP-0056:** Fixed at source; retain E2E follow-up until the page-level receipt flow exists.
- **GAP-0028:** Partially mitigated; remains OPEN pending provider/runtime, UI lifecycle and cleanup verification.
- **GAP-0009:** The Expenses receipt upload route now has `expenses.create`; the broader route × role × object-ownership audit remains OPEN.
