'use strict';

const crypto = require('node:crypto');
const { canonicalize } = require('./recoveryEvidenceJournal');

const TENANT_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const REQUIRED_APPROVAL_ROLES = new Set(['incident_commander', 'data_owner']);

function loadApproverKeys(env = process.env) {
  let values;
  try { values = JSON.parse(String(env.HRMS_RECOVERY_APPROVER_KEYS_JSON || '')); }
  catch { throw new Error('PRODUCTION_RECOVERY_APPROVER_KEYS_INVALID'); }
  if (!values || typeof values !== 'object' || Array.isArray(values)) {
    throw new Error('PRODUCTION_RECOVERY_APPROVER_KEYS_UNAVAILABLE');
  }
  const keys = new Map();
  for (const [operatorId, secret] of Object.entries(values)) {
    if (!/^[A-Za-z0-9._@-]{3,128}$/.test(operatorId) || typeof secret !== 'string' || secret.length < 32) {
      throw new Error('PRODUCTION_RECOVERY_APPROVER_KEYS_INVALID');
    }
    keys.set(operatorId, secret);
  }
  return keys;
}

function approvalSignature(payload, operatorId, role, approvedAt, secret) {
  const message = canonicalize({ payload, operatorId, role, approvedAt });
  return crypto.createHmac('sha256', secret).update(message).digest('hex');
}

function safeEqualHex(left, right) {
  const a = Buffer.from(String(left || ''), 'hex');
  const b = Buffer.from(String(right || ''), 'hex');
  return a.length === 32 && b.length === 32 && crypto.timingSafeEqual(a, b);
}

function validateProductionRecoveryApproval(document, env = process.env, now = Date.now()) {
  if (!document || typeof document !== 'object' || !document.payload || !Array.isArray(document.approvals)) {
    throw new Error('PRODUCTION_RECOVERY_APPROVAL_DOCUMENT_INVALID');
  }
  const payload = document.payload;
  if (payload.version !== 1 || !TENANT_ID_PATTERN.test(String(payload.tenantId || ''))
      || !['hrms', 'gdrive', 'onedrive'].includes(payload.provider)
      || typeof payload.artifactId !== 'string' || !payload.artifactId.trim()
      || typeof payload.incidentId !== 'string' || !/^[A-Za-z0-9._/-]{3,100}$/.test(payload.incidentId)
      || typeof payload.reason !== 'string' || payload.reason.trim().length < 20
      || payload.reason.length > 2000
      || !payload.targets || !/^hrms_restore_[a-z0-9_]{3,48}$/.test(String(payload.targets.operationalDatabase || ''))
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

  const keys = loadApproverKeys(env);
  const operators = new Set();
  const roles = new Set();
  for (const approval of document.approvals) {
    const operatorId = String(approval?.operatorId || '');
    const role = String(approval?.role || '');
    const approvedAt = String(approval?.approvedAt || '');
    const secret = keys.get(operatorId);
    if (!secret || !REQUIRED_APPROVAL_ROLES.has(role) || operators.has(operatorId) || roles.has(role)) {
      throw new Error('PRODUCTION_RECOVERY_DUAL_APPROVAL_INVALID');
    }
    const approvedTime = Date.parse(approvedAt);
    if (!Number.isFinite(approvedTime) || approvedTime < issuedAt || approvedTime > now + 60000
        || approvedTime > expiresAt) {
      throw new Error('PRODUCTION_RECOVERY_APPROVAL_TIMESTAMP_INVALID');
    }
    const expected = approvalSignature(payload, operatorId, role, approvedAt, secret);
    if (!safeEqualHex(approval.signature, expected)) {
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

module.exports = { validateProductionRecoveryApproval, approvalSignature };
