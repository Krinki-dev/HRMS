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
5. Only the SHA-256 digest is stored in Central PostgreSQL. The token expires after 20 minutes; a new request invalidates prior unconsumed tokens for that tenant.
6. `POST /api/v1/platform/admin-bootstrap/complete` verifies and locks the one-time token, resets the existing administrator password with bcrypt cost 12, activates the tenant and matching Central user-index entry, and consumes the token.

Both routes are IP rate-limited to five requests per 15 minutes. The request endpoint intentionally uses the same success response for eligible and ineligible accounts.

## Safety boundaries

- Never apply these migrations to production without a verified backup and a reviewed change window.
- Never auto-map legacy tenant identities. Manual mapping requires evidence from the tenant database and an audit trail.
- A tenant without an existing active administrator user is not eligible. This workflow does not seed missing companies, roles, or users.
- A tenant with a live lease, deleted tenant, legacy/unclassified storage, unsupported storage mode, or unreachable database is not eligible.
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
