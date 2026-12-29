# GAP-0006 — Backup, Encryption, Evidence and Recovery Runbook

**Status:** Partial / P0. Dedicated-storage backup and staged recovery source paths are implemented. Shared/legacy row-level export remains fail-closed; no production recovery or recovery drill has been executed.
**Scope:** Source-controlled backup/recovery controls and operator procedure. This document does not authorize a live restore, migration, provider change, cutover, or customer-data operation.

## 0. Independent backup destinations (GAP-0075)

Every enabled tenant backup produces one authenticated encrypted artifact and treats the destinations as independent copies:

- **Syntern-managed storage:** mandatory baseline destination in the private MinIO/S3-compatible backup bucket, under a tenant UUID prefix.
- **Customer Google Drive:** an additional destination when the customer's Drive credentials are configured.
- **Customer OneDrive:** an additional destination when the customer's OneDrive credentials are configured.

A failure at one destination must not prevent upload attempts to the others. The run result must distinguish complete success from partial success and expose per-destination outcomes. Retention cleanup is performed only after a successful upload to that destination; a failed upload must never trigger cleanup there. The same encrypted artifact is reused across destinations.

This source contract does not itself prove provider connectivity, capacity, key custody, restore readiness or a production SLA.

## 0.1 GFS retention policy (approved)

Use a Grandfather-Father-Son (GFS) recovery-point policy across each configured destination:

| Class | Selection | Retention |
|---|---|---:|
| Daily | Every scheduled daily recovery point | 30 days |
| Weekly | First daily point after the prior week closes (Monday, India time) | 12 weeks |
| Monthly | First daily point after the prior month closes (day 1, India time) | 12 months |
| Yearly legal archive | First daily point after the prior calendar year closes (1 January, India time) | 8 years |

One encrypted daily artifact may carry multiple retention classes. Its effective expiry is the latest expiry among all its assigned classes; a short-term cleanup must never delete a point that also carries a longer-term class. This is GFS point marking, not four independent full database dumps. Every yearly point is copied to Syntern-managed storage and to each customer Drive destination configured for that tenant.

Retention metadata is embedded in the artifact filename using a controlled `__gfs-d30-w12-m12-y8` suffix. Unknown/legacy backup names are preserved; never apply a blanket 30-day deletion to an artifact without an explicit recognized retention class. A failed destination upload must not trigger cleanup on that destination. Yearly-tagged artifacts use `y8` by default. A paid `backup_retention_extension` add-on may configure 9–100 years; checkout pricing is calculated per additional year and the selected duration is persisted only after verified payment. The platform pricing catalog must have a positive owner-configured price before the add-on can be purchased. The database enforces `retention_years BETWEEN 8 AND 100`; the scheduler honors a value above 8 only while the paid add-on is active and the tenant subscription is in date. Platform Admins can place and release audited tenant-wide legal holds; while any hold is active, cleanup is blocked across all destinations. A per-tenant/per-year/per-provider evidence ledger is written only after remote SHA-256 read-back succeeds for that year's annual archive. Daily/weekly/monthly points are not deleted until the corresponding year's verified annual archive evidence exists in that same destination.

**Legal retention precedence:** eight years is the platform's standard yearly archive baseline, not permission to shorten any longer applicable legal, regulatory, investigation, dispute, or customer-contract retention. Companies Act accounting books may require eight financial years; the Income-tax Rules, 2026 specify seven tax years for covered books/documents and daily backups on servers physically located in India. The policy engine must apply record-class and customer/jurisdiction overrides before deletion. Where the required legal location applies, a non-India cloud copy alone is not sufficient.

**Deletion safety:** a yearly archive must not be deleted by daily/weekly/monthly cleanup. Before any yearly expiry deletion is enabled, implement and check an auditable legal-hold/release workflow and verify that no longer statutory/customer retention applies. Until that workflow is present, yearly archives must fail closed and remain preserved after the nominal eight-year date. Before cleanup, the source now downloads the just-uploaded encrypted artifact from each destination (MinIO, Google Drive or OneDrive) and compares its SHA-256 with the local artifact. A mismatch or failed read-back marks that destination failed and skips its cleanup. This source implementation still requires provider sandbox integration and restore-drill evidence before production acceptance.



## 1. Supported backup scope and bundle contract

Automated backup is supported only when the Central tenant record is classified `READY` and Operational storage is:

- `DEDICATED_SCHEMA`: the UUID-derived tenant schema in the configured PostgreSQL database.
- `DEDICATED_DATABASE`: a separately provisioned tenant PostgreSQL database, subject to the storage resolver's Enterprise/customer-managed rules.

The encrypted bundle contains:

1. Operational PostgreSQL dump, gzip-compressed.
2. Tenant-scoped Central metadata from the explicit allowlist in `centralBackupSnapshot.js`.
3. Tenant-owned MinIO objects only when Central `backup_config.include_files` is enabled.
4. Manifest entries with byte lengths and SHA-256 digests.

Every new encrypted artifact uses the versioned `HRMSBK03` envelope: AES-256-GCM, tenant UUID and key ID bound as authenticated additional data, random per-artifact IV, and a key ID stored in the authenticated header. The decryptor retains compatibility with `HRMSBK01` and `HRMSBK02` artifacts.

Artifact providers supported by source are HRMS-managed MinIO, Google Drive, and OneDrive. Provider retrieval checks tenant/folder ownership before downloading.

## 2. Shared and legacy row-level export — deliberately blocked

**Never use whole-database or whole-schema `pg_dump` for a shared `public` schema.** It can include rows belonging to other tenants.

The shared-tier gate now requires every Operational model to carry all of the following in the reviewed ownership manifest:

- `backupVerified: true`
- An explicit `backupDisposition` from the allowlisted dispositions in `sharedTenantBackupContract.js`.
- A reviewed `backupOwnerPredicate` that binds the row to the requested tenant.
- A reviewed `backupDependencyGroup` that establishes safe restore ordering.

Even if that manifest gate is satisfied, a reviewed row-level exporter/importer must still be wired; the current source intentionally returns `BACKUP_SHARED_DATABASE_EXPORTER_UNAVAILABLE` rather than falling through to `pg_dump`.

The existing 88-model inventory is not that contract: it records 71 `NEEDS_RECHECK` and 17 `NOT_ASSESSED` models, and has no backup-specific verified predicates/dispositions. Dependent and polymorphic references, global reference rows, keyed records, retained-shared records, cycles, deferred constraints and cross-database identity links need explicit export/import semantics. A safe row-level implementation cannot be inferred from table names or the migration ownership inventory.

Legacy/unclassified storage remains blocked with `BACKUP_LEGACY_STORAGE_UNCLASSIFIED`. Do not infer its ownership boundary from database name, schema name, plan or historical convention. No shared or legacy backup is represented as complete by this batch.

## 3. Encryption keyring, historical keys and rotation

### Environment contract

New backups require:

- `BACKUP_ENCRYPTION_KEYRING_JSON`: JSON object mapping key IDs (1–16 ASCII letters/digits/dot/underscore/hyphen) to independent random secrets of at least 32 characters.
- `BACKUP_ENCRYPTION_CURRENT_KEY_ID`: exact key ID used for newly written artifacts.
- `BACKUP_ENCRYPTION_LEGACY_KEY`: original pre-keyring secret needed to decrypt v1/v2 artifacts, retained until those artifacts expire or are re-encrypted.
- `HRMS_RECOVERY_EVIDENCE_HMAC_KEY`: separate HMAC secret for evidence journals.
- `HRMS_RECOVERY_APPROVER_PUBLIC_KEYS_JSON`: registered Ed25519 public keys for the two production recovery approvers; private keys remain offline with their owners.

Do not reuse the application's general `ENCRYPTION_KEY`, SMTP credentials, database credentials or the evidence HMAC key as a backup encryption key.

### Rotation procedure

1. Generate a new high-entropy secret in the approved secret manager. Assign a new key ID; never overwrite an existing key ID with different material.
2. Add the new key to `BACKUP_ENCRYPTION_KEYRING_JSON` while retaining every historical key still referenced by retained backups. Keep the original v1/v2 key in `BACKUP_ENCRYPTION_LEGACY_KEY`.
3. Change only `BACKUP_ENCRYPTION_CURRENT_KEY_ID` to the new ID. New artifacts then record that ID in their authenticated envelope. Existing artifacts remain decryptable using the retained key IDs.
4. Confirm key custody, access logging, break-glass custodians and a separate recovery copy before removing any old key. Never log or export the JSON keyring; operational key inventories must list key IDs and retention dates only, never secret values.
5. Remove a historical key only after the retention inventory proves no retained backup references it and the owner approves removal. If the key ID is unknown or its secret is missing, restore must fail closed with `BACKUP_HISTORICAL_ENCRYPTION_KEY_UNAVAILABLE`.

The key ID is recorded in backup return metadata and recovery evidence. It is not a substitute for key escrow. The repository does not store encryption secrets and does not pretend to implement a cloud KMS. Production secret-manager replication, custodian identity proof and key recovery remain environment-owner responsibilities.

## 4. Multi-system recovery evidence

The restore path records separate stages for:

- Artifact retrieval and SHA-256.
- Envelope version, key ID and authenticated decryption.
- Bundle manifest and section checksum validation.
- Operational target preflight, SQL commit and post-restore catalog/FK checks.
- Central target preflight and tenant metadata restoration.
- Optional file-bucket preflight and MinIO object restoration.
- Completion or partial failure, including which systems were already restored.

`recoveryEvidenceJournal.js` writes append-only JSONL records with monotonically increasing sequence numbers, previous-record hash, SHA-256 chain hash and HMAC-SHA-256. Files are created exclusively with mode `0600`; the HMAC key is separate from the backup encryption key. The verifier is:

```powershell
node backend/scripts/verify-recovery-evidence.js <journal.jsonl> [trusted-final-sha256]
```

A valid chain detects record modification, reordering and interior deletion when checked against its trusted final hash. It cannot by itself detect deletion of the entire file or truncation of its tail. After each recovery, copy the journal and final hash to an independently controlled, append-only incident/evidence repository; record that external evidence reference in the incident ticket. Never store credentials, database URLs, tokens or raw key material in the journal.

Operational DB, Central DB and MinIO are not one distributed transaction. A failure after one stage may leave a partial restore. Preserve the journal, stop further activity, reconcile each stage and restart only against newly provisioned empty targets. Do not treat Operational-only success as complete tenant recovery.

## 5. Production recovery authorization and execution

The ordinary `restore-backup.js` command remains a non-production drill tool and is disabled when `NODE_ENV=production`.

The separate `backend/scripts/production-recovery.js` runner is production-only and requires:

- A mode-0600 approval document with incident ID, tenant UUID, provider/artifact reference, reason, expiry, unique 256-bit nonce, and exact isolated Operational/Central database names plus optional isolated files bucket.
- Two independent Ed25519 signatures: one `incident_commander` and one `data_owner`. The runner contains only public keys from `HRMS_RECOVERY_APPROVER_PUBLIC_KEYS_JSON`; private keys remain with operators/offline signing devices. The nonce is consumed with exclusive file creation in durable shared `HRMS_RECOVERY_APPROVAL_NONCE_DIR` to prevent replay across runners sharing that store.
- Each operator signs the same payload offline with `backend/scripts/sign-recovery-approval.js`, their own Ed25519 private-key file (mode 0600), and a separate output file. The second operator signs the first operator's output; the final file must contain exactly two distinct operators and roles.
- A short-lived approval (maximum four hours) bound to the exact tenant, artifact and restore target names.
- Production secret-manager values for the historical backup keyring and `HRMS_RECOVERY_EVIDENCE_HMAC_KEY`, plus the approver public keys and durable shared nonce directory.
- Explicit restore target URLs whose database names exactly match the signed approval and whose hosts are in `HRMS_RESTORE_ALLOWED_HOSTS`; optional file bucket must exactly match the signed approval and `HRMS_RESTORE_FILES_BUCKET`.

The approval draft has a `payload` object (version 1, tenantId, provider, artifactId, nonce as 64 hex characters, incidentId, reason, issuedAt, expiresAt, and targets with operationalDatabase, centralDatabase and optional filesBucket) plus an empty `approvals: []` array. Generate the nonce with `node -p "require('node:crypto').randomBytes(32).toString('hex')"` and keep the signed payload unchanged between signers.

Offline signing commands (each private key is held by its owner and never copied to the recovery host):

```powershell
node backend/scripts/sign-recovery-approval.js --input approval-draft.json --output approval-step1.json --operator-id <incident-commander-id> --role incident_commander --private-key-file <commander-private-key.pem>
node backend/scripts/sign-recovery-approval.js --input approval-step1.json --output signed-approval.json --operator-id <data-owner-id> --role data_owner --private-key-file <data-owner-private-key.pem>
```

Invocation:

```powershell
node backend/scripts/production-recovery.js --approval-file <signed-approval.json> --evidence-file <incident-recovery.jsonl>
```

The runner rejects legacy operational-only artifacts that lack Central metadata, retrieves the approved artifact, verifies tenant binding and encryption, then restores only to separately named empty `hrms_restore_*`, `hrms_restore_central_*` and optional `hrms_restore_files_*` targets. It does **not** overwrite the live customer database, change DNS, update tenant routing, switch traffic or perform cutover. Its successful result is `staged_for_recovery_acceptance`, not a declaration that the service is recovered.

### Mandatory human recovery sequence after staging

1. **Incident declaration:** open the incident, record tenant and impact, freeze risky writes or agree a maintenance window, and obtain the two signed approvals.
2. **Isolated restore:** run the production recovery command against newly provisioned isolated targets. Do not reuse any target with existing objects or data.
3. **Acceptance:** verify tenant identity, schema/migration compatibility, row counts and business-critical records, Central tenant/user/module/billing metadata, file-object counts and sampled file hashes, foreign-key validity, login/authorization and application smoke checks. Record RPO/RTO achieved and all exceptions. These checks are a required operational acceptance step; the source runner does not claim to perform business-level parity.
4. **Cutover decision:** incident commander and data owner approve the exact routing/cutover plan, rollback point and customer communication. Perform the actual routing/cutover only through the separately authorized deployment/operations process. The recovery script never performs this step.
5. **Post-cutover:** monitor errors, authentication, tenant isolation, background jobs, billing state and file access; preserve the pre-cutover state and evidence for rollback; close the incident only after owner sign-off.

If isolated acceptance fails, do not cut over. Keep the live system unchanged, preserve the partial-recovery journal, discard/re-provision the isolated targets under the approved procedure and investigate.

## 6. External dependencies and owner actions (not source-code tasks)

The repository contains the application-side provider adapters and recovery controls, but it does not contain or provision the external accounts, secrets, custody, or immutable evidence destination. **No external account access is required from the coding assistant to continue source-only work.** The following are owner/deployment tasks:

| Dependency | What it means | Trial / development | Production |
|---|---|---|---|
| Backup destination | Where encrypted backup artifacts are stored. | Owner may connect a personal Google Drive or OneDrive account, or a test MinIO bucket. | Configure a dedicated company/customer-controlled Drive or OneDrive account (or approved private object storage) with least-privilege access and tenant-specific folder/bucket boundaries. |
| Google Drive authorization | OAuth client, redirect/callback, consent and refresh-token lifecycle. | Owner authorizes a test account; never paste refresh tokens into chat or commit them. | Dedicated OAuth application/account, approved redirect URI, consent, secure refresh-token storage, rotation and revocation procedure. The current adapter uses a refresh token; provider connection has not been exercised in this batch. |
| OneDrive authorization | Microsoft Entra application, tenant ID, client secret, service-user UPN and Graph application permissions/admin consent. | Test tenant/account only. | Customer/company-controlled Entra app and service account, least-privilege permissions, admin consent, secret rotation and access review. |
| Backup key custody | The keyring and historical keys used to decrypt retained artifacts. | Use generated non-production keys kept outside source control. | Store BACKUP_ENCRYPTION_KEYRING_JSON, current key ID, legacy key and evidence HMAC key in an approved secret manager; separate custodians and a tested recovery copy are required. |
| Recovery approvals | Two distinct people authorize a production isolated restore. | Exercise only with test keys and isolated test targets. | Register trusted Ed25519 public keys; keep private keys offline with the incident commander and data owner; govern rotation/revocation and durable nonce storage. |
| Independent evidence storage | A second, independently controlled location for the JSONL journal and trusted final hash. | A separate test evidence destination. | Immutable/append-only storage controlled outside the application account, with retention and access logs. |
| Recovery acceptance | Proof that Operational DB, Central DB and files can be restored together. | Disposable PostgreSQL/MinIO test targets only. | Customer-specific RPO/RTO, maintenance/write-freeze, acceptance, cutover and rollback sign-off by the incident commander and data owner. |

**Important:** Supabase is an Operational/Central database hosting choice, not a substitute for an independent backup artifact destination or secret manager. A personal Supabase project may be used for a trial only where its data and credentials are disposable/test-only. Production must use the customer's approved database project and separately controlled backup destination/credentials.

### Is a Secret Manager integration currently present?

No cloud Secret Manager/KMS API integration or automatic secret provisioning is evidenced in the current backup code. “Keep in the secret manager” is an operational custody requirement: an authorized operator places the required environment secrets in the deployment platform's secret store and injects them at runtime. It does not mean the HRMS application currently connects to AWS Secrets Manager, Google Secret Manager, Azure Key Vault or another vault. Do not add a fake integration or store secrets in Git. If a managed-vault connector is later selected, it requires a separate provider decision and implementation.

## 7. Required release evidence still outstanding

- [ ] Complete reviewed per-model backup ownership/dependency/disposition contract for all 88 Operational models.
- [ ] Implement and wire a row-level shared export/import engine; prove two-tenant isolation and all dependency/reference cases on disposable PostgreSQL before enabling shared tier.
- [ ] Explicit legacy storage classification and a safe row-level or dedicated-target strategy for each legacy tenant class.
- [ ] External secret-manager escrow, independent custodians, access logs, historical-key inventory and exercised recovery of each retained key generation.
- [ ] External immutable evidence storage and trusted final-hash anchoring for every recovery journal.
- [ ] Two-person Ed25519 production approval signing process, offline private-key custody, public-key rotation/revocation and durable shared nonce-store governance.
- [ ] Disposable end-to-end recovery acceptance across Operational DB, Central DB and MinIO, including injected partial failures and replay/rollback handling.
- [ ] Production customer-specific RPO/RTO, maintenance, write-freeze, customer communication, cutover and rollback approval.

No tests, CI, restore drill, provider connection, production database access, migration, deployment, DNS change or customer-data operation was performed for this batch. GAP-0006 remains **Partial / P0** until the shared/legacy export contract and the independent operational evidence above are completed.
