# Cycle 01 — Source Audit Phase 39: Backup coverage and provider integration

**Date:** 2026-11-30 (Asia/Kolkata)  
**Workstream:** HRMS-D-004 / Backup and recovery / GAP-0006 / GAP-0035  
**Branch:** `architecture/postgres-tenant-isolation`  
**Disposition:** Source-only audit; no code, database or infrastructure changes.

## 1. Scope and evidence inspected

- `backend/shared/utils/backupService.js`
- `backend/shared/utils/tenantBackupTarget.js`
- `backend/shared/utils/tenantStorageResolver.js`
- `backend/shared/utils/tenantStorageConfig.js`
- `backend/test/tenant-backup-target.test.js`
- `backend/test/tenant-storage-resolver.test.js`
- `backend/modules/platform/tenantDeletion.service.js`
- `backend/modules/platform/tenantDeletionGuard.js`
- `frontend/src/pages/settings/SettingsPage.jsx` (Account Danger tab)
- `backend/prisma/central.prisma` (`backup_config` model)

## 2. Confirmed findings and existing-gap evidence

### GAP-0006 — shared-tenant backup is not supported by the inspected tenant backup path

- Free and Trial cloud storage is deliberately classified as `storage_tier=shared`, schema `public`.
- `getSafeBackupTarget` accepts only ready dedicated schema or dedicated database storage; it throws for shared and legacy storage.
- `runBackup` calls this guard before resolving the tenant storage target and creating a dump.
- Therefore the inspected per-tenant backup service cannot create an isolated backup for Free/Trial tenants in the shared public schema. This is a real blocker for a blanket all-tenant backup promise unless a separate shared-schema tenant-aware backup/restore implementation exists.
- The existing guard correctly prevents a tenant-specific operation from dumping the entire shared database as if it belonged to one tenant. Do not weaken this guard. Implement a separate, transactionally consistent tenant-scoped export/restore strategy or an audited platform-level backup/restore approach.

### GAP-0035 — SQL dumps are compressed but not application-layer encrypted before external upload

- `createDump` writes a PostgreSQL plain SQL dump through gzip to a `.sql.gz` file.
- `runBackup` passes that file directly to Google Drive or OneDrive upload.
- `backupService.js` imports `encrypt`, but the inspected backup dump/upload path does not call it. The encryption used by `tenantDeletion.service.js` is for OAuth client credentials/tokens stored in `backup_config`, not for the backup artifact.
- Thus the inspected external-upload path has no application-layer encryption of the dump. Transport encryption from provider APIs is not a substitute for encrypted-at-rest artifacts under a Syntern-controlled key lifecycle.
- Key management, authenticated encryption, key rotation, restore decryption, and recovery-key custody remain unverified.

### GAP-0074 (P1) — OneDrive app-only token is used with delegated-only /me endpoints

- `uploadToOneDrive` obtains a Microsoft identity token using OAuth `client_credentials` and Graph scope `https://graph.microsoft.com/.default`, then uploads to `/v1.0/me/drive/root:...:/content`.
- `cleanOldBackups` uses `/me/drive` endpoints for listing and deleting old backups with the same client-credentials pattern.
- Microsoft Learn states that `/me` requires a signed-in user/delegated permissions and cannot be called with a token acquired through the client-credentials grant; app-only calls must target a specific resource such as `/users/{id}/drive`. See:
  - https://learn.microsoft.com/en-us/troubleshoot/entra/entra-id/users-groups-entra-apis/error-call-me-endpoint-microsoft-graph
  - https://learn.microsoft.com/en-us/graph/api/drive-get?view=graph-rest-1.0
- Therefore the current OneDrive upload and retention endpoints are incompatible with the configured app-only authentication flow. A configured OneDrive backup is expected to fail until the integration uses a supported app-only drive/resource path and least-privilege application permissions, or changes to a delegated authorization model.
- No live Microsoft tenant or token was used; this is a source/API-contract finding.

### GAP-0075 (P1, evidence gap) — approved Syntern-managed backup destination is not represented in the inspected application provider flow

- The Account Danger UI offers only Google Drive and OneDrive as provider choices.
- `tenantDeletion.service.normalizeProvider` accepts only `gdrive` and `onedrive`.
- `backupService.runBackup` switches only on `gdrive` and `onedrive`; no Syntern-managed provider is implemented in this path.
- A separate infrastructure-level Syntern backup service may exist outside this repository, but no evidence of its coverage, retention, encryption, restore testing or tenant-isolation model was found in the inspected application path. Treat this as an unresolved architecture/evidence gap, not proof that no platform backups exist.

## 3. Safe deletion gate — retain

- `permanentlyDeleteTenant` currently throws `RESTORE_VERIFICATION_REQUIRED` before resolving a tenant DB URL or starting a backup. The function contains a deliberate fail-closed gate: a successful backup alone is not proof of restorability.
- The UI copy describes external backup setup and permanent deletion, but the backend currently blocks deletion with HTTP 409 until an independently verified restore and approval workflow exists.
- This is a deliberate safety control. Do not remove it or allow destructive deletion until restore verification, ownership checks and approval evidence are implemented.

## 4. Required next design

1. Define backup coverage for every storage tier: Free/Trial shared public schema, Paid dedicated schema, Enterprise dedicated DB, and customer-managed local/external PostgreSQL.
2. Define the Syntern-managed backup service and its isolation/retention/RPO/RTO guarantees; establish whether it is infrastructure-managed or application-managed.
3. Implement application-layer authenticated encryption for external backup artifacts, with KMS/key rotation, recovery custody and restore decryption tests.
4. Replace OneDrive `/me/drive` requests with a supported app-only drive path (e.g. a specifically authorized `/users/{id}/drive`) or a properly consented delegated model. Validate upload, listing, deletion and retention against a test tenant.
5. Add automated restore drills for each storage tier and prove tenant-level restore isolation before enabling deletion.
6. Verify whether `backupService.scheduleAll()` is started in the deployed worker process and whether every intended tenant is scheduled; the inspected server entrypoint did not reference it, but a complete worker/bootstrap inventory remains required.

## 5. Status and safety

- GAP-0006 remains Open; shared-tier per-tenant backup is blocked in the inspected service.
- GAP-0035 remains Open; external dump encryption is not implemented in the inspected upload path.
- GAP-0074 added as P1 Open / In Analysis.
- GAP-0075 added as P1 Open / evidence gap.
- No live database, cloud drive, production infrastructure or customer data was accessed. No SQL, DDL, migration, deployment or destructive action occurred. `main` untouched.
