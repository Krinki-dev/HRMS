# P0-C4 — Secure Administrator Bootstrap Recovery

## Scope

This workflow recovers an **existing** first administrator when a tenant is inactive because registration reached `storage_status = 'failed'` after the tenant-side company, role, and administrator user were committed. It does not recreate missing tenant records and does not repair an unavailable or incomplete tenant schema.

## Files

- `backend/db-migrations/20261208_tenant_operational_company_identity.sql`
- `backend/db-migrations/20261208_platform_admin_bootstrap_tokens.sql`
- `backend/modules/platform/adminBootstrapRecovery.js`
- `backend/modules/platform/platform.routes.js`
- `backend/test/admin-bootstrap-recovery-postgres.integration.test.js`
- `frontend/src/pages/auth/AdminBootstrapRequestPage.jsx`
- `frontend/src/pages/auth/AdminBootstrapRecoveryPage.jsx`

## Central database migration order

Apply only to a verified Central PostgreSQL backup / disposable environment first:

1. `20261208_tenant_operational_company_identity.sql`
2. `20261208_platform_admin_bootstrap_tokens.sql`

Then regenerate the Central Prisma client:

```powershell
cd backend
npx prisma generate --schema=prisma/central.prisma
```

The identity migration is additive and re-runnable. It adds an immutable UUID mapping and a partial unique index. Existing tenants retain NULL until an operator maps them after verifying the tenant-side `companies.id`; do not infer the mapping from company name, GSTIN, PAN, or email.

## Recovery flow

1. The user opens `/admin-bootstrap/request` and submits the registered administrator email plus workspace subdomain.
2. `POST /api/v1/platform/admin-bootstrap/request` responds generically to avoid account enumeration.
3. Eligibility is restricted to an undeleted, inactive tenant with `storage_status = 'failed'` and `storage_error_code = 'TENANT_SEED_FAILED'`, a non-legacy classified storage tier, a non-NULL immutable operational company ID, and no live provisioning lease.
4. The service connects using the tenant's configured PostgreSQL storage target, verifies an active `Super Admin` user, active operational company, company-scoped Super Admin role, inactive Central user-index mapping, exact email and immutable company ID, then emails a cryptographically random 256-bit token.
5. Only the SHA-256 digest is stored in Central PostgreSQL. The token expires after 20 minutes; a new request invalidates prior unconsumed tokens for that tenant. A partial unique index guarantees at most one pending token per tenant, including concurrent requests.
6. `POST /api/v1/platform/admin-bootstrap/complete` verifies and locks the one-time token, resets the existing administrator password with bcrypt cost 12, activates the tenant and matching Central user-index entry, and consumes the token.

Both routes are IP rate-limited to five requests per 15 minutes. The request endpoint intentionally uses the same success response for eligible and ineligible accounts.

## Legacy operational company identity review

The Platform Admin sidebar now includes **Identity Mapping** at `/admin/identity-mapping`. It lists tenants whose immutable `operational_company_id` is still NULL and separates storage-ready tenants from cases blocked by storage classification, readiness, or an active lease.

For a storage-ready tenant:

1. Open **Identity Mapping → Review identity**. The tenant detail opens on its **Company identity** tab.
2. Inspect the active company records read from that tenant's own PostgreSQL database. The lookup is read-only and returns at most 100 active companies.
3. Select the exact operational company only after checking its original business records. Where Central GSTIN/PAN exists, the selected company must contain the exact corresponding tax identity; mismatches and missing Central tax identity evidence are blocked.
4. Enter a 20–500 character verification note and type `MAP COMPANY`.
5. The server re-checks the selected active company, locks the Central tenant row, verifies the tenant storage routing and tax identity did not change during review, writes the immutable UUID mapping, and appends a `tenant.operational_company.mapped` Platform Admin audit event in the same Central transaction.

The queue and candidate lookup do not auto-select companies by name, GSTIN, PAN, or email. A tenant with unclassified storage, non-ready storage, or a live provisioning lease cannot be mapped from this screen. Resolve its storage classification through a separately reviewed storage process first. A mapping already assigned cannot be changed or overwritten; a unique index also prevents assigning the same operational company UUID to multiple Central tenants.

## Manual tenant reactivation boundary

The ordinary Platform Admin **Activate** action is separate from failed-provisioning recovery. It now permits reactivation only for an already setup-complete tenant with a supported, classified storage tier, `storage_status = 'ready'`, and no active provisioning lease. Failed, pending, or legacy-unclassified tenants cannot be force-activated from Client Detail; use the provisioning recovery workflow or complete a separately reviewed storage classification first. The tenant row is locked while the eligibility check and activation are performed. The storage resolver also validates the configured PostgreSQL routing and deployment outbound-network policy before reactivation; successful reactivation is audited.

## Safety boundaries

- Never apply these migrations to production without a verified backup and a reviewed change window.
- Never auto-map legacy tenant identities. Manual mapping requires evidence from the tenant database and an audit trail.
- A tenant without an existing active administrator user is not eligible. This workflow does not seed missing companies, roles, or users.
- A tenant with any provisioning lease token (including a stale token with no expiry), a live lease expiry, deleted tenant, legacy/unclassified storage, unsupported storage mode, or unreachable database is not eligible.
- Customer-managed PostgreSQL targets remain subject to the existing outbound-network security gate.
- The recovery path changes tenant status to ready only after the existing admin user has been verified and its password update succeeds.
- The email link is valid for 20 minutes and once only. If SMTP delivery fails after token creation, the service immediately revokes the undelivered token; the request endpoint still returns a generic response. Configure and verify platform SMTP before operational use.

## Validation

Run the backend test suite from `backend`:

```powershell
npm test
```

The new PostgreSQL integration test is skipped unless both `AUTH_TEST_CENTRAL_DATABASE_URL` and `DEV_TENANT_DATABASE_URL` point to disposable test databases with both migrations applied. Do not point these variables at production.

Also run the frontend production build:

```powershell
cd frontend
npm run build
```

A successful GitHub file commit is not evidence that these tests or migrations have run. The feature remains unverified until the disposable PostgreSQL integration test, backend suite, and frontend build pass.
