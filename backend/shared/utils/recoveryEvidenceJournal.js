'use strict';

const fs = require('node:fs');
const crypto = require('node:crypto');

function canonicalize(value) {
  if (Array.isArray(value)) return '[' + value.map(canonicalize).join(',') + ']';
  if (value && typeof value === 'object') {
    return '{' + Object.keys(value).sort().map((key) => JSON.stringify(key) + ':' + canonicalize(value[key])).join(',') + '}';
  }
  return JSON.stringify(value);
}

function getEvidenceKey(env = process.env) {
  const key = String(env.HRMS_RECOVERY_EVIDENCE_HMAC_KEY || '');
  if (key.length < 32) throw new Error('RECOVERY_EVIDENCE_HMAC_KEY_UNAVAILABLE');
  return key;
}

function digestRecord(sequence, previousHash, event) {
  return crypto.createHash('sha256')
    .update(String(sequence) + '\n' + String(previousHash || '') + '\n' + canonicalize(event))
    .digest('hex');
}

function signDigest(digest, key) {
  return crypto.createHmac('sha256', key).update(digest).digest('hex');
}

async function createEvidenceJournal(filePath, initialEvent = {}, env = process.env) {
  if (!filePath) throw new Error('RECOVERY_EVIDENCE_PATH_REQUIRED');
  const key = getEvidenceKey(env);
  const handle = await fs.promises.open(filePath, 'wx', 0o600);
  let sequence = 0;
  let previousHash = '';
  let closed = false;

  async function append(event) {
    if (closed) throw new Error('RECOVERY_EVIDENCE_JOURNAL_CLOSED');
    const safeEvent = {
      timestamp: new Date().toISOString(),
      ...event,
    };
    sequence += 1;
    const hash = digestRecord(sequence, previousHash, safeEvent);
    const record = {
      sequence,
      previousHash: previousHash || null,
      event: safeEvent,
      hash,
      hmacSha256: signDigest(hash, key),
    };
    await handle.writeFile(JSON.stringify(record) + '\n', 'utf8');
    await handle.sync();
    previousHash = hash;
    return { sequence, hash };
  }

  await append({ type: 'recovery_journal_created', ...initialEvent });
  return {
    append,
    async close() {
      if (closed) return;
      closed = true;
      await handle.sync();
      await handle.close();
    },
  };
}

async function verifyEvidenceJournal(filePath, env = process.env, expectedFinalHash = null) {
  const key = getEvidenceKey(env);
  const raw = await fs.promises.readFile(filePath, 'utf8');
  const lines = raw.split('\n').filter(Boolean);
  let expectedSequence = 1;
  let previousHash = '';
  for (const line of lines) {
    let record;
    try { record = JSON.parse(line); } catch { throw new Error('RECOVERY_EVIDENCE_RECORD_INVALID'); }
    if (record.sequence !== expectedSequence
        || (record.previousHash || '') !== previousHash
        || !record.event || typeof record.event !== 'object') {
      throw new Error('RECOVERY_EVIDENCE_CHAIN_INVALID');
    }
    const expectedHash = digestRecord(record.sequence, previousHash, record.event);
    const expectedHmac = signDigest(expectedHash, key);
    const supplied = Buffer.from(String(record.hmacSha256 || ''), 'hex');
    const expected = Buffer.from(expectedHmac, 'hex');
    if (record.hash !== expectedHash || supplied.length !== expected.length
        || !crypto.timingSafeEqual(supplied, expected)) {
      throw new Error('RECOVERY_EVIDENCE_AUTHENTICATION_FAILED');
    }
    previousHash = expectedHash;
    expectedSequence += 1;
  }
  if (!lines.length) throw new Error('RECOVERY_EVIDENCE_EMPTY');
  if (expectedFinalHash && String(expectedFinalHash).toLowerCase() !== previousHash) {
    throw new Error('RECOVERY_EVIDENCE_FINAL_HASH_ANCHOR_MISMATCH');
  }
  return { valid: true, eventCount: lines.length, finalHash: previousHash, anchored: Boolean(expectedFinalHash) };
}

module.exports = { createEvidenceJournal, verifyEvidenceJournal, canonicalize };
