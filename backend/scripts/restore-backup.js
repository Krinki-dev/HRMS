'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const {
  restoreBackupToIsolatedDatabase,
} = require('../shared/utils/backupRestoreService');
const {
  downloadBackupArtifact,
} = require('../shared/utils/backupService');

const ALLOWED_ARGUMENTS = new Set([
  '--file',
  '--provider',
  '--object-key',
  '--object-id',
  '--evidence-file',
  '--company-id',
  '--confirm-target',
  '--confirm-central-target',
  '--confirm-files-bucket',
]);

function readArguments(argv) {
  const values = {};
  for (let index = 0; index < argv.length; index += 1) {
    const key = argv[index];
    if (!ALLOWED_ARGUMENTS.has(key)) {
      throw new Error(`Unsupported restore argument: ${key}`);
    }
    const value = argv[index + 1];
    if (!value || value.startsWith('--')) {
      throw new Error(`A value is required for ${key}`);
    }
    if (Object.prototype.hasOwnProperty.call(values, key)) {
      throw new Error(`Duplicate restore argument: ${key}`);
    }
    values[key] = value;
    index += 1;
  }

  for (const key of ['--company-id', '--confirm-target']) {
    if (!values[key]) throw new Error(`Missing required argument: ${key}`);
  }

  const provider = String(values['--provider'] || 'local').toLowerCase();
  if (!['local', 'hrms', 'gdrive', 'onedrive'].includes(provider)) {
    throw new Error('Restore provider must be local, hrms, gdrive or onedrive.');
  }
  if (provider === 'local') {
    if (!values['--file'] || values['--object-key'] || values['--object-id']) {
      throw new Error('Local restore requires --file and does not accept a provider artifact ID.');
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

function validateManagedObjectKey(objectKey, companyId) {
  const prefix = `tenants/${companyId}/`;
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
  if (args['--confirm-central-target'] && !env.HRMS_RESTORE_CENTRAL_TARGET_DATABASE_URL) {
    throw new Error('HRMS_RESTORE_CENTRAL_TARGET_DATABASE_URL is required when --confirm-central-target is supplied.');
  }
  if (args['--confirm-files-bucket'] && !env.HRMS_RESTORE_FILES_BUCKET) {
    throw new Error('HRMS_RESTORE_FILES_BUCKET is required when --confirm-files-bucket is supplied.');
  }
  if (args['--confirm-files-bucket'] && args['--confirm-files-bucket'] !== env.HRMS_RESTORE_FILES_BUCKET) {
    throw new Error('--confirm-files-bucket must exactly match HRMS_RESTORE_FILES_BUCKET.');
  }
  if (!env.HRMS_RESTORE_TARGET_DATABASE_URL) {
    throw new Error('HRMS_RESTORE_TARGET_DATABASE_URL must point to a separately created hrms_restore_* database.');
  }

  let encryptedPath;
  let tempDirectory;
  try {
    if (args.provider === 'local') {
      encryptedPath = path.resolve(args['--file']);
      const stats = await fs.promises.stat(encryptedPath).catch(() => null);
      if (!stats?.isFile()) throw new Error('Encrypted backup file does not exist.');
    } else {
      const artifactId = args.provider === 'hrms'
        ? validateManagedObjectKey(args['--object-key'], args['--company-id'])
        : args['--object-id'];
      tempDirectory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'hrms-restore-artifact-'));
      encryptedPath = path.join(tempDirectory, `${randomUUID()}.enc`);
      await downloadBackupArtifact(args.provider, args['--company-id'], artifactId, encryptedPath);
    }

    let result;
    try {
      result = await restoreBackupToIsolatedDatabase({
        encryptedPath,
        companyId: args['--company-id'],
        targetDatabaseUrl: env.HRMS_RESTORE_TARGET_DATABASE_URL,
        expectedTargetDatabaseName: args['--confirm-target'],
        centralTargetDatabaseUrl: env.HRMS_RESTORE_CENTRAL_TARGET_DATABASE_URL || null,
        expectedCentralTargetDatabaseName: args['--confirm-central-target'] || null,
        restoreFilesBucket: args['--confirm-files-bucket'] || null,
      });
    } catch (error) {
      if (args['--evidence-file']) {
        const failureEvidence = error.recoveryEvidence || {
          status: 'failed_before_restore',
          tenantId: args['--company-id'],
          stage: 'preflight',
          failedAt: new Date().toISOString(),
          errorCode: error.code || error.name || 'RESTORE_FAILED',
        };
        const failurePath = path.resolve(args['--evidence-file']);
        await fs.promises.writeFile(failurePath, `${JSON.stringify(failureEvidence, null, 2)}\n`, {
          flag: 'wx',
          mode: 0o600,
        }).then(() => { error.evidenceFile = failurePath; }).catch(() => {});
      }
      throw error;
    }
    let evidenceFile = null;
    if (args['--evidence-file']) {
      evidenceFile = path.resolve(args['--evidence-file']);
      await fs.promises.writeFile(evidenceFile, `${JSON.stringify(result.recoveryEvidence, null, 2)}\n`, {
        flag: 'wx',
        mode: 0o600,
      });
    }
    return { ...result, sourceProvider: args.provider, evidenceFile };
  } catch (error) {
    if (args['--evidence-file'] && !error.evidenceFile) {
      const failureEvidence = error.recoveryEvidence || {
        status: 'failed_before_restore',
        tenantId: args['--company-id'],
        stage: 'artifact_retrieval_or_preflight',
        failedAt: new Date().toISOString(),
        errorCode: error.code || error.name || 'RESTORE_FAILED',
      };
      const failurePath = path.resolve(args['--evidence-file']);
      await fs.promises.writeFile(failurePath, `${JSON.stringify(failureEvidence, null, 2)}\\n`, {
        flag: 'wx',
        mode: 0o600,
      }).then(() => { error.evidenceFile = failurePath; }).catch(() => {});
    }
    throw error;
  } finally {
    if (tempDirectory) {
      await fs.promises.rm(tempDirectory, { recursive: true, force: true }).catch(() => {});
    }
  }
}

if (require.main === module) {
  main().then((result) => {
    process.stdout.write(`${JSON.stringify({
      status: result.bundleVersion ? 'restore_completed' : 'restore_completed_legacy_operational_only',
      bundleVersion: result.bundleVersion,
      provider: result.sourceProvider,
      operationalDatabase: result.targetDatabase,
      centralMetadata: result.centralMetadata?.restored ? 'restored' : 'not_present',
      restoredFiles: result.files?.restoredFiles || 0,
      filesBucket: result.files?.targetBucket || null,
      manifestSha256: result.manifestSha256,
      recoveryEvidence: result.recoveryEvidence,
      evidenceFile: result.evidenceFile,
    })}\n`);
  }).catch((error) => {
    process.stderr.write(`${JSON.stringify({
      status: 'restore_failed',
      errorCode: error.recoveryEvidence?.errorCode || error.code || error.name || 'RESTORE_FAILED',
      recoveryEvidence: error.recoveryEvidence || null,
      evidenceFile: error.evidenceFile || null,
    })}\n`);
    process.exitCode = 1;
  });
}

module.exports = {
  readArguments,
  validateManagedObjectKey,
  main,
};
