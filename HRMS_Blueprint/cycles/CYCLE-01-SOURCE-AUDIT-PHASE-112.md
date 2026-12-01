# Cycle 01 — Phase 112: Recruitment candidate conversion contract audit

**Date:** 2026-12-01 (Asia/Kolkata)  
**Repository:** `Krinki-dev/HRMS`  
**Branch:** `architecture/postgres-tenant-isolation`  
**Scope:** Trace Recruitment candidate conversion from UI action through API client, route, controller, service and Prisma model. Reconcile related findings to avoid duplicate IDs. Static source review only.

## 1. Executive result

- **GAP-0132 P1 added:** the mounted candidate-to-employee conversion writes `candidate_id` into `employees.create()`, but the current Prisma `employees` model has no `candidate_id` scalar or relation. With a Prisma Client generated from the checked-in schema, the create call rejects the unknown argument before conversion can complete. The frontend exposes this as the Convert to Employee action, so the primary candidate conversion workflow is source-level broken.
- The conversion service also performs employee creation, candidate-stage change, stage-history insert and requisition filled-count increment as separate writes. This is recorded as additional risk/required acceptance under GAP-0132 rather than a second overlapping finding; the first schema-contract failure currently blocks reaching later writes.
- Existing findings retained without duplication: GAP-0121 (candidate can reference another company's job posting), GAP-0102 (requisition department/designation/branch references), GAP-0024 (interview/feedback/offer object authorization), GAP-0114 (controller/service request-scoped DB contract), GAP-0104 (recruitment organization references).
- No Recruitment-specific test file was present in the inspected `backend/test` directory inventory; the README lists no dedicated recruitment integration test. No tests were executed.

## 2. Source evidence

| File | Blob SHA | Relevant contract |
|---|---|---|
| `frontend/src/pages/recruitment/CandidateDetailPage.jsx` | `1c7eed46b65c97f3ea0b34615e4f8240b794cc60` | Exposes conversion mutation, calls recruitmentApi.convertToEmployee and expects `res.data.employeeCode` plus `res.data.employee.id`. |
| `frontend/src/services/recruitmentApi.js` | `3fc8128b40ee0a2a090aae03df37960f9acf8c07` | POSTs `/recruitment/candidates/:id/convert`. |
| `backend/modules/recruitment/recruitment.routes.js` | `29bf8fbf994019e6dc97c68e17008d7717a7cdcd` | Mounts authenticated, recruitment-module-enabled and `create` permission route for candidate conversion. |
| `backend/modules/recruitment/recruitment.controller.js` | `405dd6bdac73f371e05564309d71720de2bac2f3` | Passes request-scoped `req.db`, resolved company ID, candidate ID and body to service. |
| `backend/modules/recruitment/recruitment.service.js` | `434d38de4b783ec5aee21c845e5117dd1d09d3f2` | Employee create payload includes `candidate_id: candidateId`; later separate candidate/history/requisition writes. |
| `backend/prisma/schema.prisma` | `39fb35175b4daa6767d1575bc6f8eef8e3449066` | Complete `employees` model field/relation declaration contains no `candidate_id`; `candidates` model exists separately and no reverse employee relation is declared. |

## 3. GAP-0132 — P1 — Candidate conversion writes a field absent from the Employee Prisma model

**Status:** Open — source/schema contract mismatch confirmed; runtime reproduction not executed.

### Finding

The user-facing candidate detail page offers a conversion action and expects an employee response. The mounted route/controller correctly pass the tenant-scoped Prisma client into the service. The service calls:

`db.employees.create({ data: { ..., candidate_id: candidateId } })`

However, the checked-in Prisma `employees` model has no `candidate_id` field. A Prisma Client generated from this schema rejects that unknown argument, so the conversion request fails at the first employee-create operation before it can update candidate stage or requisition count.

This is not merely a missing UI state. It is a backend data-contract mismatch on a primary Recruitment → Employee lifecycle transition.

### Additional integrity risk in the same conversion flow

After employee creation, the service separately:
1. updates candidate stage to `joined`;
2. creates candidate stage-history row;
3. increments requisition `filled_count`.

There is no encompassing transaction or conditional one-time transition. Once the Prisma field mismatch is corrected, a retry/partial failure can create inconsistent employee/candidate/requisition state. Employee code is generated using `count(company employees) + 1`, which is also race-prone under concurrent conversions and may collide with the schema's unique `(company_id, employee_code)` constraint. Keep these acceptance requirements attached to this lifecycle finding until the conversion design is corrected.

### Required remediation and acceptance

- Decide and implement the canonical candidate-to-employee relationship in Prisma and PostgreSQL migration history. Do not simply pass an undeclared scalar or hand-edit generated client artifacts.
- If candidate linkage is required, add the field/relation and appropriate company-safe uniqueness/foreign-key strategy; if not, remove it from the create payload and define another durable idempotency key.
- Make conversion one atomic, idempotent state transition: exactly one employee per candidate, candidate stage and history updated consistently, and requisition filled count incremented exactly once.
- Replace count-plus-one employee code generation with a concurrency-safe allocator/retry strategy.
- Validate company ownership of candidate, job posting, requisition and copied department/designation references; related existing findings GAP-0121 and GAP-0102 remain separately open.
- Add disposable PostgreSQL integration tests for successful conversion, Prisma schema/client contract, repeated request, concurrent duplicate requests, injected failure at each write, employee-code collision and cross-company references.
- Add authenticated HTTP + browser E2E for the Candidate Detail conversion action and resulting Employee profile.

## 4. Existing findings reconciled

- **GAP-0121 P1:** candidate creation can accept another company's job posting ID; separate from the missing Employee Prisma field.
- **GAP-0102 P2:** requisition organization references and conversion propagation need same-company validation.
- **GAP-0024 P1:** interview detail/update/cancel/feedback and offer accept/decline ownership/authorization issues remain.
- **GAP-0114 P1:** interview/offer controller methods have request-scoped DB argument contract problems; do not confuse this with candidate conversion, whose controller does pass `req.db`.
- **GAP-0104 P1:** requisition organization reference validation remains tracked separately.
- Phase 74/82 prior source checks are historical evidence; Phase 112 re-fetched the current files listed above. No existing finding was closed or downgraded.

## 5. Verification boundary

- Static source, Prisma schema and test-inventory inspection only.
- No test, Prisma generate/validate, HTTP, browser, database/catalog, SQL/migration, deployment or customer-data operation.
- No application source, test, Prisma schema or SQL changed.
- Documentation-only audit; `main` untouched; `inventoryOnly = true`; `copyAllowed = false`.
- Recruitment remains Not Assessed until the lifecycle and authorization acceptance suites execute successfully.
