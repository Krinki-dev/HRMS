'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { randomUUID } = require('node:crypto');
const { restoreBackupToIsolatedDatabase } = require('../shared/utils/backupRestoreService');
const { downloadBackupArtifact } = require('../shared/utils/backupService');
const { createEvidenceJournal } = require('../shared/utils/recoveryEvidenceJournal');
const { validateProductionRecoveryApproval, consumeProductionRecoveryApprovalNonce } = require('../shared/utils/productionRecoveryApproval');

function readArguments(argv) {
  const values = {};
  const allowed = new Set(['--approval-file', '--evidence-file']);
  for (let index = 0; index < argv.length; index += 1) {
    const key = argv[index];
    if (!allowed.has(key)) throw new Error('Unsupported production recovery argument: ' + key);
    const value = argv[index + 1];
    if (!value || value.startsWith('--') || values[key]) {
      throw new Error('Missing or duplicate value for ' + key);
    }
    values[key] = value;
    index += 1;
  }
  if (!values['--approval-file'] || !values['--evidence-file']) {
    throw new Error('Production recovery requires --approval-file and --evidence-file.');
  }
  return values;
}

function databaseNameFromUrl(value, expectedPrefix) {
  let parsed;
  try { parsed = new URL(value); } catch { throw new Error('PRODUCTION_RECOVERY_TARGET_URL_INVALID'); }
  const name = decodeURIComponent(parsed.pathname.slice(1));
  if (!['postgres:', 'postgresql:'].includes(parsed.protocol) || !parsed.hostname
      || !parsed.username || !name.startsWith(expectedPrefix)) {
    throw new Error('PRODUCTION_RECOVERY_TARGET_NOT_ISOLATED');
  }
  return name;
}

async function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(filePath)) hash.update(chunk);
  return hash.digest('hex');
}

async function main(argv = process.argv.slice(2), env = process.env) {
  if (env.NODE_ENV !== 'production') {
    throw new Error('Production recovery runner is available only in NODE_ENV=production.');
  }
  const args = readArguments(argv);
  const evidencePath = path.resolve(args['--evidence-file']);
  const journal = await createEvidenceJournal(evidencePath, {
    mode: 'production_isolated_recovery',
    approvalFile: path.basename(args['--approval-file']),
  }, env);
  let tempDirectory;
  try {
    const approvalPath = path.resolve(args['--approval-file']);
    const approvalStats = await fs.promises.lstat(approvalPath);
    if (!approvalStats.isFile() || approvalStats.isSymbolicLink()
        || (approvalStats.mode & 0o077) !== 0 || approvalStats.size > 64 * 1024) {
      throw new Error('PRODUCTION_RECOVERY_APPROVAL_FILE_INVALID');
    }
    const document = JSON.parse(await fs.promises.readFile(approvalPath, 'utf8'));
    const verified = validateProductionRecoveryApproval(document, env);
    const payload = verified.payload;
    const operationalUrl = env.HRMS_RESTORE_TARGET_DATABASE_URL;
    const centralUrl = env.HRMS_RESTORE_CENTRAL_TARGET_DATABASE_URL;
    const operationalName = databaseNameFromUrl(operationalUrl, 'hrms_restore_');
    const centralName = databaseNameFromUrl(centralUrl, 'hrms_restore_central_');
    if (operationalName !== payload.targets.operationalDatabase
        || centralName !== payload.targets.centralDatabase
        || operationalName === centralName) {
      throw new Error('PRODUCTION_RECOVERY_TARGET_APPROVAL_MISMATCH');
    }
    const filesBucket = payload.targets.filesBucket || null;
    if (filesBucket !== (env.HRMS_RESTORE_FILES_BUCKET || null)) {
      throw new Error('PRODUCTION_RECOVERY_FILES_BUCKET_APPROVAL_MISMATCH');
    }
    if (payload.provider === 'hrms'
        && !String(payload.artifactId).startsWith('tenants/' + payload.tenantId + '/')) {
      throw new Error('PRODUCTION_RECOVERY_ARTIFACT_TENANT_MISMATCH');
    }

    const consumedNonce = await consumeProductionRecoveryApprovalNonce(payload, env);
    await journal.append({
      type: 'dual_approval_verified',
      incidentId: payload.incidentId,
      tenantId: payload.tenantId,
      provider: payload.provider,
      artifactReference: payload.artifactId,
      approvedBy: verified.approvedBy,
      approvalRoles: verified.approvalRoles,
      approvalDigest: verified.approvalDigest,
      approvalNonceDigest: consumedNonce,
      operationalTarget: operationalName,
      centralTarget: centralName,
      filesBucket,
      reason: payload.reason,
    });

    tempDirectory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'hrms-production-recovery-'));
    const encryptedPath = path.join(tempDirectory, randomUUID() + '.enc');
    await journal.append({ type: 'artifact_retrieval_started', provider: payload.provider });
    await downloadBackupArtifact(payload.provider, payload.tenantId, payload.artifactId, encryptedPath);
    const artifactStats = await fs.promises.stat(encryptedPath);
    await journal.append({
      type: 'artifact_retrieved',
      provider: payload.provider,
      artifactBytes: artifactStats.size,
      artifactSha256: await sha256File(encryptedPath),
    });

    const result = await restoreBackupToIsolatedDatabase({
      encryptedPath,
      companyId: payload.tenantId,
      targetDatabaseUrl: operationalUrl,
      expectedTargetDatabaseName: operationalName,
      centralTargetDatabaseUrl: centralUrl,
      expectedCentralTargetDatabaseName: centralName,
      restoreFilesBucket: filesBucket,
      evidenceJournal: journal,
    });
    if (!result.centralMetadata?.restored) {
      throw new Error('PRODUCTION_RECOVERY_CENTRAL_METADATA_REQUIRED');
    }
    const finalEvidenceRecord = await journal.append({
      type: 'production_recovery_staged',
      incidentId: payload.incidentId,
      status: 'restored_to_isolated_targets_not_cut_over',
      manifestSha256: result.manifestSha256 || null,
      encryptionVersion: result.recoveryEvidence.encryptionVersion,
      encryptionKeyId: result.recoveryEvidence.encryptionKeyId,
      operationalRestored: result.recoveryEvidence.operationalRestored,
      centralMetadataRestored: result.recoveryEvidence.centralMetadataRestored,
      fileObjectsRestored: result.recoveryEvidence.fileObjectsRestored,
      approvedBy: verified.approvedBy,
    });
    return {
      status: 'staged_for_recovery_acceptance',
      incidentId: payload.incidentId,
      operationalDatabase: operationalName,
      centralDatabase: centralName,
      filesBucket,
      recoveryEvidence: result.recoveryEvidence,
      evidenceFile: evidencePath,
      evidenceFinalHash: finalEvidenceRecord.hash,
      cutoverPerformed: false,
    };
  } catch (error) {
    const failureEvidenceRecord = await journal.append({
      type: 'production_recovery_failed',
      errorCode: error.recoveryEvidence?.errorCode || error.code || error.name || 'PRODUCTION_RECOVERY_FAILED',
      stage: error.recoveryEvidence?.stage || 'approval_or_preflight',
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
    process.stdout.write(JSON.stringify(result) + '\n');
  }).catch((error) => {
    process.stderr.write(JSON.stringify({
      status: 'production_recovery_failed',
      errorCode: error.recoveryEvidence?.errorCode || error.code || error.name || 'PRODUCTION_RECOVERY_FAILED',
      recoveryEvidence: error.recoveryEvidence || null,
      evidenceFile: error.evidenceFile || null,
      evidenceFinalHash: error.evidenceFinalHash || null,
    }) + '\n');
    process.exitCode = 1;
  });
}

module.exports = { readArguments, databaseNameFromUrl, main };
