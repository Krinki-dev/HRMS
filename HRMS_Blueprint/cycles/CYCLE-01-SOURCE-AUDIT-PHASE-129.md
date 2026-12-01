# Cycle 01 — Source Audit Phase 129: Payroll, TDS and KYC sensitive-response principal binding

Date: 2026-12-01 (Asia/Kolkata)
Branch: architecture/postgres-tenant-isolation
Mode: Static route, controller, service, schema and test-inventory review
Protected main: untouched
Application source/tests/schema/SQL: unchanged

## Scope

Continue the Phase 128 sensitive-response matrix across employee self-service payslips, TDS declarations and Central KYC/task endpoints. Distinguish missing principal-to-company/active-employee validation from routes that correctly derive the target employee from the authenticated principal. Reuse existing canonical GAP IDs.

## Evidence inspected

| Artifact | SHA | Review |
|---|---|---|
| backend/modules/payroll/payroll.routes.js | 5426fe5692d9df9a767504b140b27d83dd11ac2c | Self-payslip list and detail route |
| backend/modules/compliance/compliance.routes.js | ff820d673f9e210a63a3739290818328a0968220 | TDS self-service route guards |
| backend/modules/compliance/compliance.controller.js | 5866217fe794424514e3570063e5bb8f2658ae5c | TDS controller derives employeeId from req.user |
| backend/modules/compliance/compliance.service.js | 4e914e8fcdcbc2043c8bac2695f7ce7b22a7f52b | TDS declaration queries/writes by employeeId only |
| backend/prisma/schema.prisma | 39fb35175b4daa6767d1575bc6f8eef8e3449066 | payslip and TDS declaration model fields/relations |
| backend/modules/automation/automation.routes.js | 8a1d3599a6149e26edbaa358cab4d5363d87689d | Root KYC and task endpoints |
| backend/modules/automation/management/management.routes.js | b315cd5361f6c66e88a0474bc59fb9e1810fd750 | Nested task list/detail/input/cancel endpoints |
| backend/modules/automation/kyc/kyc.routes.js | 9597a8b15c50ad807fbb6534b036690f4d7f3202 | Nested KYC endpoint authorization |
| backend/shared/utils/centralDb.js | reviewed in this phase | Central KYC lookup selects tenant-scoped record fields; does not return the mobile/email hash aliases used by verify-contact |
| HRMS_Blueprint/37_MASTER_GAP_AND_RISK_REGISTER.md | current branch register | Canonical gap cross-reference |

## Findings and dispositions

### Payroll self-payslip endpoints — existing GAP-0046; no duplicate

- Both `GET /payroll/my-payslips` and `GET /payroll/my-payslips/:month/:year` derive employeeId from `req.user.employeeId`; the client cannot supply an arbitrary employee ID.
- Both require authentication and the server-resolved Payroll module entitlement. Queries constrain employee_id, published state and non-deleted state.
- The detail endpoint returns the raw payslip row, whereas the list endpoint returns an explicit field projection. The raw row includes internal identifiers and `pdf_url`; this is a response-minimization inconsistency worth normalizing, but the reviewed code does not establish access to another employee's row through a client-selected ID.
- Neither route independently verifies that the linked employee remains active and belongs to authenticated `req.user.companyId`. This exact user↔employee/company invariant weakness is already recorded under **GAP-0046 P1**. No duplicate assigned.

### TDS self-service declarations — existing GAP-0046; no duplicate

- Mounted `GET /tds/declaration` and `POST /tds/declaration` are authenticated self-service routes.
- Controller takes employeeId only from `req.user.employeeId`; request body does not select the target employee.
- Service reads/writes by employee_id + financial_year, but does not independently resolve employee_id + authenticated company_id + active/deleted state. This is already included in GAP-0046; no duplicate assigned.
- The controller does not expose an arbitrary employee ID in these endpoints. The weakness depends on the integrity of the authenticated user↔employee/company relationship.

### KYC detail, duplicate and contact-verification endpoints — existing GAP-0088 / GAP-0090

- Root and nested KYC detail/duplicate-check routes use an HR role allowlist and tenant-scoped Central KYC lookup, then decrypt and return identity/contact/address data. This is sensitive tenant-level disclosure and company-level authorization intent within a multi-company Central tenant remains under **GAP-0088 / GAP-0091**, not a new finding.
- Root and nested `verify-contact` handlers remain authenticated-only without the HR/permission gate. This is existing **GAP-0090**.
- The current `findKycById` SELECT does not return the hash aliases read by verify-contact (`rec.m`, `rec.e`, `mobile_hash`, `email_hash`). Therefore the current source does not establish a successful mobile/email match oracle; retain the existing authorization/route-contract defect but do not overstate the impact.
- KYC link handlers require the HR role but accept caller-supplied employeeId and update Central KYC by tenant + KYC record without proving that employeeId belongs to authenticated operational company. This remains **GAP-0091**.

### Automation/KYC task responses and actions — existing GAP-0088 / GAP-0089

- Root Automation and nested Management task list/detail routes are authentication-only, constrain task rows by authenticated company_id, but do not require HR/creator/authorized-task role. The shared formatter returns `resultData` and logs in list/detail responses; detail can also include captcha image. The worker result can contain sensitive Aadhaar/KYC identity and address payload. This is existing **GAP-0088**.
- Captcha/OTP/confirm handlers first read task by id + company, but subsequent update uses task ID alone. The pre-read establishes company ownership at that instant; concurrent state/ownership mutation is not addressed by a conditional update predicate. Existing task cancellation is more direct: cancel updates by task ID alone without company predicate. These are within existing **GAP-0089** task-action scoping.
- No new ID assigned; do not split duplicate root/nested implementations of the same authorization defect into separate findings.

## Positive controls

- Payroll and TDS self-service endpoints derive employee target identity from the authenticated principal rather than accepting employeeId from the request.
- KYC Central reads include tenant_id in their SQL predicate.
- KYC detail and duplicate-check routes have an HR role allowlist; the remaining company-level scope ambiguity is already tracked.
- KYC task reads are company-filtered; missing HR/creator authorization and the unscoped cancellation write remain separately tracked.

## Test and execution limits

- No tests were executed. No authenticated HTTP requests, browser session, server boot, database/catalog query, SQL/migration, deployment, payment, provider or customer-data operation was performed.
- Static source/schema/test-inventory review only. No application source, test, Prisma schema or SQL changed; documentation-only audit; copyAllowed=false; protected main untouched.
- No module sign-off is granted. Runtime proof of the principal/company invariant, Central RLS behavior under the restricted application role and route-level authorization remains outstanding.

## Disposition

- **New GAP IDs: none.**
- Revalidated: GAP-0046, GAP-0088, GAP-0089, GAP-0090, GAP-0091 and GAP-0136 response-minimization context.
- P0 release gates GAP-0002, GAP-0003, GAP-0004, GAP-0006 and Central RLS/role verification remain unresolved.

## Next recommended audit

Continue with the remaining sensitive-response surface outside Employees/Payroll/KYC: reports and exports (including PDF/CSV downloads), employee document/photo storage access, audit-log payloads and notifications. Trace whether each file or response is bound to authenticated company, employee, permission tier and private storage authorization. Reuse existing GAP-0028, GAP-0037, GAP-0096, GAP-0097, GAP-0108 and GAP-0136 where the root cause matches.
