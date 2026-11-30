# Cycle 01 — Phase 86 Employee records, lifecycle and Settings writer audit

**Date:** 2026-11-30  
**Repository:** `Krinki-dev/HRMS`  
**Working branch:** `architecture/postgres-tenant-isolation`  
**Scope:** Reconcile Employee document/bank-account child references, employee update requests, Settings-owned parent records and employee exit lifecycle implementation status. Static source and route-tree inspection only.

## 1. Executive result

- Re-fetched Employee routes/controller/service, employee update-request handlers, Settings routes/service and employee exit service.
- Confirmed employee document and bank-account handlers validate the parent employee against authenticated `company_id` before child CRUD; employee list/detail also loads these child relations only after company-scoped employee selection.
- Confirmed Settings branch, department, designation, shift and holiday writers generally use authenticated company scope. Shift assignment additionally validates active employees and active company-owned shift inside a transaction.
- The employee exit service file exists but no mounted route/controller or import/use was found in the current backend route tree/search. Treat exit/FnF as dormant/unwired implementation code, not an available production workflow.
- No new canonical gap ID assigned and no canonical finding closed.

## 2. Employee documents and bank accounts

### Employee document child reference

- Prisma declares `employee_documents.employee_id → employees.id` with RESTRICT/CASCADE relation actions; document table has no company_id.
- Mounted routes:
  - `GET /api/v1/employees/:id/documents`
  - `POST /api/v1/employees/:id/documents`
  - `DELETE /api/v1/employees/:id/documents/:did`
- Controller passes authenticated `req.user.companyId` and URL employee ID to service.
- `getDocuments` and `addDocument` resolve parent employee by ID + company before child read/write. `deleteDocument` resolves active/non-deleted parent by ID + company, then scopes document by both document ID and employee ID.
- Employee list/detail includes documents only after the Employee query itself is scoped by company.
- **Disposition:** Positive active writer/reader ownership control. Retain two-company parent/child negative tests; do not infer physical PostgreSQL FK state from Prisma.

### Employee bank-account child reference

- Prisma declares `employee_bank_accounts.employee_id → employees.id` with RESTRICT/CASCADE relation actions; bank table has no company_id.
- Mounted routes protect bank reads with `view_sensitive` permission and bank writes with employees edit permission.
- `getBankAccounts` and `addBankAccount` resolve parent employee by ID + company. Update/delete resolve non-deleted parent by ID + company, then bank row by bank ID + employee ID.
- Employee list/detail selects bank account children only under a company-scoped employee query; output masks account number.
- **Disposition:** Positive active ownership and sensitivity controls. Keep account-number masking, encryption and cross-company negative tests.

## 3. Employee update-request workflow

- `POST /api/v1/employees/:id/update-request` is mounted; handler resolves employee by ID + company before writing an audit_logs row with `company_id`.
- Pending list filters audit_logs by company + module + action.
- Approve/reject resolve the request row by request ID + company + action. Employee mutation uses updateMany by employee ID + company.
- The audit log is then updated by globally unique log ID after the company-scoped request lookup.
- **Disposition:** Positive company-scoping control in reviewed paths. A separate review of sensitive payload minimization/approval permission semantics is outside this tranche.

## 4. Settings writer reconciliation

- Company record read uses `id = authenticated companyId`; company update uses the same identity.
- Branch, department, designation, shift and holiday list/read/update/delete methods resolve or filter rows by authenticated company ID.
- Creation paths stamp authenticated company ID; holiday duplicate checks are company-scoped.
- Shift assignment executes in a transaction; validates the active shift by ID + company, validates all target employees by ID + company + active/non-deleted state, checks existing assignments for foreign-company shift references, then closes old assignments and creates new assignments.
- **Disposition:** Positive control for reviewed Settings writer paths. It does not eliminate GAP-0094 because Attendance and Leave readers must independently validate the referenced shift's company, nor GAP-0046 because Employee direct create/update paths still accept unvalidated parent IDs.

## 5. Employee exit and FnF lifecycle — dormant/unwired

- `backend/modules/employees/employees.exit.service.js` contains `initiateExit`, `calculateFnF` and `processSettlement`.
- Current route tree `employees.routes.js` has no exit/FnF route; no exit controller was found, and GitHub code search returned only the service file for these service method names.
- The service methods themselves accept employee ID without a company ID:
  - `initiateExit` creates exit/checklist and updates employee by ID only.
  - `calculateFnF` loads employee by ID only and includes salary/balance/exit children.
  - `processSettlement` looks up exit by employee ID, then updates employee/users by employee ID.
- Because no mounted caller was found, these are not currently evidenced as reachable API paths. However, they are unsafe to wire as-is.
- **Disposition:** Dormant/unwired implementation. Before any activation, add company ID to service contract and validate employee + exit + salary + leave-balance + user relationships under the same company; authorize HR; bind checklist/settlement writes to the verified exit; use transactional and idempotent settlement state transitions. No new gap ID assigned until launch scope and route wiring are confirmed.

## 6. Acceptance / release gates

1. Two-company tests for employee document and bank-account read/create/update/delete; foreign employee ID and child ID must fail.
2. Bank account endpoints require sensitive permission; API never returns decrypted full account number; account storage encryption verified in dedicated security tests.
3. Update-request submit/list/approve/reject must remain company-scoped and approval must be limited to authorized HR role; verify no cross-company audit request can be applied.
4. Settings writer tests retain company predicates; shift assignment transaction rejects foreign employee/shift and rolls back completely.
5. Keep employee exit/FnF routes hidden until service methods are company-bound, authorized and tested; no route should be mounted by simply exposing the current service.
6. PostgreSQL physical constraints and migration order remain blocked by GAP-0003 P0.

## 7. Verification and safety

- Sources: `employees.routes.js`; `employees.controller.js`; `employees.service.js`; `employees.update-request.js`; `employees.exit.service.js`; `settings.routes.js`; `settings.service.js`; `backend/server.js`; `backend/prisma/schema.prisma`.
- No tests, Prisma validation/generation, runtime HTTP, SQL parsing/execution, DB/catalog query, migration, backup/restore, deployment, payment/provider, credential or destructive operation.
- No app source/test/schema/SQL changed. Documentation-only checkpoint; `main` untouched.
- No new canonical gap ID assigned and no existing gap closed. `copyAllowed=false`.

**Next:** Continue auditing the remaining operational reference candidates, especially announcement/survey records, temporary exports, system/audit actor IDs, integrations and tenant configuration; then reconcile all 121 findings and produce the implementation dependency graph.
