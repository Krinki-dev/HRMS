'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');
const { restoreBackupToIsolatedDatabase } = require('../shared/utils/backupRestoreService');
const { downloadBackupArtifact } = require('../shared/utils/backupService');
const { createEvidenceJournal } = require('../shared/utils/recoveryEvidenceJournal');

const ALLOWED_ARGUMENTS = new Set([
  '--file', '--provider', '--object-key', '--object-id', '--evidence-file',
  '--company-id', '--confirm-target', '--confirm-central-target', '--confirm-files-bucket',
]);

function readArguments(argv) {
  const values = {};
  for (let index = 0; index < argv.length; index += 1) {
    const key = argv[index];
    if (!ALLOWED_ARGUMENTS.has(key)) throw new Error('Unsupported restore argument: ' + key);
    const value = argv[index + 1];
    if (!value || value.startsWith('--')) throw new Error('A value is required for ' + key);
    if (Object.prototype.hasOwnProperty.call(values, key)) throw new Error('Duplicate restore argument: ' + key);
    values[key] = value;
    index += 1;
  }
  for (const key of ['--company-id', '--confirm-target', '--evidence-file']) {
    if (!values[key]) throw new Error('Missing required argument: ' + key);
  }
  const provider = String(values['--provider'] || 'local').toLowerCase();
  if (!['local', 'hrms', 'gdrive', 'onedrive'].includes(provider)) {
    throw new Error('Restore provider must be local, hrms, gdrive or onedrive.');
  }
  if (provider === 'local') {
    if (!values['--file'] || values['--object-key'] || values['--object-id']) {
      throw new Error('Local restore requires --file and no provider artifact ID.');
    }
  } else if (provider === 'hrms') {
    if (values['--file'] || values['--object-id'] || !values['--object-key']) {
      throw new Error('HRMS restore requires --object-key only.');
    }
  } else if (values['--file'] || values['--object-key'] || !values['--object-id']) {
    throw new Error('Google Drive and OneDrive restore require --object-id only.');
  }
  return { ...values, provider };
}

async function sha256File(filePath) {
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(filePath)) hash.update(chunk);
  return hash.digest('hex');
}

function validateManagedObjectKey(objectKey, companyId) {
  const prefix = 'tenants/' + companyId + '/';
  if (typeof objectKey !== 'string' || !objectKey.startsWith(prefix)) {
    throw new Error('Backup object key must belong to the supplied company.');
  }
  const filename = objectKey.slice(prefix.length);
  if (!/^backup_[A-Za-z0-9_.-]+\.enc$/.test(filename) || filename.includes('..')) {
    throw new Error('Managed backup object key has an invalid filename.');
  }
  return objectKey;
}

async function main(argv = process.argv.slice(2), env = process.env) {
  if (env.NODE_ENV === 'production') {
    throw new Error('The isolated restore drill CLI is disabled in production environments.');
  }
  const args = readArguments(argv);
  const evidencePath = path.resolve(args['--evidence-file']);
  const journal = await createEvidenceJournal(evidencePath, {
    mode: 'isolated_restore_drill',
    tenantId: args['--company-id'],
    provider: args.provider,
  }, env);
  let encryptedPath;
  let tempDirectory;
  try {
    if (args['--confirm-central-target'] && !env.HRMS_RESTORE_CENTRAL_TARGET_DATABASE_URL) {
      throw new Error('HRMS_RESTORE_CENTRAL_TARGET_DATABASE_URL is required for Central restore.');
    }
    if (args['--confirm-files-bucket'] && args['--confirm-files-bucket'] !== env.HRMS_RESTORE_FILES_BUCKET) {
      throw new Error('--confirm-files-bucket must exactly match HRMS_RESTORE_FILES_BUCKET.');
    }
    if (args['--confirm-files-bucket'] && !env.HRMS_RESTORE_FILES_BUCKET) {
      throw new Error('HRMS_RESTORE_FILES_BUCKET is required when file restore is confirmed.');
    }
    if (!env.HRMS_RESTORE_TARGET_DATABASE_URL) {
      throw new Error('HRMS_RESTORE_TARGET_DATABASE_URL must point to an isolated hrms_restore_* database.');
    }

    await journal.append({ type: 'artifact_retrieval_started', provider: args.provider });
    if (args.provider === 'local') {
      encryptedPath = path.resolve(args['--file']);
      const stats = await fs.promises.stat(encryptedPath).catch(() => null);
      if (!stats?.isFile()) throw new Error('Encrypted backup file does not exist.');
    } else {
      const artifactId = args.provider === 'hrms'
        ? validateManagedObjectKey(args['--object-key'], args['--company-id'])
        : args['--object-id'];
      tempDirectory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'hrms-restore-artifact-'));
      encryptedPath = path.join(tempDirectory, randomUUID() + '.enc');
      await downloadBackupArtifact(args.provider, args['--company-id'], artifactId, encryptedPath);
    }
    const stats = await fs.promises.stat(encryptedPath);
    await journal.append({
      type: 'artifact_retrieved',
      provider: args.provider,
      artifactBytes: stats.size,
      artifactSha256: await sha256File(encryptedPath),
    });

    const result = await restoreBackupToIsolatedDatabase({
      encryptedPath,
      companyId: args['--company-id'],
      targetDatabaseUrl: env.HRMS_RESTORE_TARGET_DATABASE_URL,
      expectedTargetDatabaseName: args['--confirm-target'],
      centralTargetDatabaseUrl: env.HRMS_RESTORE_CENTRAL_TARGET_DATABASE_URL || null,
      expectedCentralTargetDatabaseName: args['--confirm-central-target'] || null,
      restoreFilesBucket: args['--confirm-files-bucket'] || null,
      evidenceJournal: journal,
    });
    const finalEvidenceRecord = await journal.append({
      type: 'recovery_receipt_summary',
      status: result.recoveryEvidence.status,
      manifestSha256: result.manifestSha256 || null,
      encryptionVersion: result.recoveryEvidence.encryptionVersion,
      encryptionKeyId: result.recoveryEvidence.encryptionKeyId,
      operationalRestored: result.recoveryEvidence.operationalRestored,
      centralMetadataRestored: result.recoveryEvidence.centralMetadataRestored,
      fileObjectsRestored: result.recoveryEvidence.fileObjectsRestored,
    });
    return { ...result, sourceProvider: args.provider, evidenceFile: evidencePath, evidenceFinalHash: finalEvidenceRecord.hash };
  } catch (error) {
    const failureEvidenceRecord = await journal.append({
      type: 'restore_cli_failed',
      stage: error.recoveryEvidence?.stage || 'artifact_retrieval_or_preflight',
      errorCode: error.recoveryEvidence?.errorCode || error.code || error.name || 'RESTORE_FAILED',
      recoveryStatus: error.recoveryEvidence?.status || 'failed_before_restore',
    }).catch(() => {});
    error.evidenceFile = evidencePath;
    error.evidenceFinalHash = failureEvidenceRecord?.hash || null;
    throw error;
  } finally {
    await journal.close();
    if (tempDirectory) await fs.promises.rm(tempDirectory, { recursive: true, force: true }).catch(() => {});
  }
}

if (require.main === module) {
  main().then((result) => {
    process.stdout.write(JSON.stringify({
      status: 'restore_completed',
      bundleVersion: result.bundleVersion,
      provider: result.sourceProvider,
      operationalDatabase: result.targetDatabase,
      centralMetadata: result.centralMetadata?.restored ? 'restored' : 'not_present',
      restoredFiles: result.files?.restoredFiles || 0,
      filesBucket: result.files?.targetBucket || null,
      manifestSha256: result.manifestSha256,
      recoveryEvidence: result.recoveryEvidence,
      evidenceFile: result.evidenceFile,
      evidenceFinalHash: result.evidenceFinalHash,
    }) + '\n');
  }).catch((error) => {
    process.stderr.write(JSON.stringify({
      status: 'restore_failed',
      errorCode: error.recoveryEvidence?.errorCode || error.code || error.name || 'RESTORE_FAILED',
      recoveryEvidence: error.recoveryEvidence || null,
      evidenceFile: error.evidenceFile || null,
      evidenceFinalHash: error.evidenceFinalHash || null,
    }) + '\n');
    process.exitCode = 1;
  });
}

module.exports = { readArguments, validateManagedObjectKey, main };
