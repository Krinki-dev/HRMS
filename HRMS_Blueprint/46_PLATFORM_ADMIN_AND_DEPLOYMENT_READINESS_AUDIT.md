# HRMS Platform Admin & Deployment Readiness Audit

- **Audit ID:** HRMS-DEPLOY-READINESS-2026-12-31
- **Baseline:** `main` at `ea91e20515aa0c39495490f0dd30ff2f83dba60e`
- **Working branch:** `audit/platform-admin-and-deployment-readiness-2026-12-31`
- **PR:** #35 (draft; findings and corrections will be accumulated here)
- **Audit order:** Platform Admin first; then HRMS modules in dependency order.
- **Safety boundary:** source/static analysis and disposable test environments only. No production/customer DB access, live migration, deployment, DNS/SSL, provider operation, or destructive production action is authorized.

## 1. Repository and work-item reconciliation (initial)

- All historical PRs #1–#34 are closed. PRs #34, #33, #32, #31, #30, #28, #27, #26, #25, #24, #23, #22, #21, #20, #16, #15, #14, #13, #11, #10, #9, #8, #3 and #1 are merged. PRs #29, #19, #12, #7, #6, #5 and #2 are closed without merge.
- No historical PR was open at audit start. PR #35 is the only intended new review vehicle.
- The consolidated register claims 200 historical IDs (GAP-0001 through GAP-0200), but explicitly says it is an inherited reconciliation draft, not a fresh code audit or release sign-off. Historical IDs and duplicate aliases must remain traceable; do not bulk-mark them closed without fresh evidence.
- Open GitHub issues at audit start:
  - #18 — P0 shared Operational PostgreSQL tenant isolation proof. Still a release blocker; its acceptance requires adversarial two-company PostgreSQL evidence under the actual restricted non-owner runtime role.
  - #17 — Employee exit/FnF authorization and lifecycle. Still open; separate permissions/separation of duties, immutable audit, concurrency-safe transitions and restricted-role PostgreSQL tests are required.
- There are multiple legacy branches besides `main`. Some closed/unmerged PR branches contain unique history (notably `feature/employee-lifecycle-exit-fnf`, explicitly described by issue #17 as 17 commits ahead and 228 behind main). Do not delete or discard a branch until its unique commits have been reconciled and preserved. Branch deletion is not exposed by the currently connected GitHub actions; no branch has been deleted by this audit.

## 2. First-pass schema and migration inventory

- Operational Prisma schema: 91 models; Central Prisma schema: 23 models (static model declaration count on current `main`).
- Central versioned migration manifest: 20 entries.
- Operational versioned migration manifest: 15 entries.
- The current migration manifests are distinct from the historical directory `backend/prisma/migrations     11223`; the deployment guide says that directory contains legacy SQL Server history and must not enter the active PostgreSQL migration path.
- The master GAP register text contains a stale statement that current manifests contain 19 Central and 15 Operational migrations. The checked-in Central manifest currently has 20. Correct the register only after confirming the corresponding migration inventory and evidence.
- Static model/migration counts do not prove schema parity. Each migration file, checksum, Prisma model/field/index/relation, raw SQL object, RLS policy, grant, trigger and bootstrap path must be compared and exercised.

## 3. Initial verified findings / candidates

### AUD-PA-001 — Platform Admin documentation and route-state drift
- `backend/modules/platform/admin.routes.js` mounts `auth` then the shared `requirePlatformAdmin` guard for the router.
- The same file currently exposes a provisioning queue, sets `recoveryActionsEnabled: true`, and registers a retry endpoint.
- The Platform Admin vertical-slice plan still describes this queue as read-only and says no recovery worker/retry action exists. This is a documentation/evidence drift candidate; verify the retry service's lease, idempotency, Central/Operational identity reconciliation, audit and failure compensation before accepting the code as complete.
- Platform Admin sidebar and frontend route coverage must be enumerated against every mounted route and backing data model; current UI presence is not acceptance evidence.

### AUD-DB-001 — First-install / seed path needs a strict release boundary
- `backend/package.json` exposes both `seed` and the versioned `migrate:release` command; postinstall generates both Prisma clients.
- `backend/prisma/seed.js` is development-oriented: it requires `DEV_TENANT_DATABASE_URL`, contains a fixed bootstrap user UUID, clones `public` to `tenant_hrms`, and prints instructions to run `prisma db push`. It also optionally writes the Central tenant and platform-admin index and catches Central seed errors as warnings.
- This is not proof that production installation uses this script. Trace all deployment entry points (Railway/Procfile/scripts/CI/install docs) and prove that a clean install cannot accidentally invoke development seed/db-push behavior or mark a partially bootstrapped installation ready.
- The installation guide itself says it is a historical snapshot and not a production installation certification. Its clean-install, standalone bootstrap, baseline adoption, least-privilege role, storage/scanner, backup/restore and upgrade requirements remain acceptance gates.

### AUD-DOC-001 — Historical GAP status is not a closure certificate
- The master register is dated 2026-12-03, carries older branch/PR instructions, and includes inherited statuses and statements that explicitly require re-verification. It must be reconciled against current `main`, exact-head CI, source and disposable PostgreSQL evidence.
- GAP-0002 / #18 and GAP-0003 remain release-gated in the register. Other deployment blockers include paid tenant promotion, backup/restore, baseline adoption, RLS/security bootstrap, retention evidence, DNS/SSL readiness and operational release acceptance.
- Preserve historical IDs and aliases; update canonical dispositions with evidence rather than deleting history.

## 4. Platform Admin verification matrix (in progress)

For each Platform Admin screen/action, map:
1. Frontend route, component, control, payload, response envelope and error/loading/empty states.
2. API mount path, HTTP method, request schema, authentication and Central platform-admin authorization.
3. Controller/service implementation, transaction boundary, audit event, idempotency and error mapping.
4. Central Prisma model, migration DDL, indexes, constraints, RLS policies and grants.
5. Disposable PostgreSQL proof, negative authorization cases, exact-head CI and operator documentation.

Initial route inventory is in `backend/modules/platform/admin.routes.js`; complete cross-file route/API/UI/data mapping is pending.

## 5. Deployment and Prisma acceptance matrix (in progress)

- Validate both Prisma schemas and generate both clients from the exact release commit.
- Compare every Prisma model/field/relation/index/default/native type against canonical baseline SQL and all registered migrations.
- Check every manifest path, migration ordering, checksum, transaction behavior, rerun behavior, baseline adoption and forward-recovery semantics.
- Verify Central bootstrap and Operational bootstrap independently, including first platform administrator creation/recovery, tenant/company identity binding, roles/permissions, required reference/configuration rows, RLS, grants, extensions and storage readiness.
- Prove clean install and supported upgrade from populated disposable PostgreSQL snapshots; no blind `db push`, reset or destructive migration.
- Verify the actual release entry point and environment-variable contract; confirm failed prerequisites stop installation and do not create partially active tenants.
- Verify backup/restore and tenant-isolation gates before any deployment claim.

## 6. Issue disposition rule

An issue/GAP may be closed only when its acceptance criteria are satisfied by current-source evidence and tests on the exact PR head. A stale/duplicate record may be marked superseded only with an explicit canonical mapping and preserved history. Open P0 or security blockers must not be closed merely to make the tracker empty.

## 7. Change log

### 2026-12-31 — Initial repository inventory
- Created this audit record on a single branch from current `main`.
- No application code, schema, migration, seed, production configuration or live environment was changed in this initial inventory commit.
- Next: complete Platform Admin frontend/API/service/Central-schema trace, then address verified issues in this PR only.
