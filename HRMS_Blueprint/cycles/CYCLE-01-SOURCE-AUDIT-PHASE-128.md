# Cycle 01 — Source Audit Phase 128: Sensitive financial-data write authorization

Date: 2026-12-01 (Asia/Kolkata)
Branch: architecture/postgres-tenant-isolation
Mode: Static route, middleware, controller, service, payroll-consumer and test-inventory review
Protected main: untouched
Application source/tests/schema/SQL: unchanged

## Scope

Follow the Phase 127 recommendation to inspect principal binding and sensitive-response/write controls. This phase is deliberately narrow: Employee bank-account create/update/delete authorization and downstream payroll bank-transfer consumption. Repeated findings are cross-referenced rather than duplicated.

## Evidence inspected

| Artifact | Blob SHA | Relevant evidence |
|---|---|---|
| backend/modules/employees/employees.routes.js | e778d21fa4b368fa3dd387b27e19b56c13c166c6 | GET bank route uses view_sensitive; POST/PUT/DELETE bank routes use ordinary employees.edit |
| backend/shared/middleware/permission.js | abd655f6c82bcf9728639cefe0b993712e654130 | checkSensitivePermission requires explicit permission and intentionally does not grant built-in tenant admin roles an implicit bypass |
| backend/modules/employees/employees.controller.js | 9177cfaf8439dca730fb299a575f8863cfefc7de | Bank mutations pass authenticated companyId and employee/bank IDs to service |
| backend/modules/employees/employees.service.js | 1ba30c3b9e438998a74c0865f9dabe31b6412fad | addBankAccount encrypts caller-supplied account number; default isPrimary=true and existing primary rows are demoted before create; update/delete validate company-owned parent employee and child bank ownership |
| backend/modules/payroll/payroll.service.js | 5426fe5692d9df9a767504b140b27d83dd11ac2c | bankTransferReport selects each payslip employee's primary non-deleted bank account, including bank name, IFSC and account number |
| backend/test/module-entitlements.test.js | 25c8cdbe53887e50e05747f408ff88eb6f7c140d | Tests sensitive permission middleware and edit_sensitive payload gating, but not the mounted bank mutation routes |
| backend/test/ownership-regression.test.js | 779096d14539fb0f5883026c7a4375af223a7863 | Tests bank update/delete foreign-company parent rejection; does not assert route-level sensitive permission |

## Finding

### GAP-0143 — Employee bank-account mutations lack the dedicated sensitive-write permission

- **Priority:** P1
- **Status:** Open — source-confirmed authorization inconsistency; no authenticated HTTP reproduction.
- **Mounted routes:** POST /employees/:id/bank, PUT /employees/:id/bank/:bid, DELETE /employees/:id/bank/:bid.
- **Evidence:** The adjacent GET bank route requires checkSensitivePermission('employees', 'view_sensitive'). The three write routes instead require only checkPermission('employees', 'edit'). The permission middleware explicitly distinguishes sensitive actions: checkSensitivePermission does not grant built-in tenant admin roles implicit access, while ordinary checkPermission does. The import route also demonstrates the intended edit_sensitive control for sensitive identity fields through checkSensitivePayloadPermission.
- **Impact:** A user with ordinary employee-edit permission, but without employees.edit_sensitive, can add or change/remove an employee's bank-account records. addBankAccount accepts an account number, encrypts it, and defaults the new account to primary while demoting existing primary rows. Payroll bankTransferReport consumes the primary non-deleted bank account for each employee. This creates a material financial-integrity/fraud exposure: ordinary profile-edit authority can alter the bank destination represented in payroll bank-transfer output. No actual bank transfer or payment diversion was performed or established.
- **Positive control:** Service methods validate the parent employee against authenticated companyId; update/delete also bind the child bank row to that employee. Existing ownership tests cover foreign-company parent rejection. This does not replace the missing route-level sensitive-write permission.
- **Required fix:** Require explicit employees.edit_sensitive for bank-account create/update/delete (or a separately approved bank-details permission with equivalent strict semantics); preserve company/employee/child binding; ensure ordinary tenant admin role bypass does not silently grant this sensitive action. Record actor, timestamp and before/after metadata in the audit trail without logging plaintext account numbers.
- **Acceptance:** Route-level tests prove ordinary employees.edit users and built-in tenant admins without explicit edit_sensitive are denied; an explicitly authorized sensitive editor can perform permitted actions; platform-admin policy is tested separately; foreign employee/bank IDs remain rejected; account-number plaintext never appears in logs or ordinary API responses; payroll bank-transfer output reflects only the authorized primary account.

## Existing findings revalidated — no duplicate IDs

- **GAP-0009 P1:** Full RBAC matrix remains open; this phase supplies a concrete sensitive-write permission parity case.
- **GAP-0046 P1:** Principal employee/company invariant and same-company reference controls remain open; service ownership checks are a positive control here.
- **GAP-0136 P1:** Employee document metadata still lacks sensitive-read permission.
- **GAP-0137 P2:** Employee document creation still accepts caller-supplied verification status.
- **GAP-0088 P1 / GAP-0090 P1 / GAP-0091 P1:** KYC task confidentiality, contact-verification route authorization and KYC-to-employee company binding remain separate existing findings. No new KYC gap was assigned.
- **GAP-0086 P2:** Compliance/Reports payroll child-reader company scope remains open.
- No other new ID was assigned; existing employee bank parent/child ownership controls were not misreported as absent.

## Test and execution limits

- middleware tests prove checkSensitivePermission and edit_sensitive payload behavior in isolation, not that each sensitive route mounts the middleware.
- ownership-regression tests cover foreign-company bank update/delete rejection, not authorization by permission tier.
- No dedicated bank route RBAC test was identified in the inspected test files.
- No tests were executed. No authenticated HTTP request, browser session, server boot, database/catalog query, SQL/migration, payment, bank transfer, deployment, provider operation or customer-data operation was performed.
- No application source, test, Prisma schema or SQL changed. Documentation-only audit; copyAllowed=false; protected main untouched.

## Disposition

- New finding: **GAP-0143 P1**.
- Modules remain Not Assessed for formal sign-off. This source review is not route-level RBAC or payroll integration verification.
- P0 release gates GAP-0002, GAP-0003, GAP-0004 and GAP-0006 plus Central RLS/role verification remain unresolved.

## Next recommended audit

Continue the sensitive-response matrix with Payroll payslip detail versus list response fields, TDS self-service principal/company/active-employee binding, and KYC task/detail response authorization. Reuse GAP-0046, GAP-0088, GAP-0090 and GAP-0136 where the root cause matches; assign a new ID only for a demonstrably distinct defect.
