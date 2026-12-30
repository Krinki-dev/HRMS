'use strict';

const crypto = require('crypto');
const { centralPrisma } = require('../../shared/utils/centralPrisma');
const { withTenantRLS } = require('../../shared/utils/rlsContext');

const CONSENT_VERSION = 'aadhaar-candidate-consent-v1';
const CONSENT_PURPOSE = 'pre_employment_identity_verification';
const EMPLOYEE_CONSENT_PURPOSE = 'employee_identity_verification';
const SESSION_TTL_HOURS = 48;
const UIDAI_PORTAL_URL = 'https://myaadhaar.uidai.gov.in/en_IN';
const METHODS = new Set(['uidai_portal_download', 'existing_zip', 'alternative_id']);

function hashCandidateToken(token) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{40,60}$/.test(token)) {
    throw new Error('INVALID_CANDIDATE_SESSION');
  }
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

function validateCandidateChoice({ selectedMethod, aadhaarConsentAccepted }) {
  if (!METHODS.has(selectedMethod)) throw new Error('INVALID_CANDIDATE_METHOD');
  if (selectedMethod === 'alternative_id') {
    if (aadhaarConsentAccepted !== false) throw new Error('INVALID_CANDIDATE_CONSENT');
    return { status: 'alternative_requested', accepted: false, consentVersion: null };
  }
  if (aadhaarConsentAccepted !== true) throw new Error('CANDIDATE_CONSENT_REQUIRED');
  return { status: 'consented', accepted: true, consentVersion: CONSENT_VERSION };
}

async function issueCandidateVerificationLink({
  db, companyId, centralTenantId, candidateId, issuedBy, baseUrl,
}) {
  if (!centralTenantId || !companyId || !issuedBy) throw new Error('TENANT_REQUIRED');
  const actor = await db.users.findFirst({
    where: { id: issuedBy, company_id: companyId, is_active: true, deleted_at: null },
    select: { id: true },
  });
  if (!actor) throw new Error('ACTOR_NOT_AUTHORIZED');
  const candidate = await db.candidates.findFirst({
    where: { id: candidateId, company_id: companyId, deleted_at: null },
    select: { id: true, first_name: true, last_name: true },
  });
  if (!candidate) throw new Error('NOT_FOUND');

  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = crypto.createHash('sha256').update(token, 'utf8').digest('hex');
  const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 60 * 60 * 1000);

  const created = await withTenantRLS(centralPrisma, centralTenantId, async (tx) => {
    // Serialize link rotation for this exact tenant/company/candidate tuple.
    await tx.$queryRaw`
      SELECT pg_advisory_xact_lock(hashtextextended(
        'candidate-verification:' || ${centralTenantId} || ':' || ${companyId} || ':' || ${candidateId}, 0
      ))::text AS lock_acquired
    `;
    await tx.$executeRaw`
      UPDATE candidate_verification_sessions
      SET status = 'revoked', revoked_at = NOW(), updated_at = NOW()
      WHERE tenant_id = ${centralTenantId}::uuid
        AND company_id = ${companyId}::uuid
        AND candidate_id = ${candidateId}::uuid
        AND status IN ('issued', 'alternative_requested')
        AND expires_at > NOW()
        AND revoked_at IS NULL
    `;
    const rows = await tx.$queryRaw`
      INSERT INTO candidate_verification_sessions (
        tenant_id, company_id, candidate_id, token_hash, status,
        purpose, created_by, expires_at
      ) VALUES (
        ${centralTenantId}::uuid, ${companyId}::uuid, ${candidateId}::uuid,
        ${tokenHash}, 'issued', ${CONSENT_PURPOSE}, ${issuedBy || null}::uuid,
        ${expiresAt}
      )
      RETURNING id, expires_at
    `;
    return rows[0];
  });

  // The raw token is returned exactly once; only its SHA-256 digest is stored.
  return {
    sessionId: created.id,
    candidateName: [candidate.first_name, candidate.last_name].filter(Boolean).join(' '),
    linkUrl: `${baseUrl.replace(/\/$/, '')}/candidate-verification#${token}`,
    expiresAt: created.expires_at,
  };
}

async function issueEmployeeVerificationLink({
  db, companyId, centralTenantId, employeeId, issuedBy, baseUrl,
}) {
  if (!centralTenantId || !companyId || !issuedBy) throw new Error('TENANT_REQUIRED');
  const actor = await db.users.findFirst({
    where: { id: issuedBy, company_id: companyId, is_active: true, deleted_at: null },
    select: { id: true },
  });
  if (!actor) throw new Error('ACTOR_NOT_AUTHORIZED');
  const employee = await db.employees.findFirst({
    where: { id: employeeId, company_id: companyId, deleted_at: null },
    select: { id: true, first_name: true, last_name: true },
  });
  if (!employee) throw new Error('NOT_FOUND');

  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = crypto.createHash('sha256').update(token, 'utf8').digest('hex');
  const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 60 * 60 * 1000);

  const created = await withTenantRLS(centralPrisma, centralTenantId, async (tx) => {
    // Serialize link rotation for this exact tenant/company/employee tuple.
    await tx.$queryRaw`
      SELECT pg_advisory_xact_lock(hashtextextended(
        'employee-verification:' || ${centralTenantId} || ':' || ${companyId} || ':' || ${employeeId}, 0
      ))::text AS lock_acquired
    `;
    await tx.$executeRaw`
      UPDATE candidate_verification_sessions
      SET status = 'revoked', revoked_at = NOW(), updated_at = NOW()
      WHERE tenant_id = ${centralTenantId}::uuid
        AND company_id = ${companyId}::uuid
        AND employee_id = ${employeeId}::uuid
        AND subject_type = 'employee'
        AND status IN ('issued', 'alternative_requested')
        AND expires_at > NOW()
        AND revoked_at IS NULL
    `;
    const rows = await tx.$queryRaw`
      INSERT INTO candidate_verification_sessions (
        tenant_id, company_id, candidate_id, employee_id, subject_type,
        token_hash, status, purpose, created_by, expires_at
      ) VALUES (
        ${centralTenantId}::uuid, ${companyId}::uuid, NULL,
        ${employeeId}::uuid, 'employee', ${tokenHash}, 'issued',
        ${EMPLOYEE_CONSENT_PURPOSE}, ${issuedBy || null}::uuid, ${expiresAt}
      )
      RETURNING id, expires_at
    `;
    return rows[0];
  });

  return {
    sessionId: created.id,
    candidateName: [employee.first_name, employee.last_name].filter(Boolean).join(' '),
    linkUrl: `${baseUrl.replace(/\/$/, '')}/candidate-verification#${token}`,
    expiresAt: created.expires_at,
  };
}

async function getCandidateVerificationSession({ db, centralTenantId, token }) {
  if (!centralTenantId || !db) throw new Error('TENANT_REQUIRED');
  const tokenHash = hashCandidateToken(token);
  const rows = await withTenantRLS(centralPrisma, centralTenantId, (tx) => tx.$queryRaw`
    SELECT id, company_id, candidate_id, employee_id, subject_type, status, purpose, consent_version,
           consent_accepted, selected_method, expires_at, revoked_at, consent_withdrawn_at
    FROM candidate_verification_sessions
    WHERE tenant_id = ${centralTenantId}::uuid AND token_hash = ${tokenHash}
    LIMIT 1
  `);
  const session = rows[0];
  if (!session || session.revoked_at || session.status === 'revoked') throw new Error('CANDIDATE_SESSION_NOT_FOUND');
  if (session.status === 'expired') throw new Error('CANDIDATE_SESSION_EXPIRED');
  if (new Date(session.expires_at).getTime() <= Date.now()) {
    if (session.status !== 'consent_withdrawn') {
      await withTenantRLS(centralPrisma, centralTenantId, (tx) => tx.$executeRaw`
        UPDATE candidate_verification_sessions SET status = 'expired', updated_at = NOW()
        WHERE tenant_id = ${centralTenantId}::uuid AND id = ${session.id}::uuid
          AND status NOT IN ('revoked', 'expired', 'consent_withdrawn')
          AND expires_at <= NOW()
      `);
    }
    throw new Error('CANDIDATE_SESSION_EXPIRED');
  }

  const person = session.subject_type === 'employee'
    ? await db.employees.findFirst({
        where: { id: session.employee_id, company_id: session.company_id, deleted_at: null },
        select: { first_name: true, last_name: true },
      })
    : await db.candidates.findFirst({
        where: { id: session.candidate_id, company_id: session.company_id, deleted_at: null },
        select: {
          first_name: true, last_name: true,
          job: { select: { requisition: { select: { job_title: true } } } },
        },
      });
  if (!person) throw new Error('CANDIDATE_SESSION_NOT_FOUND');

  const company = await db.companies.findFirst({
    where: { id: session.company_id, is_active: true, deleted_at: null },
    select: { name: true, legal_name: true, email: true },
  });
  if (!company) throw new Error('CANDIDATE_SESSION_NOT_FOUND');

  return {
    candidateName: [person.first_name, person.last_name].filter(Boolean).join(' '),
    subjectType: session.subject_type || 'candidate',
    jobTitle: person.job?.requisition?.job_title || null,
    employerName: company?.legal_name || company?.name || 'Your prospective employer',
    employerContact: company?.email || null,
    purpose: session.purpose || (session.subject_type === 'employee' ? EMPLOYEE_CONSENT_PURPOSE : CONSENT_PURPOSE),
    consentVersion: session.consent_version || CONSENT_VERSION,
    status: session.status,
    selectedMethod: session.selected_method,
    consentAccepted: session.consent_accepted,
    consentWithdrawnAt: session.consent_withdrawn_at,
    expiresAt: session.expires_at,
    uidaiPortalUrl: UIDAI_PORTAL_URL,
  };
}

async function recordCandidateVerificationChoice({
  centralTenantId, token, selectedMethod, aadhaarConsentAccepted,
}) {
  if (!centralTenantId) throw new Error('TENANT_REQUIRED');
  const choice = validateCandidateChoice({ selectedMethod, aadhaarConsentAccepted });
  const tokenHash = hashCandidateToken(token);

  return withTenantRLS(centralPrisma, centralTenantId, async (tx) => {
    const rows = await tx.$queryRaw`
      UPDATE candidate_verification_sessions
      SET status = ${choice.status},
          consent_version = ${choice.consentVersion},
          consent_accepted = ${choice.accepted},
          consent_accepted_at = CASE WHEN ${choice.accepted} THEN NOW() ELSE NULL END,
          selected_method = ${selectedMethod},
          updated_at = NOW()
      WHERE tenant_id = ${centralTenantId}::uuid
        AND token_hash = ${tokenHash}
        AND status = 'issued'
        AND expires_at > NOW()
        AND revoked_at IS NULL
      RETURNING id, candidate_id, employee_id, subject_type, purpose, status, expires_at
    `;
    const session = rows[0];
    if (!session) throw new Error('CANDIDATE_SESSION_UNAVAILABLE');

    await tx.$executeRaw`
      INSERT INTO candidate_verification_consent_events (
        tenant_id, session_id, candidate_id, employee_id, subject_type,
        event_type, purpose, consent_version, selected_method, accepted
      ) VALUES (
        ${centralTenantId}::uuid, ${session.id}::uuid, ${session.candidate_id}::uuid,
        ${session.employee_id}::uuid, ${session.subject_type},
        ${choice.accepted ? 'consent_granted' : 'alternative_requested'},
        ${session.purpose}, ${choice.consentVersion}, ${selectedMethod}, ${choice.accepted}
      )
    `;

    return {
      status: choice.status,
      selectedMethod,
      consentAccepted: choice.accepted,
      consentVersion: choice.consentVersion,
      nextStep: selectedMethod === 'uidai_portal_download'
        ? 'open_uidai_portal'
        : selectedMethod === 'existing_zip'
          ? 'zip_upload_pending_release'
          : 'alternative_identity_review',
      uidaiPortalUrl: selectedMethod === 'uidai_portal_download' ? UIDAI_PORTAL_URL : null,
    };
  });
}


async function withdrawCandidateVerificationConsent({ centralTenantId, token }) {
  if (!centralTenantId) throw new Error('TENANT_REQUIRED');
  const tokenHash = hashCandidateToken(token);
  return withTenantRLS(centralPrisma, centralTenantId, async (tx) => {
    const rows = await tx.$queryRaw`
      UPDATE candidate_verification_sessions
      SET status = 'consent_withdrawn', consent_withdrawn_at = NOW(), updated_at = NOW()
      WHERE tenant_id = ${centralTenantId}::uuid
        AND token_hash = ${tokenHash}
        AND status = 'consented'
        AND consent_accepted = TRUE
        AND revoked_at IS NULL
      RETURNING id, candidate_id, employee_id, subject_type, purpose, consent_version, selected_method
    `;
    const session = rows[0];
    if (!session) throw new Error('CANDIDATE_SESSION_UNAVAILABLE');
    await tx.$executeRaw`
      INSERT INTO candidate_verification_consent_events (
        tenant_id, session_id, candidate_id, employee_id, subject_type,
        event_type, purpose, consent_version, selected_method, accepted
      ) VALUES (
        ${centralTenantId}::uuid, ${session.id}::uuid, ${session.candidate_id}::uuid,
        ${session.employee_id}::uuid, ${session.subject_type},
        'consent_withdrawn', ${session.purpose}, ${session.consent_version || CONSENT_VERSION},
        ${session.selected_method}, FALSE
      )
    `;
    return { status: 'consent_withdrawn', withdrawnAt: new Date().toISOString() };
  });
}

async function revokeCandidateVerificationLink({ db, companyId, centralTenantId, candidateId }) {
  if (!db || !companyId || !centralTenantId || !candidateId) throw new Error('TENANT_REQUIRED');
  const candidate = await db.candidates.findFirst({
    where: { id: candidateId, company_id: companyId, deleted_at: null },
    select: { id: true },
  });
  if (!candidate) throw new Error('NOT_FOUND');
  return withTenantRLS(centralPrisma, centralTenantId, (tx) => tx.$executeRaw`
    UPDATE candidate_verification_sessions
    SET status = 'revoked', revoked_at = NOW(), updated_at = NOW()
    WHERE tenant_id = ${centralTenantId}::uuid
      AND company_id = ${companyId}::uuid
      AND candidate_id = ${candidateId}::uuid
      AND subject_type = 'candidate'
      AND status IN ('issued', 'alternative_requested')
      AND revoked_at IS NULL
  `);
}

async function revokeEmployeeVerificationLink({ db, companyId, centralTenantId, employeeId }) {
  if (!db || !companyId || !centralTenantId || !employeeId) throw new Error('TENANT_REQUIRED');
  const employee = await db.employees.findFirst({
    where: { id: employeeId, company_id: companyId, deleted_at: null },
    select: { id: true },
  });
  if (!employee) throw new Error('NOT_FOUND');
  return withTenantRLS(centralPrisma, centralTenantId, (tx) => tx.$executeRaw`
    UPDATE candidate_verification_sessions
    SET status = 'revoked', revoked_at = NOW(), updated_at = NOW()
    WHERE tenant_id = ${centralTenantId}::uuid
      AND company_id = ${companyId}::uuid
      AND employee_id = ${employeeId}::uuid
      AND subject_type = 'employee'
      AND status IN ('issued', 'alternative_requested')
      AND revoked_at IS NULL
  `);
}

module.exports = {
  CONSENT_VERSION,
  CONSENT_PURPOSE,
  SESSION_TTL_HOURS,
  UIDAI_PORTAL_URL,
  hashCandidateToken,
  validateCandidateChoice,
  issueCandidateVerificationLink,
  issueEmployeeVerificationLink,
  getCandidateVerificationSession,
  recordCandidateVerificationChoice,
  withdrawCandidateVerificationConsent,
  revokeCandidateVerificationLink,
  revokeEmployeeVerificationLink,
};
