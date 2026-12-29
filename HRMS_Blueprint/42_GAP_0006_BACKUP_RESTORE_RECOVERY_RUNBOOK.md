# GAP-0006 — Backup and Restore Recovery Runbook

**Status:** Partial implementation; release gate remains open.
**Scope:** Existing backup/restore implementation only. This document records its supported boundary and the operational evidence still required. It does not authorize a customer restore, provider change, migration, deployment, or production operation.

## 1. Supported backup scope

The automated backup path is supported only when the Central tenant record is classified as `READY` and the Operational storage tier is one of:

- `DEDICATED_SCHEMA`: a tenant UUID-derived schema in the configured PostgreSQL database.
- `DEDICATED_DATABASE`: a separately provisioned tenant PostgreSQL database, subject to the Enterprise/customer-managed rules enforced by the storage resolver.

A backup bundle contains:

1. The Operational PostgreSQL dump, compressed as gzip.
2. A tenant-scoped Central metadata snapshot from the explicit allowlist in `centralBackupSnapshot.js`.
3. Tenant-owned MinIO objects only when the Central `backup_config.include_files` flag is enabled.
4. A manifest with byte lengths and SHA-256 digests for each section and object.

The bundle is encrypted with tenant-bound AES-256-GCM. The current envelope reader remains compatible with the earlier v1 encrypted envelope; v1 artifacts contain only the older operational payload and do not magically gain Central metadata or file objects.

Supported artifact providers in the source are local files, HRMS-managed MinIO, Google Drive, and OneDrive. Provider retrieval applies company/folder ownership checks before downloading. Retention is provider-specific; HRMS-managed MinIO retention is tenant-prefix scoped.

## 2. Explicitly unsupported storage tiers

### Shared schema / shared database

**Do not run whole-database or whole-schema `pg_dump` for a shared `public` schema.** That export can contain rows belonging to other tenants.

The shared-tier path intentionally fails closed with `BACKUP_SHARED_DATABASE_EXPORT_NOT_CONFIGURED`. It may be enabled only after an approved row-level export/import contract exists for every in-scope Operational model, including:

- A verified owner predicate for every row and every indirect/polymorphic reference.
- Explicit dispositions for global reference, keyed, retained-shared, dormant, and schema-unlinked models.
- A deterministic foreign-key dependency order, including cycles and deferred constraints.
- A tenant-only export query for every model, with proof that no foreign-tenant row can enter the artifact.
- A restore importer that remaps or preserves identifiers safely, validates every reference, and rejects cross-tenant references.
- Two-tenant positive and negative restore evidence against a disposable PostgreSQL database.

The checked-in `tenantMigrationModelManifest.js` is a static inventory, not a verified backup contract. Its model statuses include `NEEDS_RECHECK` and `NOT_ASSESSED`; its scope snapshot also records schema-unlinked models. Migration ownership evidence must not be treated as proof that backup serialization and restore dependency ordering are safe.

### Legacy / unclassified storage

Legacy or unclassified storage is blocked with `BACKUP_LEGACY_STORAGE_UNCLASSIFIED`. Do not infer ownership from a database name, schema name, plan, or historical convention. Complete the separate approved storage classification first.

## 3. Restore target isolation

The restore drill requires an explicitly confirmed target named `hrms_restore_*`; Central metadata requires a separate `hrms_restore_central_*` database. The target database must be empty and the Central schema must already exist. The Operational target host must be local or explicitly allowlisted in `HRMS_RESTORE_ALLOWED_HOSTS`.

If file objects are included, restore requires a separate empty bucket named `hrms_restore_files_*`, an explicitly matching `--confirm-files-bucket` value, and an endpoint in `HRMS_RESTORE_MINIO_ALLOWED_ENDPOINTS`.

Never point these targets at a customer, staging, or production database/bucket. Never reuse a target containing data. The restore CLI in `backend/scripts/restore-backup.js` is deliberately disabled when `NODE_ENV=production`; it is a non-production drill interface, not an approved production recovery console.

## 4. Recovery sequence and consistency boundary

A complete recovery is a coordinated, staged operation across three independent systems:

1. Recover the Operational PostgreSQL database/schema from the bundle.
2. Recover the tenant's Central metadata into the separately provisioned Central restore database.
3. Recover optional tenant file objects into the separately provisioned restore bucket.

Each stage has its own transaction or cleanup behavior. There is no distributed transaction across PostgreSQL, Central PostgreSQL, and MinIO. A failure after an earlier stage can leave a partial recovery; preserve the recovery receipt, stop, and reconcile the stage outcomes before any cutover. Do not treat a successful Operational restore alone as a complete tenant recovery.

The restore service writes structured stage evidence when invoked through the drill CLI with `--evidence-file`. Keep that evidence with the incident record, restrict file permissions, and do not include credentials or raw secrets in the evidence.

## 5. Encryption key custody

`BACKUP_ENCRYPTION_KEY` is required to decrypt artifacts. The key is not embedded in the backup. A tenant-bound derivation prevents one tenant's key context from decrypting another tenant's v2 artifact, but it does not provide key escrow.

Before production use, the operator must establish a separately controlled secret escrow and recovery process for the exact key material used to create each retained backup generation, including:

- Access-controlled storage outside the backup provider and outside the backed-up databases.
- A documented custodian and break-glass approval path.
- Rotation/version identification and retention of prior decryption keys for the full backup-retention period.
- A recovery procedure that proves an authorized operator can retrieve the correct key without exposing it in logs, source control, tickets, or evidence files.

If the required historical key is unavailable, the encrypted artifact is not recoverable. Do not rotate or replace the key on the assumption that old backups will remain decryptable.

## 6. Scheduler and provider operations

The scheduler reads enabled tenant backup configurations from Central under platform-admin RLS and evaluates daily/weekly/monthly schedules in IST. A conditional Central `backup_config` claim prevents concurrent workers; a stale `running` claim can be reclaimed after 24 hours. Backup status and sanitized errors are written back to Central.

Before enabling a provider for a customer, an operator still needs to confirm provider credentials, folder/bucket ownership, retention behavior, outbound network policy, monitoring/alert routing, and a tested retrieval path. Source implementation alone is not evidence that a customer's provider is configured or reachable.

## 7. Required release evidence before GAP-0006 can close

- [ ] Approved row-level Operational export/import contract for shared and legacy tenants, or an explicit owner-approved permanent exclusion with product/data-retention consequences.
- [ ] Automated two-tenant isolation evidence proving shared exports and restores cannot read or write another tenant's rows.
- [ ] Disposable restore evidence for Operational data, Central metadata, and optional MinIO files, including interrupted/partial-stage recovery.
- [ ] Key escrow and historical-key recovery procedure exercised by an authorized custodian.
- [ ] Provider upload, retrieval, retention, and failure-alert evidence for each provider offered to customers.
- [ ] Production recovery execution path, authorization controls, audit trail, and customer communication/approval runbook.
- [ ] Owner sign-off on RPO/RTO targets and the evidence package for a customer recovery.

No RPO, RTO, provider availability, production restore readiness, or customer data recoverability is asserted by this source/runbook update.

## 8. Safety record

This runbook update does not execute tests or CI, connect to a database or provider, perform a restore, run a migration, change deployment settings, or access customer data. GAP-0006 remains **Partial / P0** until the release evidence above is supplied and the shared/legacy storage boundary is explicitly resolved.
