# Cycle 01 — Source Audit Phase 124: Workforce reference matrix (Employee exit, Training, Performance, Assets and Expenses)

Date: 2026-12-01
Branch: architecture/postgres-tenant-isolation
Mode: Static schema/service/controller/route/test-inventory review
Protected main: untouched
Application source/tests/schema/SQL: unchanged

## Scope
Continue the company-reference matrix through Employee exit/FnF, Training, Performance, Assets and Expenses. Distinguish active mounted routes from service helpers whose route exposure was not established. Reuse existing gap IDs where the same root cause is already tracked.

## Evidence inspected
| Artifact | SHA |
|---|---|
| backend/modules/training/training.service.js | 92df2cc033b0be83889ee1f4a42438599ee6ce03 |
| backend/modules/performance/performance.service.js | 8e3cef15dff7e8335532cc608009314e785c699a |
| backend/modules/assets/assets.service.js | 8d1b2dfd29dfa301c052687b3f9e330145ed5a07 |
| backend/modules/expenses/expenses.service.js | 075d2922f0d83ea572994eb62cf516a80b182ccc |
| backend/modules/expenses/expenses.controller.js | 9891eb69e204cf2381e3225e5a5d85749840ffa0 |
| backend/modules/expenses/expenses.routes.js | ab1630796fe0c29505c88057c2a9010b1aa0efc6 |
| backend/modules/employees/employees.exit.service.js | e57a363ee3021841fbcbae54f49146c5ddd8ef6d |
| backend/test/training-tenant-ownership.test.js | 3ccf2376582899a26b01693c86052876181e2696 |
| backend/test/performance-tenant-ownership.test.js | de3c6fed0d97f30ea1ed288eedac7220e640d3bd |
| backend/test/assets-tenant-ownership.test.js | 8572ae5f4e239ba33e3c056ee8c3a4763fb7de95 |
| backend/prisma/schema.prisma | 39fb35175b4daa6767d1575bc6f8eef8e3449066 |
| HRMS_Blueprint/37_MASTER_GAP_AND_RISK_REGISTER.md | 9aae9a2e5dca750c4a0c894cedb2ff126a2a2ff7 |

## Matrix and findings

### Employee exit / FnF
- `employees.exit.service.js` uses employee-ID-only lookups for exit initiation, FnF calculation and settlement; writes are wrapped in Prisma transactions.
- The inspected standard `employees.routes.js` and `employees.controller.js` did not expose/reference these exit service methods in the route/controller inventory inspected. Treat this service as dormant/unverified route exposure, not as a confirmed active endpoint vulnerability.
- If these methods are activated, they require a company-owned active employee guard at the service boundary, and exit/settlement child rows must remain bound to that employee. Do not use dormant code alone to assign a new gap.

### Training
- Training list/get/update/delete first bind the parent training to company_id.
- Nomination, attendance marking, feedback submission, employee history and removal validate training and employee company in selected write/read paths.
- Training create still writes caller-provided `trainer_employee_id` and `target_dept_id` without same-company active parent validation. This is already GAP-0105 P2.
- Training get filters included nomination/attendance employee identities through a same-company employee lookup before returning enriched child rows. The listNominations method queries by the already company-bound training ID.
- The schema's scalar child references still do not guarantee same-company equality at database level; covered by GAP-0046.
- Existing `training-tenant-ownership.test.js` covers selected foreign-employee rejection cases, not trainer/department ownership or malformed persisted cross-company references.

### Performance
- Employee and appraisal-cycle guards validate company_id for key goal/appraisal operations. Goal and team readers traverse company-owned cycle relations; team goal employee enrichment also filters employees by company.
- Dashboard first resolves the active company-owned cycle, then aggregates goals/appraisals by cycle_id only. A malformed persisted child row attached to that cycle but referencing a foreign-company employee can contribute to counts/rating distribution. This is a concrete defensive relational-integrity exposure, already within GAP-0046's performance employee/cycle same-company umbrella; no duplicate ID.
- Existing tests cover selected cycle/employee mismatch guards and mutations, but do not seed intentionally mismatched child rows for dashboard aggregation.
- Existing GAP-0133/GAP-0134 concurrency findings remain distinct from this ownership/data-integrity concern.

### Assets
- Asset list/get company-scope parent assets and enrich allocation employee data through a company-filtered employee query.
- Allocation validates the asset and target employee company. Asset return still does not independently validate the active allocation's employee company before processing; this remains GAP-0027 P1.
- Asset create still accepts branch_id without same-company active branch validation; GAP-0084 P2.
- Allocate/remove lifecycle remains vulnerable to non-atomic concurrent state changes under GAP-0135 P2.
- Existing asset ownership tests cover selected employee/asset mismatch cases, not deliberately corrupted allocation rows or branch mismatch writes.

### Expenses
- Claim list/pending/approval readers constrain claim ownership through employee.company_id; employee self-service create uses authenticated req.user.employeeId but service does not receive/validate companyId, already tracked under GAP-0046.
- Approval loads a company-owned claim, then updates client-supplied expense item IDs by ID alone without verifying each item's claim_id; item and claim writes are not one transaction. This remains GAP-0083 P1.
- Expense route grants create/view/edit/delete permission middleware and controller passes authenticated companyId to approval/read methods. Permission middleware does not replace item-to-claim binding.
- No dedicated expense ownership/transaction regression test was found in backend/test inventory. Existing GAP-0083 acceptance still requires mixed valid/foreign item-ID tests and rollback tests.

## Existing findings revalidated — no new IDs
- **GAP-0046 P1:** same-company DB relational integrity; employee expense claim creation and Performance child-to-cycle/employee references remain relevant examples.
- **GAP-0027 P1:** Asset return's active allocation employee company check remains incomplete.
- **GAP-0083 P1:** Expense approval item-to-claim binding and multi-write atomicity remain open.
- **GAP-0084 P2:** Asset branch ownership validation remains open.
- **GAP-0105 P2:** Training trainer_employee_id and target_dept_id ownership validation remains open.
- **GAP-0133 P2 / GAP-0134 P2:** Performance appraisal and goal-weightage concurrency remain open.
- **GAP-0135 P2:** Asset allocation lifecycle atomicity/concurrency remains open.
- **GAP-0026:** Training selected ownership paths have source guards and focused tests; status remains Fixed — Awaiting CI/E2E verification, not closed by this static pass.

## Test and execution limits
- Existing dedicated test files found: Training, Performance and Assets ownership tests. No dedicated Expenses ownership/transaction test file was found in the inspected backend/test inventory.
- No tests were executed. Static test source is not evidence of current-head passing CI.
- No authenticated HTTP/browser requests, server boot, database/catalog query, SQL/migration, Prisma generation, deployment, customer data, or provider operation was performed.

## Disposition
- New GAP IDs: **none**. Existing records capture each active issue; the Employee exit service route exposure remains unverified/dormant in the inspected standard route tree.
- No application source, test, Prisma schema or SQL changed; documentation-only audit record; copyAllowed=false; protected main untouched.
- Employee, Training, Performance, Assets and Expenses remain Not Assessed for formal module sign-off. GAP-0002 and the PostgreSQL/migration/backup P0 gates remain release blockers.

## Next recommended audit
Continue with Compliance, onboarding and import/export workforce references, then reconcile the 82-model expected-reference manifest against every active writer and reader. Keep dormant service code separate from mounted endpoint findings and map repeated same-company FK weaknesses to GAP-0046.
