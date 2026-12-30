const { spawn }          = require('child_process');
const { pipeline }       = require('stream/promises');
const { Readable }       = require('stream');
const fs                 = require('fs');
const path               = require('path');
const crypto             = require('crypto');
const logger             = require('./logger');
const { createGzip }    = require('zlib');
const { createWriteStream } = require('fs');
const { decrypt, encrypt } = require('./encryption');
const emailService       = require('./emailService');
const { centralPrisma }  = require('./centralPrisma');
const { withPlatformAdminRLS } = require('./rlsContext');
const { resolveTenantStorageTarget } = require('./tenantStorageResolver');
const { createCentralTenantSnapshot } = require('./centralBackupSnapshot');
const { createBackupBundle, validateTenantObjectKey } = require('./backupBundle');
const { resolveRetentionPeriod } = require('./retentionPolicy');

function tryDecrypt(val) {
  if (!val) return val;
  try { return decrypt(val); } catch { return val; }
}

function withBackupRLS(db, callback) {
  return db === centralPrisma ? withPlatformAdminRLS(db, callback) : callback(db);
}

function tmpPath(filename) {
  return path.join(require('os').tmpdir(), filename);
}

const BACKUP_ENVELOPE_MAGIC_V1 = Buffer.from('HRMSBK01', 'ascii');
const BACKUP_ENVELOPE_MAGIC_V2 = Buffer.from('HRMSBK02', 'ascii');
const BACKUP_ENVELOPE_MAGIC_V3 = Buffer.from('HRMSBK03', 'ascii');
const BACKUP_ENVELOPE_HEADER_BYTES_V2 = 36;
const BACKUP_ENVELOPE_KEY_ID_BYTES = 16;
const BACKUP_ENVELOPE_HEADER_BYTES_V3 = 8 + BACKUP_ENVELOPE_KEY_ID_BYTES + 12 + 16;
const BACKUP_ENVELOPE_HEADER_BYTES = BACKUP_ENVELOPE_HEADER_BYTES_V3;

function parseBackupKeyring(env = process.env) {
  let parsed = {};
  const raw = String(env.BACKUP_ENCRYPTION_KEYRING_JSON || '').trim();
  if (raw) {
    try { parsed = JSON.parse(raw); }
    catch { throw new Error('BACKUP_ENCRYPTION_KEYRING_INVALID_JSON'); }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('BACKUP_ENCRYPTION_KEYRING_INVALID');
  }
  const keys = new Map();
  for (const [keyId, secretValue] of Object.entries(parsed)) {
    if (!/^[A-Za-z0-9._-]{1,16}$/.test(keyId) || typeof secretValue !== 'string' || secretValue.length < 32) {
      throw new Error('BACKUP_ENCRYPTION_KEYRING_INVALID_ENTRY');
    }
    keys.set(keyId, secretValue);
  }
  if (!keys.size && String(env.BACKUP_ENCRYPTION_KEY || '').trim().length >= 32) {
    keys.set('default', String(env.BACKUP_ENCRYPTION_KEY).trim());
  }
  const legacySecret = String(env.BACKUP_ENCRYPTION_LEGACY_KEY || env.BACKUP_ENCRYPTION_KEY || '').trim();
  if (legacySecret.length >= 32 && !keys.has('legacy-v2')) keys.set('legacy-v2', legacySecret);
  return {
    keys,
    currentKeyId: String(env.BACKUP_ENCRYPTION_CURRENT_KEY_ID || 'default').trim(),
  };
}

function deriveLegacyBackupKey(companyId) {
  const { keys } = parseBackupKeyring();
  const secret = String(process.env.BACKUP_ENCRYPTION_LEGACY_KEY
    || process.env.BACKUP_ENCRYPTION_KEY
    || keys.get('legacy-v2')
    || keys.get('default')
    || '').trim();
  if (secret.length < 32) throw new Error('BACKUP_LEGACY_DECRYPTION_KEY_UNAVAILABLE');
  return crypto.scryptSync(secret, 'syntern-backup:' + String(companyId || '').toLowerCase(), 32);
}

function deriveVersionedBackupKey(companyId, keyId) {
  const { keys } = parseBackupKeyring();
  const secret = keys.get(keyId);
  if (!secret) throw new Error('BACKUP_HISTORICAL_ENCRYPTION_KEY_UNAVAILABLE');
  return crypto.scryptSync(
    secret,
    'syntern-backup:v3:' + String(companyId || '').toLowerCase() + ':' + keyId,
    32,
  );
}

function getCurrentBackupKeyId() {
  const { keys, currentKeyId } = parseBackupKeyring();
  if (!/^[A-Za-z0-9._-]{1,16}$/.test(currentKeyId) || !keys.has(currentKeyId)) {
    throw new Error('BACKUP_CURRENT_ENCRYPTION_KEY_ID_UNAVAILABLE');
  }
  return currentKeyId;
}

async function readBackupEncryptionMetadata(encryptedPath) {
  const handle = await fs.promises.open(encryptedPath, 'r');
  const magicBuffer = Buffer.alloc(8);
  let bytesRead;
  try { ({ bytesRead } = await handle.read(magicBuffer, 0, 8, 0)); }
  finally { await handle.close(); }
  if (bytesRead !== 8) throw new Error('BACKUP_ENVELOPE_INVALID');
  if (magicBuffer.equals(BACKUP_ENVELOPE_MAGIC_V3)) {
    const handleV3 = await fs.promises.open(encryptedPath, 'r');
    const header = Buffer.alloc(BACKUP_ENVELOPE_HEADER_BYTES_V3);
    try {
      const result = await handleV3.read(header, 0, header.length, 0);
      if (result.bytesRead !== header.length) throw new Error('BACKUP_ENVELOPE_INVALID');
    } finally { await handleV3.close(); }
    const keyId = header.subarray(8, 24).toString('ascii').replace(/\0+$/, '');
    if (!/^[A-Za-z0-9._-]{1,16}$/.test(keyId)) throw new Error('BACKUP_ENVELOPE_KEY_ID_INVALID');
    return { version: 3, keyId, algorithm: 'aes-256-gcm' };
  }
  if (magicBuffer.equals(BACKUP_ENVELOPE_MAGIC_V2)) return { version: 2, keyId: 'legacy-v2', algorithm: 'aes-256-gcm' };
  if (magicBuffer.equals(BACKUP_ENVELOPE_MAGIC_V1)) return { version: 1, keyId: 'legacy-v1', algorithm: 'aes-256-gcm' };
  throw new Error('BACKUP_ENVELOPE_INVALID');
}

async function encryptBackupFile(filePath, companyId) {
  const keyId = getCurrentBackupKeyId();
  const key = deriveVersionedBackupKey(companyId, keyId);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from('syntern-backup:v3:' + String(companyId).toLowerCase() + ':' + keyId, 'utf8'));
  const encryptedPath = filePath + '.' + crypto.randomBytes(6).toString('hex') + '.enc';

  try {
    const output = fs.createWriteStream(encryptedPath, { flags: 'wx', mode: 0o600 });
    output.write(Buffer.alloc(BACKUP_ENVELOPE_HEADER_BYTES_V3));
    await pipeline(fs.createReadStream(filePath), cipher, output);

    const keyIdBytes = Buffer.alloc(BACKUP_ENVELOPE_KEY_ID_BYTES);
    keyIdBytes.write(keyId, 0, 'ascii');
    const header = Buffer.concat([BACKUP_ENVELOPE_MAGIC_V3, keyIdBytes, iv, cipher.getAuthTag()]);
    const handle = await fs.promises.open(encryptedPath, 'r+');
    try {
      await handle.write(header, 0, header.length, 0);
      await handle.sync();
    } finally {
      await handle.close();
    }

    const stats = await fs.promises.stat(encryptedPath);
    await fs.promises.unlink(filePath);
    return {
      filePath: encryptedPath,
      filename: path.basename(filePath) + '.enc',
      sizeBytes: stats.size,
      encryptionVersion: 3,
      encryptionKeyId: keyId,
    };
  } catch (error) {
    await fs.promises.unlink(encryptedPath).catch(() => {});
    throw error;
  }
}

async function decryptBackupFile(encryptedPath, companyId, outputPath) {
  if (!outputPath) throw new Error('BACKUP_DECRYPT_OUTPUT_REQUIRED');
  const metadata = await readBackupEncryptionMetadata(encryptedPath);
  const headerBytes = metadata.version === 3
    ? BACKUP_ENVELOPE_HEADER_BYTES_V3
    : BACKUP_ENVELOPE_HEADER_BYTES_V2;
  const header = Buffer.alloc(headerBytes);
  const handle = await fs.promises.open(encryptedPath, 'r');
  try {
    const result = await handle.read(header, 0, header.length, 0);
    if (result.bytesRead !== header.length) throw new Error('BACKUP_ENVELOPE_INVALID');
  } finally { await handle.close(); }

  const isV3 = metadata.version === 3;
  const isV2 = metadata.version === 2;
  const key = isV3
    ? deriveVersionedBackupKey(companyId, metadata.keyId)
    : deriveLegacyBackupKey(companyId);
  const ivStart = isV3 ? 24 : 8;
  const iv = header.subarray(ivStart, ivStart + 12);
  const authTag = header.subarray(ivStart + 12, ivStart + 28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  if (isV3) {
    decipher.setAAD(Buffer.from('syntern-backup:v3:' + String(companyId).toLowerCase() + ':' + metadata.keyId, 'utf8'));
  } else if (isV2) {
    decipher.setAAD(Buffer.from('syntern-backup:v2:' + String(companyId).toLowerCase(), 'utf8'));
  }
  decipher.setAuthTag(authTag);
  try {
    await pipeline(
      fs.createReadStream(encryptedPath, { start: headerBytes }),
      decipher,
      fs.createWriteStream(outputPath, { flags: 'wx', mode: 0o600 })
    );
    return outputPath;
  } catch {
    await fs.promises.unlink(outputPath).catch(() => {});
    throw new Error('BACKUP_DECRYPTION_OR_AUTHENTICATION_FAILED');
  }
}

function parseDbUrl(url) {
  try {
    const parsed = new URL(url);
    if (!['postgres:', 'postgresql:'].includes(parsed.protocol)) {
      throw new Error('Only PostgreSQL backups are supported.');
    }
    if (!parsed.hostname || !parsed.pathname || parsed.pathname === '/') {
      throw new Error('Database URL must include a host and database name.');
    }
    return {
      host: parsed.hostname,
      port: parsed.port || '5432',
      user: decodeURIComponent(parsed.username),
      pass: decodeURIComponent(parsed.password),
      name: decodeURIComponent(parsed.pathname.slice(1)),
      schema: parsed.searchParams.get('schema'),
    };
  } catch (error) {
    if (error.message.includes('Only PostgreSQL') || error.message.includes('must include')) throw error;
    throw new Error('Cannot parse PostgreSQL database URL for backup.');
  }
}

async function createDump(dbUrl, companyId, dbType = 'postgres') {
  if (dbType !== 'postgres' && dbType !== 'postgresql') {
    throw new Error('Only PostgreSQL backups are supported by the tenant storage architecture.');
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const filename = `backup_${companyId.slice(0, 8)}_${timestamp}_${crypto.randomBytes(4).toString('hex')}.sql.gz`;
  const filePath = tmpPath(filename);
  const parsed = parseDbUrl(dbUrl);
  const args = [
    '--no-password',
    '--format=plain',
    '--host', parsed.host,
    '--port', parsed.port,
    '--username', parsed.user,
    '--dbname', parsed.name,
  ];
  if (parsed.schema) args.push('--schema', parsed.schema);

  const child = spawn('pg_dump', args, {
    env: { ...process.env, PGPASSWORD: parsed.pass },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });

  let stderr = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => {
    if (stderr.length < 12000) stderr += String(chunk).slice(0, 12000 - stderr.length);
  });

  const exitPromise = new Promise((resolve, reject) => {
    child.once('error', (error) => reject(new Error(`pg_dump could not start: ${error.message}`)));
    child.once('close', (code, signal) => {
      if (code === 0) resolve();
      else reject(new Error(`pg_dump failed (code=${code}, signal=${signal || 'none'}): ${stderr.trim()}`));
    });
  });

  try {
    const streamPromise = pipeline(child.stdout, createGzip(), createWriteStream(filePath, { flags: 'wx' }));
    const outcomes = await Promise.allSettled([streamPromise, exitPromise]);
    const failed = outcomes.find((outcome) => outcome.status === 'rejected');
    if (failed) {
      if (!child.killed) child.kill();
      await streamPromise.catch(() => {});
      throw failed.reason;
    }

    const stats = fs.statSync(filePath);
    if (!stats.size) throw new Error('pg_dump produced an empty backup artifact.');
    const header = Buffer.alloc(2);
    const fd = fs.openSync(filePath, 'r');
    try { fs.readSync(fd, header, 0, 2, 0); } finally { fs.closeSync(fd); }
    if (header[0] !== 0x1f || header[1] !== 0x8b) {
      throw new Error('Backup artifact failed gzip format validation.');
    }
    return { filePath, filename, sizeBytes: stats.size };
  } catch (error) {
    if (!child.killed) child.kill();
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    throw error;
  }
}

async function uploadToGoogleDrive(config, filePath, filename) {
  
  let google;
  try {
    ({ google } = require('googleapis'));
  } catch {
    throw new Error('googleapis not installed. Run: npm install googleapis');
  }

  const clientId     = tryDecrypt(config.gdrive_client_id_enc);
  const clientSecret = tryDecrypt(config.gdrive_client_secret_enc);
  const refreshToken = tryDecrypt(config.gdrive_refresh_token_enc);

  const oauth2Client = new google.auth.OAuth2(clientId, clientSecret, 'urn:ietf:wg:oauth:2.0:oob');
  oauth2Client.setCredentials({ refresh_token: refreshToken });

  const drive = google.drive({ version: 'v3', auth: oauth2Client });

  const folderId = config.gdrive_folder_id || 'root';

  const response = await drive.files.create({
    requestBody: {
      name:    filename,
      parents: [folderId],
    },
    media: {
      mimeType: 'application/octet-stream',
      body:     fs.createReadStream(filePath),
    },
    fields: 'id, webViewLink',
  });

  return {
    fileId:  response.data.id,
    fileUrl: response.data.webViewLink,
  };
}

async function uploadToOneDrive(config, filePath, filename) {
  let fetch;
  try {
    fetch = require('node-fetch');
  } catch {
    
    fetch = globalThis.fetch;
  }

  const clientId     = tryDecrypt(config.onedrive_client_id_enc);
  const tenantId     = config.onedrive_tenant_id || 'common';
  const clientSecret = tryDecrypt(config.onedrive_client_secret_enc);
  const folderPath   = config.onedrive_folder_path || '/HRMS_Backups';
  const serviceUser  = String(process.env.ONEDRIVE_SERVICE_USER || '').trim();
  if (!serviceUser) throw new Error('ONEDRIVE_SERVICE_USER must identify the OneDrive service account for app-only Graph access.');
  const driveRoot = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(serviceUser)}/drive/root`;

  const tokenRes = await fetch(
    `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type:    'client_credentials',
        client_id:     clientId,
        client_secret: clientSecret,
        scope:         'https://graph.microsoft.com/.default',
      }),
    }
  );
  const token = await tokenRes.json();
  if (!token.access_token) throw new Error('OneDrive auth failed: ' + JSON.stringify(token));

  const uploadPath  = `${folderPath}/${filename}`.replace('//', '/');

  const uploadRes = await fetch(
    `${driveRoot}:${uploadPath}:/content`,
    {
      method:  'PUT',
      headers: {
        Authorization: `Bearer ${token.access_token}`,
        'Content-Type': 'application/octet-stream',
      },
      body: fs.createReadStream(filePath),
      duplex: 'half',
    }
  );
  const result = await uploadRes.json();
  if (!result.id) throw new Error('OneDrive upload failed: ' + JSON.stringify(result));

  return {
    fileId:  result.id,
    fileUrl: result.webUrl,
  };
}


const BACKUP_COMPANY_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
async function recordAnnualArchiveEvidence(companyId, provider, filename, artifactId, sha256) {
  const classes = getBackupRetentionClassesFromName(filename);
  if (!classes?.some((item) => /^y(?:[8-9]|[1-9][0-9]|100)$/.test(item))) return;
  if (!BACKUP_COMPANY_ID_PATTERN.test(String(companyId || ''))) throw new Error('BACKUP_COMPANY_ID_INVALID');
  if (!['hrms', 'gdrive', 'onedrive'].includes(provider)) throw new Error('BACKUP_PROVIDER_UNSUPPORTED');
  const normalizedArtifactId = String(artifactId || '').trim();
  if (!normalizedArtifactId || normalizedArtifactId.length > 1024) throw new Error('BACKUP_ARCHIVE_ARTIFACT_ID_INVALID');
  const normalizedSha256 = String(sha256 || '').trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(normalizedSha256)) throw new Error('BACKUP_ARCHIVE_SHA256_INVALID');
  const indiaYear = new Date(Date.now() + 330 * 60 * 1000).getUTCFullYear();
  await withPlatformAdminRLS(centralPrisma, (tx) => tx.backup_retention_archive_evidence.upsert({
    where: { tenant_id_backup_year_provider: { tenant_id: companyId, backup_year: indiaYear - 1, provider } },
    update: { artifact_id: normalizedArtifactId, sha256: normalizedSha256, verified_at: new Date() },
    create: { tenant_id: companyId, backup_year: indiaYear - 1, provider, artifact_id: normalizedArtifactId, sha256: normalizedSha256, verified_at: new Date() },
  }));
}
async function hasVerifiedAnnualArchive(companyId, provider, backupYear) {
  if (!BACKUP_COMPANY_ID_PATTERN.test(String(companyId || ''))
    || !['hrms', 'gdrive', 'onedrive'].includes(provider)
    || !Number.isInteger(backupYear)) return false;
  const evidence = await withPlatformAdminRLS(centralPrisma, (tx) => tx.backup_retention_archive_evidence.findUnique({
    where: { tenant_id_backup_year_provider: { tenant_id: companyId, backup_year: backupYear, provider } },
    select: { artifact_id: true, sha256: true, verified_at: true },
  }));
  return Boolean(evidence
    && typeof evidence.artifact_id === 'string' && evidence.artifact_id.trim()
    && /^[a-f0-9]{64}$/i.test(String(evidence.sha256 || '').trim())
    && evidence.verified_at instanceof Date && Number.isFinite(evidence.verified_at.getTime()));
}
async function isSafeToDeleteExpiredBackup(companyId, provider, filename, createdAt) {
  if (!isExpiredGfsBackup(filename, createdAt)) return false;
  const classes = getBackupRetentionClassesFromName(filename);
  if (!classes) return false;
  // Every deletion path, including an expired annual archive, requires
  // same-provider evidence written only after a successful remote SHA-256 read-back.
  const created = new Date(createdAt);
  if (!Number.isFinite(created.getTime())) return false;
  // The GFS annual archive created in a calendar year represents the
  // completed prior India calendar year (the same convention used when its
  // read-back evidence is recorded). Match cleanup to that archived year.
  const backupYear = new Date(created.getTime() + 330 * 60 * 1000).getUTCFullYear() - 1;
  return hasVerifiedAnnualArchive(companyId, provider, backupYear);
}

async function hasActiveBackupRetentionHold(companyId) {
  const hold = await withPlatformAdminRLS(centralPrisma, (tx) => tx.backup_retention_holds.findFirst({ where: { tenant_id: companyId, released_at: null }, select: { id: true } }));
  return Boolean(hold);
}
async function uploadToHrmsStorage(_config, filePath, filename, companyId, storage = require('./minio')) {
  if (!BACKUP_COMPANY_ID_PATTERN.test(String(companyId || ''))) throw new Error('BACKUP_COMPANY_ID_INVALID');
  if (typeof filename !== 'string' || path.basename(filename) !== filename || !filename.startsWith('backup_') || !filename.endsWith('.enc')) throw new Error('BACKUP_FILENAME_INVALID');
  const bucket = storage.BACKUP_BUCKET_NAME || 'hrms-backups';
  await storage.ensureBucket(bucket);
  const stats = await fs.promises.stat(filePath);
  if (!stats.isFile() || stats.size <= BACKUP_ENVELOPE_HEADER_BYTES) throw new Error('BACKUP_ARTIFACT_INVALID');
  const objectKey = 'tenants/' + companyId + '/' + filename;
  await storage.minioClient.putObject(bucket, objectKey, fs.createReadStream(filePath), stats.size, {
    'Content-Type': 'application/octet-stream',
    'X-HRMS-Tenant-Id': companyId,
    'X-HRMS-Backup-Encrypted': 'aes-256-gcm',
  });
  return { fileId: objectKey, objectKey, fileUrl: 'hrms://' + bucket + '/' + objectKey };
}
async function cleanHrmsStorageBackups(config, companyId, storage = require('./minio')) {
  if (!BACKUP_COMPANY_ID_PATTERN.test(String(companyId || ''))) throw new Error('BACKUP_COMPANY_ID_INVALID');
  if (await hasActiveBackupRetentionHold(companyId)) { logger.info('[Backup] Retention cleanup skipped: active legal hold', { companyId, provider: 'hrms' }); return; }
  const bucket = storage.BACKUP_BUCKET_NAME || 'hrms-backups';
  await storage.ensureBucket(bucket);
  const prefix = 'tenants/' + companyId + '/';
  const objects = await new Promise((resolve, reject) => {
    const items = [];
    const stream = storage.minioClient.listObjectsV2(bucket, prefix, true);
    stream.on('data', (item) => items.push(item));
    stream.on('error', reject);
    stream.on('end', () => resolve(items));
  });
  for (const item of objects) {
    if (!item.name?.startsWith(prefix) || !item.name.split('/').pop().startsWith('backup_')) continue;
    if (await isSafeToDeleteExpiredBackup(companyId, 'hrms', item.name, item.lastModified)) {
      await storage.minioClient.removeObject(bucket, item.name);
      logger.info('[Backup] HRMS managed storage: expired GFS tenant backup removed', { companyId, objectKey: item.name });
    }
  }
}
async function downloadHrmsBackupToFile(objectKey, outputPath, companyId, storage = require('./minio')) {
  if (!BACKUP_COMPANY_ID_PATTERN.test(String(companyId || ''))) throw new Error('BACKUP_COMPANY_ID_INVALID');
  const expectedPrefix = 'tenants/' + companyId + '/';
  const filename = typeof objectKey === 'string' && objectKey.startsWith(expectedPrefix)
    ? objectKey.slice(expectedPrefix.length)
    : '';
  if (!new RegExp('^backup_[A-Za-z0-9_.-]+[.]enc$').test(filename)
      || filename.includes('..') || filename.includes('/')
      || filename.includes(String.fromCharCode(92))) {
    throw new Error('BACKUP_OBJECT_KEY_INVALID');
  }
  if (!outputPath) throw new Error('BACKUP_DOWNLOAD_OUTPUT_REQUIRED');
  const bucket = storage.BACKUP_BUCKET_NAME || 'hrms-backups';
  await storage.ensureBucket(bucket);
  const input = await storage.minioClient.getObject(bucket, objectKey);
  await pipeline(input, fs.createWriteStream(outputPath, { flags: 'wx', mode: 0o600 }));
  return outputPath;
}

function getFetchImplementation() {
  if (typeof globalThis.fetch === 'function') return globalThis.fetch.bind(globalThis);
  try { return require('node-fetch'); }
  catch { throw new Error('BACKUP_HTTP_CLIENT_UNAVAILABLE'); }
}

async function downloadGoogleDriveBackup(config, fileId, outputPath) {
  let google;
  try { ({ google } = require('googleapis')); }
  catch { throw new Error('BACKUP_GOOGLE_CLIENT_UNAVAILABLE'); }
  const clientId = tryDecrypt(config.gdrive_client_id_enc);
  const clientSecret = tryDecrypt(config.gdrive_client_secret_enc);
  const refreshToken = tryDecrypt(config.gdrive_refresh_token_enc);
  if (!clientId || !clientSecret || !refreshToken) throw new Error('BACKUP_GOOGLE_CREDENTIALS_UNAVAILABLE');
  const oauth = new google.auth.OAuth2(clientId, clientSecret, 'urn:ietf:wg:oauth:2.0:oob');
  oauth.setCredentials({ refresh_token: refreshToken });
  const drive = google.drive({ version: 'v3', auth: oauth });
  const folderId = config.gdrive_folder_id || 'root';
  const metadata = await drive.files.get({ fileId, fields: 'id,name,parents,trashed' });
  const file = metadata.data;
  if (!file || file.trashed || !String(file.name || '').startsWith('backup_')
      || !Array.isArray(file.parents) || !file.parents.includes(folderId)) {
    throw new Error('BACKUP_PROVIDER_ARTIFACT_NOT_OWNED_BY_COMPANY');
  }
  const response = await drive.files.get({ fileId, alt: 'media' }, { responseType: 'stream' });
  await pipeline(response.data, fs.createWriteStream(outputPath, { flags: 'wx', mode: 0o600 }));
  return outputPath;
}

async function downloadOneDriveBackup(config, itemId, outputPath) {
  const fetch = getFetchImplementation();
  const clientId = tryDecrypt(config.onedrive_client_id_enc);
  const tenantId = config.onedrive_tenant_id || 'common';
  const clientSecret = tryDecrypt(config.onedrive_client_secret_enc);
  const serviceUser = String(process.env.ONEDRIVE_SERVICE_USER || '').trim();
  const folderPath = config.onedrive_folder_path || '/HRMS_Backups';
  if (!clientId || !clientSecret || !serviceUser) throw new Error('BACKUP_ONEDRIVE_CREDENTIALS_UNAVAILABLE');

  const tokenResponse = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: clientId,
      client_secret: clientSecret,
      scope: 'https://graph.microsoft.com/.default',
    }),
  });
  if (!tokenResponse.ok) throw new Error('BACKUP_ONEDRIVE_AUTH_FAILED');
  const token = await tokenResponse.json();
  if (!token.access_token) throw new Error('BACKUP_ONEDRIVE_AUTH_FAILED');

  const itemUrl = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(serviceUser)}/drive/items/${encodeURIComponent(itemId)}`;
  const metadataResponse = await fetch(itemUrl, {
    headers: { Authorization: `Bearer ${token.access_token}` },
  });
  if (!metadataResponse.ok) throw new Error('BACKUP_PROVIDER_ARTIFACT_NOT_FOUND');
  const metadata = await metadataResponse.json();
  const parentPath = String(metadata.parentReference?.path || '').toLowerCase();
  if (!String(metadata.name || '').startsWith('backup_')
      || !parentPath.includes(`root:${folderPath}`.toLowerCase())) {
    throw new Error('BACKUP_PROVIDER_ARTIFACT_NOT_OWNED_BY_COMPANY');
  }

  let downloadResponse = await fetch(`${itemUrl}/content`, {
    headers: { Authorization: `Bearer ${token.access_token}` },
    redirect: 'manual',
  });
  if ([301, 302, 303, 307, 308].includes(downloadResponse.status)) {
    const location = downloadResponse.headers.get('location');
    let redirectUrl;
    try { redirectUrl = new URL(location); } catch { throw new Error('BACKUP_ONEDRIVE_REDIRECT_INVALID'); }
    const host = redirectUrl.hostname.toLowerCase();
    const trustedDownloadHost = host.endsWith('.sharepoint.com')
      || host.endsWith('.1drv.com')
      || host.endsWith('.onedrive.live.com');
    if (redirectUrl.protocol !== 'https:' || !trustedDownloadHost) {
      throw new Error('BACKUP_ONEDRIVE_REDIRECT_BLOCKED');
    }
    downloadResponse = await fetch(redirectUrl.toString(), { redirect: 'error' });
  }
  if (!downloadResponse.ok || !downloadResponse.body) throw new Error('BACKUP_ONEDRIVE_DOWNLOAD_FAILED');
  const body = typeof downloadResponse.body.pipe === 'function'
    ? downloadResponse.body
    : Readable.fromWeb(downloadResponse.body);
  await pipeline(body, fs.createWriteStream(outputPath, { flags: 'wx', mode: 0o600 }));
  return outputPath;
}

async function downloadBackupArtifact(provider, companyId, artifactId, outputPath) {
  if (!BACKUP_COMPANY_ID_PATTERN.test(String(companyId || ''))) throw new Error('BACKUP_COMPANY_ID_INVALID');
  if (typeof artifactId !== 'string' || !artifactId.trim() || !outputPath) {
    throw new Error('BACKUP_ARTIFACT_REFERENCE_REQUIRED');
  }
  if (provider === 'hrms') {
    return downloadHrmsBackupToFile(artifactId, outputPath, companyId);
  }
  const config = await withPlatformAdminRLS(centralPrisma, (tx) => tx.backup_config.findUnique({
    where: { company_id: companyId },
  }));
  if (!config) throw new Error('BACKUP_CONFIGURATION_NOT_FOUND');
  if (provider === 'gdrive') return downloadGoogleDriveBackup(config, artifactId, outputPath);
  if (provider === 'onedrive') return downloadOneDriveBackup(config, artifactId, outputPath);
  throw new Error('BACKUP_PROVIDER_UNSUPPORTED');
}

async function cleanOldBackups(config, provider) {
  if (config.company_id && await hasActiveBackupRetentionHold(config.company_id)) { logger.info('[Backup] Retention cleanup skipped: active legal hold', { companyId: config.company_id, provider }); return; }
  logger.info('[Backup] Applying tagged GFS retention (daily 30d, weekly 12w, monthly 12m, yearly 8y+)');

  try {
    if (provider === 'gdrive') {
      const { google } = require('googleapis');
      const clientId     = tryDecrypt(config.gdrive_client_id_enc);
      const clientSecret = tryDecrypt(config.gdrive_client_secret_enc);
      const refreshToken = tryDecrypt(config.gdrive_refresh_token_enc);
      const folderId     = config.gdrive_folder_id || 'root';

      const oauth2Client = new google.auth.OAuth2(clientId, clientSecret, 'urn:ietf:wg:oauth:2.0:oob');
      oauth2Client.setCredentials({ refresh_token: refreshToken });
      const drive = google.drive({ version: 'v3', auth: oauth2Client });

      const files = [];
      let pageToken = undefined;
      do {
        const page = await drive.files.list({
          q: `'${folderId}' in parents and trashed = false and name contains 'backup_'`,
          fields: 'nextPageToken,files(id, name, createdTime)',
          pageSize: 1000,
          pageToken,
        });
        files.push(...(page.data.files || []));
        pageToken = page.data.nextPageToken || undefined;
      } while (pageToken);

      for (const file of files) {
        if (await isSafeToDeleteExpiredBackup(config.company_id, 'gdrive', file.name, file.createdTime)) {
          await drive.files.delete({ fileId: file.id });
          logger.info(`[Backup] GDrive: Deleted expired GFS backup ${file.name}`);
        }
      }
    } else if (provider === 'onedrive') {
      const fetch = getFetchImplementation();

      const clientId     = tryDecrypt(config.onedrive_client_id_enc);
      const tenantId     = config.onedrive_tenant_id || 'common';
      const clientSecret = tryDecrypt(config.onedrive_client_secret_enc);
      const folderPath   = config.onedrive_folder_path || '/HRMS_Backups';
      const serviceUser  = String(process.env.ONEDRIVE_SERVICE_USER || '').trim();
      if (!serviceUser) throw new Error('ONEDRIVE_SERVICE_USER must identify the OneDrive service account for app-only Graph access.');
      const driveRoot = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(serviceUser)}/drive/root`;

      // Get Token
      const tokenRes = await fetch(`https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'client_credentials',
          client_id: clientId,
          client_secret: clientSecret,
          scope: 'https://graph.microsoft.com/.default',
        }),
      });
      const token = await tokenRes.json();
      if (!token.access_token) return;

      // Follow every Graph page before applying retention deletions.
      const items = [];
      let nextLink = `${driveRoot}:${folderPath}:/children?$top=200`;
      while (nextLink) {
        const pageUrl = new URL(nextLink);
        if (pageUrl.hostname !== 'graph.microsoft.com' || pageUrl.protocol !== 'https:') {
          throw new Error('OneDrive returned an unexpected pagination URL.');
        }
        const listRes = await fetch(pageUrl.toString(), {
          headers: { Authorization: `Bearer ${token.access_token}` },
        });
        if (!listRes.ok) throw new Error(`OneDrive retention listing failed: HTTP ${listRes.status}`);
        const list = await listRes.json();
        if (Array.isArray(list.value)) items.push(...list.value);
        nextLink = list['@odata.nextLink'] || null;
      }

      for (const item of items) {
        if (item.name?.startsWith('backup_') && await isSafeToDeleteExpiredBackup(config.company_id, 'onedrive', item.name, item.createdDateTime)) {
          const deleteRes = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(serviceUser)}/drive/items/${item.id}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${token.access_token}` },
          });
          if (!deleteRes.ok && deleteRes.status !== 404) {
            throw new Error(`OneDrive backup deletion failed: HTTP ${deleteRes.status}`);
          }
          logger.info(`[Backup] OneDrive: Deleted expired backup ${item.name}`);
        }
      }
    }
  } catch (err) {
    logger.error(`[Backup] Retention cleanup failed for ${provider}:`, err.message);
  }
}

async function createTenantFileSnapshot(companyId, destinationDirectory, storage = require('./minio')) {
  if (!BACKUP_COMPANY_ID_PATTERN.test(String(companyId || ''))) throw new Error('BACKUP_COMPANY_ID_INVALID');
  const bucket = storage.BUCKET_NAME || 'hrms-files';
  await storage.ensureBucket(bucket);
  const prefix = `${companyId}/`;
  const objects = await new Promise((resolve, reject) => {
    const items = [];
    const stream = storage.minioClient.listObjectsV2(bucket, prefix, true);
    stream.on('data', (item) => {
      if (item.name?.startsWith(prefix)) items.push(item);
      if (items.length > 20000) {
        stream.destroy(new Error('BACKUP_FILE_OBJECT_LIMIT_EXCEEDED'));
      }
    });
    stream.on('error', reject);
    stream.on('end', () => resolve(items));
  });

  const artifacts = [];
  for (let index = 0; index < objects.length; index += 1) {
    const object = objects[index];
    const objectKey = validateTenantObjectKey(object.name, companyId);
    const filePath = path.join(destinationDirectory, `minio-file-${index}.blob`);
    const input = await storage.minioClient.getObject(bucket, objectKey);
    await pipeline(input, fs.createWriteStream(filePath, { flags: 'wx', mode: 0o600 }));
    const stats = await fs.promises.stat(filePath);
    if (!stats.isFile()) throw new Error('BACKUP_MINIO_FILE_ARTIFACT_INVALID');
    let contentType = 'application/octet-stream';
    try {
      const metadata = await storage.minioClient.statObject(bucket, objectKey);
      contentType = String(metadata.metaData?.['content-type'] || metadata.metaData?.['Content-Type'] || contentType);
    } catch {
      // The object remains backed up as an opaque byte stream if optional metadata is unavailable.
    }
    artifacts.push({ objectKey, filePath, contentType });
  }
  return artifacts;
}

function assertRestoreMinioEndpointAllowed(env = process.env) {
  const rawEndpoint = String(env.MINIO_ENDPOINT || 'localhost').toLowerCase();
  const endpoint = rawEndpoint.startsWith('[') && rawEndpoint.endsWith(']')
    ? rawEndpoint.slice(1, -1)
    : rawEndpoint;
  const localEndpoints = new Set(['localhost', '127.0.0.1', '::1']);
  const allowedEndpoints = new Set(String(env.HRMS_RESTORE_MINIO_ALLOWED_ENDPOINTS || '')
    .split(',').map((item) => item.trim().toLowerCase()).filter(Boolean));
  if (!localEndpoints.has(endpoint) && !allowedEndpoints.has(endpoint)) {
    throw new Error('RESTORE_MINIO_ENDPOINT_NOT_ALLOWLISTED');
  }
  return true;
}

async function prepareIsolatedRestoreBucket(targetBucket, storage = require('./minio')) {
  if (typeof targetBucket !== 'string' || !/^hrms_restore_files_[a-z0-9_-]{3,48}$/.test(targetBucket)) {
    throw new Error('RESTORE_FILES_BUCKET_MUST_BE_EXPLICITLY_ISOLATED');
  }
  assertRestoreMinioEndpointAllowed();
  await storage.ensureBucket(targetBucket);
  const existing = await new Promise((resolve, reject) => {
    let found = false;
    const stream = storage.minioClient.listObjectsV2(targetBucket, '', true);
    stream.on('data', () => { found = true; });
    stream.on('error', reject);
    stream.on('end', () => resolve(found));
  });
  if (existing) throw new Error('RESTORE_FILES_BUCKET_MUST_BE_EMPTY');
  return true;
}

async function restoreTenantFilesToIsolatedBucket(fileArtifacts, companyId, targetBucket, storage = require('./minio')) {
  if (!Array.isArray(fileArtifacts) || !fileArtifacts.length) return { restoredFiles: 0, restoredBytes: 0 };
  if (!BACKUP_COMPANY_ID_PATTERN.test(String(companyId || ''))
      || typeof targetBucket !== 'string'
      || !/^hrms_restore_files_[a-z0-9_-]{3,48}$/.test(targetBucket)) {
    throw new Error('RESTORE_FILES_BUCKET_MUST_BE_EXPLICITLY_ISOLATED');
  }
  const bucket = targetBucket;
  await prepareIsolatedRestoreBucket(bucket, storage);
  let restoredBytes = 0;
  const uploadedKeys = [];
  try {
    for (const artifact of fileArtifacts) {
      const objectKey = validateTenantObjectKey(artifact.objectKey, companyId);
      const stats = await fs.promises.stat(artifact.filePath);
      if (!stats.isFile()) throw new Error('RESTORE_FILE_ARTIFACT_INVALID');
      await storage.minioClient.putObject(bucket, objectKey, fs.createReadStream(artifact.filePath), stats.size, {
        'Content-Type': artifact.contentType || 'application/octet-stream',
        'X-HRMS-Tenant-Id': companyId,
        'X-HRMS-Restored-From-Backup': 'true',
      });
      uploadedKeys.push(objectKey);
      restoredBytes += stats.size;
    }
  } catch (error) {
    if (uploadedKeys.length) {
      await storage.minioClient.removeObjects(bucket, uploadedKeys).catch(() => {});
    }
    throw error;
  }
  return { restoredFiles: fileArtifacts.length, restoredBytes, targetBucket: bucket };
}

const activeBackupRuns = new Set();

function getBackupRetentionClasses(now = new Date(), annualRetentionYears = 8) {
  const requestedYears = Number(annualRetentionYears);
  const yearlyRetentionYears = Number.isInteger(requestedYears) && requestedYears >= 8 && requestedYears <= 100 ? requestedYears : 8;
  // GFS points are selected from the first scheduled backup after each
  // completed period. All calendar boundaries are evaluated in India time.
  const ist = new Date(now.getTime() + 330 * 60 * 1000);
  const weekday = ist.getUTCDay();
  const dayOfMonth = ist.getUTCDate();
  const month = ist.getUTCMonth();
  const classes = ['d30'];
  if (weekday === 1) classes.push('w12'); // Monday: previous week close
  if (dayOfMonth === 1) classes.push('m12'); // First day: previous month close
  if (month === 0 && dayOfMonth === 1) classes.push(`y${yearlyRetentionYears}`); // First day: previous year close
  return classes;
}

function getBackupRetentionClassesFromName(filename) {
  const match = String(filename || '').match(/__gfs-(d30(?:-w12)?(?:-m12)?(?:-y(?:[8-9]|[1-9][0-9]|100))?)\.hrmsbundle\.enc$/i);
  return match ? match[1].toLowerCase().split('-') : null;
}

function getBackupRetentionExpiry(createdAt, classes) {
  const created = new Date(createdAt);
  if (!Number.isFinite(created.getTime()) || !Array.isArray(classes) || !classes.includes('d30')) return null;
  const expiries = [];
  for (const retentionClass of classes) {
    const expiry = new Date(created);
    if (retentionClass === 'd30') expiry.setUTCDate(expiry.getUTCDate() + 30);
    else if (retentionClass === 'w12') expiry.setUTCDate(expiry.getUTCDate() + 84);
    else if (retentionClass === 'm12') expiry.setUTCMonth(expiry.getUTCMonth() + 12);
    else if (/^y(?:[8-9]|[1-9][0-9]|100)$/.test(retentionClass)) expiry.setUTCFullYear(expiry.getUTCFullYear() + Number(retentionClass.slice(1)));
    else return null;
    expiries.push(expiry.getTime());
  }
  return expiries.length ? Math.max(...expiries) : null;
}

function isExpiredGfsBackup(filename, createdAt, now = new Date()) {
  const classes = getBackupRetentionClassesFromName(filename);
  // Unknown/legacy names are preserved. Never apply a blanket deletion rule
  // to an artifact whose retention class cannot be established.
  if (!classes) return false;
  const expiresAt = getBackupRetentionExpiry(createdAt, classes);
  return expiresAt !== null && expiresAt <= now.getTime();
}

async function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(filePath)) hash.update(chunk);
  return hash.digest('hex');
}
async function verifyBackupDestinationReadback(provider, config, result, filePath, companyId, filename) {
  const readbackPath = tmpPath(`hrms-backup-readback-${crypto.randomBytes(12).toString('hex')}.enc`);
  try {
    if (provider === 'hrms') await downloadHrmsBackupToFile(result.objectKey, readbackPath, companyId);
    else if (provider === 'gdrive') await downloadGoogleDriveBackup(config, result.fileId, readbackPath);
    else if (provider === 'onedrive') await downloadOneDriveBackup(config, result.fileId, readbackPath);
    else throw new Error('BACKUP_PROVIDER_UNSUPPORTED');
    const [sourceHash, remoteHash] = await Promise.all([sha256File(filePath), sha256File(readbackPath)]);
    if (sourceHash !== remoteHash) throw new Error('BACKUP_REMOTE_READBACK_SHA256_MISMATCH');
    await recordAnnualArchiveEvidence(companyId, provider, filename, result.fileId || result.objectKey, sourceHash);
    return { verified: true, sha256: sourceHash };
  } finally { await fs.promises.unlink(readbackPath).catch(() => {}); }
}
function sanitizeBackupError(error) {
  const message = String(error?.message || 'BACKUP_FAILED')
    .replace(/postgres(?:ql)?:\/\/[^\s]+/gi, '[database-url]')
    .replace(/(password|passwd|secret|token|authorization)\s*[:=]\s*[^\s,;]+/gi, '$1=[redacted]')
    .replace(/\bPGPASSWORD\b[^\n]*/gi, 'PGPASSWORD=[redacted]')
    .slice(0, 1000);
  return message || 'BACKUP_FAILED';
}

async function runBackup(db, companyId) {
  if (activeBackupRuns.has(companyId)) {
    return { skipped: true, reason: 'BACKUP_ALREADY_RUNNING_IN_PROCESS' };
  }
  activeBackupRuns.add(companyId);
  const startTime = Date.now();
  let dumpPath;
  let bundlePath;
  let filePath;
  let backupTempDirectory;

  try {
    const config = await withBackupRLS(db, (tx) => tx.backup_config.findUnique({ where: { company_id: companyId } }));
    if (!config || !config.enabled) {
      logger.info('[Backup] Backup not configured or disabled', { companyId });
      return { skipped: true };
    }

    const staleRunBefore = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const claim = await withBackupRLS(db, (tx) => tx.backup_config.updateMany({
      where: {
        company_id: companyId,
        enabled: true,
        OR: [
          { last_backup_status: null },
          { last_backup_status: { not: 'running' } },
          { AND: [{ last_backup_status: 'running' }, { updated_at: { lt: staleRunBefore } }] },
        ],
      },
      data: { last_backup_status: 'running', last_error: null, updated_at: new Date() },
    }));
    if (claim.count !== 1) {
      logger.info('[Backup] Another worker owns the tenant backup lease', { companyId });
      return { skipped: true, reason: 'BACKUP_ALREADY_CLAIMED' };
    }

    const tenant = await withPlatformAdminRLS(centralPrisma, (tx) => tx.tenants.findUnique({
      where: { id: companyId },
      select: {
        id: true, plan: true, db_mode: true, db_url: true, schema_name: true,
        storage_tier: true, storage_status: true, local_db_type: true,
        local_db_host: true, local_db_port: true, local_db_name: true,
        local_db_user: true, local_db_pass: true,
      },
    }));
    const { getSafeBackupTarget } = require('./tenantBackupTarget');
    const schema = getSafeBackupTarget(tenant);
    const storageTarget = resolveTenantStorageTarget(tenant, {
      cloudDatabaseUrl: process.env.CLOUD_TENANT_DATABASE_URL
        || (process.env.NODE_ENV === 'development' ? process.env.DEV_TENANT_DATABASE_URL : null),
      decryptValue: (value) => decrypt(value) || value,
    });
    const dbUrl = storageTarget.databaseUrl;
    if (!dbUrl) throw new Error('BACKUP_DATABASE_TARGET_UNAVAILABLE');

    const dump = await createDump(dbUrl, companyId, 'postgres');
    dumpPath = dump.filePath;

    const centralSnapshot = await createCentralTenantSnapshot(companyId, centralPrisma);
    backupTempDirectory = await fs.promises.mkdtemp(path.join(require('os').tmpdir(), 'hrms-backup-files-'));
    const fileArtifacts = config.include_files
      ? await createTenantFileSnapshot(companyId, backupTempDirectory)
      : [];
    const extensionEntitlement = await withPlatformAdminRLS(centralPrisma, async (tx) => {
      const [tenantState, addon] = await Promise.all([
        tx.tenants.findUnique({ where: { id: companyId }, select: { plan_expires_at: true } }),
        tx.tenant_modules.findFirst({ where: { tenant_id: companyId, module_name: 'backup_retention_extension', is_active: true }, select: { id: true } }),
      ]);
      return Boolean(addon && tenantState?.plan_expires_at && new Date(tenantState.plan_expires_at) > new Date());
    });
    const annualRetentionYears = extensionEntitlement
      ? resolveRetentionPeriod(config.retention_years ?? 8, 8, 100)
      : 8;
    const retentionClasses = getBackupRetentionClasses(new Date(), annualRetentionYears);
    const retentionTag = `__gfs-${retentionClasses.join('-')}`;
    bundlePath = path.join(
      require('os').tmpdir(),
      `backup_${companyId.slice(0, 8)}_${Date.now()}_${crypto.randomBytes(5).toString('hex')}${retentionTag}.hrmsbundle`,
    );
    const bundle = await createBackupBundle({
      operationalDumpPath: dumpPath,
      centralSnapshot,
      outputPath: bundlePath,
      fileArtifacts,
      filesIncluded: Boolean(config.include_files),
    });
    await fs.promises.unlink(dumpPath).catch(() => {});
    dumpPath = null;

    const encrypted = await encryptBackupFile(bundlePath, companyId);
    bundlePath = null;
    filePath = encrypted.filePath;
    const filename = encrypted.filename;
    const sizeBytes = encrypted.sizeBytes;

    // Syntern-managed storage is the independent baseline destination.
    // Customer-owned Drive destinations are additional copies, never replacements.
    const configuredDestinations = [
      { provider: 'hrms', configured: true },
      {
        provider: 'gdrive',
        configured: Boolean(config.gdrive_client_id_enc || config.gdrive_client_secret_enc || config.gdrive_refresh_token_enc),
      },
      {
        provider: 'onedrive',
        configured: Boolean(config.onedrive_client_id_enc || config.onedrive_client_secret_enc),
      },
    ].filter((destination) => destination.configured);

    const destinationResults = await Promise.all(configuredDestinations.map(async ({ provider }) => {
      try {
        let result;
        if (provider === 'hrms') {
          result = await uploadToHrmsStorage(config, filePath, filename, companyId);
          await verifyBackupDestinationReadback(provider, config, result, filePath, companyId, filename);
          await cleanHrmsStorageBackups(config, companyId);
        } else if (provider === 'gdrive') {
          result = await uploadToGoogleDrive(config, filePath, filename);
          await verifyBackupDestinationReadback(provider, config, result, filePath, companyId);
          await cleanOldBackups(config, provider);
        } else if (provider === 'onedrive') {
          result = await uploadToOneDrive(config, filePath, filename);
          await verifyBackupDestinationReadback(provider, config, result, filePath, companyId);
          await cleanOldBackups(config, provider);
        }
        return { provider, success: true, readbackVerified: true, fileId: result?.fileId || result?.objectKey || null,
          fileUrl: result?.fileUrl || result?.objectKey || null };
      } catch (error) {
        return { provider, success: false, error: sanitizeBackupError(error) };
      }
    }));

    const successfulDestinations = destinationResults.filter((result) => result.success);
    const failedDestinations = destinationResults.filter((result) => !result.success);
    if (!successfulDestinations.length) {
      throw new Error('BACKUP_ALL_DESTINATIONS_FAILED: ' + failedDestinations.map((item) => item.provider + '=' + item.error).join('; '));
    }

    const primaryResult = destinationResults.find((result) => result.provider === 'hrms' && result.success)
      || successfulDestinations[0];
    const partialFailure = failedDestinations.length > 0;
    const destinationError = partialFailure
      ? failedDestinations.map((item) => item.provider + '=' + item.error).join('; ').slice(0, 900)
      : null;
    const duration = Math.round((Date.now() - startTime) / 1000);
    await withBackupRLS(db, (tx) => tx.backup_config.update({
      where: { company_id: companyId },
      data: {
        last_backup_at: new Date(),
        last_backup_status: partialFailure ? 'partial' : 'success',
        last_backup_size_bytes: BigInt(sizeBytes),
        last_backup_file_url: primaryResult?.fileUrl || null,
        last_error: destinationError,
        updated_at: new Date(),
      },
    }));

    const company = await withBackupRLS(db, (tx) => tx.companies
      ? tx.companies.findFirst({ where: { id: companyId } })
      : tx.tenants?.findUnique({ where: { id: companyId }, select: { admin_email: true } }));
    const companyEmail = company?.email || company?.admin_email;
    if (companyEmail) {
      await emailService.sendBackupNotification(db, companyId, {
        email: companyEmail,
        status: partialFailure ? 'partial' : 'success',
        provider: destinationResults.map((item) => item.provider).join(','),
        sizeBytes,
        duration,
      }).catch(() => {});
    }

    logger.info('[Backup] Tenant backup completed', {
      companyId,
      sizeBytes,
      duration,
      providers: destinationResults.map((item) => ({ provider: item.provider, success: item.success })),
      centralMetadataSha256: centralSnapshot.sha256,
      manifestSha256: createHashSafe(bundle.manifest),
      encryptionVersion: encrypted.encryptionVersion,
      encryptionKeyId: encrypted.encryptionKeyId,
    });
    return {
      success: !partialFailure,
      partial: partialFailure,
      sizeBytes,
      duration,
      fileUrl: primaryResult?.fileUrl || null,
      destinations: destinationResults,
      bundleVersion: 1,
      encryptionVersion: encrypted.encryptionVersion,
      encryptionKeyId: encrypted.encryptionKeyId,
      centralMetadataSha256: centralSnapshot.sha256,
      manifestSha256: createHashSafe(bundle.manifest),
      filesIncluded: Boolean(config.include_files),
      fileCount: fileArtifacts.length,
      schema,
    };
  } catch (error) {
    const safeError = sanitizeBackupError(error);
    logger.error('[Backup] Tenant backup failed', { companyId, error: safeError });
    await withBackupRLS(db, (tx) => tx.backup_config.update({
      where: { company_id: companyId },
      data: {
        last_backup_at: new Date(),
        last_backup_status: 'failed',
        last_error: safeError,
        updated_at: new Date(),
      },
    }).catch(() => {}));

    const company = await withBackupRLS(db, (tx) => tx.companies
      ? tx.companies.findFirst({ where: { id: companyId } }).catch(() => null)
      : null);
    if (company?.email) {
      await emailService.sendBackupNotification(db, companyId, {
        email: company.email,
        status: 'failed',
        provider: 'configured',
        error: safeError,
      }).catch(() => {});
    }
    return { success: false, error: safeError };
  } finally {
    activeBackupRuns.delete(companyId);
    if (backupTempDirectory) await fs.promises.rm(backupTempDirectory, { recursive: true, force: true }).catch(() => {});
    for (const temporaryPath of [dumpPath, bundlePath, filePath]) {
      if (temporaryPath) await fs.promises.unlink(temporaryPath).catch(() => {});
    }
  }
}

function createHashSafe(value) {
  return crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function shouldRunScheduledBackup(config, now = new Date()) {
  const nowIST = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  const currentTime = `${String(nowIST.getUTCHours()).padStart(2, '0')}:${String(nowIST.getUTCMinutes()).padStart(2, '0')}`;
  if (String(config.schedule_time || '02:00') !== currentTime) return false;

  // Run one daily recovery point for every enabled tenant. Weekly, monthly
  // and yearly GFS points reuse selected daily artifacts via retention tags.
  if (config.last_backup_at && ['success', 'partial'].includes(config.last_backup_status)) {
    const lastIST = new Date(new Date(config.last_backup_at).getTime() + 5.5 * 60 * 60 * 1000);
    if (lastIST.getUTCFullYear() === nowIST.getUTCFullYear()
        && lastIST.getUTCMonth() === nowIST.getUTCMonth()
        && lastIST.getUTCDate() === nowIST.getUTCDate()) return false;
  }
  return true;
}

function scheduleAll() {
  let cron;
  try {
    cron = require('node-cron');
  } catch {
    logger.warn('[Backup] node-cron not installed. Scheduled backups remain disabled.');
    return;
  }

  cron.schedule('* * * * *', async () => {
    const now = new Date();
    const nowIST = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
    const currentTime = `${String(nowIST.getUTCHours()).padStart(2, '0')}:${String(nowIST.getUTCMinutes()).padStart(2, '0')}`;
    logger.debug(`[Backup] Scheduler tick at ${currentTime} IST`);

    try {
      const configs = await withPlatformAdminRLS(centralPrisma, (tx) => tx.backup_config.findMany({
        where: { enabled: true },
      }));
      for (const config of configs) {
        if (!shouldRunScheduledBackup(config, now)) continue;
        runBackup(centralPrisma, config.company_id).catch((err) => {
          logger.error(`[Backup] Scheduled run failed for ${config.company_id}:`, err.message);
        });
      }
    } catch (err) {
      logger.error('[Backup] Scheduler query failed:', err.message);
    }
  });

  logger.info('[Backup] Scheduler started (minute tick; tenant frequency/timezone evaluated in IST)');
}

const gdriveOAuth = {

  getAuthUrl(clientId, clientSecret, redirectUri) {
    let google;
    try {
      ({ google } = require('googleapis'));
    } catch {
      throw new Error('googleapis not installed. Run: npm install googleapis');
    }
    const oauth2 = new google.auth.OAuth2(clientId, clientSecret, redirectUri);
    return oauth2.generateAuthUrl({
      access_type: 'offline',
      scope: ['https://www.googleapis.com/auth/drive.file'],
    });
  },

  async exchangeCode(clientId, clientSecret, redirectUri, code) {
    const { google } = require('googleapis');
    const oauth2     = new google.auth.OAuth2(clientId, clientSecret, redirectUri);
    const { tokens } = await oauth2.getToken(code);
    return tokens; 
  },
};

module.exports = { runBackup, scheduleAll, shouldRunScheduledBackup, encryptBackupFile, decryptBackupFile, readBackupEncryptionMetadata, uploadToHrmsStorage, cleanHrmsStorageBackups, downloadHrmsBackupToFile, downloadBackupArtifact, createTenantFileSnapshot, prepareIsolatedRestoreBucket, assertRestoreMinioEndpointAllowed, restoreTenantFilesToIsolatedBucket, gdriveOAuth };
