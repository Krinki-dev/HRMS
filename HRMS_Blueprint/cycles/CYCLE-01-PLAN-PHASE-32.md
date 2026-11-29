# Cycle 01 Phase 32 — Central tenant-company membership mapping design

**Date:** 2026-11-28 (Asia/Kolkata)  
**Task:** HRMS-D-005 — canonical PostgreSQL migration baseline  
**Related:** HRMS-D-003 / GAP-0068  
**Scope:** design and verification only; no schema implementation

## Objective

Design a safe Central mapping that binds a SaaS tenant to one or more operational company/user identities, so the same email can be represented across multiple operational companies without querying the shared public operational schema by email alone.

## Deliverables

1. Proposed table, columns, keys, indexes and RLS policy in `CYCLE-01-CENTRAL-TENANT-COMPANY-MEMBERSHIP-DESIGN-PHASE-32.md`.
2. Verified login/OTP/password-reset lookup contract.
3. Deterministic legacy backfill rules and explicit handling of ambiguous/null user_id rows.
4. Disposable PostgreSQL test matrix for uniqueness, RLS, cross-tenant isolation and idempotent backfill.
5. Owner decisions required before DDL: whether one operational user can belong to multiple companies; whether a company can link to multiple Central tenants; membership lifecycle and legacy reconciliation authority.

## Acceptance criteria

- Central tenantId and operational companyId remain separate first-class IDs.
- One email can map to multiple operational companies inside one tenant.
- No Central tenant can read or write another tenant's membership rows under the application role.
- No cross-database foreign key is assumed for operational company/user IDs.
- Legacy rows with null/ambiguous user_id are not guessed; they remain pending until verified.
- Backfill is idempotent and auditable.
- Existing auth flows do not fall back to email-only lookup in shared public storage.
- No DDL, migration or production action occurs in Phase 32.

## Tests to design

- Same email in two tenants.
- Same email in two companies in one tenant.
- Wrong tenant/company/user tuple.
- Revoked/suspended membership.
- RLS non-owner isolation.
- Legacy null user_id and duplicate rows.
- Backfill retry/idempotency and partial failure.

## Safety

Documentation/design only on the working branch. No production/customer DB, SQL, DDL, migration, deployment, payment, deletion, credential change or customer-data operation. `main` untouched.


---

## Owner-approved decision update — 2026-11-30

The owner has approved the following product semantics; see the design document's Section 9 for detailed technical implications:

- One Central Tenant / Syntern workspace may contain multiple legal companies, including different PANs under the same parent/group.
- One human login may access multiple companies through an explicit company switcher and separate company-specific permissions.
- Each new company membership requires approval by an authorized admin of that exact company.
- A company move requires revoking the old membership and separately approving the new membership; preserve historical membership and audit history.
- Same email may map to separate operational user IDs in separate companies, consistent with the existing company-scoped operational user model.

### Revised deliverables

1. Specify pending/active/suspended/revoked membership lifecycle and authorized company-admin approval.
2. Define a Central identity-to-many-company-memberships lookup while keeping tenantId and operational companyId separate.
3. Define explicit company selection and server-side membership revalidation on login, refresh and protected requests.
4. Define revoke/re-approve transfer semantics, immutable history and stale session/token invalidation.
5. Extend schema proposal and test matrix for company-scoped admin authority, pending/revoked denial, idempotent approval, and preserved transfer history.
6. Define safe deterministic legacy backfill and fail-closed treatment of ambiguous/null user mappings.

### Acceptance and blockers

Owner decisions are approved, but Phase 32 remains design-only until the schema, lifecycle events, admin authority, session invalidation and backfill are independently reviewed. GAP-0068 remains open. D-005 canonical PostgreSQL migration baseline remains a prerequisite. No DDL, migration or production action is authorized by this update.
