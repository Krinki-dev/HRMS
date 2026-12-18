# HRMS Module Closure Ledger — PR #24

**Purpose:** Single source of truth for completing PR #24 without duplicate audits, duplicate gap IDs, repeated fixes, or scattered phase reports.

**Repository:** `Krinki-dev/HRMS`  
**Working branch:** `fix/role-tenant-isolation-ci`  
**PR:** [#24](https://github.com/Krinki-dev/HRMS/pull/24)  
**P0 parent issue:** [#18](https://github.com/Krinki-dev/HRMS/issues/18)

## 1. Mandatory operating rules

1. Work on **one module/closure unit at a time**. Do not start the next module until the active one is marked VERIFIED here.
2. Before changing code, inspect this ledger, the existing gap register, prior phase evidence, changed files, and existing tests. Reuse passing tests; do not recreate them.
3. Every finding keeps its existing canonical GAP ID. A rediscovery updates that row; it does not create a new GAP ID or a new phase report unless a genuinely distinct root cause is demonstrated.
4. A finding is new only when source evidence proves it is not already covered by an existing GAP ID. Record the duplicate/supersession decision before implementation.
5. Keep one module's code fixes, unit tests, restricted-role PostgreSQL tests, API/E2E tests, and documentation together in the same work batch.
6. Do not call a module VERIFIED based on the full test-suite pass alone. The module must have a complete route/service/worker/raw-SQL/import/export inventory and relevant negative **and** positive controls.
7. After a module is VERIFIED, freeze it. Reopen only for a new reproducible defect, a changed dependency, or a regression. Cite the evidence that justifies reopening.
8. Run targeted tests while developing. Run the required full CI suite at the module gate. Record exact commit SHA, workflow run IDs, pass/fail/skip counts and remaining limitations.
9. Do not touch production/customer databases, live storage, migrations or deployments as part of this remediation. No merge or release without explicit approval.

## 2. Module closure states

- **NOT_STARTED** — no module-level inventory.
- **IN_PROGRESS** — one active module; findings and evidence are being reconciled.
- **BLOCKED** — a dependency or external decision prevents closure; record the exact blocker.
- **VERIFIED** — all module closure criteria pass at an exact commit SHA.
- **REOPENED** — a new, evidenced regression or defect invalidated prior closure.

Only one module may be IN_PROGRESS at a time.

## 3. Dependency order

The implementation dependency chain is:

1. **Foundation — Tenant identity, provisioning, authentication, active company membership, request DB/company context, users, roles and permissions.**
2. **Organisation master data — Branches, departments, designations, shifts, holidays and leave types.**
3. **Employee lifecycle — Employee master, onboarding, nested employee records, documents, bank details, transfers and exit.**
4. **Attendance.**
5. **Leave and leave encashment.**
6. **Payroll and payslip publication.**
7. **Compliance and statutory filings.**
8. **Recruitment and candidate onboarding.**
9. **Training.**
10. **Assets and Expenses.**
11. **Performance, Reports, Notifications, Audit and remaining operational/background integrations.**
12. **Cross-cutting closure — all 87-model dispositions, raw SQL, workers, imports/exports, storage and topology-specific evidence.**

This is a dependency order, not a claim that every module is independent. A later module may consume an earlier module's verified entities, but it must not silently reopen or re-audit them.

## 4. Active module: Foundation

**Status:** IN_PROGRESS — not yet VERIFIED.

**Closure scope:**
- Tenant provisioning lifecycle and canonical Central Tenant ID ↔ Operational Company ID mapping.
- Storage/database target resolution and fail-closed behavior for inactive, pending, failed or unready tenants.
- Login, OTP, refresh-token and tenant/company selection boundaries.
- Trusted company identity and resolved Operational DB propagation to every mounted Operational route.
- Active user membership in the selected Operational company.
- User-to-Employee link ownership and soft-delete behavior.
- Company-owned roles and explicitly global system roles; role assignment, counts, update/removal and notification recipients.
- Missing/forged company context and route-mount guard coverage.
- Relevant Central RLS boundary must not be confused with Operational company isolation.

**Existing evidence to reuse (do not recreate without a demonstrated gap):**
- `backend/test/operational-auth-company-membership.integration.test.js` — restricted-role, two-company membership/role ownership integration coverage.
- `backend/test/operational-route-company-context.test.js` — mounted Operational route company-context guard coverage.
- `backend/test/auth-company-selection.test.js` — company selection contract coverage.
- `backend/test/roles-company-ownership.integration.test.js` — restricted-role, two-company role listing/assignment/count/removal and global-system-role controls.
- `backend/test/roles-company-ownership.test.js` — role service unit regressions.
- `backend/test/provisioning-recovery.service.test.js` — provisioning recovery lifecycle coverage.
- `backend/test/README.md` — disposable PostgreSQL CI topology and required database-backed suites.
- `backend/test/operational-model-ownership-inventory.test.js` — schema inventory guard proving all 87 Operational models are classified exactly once by ownership shape.

**Additional evidence still required before Foundation can be VERIFIED:**
- Complete current-source route/middleware/worker map, including every auth and tenant-selection entry point.
- Reconcile refresh-token rotation/revocation, password-reset one-time consumption and session invalidation findings against their existing canonical GAP IDs; do not create duplicate IDs.
- Verify all mounted Operational route groups fail closed when company context or active membership is absent/invalid.
- Verify the exact DB handle and company identity survive each supported request/worker boundary; no URL-only fallback.
- Confirm role/user/employee link behavior for same-company, foreign-company, inactive, deleted and permitted global-system cases.
- Add authenticated HTTP/API tests for the complete Foundation flows, not just service-level tests.
- Resolve any test failures on the PR branch and run exact-head Backend, Frontend Build and PostgreSQL Integration workflows with zero skipped required suites.

**Foundation exit gate:** Every listed path has a source inventory, test evidence, exact-head CI, and no unresolved P0/P1 finding within Foundation. All related GAP IDs are updated in place. Only then may this ledger move Foundation to VERIFIED and begin Organisation Master Data.

## 5. Previously verified PR checkpoint — evidence reuse

The following code/test checkpoint is recorded and must be reused, not reimplemented:

- **Exact verified code/test SHA:** `815317a6e36665d69fe30ef02983928c699393c0`
- **Backend Tests:** run `50210834909` — 819 passed, 0 failed, 0 skipped.
- **Frontend Build:** run `50210834867` — passed.
- **Tenant Migration PostgreSQL Integration:** run `50210835010` — passed.
- Subsequent PR branch changes relative to this checkpoint were documentation-only at the time of this ledger creation; no application/test code changes were included in that four-commit documentation delta.
- This checkpoint proves the selected paths covered by those tests. It does **not** certify every module or all 87 Operational models.

A CI failure on a different ref must not be attributed to PR #24. Compare the failing run's exact `head_sha` with the PR branch SHA before changing code. In particular, a failure on the merge-base/main commit is not evidence that the PR code failed.

## 6. Canonical finding and documentation policy

- `HRMS_Blueprint/37_MASTER_GAP_AND_RISK_REGISTER.md` remains the canonical gap register.
- `HRMS_Blueprint/cycles/CYCLE-01-87-MODEL-VERIFICATION-MATRIX.md` remains the canonical model inventory/status matrix.
- This file is the canonical module sequencing and closure ledger.
- Existing phase reports remain historical evidence. Do not create another report that repeats an existing finding or copies the same status into a new GAP ID.
- When a module changes, update its existing canonical GAP rows and this ledger in the same documentation batch. A phase report is justified only for a distinct implementation batch with source changes and new test evidence.

## 7. Current global P0 status

Issue #18 remains **OPEN P0**. The model matrix checkpoint remains **70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED**. Selected module fixes and passing tests are meaningful progress, but they are not full 87-model certification.

No production/customer database, production migration, live storage/provider operation or deployment was used. PR #24 remains unmerged.
