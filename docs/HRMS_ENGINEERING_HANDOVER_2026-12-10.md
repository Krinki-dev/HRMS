# HRMS Engineering Handover — 10 December 2026

## 1. Canonical branch policy

- `main` is the single canonical development and release branch.
- Continue all future HRMS work on `main` only.
- The former architecture, feature, security, Copilot and GPT-edited branch refs are synchronized to the same consolidation commit. Do not create new commits on those names.
- Do not create a new branch for routine work. Keep changes small and run the relevant tests before continuing.

## 2. Consolidation result

The consolidation commit preserves the current Platform Admin feature tree, the latest `main` CI workflow configuration, the architecture and security histories, and the GPT-edited handover history.

| Former branch | Consolidated outcome |
|---|---|
| `architecture/postgres-tenant-isolation` | History retained; no separate development line remains. |
| `feature/platform-provisioning-recovery` | Platform Admin provisioning, recovery and identity-mapping work retained. |
| `security/redact-public-credentials` | Credential-file redaction retained. |
| `copilot/vscode-mrwz12bc-jxhi` | Historical checkpoint retained, but its incompatible GST migration is not activated. |
| `gpt-edited/hrms-consolidated` | This handover is retained here; no separate development line remains. |

### Copilot GST checkpoint — intentionally not activated

The Copilot checkpoint contains a GST address migration that converts individual address columns into JSONB and drops the old columns. The current GST service still reads and writes those individual columns, and the checkpoint's Prisma field names differ from the current canonical GST model. Applying that migration without first updating and testing the service would break GST persistence. Its migration and archived employee-page variants remain in Git history only; do not run the migration.

## 3. CI evidence

The code and workflow configuration in the consolidation are based on the green CI results already verified on the corresponding code commits:

- Backend Tests — passed on the latest verified backend code head.
- Tenant Migration PostgreSQL Integration — passed on the latest verified backend code head.
- Frontend Browser Tests and Production Build — passed on the latest verified frontend code head.
- The main-only workflow trigger configuration from the latest main branch was preserved.

The final consolidation commits changed branch history and handover documentation, not application runtime code. CI results are test-environment evidence, not proof of production deployment or live customer database cutover.

## 4. Platform Admin controls present

- Platform Admin routes require the Central-indexed platform-admin identity; tenant roles alone do not grant platform access.
- Tenant activation is restricted to setup-complete tenants with classified, ready storage and no active provisioning lease.
- Provisioning recovery uses a bounded lease and retry limit.
- Recovery verifies the operational company, tenant administrator, Super Admin role and Central identity before activation.
- Recovery does not invent missing companies, roles, users or passwords.
- Administrator bootstrap recovery uses one-time, short-lived tokens and keeps recovery links on the verified platform-owned domain.
- Operational company identity mapping is explicit, audited and immutable after mapping.

## 5. Remaining production acceptance work

Do not mark these items complete without evidence:

1. Full HTTP acceptance of Platform Admin login and protected routes, including tenant Admin/Super Admin denial, cross-tenant isolation and valid Platform Admin access.
2. Live Central database and SMTP verification for tenant registration, provisioning, administrator bootstrap and activation.
3. Tenant migration rehearsal: source inventory, schema creation, data copy, row/count validation, destination verification, cutover and rollback. The current storage migration work is inventory-only; copy/cutover is not implemented.
4. Razorpay sandbox payment, webhook signature/idempotency, invoice reconciliation, failure/retry and refund verification.
5. Production-like end-to-end acceptance, backup/restore drill and deployment readiness review.
6. The deferred owner-side UI/app test when the owner is available at the test system.

No production deployment, live database migration or customer cutover is claimed.

## 6. Repository safety

- GitHub currently reports the main branch as unprotected. Required status checks and branch protection have not been enabled.
- Keep production secrets out of Git and chat. Use deployment secret storage.
- Do not run unverified or destructive migrations against a live database.
