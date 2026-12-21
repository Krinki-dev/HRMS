'use strict';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function validateEmployeeDocumentBuffer(buffer, mimeType) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0 || buffer.length > 10 * 1024 * 1024) return false;
  if (mimeType === 'application/pdf') {
    return buffer.subarray(0, 1024).includes(Buffer.from('%PDF-'));
  }
  if (mimeType === 'image/jpeg') {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return buffer.length >= PNG_SIGNATURE.length && buffer.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE);
  }
  return false;
}


function validateEmployeePhotoBuffer(buffer, mimeType) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0 || buffer.length > 5 * 1024 * 1024) return false;

  if (mimeType === 'image/jpeg') {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return buffer.length >= PNG_SIGNATURE.length && buffer.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE);
  }
  if (mimeType === 'image/webp') {
    return buffer.length >= 12
      && buffer.toString('ascii', 0, 4) === 'RIFF'
      && buffer.toString('ascii', 8, 12) === 'WEBP';
  }
  if (mimeType === 'image/gif') {
    const signature = buffer.toString('ascii', 0, 6);
    return signature === 'GIF87a' || signature === 'GIF89a';
  }
  return false;
}

function validateEmployeePhotoObjectKey(companyId, objectKey) {
  if (typeof companyId !== 'string' || !companyId.trim()) return false;
  if (typeof objectKey !== 'string') return false;
  const prefix = `${companyId}/employee-photos/`;
  if (!objectKey.startsWith(prefix)) return false;
  const filename = objectKey.slice(prefix.length);
  return /^[a-f0-9-]{36}\\.(?:jpe?g|png|webp|gif)$/i.test(filename);
}

function validateEmployeeDocumentObjectKey(companyId, objectKey) {
  if (typeof companyId !== 'string' || !companyId.trim()) return false;
  if (typeof objectKey !== 'string' || !objectKey) return false;
  const prefix = `${companyId}/employee-documents/`;
  return objectKey.startsWith(prefix) && objectKey.length > prefix.length;
}

module.exports = { validateEmployeeDocumentBuffer, validateEmployeeDocumentObjectKey, validateEmployeePhotoBuffer, validateEmployeePhotoObjectKey };
