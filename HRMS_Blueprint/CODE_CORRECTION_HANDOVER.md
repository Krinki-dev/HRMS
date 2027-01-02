# HRMS Code Correction Handover

**Last updated:** 2027-01-01  
**Repository:** `Krinki-dev/HRMS`  
**Working branch:** `audit/platform-admin-and-deployment-readiness-2026-12-31`  
**PR:** #35 — open/draft; do not merge without explicit owner approval.  
**Latest source/test head:** `2bcfdf400dfb906900fb45f2cff36b53bbe64eeb`

## Operating instruction

This is a code-correction phase, not an analysis phase. Use only the already completed audit evidence and the established sequence. Do not rediscover defects, create new GAP IDs, redesign features or start unrelated work. Process one GAP at a time. Update this handover and the Master GAP Register after each meaningful batch.

Owner authorization (2026-12-31): tests, builds, Prisma commands and runtime/database trials are authorized only in disposable PostgreSQL environments with dummy data, including automatic CI. Do not manually dispatch/rerun workflows unless separately requested. Production/customer database access, live migrations, deployment, DNS/SSL/provider/payment actions, destructive operations and customer-data actions remain unauthorized. Report CI only when observed at the exact code head.

Never modify `main`, merge PR #35, create another branch or PR, or discard legacy history.

## Canonical project documents

- Master GAP Register: `HRMS_Blueprint/41_CONSOLIDATED_MASTER_GAP_REGISTER.md`
- Session rules: `HRMS_Blueprint/00_CHATGPT_SESSION_START_RULES.md`
- Supporting deployment audit: `HRMS_Blueprint/46_PLATFORM_ADMIN_AND_DEPLOYMENT_READINESS_AUDIT.md`
- This handover: `HRMS_Blueprint/CODE_CORRECTION_HANDOVER.md`

## Execution sequence

Proceed serially, one GAP at a time:

1. GAP-0003 — PostgreSQL clean-install/release baseline and adoption foundation.
2. GAP-0002 — Operational tenant isolation / RLS (architecture-dependent work must follow the existing owner-approved design; stop if an unapproved material decision is required).
3. GAP-0102 — model/reference inventory and ownership mapping.
4. GAP-0068 — Global Person Identity and multi-company membership.
5. GAP-0004 — automated paid tenant promotion, copy/reconciliation/cutover/rollback.
6. GAP-0005 — provisioning recovery.
7. GAP-0006 — owner-paused; do not resume unless the owner explicitly lifts the pause.
8. GAP-0042 — customer-owned PostgreSQL connectivity.
9. Cross-module security/access residuals: GAP-0166, GAP-0169, GAP-0171, GAP-0176, GAP-0177 and related existing security work.
10. HR policy workflows: GAP-0073, GAP-0170.
11. Payroll/statutory: AUD-PAY-001–019 and AUD-COMP-001–004.
12. Employee lifecycle / HR operations: GAP-0208 and remaining already-recorded Employee/Attendance/Leave findings.
13. Expenses: GAP-0201–0203.
14. Performance: GAP-0204–0205.
15. Training: GAP-0206–0207.
16. Assets: GAP-0209 and remaining already-recorded Asset findings.
17. Documents: GAP-0210–0211.
18. Settings: GAP-0212.
19. Recruitment: AUD-REC-001–002.
20. Platform residuals: GAP-0013, GAP-0014, GAP-0019, GAP-0031, GAP-0075, GAP-0078, GAP-0093, GAP-0150, GAP-0151, GAP-0160 and other existing register entries.

This is the execution order, not permission to bypass prerequisites. Keep completed/superseded/held/blocked GAPs visible in the ledger; do not re-edit source-corrected items without recorded residual evidence.

## Current position — Batch 222

**Active GAP:** GAP-0002 — Operational tenant isolation / RLS.  
**Latest source correction commit:** `89442bb149ed34ac820546c37347ce9881979c63`  
**Latest branch head before documentation refresh:** `95251f3cbef76d1d3aabee9ed9ba7742bcc30d39`

### Completed in Batch 217
- Corrected the stale Central manifest count assertion in `backend/test/migration-manifests.test.js` from 20 to 22.
- Created this handover and recorded the owner's sequential code-only workflow.

### Completed in Batch 218
- Corrected the Central direct migration URL variable contract.
- Split Central and Operational schema configuration and added regression coverage.

### Completed in Batch 219
- Added atomic empty-Central bootstrap from `backend/prisma/central_schema.sql`.
- Added empty-Operational bootstrap from a PostgreSQL baseline generated from the current Prisma schema, applied under the target schema's transaction-scoped `search_path`.
- Both targets apply their ordered versioned manifests (22 Central, 15 Operational) through checksum-protected migration history.
- Expanded schema fingerprinting to include RLS/policies, triggers, routines, grants/default privileges, extensions, sequences, views/materialized views, partitions and custom types.
- Added explicit populated-schema adoption with exact fingerprint, migration-version and ledger validation. Unknown/non-empty schemas are not auto-adopted. Direct migration runner now rejects an unbaselined schema before creating metadata tables.
- Added fail-closed ledger checks for known migration names, checksum equality, complete baseline prefix and no out-of-order history.
- Added release environment validation, direct/runtime database-name parity checks and read-only Central target-tier preflight before schema writes.
- Shared/dedicated-schema managed targets use `OPERATIONAL_DIRECT_URL`; production ready dedicated-database targets are blocked until a separate per-target migration credential contract exists.
- Deprecated legacy `npm run migrate` as a fail-closed no-op; only the explicit `npm run migrate:release` runs the multi-target release sequence.
- Updated the migration README, baseline rollout plan, Master GAP Register, platform audit and session rules. No new GAP ID was created.

### Exact-head disposable CI evidence
All four workflows passed on code head `0159edb256f50bb0e12a85ce08b50f813f0ac4d6`:

- Backend Tests — run `53004296183`: **1,165 passed, 0 failed, 1 skipped**.
- Frontend Build — run `53004296205`: **Passed**.
- Tenant PostgreSQL Baseline Generation — run `53004296240`: **Passed**.
- Tenant Migration PostgreSQL Integration — run `53004296350`: **Passed**.

Backend disposable PostgreSQL coverage includes clean Central/Operational bootstrap and repeat-run safety, injected migration-failure rollback/replay, populated-schema fingerprint mismatch refusal, successful reviewed adoption of a fixture containing RLS, trigger/function, grants, sequence, view and custom type, plus existing migration idempotency and Central RLS upgrade/fresh-install fixtures.

### Remaining release boundary
- **AUD-DEPLOY-002 remains separate/open:** per-target migration credentials for dedicated/customer-managed databases are not implemented. Production preflight rejects these targets rather than falling back to runtime credentials. Cross-target release atomicity/recovery and production migration-role review remain separate release-governance work.
- No production/customer database, live infrastructure or customer data was accessed. No production migration, deployment, DNS/SSL or provider operation was performed. PR #35 remains open/draft and unmerged.
- GAP-0003 code correction and disposable acceptance are complete for the canonical baseline path. Do not claim production readiness. GAP-0002 is the next sequence item; do not mix it into this completed GAP-0003 batch.

## Next chat resume instruction

Read this file, then read the current Master GAP Register and the latest Session Rules section. Refresh the PR #35 branch HEAD and current blob SHAs before any write. Treat GAP-0003 source correction as complete for the tested baseline path; preserve its separate production release blockers. When continuing, start GAP-0002 as the next serial item and do not reopen GAP-0003 absent new recorded evidence or owner instruction. Do not repeat analysis or ask the owner to restate these instructions.


### Completed in Batch 220 — GAP-0002

- Added same-company composite foreign keys from Shift Swap requests to requester/target employees and requester/target shifts.
- Added the corresponding Prisma compound relations and the (company_id, id) unique key for shifts.
- Added Operational migration 20270101000000_shift_swap_company_integrity.sql and registered it as migration 16. The migration is guarded for clean-install baseline compatibility and fails closed if existing rows violate company ownership.
- Added regression assertions to backend/test/migration-manifests.test.js.
- Changed paths: backend/prisma/schema.prisma, backend/db-migrations/operational/manifest.json, backend/db-migrations/operational/20270101000000_shift_swap_company_integrity.sql, backend/test/migration-manifests.test.js.
- No tests, Prisma validation/generation, build, CI, database connection or migration were run manually. Automatic CI status must be checked at the exact updated head.
- GAP-0002 remains OPEN / P0. This is one referential-integrity correction only; it does not close the 91-model matrix or implement Operational RLS.

## Next correction step

Continue GAP-0002 only. Use the existing recorded findings to make the next architecture-neutral source correction; do not implement tenant-specific runtime credentials or Operational RLS context until the owner-approved runtime-role design is explicitly confirmed. Do not advance to GAP-0102 or any later GAP.


### Completed in Batch 221 — GAP-0002

- Added `company_id` to `regularization_requests` and a composite FK to `employees(company_id, id)`.
- Added the Operational migration `20270101003000_regularization_company_integrity.sql`, registered as migration 17. It backfills from the employee parent, fails closed on orphaned or cross-company data, and enforces NOT NULL plus the composite FK.
- Updated Prisma relations, Attendance regularization create/list/approve/reject operations, notification lookup, schema-contract tests, employee-binding tests, PostgreSQL ownership integration fixture and migration-manifest assertions.
- Source commit: `26c5b8454bbf016a8337a8e03b582878f2ba0f48`; test-assertion follow-up: `95251f3cbef76d1d3aabee9ed9ba7742bcc30d39`; company-scoped duplicate-check follow-up: `32b765155f95e1b8532cbd11ecd4009455978822`.
- Automatic CI status is not yet established for this new head. No manual test, Prisma validation/generation, build, CI dispatch, database connection or migration execution has been performed in this batch. No production/customer database or infrastructure was accessed.
- GAP-0002 remains OPEN / P0. The 91-model matrix, Operational RLS, least-privileged runtime-role proof and adversarial two-company coverage remain outstanding.

## Next correction step

Continue GAP-0002 only. The next bounded architecture-neutral correction should be selected from the remaining recorded employee-owned scalar-only findings (payroll bonuses, FnF settlements, TDS declarations or expense claims), after checking its existing service and migration paths. Do not implement tenant-specific runtime credentials or Operational RLS context without explicit owner approval of that design. Do not advance to GAP-0102 or any later GAP.

- Final regression follow-up commit `029038cc98348b5c78dca61011ff34bf09faf45a` aligns the compare-and-set test with the company-bound lookup and asserts `company_id` in the approval write.


### Completed in Batch 222 — GAP-0002

- Added required company ownership and composite same-company employee/leave-type foreign keys to `leave_encashments`, plus an employee-bound payslip FK.
- Added and registered `20270101010000_leave_encashment_company_integrity.sql` (Operational manifest count 18); invalid existing data fails closed.
- Updated Payroll service predicates, PostgreSQL integration tests, model ownership inventory and verification matrix. `leave_encashments` is Direct company_id / NEEDS_RECHECK, not VERIFIED.
- Source commit: `89442bb149ed34ac820546c37347ce9881979c63`. GAP-0002 remains OPEN / P0. Do not implement RLS/runtime roles without explicit approval. Continue only from existing employee-owned scalar findings; do not move to GAP-0102.


- Batch 222 follow-up commit `14295e8162487b3e13b66ddd0d58208e07b40c10` restores the payroll delete-run fixture's next-run setup after converting invalid encashment inserts into database-constraint rejection assertions. The ownership inventory now also classifies the Batch 221 `regularization_requests` correction as Direct company_id; both models remain NEEDS_RECHECK.


### Batch 222 verification-ledger follow-ups

- `14295e8162487b3e13b66ddd0d58208e07b40c10`: restored the next-run setup in the Payroll integration fixture after invalid encashment writes were changed to database-constraint rejection tests.
- `f80db633e257523d0ee3421b35e66d2ae119fda9`: reconciled the 91-model schema ownership inventory so `regularization_requests` is Direct company_id / NEEDS_RECHECK and `leave_encashments` is Direct company_id / NEEDS_RECHECK.
- `a5bb820c17d84466c6055e08ea958b85efcf8840`: reconciled the executable tenant-migration scope manifest, the physical Prisma relation manifest/snapshot (81 Operational relations), and the logical cross-reference evidence. Direct company-scoped count is now 42; inherited count 36; schema ownership inventory's unlinked count 13 (including the root `companies` table in that test's classification).
- No exact-head CI workflow run was available. No local tests, Prisma validation/generation, build, disposable database connection or migration execution was performed in this batch. The PostgreSQL integration cases are updated but remain unexecuted here.


### Clean-baseline FK naming follow-up

- Commit `c14b12504ac1e61580b063e6aa6b448d8ceb059f` adds explicit Prisma `map` names to the Batch 220 Shift Swap and Batch 221–222 ownership relations so the generated clean-install baseline uses the same constraint names as their additive Operational migrations. This prevents those migration guards from adding duplicate equivalent FKs on a clean baseline.
- Updated the schema blob pins in both tenant-migration model/relation manifests to the new Prisma schema blob. No tests or Prisma validation were run locally; exact-head CI remains unavailable.


### Batch 223 — GAP-0002 Payroll Bonus company ownership correction (2027-01-01)

- Added mandatory `company_id` to `payroll_bonuses` and composite Prisma/PostgreSQL FKs to `payroll_runs(company_id, id)` and `employees(company_id, id)`. The additive migration `20270101013000_payroll_bonus_company_integrity.sql` backfills company ownership only from the referenced payroll run and fails closed for missing or cross-company run/employee references. Operational migration manifest count is now 19.
- Payroll process, add/remove bonus and delete-run paths now carry company ownership through reads and writes; integration fixtures now assert that invalid cross-company bonus inserts are rejected by PostgreSQL.
- Reconciled tenant scope/relation manifests, the 91-model inventory and verification matrix. `payroll_bonuses` is now Direct company_id / NEEDS_RECHECK. Inventory is 43 direct / 36 inherited / 12 unlinked; Operational Prisma relation count is 83. The 91-model inventory includes root `companies` in the unlinked bucket.
- Corrected two Prisma FK map assignments: `employee_photo_consents` now maps to `employee_photo_consents_employee_fk`, and `regularization_requests` maps to `regularization_requests_company_employee_fk`. Updated schema blob pins.
- Source commits include schema `347a2bae98944217c0d91db7cc6084cc9fb17987`, migration/manifest `c59523f40e05d0dab4ed607162f462b4bdf7daf2` / `8f134a437474b67731281cf4cd4ba49a6651c1fb`, Payroll service `3dce213d46d5d54d3630f4e2757e8ce5a64f10d9`, integration tests `2591064b348552207a2aad3e5f4595313af7ed2d`, and manifest/test/docs follow-ups through `a4a84624787bd97be3bb22e6b7551dc476f9a27a`; final session handover and Payroll comment cleanup commits are `0bdc8f5c37c043225a21dd4e89d37ade3e10dc3a` and `7d168ebfd5e30663c9a149e767dac6613d8789e3`.
- A prior exact-head CI failure exposed the Shift Swap migration's unique-index guard: clean Prisma baselines create `shifts_company_id_id_key` as an index, while the migration checked only `pg_constraint`. Commit `9e2a9f7045a27ef5a186ae3c7a4f8e235b85064a` changed it to `CREATE UNIQUE INDEX IF NOT EXISTS`. Automatic CI on that intermediate commit was observed in progress; it is not evidence for the later Batch 223 head.
- Exact-head CI for the current Batch 223 source is not yet verified. Do not claim tests passed until the four automatic workflows complete on the exact final HEAD. GAP-0002 remains OPEN/P0; RLS/runtime-role design is still not approved. No production/customer DB, manual migration, deployment or infrastructure action was performed.

### Batch 224 — GAP-0002 TDS declaration company ownership correction (2027-01-01)

- Added mandatory `company_id` to `tds_declarations`, the composite Prisma relation/FK to `employees(company_id, id)`, and the additive Operational migration `20270101020000_tds_declaration_company_integrity.sql` (manifest count 20). Existing orphaned or cross-company employee references fail closed; company ownership is backfilled only from the referenced Employee.
- TDS self-service reads, existing-row lookup, update, return lookup and create now carry the authenticated `company_id` in addition to the validated active Employee. Added positive create/update unit assertions and a migration idempotency CI step.
- Reconciled tenant-migration model scope, Prisma relation and logical-reference manifests, model inventory tests and the 91-model matrix. TDS is Direct company_id / NEEDS_RECHECK. Matrix counts: 44 direct / 36 inherited / 11 unlinked; executable tenant model scope: 44 direct / 40 dependent / 1 keyed / 3 global-reference / 2 retained-shared / 1 root; Operational Prisma relation count: 84.
- Batch 223 regression follow-ups: Shift Swap's clean-baseline unique index guard now uses `CREATE UNIQUE INDEX IF NOT EXISTS`; attendance regularization and payroll bonus regression assertions were aligned with company-bound predicates; migration counts were corrected; the multi-hop leave-encashment fixture now includes `company_id`; the manual-accrual assertion uses the IST year to avoid UTC/IST year-boundary drift.
- Exact-head automatic CI is running/queued on `00dccf13b2f4eddbedc1f549a0d204a7586c8849`: Backend Tests #5638, Frontend Build #2557, Tenant PostgreSQL Baseline Generation #1463, Tenant Migration PostgreSQL Integration #4979. Do not claim success until all four complete on the exact final HEAD.
- GAP-0002 remains OPEN / P0. `tds_declarations` remains NEEDS_RECHECK, not VERIFIED. Operational RLS and runtime-role architecture remain unapproved; do not implement them. No production/customer database, migration execution, deployment or infrastructure action was performed.
- Next candidate: active `expense_claims` ownership boundary. Keep `fnf_settlements` dormant/unmounted unless a mounted caller is established. Continue GAP-0002 only; do not advance to GAP-0102.

### Batch 224 follow-up — clean-baseline index naming and CI checkpoint

- The TDS composite index now has an explicit Prisma `map: "tds_declarations_company_employee_idx"` matching the additive SQL migration. The model/relation manifest schema blob pins were refreshed; clean Prisma baselines and migration replay therefore use the same index name without creating an equivalent duplicate index.
- Latest code commit: `0e99d9dd8662e3048ab5b918742f5ef20ecfb6a4`; documentation/pin commit: `abcfa2cb1b4dfe7b2ed83d303630a4dc9edd9334`. Automatic exact-code-head CI was queued at last poll: Backend Tests #5642, Frontend Build #2561, Tenant Migration PostgreSQL Integration #4983, Tenant PostgreSQL Baseline Generation #1467. Older runs on code head `00dccf13b2f4eddbedc1f549a0d204a7586c8849` had Frontend Build and Baseline Generation pass, while Backend Tests and Tenant Migration Integration were still running; those are not final-head certification.
- Continue GAP-0002 only. The next active employee-owned scalar candidate is `expense_claims`; inspect its mounted reader/writer and payslip linkage before changing schema. `fnf_settlements` remains dormant/unmounted in the available source evidence. Do not implement RLS/runtime-role design without owner approval, and do not run production/customer migrations or deployments.

### Batch 224 route-inventory correction — FnF is active, not dormant

- Correction to the preceding note that called `fnf_settlements` dormant/unmounted: the current branch's `backend/modules/employees/employees.routes.js` mounts GET preview and POST finalize/approve/payment routes (lines 271–274) to `employees.exit.controller`, which calls `employees.exit.service`. The older Phase 72 disposition is superseded by this current route evidence.
- `fnf_settlements` is an active Employee Exit/Payroll data path. It is the next GAP-0002 ownership correction after TDS; bind the settlement's company and employee, its Exit to the same employee, and optional Payslip to the same employee. Update all mounted service paths, asset FnF recovery lookup, PostgreSQL integration fixtures, model/relation manifests and handover.
- `expense_claims` remains a later active candidate. Do not mark FnF dormant or skip it based on the older audit note. GAP-0002 remains OPEN/P0; no RLS/runtime-role architecture approval is inferred.

### Batch 225 — GAP-0002 active Employee Exit / FnF ownership correction (2027-01-01)

- Reconciled the active route tree: `employees.routes.js` mounts FnF preview, finalize, approve and payment endpoints to `employees.exit.controller` / `employees.exit.service`. The earlier Phase 72 dormant disposition is superseded.
- Added mandatory `company_id` to `fnf_settlements`; composite PostgreSQL/Prisma constraints bind (1) settlement company + employee to `employees(company_id,id)`, (2) settlement exit + employee to `employee_exits(id,employee_id)`, and (3) optional payslip + employee to `payslips(id,employee_id)`. Added mapped unique/index names and the additive migration `20270101023000_fnf_settlement_company_integrity.sql` (Operational manifest count 21). Migration fails closed for orphaned or cross-employee legacy references.
- Updated mounted Employee Exit service settlement lookup, create, approve and payment CAS predicates to include authenticated company; updated the asset FnF recovery lookup and the legacy lifecycle helper's settlement read/write paths. Existing separation-of-duties and state-transition rules remain intact.
- Reworked restricted-role PostgreSQL integration coverage: DB rejects cross-company employee/exit settlement and foreign-employee payslip linkage; same-company create → approve → pay remains exercised. Updated unit tests, asset recovery tests, migration manifest assertions and a CI double-apply idempotency step.
- Reconciled tenant migration model, schema-relation and multi-hop reference manifests. `fnf_settlements` is Direct company_id / NEEDS_RECHECK. Current 91-model matrix: 45 direct / 36 inherited / 10 unlinked; executable model-scope counts: 45 direct / 39 dependent / 1 keyed / 3 global-reference / 2 retained-shared / 1 root; Operational Prisma relation count: 87.
- Exact code commit `d51f683dc9f9fe38fd6525eea090c09606538bcf` has automatic CI queued at last poll: Backend Tests #5668, Frontend Build #2587, Tenant PostgreSQL Baseline Generation #1493, Tenant Migration PostgreSQL Integration #5009. No pass/fail conclusion yet. Earlier TDS Backend Tests failure was a compliance integration fixture missing the newly required `company_id`; the fixture now supplies the employee's Company B ID and is included in this exact-code-head CI.
- GAP-0002 remains OPEN / P0; no model is promoted to VERIFIED. Operational RLS/runtime-role architecture remains unapproved. No production/customer DB, migration execution, deployment or infrastructure action was performed.
- Next active scalar-only candidate after FnF is `expense_claims`; inspect all mounted service and receipt/reimbursement paths, including optional payslip pairing. Continue GAP-0002 only; do not switch to GAP-0102.

### Batch 226 — GAP-0002 Expense Claim company ownership correction (2027-01-01)

- Added mandatory `company_id` to `expense_claims`; composite PostgreSQL/Prisma FK binds (company_id, employee_id) to `employees(company_id,id)`, and optional (payslip_id, employee_id) to `payslips(id,employee_id)`. Added mapped indexes and additive migration `20270101030000_expense_claim_company_integrity.sql` (Operational manifest count 22). Existing orphaned/cross-company employee or cross-employee payslip references fail closed.
- Updated mounted expense list/detail/create/approve/reject/delete and receipt-ownership paths to include the authenticated company in database predicates. Claim item operations remain behind the company-validated parent claim.
- Added PostgreSQL integration assertions that direct cross-company claim inserts and foreign-employee payslip links are rejected; updated model/relation/reference manifests, inventory tests and 91-model matrix. `expense_claims` is Direct company_id / NEEDS_RECHECK. Current matrix: 46 direct / 36 inherited / 9 unlinked; executable scope counts: 46 direct / 38 dependent / 1 keyed / 3 global-reference / 2 retained-shared / 1 root; Operational Prisma relation count: 89.
- The prior Batch 225 exact-head CI had Frontend Build, Tenant PostgreSQL Baseline Generation and Tenant Migration PostgreSQL Integration pass; Backend Tests failed because the synthetic multi-hop fixture omitted new direct `company_id` columns on `fnf_settlements` and `expense_claims`. The fixture now supplies both columns and the correct company ID in commit `a7426714a23fd2857105ca36e5386ed0d9de3409`. A fresh exact-head CI result is not yet available; do not claim Backend Tests passed.
- GAP-0002 remains OPEN / P0; these models remain NEEDS_RECHECK, not VERIFIED. RLS/runtime-role architecture remains unapproved. No production/customer DB, migration execution, deployment or infrastructure action was performed.
- Next candidate is not selected yet: inspect the remaining unlinked employee-related models and prove their mounted call paths before changing them. Continue GAP-0002 only; do not switch to GAP-0102.

### Batch 226 verification checkpoint — exact code head passed

- Exact code commit `a7426714a23fd2857105ca36e5386ed0d9de3409` passed all four automatic workflows:
  - Backend Tests — run #5685, success.
  - Frontend Build — run #2604, success.
  - Tenant PostgreSQL Baseline Generation — run #1510, success.
  - Tenant Migration PostgreSQL Integration — run #5026, success.
- Backend Tests included the full Operational clean-install baseline/manifest verification, idempotency replay of the TDS, FnF and Expense Claim migrations, and the backend test suite. Tenant Migration PostgreSQL Integration passed with the direct company columns in the synthetic multi-hop fixtures.
- Documentation-only commits after `a7426714...` do not change the tested code. Do not treat this as production migration or deployment approval.

### Batch 226 — GAP-0002 Expense Claim company ownership correction (2027-01-01)

- Added mandatory `company_id` to `expense_claims`; Prisma/PostgreSQL composite FK binds (`company_id`, `employee_id`) to `employees(company_id,id)`. Optional (`payslip_id`, `employee_id`) is bound to `payslips(id,employee_id)`. Mapped names and supporting indexes are aligned.
- Added additive migration `20270101030000_expense_claim_company_integrity.sql`; it backfills from the employee, fails closed on orphaned or mismatched employee/payslip references, then enforces NOT NULL and composite FKs. Operational migration manifest now contains 23 migrations.
- Updated mounted Expense service list/detail/create/approve/reject/delete/receipt ownership paths to include authenticated company_id. HR-scoped lists now filter claims by company and visible employee IDs; claim create persists company_id; status transitions use conditional company-bound writes. Existing item-level claim ownership checks and receipt validation remain in place.
- Added restricted-role PostgreSQL integration assertions for cross-company Employee and foreign-employee Payslip rejection, while retaining existing same-company positive controls, receipt validation, employee visibility, claim-item substitution and approval/rejection checks. Migration manifest tests and CI double-apply idempotency step include the new migration.
- Updated tenant model-scope, Prisma relation and multi-hop reference manifests and the 91-model verification matrix. `expense_claims` remains NEEDS_RECHECK, not VERIFIED. Matrix: 47 direct / 35 inherited / 9 unlinked; executable scope manifest: 47 direct / 37 dependent / 1 keyed / 3 global-reference / 2 retained-shared / 1 root; Operational Prisma relation count 89.
- Exact PR head `a14f66d16c0e25a583018ae313d20d50e60aec4f` has all four automatic CI workflows successful: Backend Tests #?; Frontend Build; Tenant PostgreSQL Baseline Generation; Tenant Migration PostgreSQL Integration. This head includes the Batch 226 Expense changes and later same-branch schema/manifest reconciliation. No failing or pending workflow was reported at this exact head.
- GAP-0002 remains OPEN / P0. No model is promoted to VERIFIED. RLS/runtime-role architecture remains unapproved. No production/customer DB, migration execution, deployment or infrastructure action was performed.
- Next in-scope candidates remain under GAP-0002; inspect the current schema and mounted paths before selecting the next scalar-reference model. Continue this GAP only; do not switch to GAP-0102.

### CI checkpoint clarification for Batch 226

- The four CI workflows were confirmed successful on code head `a14f66d16c0e25a583018ae313d20d50e60aec4f`: Backend Tests, Frontend Build, Tenant PostgreSQL Baseline Generation and Tenant Migration PostgreSQL Integration.
- The subsequent documentation-only handover commits move PR #35 to `f5358d95b565f34692a33488b981431dff2d32bc`. Automatic workflows for this newer exact PR head are queued/in progress at the current checkpoint; do not treat the earlier green result as final-head certification.

### Batch 227 — GAP-0002 Employee Salary company-integrity correction (2027-01-01)

- Added mandatory `company_id` to `employee_salaries`. Prisma/PostgreSQL composite FKs bind (`company_id`, `employee_id`) to `employees(company_id,id)` and (`company_id`, `salary_structure_id`) to `salary_structures(company_id,id)`. Added the mapped composite unique index on Salary Structures and mapped FK/index names aligned with the additive SQL migration.
- Added `20270101040000_employee_salary_company_integrity.sql`; it backfills company ownership from Employee, fails closed for orphaned Employee/Salary Structure references and cross-company pairings, then enforces NOT NULL, composite indexes and both FKs. Operational migration manifest count is now 24.
- Updated Payroll salary assignment/read/count/update/delete/LOP lookup paths, Employee lifecycle salary-revision close/create paths, and Attendance overtime salary lookup to persist/filter the authenticated company_id. Existing salary structure and Employee ownership checks remain defense in depth.
- Updated PostgreSQL integration fixtures and adversarial cases: cross-company salary/structure links now fail at the DB boundary; same-company promotion salary revision and normal payroll/attendance paths remain covered. Updated salary structure unit predicates, model ownership inventory, migration/relation/multi-hop manifests, migration-count tests and CI migration double-apply idempotency.
- 91-model matrix now records 48 direct / 34 inherited / 9 unlinked; executable model scope manifest: 48 direct / 36 dependent / 1 keyed / 3 global-reference / 2 retained-shared / 1 root; Operational Prisma relation count 91. `employee_salaries` remains NEEDS_RECHECK, not VERIFIED. No model has been promoted to VERIFIED.
- Exact PR #35 head `a1e021bd8db446a479213f76107e9e03b7d345df`: all four automatic CI workflows passed — Backend Tests run 5744, Frontend Build run 2663, Tenant PostgreSQL Baseline Generation run 1569, Tenant Migration PostgreSQL Integration run 5085. This head includes the Batch 227 schema, migration, service, test and manifest corrections.
- GAP-0002 remains OPEN / P0. RLS/runtime-role architecture remains unapproved. Only disposable CI PostgreSQL databases were used; no production/customer database migration, deployment or infrastructure action was performed.
- Continue GAP-0002 only. Next candidate selection must follow a fresh scan of remaining active model paths; do not switch to GAP-0102.

### Batch 228 — GAP-0002 Leave Balance and Leave Application ownership correction (2027-01-01)

- Added mandatory `company_id` to `leave_balances` and `leave_applications`. Composite Prisma/PostgreSQL FKs bind each row's company + employee and company + leave type to the same-company parent. Leave Applications additionally bind optional (`leave_type_id`, `policy_version_id`) to a version belonging to that exact Leave Type.
- Added additive migration `20270101050000_leave_balance_application_company_integrity.sql`. It backfills company_id from Employee, fails closed for orphan/cross-company Employee or Leave Type references and policy-version/leave-type mismatch, then enforces NOT NULL, indexes and five composite FKs. Operational migration manifest count is now 25.
- Updated Leave service dashboard/list/calendar/apply/approve/reject/cancel/correct/read/accrual/balance adjustment paths to include company_id. Updated Attendance comp-off accrual, Payroll leave deductions and Employee Exit/FnF leave balance reads. Existing employee/leave-type parent locks and policy snapshot checks remain.
- Updated PostgreSQL fixtures and tests for direct DB rejection of cross-company Employee/Leave Type links and cross-Leave-Type policy snapshots; retained same-company leave lifecycle, manual accrual, transactional rollback, dashboard isolation and attendance/FnF/Payroll controls. Updated migration inventory, Prisma relation inventory, compound reference manifest, 91-model matrix and migration idempotency CI step.
- Matrix: 50 direct / 32 inherited / 9 unlinked. Executable model scope manifest: 50 direct / 34 dependent / 1 keyed / 3 global-reference / 2 retained-shared / 1 root. Operational Prisma relation count 96. `leave_balances` and `leave_applications` remain NEEDS_RECHECK, not VERIFIED; `leave_policy_versions` remains inherited and NEEDS_RECHECK.
- Exact PR #35 code head `6a98e7a102a597aabae628f9f07e8f3f57fd1604`: all four automatic CI workflows passed — Backend Tests #5774, Frontend Build #2693, Tenant PostgreSQL Baseline Generation #1599, Tenant Migration PostgreSQL Integration #5115. This exact head includes Batch 228 schema, migration, service, fixtures, manifest and test changes.
- GAP-0002 remains OPEN / P0. RLS/runtime-role architecture remains unapproved. Only disposable CI PostgreSQL databases were used; no production/customer database migration, deployment or infrastructure action was performed.
- Continue GAP-0002 only. Re-scan remaining active scalar/reference paths before selecting the next correction; do not switch to GAP-0102.


### Batch 229 — GAP-0002 Employee Shift and Shift Swap override company ownership (2027-01-01)

- Added direct `company_id` ownership to `employee_shifts` and `employee_shift_overrides`. Composite Prisma/PostgreSQL foreign keys bind standing assignments to the same-company Employee and Shift; overrides additionally bind to the same-company source Shift Swap Request and its employee/shift pairing.
- Added `20270101060000_employee_shift_company_integrity.sql`; the Operational migration manifest now contains 26 ordered migrations. Orphaned, cross-company and mismatched override references fail closed.
- Updated Settings shift assignment writes, Employee soft-delete assignment closure, and Attendance, Leave and Payroll shift readers to bind to authenticated company ownership. The restricted-role PostgreSQL integration coverage rejects cross-company assignments and checks that Attendance/Leave readers ignore foreign shifts.
- Reconciled the 91-model inventory to 52 direct / 30 inherited / 9 unlinked. Both shift models remain NEEDS_RECHECK; no model is promoted to VERIFIED. The canonical model matrix and Master GAP Register were updated.
- Regression follow-up commit: `2bcfdf400dfb906900fb45f2cff36b53bbe64eeb`. It updates the stale company-scoped test predicates, the Shift Swap negative fixture's duplicate employee/date pair, both migration count assertions (25→26), the executable ownership classification and corresponding model matrix/register evidence.
- Automatic Backend Tests #5790, Frontend Build #2709, Tenant PostgreSQL Baseline Generation #1615 and Tenant Migration PostgreSQL Integration #5131 were running/queued when this handover note was written. No workflow was manually dispatched or rerun. Do not claim final CI success until all four finish on the exact source/test head.
- GAP-0002 / Issue #18 remains OPEN / P0. Operational RLS/runtime-role architecture remains unapproved; do not implement it without owner approval. No production/customer database, live migration, deployment or infrastructure action was performed.
- Next action: observe the automatic CI result for the correction commit. If Backend Tests identifies further failures, correct those before selecting the next GAP-0002 model. Do not switch to GAP-0102.


### Owner decision 1 — GAP-0002 Operational RLS architecture (2027-01-01)

- **APPROVED: Option A — Automated Hybrid RLS + Tenant Runtime Roles.** This supersedes earlier statements in this document/register that the Operational RLS/runtime-role architecture was awaiting owner approval.
- Free/Trial tenants sharing a database/schema must use tenant-specific least-privileged PostgreSQL runtime roles with database-enforced RLS. Do not rely solely on a user-settable custom GUC or application predicates as the tenant-isolation boundary.
- Standard Paid tenants using separate schemas must use schema-limited runtime roles. Enterprise/Premium tenants using dedicated databases must use dedicated database credentials.
- Provisioning/administrative credentials must be separate from application runtime credentials. Role creation, rotation, revocation and connection-pool lifecycle/selection must be automated and fail closed.
- Runtime roles must not be SUPERUSER, BYPASSRLS, table owners of protected objects, or members of other tenants' runtime roles. Tenant-to-role binding and policy enforcement must be verified against actual PostgreSQL privileges and pooled/concurrent connection behavior.
- This is an architecture approval for source implementation and disposable dummy-data testing only. It does **not** authorize production/customer DB access, live grants/role changes, migrations, deployment or infrastructure changes. Those remain separately gated.
- GAP-0002 remains OPEN / P0 until all 91 model dispositions, ownership paths, actual role privilege checks, Operational RLS policies and adversarial two-company PostgreSQL tests are evidenced and accepted. Do not mark models VERIFIED without the full matrix evidence.

### Handover checkpoint after Owner Decision 1

- Decision 1 is now approved; proceed with GAP-0002 under the approved hybrid runtime-role/RLS architecture. Do not ask the owner to re-approve this architecture.
- First finish observing automatic CI for source/test head `f1e6e807ca99e09899f306494268800bff3961b0`; do not claim success until exact-head workflows are confirmed. Then continue the existing GAP-0002 sequence, tracing the remaining unlinked models and implementing the RLS/runtime-role design in source plus disposable tests.
- Next owner decision is **not** to be bundled with this one: production first Platform Admin bootstrap authority (AUD-PA-010 / AUD-BOOT-001) remains the next separate decision. Statutory reference-data ownership for `pt_slabs` and `lwf_rules` remains a later separate decision after source tracing.
- Keep PR #35 open/draft. No merge, production DB operation, live migration or deployment.

### Owner decision 2 — First Platform Admin bootstrap authority (2027-01-01)

- **APPROVED by owner: assistant-recommended Option A — one-time bootstrap with dual security approval.** The owner delegated technical architecture choices to the assistant's recommendations, with explicit priorities of product safety, legal-risk reduction and near-zero recurring cost.
- After the Central baseline is established, the first production Platform Admin must be enrolled through a separate, owner-authorized, one-time ceremony. Use an offline/CLI-generated, short-lived, single-use bootstrap token with anti-replay protection; verify the owner/authorized authority and registered email; require MFA and re-authentication; and require approval by an independent authorized security custodian.
- No public signup, hard-coded/default credential, reusable bootstrap secret or unilateral support-staff bootstrap. Record the initiating authority, approving custodian, identity/verification evidence references, token lifecycle, timestamps, outcome and relevant security events in immutable audit history. Do not place raw tokens or secrets in logs.
- Keep this production first-Platform-Admin ceremony distinct from tenant Super Admin recovery (GAP-0005) and emergency backup-key recovery. Do not reuse the development seed as a production bootstrap path.
- Prefer standard PostgreSQL/application cryptography, existing HRMS-controlled infrastructure and open-source components. Do not introduce a paid identity/KYC/security vendor or recurring per-admin service dependency unless a separate legal/security assessment proves it necessary and the owner approves it. MFA delivery/provider cost must be evaluated before implementation; provide a secure, low-cost option without weakening MFA or identity assurance.
- This is approval to implement and test the source design using disposable environments and dummy data only. It does **not** authorize production/customer database access, bootstrap execution, live credentials/role changes, deployment or infrastructure changes. Production launch remains gated on legal review, threat-model validation, operational runbooks and explicit release authorization.


### Batch 230 — GAP-0002 OTP explicit tenant/company ownership (2027-01-01)

- Added required `tenant_id` and `company_id` to Operational `otp_store`; added a company FK, an identifier/ownership CHECK and a composite lookup index. Prisma baseline and additive migration names are aligned.
- Added Operational migration `20270101070000_otp_store_tenant_company_integrity.sql` (manifest count 27). Existing OTP identifiers are parsed only when they match the exact generated UUID namespace; malformed, orphaned or mismatched records abort the migration for manual review rather than guessing ownership.
- OTP creation, resend cleanup, verification lookup, failed-attempt increment, attempt-limit cleanup and successful consume now include explicit tenant_id + company_id predicates in addition to identifier and purpose.
- Added OTP scope normalization tests, schema/migration contract tests and migration-manifest checks. Updated Operational model scope and 91-model verification matrix. `otp_store` is now Direct company_id / NEEDS_RECHECK; it is not marked VERIFIED.
- Exact-head CI must pass on the final commit before this batch is considered complete. Disposable CI/dummy data only; no production/customer database, live role/grant, migration execution or deployment.
- Continue GAP-0002 only. Next source-traced candidates: remaining unlinked tables and runtime-role/RLS implementation under the already approved hybrid architecture. Do not switch GAPs.


### Batch 230 verification — exact code head passed

- Exact code head: `3a2ce9a8cfe9a0c833b36337b372aa08ee739010`.
- Backend Tests — run `53117924986`, success: 1,171 passed, 0 failed, 1 skipped (1,172 total). The OTP tenant/company migration was applied twice successfully by the explicit idempotency step.
- Frontend Build — run `53117924909`, success.
- Tenant PostgreSQL Baseline Generation — run `53117924908`, success.
- Tenant Migration PostgreSQL Integration — run `53117924899`, success.
- The migration clean-install bootstrap, manifest replay and OTP migration idempotency checks passed on this exact code head. These are disposable CI database results only, not production migration/deployment authorization.
- GAP-0002 remains OPEN / P0; `otp_store` remains NEEDS_RECHECK, not VERIFIED. PR #35 remains Draft and unmerged.


## Batch 231 — GAP-0002 runtime-role credential contract (2027-01-01)

- Added Central migration `20270101100000_tenant_runtime_role_credentials.sql` and registered Central migration 23.
- Added distinct encrypted managed-runtime URL, role name, constrained role lifecycle status, generation counter, provision/rotation timestamps and non-secret error code to Central Prisma and canonical bootstrap schema.
- Kept managed runtime credentials separate from `db_url`; customer-managed database routing semantics are unchanged.
- This batch is a metadata/contract prerequisite only. It does not provision roles, grant database privileges, switch tenant runtime connections, or enable Operational RLS.
- Verification for this batch is pending automatic CI and PostgreSQL migration integration. No migration was executed against a live/customer database and no deployment was performed.
- Detailed record: `HRMS_Blueprint/cycles/CYCLE-01-231-RUNTIME-ROLE-CREDENTIAL-CONTRACT.md`.
- Next: add migration/bootstrap parity tests, then implement isolated provisioning service and two-tenant PostgreSQL role/RLS integration before routing activation.

- Follow-up to Batch 231: CI initially failed two manifest-count assertions (expected 22 vs actual 23 Central migrations). Corrected both tests and added `backend/test/tenant-runtime-role-contract.test.js` for Central schema-source parity and managed/customer URL separation. Follow-up CI is running on the current branch head; no success claim until all checks finish.
- Fresh-install parity follow-up: added `tenants_runtime_role_status_idx` to `backend/prisma/central_schema.sql` to match the upgrade migration and added an assertion in `backend/test/tenant-runtime-role-contract.test.js`. Latest code head for this correction is `24b017999c6ba12659cf7bffe70e2096ac037c14`; verification remains pending.


### Batch 232 — GAP-0002 managed runtime credential routing gate (2027-01-01)

- Integrated the owner-approved managed runtime-role credential contract into `resolveTenantStorageTarget` for platform-managed cloud tenants.
- Managed cloud tenants now route only when `runtime_role_status = ready`, an encrypted runtime URL and role name are present, the role name is a safe PostgreSQL identifier, and the decrypted connection URL username exactly matches the recorded role. Missing, pending, rotating, revoked, failed or mismatched credentials fail closed with non-secret error codes.
- The former shared platform cloud URL is no longer used as a fallback for managed tenant application traffic. This prevents tenant application pools from silently connecting with a privileged/shared platform credential.
- Customer-managed cloud (`db_url` present), external-cloud and local PostgreSQL paths retain their separate existing configuration, allowlist and TLS behavior; runtime-role credentials are not substituted into customer-owned connections.
- Production tenant lookup now selects only the three runtime credential fields required by the resolver. The encrypted URL remains internal to routing and is not copied into `req.tenant` or logs.
- Added resolver regression coverage for role-identity matching, unsafe role names, all non-ready lifecycle states, and refusal to fall back to the shared platform credential. Updated the Central runtime-role contract test to require resolver integration.
- This is a routing security gate, not role provisioning or RLS activation. Existing managed tenants remain blocked until the separately implemented automated provisioner writes a verified runtime credential and the complete Operational RLS policy set is in place. No production database, live role, grant, migration, deployment or infrastructure action was performed.
- Automatic GitHub CI is expected to run from this commit. Status: not checked or manually triggered in this batch; report it at the next checkpoint when available.
- GAP-0002 remains OPEN / P0. Continue GAP-0002 with the provisioning lifecycle and database-enforced RLS implementation; do not switch to GAP-0102.


### Batch 233 — GAP-0002 provisioning-credential separation and activation gate (2027-01-01)

- Added `tenantProvisioningConfig.js` to resolve managed-cloud schema provisioning only from the dedicated `TENANT_PROVISIONING_DATABASE_URL` setting. It validates PostgreSQL URL and schema identifier and never falls back to the tenant runtime/application URL.
- Updated initial registration schema preflight and seed path to use the provisioning-only identity for managed cloud. Customer-managed Local/External Cloud paths continue to use their separately configured customer connection.
- New managed-cloud tenant records enter runtime-role lifecycle state `pending`. Registration cannot activate a managed tenant while isolated runtime credentials have not been provisioned; it records a non-secret failure code, clears the provisioning lease, and returns an explicit 503. This is an intentional fail-closed gate, not a production operation.
- Added source regression coverage for dedicated provisioning URL selection, no application-URL fallback, schema identifier validation and PostgreSQL-only URL enforcement.
- No role was created, no grant or RLS policy was applied, no database migration was executed, and no production/customer database or infrastructure was accessed. No tests, builds, Prisma commands or CI workflows were manually run.
- Next bounded correction: implement the isolated managed runtime-role provisioner and its lease/idempotency/rollback lifecycle, then connect registration activation to successful provisioning. GAP-0002 remains OPEN / P0.


### Batch 234 — GAP-0002 dedicated-schema runtime-role provisioner (2027-01-01)

- Added `backend/shared/utils/tenantRuntimeRoleProvisioner.js` for managed Standard Paid tenants allocated to an isolated PostgreSQL schema. It uses deterministic tenant-bound role names, cryptographically generated credentials, a tenant marker to prevent unsafe role-name reuse, and post-provision privilege checks.
- Runtime roles are explicitly `NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT`; they receive only database CONNECT, schema USAGE, table DML and sequence privileges in their assigned schema. Default privileges are set for the schema owner. Role memberships and ownership are rejected.
- Added a five-minute Central lease and five-attempt ceiling, token-bound completion/failure transitions, encrypted runtime URL persistence, and idempotent recovery for a role carrying the exact HRMS tenant marker.
- Added Central migration 24 and aligned `central.prisma` and `central_schema.sql`. Added pure helper contract tests; no tests/builds/Prisma commands/CI were run.
- Shared-schema Free/Trial provisioning remains intentionally blocked until protected role-to-company mapping and complete Operational RLS exist. Customer-managed DBs and Enterprise dedicated DBs are untouched. The service is not yet wired to registration/background jobs, so no tenant is activated by this batch. No DB connection, role/grant execution, migration, production/customer data or infrastructure action occurred.
- GAP-0002 remains OPEN / P0. Next: shared-schema RLS identity mapping and full policy coverage, then lifecycle orchestration/activation integration.


### Batch 235 — GAP-0002 protected runtime-role identity foundation (2027-01-01)

- Added Operational migration `20270101120000_protected_runtime_role_identity.sql` with a protected `hrms_security.tenant_runtime_role_map` table binding each deterministic runtime login to one Central tenant UUID and one Operational company ID.
- Added `hrms_security.current_runtime_company_id()` as a `STABLE SECURITY DEFINER` function keyed only by PostgreSQL `session_user`, with fixed search path. Runtime roles cannot read or modify the mapping table. The helper does not trust caller-settable tenant GUCs.
- Added `tenantRuntimeIdentity.js` with strict tenant/company/role validation and idempotent binding. Conflicting mappings fail closed rather than being reassigned.
- Registered Operational migration 28 and added source-level regression coverage. No RLS policies are enabled yet: direct-table-only RLS would leave inherited and child tables unprotected. No tests/builds/Prisma commands/CI or database migrations were run; no database role/grant or production/customer operation occurred.
- GAP-0002 remains OPEN / P0. Next: complete all 91 model ownership paths, child-table derivation and worker/raw-SQL coverage, then apply complete RLS policy coverage and integrate shared-schema provisioning.

- Batch 235 follow-up hardening: the protected role mapping now has a restrictive foreign key to `public.companies(id)`, so a runtime identity cannot be bound to a non-existent Operational company and company deletion cannot silently orphan the mapping.


### Batch 236 — GAP-0002 exhaustive Operational ownership inventory (2027-01-01)

- Added `backend/db-migrations/operational/tenant-ownership-inventory.json`, pinned to the current `backend/prisma/schema.prisma` Git blob SHA, covering all 91 Operational models exactly once: 1 tenant root (`companies`), 53 direct `company_id` models, 30 inherited through a Prisma relation path, and 7 unlinked models requiring explicit classification.
- This source-derived count supersedes the earlier 52 direct / 30 inherited / 9 unlinked estimate. The 7 unlinked models are `temp_auth_tokens`, `compoff_records`, `pt_slabs`, `lwf_rules`, `portal_urls`, `sync_conflict_logs` and `system_logs`; the inventory records a domain-specific review note for each.
- Added source regression coverage for exhaustive/no-duplicate model accounting, unlinked-model review notes, and the explicit RLS generation gate. Inherited classification is only a schema-graph signal; it is not proof of composite FK integrity or a complete RLS predicate.
- No company_id columns were blindly added. No RLS policy was generated or enabled. No tests, builds, Prisma commands, CI, database migration, role/grant execution, production/customer DB or infrastructure action occurred.
- GAP-0002 remains OPEN / P0. Next: review and resolve each of the seven unlinked models, then design explicit per-table parent-key predicates and worker/raw-SQL enforcement before enabling any RLS.

 
### Batch 237 — GAP-0002 unlinked-model source dispositions (2027-01-01)

- Extended `backend/db-migrations/operational/tenant-ownership-inventory.json` with source-backed evidence, tenant-isolation requirements and bounded next actions for all seven previously unlinked models.
- `temp_auth_tokens`: identified as a dormant user-derived record; the migration reference manifest maps `user_id` to `users.id`, so tenant scope must derive from the parent user's company. No active Operational auth consumer was found; do not expose it to tenant runtime until the FK/catalog and lifecycle are reconciled.
- `compoff_records`: identified as a dormant employee-derived record; the migration reference manifest maps `employee_id` to `employees.id`. No mounted Comp-Off route/service was found. No company_id or FK was blindly added.
- `pt_slabs` and `lwf_rules`: confirmed compliance-service state-based reads; retained as global-reference candidates with tenant writes excluded pending explicit disposition.
- `portal_urls`: retained as a dormant global-reference candidate; no active consumer or tenant mutation path was evidenced.
- `sync_conflict_logs` and `system_logs`: retained as dormant shared-source records; tenant runtime access remains excluded because no reliable tenant ownership key/lifecycle exists.
- Extended `backend/test/tenant-ownership-inventory.test.js` with a source-contract assertion that every unlinked model has evidence, isolation requirements and a bounded action, while the RLS generation gate remains closed.
- No model schema, database migration, FK, role grant or RLS policy was changed. No tests/builds/Prisma commands/manual CI were run. No database or production operation was performed.
- GAP-0002 remains OPEN / P0. Next: verify concrete parent FK/catalog paths for inherited and dormant parent-derived tables, then build complete explicit RLS predicates and worker/raw-SQL coverage before enabling any policy.

### Batch 238 — GAP-0002 runtime-role identity binding integration (2027-01-01)

- Connected the existing protected Operational role-to-tenant/company mapping to the Standard Paid dedicated-schema runtime-role provisioner.
- Provisioning now refuses a tenant without a resolved operational_company_id, returns that company identity in the lease claim, and binds the deterministic PostgreSQL login through bindTenantRuntimeRole after privilege post-checks and before Central credentials can transition to ready.
- The mapping remains keyed by PostgreSQL session_user; the runtime login receives no mapping-table privileges. A conflicting role-to-tenant/company mapping fails closed through the existing immutable binding helper.
- Added a source-contract assertion for the company prerequisite and ordering of identity binding before runtime credential activation.
- This does not implement Free/Trial shared-schema provisioning, does not enable Operational RLS, and does not prove the per-table policy set or complete pool/worker coverage. GAP-0002 remains OPEN / P0; no activation readiness claim is made.
- No tests, builds, Prisma commands or manual CI were run. No database connection, migration execution, role/grant operation, production/customer DB access or infrastructure action was performed.

### Batch 239 — GAP-0002 ownership inventory category reconciliation (2027-01-01)

- Reconciled the 91-model inventory into mutually exclusive source categories: 1 tenant root, 53 direct company-scoped, 30 Prisma-relation inherited, 2 logical-parent-scoped, 3 global-reference candidates and 2 retained shared-source records. Total remains 91.
- Reclassified temp_auth_tokens and compoff_records as logical-parent-scoped rather than Prisma-inherited: each has a scalar parent key but no Prisma @relation. Their company ownership still depends on a verified database FK/catalog and lifecycle contract; this correction does not mark either RLS-ready.
- Classified pt_slabs, lwf_rules and portal_urls separately as global-reference candidates, and sync_conflict_logs/system_logs as retained shared-source records. No global-reference write access or retained-shared tenant access is authorized by this inventory.
- Updated inventory source-contract tests for exclusive counts and logical-parent FK prerequisites. RLS remains NOT_ENABLED and policy generation remains blocked.
- No tests/builds/Prisma commands/manual CI were run; no database, migration, role/grant, production/customer or infrastructure operation was performed.

### Batch 241 — GAP-0002 runtime-role failure cleanup hardening (2027-01-01)

- Added exact-tuple deactivation for protected runtime identity mappings: role name, Central tenant UUID and Operational company ID must all match before the mapping can be disabled.
- Dedicated-schema provisioning now attempts to deactivate its protected mapping if identity binding succeeded but Central credential persistence or lease completion later fails. Cleanup failure is surfaced through a non-secret failure code in Central rather than silently discarded.
- This prevents a failed finalization path from leaving an active session_user-to-company mapping behind. It does not revoke/drop the PostgreSQL role or replace complete rotation/revocation lifecycle work; runtime credentials remain fail-closed through Central status and mapping state.
- Added source-contract coverage for exact-tuple deactivation and cleanup ordering. No tests/builds/Prisma/manual CI were run; no database connection, migration, role/grant, production/customer DB or infrastructure operation was performed.


### Batch 242 — GAP-0002 provisioning cleanup ownership guard (2027-01-01)

- Corrected the dedicated-schema runtime-role failure path to track whether the current provisioning attempt successfully bound the protected tenant/company/session_user mapping.
- Cleanup deactivation now runs only after this attempt's bind succeeded. Failures before binding no longer deactivate a pre-existing mapping belonging to an earlier successful runtime-role generation or concurrent recovery path.
- Kept exact-tuple matching and the existing fail-closed Central lease/status behavior. This is a source-level race/outage hardening correction; it does not implement PostgreSQL role revocation/rotation lifecycle or shared-schema RLS.
- No tests, builds, Prisma commands, manual CI, database connections, migrations, role/grant operations, production/customer DB or infrastructure actions were performed.


### Batch 243 — GAP-0002 runtime identity rollback ownership (2027-01-01)

- Hardened `bindTenantRuntimeRole` to serialize per-role binding with a transaction-scoped advisory lock, lock/read the existing exact mapping, reject tenant/company conflicts before mutation, and commit the activation atomically.
- The binding result now reports whether this attempt changed an inactive/missing mapping to active. Provisioner cleanup deactivates only when that flag is true; an already-active mapping from a prior valid runtime generation is preserved if later Central credential persistence or lease finalization fails.
- Added source-contract coverage for advisory-lock/transaction ordering and preservation of an already-active mapping. The change does not add shared-schema provisioning, RLS policies, PostgreSQL role revocation, or complete pool/worker isolation.
- No tests/builds/Prisma commands/manual CI were run; no database connection, migration, role/grant execution, production/customer DB or infrastructure action was performed.

## Recovered live-branch handover — 2027-01-02

The previous handover text ended at Batch 243 and was stale. The live PR #35 branch and Master GAP Register were refreshed before resuming. The current branch is `audit/platform-admin-and-deployment-readiness-2026-12-31`; PR #35 remains draft/open/unmerged. The branch had advanced through Batch 255 before this continuation. Do not reset it to the older Batch 244 checkpoint.

### Batches 244–255 recovered from the Master GAP Register

- Batch 244 corrected the protected runtime identity migration so it does not assume all tenant companies live in `public.companies`; the provisioner now checks the company in the resolved dedicated schema before role mutation/binding.
- Batch 245 reconciled all 30 inherited models to explicit company-rooted parent paths. This is source graph evidence, not PostgreSQL FK/catalog proof; policy generation remained gated.
- Batch 246 inventoried all 91 owning-side Prisma relation edges and 69 scalar identifier-like candidates, corrected seven company-qualified organization/employee relationships, and added Operational migration 29. Direct-to-direct global-role exception and other catalog/writer proof remain blockers.
- Batches 247–249 traced scalar references and application writer paths, reconciled payslip links, and isolated the `users.role` global-system-role database invariant as unresolved.
- Batch 250 kept shared-schema provisioning fail-closed until complete RLS exists; Batch 251 reconciled the 91-model policy design; Batch 252 documented the unresolved privileged database guard for `users.role` without adding a speculative trigger.
- Batches 253–254 hardened and centralized dedicated runtime-role privilege checks. Batch 255 enforced deterministic tenant-to-role binding in the resolver and connected production request/response leases to bounded tenant DB pool eviction.
- At the Batch 255 checkpoint, the 91-model inventory had zero unclassified models, but global-reference, retained-shared, logical-parent, catalog/FK, role-scope and complete RLS gates remained. Operational RLS was still NOT_ENABLED and policy_generation_allowed=false.

### Batch 256 — GAP-0002 external-schema CREATE privilege denial (2027-01-02)

- Updated `tenantRuntimeRoleProvisioner.js` so the centralized unsafe-role predicate also rejects CREATE on any non-target, non-system schema. This covers custom schemas beyond `public` and the current database.
- Applied the check to both existing-role preflight and post-provision verification; added a unit unsafe-flag case and a static source-contract assertion. Updated the ownership inventory and Master GAP Register.
- Tests/builds/Prisma/CI were not run. No DB connection/catalog inspection, migration, role/grant operation, production/customer DB or infrastructure action occurred.

### Next work — GAP-0002 only

Continue with the existing blockers in this order: resolve the `users.role` database invariant without weakening the global-system-role exception; complete the remaining PostgreSQL FK/catalog and validation/action reconciliation; then implement the complete all-table Operational RLS policy set and shared-schema runtime-role lifecycle only when every parent path, global/reference/retained scope, privileged function owner, worker/raw-SQL path and pool identity contract is proven. Never enable a partial policy set. Do not switch GAPs or merge PR #35.

**Latest source head before documentation refresh:** `6e5c49624b5a4f6891e6146ea12e91f8bd551909`. Refresh PR #35 HEAD and each file blob SHA before the next write to protect concurrent work.
