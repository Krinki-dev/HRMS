# Cycle 01 — Phase 115: Employee document confidentiality and verification authority audit

**Date:** 2026-12-01 (Asia/Kolkata)  
**Repository:** `Krinki-dev/HRMS`  
**Branch:** `architecture/postgres-tenant-isolation`  
**Scope:** Trace Employee document list/create routes, controller, service and Prisma fields to assess sensitive-data authorization and verification authority. Static source/schema/test-inventory review only.

## 1. Executive result

- **GAP-0136 P1 added:** Employee document listing uses ordinary `employees.view` permission and returns raw document rows, including `document_number` and `file_url`. There is no separate `view_sensitive` gate on the document-list route, unlike bank account and PII-unmask routes. A user allowed to view employee profiles may therefore receive sensitive document identifiers and storage locations without the dedicated sensitive-data permission.
- **GAP-0137 P2 added:** Employee document creation uses ordinary `employees.edit` permission but copies caller-supplied `isVerified` directly into `employee_documents.is_verified`. A profile editor can mark a document verified at creation without a separate verifier authorization or verification workflow.
- Existing GAP-0037 remains separate for employee photos under public static uploads. No duplicate was created.
- No Employee-document-specific security test was found in the inspected test inventory; no tests were executed.

## 2. Evidence

| File | Blob SHA | Observation |
|---|---|---|
| `backend/modules/employees/employees.routes.js` | `e778d21fa4b368fa3dd387b27e19b56c13c166c6` | `GET /:id/documents` uses `checkPermission('employees','view')`; bank and unmask routes use `checkSensitivePermission(...,'view_sensitive')`. POST documents uses ordinary `employees.edit`. |
| `backend/modules/employees/employees.controller.js` | `9177cfaf8439dca730fb299a575f8863cfefc7de` | getDocuments/addDocument pass authenticated companyId and employee ID to service. |
| `backend/modules/employees/employees.service.js` | `1ba30c3b9e438998a74c0865f9dabe31b6412fad` | getDocuments returns raw employee_documents rows; addDocument copies caller `isVerified` into `is_verified`. |
| `backend/prisma/schema.prisma` | `39fb35175b4daa6767d1575bc6f8eef8e3449066` | employee_documents contains `document_number`, `file_url` and `is_verified`. |
| `frontend/src/services/employeeApi.js` | `b2f3bbacc3452a26d46ad219a8e7b39700f86c15` | Frontend exposes addDocument and deleteDocument; no separate verification API is present in this service. |

## 3. GAP-0136 — P1 — Employee document metadata is exposed without sensitive-data permission

**Status:** Open — source-confirmed permission/data-shape mismatch; no authenticated API reproduction performed.

### Finding

The route `GET /employees/:id/documents` is protected only by `employees.view`. The controller calls `getDocuments`, which verifies the employee belongs to the authenticated company, then returns the raw employee_documents records. The Prisma model includes `document_number` and `file_url`, which can identify government/identity documents or reveal their storage location.

By contrast, the adjacent bank-account reader and PII unmask route use `checkSensitivePermission('employees','view_sensitive')`. The document list has no equivalent sensitive-data gate or field-level redaction in the reviewed path. Company scoping is present, but role/field confidentiality is insufficiently differentiated.

### Required remediation and acceptance

- Define a document classification policy by document type and sensitivity.
- Require `employees.view_sensitive` (or a narrower document permission) for document numbers and private file locations; return only safe metadata to ordinary profile viewers.
- Ensure private document URLs are short-lived/signed and downloads pass authenticated company + employee + document ownership checks. Do not expose public object URLs for identity documents.
- Add role-matrix tests: ordinary `employees.view` cannot receive document_number or private file access; authorized sensitive viewers can; cross-company and cross-employee IDs fail.
- Add response-schema tests proving raw storage keys and sensitive document numbers are never included in standard employee profile responses.

## 4. GAP-0137 — P2 — Employee document creator can self-assert verification

**Status:** Open — source-confirmed trust-boundary defect; no runtime request executed.

### Finding

The document creation route requires only `employees.edit`. The service persists `is_verified: data.isVerified || false`, directly accepting a caller-supplied verification flag. This allows any principal with ordinary employee-edit permission to create a document already marked verified without an independent verification action, reviewer identity or evidence of verification.

### Required remediation and acceptance

- Force new documents to `is_verified = false` regardless of request payload.
- Provide a separate verification action with explicit permission (e.g. `employees.verify_documents` or approved sensitive/admin role), reviewer identity, timestamp and audit event.
- Prevent ordinary edit/delete operations from silently changing verification status; preserve a traceable history of verification/rejection.
- Tests prove ordinary editor cannot set or change verification status; authorized verifier can transition pending → verified/rejected once; cross-company employee/document references are denied.

## 5. Existing finding cross-reference

- GAP-0037 P1 remains separate: employee photos are stored under public static uploads with no read authorization; Phase 115 does not assess or close that exposure.
- Existing employee parent/child ownership findings remain unchanged. Current document service does validate employee company before list/create/delete, which is a positive ownership control but does not solve role/field confidentiality or verification authority.

## 6. Verification boundary

- Static route/controller/service/schema/frontend-service/test-inventory inspection only.
- No tests, browser, HTTP, DB/catalog, SQL/migration, deployment or customer-data operations.
- No application source, tests, Prisma schema or SQL changed.
- Documentation-only audit; `main` untouched; `inventoryOnly = true`; `copyAllowed = false`.
- Employee document security remains Not Assessed pending role-matrix and authenticated download/verification workflow tests.
