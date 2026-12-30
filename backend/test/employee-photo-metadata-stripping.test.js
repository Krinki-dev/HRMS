'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { stripEmployeePhotoMetadata } = require('../modules/employees/employeeDocumentValidation');

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
function pngChunk(type, data = Buffer.alloc(0)) {
  const chunk = Buffer.alloc(12 + data.length);
  chunk.writeUInt32BE(data.length, 0);
  chunk.write(type, 4, 'ascii');
  data.copy(chunk, 8);
  return chunk;
}
function webpChunk(type, data) {
  const padded = data.length + (data.length & 1);
  const chunk = Buffer.alloc(8 + padded);
  chunk.write(type, 0, 'ascii');
  chunk.writeUInt32LE(data.length, 4);
  data.copy(chunk, 8);
  return chunk;
}

test('JPEG photo stripping removes EXIF APP1, IPTC APP13 and comments while preserving image scan', () => {
  const input = Buffer.from([
    0xff, 0xd8,
    0xff, 0xe1, 0x00, 0x06, 0x45, 0x78, 0x69, 0x66,
    0xff, 0xed, 0x00, 0x06, 0x49, 0x50, 0x54, 0x43,
    0xff, 0xfe, 0x00, 0x06, 0x68, 0x65, 0x6c, 0x6c,
    0xff, 0xda, 0x00, 0x02, 0x11, 0x22, 0xff, 0xd9,
  ]);
  const output = stripEmployeePhotoMetadata(input, 'image/jpeg');
  assert.deepEqual(output, Buffer.from([0xff, 0xd8, 0xff, 0xda, 0x00, 0x02, 0x11, 0x22, 0xff, 0xd9]));
});

test('PNG photo stripping removes EXIF and text metadata chunks but preserves image chunks', () => {
  const ihdr = pngChunk('IHDR', Buffer.alloc(13));
  const exif = pngChunk('eXIf', Buffer.from('private-exif'));
  const text = pngChunk('tEXt', Buffer.from('Comment\\0private-caption'));
  const idat = pngChunk('IDAT', Buffer.from([1, 2, 3]));
  const iend = pngChunk('IEND');
  const output = stripEmployeePhotoMetadata(Buffer.concat([PNG_SIGNATURE, ihdr, exif, text, idat, iend]), 'image/png');
  assert.ok(output.includes(ihdr));
  assert.ok(output.includes(idat));
  assert.ok(!output.includes(exif));
  assert.ok(!output.includes(text));
  assert.ok(output.includes(iend));
});

test('WebP photo stripping removes EXIF/XMP chunks and clears VP8X metadata flags', () => {
  const vp8xData = Buffer.alloc(10);
  vp8xData[0] = 0x0c;
  const vp8x = webpChunk('VP8X', vp8xData);
  const exif = webpChunk('EXIF', Buffer.from('private-exif'));
  const xmp = webpChunk('XMP ', Buffer.from('private-xmp'));
  const image = webpChunk('VP8 ', Buffer.from([0x01, 0x02]));
  const body = Buffer.concat([vp8x, exif, xmp, image]);
  const header = Buffer.alloc(12);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(4 + body.length, 4);
  header.write('WEBP', 8, 'ascii');
  const output = stripEmployeePhotoMetadata(Buffer.concat([header, body]), 'image/webp');
  assert.ok(output.includes(vp8x.subarray(0, 8)));
  assert.equal(output[20] & 0x0c, 0);
  assert.ok(!output.includes(Buffer.from('EXIF')));
  assert.ok(!output.includes(Buffer.from('XMP ')));
  assert.ok(output.includes(Buffer.from('VP8 ')));
  assert.equal(output.readUInt32LE(4), output.length - 8);
});

test('GIF photo stripping removes comment and XMP metadata but preserves image data and trailer', () => {
  const header = Buffer.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 0, 1, 0, 0, 0, 0]);
  const comment = Buffer.from([0x21, 0xfe, 0x03, 0x61, 0x62, 0x63, 0x00]);
  const xmp = Buffer.concat([Buffer.from([0x21, 0xff, 0x0b]), Buffer.from('XMP DataXMP'), Buffer.from([0x04, 0x78, 0x6d, 0x70, 0x21, 0x00])]);
  const image = Buffer.from([0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 1, 0x44, 0, 0x3b]);
  const output = stripEmployeePhotoMetadata(Buffer.concat([header, comment, xmp, image]), 'image/gif');
  assert.ok(!output.includes(Buffer.from('abc')));
  assert.ok(!output.includes(Buffer.from('XMP DataXMP')));
  assert.ok(output.includes(image));
  assert.equal(output[output.length - 1], 0x3b);
});

test('photo metadata stripping rejects malformed and oversized buffers instead of storing them', () => {
  assert.throws(() => stripEmployeePhotoMetadata(Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0xff]), 'image/jpeg'), /INVALID_EMPLOYEE_PHOTO/);
  assert.throws(() => stripEmployeePhotoMetadata(Buffer.from('not an image'), 'image/jpeg'), /INVALID_EMPLOYEE_PHOTO/);
  assert.throws(() => stripEmployeePhotoMetadata(Buffer.alloc(5 * 1024 * 1024 + 1), 'image/png'), /INVALID_EMPLOYEE_PHOTO/);
});
