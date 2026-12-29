'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { canonicalize } = require('./recoveryEvidenceJournal');

const TENANT_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const REQUIRED_APPROVAL_ROLES = new Set(['incident_commander', 'data_owner']);

function loadApproverPublicKeys(env = process.env) {
  let values;
  try { values = JSON.parse(String(env.HRMS_RECOVERY_APPROVER_PUBLIC_KEYS_JSON || '')); }
  catch { throw new Error('PRODUCTION_RECOVERY_APPROVER_KEYS_INVALID'); }
  if (!values || typeof values !== 'object' || Array.isArray(values)) {
    throw new Error('PRODUCTION_RECOVERY_APPROVER_PUBLIC_KEYS_UNAVAILABLE');
  }
  const keys = new Map();
  for (const [operatorId, pem] of Object.entries(values)) {
    if (!/^[A-Za-z0-9._@-]{3,128}$/.test(operatorId) || typeof pem !== 'string' || !pem.includes('PUBLIC KEY')) {
      throw new Error('PRODUCTION_RECOVERY_APPROVER_PUBLIC_KEYS_INVALID');
    }
    let publicKey;
    try { publicKey = crypto.createPublicKey(pem); }
    catch { throw new Error('PRODUCTION_RECOVERY_APPROVER_PUBLIC_KEYS_INVALID'); }
    if (publicKey.asymmetricKeyType !== 'ed25519') {
      throw new Error('PRODUCTION_RECOVERY_APPROVER_KEY_MUST_BE_ED25519');
    }
    keys.set(operatorId, publicKey);
  }
  return keys;
}

function approvalMessage(payload, operatorId, role, approvedAt) {
  return Buffer.from(canonicalize({ payload, operatorId, role, approvedAt }), 'utf8');
}

function safeVerify(publicKey, message, signature) {
  let bytes;
  try { bytes = Buffer.from(String(signature || ''), 'base64'); }
  catch { return false; }
  if (bytes.length !== 64) return false;
  return crypto.verify(null, message, publicKey, bytes);
}

function validateProductionRecoveryApproval(document, env = process.env, now = Date.now()) {
  if (!document || typeof document !== 'object' || !document.payload || !Array.isArray(document.approvals)) {
    throw new Error('PRODUCTION_RECOVERY_APPROVAL_DOCUMENT_INVALID');
  }
  const payload = document.payload;
  if (payload.version !== 1 || !TENANT_ID_PATTERN.test(String(payload.tenantId || ''))
      || !['hrms', 'gdrive', 'onedrive'].includes(payload.provider)
      || typeof payload.artifactId !== 'string' || !payload.artifactId.trim() || payload.artifactId.length > 2048
      || typeof payload.nonce !== 'string' || !/^[a-f0-9]{64}$/i.test(payload.nonce)
      || typeof payload.incidentId !== 'string' || !/^[A-Za-z0-9._/-]{3,100}$/.test(payload.incidentId)
      || typeof payload.reason !== 'string' || payload.reason.trim().length < 20
      || payload.reason.length > 2000
      || !payload.targets || !/^hrms_restore_[a-z0-9_]{3,48}$/.test(String(payload.targets.operationalDatabase || ''))
      || String(payload.targets.operationalDatabase || '').startsWith('hrms_restore_central_')
      || !/^hrms_restore_central_[a-z0-9_]{3,48}$/.test(String(payload.targets.centralDatabase || ''))
      || (payload.targets.filesBucket != null
        && !/^hrms_restore_files_[a-z0-9_-]{3,48}$/.test(String(payload.targets.filesBucket)))) {
    throw new Error('PRODUCTION_RECOVERY_APPROVAL_PAYLOAD_INVALID');
  }
  const issuedAt = Date.parse(payload.issuedAt);
  const expiresAt = Date.parse(payload.expiresAt);
  if (!Number.isFinite(issuedAt) || !Number.isFinite(expiresAt)
      || issuedAt > now + 60000 || expiresAt <= now
      || expiresAt <= issuedAt || expiresAt - issuedAt > 4 * 60 * 60 * 1000
      || now - issuedAt > 4 * 60 * 60 * 1000) {
    throw new Error('PRODUCTION_RECOVERY_APPROVAL_EXPIRED_OR_INVALID');
  }

  const keys = loadApproverPublicKeys(env);
  const operators = new Set();
  const roles = new Set();
  for (const approval of document.approvals) {
    const operatorId = String(approval?.operatorId || '');
    const role = String(approval?.role || '');
    const approvedAt = String(approval?.approvedAt || '');
    const publicKey = keys.get(operatorId);
    if (!publicKey || !REQUIRED_APPROVAL_ROLES.has(role) || operators.has(operatorId) || roles.has(role)) {
      throw new Error('PRODUCTION_RECOVERY_DUAL_APPROVAL_INVALID');
    }
    const approvedTime = Date.parse(approvedAt);
    if (!Number.isFinite(approvedTime) || approvedTime < issuedAt || approvedTime > now + 60000
        || approvedTime > expiresAt) {
      throw new Error('PRODUCTION_RECOVERY_APPROVAL_TIMESTAMP_INVALID');
    }
    if (!safeVerify(publicKey, approvalMessage(payload, operatorId, role, approvedAt), approval.signature)) {
      throw new Error('PRODUCTION_RECOVERY_APPROVAL_SIGNATURE_INVALID');
    }
    operators.add(operatorId);
    roles.add(role);
  }
  if (operators.size !== 2 || roles.size !== 2
      || !roles.has('incident_commander') || !roles.has('data_owner')) {
    throw new Error('PRODUCTION_RECOVERY_REQUIRES_TWO_DISTINCT_APPROVERS');
  }
  return {
    payload,
    approvedBy: [...operators],
    approvalRoles: [...roles],
    approvalDigest: crypto.createHash('sha256').update(canonicalize({
      payload,
      approvals: document.approvals.map(({ operatorId, role, approvedAt, signature }) => ({
        operatorId, role, approvedAt, signature,
      })).sort((a, b) => a.operatorId.localeCompare(b.operatorId)),
    })).digest('hex'),
  };
}

async function consumeProductionRecoveryApprovalNonce(payload, env = process.env) {
  const directory = String(env.HRMS_RECOVERY_APPROVAL_NONCE_DIR || '').trim();
  if (!directory || !path.isAbsolute(directory)) {
    throw new Error('PRODUCTION_RECOVERY_NONCE_STORE_UNAVAILABLE');
  }
  const stats = await fs.promises.lstat(directory).catch(() => null);
  if (!stats?.isDirectory() || stats.isSymbolicLink() || (stats.mode & 0o077) !== 0) {
    throw new Error('PRODUCTION_RECOVERY_NONCE_STORE_UNAVAILABLE');
  }
  const nonceDigest = crypto.createHash('sha256').update(payload.nonce).digest('hex');
  const markerPath = path.join(directory, nonceDigest + '.used');
  let handle;
  try {
    handle = await fs.promises.open(markerPath, 'wx', 0o600);
    await handle.writeFile(JSON.stringify({
      nonceDigest,
      incidentId: payload.incidentId,
      tenantId: payload.tenantId,
      consumedAt: new Date().toISOString(),
    }) + '\n', 'utf8');
    await handle.sync();
  } catch (error) {
    if (error.code === 'EEXIST') throw new Error('PRODUCTION_RECOVERY_APPROVAL_REPLAYED');
    throw error;
  } finally {
    if (handle) await handle.close();
  }
  return nonceDigest;
}

module.exports = {
  validateProductionRecoveryApproval,
  consumeProductionRecoveryApprovalNonce,
  approvalMessage,
};
