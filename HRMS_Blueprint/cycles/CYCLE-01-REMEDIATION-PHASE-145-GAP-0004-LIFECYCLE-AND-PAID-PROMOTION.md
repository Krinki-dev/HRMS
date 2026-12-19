# Cycle 01 — GAP-0004 lifecycle and paid-promotion review

- Remediation item: GAP-0004 (P0)
- Date: 2026-12-19
- Working branch: `fix/role-tenant-isolation-ci`
- PR: #24 (remain open and unmerged)
- Scope: signup lifecycle and Free/Trial shared-to-paid managed-cloud promotion
- Execution class: source inspection and design evidence only
- Application/test code changed: No
- Tests/CI executed: No
- Database, migration, payment provider, deployment or customer operation: None

## 1. Impact and threat model

The tenant's Central UUID (`tenants.id`) is not the Operational company UUID (`companies.id`). A paid promotion must preserve that immutable mapping while moving only the tenant's rows from the shared Operational `public` schema into the UUID-derived dedicated schema.

Threats considered:

1. **Cross-tenant disclosure:** copying rows by table name or a guessed tenant key can move another company's records into the promoted tenant's schema.
2. **Data loss or duplication:** a partial copy, retry, duplicate job or interrupted cutover can omit or duplicate operational records.
3. **Broken relational integrity:** nullable, composite, indirect, ambiguous, unvalidated or cross-schema foreign keys can produce incomplete or invalid copies.
4. **Write loss:** application writes continuing during copy/cutover can be absent from the destination or diverge from the source.
5. **Premature entitlement:** setting `plan` or enabling paid modules before destination verification can route a paid tenant into incomplete storage.
6. **Unsafe rollback:** deleting the source or changing routing before a verified recovery point can make a failed promotion unrecoverable.
7. **Privilege/egress exposure:** customer-managed DB modes remain a separate outbound-network trust boundary and must not be enabled as a side effect of this managed-cloud promotion.

Assumptions: promotion is for managed-cloud tenants currently on shared `public`; the existing Central tenant UUID and Operational company UUID are authoritative; no production/customer data operation is authorized by this remediation review.

## 2. Current source evidence

- `backend/modules/platform/platform.service.js` creates managed-cloud registrations as Trial tenants on shared `public`, inserts a bounded provisioning lease and inactive Central identity index, seeds the Operational company/role/admin in a transaction, then activates only with the original unexpired lease token.
- `backend/test/tenant-registration-http-postgres.integration.test.js` contains a disposable Central + Operational PostgreSQL HTTP test for registration, tenant seed, Central index activation, first authenticated login and guarded Platform Admin reactivation. It is conditional on disposable test database URLs; this review did not execute it.
- `backend/modules/platform/paidStorageGuard.js` accepts managed-cloud paid storage only when the tenant is ready on its exact UUID-derived dedicated schema. Shared storage is rejected.
- `backend/modules/platform/payment.controller.js` applies that guard before creating a Razorpay subscription order and again before changing the plan after gateway capture. This is a fail-closed control, not a migration implementation.
- `backend/modules/platform/tenantMigrationInventory.js` is an inventory/preflight facility. `HRMS_Blueprint/PAID_TENANT_MIGRATION_INVENTORY.md` explicitly states it does not create a destination schema, copy data, change storage metadata or activate paid entitlements.
- The migration inventory classifies direct/dependent/ambiguous/unclassified tables and records foreign-key metadata and ownership blockers. It is not a complete copy/cutover/rollback engine.

## 3. Required promotion protocol before paid activation

1. Lock the Central tenant lifecycle row and claim a durable, idempotent migration job with a lease/token. Reject deleted, suspended, non-ready, already migrating, or non-shared tenants.
2. Resolve the Operational company ID from the immutable Central mapping; independently verify exactly one matching `companies.id` in the source.
3. Require a reviewed manifest covering every Operational table as tenant-owned, global/reference, or explicitly excluded. No table may be copied solely because of its name.
4. Require a clean inventory: no ambiguous/unclassified tables, orphan rows, cross-tenant references, unsafe nullable ownership, unvalidated constraints, unsupported inbound/outbound dependencies, or schema-version mismatch.
5. Create a new destination schema derived only from the immutable Central tenant UUID. Never overwrite an existing destination schema.
6. Apply the same reviewed PostgreSQL schema version, extensions, indexes, sequences, constraints, triggers and required grants. Verify the destination is structurally equivalent before data copy.
7. Copy tenant-owned data in dependency order using proven ownership predicates and FK mappings. Preserve stable primary keys and required references; do not copy other tenants' rows or mutate global reference data.
8. Quiesce writes or use a proven change-capture/final-sync protocol. Verify per-table row counts, checksums, ownership, FK validity, unique constraints and application-level invariants.
9. Cut over atomically: update storage metadata to the UUID-derived destination and keep plan/paid entitlements unchanged until the new route is verified. The storage resolver must reject the destination until its status is `ready`.
10. Run authenticated smoke/regression checks against the destination, then activate paid plan/modules and record immutable audit evidence.
11. Retain the shared source untouched through a defined rollback window. On any failure, keep the tenant on the source or restore the previous routing state; never delete the source as part of promotion.
12. Add disposable PostgreSQL integration tests for interruption at every phase, retry/idempotency, concurrent promotion, duplicate job, data parity, cross-tenant corruption, rollback and exact routing cutover.

## 4. Current decision and blockers

**GAP-0004 remains OPEN / partially implemented. Do not mark complete.**

The current checkout and post-capture guards are correct safety barriers: they prevent a shared-schema tenant from receiving paid entitlements before dedicated storage is ready. Removing or weakening them would create a data-isolation and data-loss risk.

The repository does not yet contain the reviewed all-table manifest, schema-equivalent destination builder, tenant-row copy engine, write-quiescence/final-sync protocol, verified cutover, rollback engine, or end-to-end paid-promotion proof. The inventory audit table is immutable and inventory-only; it is not a durable resumable copy-job engine.

Implementing a generic schema copy from the available partial inventory would be unsafe. This GAP cannot be truthfully closed by changing the plan field, changing `storage_tier`, or relaxing `isPaidStorageReady`.

## 5. Next safe implementation sequence

- Complete and review the table ownership manifest and schema compatibility contract.
- Design durable migration-job state separately from the existing append-only inventory audit table.
- Implement the promotion worker behind a disabled feature gate; no customer execution.
- Add disposable PostgreSQL failure-injection, retry, parity, rollback and authenticated cutover tests.
- Keep checkout blocked for shared storage until those tests and exact-head CI pass.

## 6. Verification boundary

This phase is a source/design review only. No source code or test code was changed; no tests or CI were run; no database, migration, payment provider, deployment, customer network or production data was touched.
