'use strict';

const { sendSuccess, sendError, ERROR_CODES } = require('../../shared/utils/response');
const service = require('./candidate-onboarding.service');

function getToken(req) {
  const match = String(req.headers.authorization || '').match(/^Candidate\s+([A-Za-z0-9_-]{40,100})$/);
  return match ? match[1] : null;
}

function mapError(res, error) {
  const messages = {
    INVALID_INVITE: [ERROR_CODES.UNAUTHORIZED, 401, 'A valid candidate invitation token is required.'],
    INVITE_NOT_FOUND_OR_EXPIRED: [ERROR_CODES.NOT_FOUND, 404, 'This onboarding link is invalid, expired, or revoked.'],
    INVALID_ONBOARDING_METHOD: [ERROR_CODES.VALIDATION, 400, 'Choose a supported onboarding method.'],
    CONSENT_REQUIRED: [ERROR_CODES.VALIDATION, 400, 'Explicit consent is required before upload.'],
    ZIP_UPLOAD_NOT_SELECTED: [ERROR_CODES.CONFLICT, 409, 'Select ZIP upload before continuing.'],
    ACTIVE_CONSENT_NOT_FOUND: [ERROR_CODES.NOT_FOUND, 404, 'No active upload consent was found.'],
    ACTIVE_ZIP_CONSENT_REQUIRED: [ERROR_CODES.FORBIDDEN, 403, 'Active ZIP upload consent is required.'],
    ZIP_SIZE_INVALID: [ERROR_CODES.VALIDATION, 400, 'ZIP must be non-empty and no larger than 10 MB.'],
    INVALID_ZIP_FILE: [ERROR_CODES.VALIDATION, 400, 'The uploaded file is not a valid ZIP archive.'],
    ZIP_FILE_COUNT_INVALID: [ERROR_CODES.VALIDATION, 400, 'ZIP must contain between 1 and 25 supported documents.'],
    ZIP_PATH_NOT_ALLOWED: [ERROR_CODES.VALIDATION, 400, 'ZIP contains an unsafe file path.'],
    ENCRYPTED_ZIP_NOT_ALLOWED: [ERROR_CODES.VALIDATION, 400, 'Password-protected ZIP archives are not accepted.'],
    ZIP_SYMLINK_NOT_ALLOWED: [ERROR_CODES.VALIDATION, 400, 'ZIP contains an unsupported symbolic link.'],
    ZIP_ENTRY_SIZE_INVALID: [ERROR_CODES.VALIDATION, 400, 'ZIP contains an oversized or highly-compressed entry.'],
    ZIP_TOTAL_SIZE_INVALID: [ERROR_CODES.VALIDATION, 400, 'Extracted ZIP contents exceed the 20 MB limit.'],
    INVITE_DOCUMENT_COUNT_LIMIT: [ERROR_CODES.VALIDATION, 400, 'Your candidate profile has reached its 50-document limit.'],
    INVITE_DOCUMENT_STORAGE_LIMIT: [ERROR_CODES.VALIDATION, 400, 'Your candidate profile has reached its 50 MB document storage limit.'],
    ZIP_ENTRY_CORRUPT: [ERROR_CODES.VALIDATION, 400, 'ZIP contains a corrupt document.'],
    ZIP_CONTAINS_UNSUPPORTED_FILE: [ERROR_CODES.VALIDATION, 400, 'Only genuine PDF, JPEG, and PNG documents are accepted.'],
    PRIVATE_STORAGE_NOT_READY: [ERROR_CODES.SERVER, 503, 'Private document storage is not ready.'],
    MALWARE_DETECTED: [ERROR_CODES.FORBIDDEN, 422, 'A document failed the malware scan and was rejected.'],
    MALWARE_SCANNER_NOT_CONFIGURED: [ERROR_CODES.SERVER, 503, 'Secure file scanning is temporarily unavailable.'],
    MALWARE_SCANNER_TIMEOUT: [ERROR_CODES.SERVER, 503, 'Secure file scanning timed out. Please retry later.'],
    MALWARE_SCANNER_INVALID_RESPONSE: [ERROR_CODES.SERVER, 503, 'Secure file scanning returned an invalid response.'],
    INVALID_SCAN_BUFFER: [ERROR_CODES.VALIDATION, 400, 'A document exceeded secure scan limits.'],
  };
  const mapped = messages[error.message];
  if (mapped) return sendError(res, mapped[0], mapped[2], mapped[1]);
  console.error('[CandidateOnboarding]', error.message);
  return sendError(res, ERROR_CODES.SERVER, 'Candidate onboarding request failed.', 500);
}

function requireToken(req, res) {
  const token = getToken(req);
  if (!token) {
    sendError(res, ERROR_CODES.UNAUTHORIZED, 'Candidate invitation token is missing or invalid.', 401);
    return null;
  }
  return token;
}

exports.getSession = async (req, res) => {
  try {
    const token = requireToken(req, res);
    if (!token) return;
    return sendSuccess(res, await service.getSession(req.db, token));
  } catch (error) { return mapError(res, error); }
};

exports.selectMethod = async (req, res) => {
  try {
    const token = requireToken(req, res);
    if (!token) return;
    return sendSuccess(res, await service.selectMethod(req.db, token, req.body?.method), 'Onboarding method saved.');
  } catch (error) { return mapError(res, error); }
};

exports.recordConsent = async (req, res) => {
  try {
    const token = requireToken(req, res);
    if (!token) return;
    const result = await service.recordZipConsent(req.db, token, req.body?.accepted, {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
    return sendSuccess(res, result, 'ZIP upload consent recorded.');
  } catch (error) { return mapError(res, error); }
};

exports.withdrawConsent = async (req, res) => {
  try {
    const token = requireToken(req, res);
    if (!token) return;
    return sendSuccess(res, await service.withdrawConsent(req.db, token), 'Upload consent withdrawn.');
  } catch (error) { return mapError(res, error); }
};

exports.uploadZip = async (req, res) => {
  try {
    const token = requireToken(req, res);
    if (!token) return;
    if (!req.file) return sendError(res, ERROR_CODES.VALIDATION, 'ZIP file is required.', 400);
    const result = await service.uploadZip(req.db, token, req.file.buffer, req.file.originalname, {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
    return sendSuccess(res, result, 'Documents uploaded securely.');
  } catch (error) { return mapError(res, error); }
};
