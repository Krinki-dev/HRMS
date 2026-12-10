# Cycle 01 — Source Audit Phase 117: Backup retention and restore safety

Date: 2026-12-01
Branch: architecture/postgres-tenant-isolation
Mode: Static source/schema/test-inventory review only
Protected main: untouched
Application source/tests/schema/SQL: unchanged

## Scope
Revisit the P0 backup/restore release gate and existing backup findings without repeating known root causes. Inspected the backup executor, tenant target guard/resolver, tenant deletion service, Central backup schema, server bootstrap and backup-target tests.

## Evidence inspected
| Artifact | SHA |
|---|---|
| backend/shared/utils/backupService.js | 3f53798810aa5b38056027316009ceb0139beab2 |
| backend/shared/utils/tenantBackupTarget.js | 8c0c0c14f0dffb3392e9438e1c04ff9515fa5f63 |
| backend/shared/utils/tenantStorageResolver.js | 4e75dc5cf4bb651a716d8e2b5002189fb11ad238 |
| backend/modules/platform/tenantDeletion.service.js | a86e89dda530d8447325ebddaaa457b8e943eb45 |
| backend/prisma/central.prisma | 0591ffa909e4e432d0ae326f4f7888ffafcb3eeb |
| backend/prisma/central_schema.sql | 37889392aef289b087d964d4ca7d40c9c694abe5 |
| backend/test/tenant-backup-target.test.js | e6b2da3fd7d84c7d21ce7af5ee3d2ffb45cc6f5c |
| backend/server.js | 681496f2a86b4ca6ed7d17eb5c91ecae6a63b06c |

## New finding
### GAP-0140 — P2 — Backup retention cleanup ignores provider pagination
Source: backupService.cleanOldBackups.
Google Drive cleanup reads res.data.files from one files.list response and does not follow nextPageToken. OneDrive cleanup reads only the first value collection from /children and does not follow @odata.nextLink. Once a backup folder exceeds one provider page, older artifacts on later pages are not examined or deleted by this retention pass.
Impact: backup retention can silently exceed the configured retention period and consume provider storage. This is a retention-completeness defect; it does not establish backup corruption or data loss.
Required remediation/acceptance: iterate every provider page safely, enforce provider-specific pagination limits, test old files on first/middle/final pages, and verify provider API failures are observable. Add a large synthetic listing fixture for both providers.

## Existing critical findings revalidated — no duplicate IDs
- GAP-0006 P0: no restore implementation or independently verified restore drill exists. Shared/legacy Free/Trial storage is deliberately rejected by getSafeBackupTarget; tenant-specific backup does not cover the full platform data set (Central DB and MinIO files). Permanent deletion is deliberately blocked by RESTORE_VERIFICATION_REQUIRED / RESTORE_VALIDATION_REQUIRED before tenant DB connection or destructive operations. Preserve this fail-closed guard.
- GAP-0035 P1: dump pipeline remains pg_dump → gzip → cloud upload; imported encrypt is not applied to the dump artifact. Provider credential encryption is not backup-content encryption.
- GAP-0050 / GAP-0052: backup scheduler/coverage limitations remain within existing backup lifecycle findings. runBackup supports only ready dedicated schema/database targets; shared and legacy targets are refused. include_files exists in Central schema but is not consumed by the backup path.
- GAP-0074 P1: OneDrive uses an app-only client-credentials token while upload/retention calls use Microsoft Graph /me/drive; known auth-mode mismatch remains open.
- GAP-0075 P1: no in-application Syntern-managed backup provider was found in the inspected backup path; any infrastructure-level backup service and its coverage/restore evidence remain unverified.
- GAP-0076 / GAP-0077 P1: server.js contains no backup scheduler activation. scheduleAll still reads backup_time while Central Prisma defines schedule_time and schedule; hourly minute-00 matching also cannot honor arbitrary configured minute/frequency. No scheduler activation or runtime test.
- Positive safety controls: tenant target guard rejects shared/legacy/unready storage; dedicated-schema target must match immutable tenant UUID; dedicated DB disallows schema override; permanent deletion fails closed before database resolution/backup/destructive SQL.

## Test coverage inventory
The dedicated tenant-backup-target.test.js covers target eligibility, shared/legacy/unready rejection, schema mismatch and dedicated database modes. It does not exercise pg_dump, provider uploads, retention pagination, decryption/restoration, full Central/MinIO coverage, scheduler runtime, or deletion approval. No backup/restore-specific integration or restore-drill test was identified in the inspected files. No tests were executed.

## Execution and disposition
- Static source/schema/test-inventory inspection only.
- No tests, server boot, provider API calls, backup creation, restore, database/catalog access, SQL/migration, deployment, credential use or destructive operation.
- No application source, test, Prisma schema or SQL file changed.
- copyAllowed=false; protected main untouched.
- Backup/restore remains a P0 release blocker. Never remove the deletion guard based on a successful backup upload; only a documented, independently verified restore drill and ownership/approval evidence can satisfy this gate.

## Next recommended audit
Continue the P0 PostgreSQL tenant lifecycle/RLS review: verify the exact Central tenant/company identity contract, operational tenant routing and RLS assumptions against current schema, middleware, policies and disposable-CI evidence. Keep live database and production operations out of this source-only audit.