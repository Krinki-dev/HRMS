'use strict';

const path = require('path');

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const UUID_RECEIPT_FILENAME = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(?:pdf|jpe?g|png)$/i;

function validateExpenseReceiptBuffer(buffer, mimeType) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0 || buffer.length > 5 * 1024 * 1024) return false;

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

function validateExpenseReceiptObjectKey(companyId, objectKey) {
  if (typeof companyId !== 'string' || !companyId.trim()) return false;
  if (typeof objectKey !== 'string' || !objectKey) return false;
  const prefix = companyId + '/expenses/';
  if (!objectKey.startsWith(prefix)) return false;
  const filename = objectKey.slice(prefix.length);
  return filename === path.basename(filename) && UUID_RECEIPT_FILENAME.test(filename);
}

module.exports = { validateExpenseReceiptBuffer, validateExpenseReceiptObjectKey };
