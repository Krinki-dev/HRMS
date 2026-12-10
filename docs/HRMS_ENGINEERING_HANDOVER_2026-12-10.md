# HRMS Engineering Handover — 10 December 2026

## 1. Branch and merge policy

- `main` is the stable production branch. Do not develop directly on it.
- `gpt-edited/hrms-consolidated` is the only development and testing branch.
- Keep the repository to these two branches after manual cleanup.
- Merge the development branch into `main` only after the required checks and acceptance tests pass.
- Do not create additional feature branches for routine work.

## 2. Branch consolidation review

The following branches were compared against `main`:

| Branch | Finding | Action |
|---|---|---|
| `architecture/postgres-tenant-isolation` | Its tip is already an ancestor of `main`; no unique commits remain. | Safe to delete manually. |
| `feature/platform-provisioning-recovery` | Its tip is already an ancestor of `main`; no unique commits remain. | Safe to delete manually. |
| `security/redact-public-credentials` | Its tip is already an ancestor of `main`; no unique commits remain. | Safe to delete manually. |
| `copilot/vscode-mrwz12bc-jxhi` | One unique checkpoint commit exists, but its GST schema/migration is incompatible with current `main`. | Do not merge; safe to delete after retaining this handover record. |
| `gpt-edited/hrms-consolidated` | Created from current `main`; now holds this handover record as its first development-only commit. | Keep as the only development branch. |

PR #5 (`copilot/vscode-mrwz12bc-jxhi` → `gpt-edited/hrms-consolidated`) was closed without merging. The unique commit is `dbf9814fe400089a291745eb78cc232d2fa08972`.

### Why the Copilot checkpoint was rejected

- Its migration converts GST address fields to JSONB and drops the individual address columns.
- Current `main` GST service code still reads and writes those individual columns (including `flat_no`, `branch_name`, and `pincode`).
- Its Prisma and SQL model field names also diverge from the current canonical GST model.
- The only isolated frontend change removes static “POPULAR BY STATE” chips; it is cosmetic and not essential functionality.
- Therefore the commit is not safe to merge as a unit. Do not run its migration against any database.

## 3. Current verified CI status

Latest `main` commit at handover: `d4c929c7a6ab4d97966e995077a26dfad47eb226`.

All three workflows completed successfully on that exact commit:

- Backend Tests — success. Includes disposable PostgreSQL databases, Prisma schema generation, central/tenant schema setup, RLS fixtures, idempotency checks for canonical schema and Platform Admin audit migrations, bootstrap recovery token migration, and the backend test suite.
- Frontend Build — success. Includes frontend and Platform Admin browser tests plus production build.
- Tenant Migration PostgreSQL Integration — success. Includes tenant migration inventory, Platform Admin audit RLS, and provisioning queue PostgreSQL integration tests.

These are CI/test-environment results, not proof of production deployment or live customer database cutover.

**Repository settings check:** GitHub currently reports `main` as unprotected, with no required status checks configured. The green CI workflows therefore do not prevent a direct push to `main`. Enabling branch protection is a separate repository-setting change and has not been applied.

## 4. Platform Admin / provisioning controls present in the codebase

The current code includes:

- Platform Admin routes authenticate first, then require the Central-indexed `is_platform_admin` identity. A tenant role such as `Super Admin` or `Admin` alone does not grant platform-level access.
- Tenant activation is restricted to setup-complete tenants with classified storage in `ready` state and no active provisioning lease.
- Provisioning recovery claims an expired/failed tenant using a bounded lease and retry limit.
- Recovery checks the existing operational company, one active tenant administrator, the matching `Super Admin` role, and the inactive Central identity-index row before activation.
- Recovery does not create missing companies, roles, users, or passwords. Unsafe/incomplete bootstrap state is rejected and audited.
- Tenant signup uses a provisioning lease, schema preflight, atomic company/role/admin seeding, and conditional Central activation.
- Authentication and refresh flows bind sessions to the selected tenant/company context and reject mismatches.

## 5. Remaining work before production handover

Do not mark these items complete until evidence is collected:

1. Full HTTP acceptance of Platform Admin login and protected routes, including ordinary tenant Admin and tenant Super Admin rejection, cross-tenant isolation, and correct Platform Admin access.
2. Live Supabase/Central DB and SMTP verification for tenant registration, provisioning, administrator email/bootstrap, and activation.
3. Actual tenant migration rehearsal: source inventory, copy, row/count validation, destination verification, cutover, and rollback rehearsal. CI inventory tests do not replace this.
4. Razorpay sandbox payment, webhook signature/idempotency, invoice reconciliation, failure/retry, and refund/edge-case verification.
5. Production-like end-to-end acceptance and deployment readiness review.
6. User-side app test that was intentionally deferred until the user is available at their system.

No production deployment, live database migration, or production cutover is claimed by this handover.

## 6. Required user-side access / attention

When available for the final acceptance window, provide access to the intended test environment and complete the deferred UI/app test. Live verification requires valid test credentials and configured Supabase/Central DB, SMTP, and Razorpay sandbox access in the deployment environment. Do not paste production secrets into chat or commit them to the repository.

## 7. Working rule from here

Continue only on `gpt-edited/hrms-consolidated`. Keep changes small, test each relevant path, record test evidence, and leave `main` untouched until the acceptance gate is satisfied.
