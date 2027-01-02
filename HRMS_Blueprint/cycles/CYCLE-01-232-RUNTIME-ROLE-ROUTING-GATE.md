# Cycle 01-232 — GAP-0002 managed runtime credential routing gate

**Date:** 2027-01-01  
**Repository:** `Krinki-dev/HRMS`  
**Branch:** `audit/platform-admin-and-deployment-readiness-2026-12-31`  
**Pre-change head:** `ea13869b8b43ec6c3a76fc7a78965d74082d5870`  
**GAP:** GAP-0002 — Operational tenant isolation / RLS

## Correction

The managed-cloud routing path now consumes the Central runtime-role credential contract instead of falling back to the shared platform cloud database URL.

For platform-managed cloud tenants, routing requires:
- `runtime_role_status = ready`;
- a non-empty encrypted `runtime_db_url_enc`;
- a safe PostgreSQL role identifier in `runtime_role_name`; and
- exact equality between the decoded username in the decrypted PostgreSQL URL and the recorded role name.

Missing or non-ready credentials fail closed. The shared privileged URL is not used as a fallback.

Customer-managed cloud URLs, external-cloud databases and local PostgreSQL retain their separate customer-owned connection path, allowlist and TLS policy. Production tenant lookup selects the runtime credential fields needed by the resolver without exposing the encrypted URL on `req.tenant` or in logs.

## Changed files

- `backend/shared/utils/tenantStorageResolver.js`
- `backend/shared/middleware/tenant.js`
- `backend/test/tenant-storage-resolver.test.js`
- `backend/test/tenant-runtime-role-contract.test.js`
- `HRMS_Blueprint/41_CONSOLIDATED_MASTER_GAP_REGISTER.md`
- `HRMS_Blueprint/CODE_CORRECTION_HANDOVER.md`

## Boundary

This change is the runtime-routing security gate only. It does not create PostgreSQL roles, grant privileges, enable RLS, or deploy the code. Managed tenants remain blocked until the automated provisioner and complete Operational RLS policy set are implemented and evidenced. No production/customer database or infrastructure was accessed.

## CI

No tests, builds, Prisma commands, manual workflow dispatches or manual CI checks were run as part of this correction. GitHub may start its configured workflows automatically after the commit; report their status at a later checkpoint.
