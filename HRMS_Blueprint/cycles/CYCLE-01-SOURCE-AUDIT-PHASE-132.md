# Cycle 01 — Source Audit Phase 132: Platform invoices, payslips, compliance filings and Form 16 output

Date: 2026-12-01 (Asia/Kolkata)
Branch: architecture/postgres-tenant-isolation
Mode: Static route, controller, service, schema and permission review
Protected main: untouched
Application source/tests/schema/SQL: unchanged

## Scope

Continue Phase 131 with platform/company documents, PDF generation/download controllers, payroll payslip PDF fields, compliance filing attachments and Form 16 output. Trace authenticated principal, tenant/company binding, data sensitivity, file URL lifetime and whether documented PDF flows are actually mounted.

## Evidence inspected

| Artifact | SHA | Review |
|---|---|---|
| backend/modules/platform/subscription.routes.js | 0e51eb72c46d23588198b603694edea298cf84f2 | Tenant invoice and platform-admin PDF routes |
| backend/modules/platform/subscription.controller.js | f246107764c80234fc96be93a7f61e2b363527d0 | Invoice tenant binding and PDF generation |
| backend/shared/utils/pdf.service.js | 2732471cc3ef009ac9152a304410707f98dbdc0f | Invoice PDF buffer generation |
| backend/modules/payroll/payroll.routes.js | 5426fe5692d9df9a767504b140b27d83dd11ac2c | Self-payslip list/detail and mounted route inventory |
| backend/modules/payroll/payroll.service.js | 33328b0977fd4959cbacc0435dc1ff9499f49600 | Payroll service and absence of PDF generation |
| backend/modules/compliance/compliance.routes.js | ff820d673f9e210a63a3739290818328a0968220 | Form16 route permission |
| backend/modules/compliance/compliance.controller.js | 5866217fe794424514e3570063e5bb8f2658ae5c | Form16 response |
| backend/modules/compliance/compliance.service.js | 4e914e8fcdcbc2043c8bac2695f7ce7b22a7f52b | Form16 employee/salary/PAN aggregation and filing URLs |
| backend/modules/employees/employees.service.js | 1ba30c3b9e438998a74c0865f9dabe31b6412fad | PAN encryption at write and unmask path |
| backend/shared/utils/encryption.js | 1fd621755053f93c7d70d8de941d792822d3cb0f | Encrypt/decrypt helper |
| backend/prisma/schema.prisma | 39fb35175b4daa6767d1575bc6f8eef8e3449066 | payslip pdf_url and compliance filing file_url fields |

## Findings and dispositions

### Platform invoice PDF — positive tenant binding

- Tenant self-service `GET /my-invoices` derives tenantId from the authenticated tenant token, then fetches invoices using `tenant_id = tenantId`.
- PDF download route is mounted only at `GET /admin/subscription/:tenantId/invoices/:invoiceId/pdf`, protected by authentication and a platform-admin role allowlist. Controller fetches invoice using both invoiceId and tenantId inside tenant RLS context before generating the PDF buffer.
- This is a positive tenant/object-binding control. No cross-tenant invoice download path was established. Tenant self-service invoice history does not expose an equivalent PDF download route in the inspected subscription router; do not infer that the blueprint-described tenant download flow is implemented.
- No invoice PDF was generated or downloaded in this review.

### Payroll payslip PDFs — schema/response field, no active PDF route found

- Prisma payslips model contains `pdf_url`. The mounted Payroll routes provide authenticated self-payslip JSON list/detail; detail returns the raw payslip row, including pdf_url, while list uses an explicit projection. This response-minimization difference was already recorded in Phase 129; no separate PDF download handler or PDF generation path was found in the inspected Payroll routes/service.
- Self-payslip list/detail derive employeeId from the authenticated principal and filter to that employee, published, non-deleted rows. The active employee/company binding weakness remains GAP-0046. Do not claim a PDF can be downloaded unless a live handler or valid stored URL is established.
- The blueprint describes a password-protected PDF stored in MinIO with a signed URL, but the inspected mounted backend implementation does not establish that flow as wired. Treat it as not implemented/not verified.

### Compliance filing file URLs — metadata only in inspected routes

- Compliance filing list/dashboard formatters return `file_url` as `fileUrl`, but the mounted `mark-filed` route accepts only acknowledgement and challan numbers. No upload/download route or signed-URL generation was found in the inspected Compliance routes/service.
- Therefore the file_url field is currently a metadata response, not proof of a functioning private attachment workflow. If a file workflow is wired later, it must use company-bound private storage and authorized short-lived downloads. No separate GAP assigned on metadata alone.

### Form 16 bulk output — new GAP-0144 P1

- Mounted `POST /api/v1/compliance/tds/form16` is guarded by `checkPermission('compliance', 'create')`, not a dedicated sensitive-read/export permission.
- The controller returns the service result directly as JSON. The service aggregates every company employee's annual payslip values and returns employee code, name, PAN field, email, gross/basic/HRA, PF, PT, TDS and net salary in one response.
- This is a bulk sensitive payroll/tax response. A principal holding compliance.create but lacking compliance.view/export/sensitive-read authorization can invoke a data-returning endpoint through a create permission. The source does not show a separate sensitive-read gate or response minimization. The company filter on employees is a positive isolation control, but does not solve role-level confidentiality.
- PAN storage is encrypted by the employee service using the shared encrypt helper. Form16 currently returns `employee.pan_number` unchanged, without decrypting it, so the PAN property may contain the stored ciphertext rather than the printable PAN. Do not claim plaintext PAN disclosure from this path. This is an additional output correctness concern within the same endpoint finding.
- **GAP-0144 P1 added:** Compliance Form16 bulk JSON response exposes employee identity and detailed salary/tax aggregates under `compliance.create` rather than an explicit sensitive-read/export policy. Require a dedicated compliance sensitive-export permission, enforce it at route and service boundaries, return only required Form16 fields, and decrypt PAN only for authorized output. Add negative role tests (create-only denied), positive authorized exporter tests, two-company isolation, and encrypted/plain legacy PAN fixture coverage.
- No Form16 request was executed and no employee data was accessed.

## Canonical GAP dispositions

- **GAP-0144 P1 added:** Form16 bulk salary/tax output is guarded by compliance.create rather than a dedicated sensitive-read/export permission; PAN field is passed through from encrypted storage without decrypting.
- Revalidated **GAP-0009:** broad route-to-permission policy remains; Form16 is now a concrete sensitive-output example with its own specific finding.
- Revalidated **GAP-0046 P1:** self-payslip principal-to-active-employee/company binding remains.
- Revalidated **GAP-0086 P2:** compliance payroll report child-payslip scope remains a payroll_run_id-only query after company-owned run lookup.
- Revalidated **GAP-0136 response-minimization context:** payslip detail still returns raw row including pdf_url while list uses projection; no PDF download handler found.
- Positive control: platform invoice PDF binds invoiceId and tenantId under tenant RLS and is platform-admin guarded.

## Test and execution limits

- No tests were executed. No authenticated HTTP request, browser session, PDF generation/download, employee-data access, database query, SQL/migration, object-store/provider operation, deployment or customer-data operation was performed.
- Static source/schema/route/permission review only. No application source, tests, Prisma schema or SQL changed; documentation-only audit; copyAllowed=false; protected main untouched.
- No module sign-off is granted. Route-level permission tests, runtime tenant isolation, generated PDF contents, signed URL access and actual document workflow remain unverified.

## Next recommended audit

Continue Phase 133 with the remaining sensitive export/communication paths: employee export fields and permissions, dashboard/report payloads, notification/email templates, payroll publication emails, Form16 delivery/rendering and any generated statutory filing files. Reconcile data classification, permission tier, recipient selection, redaction, logging and tenant/company binding. Reuse GAP-0009, GAP-0039, GAP-0096, GAP-0097, GAP-0108, GAP-0136 and GAP-0144 where the root cause matches.
