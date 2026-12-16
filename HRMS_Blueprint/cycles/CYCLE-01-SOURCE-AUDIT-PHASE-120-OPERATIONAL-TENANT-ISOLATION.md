# Cycle 01 — Phase 120: Shared Operational PostgreSQL tenant-isolation execution kickoff

**Date:** 2026-12-16  
**Repository:** `Krinki-dev/HRMS`  
**Base:** `main` at merge commit `e9f723c9a90dc855abade18051f4b891bae326ad`  
**Working branch:** `feature/operational-tenant-isolation`  
**Tracking issue:** [#18 — P0: Prove tenant isolation for the shared Operational PostgreSQL schema](https://github.com/Krinki-dev/HRMS/issues/18)

## 1. Scope and disposition

This phase starts execution of Issue #18. The goal is to prove that two companies sharing one Operational PostgreSQL database/schema cannot read or mutate one another's HR data. A tenant-specific database/schema is not a company boundary when multiple companies share the same `public` schema.

This is a release-blocking security proof, not a claim that a cross-company disclosure has already been reproduced. No production/customer database, migration, deployment, or data copy is authorized.

## 2. Existing inventory reused — no duplicate audit

The repository already contains substantial source/schema inventory:

- Phase 82 records the core company/employee/attendance/leave reference audit and revalidates GAP-0046, GAP-0094 and GAP-0118.
- Phase 83 records Compliance and Automation route/worker ownership and authorization paths.
- Phase 85 records 82 Operational Prisma models, 44 with declared relation fields, and 76 with ID-like scalar candidates without matching relation declarations. Its complete field inventory is in `38_EXPECTED_REFERENCE_MANIFEST_DRAFT.md`.
- Phase 85 explicitly states that Prisma declarations are not proof of physical PostgreSQL constraints, same-company ownership, or deployed schema state.

These artifacts will be reconciled against current `main`; they will not be copied wholesale or treated as current proof without revalidation.

## 3. Current source findings rechecked on main

### 3.1 Operational tenant session is not an RLS context

`backend/shared/middleware/tenantSession.js` is intentionally a no-op. Its comments correctly explain that a bare `SET LOCAL` outside the route query's explicit transaction is discarded, and that the existing Central RLS policies do not apply to Operational HR tables.

### 3.2 Existing RLS helper is Central-only

`backend/shared/utils/rlsContext.js` wraps Central queries in transactions and sets `app.current_tenant` or the platform-admin claim. Its documented policy set names Central tables. It is not an Operational company-isolation implementation and must not be reused by simply substituting an Operational company UUID.

### 3.3 Database/schema routing does not isolate companies in shared storage

`backend/shared/middleware/tenant.js` resolves a tenant's classified PostgreSQL storage target and attaches the resulting Prisma client as `req.db`. In the shared Free/Trial topology, different companies can use the same Operational `public` schema. Therefore every company-owned row and every cross-model reference still needs a trusted company boundary.

### 3.4 Current CI restricted role is not yet an Operational RLS proof

`.github/workflows/backend-tests.yml` creates a PostgreSQL 16 disposable Operational database, pushes the current Prisma schema, and creates `hrms_operational_app`. `backend/test/ci/grant-operational-test-role.js` verifies the role is not superuser, table owner by design, or `BYPASSRLS`, and grants table/sequence DML. It does not install Operational HR-table RLS policies. Existing Payroll/Compliance tests through the restricted role improve confidence in selected company-scoped services, but do not satisfy Issue #18's full adversarial matrix.

### 3.5 Migration boundary

The Operational Prisma schema is PostgreSQL, but the checked-in historical Operational Prisma migration directory is not a verified canonical PostgreSQL migration history. The existing CI uses `prisma db push` to create disposable test schemas. No production/customer migration may be run, and no blanket RLS or composite-FK migration may be represented as production-ready until the PostgreSQL baseline and populated-data preflight are independently reviewed.

## 4. Required execution sequence

1. Reconcile the Phase 85 model/reference manifest with current schema and active routes/services/workers. Separate direct company-owned tables, inherited child ownership, logical scalar references, external identifiers, and dormant fields.
2. Trace every Operational Prisma client creation and query path: HTTP requests, nested service calls, raw SQL, scheduled jobs, queues/workers, exports/imports, and Platform Admin operations.
3. Define the trusted company-context contract from authenticated identity. Request-supplied company IDs must never establish authority. Central tenant UUID and Operational company UUID must remain distinct.
4. Choose and document an enforceable isolation mechanism. If PostgreSQL RLS is selected, context setup and protected queries must share one transaction, and all application roles must be non-owner/non-superuser/non-`BYPASSRLS`. Do not add policies before the runtime transaction contract is proven.
5. Build a reusable two-company PostgreSQL adversarial fixture using `hrms_operational_app`. Cover SELECT/INSERT/UPDATE/DELETE, nested relations, raw SQL, imports/exports, background/service paths, forged/missing context, and concurrent interleaving.
6. Add database-level same-company composite constraints where justified by the reconciled manifest and verified PostgreSQL baseline. Validate existing rows before any constraint is introduced.
7. Make required isolation suites run in CI and fail if skipped. Document the guarantees and explicit exclusions for shared-public and dedicated-schema topologies.
8. Only after all acceptance criteria pass, prepare one reviewed PR. Production rollout remains a separate approved operation with backup, populated-data preflight, runtime-role review and rollback plan.

## 5. Acceptance gates from Issue #18

- Company A cannot read or mutate Company B's HR data through every tested API/service/query path.
- Cross-company child references are rejected by database constraints or service validation.
- Missing tenant/company context fails closed.
- Tests use disposable PostgreSQL and the real restricted non-owner application role; mocks/source-text assertions alone are insufficient.
- Documented guarantees match runtime roles and transaction boundaries.
- No production/customer migration is run as part of this issue.

## 6. Actions in this phase

- Created `feature/operational-tenant-isolation` from current `main`.
- Re-fetched and reviewed the current tenant middleware, tenant session middleware, Central RLS helper, Operational Prisma schema, Operational restricted-role CI setup, existing RLS integration test, backend workflow, and prior Phase 82/83/85 audit artifacts.
- No application source, Prisma schema, SQL migration, or production configuration changed in this kickoff checkpoint.
- No tests or database operations were executed in this phase.
