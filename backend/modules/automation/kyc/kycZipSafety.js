'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');

const MAX_COMPRESSED_BYTES = 10 * 1024 * 1024;
const MAX_ENTRIES = 100;
const MAX_TOTAL_EXPANDED_BYTES = 25 * 1024 * 1024;
const MAX_XML_EXPANDED_BYTES = 10 * 1024 * 1024;
const MAX_COMPRESSION_RATIO = 100;

class KycZipValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'KycZipValidationError';
    this.code = 'INVALID_KYC_ZIP';
  }
}

async function readKycXmlFromZip(zipPath, shareCode) {
  const stat = await fs.stat(zipPath);
  if (!stat.isFile() || stat.size <= 0 || stat.size > MAX_COMPRESSED_BYTES) {
    throw new KycZipValidationError('KYC ZIP exceeds the compressed-size limit.');
  }

  let zip;
  try {
    const AdmZip = require('adm-zip');
    zip = new AdmZip(zipPath);
  } catch {
    throw new KycZipValidationError('KYC ZIP archive is invalid or unreadable.');
  }

  const entries = zip.getEntries();
  if (!Array.isArray(entries) || entries.length === 0 || entries.length > MAX_ENTRIES) {
    throw new KycZipValidationError('KYC ZIP contains an invalid number of entries.');
  }

  const totalExpanded = entries.reduce((sum, entry) => {
    const size = Number(entry.header?.size);
    if (!Number.isSafeInteger(size) || size < 0) {
      throw new KycZipValidationError('KYC ZIP contains an invalid entry size.');
    }
    return sum + size;
  }, 0);
  if (totalExpanded > MAX_TOTAL_EXPANDED_BYTES) {
    throw new KycZipValidationError('KYC ZIP expands beyond the allowed total size.');
  }

  const xmlEntries = entries.filter((entry) =>
    !entry.isDirectory && path.extname(String(entry.entryName || '')).toLowerCase() === '.xml'
  );
  if (xmlEntries.length !== 1) {
    throw new KycZipValidationError('KYC ZIP must contain exactly one XML document.');
  }

  const entry = xmlEntries[0];
  const compressed = Number(entry.header?.compressedSize);
  const expanded = Number(entry.header?.size);
  if (!Number.isSafeInteger(compressed) || compressed < 0 ||
      !Number.isSafeInteger(expanded) || expanded < 0 ||
      expanded > MAX_XML_EXPANDED_BYTES ||
      (expanded > 0 && compressed === 0) ||
      (compressed > 0 && expanded / compressed > MAX_COMPRESSION_RATIO)) {
    throw new KycZipValidationError('KYC XML entry exceeds safe expansion limits.');
  }

  let buffer;
  try {
    buffer = zip.readFile(entry, shareCode);
  } catch {
    throw new KycZipValidationError('KYC ZIP XML entry could not be decrypted.');
  }
  if (!buffer || buffer.length !== expanded) {
    throw new KycZipValidationError('KYC ZIP XML entry is incomplete or cannot be decrypted.');
  }
  return buffer.toString('utf8');
}

module.exports = {
  readKycXmlFromZip,
  KycZipValidationError,
  limits: Object.freeze({
    maxCompressedBytes: MAX_COMPRESSED_BYTES,
    maxEntries: MAX_ENTRIES,
    maxTotalExpandedBytes: MAX_TOTAL_EXPANDED_BYTES,
    maxXmlExpandedBytes: MAX_XML_EXPANDED_BYTES,
    maxCompressionRatio: MAX_COMPRESSION_RATIO,
  }),
};
