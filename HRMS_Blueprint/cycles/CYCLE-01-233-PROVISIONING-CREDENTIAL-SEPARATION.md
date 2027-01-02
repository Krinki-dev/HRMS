# Cycle 01-233 — GAP-0002 provisioning credential separation

**Date:** 2027-01-01  
**Repository:** `Krinki-dev/HRMS`  
**Branch:** `audit/platform-admin-and-deployment-readiness-2026-12-31`  
**Pre-change head:** `86ea3edafff92b3ea3f748acc7162fd66077e602`  
**GAP:** GAP-0002 — Operational tenant isolation / RLS

## Correction

Added a dedicated provisioning URL resolver that accepts only `TENANT_PROVISIONING_DATABASE_URL`, validates it as PostgreSQL, validates the target schema identifier, and applies the schema parameter. It does not fall back to `CLOUD_TENANT_DATABASE_URL` or a tenant runtime credential.

Managed-cloud tenant registration now uses this provisioning-only connection for schema catalog preflight and initial seed work. Customer-managed Local and External Cloud registrations retain their existing customer-owned connection path.

New managed-cloud tenant rows enter runtime-role status `pending`. Registration refuses activation while the isolated runtime credential is not ready, records non-secret failure codes, clears its lease, and returns a controlled 503. This avoids activating a tenant that the runtime resolver would correctly refuse to route.

## Changed files

- `backend/shared/utils/tenantProvisioningConfig.js`
- `backend/modules/platform/platform.service.js`
- `backend/test/tenant-provisioning-config.test.js`
- `HRMS_Blueprint/41_CONSOLIDATED_MASTER_GAP_REGISTER.md`
- `HRMS_Blueprint/CODE_CORRECTION_HANDOVER.md`

## Boundary

No PostgreSQL role, grant, RLS policy or migration was executed. No production/customer database or infrastructure was accessed. No tests, builds, Prisma commands or manual CI workflows were run.

## Next

Implement the isolated runtime-role provisioner with bounded lease/idempotency/rollback semantics, then connect registration activation to successful provisioning. GAP-0002 remains OPEN / P0.
