# HRMS — Document Management Module Source Audit

**Audit status:** Complete at static source-review scope; runtime/browser and exact-head CI acceptance not performed.  
**Audited branch:** `audit/platform-admin-and-deployment-readiness-2026-12-31`  
**Audited source HEAD:** `31379e77dba8778fdee9386ac4333fe396da0b74`  
**Audit date:** 2026-12-31  
**Scope:** Employee document vault, candidate-onboarding document linkage, company onboarding documents and Platform Admin review; frontend, API/routes, controller/service, Prisma/Central schema, migrations, storage/scanning and tests.

## Executive result

The repository does not contain a standalone `documents` backend module. Employee documents are implemented inside `backend/modules/employees`; company onboarding documents are implemented in `backend/modules/platform/brand.routes.js` against the Central database. The source includes meaningful upload, tenant ownership, sensitive permission, access-audit, malware-scan and private-download controls.

**New confirmed findings:** 2 (P2: 2).  
**Existing GAPs revalidated:** GAP-0011, GAP-0033, GAP-0136, GAP-0137, GAP-0176, GAP-0177; cross-cutting GAP-0014 remains partial. No duplicate finding was created for GAP-0033.

## 1. Architecture and active paths

### Employee document vault

- UI: `frontend/src/pages/employees/EmployeeProfilePage.jsx` (Documents tab).
- API client: `frontend/src/services/employeeApi.js`.
- Routes: `backend/modules/employees/employees.routes.js`.
- Controller/service: `employees.controller.js`, `employees.service.js`.
- Data model: `employee_documents` in `backend/prisma/schema.prisma`, linked to `employees` by `employee_id`.
- Upload path: memory Multer upload → file type/signature validation → fail-closed ClamAV scan → MinIO company-prefixed object → employee document metadata insert. If metadata persistence fails, controller attempts to delete the newly uploaded object.
- Download path: employee/document lookup under company-owned employee lock → actor-attributed sensitive-access audit → object-key company-prefix validation → private MinIO stream with no-store/nosniff headers.
- Verification: dedicated `employees.verify_documents` permission, conditional update from unverified to verified, actor-attributed audit record.
- Delete: conditional soft-delete of the document metadata row (`deleted_at`); no object deletion or scheduled cleanup is called from this service path.

### Company onboarding documents

- UI: `frontend/src/pages/onboarding/CompanyDocumentsStep.jsx`.
- Platform Admin review UI: `frontend/src/pages/admin/AdminDocuments.jsx`.
- API client: `frontend/src/services/adminApi.js`.
- Backend: `backend/modules/platform/brand.routes.js`, mounted under `/api/v1/platform`.
- Central schema/migrations: `company_documents` and `company_document_reviews` in Central DB migrations.
- Upload enforces one file, 10 MiB, PDF/JPEG/PNG, content signature, allowed document type, ClamAV scan, SHA-256 and private tenant-prefixed MinIO object key.
- Tenant list/download uses Central tenant RLS and a five-minute presigned URL; platform review queue/download/history/review routes use `requirePlatformAdmin` and platform-admin RLS.
- Review updates lock the document row, enforce allowed state transitions, insert review history and record a Platform Admin audit event.

## 2. New confirmed findings

### GAP-0210 — P2 — Employee document soft-delete has no corresponding object-retention/cleanup lifecycle

**Evidence**
- `employees.service.js::deleteDocument` locks the company-owned active Employee, reads the child document and conditionally updates only `employee_documents.deleted_at`.
- That path does not call MinIO deletion, create a cleanup/outbox record, or schedule a retention/purge task.
- The controller's MinIO `deleteFile` call is present in the upload failure-compensation path only; no employee-document delete path invokes it.
- The Employee document model retains `file_url` and `deleted_at`; no document-specific retention/purge worker or lifecycle route was found in the current source inventory.
- Existing employee document ownership/security tests cover conditional metadata soft-delete, company-prefixed object keys and protected downloads; they do not cover object lifecycle after deletion or retention expiry.

**Impact**
Soft-deleted employee document binaries can remain in private object storage without an explicit, auditable retention/purge lifecycle. This can accumulate storage cost and leave sensitive files retained beyond the applicable policy period. The finding does **not** imply that legal-retention documents should be deleted immediately on soft-delete.

**Required acceptance direction**
Define the document retention class and legal-minimum/customer policy first. Record deletion/retention state durably; implement an idempotent, retryable cleanup process that respects legal holds and retention periods, verifies company/object ownership, and audits final purge. Keep soft-delete separate from irreversible object deletion. Add tests for retry, object-missing, foreign-prefix, legal hold, retention not yet elapsed, and post-expiry cleanup.

### GAP-0211 — P2 — Employee document expiry dates are stored/displayed but expiry alerts are not implemented

**Evidence**
- `employee_documents.expiry_date` exists in Prisma.
- `employees.controller.js::uploadDocument` accepts and passes `expiryDate`; `employees.service.js::addDocument` persists it.
- Employee Profile renders the date as “Expires …”.
- Blueprint `HRMS_Blueprint/12_EMPLOYEE_FLOWS.md` specifies a daily BullMQ job selecting documents expiring at the configured horizon (example: today + 30 days) and notifying HR plus the employee.
- No employee-document expiry worker, scheduler, alert deduplication state, or notification dispatch path was found in the current source inventory. Existing document tests do not cover expiry alerts.

**Impact**
The application records expiry dates but does not proactively alert HR or employees, so expired or soon-to-expire documents can go unnoticed.

**Required acceptance direction**
Implement a configurable alert horizon and a tenant/company-scoped scheduled job; define timezone/date-only semantics, recipient eligibility, deduplication, retry and notification audit. Cover due-soon, already-expired, changed expiry, deleted document, duplicate worker delivery and multi-company isolation. Do not send duplicate alerts on every daily run.

## 3. GAP-0014 — module-completeness residuals (do not create duplicate standalone IDs)

The Blueprint's Document Management scope also includes HR letter generation (offer, appointment, increment, experience, relieving), variable-based custom templates, digital signature support, bulk letter generation, template version control, expiry tracking/alerts and employee document vault.

Source review confirms the following are not implemented as an end-to-end Document Management workflow:
- No active document-template model, template CRUD/versioning API or template administration UI was found.
- No general HR letter-generation service/API/UI or bulk letter-generation workflow was found in the Document Management/Employee paths.
- No digital-signature provider or in-house signature/acknowledgement lifecycle is wired to generated HR letters.
- No bulk employee-document download route/UI was found; the active employee vault downloads one document at a time.
- Employee self-service `/employees/me` profile view is present, but the ESS page does not expose an employee-owned Documents list/download workflow. The HR Employee Profile Documents query is enabled only for HR users.
- Expiry alert automation is tracked separately as GAP-0211 above.

Keep these broader capability omissions under cross-cutting GAP-0014 unless a later scoped audit proves a distinct root cause. Do not count schema-only fields or adjacent Recruitment offer-letter functionality as a complete Document Management workflow.

## 4. Existing GAP revalidation and positive controls

| GAP | Current source disposition |
|---|---|
| GAP-0011 | Employee and company document upload routes call ClamAV before persistence; scanner failure is fail-closed. Live ClamAV/provider verification remains unperformed. |
| GAP-0033 | Superseded at source level. `brand.routes.js` now implements company document upload/list/download and Platform Admin review queue/download/history/review routes matching the frontend API paths. Runtime/storage/browser verification remains pending. |
| GAP-0136 | Sensitive employee-document list and candidate-onboarding document metadata routes require `employees.view_sensitive`. |
| GAP-0137 | Employee document verification requires `employees.verify_documents`; service does not allow creator-supplied verification state. |
| GAP-0176 | Employee document metadata and download reads write actor-attributed sensitive-access audit events inside the service transaction; audit failure blocks the sensitive read. |
| GAP-0177 | Role UI/templates/seeds expose the sensitive employee document view/edit/verification permissions; actual tenant role assignment and authenticated role-matrix acceptance remain separate verification. |
| GAP-0014 | Remains Partial as cross-cutting product/module completeness workstream; Document Management capability omissions are recorded above. |

Positive controls confirmed:
- Company-owned employee parent is locked before employee-document child reads/writes.
- Employee upload is bounded and signature-checked; ClamAV is fail-closed.
- Object keys are checked against the authenticated company's `employee-documents` prefix.
- Sensitive metadata/download access is audited and fails closed when audit persistence fails.
- Company onboarding documents are tenant-scoped in Central RLS; Platform Admin review uses a dedicated guard and platform-admin RLS.
- Review transitions are conditional/row-locked and append review history.
- Company onboarding downloads are short-lived (300 seconds).

## 5. Tests and verification boundary

Inspected:
- `backend/test/employee-document-ownership.test.js`
- `backend/test/employee-document-security.test.js`
- `backend/test/employee-candidate-onboarding-documents.test.js`
- `backend/test/platform-company-document-storage-ownership.test.js`

Coverage includes employee parent ownership locks, conditional metadata soft-delete, sensitive read audit, creator self-verification prevention, object-key ownership, candidate-onboarding document access and company-document presigned-download ownership checks.

Coverage gaps include employee document object retention/purge, expiry alerts and deduplication, template/version/signature/letter-generation workflows, bulk vault download and ESS self-document access. **No tests, builds, CI workflows, Prisma commands or runtime operations were executed in this audit.** Historical CI references in earlier audit records are not evidence of a pass at this audited HEAD.

## 6. Change and safety statement

This was a static source audit only. No application source, test, schema or SQL file was changed. No migration was executed; no live/customer database, employee document, object-storage provider or production environment was accessed. No deployment, external provider configuration or destructive action was performed.
