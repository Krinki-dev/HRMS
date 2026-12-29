'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { createGunzip } = require('node:zlib');
const { Pool } = require('pg');
const {
  decryptBackupFile,
  readBackupEncryptionMetadata,
  prepareIsolatedRestoreBucket,
  restoreTenantFilesToIsolatedBucket,
} = require('./backupService');
const { unpackBackupBundle } = require('./backupBundle');
const {
  validateCentralTenantSnapshot,
  restoreCentralTenantSnapshot,
  assertCentralTenantRestoreTargetEmpty,
  snapshotDigest,
} = require('./centralBackupSnapshot');

const COMPANY_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const RESTORE_DATABASE_PATTERN = /^hrms_restore_[a-z0-9_]{3,48}$/;

function assertRestoreHostAllowed(hostname, env = process.env) {
  const rawHost = String(hostname || '').toLowerCase();
  const host = rawHost.startsWith('[') && rawHost.endsWith(']') ? rawHost.slice(1, -1) : rawHost;
  const localHosts = new Set(['localhost', '127.0.0.1', '::1']);
  const allowedHosts = new Set(String(env.HRMS_RESTORE_ALLOWED_HOSTS || '')
    .split(',').map((item) => item.trim().toLowerCase()).filter(Boolean));
  if (!localHosts.has(host) && !allowedHosts.has(host)) {
    throw new Error('RESTORE_TARGET_HOST_NOT_ALLOWLISTED');
  }
  return true;
}

function parseRestoreTarget(databaseUrl, expectedDatabaseName) {
  let parsed;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    throw new Error('A valid isolated PostgreSQL restore target URL is required.');
  }
  if (!['postgres:', 'postgresql:'].includes(parsed.protocol)
      || !parsed.hostname || !parsed.username || !parsed.pathname || parsed.pathname === '/') {
    throw new Error('Restore target must be a complete PostgreSQL connection URL.');
  }
  assertRestoreHostAllowed(parsed.hostname);
  const databaseName = decodeURIComponent(parsed.pathname.slice(1));
  if (!RESTORE_DATABASE_PATTERN.test(databaseName)) {
    throw new Error('Restore is restricted to a separately created hrms_restore_* database.');
  }
  if (expectedDatabaseName !== databaseName) {
    throw new Error('Explicit restore database confirmation does not match the target URL.');
  }
  if (parsed.searchParams.has('schema')) {
    throw new Error('Restore target URL must not include a schema override.');
  }
  return {
    host: parsed.hostname,
    port: parsed.port || '5432',
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    databaseName,
    sslmode: parsed.searchParams.get('sslmode') || null,
    sslrootcert: parsed.searchParams.get('sslrootcert') || null,
    sslcert: parsed.searchParams.get('sslcert') || null,
    sslkey: parsed.searchParams.get('sslkey') || null,
  };
}

function buildEmptyTargetGuardSql() {
  return `DO $hrms_restore_guard$
  BEGIN
    IF EXISTS (
      SELECT 1
      FROM pg_catalog.pg_class c
      JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'
        AND c.relkind IN ('r', 'p', 'v', 'm', 'S', 'f')
    ) THEN
      RAISE EXCEPTION 'HRMS restore refused: target database is not empty';
    END IF;
    IF EXISTS (
      SELECT 1
      FROM pg_catalog.pg_namespace n
      WHERE n.nspname !~ '^pg_' AND n.nspname NOT IN ('information_schema', 'public')
    ) THEN
      RAISE EXCEPTION 'HRMS restore refused: target contains a pre-existing user schema';
    END IF;
  END
  $hrms_restore_guard$;
  `;
}

function validateCentralRestoreTargetName(databaseUrl, expectedDatabaseName) {
  let parsed;
  try { parsed = new URL(databaseUrl); } catch { throw new Error('CENTRAL_RESTORE_TARGET_INVALID'); }
  const name = decodeURIComponent(parsed.pathname.slice(1));
  if (!['postgres:', 'postgresql:'].includes(parsed.protocol) || !parsed.hostname
      || !parsed.username || !/^hrms_restore_central_[a-z0-9_]{3,48}$/.test(name)
      || name !== expectedDatabaseName || parsed.searchParams.has('schema')) {
    throw new Error('CENTRAL_RESTORE_TARGET_MUST_BE_EXPLICIT_ISOLATED_DATABASE');
  }
  assertRestoreHostAllowed(parsed.hostname);
  return name;
}

async function restoreBackupToIsolatedDatabase({
  encryptedPath,
  companyId,
  targetDatabaseUrl,
  expectedTargetDatabaseName,
  centralTargetDatabaseUrl,
  expectedCentralTargetDatabaseName,
  restoreFilesBucket,
  spawnImpl = spawn,
  poolFactory = (config) => new Pool(config),
  decryptFile = decryptBackupFile,
  evidenceJournal = null,
}) {
  if (!COMPANY_ID_PATTERN.test(String(companyId || ''))) {
    throw new Error('A valid company UUID is required to decrypt this backup.');
  }
  if (!encryptedPath || !fs.existsSync(encryptedPath) || !fs.statSync(encryptedPath).isFile()) {
    throw new Error('Encrypted backup file does not exist.');
  }
  const target = parseRestoreTarget(targetDatabaseUrl, expectedTargetDatabaseName);
  const tempDirectory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'hrms-restore-'));
  const payloadPath = path.join(tempDirectory, `${randomUUID()}.payload`);
  const sqlPath = path.join(tempDirectory, `${randomUUID()}.sql`);
  let pool;
  const recoveryState = {
    status: 'in_progress',
    tenantId: companyId,
    operationalDatabase: target.databaseName,
    centralDatabase: expectedCentralTargetDatabaseName || null,
    filesBucket: restoreFilesBucket || null,
    operationalRestored: false,
    centralMetadataRestored: false,
    fileObjectsIncluded: false,
    fileObjectsRestored: 0,
    fileBytesRestored: 0,
    startedAt: new Date().toISOString(),
    stage: 'decrypting',
    encryptionVersion: null,
    encryptionKeyId: null,
    evidenceJournal: evidenceJournal ? 'authenticated_hash_chain' : 'not_requested',
  };

  async function recordRecoveryStage(stage, status = 'completed', details = {}) {
    recoveryState.stage = stage;
    if (evidenceJournal) {
      await evidenceJournal.append({
        type: 'recovery_stage',
        tenantId: companyId,
        stage,
        status,
        details,
      });
    }
  }

  try {
    const encryptionMetadata = await readBackupEncryptionMetadata(encryptedPath);
    recoveryState.encryptionVersion = encryptionMetadata.version;
    recoveryState.encryptionKeyId = encryptionMetadata.keyId;
    await recordRecoveryStage('encrypted_artifact_identified', 'completed', {
      encryptionVersion: encryptionMetadata.version,
      encryptionKeyId: encryptionMetadata.keyId,
      algorithm: encryptionMetadata.algorithm,
    });
    await decryptFile(encryptedPath, companyId, payloadPath);
    await recordRecoveryStage('artifact_decrypted_and_authenticated');
    recoveryState.stage = 'unpacking_and_checksum_validation';
    const unpacked = await unpackBackupBundle(payloadPath, tempDirectory, companyId);
    await recordRecoveryStage('bundle_integrity_verified', 'completed', {
      bundleVersion: unpacked.manifest?.version || 0,
      manifestSha256: unpacked.manifestSha256 || null,
      filesIncluded: Boolean(unpacked.manifest?.filesIncluded),
      fileObjectCount: unpacked.fileArtifacts?.length || 0,
    });
    recoveryState.fileObjectsIncluded = Boolean(unpacked.manifest?.filesIncluded);
    recoveryState.manifestSha256 = unpacked.manifestSha256 || null;
    let filesBucketPrepared = false;
    if (unpacked.fileArtifacts?.length) {
      if (!restoreFilesBucket) throw new Error('RESTORE_FILES_BUCKET_REQUIRED_FOR_BACKUP_WITH_MINIO_FILES');
      await prepareIsolatedRestoreBucket(restoreFilesBucket);
      filesBucketPrepared = true;
    }
    let centralRestore = null;
    let centralSnapshotToRestore = null;
    if (unpacked.centralSnapshot) {
      validateCentralTenantSnapshot(unpacked.centralSnapshot, companyId);
      const digest = snapshotDigest(unpacked.centralSnapshot);
      if (digest !== unpacked.manifest?.centralMetadata?.snapshotSha256) {
        throw new Error('CENTRAL_BACKUP_SNAPSHOT_CHECKSUM_MISMATCH');
      }
      if (!centralTargetDatabaseUrl || !expectedCentralTargetDatabaseName) {
        throw new Error('CENTRAL_RESTORE_TARGET_REQUIRED_FOR_COMPLETE_BUNDLE_RECOVERY');
      }
      const centralDatabaseName = validateCentralRestoreTargetName(
        centralTargetDatabaseUrl,
        expectedCentralTargetDatabaseName,
      );
      if (centralDatabaseName === expectedTargetDatabaseName) {
        throw new Error('OPERATIONAL_AND_CENTRAL_RESTORE_TARGETS_MUST_BE_DIFFERENT');
      }
      await assertCentralTenantRestoreTargetEmpty({
        targetDatabaseUrl: centralTargetDatabaseUrl,
        expectedTargetDatabaseName: expectedCentralTargetDatabaseName,
      });
      centralSnapshotToRestore = unpacked.centralSnapshot;
      await recordRecoveryStage('central_target_preflight_complete', 'completed', {
        centralDatabase: expectedCentralTargetDatabaseName,
      });
    }

    async function restoreCentralMetadata() {
      if (!centralSnapshotToRestore) return null;
      return restoreCentralTenantSnapshot(centralSnapshotToRestore, {
        companyId,
        targetDatabaseUrl: centralTargetDatabaseUrl,
        expectedTargetDatabaseName: expectedCentralTargetDatabaseName,
      });
    }

    await pipeline(
      fs.createReadStream(unpacked.operationalDumpPath),
      createGunzip(),
      fs.createWriteStream(sqlPath, { flags: 'wx', mode: 0o600 }),
    );
    const sqlStats = await fs.promises.stat(sqlPath);
    if (!sqlStats.size) throw new Error('Decrypted backup contains an empty SQL dump.');

    const connectionString = targetDatabaseUrl;
    pool = poolFactory({ connectionString, max: 1, connectionTimeoutMillis: 10000 });
    const targetState = await pool.query(`
      SELECT
        COUNT(*) FILTER (WHERE c.relkind IN ('r', 'p', 'v', 'm', 'S', 'f'))::int AS object_count,
        COUNT(DISTINCT n.nspname)::int AS schema_count
      FROM pg_catalog.pg_class c
      JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'
    `);
    if (Number(targetState.rows[0]?.object_count || 0) !== 0
        || Number(targetState.rows[0]?.schema_count || 0) > 1) {
      throw new Error('Restore target is not empty; no data was changed.');
    }
    await pool.end();
    pool = null;

    const args = [
      '--no-password',
      '--set=ON_ERROR_STOP=1',
      '--single-transaction',
      '--host', target.host,
      '--port', target.port,
      '--username', target.user,
      '--dbname', target.databaseName,
    ];
    const child = spawnImpl('psql', args, {
      env: {
        ...process.env,
        PGPASSWORD: target.password,
        ...(target.sslmode ? { PGSSLMODE: target.sslmode } : {}),
        ...(target.sslrootcert ? { PGSSLROOTCERT: target.sslrootcert } : {}),
        ...(target.sslcert ? { PGSSLCERT: target.sslcert } : {}),
        ...(target.sslkey ? { PGSSLKEY: target.sslkey } : {}),
      },
      stdio: ['pipe', 'ignore', 'pipe'],
      windowsHide: true,
    });

    let stderr = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk) => {
      if (stderr.length < 12000) stderr += chunk.slice(0, 12000 - stderr.length);
    });
    const exitPromise = new Promise((resolve, reject) => {
      child.once('error', (error) => reject(new Error(`psql could not start: ${error.message}`)));
      child.once('close', (code, signal) => {
        if (code === 0) resolve();
        else reject(new Error(`Isolated restore failed (code=${code}, signal=${signal || 'none'}): ${stderr.trim()}`));
      });
    });
    const input = Readable.from((async function* streamRestoreSql() {
      yield buildEmptyTargetGuardSql();
      for await (const chunk of fs.createReadStream(sqlPath)) yield chunk;
    })());

    const streamPromise = pipeline(input, child.stdin);
    const outcomes = await Promise.allSettled([streamPromise, exitPromise]);
    const failed = outcomes.find((outcome) => outcome.status === 'rejected');
    if (failed) {
      if (!child.killed) child.kill();
      await streamPromise.catch(() => {});
      throw failed.reason;
    }

    recoveryState.operationalRestored = true;
    await recordRecoveryStage('operational_sql_committed', 'completed', {
      operationalDatabase: target.databaseName,
    });

    pool = poolFactory({ connectionString, max: 1, connectionTimeoutMillis: 10000 });
    const verification = await pool.query(`
      SELECT
        COUNT(*) FILTER (WHERE c.relkind IN ('r', 'p'))::int AS table_count,
        COUNT(*) FILTER (WHERE c.relkind = 'S')::int AS sequence_count,
        COUNT(*) FILTER (WHERE c.relkind IN ('v', 'm'))::int AS view_count,
        (SELECT COUNT(*)::int
           FROM pg_catalog.pg_constraint fk
           JOIN pg_catalog.pg_namespace fn ON fn.oid = fk.connamespace
          WHERE fk.contype = 'f' AND fk.convalidated = false
            AND fn.nspname !~ '^pg_' AND fn.nspname <> 'information_schema') AS unvalidatedForeignKeyCount
      FROM pg_catalog.pg_class c
      JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'
    `);
    const result = verification.rows[0] || {};
    if (Number(result.table_count || 0) === 0) {
      throw new Error('Restore command completed but no user tables were found in the isolated target.');
    }
    if (Number(result.unvalidatedforeignkeycount || result.unvalidatedForeignKeyCount || 0) !== 0) {
      throw new Error('Restore completed with unvalidated foreign-key constraints.');
    }
    recoveryState.operationalRestored = true;
    recoveryState.operationalTables = Number(result.table_count || 0);
    recoveryState.operationalSequences = Number(result.sequence_count || 0);
    recoveryState.operationalViews = Number(result.view_count || 0);
    recoveryState.invalidForeignKeys = Number(result.unvalidatedforeignkeycount || result.unvalidatedForeignKeyCount || 0);
    await recordRecoveryStage('operational_restored', 'completed', {
      tableCount: recoveryState.operationalTables,
      sequenceCount: recoveryState.operationalSequences,
      viewCount: recoveryState.operationalViews,
      invalidForeignKeys: recoveryState.invalidForeignKeys,
    });

    centralRestore = await restoreCentralMetadata();
    recoveryState.centralMetadataRestored = Boolean(centralRestore?.restored);
    await recordRecoveryStage(
      centralRestore ? 'central_metadata_restored' : 'central_metadata_not_in_legacy_backup',
      centralRestore ? 'completed' : 'skipped',
      { centralDatabase: expectedCentralTargetDatabaseName || null },
    );

    let restoredFiles = { restoredFiles: 0, restoredBytes: 0 };
    if (filesBucketPrepared) {
      restoredFiles = await restoreTenantFilesToIsolatedBucket(
        unpacked.fileArtifacts,
        companyId,
        restoreFilesBucket,
      );
    }
    recoveryState.fileObjectsRestored = restoredFiles.restoredFiles;
    recoveryState.fileBytesRestored = restoredFiles.restoredBytes;
    await recordRecoveryStage('file_objects_restored', 'completed', {
      fileCount: restoredFiles.restoredFiles,
      byteCount: restoredFiles.restoredBytes,
      bucket: restoredFiles.targetBucket || restoreFilesBucket || null,
    });
    recoveryState.status = 'completed';
    recoveryState.completedAt = new Date().toISOString();
    await recordRecoveryStage('recovery_completed', 'completed', {
      operationalDatabase: target.databaseName,
      centralDatabase: expectedCentralTargetDatabaseName || null,
      fileBucket: restoreFilesBucket || null,
    });

    return {
      restored: true,
      targetDatabase: target.databaseName,
      tableCount: Number(result.table_count || 0),
      sequenceCount: Number(result.sequence_count || 0),
      viewCount: Number(result.view_count || 0),
      unvalidatedForeignKeyCount: Number(result.unvalidatedforeignkeycount || result.unvalidatedForeignKeyCount || 0),
      centralMetadata: centralRestore,
      files: restoredFiles,
      bundleVersion: unpacked.manifest?.version || 0,
      manifestSha256: unpacked.manifestSha256 || null,
      recoveryEvidence: recoveryState,

      integrity: centralRestore
        ? 'Operational database and isolated Central tenant metadata restored; application-level parity still requires a separate recovery acceptance.'
        : 'Operational database restored from a legacy operational-only artifact; Central metadata was not present in that backup.',
    };
  } catch (error) {
    recoveryState.status = recoveryState.operationalRestored || recoveryState.centralMetadataRestored
      || recoveryState.fileObjectsRestored > 0 ? 'partial_failure' : 'failed';
    recoveryState.failedAt = new Date().toISOString();
    recoveryState.errorCode = error.code || error.name || 'RESTORE_FAILED';
    error.recoveryEvidence = { ...recoveryState };
    if (evidenceJournal) {
      await evidenceJournal.append({
        type: 'recovery_failed', tenantId: companyId, stage: recoveryState.stage,
        status: recoveryState.status, errorCode: recoveryState.errorCode,
        partialSystems: {
          operational: recoveryState.operationalRestored,
          central: recoveryState.centralMetadataRestored,
          fileObjects: recoveryState.fileObjectsRestored,
        },
      }).catch(() => {});
    }
    throw error;
  } finally {
    if (pool) await pool.end().catch(() => {});
    await fs.promises.rm(tempDirectory, { recursive: true, force: true }).catch(() => {});
  }
}

module.exports = {
  parseRestoreTarget,
  assertRestoreHostAllowed,
  buildEmptyTargetGuardSql,
  validateCentralRestoreTargetName,
  restoreBackupToIsolatedDatabase,
};
