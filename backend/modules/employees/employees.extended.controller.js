const {
  draftService,
  addressService,
  educationService,
  familyService,
  prevEmploymentService,
  checkAadhaar,
} = require('./employees.extended.service');
const { sendSuccess, sendError, ERROR_CODES } = require('../../shared/utils/response');

function sendExtendedError(res, error, fallback) {
  if (error?.message === 'NOT_FOUND') {
    return sendError(res, ERROR_CODES.NOT_FOUND, 'Employee not found for this company.', 404);
  }
  return sendError(res, ERROR_CODES.SERVER, error?.message || fallback, 500);
}

exports.checkDuplicate = async (req, res) => {
  try {
    const { aadhaarNumber } = req.body;
    if (!aadhaarNumber || !String(aadhaarNumber).trim())
      return sendError(res, ERROR_CODES.VALIDATION, 'aadhaarNumber is required in request body', 400);

    const clean = String(aadhaarNumber).replace(/\s/g, '');
    if (clean.length !== 12)
      return sendError(res, ERROR_CODES.VALIDATION, 'Aadhaar must be exactly 12 digits', 400);

    const result = await draftService.checkDuplicate(req.db, req.user.companyId, clean);
    return sendSuccess(res, result);
  } catch (e) {
    console.error('[checkDuplicate] ERROR:', e.message);
    return sendExtendedError(res, e, 'Duplicate check failed');
  }
};

exports.listDrafts = async (req, res) => {
  try {
    const rows = await draftService.listDrafts(req.db, req.user.companyId, req.user.id);
    return sendSuccess(res, rows);
  } catch (e) {
    console.error('[listDrafts] ERROR:', e.message);
    return sendExtendedError(res, e, 'Failed to list drafts');
  }
};

exports.createDraft = async (req, res) => {
  try {
    const { aadhaarNumber } = req.body;
    if (!aadhaarNumber || !String(aadhaarNumber).trim())
      return sendError(res, ERROR_CODES.VALIDATION, 'aadhaarNumber is required', 400);

    const clean  = String(aadhaarNumber).replace(/\s/g, '');
    const result = await draftService.createDraft(req.db, req.user.companyId, req.user.id, clean);
    return sendSuccess(res, result, 'Draft created');
  } catch (e) {
    console.error('[createDraft] ERROR:', e.message);
    return sendExtendedError(res, e, 'Failed to create draft');
  }
};

exports.getDraft = async (req, res) => {
  try {
    const draft = await draftService.getDraft(req.db, req.user.companyId, req.params.draftId);
    if (!draft) return sendError(res, ERROR_CODES.NOT_FOUND, 'Draft not found', 404);
    return sendSuccess(res, draft);
  } catch (e) {
    console.error('[getDraft] ERROR:', e.message);
    return sendExtendedError(res, e, 'Failed to get draft');
  }
};

exports.saveDraftStep = async (req, res) => {
  try {
    const step = parseInt(req.params.step, 10);
    if (!step || step < 1 || step > 8)
      return sendError(res, ERROR_CODES.VALIDATION, 'Step must be a number between 1 and 8', 400);
    if (req.body.data === undefined)
      return sendError(res, ERROR_CODES.VALIDATION, 'data field is required in request body', 400);

    const result = await draftService.saveStep(
      req.db,
      req.user.companyId,
      req.params.draftId,
      step,
      req.body.data,
      req.body.employeeId || null,
    );
    return sendSuccess(res, result, `Step ${step} saved`);
  } catch (e) {
    console.error('[saveDraftStep] ERROR:', e.message);
    return sendExtendedError(res, e, 'Failed to save step');
  }
};

exports.completeDraft = async (req, res) => {
  try {
    const result = await draftService.completeDraft(req.db, req.user.companyId, req.params.draftId);
    return sendSuccess(res, result, 'Onboarding complete');
  } catch (e) {
    console.error('[completeDraft] ERROR:', e.message);
    return sendExtendedError(res, e, 'Failed to complete draft');
  }
};

exports.checkAadhaar = async (req, res) => {
  try {
    const { aadhaarNumber, aadhaarHash } = req.body || {};

    if ((!aadhaarNumber || !String(aadhaarNumber).trim()) && !aadhaarHash) {
      return sendError(
        res,
        ERROR_CODES.VALIDATION,
        'Either aadhaarNumber or aadhaarHash is required',
        400
      );
    }

    const centralTenantId = req.user.centralTenantId;
    if (!centralTenantId) {
      return sendError(res, ERROR_CODES.UNAUTHORIZED, 'Central tenant context is required for Aadhaar/KYC checks.', 401);
    }

    const result = await checkAadhaar(
      req.db,
      req.user.companyId,
      req.user.id,
      centralTenantId,
      { aadhaarNumber, aadhaarHash }
    );

    return sendSuccess(res, result);
  } catch (e) {
    console.error('[checkAadhaar] ERROR:', e.message);
    return sendError(
      res,
      ERROR_CODES.SERVER,
      e.message || 'Aadhaar/KYC check failed',
      500
    );
  }
};

exports.getAddresses = async (req, res) => {
  try {
    return sendSuccess(res, await addressService.getAll(req.db, req.user.companyId, req.params.id));
  } catch (e) {
    console.error('[getAddresses] ERROR:', e.message);
    return sendExtendedError(res, e, 'Failed to get addresses');
  }
};

exports.upsertAddress = async (req, res) => {
  try {
    const { type } = req.params;
    if (!['local', 'permanent'].includes(type))
      return sendError(res, ERROR_CODES.VALIDATION, 'Address type must be local or permanent', 400);
    return sendSuccess(res, await addressService.upsert(req.db, req.user.companyId, req.params.id, type, req.body), 'Address saved');
  } catch (e) {
    console.error('[upsertAddress] ERROR:', e.message);
    return sendExtendedError(res, e, 'Failed to save address');
  }
};

exports.copyLocalAddress = async (req, res) => {
  try {
    return sendSuccess(res, await addressService.copyLocalToPermanent(req.db, req.user.companyId, req.params.id), 'Copied');
  } catch (e) {
    console.error('[copyLocalAddress] ERROR:', e.message);
    return sendExtendedError(res, e, 'Failed to copy address');
  }
};

exports.listEducation = async (req, res) => {
  try {
    return sendSuccess(res, await educationService.list(req.db, req.user.companyId, req.params.id));
  } catch (e) {
    console.error('[listEducation] ERROR:', e.message);
    return sendExtendedError(res, e, 'Failed to list education');
  }
};

exports.createEducation = async (req, res) => {
  try {
    if (!req.body.eduLevel)
      return sendError(res, ERROR_CODES.VALIDATION, 'eduLevel is required', 400);
    return sendSuccess(res, await educationService.create(req.db, req.user.companyId, req.params.id, req.body), 'Education added');
  } catch (e) {
    console.error('[createEducation] ERROR:', e.message);
    return sendExtendedError(res, e, 'Failed to add education');
  }
};

exports.updateEducation = async (req, res) => {
  try {
    return sendSuccess(res, await educationService.update(req.db, req.user.companyId, req.params.id, req.params.eid, req.body), 'Updated');
  } catch (e) {
    console.error('[updateEducation] ERROR:', e.message);
    return sendExtendedError(res, e, 'Failed to update education');
  }
};

exports.deleteEducation = async (req, res) => {
  try {
    return sendSuccess(res, await educationService.remove(req.db, req.user.companyId, req.params.id, req.params.eid), 'Deleted');
  } catch (e) {
    console.error('[deleteEducation] ERROR:', e.message);
    return sendExtendedError(res, e, 'Failed to delete education');
  }
};

exports.bulkReplaceEducation = async (req, res) => {
  try {
    const { rows } = req.body;
    if (!Array.isArray(rows))
      return sendError(res, ERROR_CODES.VALIDATION, 'rows must be an array', 400);
    return sendSuccess(res, await educationService.bulkReplace(req.db, req.user.companyId, req.params.id, rows), `${rows.length} rows saved`);
  } catch (e) {
    console.error('[bulkReplaceEducation] ERROR:', e.message);
    return sendExtendedError(res, e, 'Failed to save education');
  }
};

exports.listFamily = async (req, res) => {
  try {
    return sendSuccess(res, await familyService.list(req.db, req.user.companyId, req.params.id));
  } catch (e) {
    console.error('[listFamily] ERROR:', e.message);
    return sendExtendedError(res, e, 'Failed to list family');
  }
};

exports.createFamilyMember = async (req, res) => {
  try {
    if (!req.body.name || !req.body.relationship)
      return sendError(res, ERROR_CODES.VALIDATION, 'name and relationship are required', 400);
    return sendSuccess(res, await familyService.create(req.db, req.user.companyId, req.params.id, req.body), 'Member added');
  } catch (e) {
    console.error('[createFamilyMember] ERROR:', e.message);
    return sendExtendedError(res, e, 'Failed to add family member');
  }
};

exports.updateFamilyMember = async (req, res) => {
  try {
    return sendSuccess(res, await familyService.update(req.db, req.user.companyId, req.params.id, req.params.mid, req.body), 'Updated');
  } catch (e) {
    console.error('[updateFamilyMember] ERROR:', e.message);
    return sendExtendedError(res, e, 'Failed to update member');
  }
};

exports.deleteFamilyMember = async (req, res) => {
  try {
    return sendSuccess(res, await familyService.remove(req.db, req.user.companyId, req.params.id, req.params.mid), 'Removed');
  } catch (e) {
    console.error('[deleteFamilyMember] ERROR:', e.message);
    return sendExtendedError(res, e, 'Failed to remove member');
  }
};

exports.bulkReplaceFamily = async (req, res) => {
  try {
    const { rows } = req.body;
    if (!Array.isArray(rows))
      return sendError(res, ERROR_CODES.VALIDATION, 'rows must be an array', 400);
    return sendSuccess(res, await familyService.bulkReplace(req.db, req.user.companyId, req.params.id, rows), `${rows.length} members saved`);
  } catch (e) {
    console.error('[bulkReplaceFamily] ERROR:', e.message);
    return sendExtendedError(res, e, 'Failed to save family');
  }
};

exports.checkNomineeTotal = async (req, res) => {
  try {
    return sendSuccess(res, await familyService.validateNomineeTotal(req.db, req.user.companyId, req.params.id));
  } catch (e) {
    console.error('[checkNomineeTotal] ERROR:', e.message);
    return sendExtendedError(res, e, 'Failed to check nominees');
  }
};

exports.listPrevEmployment = async (req, res) => {
  try {
    return sendSuccess(res, await prevEmploymentService.list(req.db, req.user.companyId, req.params.id));
  } catch (e) {
    console.error('[listPrevEmployment] ERROR:', e.message);
    return sendExtendedError(res, e, 'Failed to list employment');
  }
};

exports.createPrevEmployment = async (req, res) => {
  try {
    return sendSuccess(res, await prevEmploymentService.create(req.db, req.user.companyId, req.params.id, req.body), 'Added');
  } catch (e) {
    console.error('[createPrevEmployment] ERROR:', e.message);
    return sendExtendedError(res, e, 'Failed to add employment');
  }
};

exports.updatePrevEmployment = async (req, res) => {
  try {
    return sendSuccess(res, await prevEmploymentService.update(req.db, req.user.companyId, req.params.id, req.params.pid, req.body), 'Updated');
  } catch (e) {
    console.error('[updatePrevEmployment] ERROR:', e.message);
    return sendExtendedError(res, e, 'Failed to update employment');
  }
};

exports.deletePrevEmployment = async (req, res) => {
  try {
    return sendSuccess(res, await prevEmploymentService.remove(req.db, req.user.companyId, req.params.id, req.params.pid), 'Removed');
  } catch (e) {
    console.error('[deletePrevEmployment] ERROR:', e.message);
    return sendExtendedError(res, e, 'Failed to remove employment');
  }
};

exports.bulkReplacePrevEmployment = async (req, res) => {
  try {
    const { rows } = req.body;
    if (!Array.isArray(rows))
      return sendError(res, ERROR_CODES.VALIDATION, 'rows must be an array', 400);
    return sendSuccess(res, await prevEmploymentService.bulkReplace(req.db, req.user.companyId, req.params.id, rows), `${rows.length} records saved`);
  } catch (e) {
    console.error('[bulkReplacePrevEmployment] ERROR:', e.message);
    return sendExtendedError(res, e, 'Failed to save employment');
  }
};

