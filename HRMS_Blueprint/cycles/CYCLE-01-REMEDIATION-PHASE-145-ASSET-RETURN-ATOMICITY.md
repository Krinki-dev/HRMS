# CYCLE-01 REMEDIATION PHASE 145 — ASSET RETURN OWNERSHIP AND ATOMICITY

**Date:** 2026-12-18  
**Repository:** Krinki-dev/HRMS  
**Branch:** fix/role-tenant-isolation-ci  
**PR:** #24 (open; not merged)  
**Verified code/test head:** `84f3e857d4b957a17d907debd0e047fca1d4a095`

## Finding and implementation

Existing GAP-0027 P1 described asset return resolving the active allocation by `asset_id` without validating the linked employee's company, and writing the allocation and asset state in separate operations.

The service already had an employee-company check by this point; this remediation completes the return lifecycle:

- The asset is read inside a Prisma transaction using `id + company_id + deleted_at:null`; only an asset in `allocated` state can be returned.
- The active allocation is resolved by `asset_id + returned_at:null`.
- The allocation employee must be active and belong to the authenticated company.
- The allocation transition uses `updateMany` guarded by allocation ID, asset ID, employee ID and `returned_at:null`.
- The asset transition uses `updateMany` guarded by asset ID, company ID, `deleted_at:null` and current `status:'allocated'`.
- If either conditional update affects anything other than exactly one row, the transaction aborts. A concurrent state change cannot leave the allocation returned while the asset remains allocated (or vice versa).
- Controller maps asset-state conflicts to HTTP 409.

## Regression coverage

- Foreign-company asset return rejected before allocation lookup.
- Corrupted active allocation linked to a foreign employee rejected without writes.
- Successful return updates the allocation and asset status together.
- Asset state conflict after allocation update rolls back the allocation transition in the transaction test.
- Existing PostgreSQL integration test verifies a foreign-company employee reference cannot be returned and the allocation remains unchanged.

## Verification

At exact code/test head `84f3e857d4b957a17d907debd0e047fca1d4a095`:

- Backend Tests run `50205540871`: **814 passed, 0 failed, 0 skipped**.
- Frontend Build run `50205540796`: **passed**.
- Tenant Migration PostgreSQL Integration run `50205540883`: **passed**.

## Disposition

GAP-0027 is fixed at source and its unit plus PostgreSQL integration tests pass in CI. Authenticated API E2E for successful/failed returns and broader audit/notification verification remain follow-up evidence. No production/customer data, database, migration or deployment was accessed.
