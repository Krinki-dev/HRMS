'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { Readable } = require('node:stream');

const BUNDLE_MAGIC = Buffer.from('HRMSBND1', 'ascii');
const BUNDLE_HEADER_BYTES = 12;
const MAX_MANIFEST_BYTES = 16 * 1024 * 1024;
const MAX_CENTRAL_METADATA_BYTES = 128 * 1024 * 1024;
const MAX_FILE_OBJECTS = 20000;
const TENANT_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

async function hashFile(filePath) {
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(filePath)) hash.update(chunk);
  return hash.digest('hex');
}

function validateTenantObjectKey(objectKey, companyId) {
  if (typeof objectKey !== 'string' || !objectKey.startsWith(`${companyId}/`)
      || objectKey.includes('\\\\') || objectKey.includes('..')) {
    throw new Error('BACKUP_FILE_OBJECT_KEY_INVALID');
  }
  const parts = objectKey.split('/');
  if (parts.length < 3 || parts.length > 8 || parts[0] !== companyId
      || parts.slice(1, -1).some((part) => !/^[A-Za-z0-9_-]{1,64}$/.test(part))
      || !/^[A-Za-z0-9_.-]{1,255}$/.test(parts[parts.length - 1])) {
    throw new Error('BACKUP_FILE_OBJECT_KEY_INVALID');
  }
  return objectKey;
}

async function createBackupBundle({
  operationalDumpPath,
  centralSnapshot,
  outputPath,
  fileArtifacts = [],
  filesIncluded = false,
}) {
  if (!operationalDumpPath || !outputPath || !centralSnapshot?.snapshot || !centralSnapshot?.sha256) {
    throw new Error('BACKUP_BUNDLE_INPUT_INVALID');
  }
  if (!Array.isArray(fileArtifacts) || fileArtifacts.length > MAX_FILE_OBJECTS) {
    throw new Error('BACKUP_FILE_OBJECT_COUNT_INVALID');
  }
  const companyId = centralSnapshot.snapshot.tenantId;
  if (!TENANT_ID_PATTERN.test(String(companyId || ''))) throw new Error('BACKUP_COMPANY_ID_INVALID');

  const dumpStats = await fs.promises.stat(operationalDumpPath);
  if (!dumpStats.isFile() || dumpStats.size <= 0) throw new Error('BACKUP_OPERATIONAL_DUMP_INVALID');
  const metadataBuffer = Buffer.from(JSON.stringify(centralSnapshot.snapshot), 'utf8');
  if (metadataBuffer.length > MAX_CENTRAL_METADATA_BYTES) throw new Error('BACKUP_CENTRAL_METADATA_TOO_LARGE');

  const files = [];
  const seenKeys = new Set();
  for (const artifact of fileArtifacts) {
    const objectKey = validateTenantObjectKey(artifact.objectKey, companyId);
    if (seenKeys.has(objectKey)) throw new Error('BACKUP_DUPLICATE_FILE_OBJECT');
    seenKeys.add(objectKey);
    const stats = await fs.promises.stat(artifact.filePath);
    if (!stats.isFile() || stats.size <= 0) throw new Error('BACKUP_FILE_ARTIFACT_INVALID');
    files.push({
      objectKey,
      sizeBytes: stats.size,
      sha256: await hashFile(artifact.filePath),
      contentType: /^[A-Za-z0-9!#      contentType: String(artifact.contentType || 'application/octet-stream').slice(0, 255),^_.+-]+\\/[A-Za-z0-9!#      contentType: String(artifact.contentType || 'application/octet-stream').slice(0, 255),^_.+-]+$/.test(String(artifact.contentType || ''))
        ? String(artifact.contentType).slice(0, 255)
        : 'application/octet-stream',
      filePath: artifact.filePath,
    });
  }

  const manifest = {
    format: 'HRMS_TENANT_BACKUP_BUNDLE',
    version: 1,
    tenantId: companyId,
    createdAt: new Date().toISOString(),
    operational: {
      name: 'operational.sql.gz',
      sizeBytes: dumpStats.size,
      sha256: await hashFile(operationalDumpPath),
    },
    centralMetadata: {
      name: 'central-metadata.json',
      sizeBytes: metadataBuffer.length,
      sha256: sha256(metadataBuffer),
      snapshotSha256: centralSnapshot.sha256,
    },
    filesIncluded: Boolean(filesIncluded),
    files: files.map(({ objectKey, sizeBytes, sha256: digest, contentType }) => ({
      objectKey, sizeBytes, sha256: digest, contentType,
    })),
  };

  const manifestBuffer = Buffer.from(JSON.stringify(manifest), 'utf8');
  if (manifestBuffer.length > MAX_MANIFEST_BYTES) throw new Error('BACKUP_BUNDLE_MANIFEST_TOO_LARGE');
  const header = Buffer.alloc(BUNDLE_HEADER_BYTES);
  BUNDLE_MAGIC.copy(header, 0);
  header.writeUInt32BE(manifestBuffer.length, 8);

  const input = Readable.from((async function* bundleParts() {
    yield header;
    yield manifestBuffer;
    for await (const chunk of fs.createReadStream(operationalDumpPath)) yield chunk;
    yield metadataBuffer;
    for (const file of files) {
      for await (const chunk of fs.createReadStream(file.filePath)) yield chunk;
    }
  })());
  await pipeline(input, fs.createWriteStream(outputPath, { flags: 'wx', mode: 0o600 }));
  const stats = await fs.promises.stat(outputPath);
  return { filePath: outputPath, sizeBytes: stats.size, manifest };
}

async function writeHashedSection(payloadPath, start, size, outputPath) {
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(size) || size < 0) {
    throw new Error('BACKUP_BUNDLE_SECTION_INVALID');
  }
  if (size === 0) {
    await fs.promises.writeFile(outputPath, Buffer.alloc(0), { flag: 'wx', mode: 0o600 });
    return sha256(Buffer.alloc(0));
  }
  const hash = createHash('sha256');
  const meter = new Transform({
    transform(chunk, _encoding, callback) {
      hash.update(chunk);
      callback(null, chunk);
    },
  });
  await pipeline(
    fs.createReadStream(payloadPath, { start, end: start + size - 1 }),
    meter,
    fs.createWriteStream(outputPath, { flags: 'wx', mode: 0o600 }),
  );
  return hash.digest('hex');
}

async function unpackBackupBundle(payloadPath, outputDirectory, expectedCompanyId) {
  const handle = await fs.promises.open(payloadPath, 'r');
  const header = Buffer.alloc(BUNDLE_HEADER_BYTES);
  let bytesRead;
  try { ({ bytesRead } = await handle.read(header, 0, header.length, 0)); }
  finally { await handle.close(); }

  if (bytesRead < 2) throw new Error('BACKUP_PAYLOAD_INVALID');
  if (!header.subarray(0, BUNDLE_MAGIC.length).equals(BUNDLE_MAGIC)) {
    const legacyMagic = header.subarray(0, 2);
    if (legacyMagic[0] === 0x1f && legacyMagic[1] === 0x8b) {
      return { legacy: true, operationalDumpPath: payloadPath, centralSnapshot: null, manifest: null, fileArtifacts: [] };
    }
    throw new Error('BACKUP_PAYLOAD_FORMAT_UNSUPPORTED');
  }

  if (bytesRead !== BUNDLE_HEADER_BYTES) throw new Error('BACKUP_BUNDLE_HEADER_INVALID');
  const manifestLength = header.readUInt32BE(8);
  if (manifestLength <= 1 || manifestLength > MAX_MANIFEST_BYTES) throw new Error('BACKUP_BUNDLE_MANIFEST_INVALID');
  const manifestBuffer = Buffer.alloc(manifestLength);
  const manifestHandle = await fs.promises.open(payloadPath, 'r');
  try {
    const result = await manifestHandle.read(manifestBuffer, 0, manifestLength, BUNDLE_HEADER_BYTES);
    if (result.bytesRead !== manifestLength) throw new Error('BACKUP_BUNDLE_MANIFEST_TRUNCATED');
  } finally { await manifestHandle.close(); }

  let manifest;
  try { manifest = JSON.parse(manifestBuffer.toString('utf8')); }
  catch { throw new Error('BACKUP_BUNDLE_MANIFEST_INVALID'); }
  if (manifest.format !== 'HRMS_TENANT_BACKUP_BUNDLE' || manifest.version !== 1
      || manifest.tenantId !== expectedCompanyId
      || !TENANT_ID_PATTERN.test(String(manifest.tenantId || ''))
      || manifest.operational?.name !== 'operational.sql.gz'
      || manifest.centralMetadata?.name !== 'central-metadata.json'
      || !Number.isSafeInteger(manifest.operational.sizeBytes) || manifest.operational.sizeBytes <= 0
      || !Number.isSafeInteger(manifest.centralMetadata.sizeBytes)
      || manifest.centralMetadata.sizeBytes <= 0
      || manifest.centralMetadata.sizeBytes > MAX_CENTRAL_METADATA_BYTES
      || typeof manifest.filesIncluded !== 'boolean'
      || !Array.isArray(manifest.files) || manifest.files.length > MAX_FILE_OBJECTS
      || (!manifest.filesIncluded && manifest.files.length > 0)) {
    throw new Error('BACKUP_BUNDLE_MANIFEST_INVALID');
  }

  const fileKeys = new Set();
  for (const file of manifest.files) {
    validateTenantObjectKey(file.objectKey, expectedCompanyId);
    if (fileKeys.has(file.objectKey) || !Number.isSafeInteger(file.sizeBytes) || file.sizeBytes < 0
        || typeof file.sha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(file.sha256)) {
      throw new Error('BACKUP_BUNDLE_FILE_MANIFEST_INVALID');
    }
    fileKeys.add(file.objectKey);
  }

  const payloadStats = await fs.promises.stat(payloadPath);
  const operationalStart = BUNDLE_HEADER_BYTES + manifestLength;
  const metadataStart = operationalStart + manifest.operational.sizeBytes;
  let nextStart = metadataStart + manifest.centralMetadata.sizeBytes;
  const totalFileBytes = manifest.files.reduce((sum, file) => sum + file.sizeBytes, 0);
  const expectedSize = nextStart + totalFileBytes;
  if (!Number.isSafeInteger(expectedSize) || payloadStats.size !== expectedSize) {
    throw new Error('BACKUP_BUNDLE_LENGTH_MISMATCH');
  }

  await fs.promises.mkdir(outputDirectory, { recursive: true, mode: 0o700 });
  const operationalDumpPath = path.join(outputDirectory, 'operational.sql.gz');
  const metadataPath = path.join(outputDirectory, 'central-metadata.json');
  const operationalHash = await writeHashedSection(payloadPath, operationalStart, manifest.operational.sizeBytes, operationalDumpPath);
  const metadataHash = await writeHashedSection(payloadPath, metadataStart, manifest.centralMetadata.sizeBytes, metadataPath);
  if (operationalHash !== manifest.operational.sha256 || metadataHash !== manifest.centralMetadata.sha256) {
    throw new Error('BACKUP_BUNDLE_CHECKSUM_MISMATCH');
  }

  let centralSnapshot;
  try { centralSnapshot = JSON.parse(await fs.promises.readFile(metadataPath, 'utf8')); }
  catch { throw new Error('CENTRAL_BACKUP_SNAPSHOT_INVALID'); }
  if (centralSnapshot.tenantId !== expectedCompanyId) throw new Error('CENTRAL_BACKUP_TENANT_MISMATCH');

  const fileArtifacts = [];
  for (let index = 0; index < manifest.files.length; index += 1) {
    const file = manifest.files[index];
    const filePath = path.join(outputDirectory, `file-${index}.blob`);
    const digest = await writeHashedSection(payloadPath, nextStart, file.sizeBytes, filePath);
    if (digest !== file.sha256) throw new Error('BACKUP_BUNDLE_FILE_CHECKSUM_MISMATCH');
    fileArtifacts.push({
      objectKey: file.objectKey,
      filePath,
      sizeBytes: file.sizeBytes,
      contentType: file.contentType || 'application/octet-stream',
    });
    nextStart += file.sizeBytes;
  }

  return {
    legacy: false,
    operationalDumpPath,
    centralSnapshot,
    manifest,
    manifestSha256: sha256(manifestBuffer),
    fileArtifacts,
  };
}

module.exports = {
  createBackupBundle,
  unpackBackupBundle,
  validateTenantObjectKey,
  BUNDLE_MAGIC,
};
