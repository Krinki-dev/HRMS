const svc  = require('./recruitment.service');
const { sendSuccess, sendError, ERROR_CODES } = require('../../shared/utils/response');
const { resolveCompanyId, resolveCentralTenantId } = require('../../shared/utils/tenantResolver');
const candidateVerification = require('./candidateVerification.service');
const hasIdentityVerificationModule = (req) => Array.isArray(req.tenant?.enabledModules)
  && (req.tenant.enabledModules.includes('recruitment') || req.tenant.enabledModules.includes('employees'));

const wrap = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (e) {
    if (e.message === 'NOT_FOUND')              return sendError(res, ERROR_CODES.NOT_FOUND, 'Not found.', 404);
    if (e.code === 'P2034') return sendError(res, ERROR_CODES.CONFLICT, 'This Recruitment record changed concurrently. Refresh and retry.', 409);
    if (e.message === 'CANNOT_EDIT')            return sendError(res, ERROR_CODES.VALIDATION, 'Cannot edit in current status.');
    if (e.message === 'REQUISITION_CREATOR_CANNOT_APPROVE') return sendError(res, ERROR_CODES.FORBIDDEN, 'The requisition creator cannot approve or reject their own request.', 403);
    if (e.message === 'REQUISITION_NOT_PENDING' || e.message === 'REQUISITION_STATE_CHANGED') return sendError(res, ERROR_CODES.CONFLICT, 'This requisition is no longer pending approval. Refresh and retry.', 409);
    if (e.message === 'INVALID_STAGE')          return sendError(res, ERROR_CODES.VALIDATION, 'Invalid pipeline stage.');
    if (['INVALID_STAGE_TRANSITION', 'CANDIDATE_TERMINAL', 'JOINED_REQUIRES_CONVERSION', 'CANDIDATE_STAGE_CHANGED', 'NO_STAGE_CHANGE'].includes(e.message)) return sendError(res, ERROR_CODES.CONFLICT, 'This candidate cannot move to the requested stage. Refresh and retry.', 409);
    if (e.message === 'REQUISITION_NOT_APPROVED') return sendError(res, ERROR_CODES.VALIDATION, 'Requisition must be approved before posting.');
    if (e.message === 'ALREADY_CONVERTED') return sendError(res, ERROR_CODES.VALIDATION, 'This candidate has already been converted to an employee.', 409);
    if (e.message === 'INVALID_CANDIDATE_JOB') return sendError(res, ERROR_CODES.VALIDATION, 'Candidate job does not belong to this tenant.', 400);
    if (e.message === 'INVALID_JOINING_DATE') return sendError(res, ERROR_CODES.VALIDATION, 'Joining date is invalid.', 400);
    if (e.message === 'JOB_NOT_FOUND_OR_NOT_IN_COMPANY') return sendError(res, ERROR_CODES.NOT_FOUND, 'The selected job is not available.', 404);
    if (e.message === 'ACTIVE_INVITE_NOT_FOUND') return sendError(res, ERROR_CODES.NOT_FOUND, 'No active candidate invitation was found.', 404);
    if (e.message === 'CANDIDATE_REJECTED' || e.message === 'OFFER_NOT_ACCEPTED' || e.message === 'REQUISITION_CLOSED') return sendError(res, ERROR_CODES.CONFLICT, 'Candidate is not eligible for conversion in the current state.', 409);
    if (e.message === 'REQUISITION_ORG_ASSIGNMENT_INVALID') return sendError(res, ERROR_CODES.VALIDATION, 'The requisition contains an invalid department, designation or branch.', 409);
    if (e.message === 'CANDIDATE_CONVERSION_RETRY_EXHAUSTED') return sendError(res, ERROR_CODES.CONFLICT, 'Another employee conversion is being processed. Refresh and retry.', 409);
    if (e.message === 'OFFER_ALREADY_DECIDED' || e.message === 'CANDIDATE_ALREADY_JOINED') return sendError(res, ERROR_CODES.CONFLICT, 'This offer or candidate has already moved to a final state.', 409);
    if (e.message === 'INTERVIEWER_NOT_ASSIGNED') return sendError(res, ERROR_CODES.FORBIDDEN, 'You are not assigned to this interview.', 403);
    if (e.message === 'CONVERSION_LINK_INVALID' || e.message === 'DOCUMENT_STORAGE_OWNERSHIP_INVALID' || e.message === 'DOCUMENT_ACCESS_AUDIT_FAILED') return sendError(res, ERROR_CODES.SERVER, 'Candidate onboarding data could not be safely accessed.', 500);
    if (e.message === 'CANDIDATE_SESSION_UNAVAILABLE' || e.message === 'CANDIDATE_SESSION_EXPIRED' || e.message === 'CANDIDATE_SESSION_NOT_FOUND') return sendError(res, ERROR_CODES.NOT_FOUND, 'This candidate verification link is invalid, expired or already used.', 410);
    if (e.message === 'CANDIDATE_CONSENT_REQUIRED' || e.message === 'INVALID_CANDIDATE_METHOD' || e.message === 'INVALID_CANDIDATE_CONSENT' || e.message === 'INVALID_CANDIDATE_SESSION') return sendError(res, ERROR_CODES.VALIDATION, 'Please review the consent and choose a valid verification method.', 400);
    console.error('[Recruitment]', e.message);
    sendError(res, ERROR_CODES.SERVER, 'Server error.', 500);
  }
};

module.exports = {

  dashboard: wrap(async (req, res) => {
    const tenantId = await resolveCompanyId(req);
    sendSuccess(res, await svc.dashboard(req.db, tenantId));
  }),

  listRequisitions: wrap(async (req, res) => {
    const { status, cursor, limit } = req.query;
    const tenantId = await resolveCompanyId(req);
    sendSuccess(res, await svc.listRequisitions(req.db, tenantId, { status, cursor, limit: limit ? parseInt(limit) : 20 }));
  }),
  getRequisition: wrap(async (req, res) => {
    const tenantId = await resolveCompanyId(req);
    sendSuccess(res, await svc.getRequisition(req.db, tenantId, req.params.id));
  }),
  createRequisition: wrap(async (req, res) => {
    if (!req.body.jobTitle) return sendError(res, ERROR_CODES.VALIDATION, 'Job title is required.');
    const tenantId = await resolveCompanyId(req);
    sendSuccess(res, await svc.createRequisition(req.db, tenantId, req.user.id, req.body), 'Requisition submitted for approval.', 201);
  }),
  updateRequisition: wrap(async (req, res) => {
    const tenantId = await resolveCompanyId(req);
    sendSuccess(res, await svc.updateRequisition(req.db, tenantId, req.params.id, req.body), 'Requisition updated.');
  }),
  approveRequisition: wrap(async (req, res) => {
    const tenantId = await resolveCompanyId(req);
    sendSuccess(res, await svc.approveRequisition(req.db, tenantId, req.params.id, req.user.id), 'Requisition approved.');
  }),
  rejectRequisition: wrap(async (req, res) => {
    const tenantId = await resolveCompanyId(req);
    sendSuccess(res, await svc.rejectRequisition(req.db, tenantId, req.params.id, req.user.id), 'Requisition rejected.');
  }),
  deleteRequisition: wrap(async (req, res) => {
    const tenantId = await resolveCompanyId(req);
    await svc.deleteRequisition(req.db, tenantId, req.params.id);
    sendSuccess(res, null, 'Requisition deleted.');
  }),

  listJobs: wrap(async (req, res) => {
    const tenantId = await resolveCompanyId(req);
    sendSuccess(res, await svc.listJobs(req.db, tenantId, { status: req.query.status }));
  }),
  getJob: wrap(async (req, res) => {
    const tenantId = await resolveCompanyId(req);
    sendSuccess(res, await svc.getJob(req.db, tenantId, req.params.id));
  }),
  postJob: wrap(async (req, res) => {
    if (!req.body.requisitionId) return sendError(res, ERROR_CODES.VALIDATION, 'Requisition ID required.');
    const tenantId = await resolveCompanyId(req);
    sendSuccess(res, await svc.postJob(req.db, tenantId, req.body), 'Job posted.', 201);
  }),
  closeJob: wrap(async (req, res) => {
    const tenantId = await resolveCompanyId(req);
    sendSuccess(res, await svc.closeJob(req.db, tenantId, req.params.id), 'Job closed.');
  }),

  listCandidates: wrap(async (req, res) => {
    const { jobId, stage, search, cursor, limit } = req.query;
    const tenantId = await resolveCompanyId(req);
    sendSuccess(res, await svc.listCandidates(req.db, tenantId, { jobId, stage, search, cursor, limit: limit ? parseInt(limit) : 30 }));
  }),
  getCandidate: wrap(async (req, res) => {
    const tenantId = await resolveCompanyId(req);
    sendSuccess(res, await svc.getCandidate(req.db, tenantId, req.params.id));
  }),
  listCandidateOnboardingDocuments: wrap(async (req, res) => {
    const tenantId = await resolveCompanyId(req);
    res.set('Cache-Control', 'no-store');
    res.set('Referrer-Policy', 'no-referrer');
    const documents = await svc.listCandidateOnboardingDocuments(req.db, tenantId, req.params.id, {
      userId: req.user.id,
      ip: req.ip,
    });
    sendSuccess(res, documents);
  }),
  createCandidateOnboardingInvite: wrap(async (req, res) => {
    const tenantId = await resolveCompanyId(req);
    res.set('Cache-Control', 'no-store');
    res.set('Referrer-Policy', 'no-referrer');
    const result = await svc.createCandidateOnboardingInvite(req.db, tenantId, req.params.id, req.user.id);
    sendSuccess(res, {
      ...result,
      candidatePortalPath: `/candidate-onboarding#token=${result.candidateToken}`,
    }, 'Candidate onboarding invitation created. Share the link securely with the candidate.', 201);
  }),
  revokeCandidateOnboardingInvite: wrap(async (req, res) => {
    const tenantId = await resolveCompanyId(req);
    const result = await svc.revokeCandidateOnboardingInvite(req.db, tenantId, req.params.id, req.user.id);
    sendSuccess(res, result, 'Candidate onboarding invitation revoked.');
  }),
  createCandidateVerificationLink: wrap(async (req, res) => {
    const companyId = resolveCompanyId(req);
    const centralTenantId = resolveCentralTenantId(req);
    const configuredFrontendUrl = process.env.FRONTEND_URL || process.env.APP_URL;
    let baseUrl;
    try {
      const parsedUrl = new URL(configuredFrontendUrl);
      if (process.env.NODE_ENV === 'production' && parsedUrl.protocol !== 'https:') throw new Error('HTTPS_REQUIRED');
      baseUrl = parsedUrl.origin;
    } catch {
      return sendError(res, ERROR_CODES.SERVER, 'A valid HTTPS frontend URL must be configured for candidate links.', 500);
    }
    res.set('Cache-Control', 'no-store');
    res.set('Referrer-Policy', 'no-referrer');
    const result = await candidateVerification.issueCandidateVerificationLink({
      db: req.db, companyId, centralTenantId, candidateId: req.params.id,
      issuedBy: req.user.id, baseUrl,
    });
    sendSuccess(res, result, 'Candidate verification link created. Share it directly with the candidate.', 201);
  }),
  revokeCandidateVerificationLink: wrap(async (req, res) => {
    const result = await candidateVerification.revokeCandidateVerificationLink({
      db: req.db, companyId: resolveCompanyId(req),
      centralTenantId: resolveCentralTenantId(req), candidateId: req.params.id,
    });
    sendSuccess(res, { revoked: result }, 'Active candidate verification link revoked.');
  }),
  getCandidateVerificationSession: async (req, res) => {
    try {
      if (!req.tenant?.id || !req.db || !hasIdentityVerificationModule(req)) return sendError(res, ERROR_CODES.NOT_FOUND, 'Candidate verification session not found.', 404);
      res.set('Cache-Control', 'no-store');
      res.set('Referrer-Policy', 'no-referrer');
      const token = req.get('x-candidate-session');
      const result = await candidateVerification.getCandidateVerificationSession({
        db: req.db, centralTenantId: req.tenant.id, token,
      });
      sendSuccess(res, result);
    } catch (e) {
      if (['CANDIDATE_SESSION_NOT_FOUND', 'CANDIDATE_SESSION_EXPIRED', 'CANDIDATE_SESSION_UNAVAILABLE'].includes(e.message)) {
        return sendError(res, ERROR_CODES.NOT_FOUND, 'This candidate verification link is invalid, expired or already used.', 410);
      }
      if (e.message === 'INVALID_CANDIDATE_SESSION') return sendError(res, ERROR_CODES.VALIDATION, 'Invalid candidate verification link.', 400);
      console.error('[CandidateVerification] Session lookup failed:', e.message);
      sendError(res, ERROR_CODES.SERVER, 'Unable to load candidate verification session.', 500);
    }
  },
  withdrawCandidateVerificationConsent: async (req, res) => {
    try {
      if (!req.tenant?.id || !hasIdentityVerificationModule(req)) return sendError(res, ERROR_CODES.NOT_FOUND, 'Candidate verification session not found.', 404);
      res.set('Cache-Control', 'no-store');
      res.set('Referrer-Policy', 'no-referrer');
      const result = await candidateVerification.withdrawCandidateVerificationConsent({
        centralTenantId: req.tenant.id,
        token: req.get('x-candidate-session'),
      });
      sendSuccess(res, result, 'Your Aadhaar consent withdrawal has been recorded.');
    } catch (e) {
      if (e.message === 'CANDIDATE_SESSION_UNAVAILABLE') return sendError(res, ERROR_CODES.NOT_FOUND, 'This consent cannot be withdrawn from this link.', 410);
      if (e.message === 'INVALID_CANDIDATE_SESSION') return sendError(res, ERROR_CODES.VALIDATION, 'Invalid candidate verification link.', 400);
      console.error('[CandidateVerification] Consent withdrawal failed:', e.message);
      sendError(res, ERROR_CODES.SERVER, 'Unable to record consent withdrawal. Please contact the employer.', 500);
    }
  },
  recordCandidateVerificationChoice: async (req, res) => {
    try {
      if (!req.tenant?.id || !hasIdentityVerificationModule(req)) return sendError(res, ERROR_CODES.NOT_FOUND, 'Candidate verification session not found.', 404);
      res.set('Cache-Control', 'no-store');
      res.set('Referrer-Policy', 'no-referrer');
      const result = await candidateVerification.recordCandidateVerificationChoice({
        centralTenantId: req.tenant.id,
        token: req.get('x-candidate-session'),
        selectedMethod: req.body?.selectedMethod,
        aadhaarConsentAccepted: req.body?.aadhaarConsentAccepted,
      });
      sendSuccess(res, result, 'Your preference has been recorded.');
    } catch (e) {
      if (e.message === 'CANDIDATE_SESSION_UNAVAILABLE') return sendError(res, ERROR_CODES.NOT_FOUND, 'This candidate verification link is invalid, expired or already used.', 410);
      if (['CANDIDATE_CONSENT_REQUIRED', 'INVALID_CANDIDATE_METHOD', 'INVALID_CANDIDATE_CONSENT', 'INVALID_CANDIDATE_SESSION'].includes(e.message)) return sendError(res, ERROR_CODES.VALIDATION, 'Please review the consent and choose a valid verification method.', 400);
      console.error('[CandidateVerification] Consent capture failed:', e.message);
      sendError(res, ERROR_CODES.SERVER, 'Unable to record your preference. Please contact the employer.', 500);
    }
  },
  addCandidate: wrap(async (req, res) => {
    if (!req.body.firstName || !req.body.jobId) return sendError(res, ERROR_CODES.VALIDATION, 'Name and job are required.');
    const tenantId = await resolveCompanyId(req);
    const result = await svc.addCandidate(req.db, tenantId, req.body);
    const msg = result.isDuplicate ? 'Candidate added (possible duplicate detected).' : 'Candidate added.';
    sendSuccess(res, result, msg, 201);
  }),
  updateCandidate: wrap(async (req, res) => {
    const tenantId = await resolveCompanyId(req);
    sendSuccess(res, await svc.updateCandidate(req.db, tenantId, req.params.id, req.body), 'Candidate updated.');
  }),
  moveStage: wrap(async (req, res) => {
    if (!req.body.toStage) return sendError(res, ERROR_CODES.VALIDATION, 'Target stage required.');
    const tenantId = await resolveCompanyId(req);
    sendSuccess(res, await svc.moveStage(req.db, tenantId, req.params.id, {
      toStage:   req.body.toStage,
      notes:     req.body.notes,
      changedBy: req.user.id,
    }), 'Stage updated.');
  }),
  convertToEmployee: wrap(async (req, res) => {
    const tenantId = await resolveCompanyId(req);
    sendSuccess(res, await svc.convertToEmployee(req.db, tenantId, req.params.id, { ...req.body, convertedBy: req.user.id }), 'Candidate converted to Employee Master and onboarding draft created.');
  }),
  deleteCandidate: wrap(async (req, res) => {
    const tenantId = await resolveCompanyId(req);
    await svc.deleteCandidate(req.db, tenantId, req.params.id);
    sendSuccess(res, null, 'Candidate removed.');
  }),

  listInterviews: wrap(async (req, res) => {
    const { candidateId, upcoming } = req.query;
    const tenantId = await resolveCompanyId(req);
    sendSuccess(res, await svc.listInterviews(req.db, tenantId, { candidateId, upcoming: upcoming === 'true' }));
  }),
  getInterview: wrap(async (req, res) => {
    const companyId = await resolveCompanyId(req);
    sendSuccess(res, await svc.getInterview(req.db, companyId, req.params.id));
  }),
  scheduleInterview: wrap(async (req, res) => {
    if (!req.body.candidateId || !req.body.scheduledAt) return sendError(res, ERROR_CODES.VALIDATION, 'Candidate and schedule required.');
    const tenantId = await resolveCompanyId(req);
    sendSuccess(res, await svc.scheduleInterview(req.db, tenantId, req.body), 'Interview scheduled.', 201);
  }),
  updateInterview: wrap(async (req, res) => {
    const companyId = await resolveCompanyId(req);
    sendSuccess(res, await svc.updateInterview(req.db, companyId, req.params.id, req.body), 'Interview updated.');
  }),
  cancelInterview: wrap(async (req, res) => {
    const companyId = await resolveCompanyId(req);
    sendSuccess(res, await svc.cancelInterview(req.db, companyId, req.params.id), 'Interview cancelled.');
  }),
  submitFeedback: wrap(async (req, res) => {
    if (!req.user.id) return sendError(res, ERROR_CODES.UNAUTHORIZED, 'Not authenticated.', 401);
    const companyId = await resolveCompanyId(req);
    sendSuccess(res, await svc.submitFeedback(req.db, companyId, req.params.id, req.user.id, req.body), 'Feedback submitted.');
  }),

  createOffer: wrap(async (req, res) => {
    if (!req.body.candidateId) return sendError(res, ERROR_CODES.VALIDATION, 'Candidate ID required.');
    const tenantId = await resolveCompanyId(req);
    sendSuccess(res, await svc.createOffer(req.db, tenantId, { ...req.body, createdBy: req.user.id }), 'Offer created.', 201);
  }),
  acceptOffer: wrap(async (req, res) => {
    const companyId = await resolveCompanyId(req);
    sendSuccess(res, await svc.acceptOffer(req.db, companyId, req.params.id), 'Offer accepted.');
  }),
  declineOffer: wrap(async (req, res) => {
    const companyId = await resolveCompanyId(req);
    sendSuccess(res, await svc.declineOffer(req.db, companyId, req.params.id), 'Offer declined.');
  }),
};

