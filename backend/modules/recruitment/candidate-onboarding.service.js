'use strict';

const crypto = require('crypto');
const path = require('path');
const AdmZip = require('adm-zip');
const { scanBuffer } = require('../../shared/utils/clamavScanner');
const minio = require('../../shared/utils/minio');

const CONSENT_NOTICE_VERSION = 'candidate-onboarding-v1';
const MAX_ARCHIVE_BYTES = 10 * 1024 * 1024;
const MAX_FILE_BYTES = 8 * 1024 * 1024;
const MAX_TOTAL_BYTES = 20 * 1024 * 1024;
const MAX_FILES = 25;
const MAX_COMPRESSION_RATIO = 100;

function tokenHash(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

async function resolveInvite(db, token) {
  const value = String(token || '').trim();
  if (!/^[A-Za-z0-9_-]{40,100}$/.test(value)) throw new Error('INVALID_INVITE');
  const invite = await db.candidate_onboarding_invites.findFirst({
    where: {
      token_hash: tokenHash(value),
      revoked_at: null,
      expires_at: { gt: new Date() },
    },
    include: {
      candidate: {
        select: { id: true, company_id: true, first_name: true, last_name: true, email: true, deleted_at: true },
      },
    },
  });
  if (!invite || !invite.candidate || invite.candidate.deleted_at
      || invite.company_id !== invite.candidate.company_id) {
    throw new Error('INVITE_NOT_FOUND_OR_EXPIRED');
  }
  const company = await db.companies.findFirst({
    where: { id: invite.company_id, is_active: true, deleted_at: null },
    select: { id: true },
  });
  if (!company) throw new Error('INVITE_NOT_FOUND_OR_EXPIRED');

  const touched = await db.candidate_onboarding_invites.updateMany({
    where: {
      id: invite.id,
      company_id: invite.company_id,
      revoked_at: null,
      expires_at: { gt: new Date() },
    },
    data: { last_accessed_at: new Date() },
  });
  if (touched.count !== 1) throw new Error('INVITE_NOT_FOUND_OR_EXPIRED');
  return { invite, candidate: invite.candidate };
}

async function getSession(db, token) {
  const { invite, candidate } = await resolveInvite(db, token);
  const latestConsent = await db.candidate_onboarding_consents.findFirst({
    where: {
      invite_id: invite.id,
      company_id: invite.company_id,
      candidate_id: candidate.id,
    },
    orderBy: { consented_at: 'desc' },
    select: { method: true, notice_version: true, consented_at: true, withdrawn_at: true },
  });
  return {
    candidate: { firstName: candidate.first_name, lastName: candidate.last_name || '' },
    expiresAt: invite.expires_at,
    selectedMethod: invite.selected_method || null,
    consent: latestConsent ? {
      method: latestConsent.method,
      noticeVersion: latestConsent.notice_version,
      consentedAt: latestConsent.consented_at,
      withdrawn: !!latestConsent.withdrawn_at,
    } : null,
    methods: [
      { id: 'zip_upload', available: true, consentRequired: true },
      { id: 'web_automation', available: true, status: 'pending_configuration', consentRequired: false },
    ],
  };
}

async function selectMethod(db, token, method) {
  if (!['zip_upload', 'web_automation'].includes(method)) throw new Error('INVALID_ONBOARDING_METHOD');
  return db.$transaction(async tx => {
    const { invite } = await resolveInvite(tx, token);
    const locked = await tx.$queryRaw`
      SELECT id FROM candidate_onboarding_invites
      WHERE id = ${invite.id}
        AND company_id = ${invite.company_id}
        AND revoked_at IS NULL
        AND expires_at > NOW()
      FOR UPDATE
    `;
    if (!locked.length) throw new Error('INVITE_NOT_FOUND_OR_EXPIRED');
    const updated = await tx.candidate_onboarding_invites.updateMany({
      where: {
        id: invite.id,
        company_id: invite.company_id,
        revoked_at: null,
        expires_at: { gt: new Date() },
      },
      data: { selected_method: method, method_selected_at: new Date() },
    });
    if (updated.count !== 1) throw new Error('INVITE_NOT_FOUND_OR_EXPIRED');
    if (method === 'web_automation') {
      // No external website is opened and no data is collected until approved
      // sites, fields, and a separate specific consent notice are configured.
      return { selectedMethod: method, status: 'pending_configuration', automationStarted: false };
    }
    return { selectedMethod: method, status: 'consent_required', uploadEnabled: false };
  }, { isolationLevel: 'ReadCommitted' });
}

async function recordZipConsent(db, token, accepted, metadata = {}) {
  if (accepted !== true) throw new Error('CONSENT_REQUIRED');
  return db.$transaction(async tx => {
    const { invite, candidate } = await resolveInvite(tx, token);
    const locked = await tx.$queryRaw`
      SELECT id FROM candidate_onboarding_invites
      WHERE id = ${invite.id}
        AND company_id = ${invite.company_id}
        AND revoked_at IS NULL
        AND expires_at > NOW()
      FOR UPDATE
    `;
    if (!locked.length) throw new Error('INVITE_NOT_FOUND_OR_EXPIRED');
    if (invite.selected_method !== 'zip_upload') throw new Error('ZIP_UPLOAD_NOT_SELECTED');
    const consent = await tx.candidate_onboarding_consents.create({
      data: {
        company_id: invite.company_id,
        candidate_id: candidate.id,
        invite_id: invite.id,
        method: 'zip_upload',
        scope_summary: "Candidate-selected ZIP upload. Files are extracted, checked for allowed file types, malware-scanned, and stored in private company storage for HR onboarding review under the employer's applicable records-retention policy.",
        notice_version: CONSENT_NOTICE_VERSION,
        ip_address: metadata.ip || null,
        user_agent: metadata.userAgent ? String(metadata.userAgent).slice(0, 500) : null,
      },
    });
    return { consentRecorded: true, noticeVersion: consent.notice_version, uploadEnabled: true };
  }, { isolationLevel: 'ReadCommitted' });
}

async function withdrawConsent(db, token) {
  return db.$transaction(async tx => {
    const { invite, candidate } = await resolveInvite(tx, token);
    const locked = await tx.$queryRaw`
      SELECT id FROM candidate_onboarding_invites
      WHERE id = ${invite.id}
        AND company_id = ${invite.company_id}
        AND revoked_at IS NULL
        AND expires_at > NOW()
      FOR UPDATE
    `;
    if (!locked.length) throw new Error('INVITE_NOT_FOUND_OR_EXPIRED');
    const result = await tx.candidate_onboarding_consents.updateMany({
      where: { invite_id: invite.id, company_id: invite.company_id, candidate_id: candidate.id, method: 'zip_upload', withdrawn_at: null },
      data: { withdrawn_at: new Date() },
    });
    if (!result.count) throw new Error('ACTIVE_CONSENT_NOT_FOUND');
    return { consentWithdrawn: true, furtherUploadsDisabled: true };
  }, { isolationLevel: 'ReadCommitted' });
}

function detectAllowedDocument(buffer, extension) {
  if (extension === '.pdf' && buffer.subarray(0, 5).toString('ascii') === '%PDF-') return 'application/pdf';
  if (['.jpg', '.jpeg'].includes(extension)
      && buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (extension === '.png' && buffer.length >= 8 && buffer.subarray(0, 8).equals(png)) return 'image/png';
  return null;
}

function validateEntryPath(entryName) {
  const normalized = String(entryName || '').replace(/\\/g, '/');
  if (!normalized || normalized.includes('\0') || normalized.startsWith('/')
      || /^[a-zA-Z]:/.test(normalized)) return false;
  const parts = normalized.split('/');
  return !parts.some(part => part === '..' || part === '.' || part === '');
}

async function persistUploadedDocuments(db, invite, candidate, uploaded) {
  return db.$transaction(async tx => {
    // Serialize upload finalization against HR revocation and candidate consent withdrawal.
    const lockedInvite = await tx.$queryRaw`
      SELECT id
      FROM candidate_onboarding_invites
      WHERE id = ${invite.id}
        AND company_id = ${invite.company_id}
        AND revoked_at IS NULL
        AND expires_at > NOW()
        AND selected_method = 'zip_upload'
      FOR UPDATE
    `;
    if (!lockedInvite.length) throw new Error('ACTIVE_ZIP_CONSENT_REQUIRED');

    // Serialize quota checks across multiple invitations for the same candidate.
    const lockedCandidate = await tx.$queryRaw`
      SELECT id
      FROM candidates
      WHERE id = ${candidate.id}
        AND company_id = ${invite.company_id}
        AND deleted_at IS NULL
      FOR UPDATE
    `;
    if (!lockedCandidate.length) throw new Error('INVITE_NOT_FOUND_OR_EXPIRED');

    const lockedConsent = await tx.$queryRaw`
      SELECT id
      FROM candidate_onboarding_consents
      WHERE invite_id = ${invite.id}
        AND company_id = ${invite.company_id}
        AND candidate_id = ${candidate.id}
        AND method = 'zip_upload'
        AND withdrawn_at IS NULL
      ORDER BY consented_at DESC
      LIMIT 1
      FOR UPDATE
    `;
    if (!lockedConsent.length) throw new Error('ACTIVE_ZIP_CONSENT_REQUIRED');

    const existingDocuments = await tx.candidate_documents.findMany({
      where: { company_id: invite.company_id, candidate_id: candidate.id },
      select: { size_bytes: true },
    });
    const existingBytes = existingDocuments.reduce((sum, item) => sum + Number(item.size_bytes || 0), 0);
    const incomingBytes = uploaded.reduce((sum, item) => sum + Number(item.size_bytes || 0), 0);
    if (existingDocuments.length + uploaded.length > 50) throw new Error('INVITE_DOCUMENT_COUNT_LIMIT');
    if (existingBytes + incomingBytes > 50 * 1024 * 1024) throw new Error('INVITE_DOCUMENT_STORAGE_LIMIT');

    const created = [];
    for (const item of uploaded) {
      created.push(await tx.candidate_documents.create({ data: item }));
    }
    return created;
  });
}

async function uploadZip(db, token, buffer, originalName, metadata = {}) {
  const { invite, candidate } = await resolveInvite(db, token);
  if (invite.selected_method !== 'zip_upload') throw new Error('ZIP_UPLOAD_NOT_SELECTED');
  const consent = await db.candidate_onboarding_consents.findFirst({
    where: { invite_id: invite.id, company_id: invite.company_id, candidate_id: candidate.id, method: 'zip_upload', withdrawn_at: null },
    orderBy: { consented_at: 'desc' },
  });
  if (!consent) throw new Error('ACTIVE_ZIP_CONSENT_REQUIRED');
  if (!Buffer.isBuffer(buffer) || buffer.length < 4 || buffer.length > MAX_ARCHIVE_BYTES) {
    throw new Error('ZIP_SIZE_INVALID');
  }
  if (path.extname(String(originalName || '')).toLowerCase() !== '.zip'
      || buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
    throw new Error('INVALID_ZIP_FILE');
  }
  if (!minio.isStorageReady()) throw new Error('PRIVATE_STORAGE_NOT_READY');

  await scanBuffer(buffer);
  let archive;
  try { archive = new AdmZip(buffer); } catch { throw new Error('INVALID_ZIP_FILE'); }
  const entries = archive.getEntries().filter(entry => !entry.isDirectory);
  if (!entries.length || entries.length > MAX_FILES) throw new Error('ZIP_FILE_COUNT_INVALID');
  const existingDocuments = await db.candidate_documents.findMany({
    where: { company_id: invite.company_id, candidate_id: candidate.id },
    select: { size_bytes: true },
  });
  const existingBytes = existingDocuments.reduce((sum, item) => sum + Number(item.size_bytes || 0), 0);
  if (existingDocuments.length + entries.length > 50) throw new Error('INVITE_DOCUMENT_COUNT_LIMIT');
  if (existingBytes > 50 * 1024 * 1024) throw new Error('INVITE_DOCUMENT_STORAGE_LIMIT');

  let totalBytes = 0;
  const prepared = [];
  for (const entry of entries) {
    if (!validateEntryPath(entry.entryName)) throw new Error('ZIP_PATH_NOT_ALLOWED');
    if ((entry.header.flags || 0) & 0x1) throw new Error('ENCRYPTED_ZIP_NOT_ALLOWED');
    const unixMode = ((entry.header.attr || 0) >>> 16) & 0o170000;
    if (unixMode === 0o120000) throw new Error('ZIP_SYMLINK_NOT_ALLOWED');

    const declaredSize = Number(entry.header.size || 0);
    const compressedSize = Number(entry.header.compressedSize || 0);
    if (declaredSize <= 0 || declaredSize > MAX_FILE_BYTES || compressedSize <= 0
        || declaredSize / compressedSize > MAX_COMPRESSION_RATIO) {
      throw new Error('ZIP_ENTRY_SIZE_INVALID');
    }
    totalBytes += declaredSize;
    if (totalBytes > MAX_TOTAL_BYTES) throw new Error('ZIP_TOTAL_SIZE_INVALID');
    if (existingBytes + totalBytes > 50 * 1024 * 1024) throw new Error('INVITE_DOCUMENT_STORAGE_LIMIT');

    const data = entry.getData();
    if (!data || data.length !== declaredSize) throw new Error('ZIP_ENTRY_CORRUPT');
    const extension = path.extname(entry.entryName).toLowerCase();
    const mimeType = detectAllowedDocument(data, extension);
    if (!mimeType) throw new Error('ZIP_CONTAINS_UNSUPPORTED_FILE');
    await scanBuffer(data);

    const baseName = path.basename(entry.entryName).replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 160);
    prepared.push({ data, mimeType, baseName });
  }

  const uploaded = [];
  try {
    for (let index = 0; index < prepared.length; index++) {
      const item = prepared[index];
      const ext = path.extname(item.baseName).toLowerCase();
      const objectKey = await minio.uploadFile(
        invite.company_id,
        'candidate-documents',
        item.data,
        'document-' + (index + 1) + ext,
        item.mimeType,
      );
      uploaded.push({
        company_id: invite.company_id,
        candidate_id: candidate.id,
        invite_id: invite.id,
        original_name: item.baseName,
        object_key: objectKey,
        mime_type: item.mimeType,
        size_bytes: item.data.length,
      });
    }

    // Re-check invitation, candidate and consent under row locks after scanning/storage.
    // Quota enforcement is repeated under the candidate lock to prevent concurrent over-allocation.
    const created = await persistUploadedDocuments(db, invite, candidate, uploaded);
    return {
      uploadedCount: created.length,
      documents: created.map(row => ({ id: row.id, fileName: row.original_name, mimeType: row.mime_type, sizeBytes: row.size_bytes })),
    };
  } catch (error) {
    try { await minio.deleteFiles(uploaded.map(item => item.object_key)); } catch { /* preserve original failure */ }
    throw error;
  }
}

module.exports = {
  CONSENT_NOTICE_VERSION,
  resolveInvite,
  getSession,
  selectMethod,
  recordZipConsent,
  withdrawConsent,
  uploadZip,
  _test: { persistUploadedDocuments },
};
