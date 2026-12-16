# Cycle 01 Phase 113 — Employee module readiness and focused remediation

**Date:** 2026-12-14  
**Branch:** `feature/employee-joining-onboarding`  
**Scope:** Employee Master, onboarding, employee-owned profile records, documents, import/export, lifecycle and Recruitment-to-Employee handoff.  
**Disposition:** Employee module is feature-rich but **not signed off as complete / production-ready**. Payroll work may proceed in parallel, but Employee-to-Payroll handoff must retain the listed integration gates.

## 1. Current functional inventory

Implemented source areas include:
- Employee Master list/detail/create/update/soft-delete/restore and login provisioning.
- Onboarding drafts, duplicate checks, step persistence and Employee Master linkage.
- Bank accounts, employee documents, addresses, education, family/nominees and previous employment.
- JSON bulk import, CSV export and CSV import template.
- Probation confirmation, transfer/promotion, separation, exit checklist and FnF lifecycle services.
- Candidate-to-Employee conversion creates Employee Master and onboarding draft inside a transaction; source no longer includes the historical unknown `candidate_id` field in the employee create payload.

Existing focused tests include employee lifecycle, onboarding draft, import validation, workbook schema, candidate onboarding documents, employee bank/child ownership regressions and CSV safety. These are not a complete authenticated route + real PostgreSQL two-company acceptance matrix.

## 2. Phase 113 source remediations committed

1. **GAP-0141 — bulk replacement atomicity (P1):** education, family/nominee and previous-employment bulkReplace now wrap soft-delete + replacement inserts in one Prisma interactive transaction. Added unit tests for all three paths, successful replacement, injected insert failure/rollback behavior and preserved empty-array no-op semantics. Full payload validation and real PostgreSQL rollback verification remain outstanding; keep GAP-0141 open pending those gates.
2. **GAP-0082 — nested Employee parent ownership (P1):** added a shared route guard for address, education, family and previous-employment route groups. It validates `employees.id + company_id + deleted_at IS NULL` before child services run. Added route-wiring regression assertions. Exact-head CI and authenticated two-company PostgreSQL/API tests remain required; keep GAP-0082 open pending verification.
3. **GAP-0136 — document metadata confidentiality (P1):** employee document list now requires `employees.view_sensitive`, not ordinary `employees.view`. Added route regression assertion. Field minimization and authenticated role-matrix tests remain required; keep open pending verification.
4. **GAP-0137 — document self-verification (P2):** document creation now forces `is_verified=false`, ignoring caller-supplied `isVerified`. Added a service regression test. A dedicated verifier permission, reviewer identity, timestamp and auditable verified/rejected workflow are not implemented; keep open as partial remediation.

## 3. Remaining Employee readiness gates

| Finding | Priority | Current disposition / next action |
|---|---:|---|
| GAP-0002 / GAP-0046 | P0/P1 | Exhaustive Operational shared-schema two-company and same-company relational integrity proof remains incomplete. Employee-owned relations must be included. |
| GAP-0082 | P1 | Route guard added; await exact-head CI and authenticated A/B PostgreSQL/API proof. |
| GAP-0141 | P1 | Transaction source + failure-injection unit tests added; add complete payload validation and real PostgreSQL rollback proof. |
| GAP-0136 | P1 | Sensitive-view route gate added; add authenticated role-matrix tests and minimize document response fields. |
| GAP-0096 | P1 | CSV export route still uses `employees.view`; confirm permission model and require a dedicated export permission. |
| GAP-0037 | P1 | Employee photos remain under the publicly served uploads directory; decide public-avatar consent or move delivery behind authenticated company-scoped access. |
| GAP-0137 | P2 | Creator self-verification blocked; implement dedicated reviewer workflow with audit identity/time and transition rules. |
| GAP-0038 | P2 | Relational XLSX workbook schema/validator exists, but a standard XLSX import/export endpoint is not wired; current pipeline is JSON import + CSV. |
| GAP-0118 | P2 | Current draft saveStep source validates linked employee company and active state and has a negative unit test; reconcile historical finding and verify exact-head route/PostgreSQL behavior before closure. |
| GAP-0039 | P1 | Current CSV export uses shared `escapeCsvCell` formula neutralization; exact-head regression/CI evidence must be retained before closing historical finding. |
| GAP-0147 | P2 | Employee names/contact identifiers still need structured PII log redaction and regression tests. |
| GAP-0132 | P1 | Candidate conversion no longer sends the stale unknown `candidate_id` field and uses a transaction; still verify concurrency-safe employee-code allocation, idempotency and injected rollback on PostgreSQL. |

GAP-0046 is cross-cutting; do not split its same-company relation findings into duplicate Employee-only IDs. Existing Payroll findings such as GAP-0081, GAP-0086 and GAP-0106 remain in the Payroll handoff and are not closed by this Employee review.

## 4. CI and release status

- The previous audited PR #7 head `68407ed753c04d812f441d2526e68616e83917a2` had all five required GitHub checks completed successfully.
- Phase 113 source changes at exact commit `9265af70e85eec8be02b8fad7a625fc8c177e9fb` passed all five GitHub checks: Backend Tests, Frontend Build, Tenant Migration PostgreSQL Integration, Infrastructure Compose Validation and Tenant PostgreSQL Baseline Generation.
- This verifies the source and unit/static regression changes in CI; it does not replace authenticated two-company API/PostgreSQL acceptance for GAP-0082, role-matrix proof for GAP-0136 or a real PostgreSQL bulk-replacement rollback test for GAP-0141.
- PR #7 remains Draft. `main` is untouched.
- No production/customer database, production data, migration, deployment, payment provider or object storage was accessed or changed.

## 5. Handoff recommendation

Proceed with Payroll implementation while retaining Employee module status as **Implemented — Verification and P1 remediation in progress**. Before production readiness, close or explicitly accept each P1/P2 item above, complete candidate conversion and employee lifecycle integration, and prove the Employee-to-Payroll employee/company identity contract with disposable PostgreSQL tests.
