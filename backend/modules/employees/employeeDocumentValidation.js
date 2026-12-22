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
  return /^[a-f0-9-]{36}\.(?:jpe?g|png|webp|gif)$/i.test(filename);
}

function validateEmployeeDocumentObjectKey(companyId, objectKey) {
  if (typeof companyId !== 'string' || !companyId.trim()) return false;
  if (typeof objectKey !== 'string' || !objectKey) return false;
  const prefix = `${companyId}/employee-documents/`;
  return objectKey.startsWith(prefix) && objectKey.length > prefix.length;
}


function stripJpegMetadata(buffer) {
  const parts = [buffer.subarray(0, 2)];
  let offset = 2;
  while (offset < buffer.length) {
    if (buffer[offset] !== 0xff) throw new Error('INVALID_EMPLOYEE_PHOTO');
    const markerStart = offset;
    while (offset < buffer.length && buffer[offset] === 0xff) offset += 1;
    if (offset >= buffer.length) throw new Error('INVALID_EMPLOYEE_PHOTO');
    const marker = buffer[offset++];
    if (marker === 0xda) {
      parts.push(buffer.subarray(markerStart));
      return Buffer.concat(parts);
    }
    if (marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      parts.push(buffer.subarray(markerStart, offset));
      if (marker === 0xd9) return Buffer.concat(parts);
      continue;
    }
    if (offset + 2 > buffer.length) throw new Error('INVALID_EMPLOYEE_PHOTO');
    const length = buffer.readUInt16BE(offset);
    if (length < 2 || offset + length > buffer.length) throw new Error('INVALID_EMPLOYEE_PHOTO');
    const end = offset + length;
    // APP1 carries EXIF/XMP, APP13 commonly carries IPTC, and COM is free-form metadata.
    if (marker !== 0xe1 && marker !== 0xed && marker !== 0xfe) {
      parts.push(buffer.subarray(markerStart, end));
    }
    offset = end;
  }
  throw new Error('INVALID_EMPLOYEE_PHOTO');
}

function stripPngMetadata(buffer) {
  const parts = [buffer.subarray(0, PNG_SIGNATURE.length)];
  let offset = PNG_SIGNATURE.length;
  let foundEnd = false;
  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const end = offset + 12 + length;
    if (end > buffer.length) throw new Error('INVALID_EMPLOYEE_PHOTO');
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    if (!['eXIf', 'tEXt', 'zTXt', 'iTXt'].includes(type)) {
      parts.push(buffer.subarray(offset, end));
    }
    offset = end;
    if (type === 'IEND') {
      foundEnd = true;
      break;
    }
  }
  if (!foundEnd || offset !== buffer.length) throw new Error('INVALID_EMPLOYEE_PHOTO');
  return Buffer.concat(parts);
}

function stripWebpMetadata(buffer) {
  if (buffer.length < 12 || buffer.toString('ascii', 0, 4) !== 'RIFF'
      || buffer.toString('ascii', 8, 12) !== 'WEBP') {
    throw new Error('INVALID_EMPLOYEE_PHOTO');
  }
  const parts = [];
  let offset = 12;
  let vp8x = null;
  while (offset + 8 <= buffer.length) {
    const start = offset;
    const type = buffer.toString('ascii', offset, offset + 4);
    const length = buffer.readUInt32LE(offset + 4);
    const paddedLength = length + (length & 1);
    const end = offset + 8 + paddedLength;
    if (end > buffer.length) throw new Error('INVALID_EMPLOYEE_PHOTO');
    if (type === 'VP8X') {
      if (length < 10) throw new Error('INVALID_EMPLOYEE_PHOTO');
      vp8x = Buffer.from(buffer.subarray(start, end));
    } else if (type !== 'EXIF' && type !== 'XMP ') {
      parts.push(buffer.subarray(start, end));
    }
    offset = end;
  }
  if (offset !== buffer.length) throw new Error('INVALID_EMPLOYEE_PHOTO');
  if (vp8x) {
    // Clear the EXIF and XMP feature flags in the VP8X header.
    vp8x[8] &= ~0x0c;
    parts.unshift(vp8x);
  }
  const body = Buffer.concat(parts);
  const header = Buffer.from('RIFF');
  const size = Buffer.alloc(4);
  size.writeUInt32LE(4 + body.length, 0);
  return Buffer.concat([header, size, Buffer.from('WEBP'), body]);
}

function readGifSubBlocks(buffer, start) {
  let offset = start;
  while (offset < buffer.length) {
    const size = buffer[offset++];
    if (size === 0) return offset;
    offset += size;
    if (offset > buffer.length) throw new Error('INVALID_EMPLOYEE_PHOTO');
  }
  throw new Error('INVALID_EMPLOYEE_PHOTO');
}

function stripGifMetadata(buffer) {
  if (buffer.length < 13) throw new Error('INVALID_EMPLOYEE_PHOTO');
  const parts = [buffer.subarray(0, 13)];
  let offset = 13;
  const packed = buffer[10];
  if (packed & 0x80) {
    const tableLength = 3 * (2 ** ((packed & 0x07) + 1));
    if (offset + tableLength > buffer.length) throw new Error('INVALID_EMPLOYEE_PHOTO');
    parts.push(buffer.subarray(offset, offset + tableLength));
    offset += tableLength;
  }
  while (offset < buffer.length) {
    const markerStart = offset;
    const marker = buffer[offset++];
    if (marker === 0x3b) {
      parts.push(buffer.subarray(markerStart, offset));
      if (offset !== buffer.length) throw new Error('INVALID_EMPLOYEE_PHOTO');
      return Buffer.concat(parts);
    }
    if (marker === 0x2c) {
      if (offset + 9 > buffer.length) throw new Error('INVALID_EMPLOYEE_PHOTO');
      const imagePacked = buffer[offset + 8];
      offset += 9;
      if (imagePacked & 0x80) {
        const tableLength = 3 * (2 ** ((imagePacked & 0x07) + 1));
        if (offset + tableLength > buffer.length) throw new Error('INVALID_EMPLOYEE_PHOTO');
        offset += tableLength;
      }
      if (offset >= buffer.length) throw new Error('INVALID_EMPLOYEE_PHOTO');
      offset += 1; // LZW minimum code size
      offset = readGifSubBlocks(buffer, offset);
      parts.push(buffer.subarray(markerStart, offset));
      continue;
    }
    if (marker === 0x21) {
      if (offset >= buffer.length) throw new Error('INVALID_EMPLOYEE_PHOTO');
      const label = buffer[offset++];
      if (label === 0xfe) {
        offset = readGifSubBlocks(buffer, offset);
        continue;
      }
      if (label === 0xff) {
        if (offset >= buffer.length) throw new Error('INVALID_EMPLOYEE_PHOTO');
        const blockSize = buffer[offset++];
        if (blockSize !== 11 || offset + blockSize > buffer.length) throw new Error('INVALID_EMPLOYEE_PHOTO');
        const appId = buffer.toString('ascii', offset, offset + blockSize);
        offset += blockSize;
        const end = readGifSubBlocks(buffer, offset);
        // XMP application extension is metadata; preserve Netscape/other app extensions
        // so animation looping and vendor-specific playback controls remain intact.
        if (appId !== 'XMP DataXMP') parts.push(buffer.subarray(markerStart, end));
        offset = end;
        continue;
      }
      const end = readGifSubBlocks(buffer, offset);
      parts.push(buffer.subarray(markerStart, end));
      offset = end;
      continue;
    }
    throw new Error('INVALID_EMPLOYEE_PHOTO');
  }
  throw new Error('INVALID_EMPLOYEE_PHOTO');
}

function stripEmployeePhotoMetadata(buffer, mimeType) {
  if (!validateEmployeePhotoBuffer(buffer, mimeType)) throw new Error('INVALID_EMPLOYEE_PHOTO');
  if (mimeType === 'image/jpeg') return stripJpegMetadata(buffer);
  if (mimeType === 'image/png') return stripPngMetadata(buffer);
  if (mimeType === 'image/webp') return stripWebpMetadata(buffer);
  if (mimeType === 'image/gif') return stripGifMetadata(buffer);
  throw new Error('INVALID_EMPLOYEE_PHOTO');
}

module.exports = { validateEmployeeDocumentBuffer, validateEmployeeDocumentObjectKey, validateEmployeePhotoBuffer, validateEmployeePhotoObjectKey, stripEmployeePhotoMetadata };
