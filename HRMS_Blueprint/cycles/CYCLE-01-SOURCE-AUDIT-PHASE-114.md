# Cycle 01 — Phase 114: Asset allocation lifecycle concurrency audit

**Date:** 2026-12-01 (Asia/Kolkata)  
**Repository:** `Krinki-dev/HRMS`  
**Branch:** `architecture/postgres-tenant-isolation`  
**Scope:** Reconcile current Assets ownership controls and inspect allocation/return/delete state transitions for race conditions. Static source/schema/test-inventory review only.

## 1. Executive result

- Current Assets routes apply authentication, module entitlement and action permission gates. Controller consistently passes authenticated companyId. Asset creation/list/get/update and allocation validate selected company ownership in reviewed paths.
- Existing GAP-0027 remains open for return/allocation employee ownership and corrupted relationship integrity. Existing GAP-0084 remains open for create-time branch reference validation. This phase does not close either.
- **GAP-0135 P2 added:** asset allocation checks `asset.status` and active allocation state before separate allocation create and asset status update. There is no transaction/conditional state transition or database uniqueness constraint allowing only one active allocation per asset. Concurrent requests can both observe the asset as available and create multiple active allocations.
- Asset removal has a similar check-then-soft-delete window: it checks for an active allocation and separately marks the asset deleted; a concurrent allocation can interleave. This is included in the same asset lifecycle race acceptance scope.
- Existing `assets-tenant-ownership.test.js` checks selected cross-company negative cases, but not concurrency, duplicate active allocations or deletion/allocation interleaving. No tests were executed.

## 2. Evidence

| File | Blob SHA | Observation |
|---|---|---|
| `backend/modules/assets/assets.routes.js` | `9cdc158f353b949524a2afc47a9cda68e7774620` | Auth, module-enabled and view/create/edit/delete permissions are wired for all routes. |
| `backend/modules/assets/assets.controller.js` | `0d160d6d98cf5fcafc358f2cd86ee2b84a26093b` | Authenticated `req.user.companyId` passed to service methods. |
| `backend/modules/assets/assets.service.js` | `8d1b2dfd29dfa301c052687b3f9e330145ed5a07` | Allocation checks status, then creates allocation and updates asset in separate writes. Removal checks active allocation, then soft-deletes in a separate write. |
| `backend/prisma/schema.prisma` | `39fb35175b4daa6767d1575bc6f8eef8e3449066` | `asset_allocations` has no unique/partial uniqueness mechanism for one active allocation per asset. |
| `backend/test/assets-tenant-ownership.test.js` | `8572ae5f4e239ba33e3c056ee8c3a4763fb7de95` | Four focused ownership tests; no concurrency tests. |

## 3. GAP-0135 — P2 — Concurrent asset allocation can create multiple active allocations

**Status:** Open — source-confirmed check/write race; no runtime concurrency reproduction performed.

### Finding

The allocation service:
1. reads the company-owned asset and checks `status !== allocated`;
2. validates the target employee belongs to the company;
3. creates an `asset_allocations` row;
4. separately updates asset status to `allocated`.

There is no transaction or conditional compare-and-set on asset state, and the Prisma `asset_allocations` model has no database uniqueness mechanism for one active allocation per asset. Two concurrent requests can both read `available`, both create an active allocation, and both update the asset status. The final asset status conceals the duplicate active-holder records.

Removal also reads for an active allocation and then separately sets `deleted_at`; allocation can interleave after the check unless the lifecycle is serialized.

### Required remediation and acceptance

- Make allocate/return/delete state transitions atomic with row locking or conditional updates and enforce exactly one active allocation per asset at database level (e.g. a partial unique index on asset_id where returned_at is null, subject to migration/provider support).
- Ensure allocation create and asset status change commit or roll back together.
- Ensure deletion and allocation cannot interleave to produce a deleted-but-allocated asset.
- Ensure return consumes only the current active allocation once and updates asset status atomically. GAP-0027's employee/company ownership and corrupted-reference checks remain separate prerequisites.
- Disposable PostgreSQL concurrency tests: two concurrent allocations to different employees yield exactly one success/one active row; allocation racing with delete never produces deleted+allocated; concurrent return consumes one active allocation once; injected failure rolls back both allocation and asset status.

## 4. Existing findings and positive controls

- **GAP-0027 P1:** retain Open; current `returnAsset` finds active allocation by asset_id only and does not independently validate the allocation employee's company. This is separate from concurrency.
- **GAP-0084 P2:** retain Open; asset create copies branch_id without validating an active same-company branch.
- Allocation validates the asset company and target employee company; employee history validates employee company and filters parent assets by company.
- Routes include authentication, module entitlement and action permissions.

## 5. Verification boundary

- Static route/controller/service/schema/test-inventory review only.
- No tests, browser, HTTP, DB/catalog, SQL/migration, deployment or customer-data operations.
- No application source, tests, Prisma schema or SQL changed.
- Documentation-only audit; `main` untouched; `inventoryOnly = true`; `copyAllowed = false`.
- Assets remains Not Assessed pending integration/concurrency and complete lifecycle verification.
