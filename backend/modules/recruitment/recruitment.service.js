/**
 * @file recruitment.service.js
 * @description Recruitment module business logic with Mac-style enriched logging.
 */
const logger = require('../../shared/utils/logger');
const crypto = require('crypto');
const minio = require('../../shared/utils/minio');
const { THEME } = require('../../shared/utils/uiConstants');

const STAGES = ['applied', 'screening', 'interview', 'offer', 'joined', 'rejected'];

const candidateInclude = {
  job: {
    include: {
      requisition: { select: { job_title: true, department_id: true, company_id: true, deleted_at: true } },
    },
  },
  stage_history: { orderBy: { changed_at: 'desc' }, take: 5 },
  interviews:    { orderBy: { scheduled_at: 'desc' }, take: 3, include: { feedback: true } },
  offers:        { orderBy: { created_at: 'desc' }, take: 1 },
};

const parseJSON = (str, fallback = []) => {
  try { return JSON.parse(str); } catch { return fallback; }
};

async function assertCompanyUser(db, companyId, userId, errorCode = 'USER_NOT_IN_COMPANY') {
  if (!userId) throw new Error(errorCode);
  const user = await db.users.findFirst({
    where: { id: userId, company_id: companyId, is_active: true, deleted_at: null },
    select: { id: true },
  });
  if (!user) throw new Error(errorCode);
  return user;
}

async function assertRequisitionReferences(db, companyId, data) {
  const references = [
    ['departmentId', 'departments'],
    ['designationId', 'designations'],
    ['branchId', 'branches'],
  ];
  for (const [field, model] of references) {
    const id = data[field];
    if (id === undefined || id === null || id === '') continue;
    const reference = await db[model].findFirst({
      where: { id, company_id: companyId, is_active: true, deleted_at: null },
      select: { id: true },
    });
    if (!reference) throw new Error('REQUISITION_ORG_ASSIGNMENT_INVALID');
  }
}


async function filterInterviewFeedbackByCompany(db, companyId, interviews) {
  const rows = (interviews || []).filter(Boolean);
  const feedbackRows = rows.flatMap((interview) => interview.feedback || []);
  const interviewerIds = [...new Set(feedbackRows.map((feedback) => feedback.interviewer_id).filter(Boolean))];
  if (!interviewerIds.length) {
    return rows.map((interview) => ({ ...interview, feedback: [] }));
  }

  // interview_feedback.interviewer_id is scalar-only in Prisma. The Interview
  // parent being company-scoped does not establish the feedback author's company.
  const ownedUsers = await db.users.findMany({
    where: {
      id: { in: interviewerIds },
      company_id: companyId,
      is_active: true,
      deleted_at: null,
    },
    select: { id: true },
  });
  const ownedIds = new Set(ownedUsers.map((user) => user.id));
  return rows.map((interview) => ({
    ...interview,
    feedback: (interview.feedback || []).filter((feedback) => ownedIds.has(feedback.interviewer_id)),
  }));
}

function sanitizeCandidateJob(candidate, companyId) {
  if (!candidate?.job) return candidate;
  const { job } = candidate;
  const requisition = job.requisition;
  if (
    job.company_id !== companyId
    || !requisition
    || requisition.company_id !== companyId
    || requisition.deleted_at
  ) {
    return { ...candidate, job: null };
  }
  return candidate;
}

async function assertCompanyInterviewers(db, companyId, interviewerIds) {
  if (!Array.isArray(interviewerIds)) throw new Error('INTERVIEWER_NOT_ASSIGNED');
  const ids = [...new Set(interviewerIds.map((id) => String(id)))];
  if (!ids.length) return ids;
  const users = await db.users.findMany({
    where: { id: { in: ids }, company_id: companyId, is_active: true, deleted_at: null },
    select: { id: true },
  });
  if (users.length !== ids.length) throw new Error('INTERVIEWER_NOT_ASSIGNED');
  return ids;
}

const recruitmentService = {
  listCandidateOnboardingDocuments: async (db, companyId, candidateId, { userId, ip } = {}) => {
    const candidate = await db.candidates.findFirst({
      where: { id: candidateId, company_id: companyId, deleted_at: null },
      select: { id: true },
    });
    if (!candidate) throw new Error('NOT_FOUND');

    const rows = await db.candidate_documents.findMany({
      where: { company_id: companyId, candidate_id: candidateId },
      orderBy: { created_at: 'desc' },
    });

    // Only sign objects in the exact private prefix owned by this company.
    const documents = await Promise.all(rows.map(async (row) => {
      const expectedPrefix = `${companyId}/candidate-documents/`;
      if (!row.object_key.startsWith(expectedPrefix)) throw new Error('DOCUMENT_STORAGE_OWNERSHIP_INVALID');
      return {
        id: row.id,
        fileName: row.original_name,
        mimeType: row.mime_type,
        sizeBytes: row.size_bytes,
        uploadedAt: row.created_at,
        downloadUrl: await minio.getPresignedUrl(row.object_key, 300),
      };
    }));

    try {
      await db.audit_logs.create({
        data: {
          company_id: companyId,
          user_id: userId || null,
          module: 'recruitment',
          action: 'view_sensitive',
          record_id: candidateId,
          record_type: 'candidate_documents',
          new_values: JSON.stringify({ documentCount: documents.length }),
          ip_address: ip || null,
        },
      });
    } catch (error) {
      logger.error('[Recruitment] Failed to audit candidate document access:', { message: error.message });
      throw new Error('DOCUMENT_ACCESS_AUDIT_FAILED');
    }
    return documents;
  },

  createCandidateOnboardingInvite: async (db, companyId, candidateId, createdBy) => {
    return db.$transaction(async (tx) => {
      const candidate = await tx.candidates.findFirst({
        where: { id: candidateId, company_id: companyId, deleted_at: null },
        select: { id: true, first_name: true, last_name: true, email: true },
      });
      if (!candidate) throw new Error('NOT_FOUND');

      await tx.candidate_onboarding_invites.updateMany({
        where: { candidate_id: candidateId, company_id: companyId, revoked_at: null },
        data: { revoked_at: new Date() },
      });

      const token = crypto.randomBytes(32).toString('base64url');
      const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
      const invite = await tx.candidate_onboarding_invites.create({
        data: {
          company_id: companyId,
          candidate_id: candidateId,
          token_hash: crypto.createHash('sha256').update(token).digest('hex'),
          expires_at: expiresAt,
          created_by: createdBy,
        },
      });
      await tx.audit_logs.create({
        data: {
          company_id: companyId,
          user_id: createdBy,
          module: 'recruitment',
          action: 'create_onboarding_invite',
          record_id: invite.id,
          record_type: 'candidate_onboarding_invite',
          new_values: JSON.stringify({ candidateId, expiresAt }),
        },
      });
      return { candidateId, candidateName: `${candidate.first_name} ${candidate.last_name || ''}`.trim(), candidateToken: token, expiresAt };
    }, { isolationLevel: 'Serializable' });
  },

  revokeCandidateOnboardingInvite: async (db, companyId, candidateId, revokedBy) => {
    return db.$transaction(async (tx) => {
      const candidate = await tx.candidates.findFirst({
        where: { id: candidateId, company_id: companyId, deleted_at: null },
        select: { id: true },
      });
      if (!candidate) throw new Error('NOT_FOUND');

      const invite = await tx.candidate_onboarding_invites.findFirst({
        where: {
          candidate_id: candidateId,
          company_id: companyId,
          revoked_at: null,
          expires_at: { gt: new Date() },
        },
        orderBy: { created_at: 'desc' },
        select: { id: true },
      });
      if (!invite) throw new Error('ACTIVE_INVITE_NOT_FOUND');

      const revokedAt = new Date();
      const result = await tx.candidate_onboarding_invites.updateMany({
        where: { id: invite.id, company_id: companyId, revoked_at: null },
        data: { revoked_at: revokedAt },
      });
      if (result.count !== 1) throw new Error('ACTIVE_INVITE_NOT_FOUND');

      await tx.audit_logs.create({
        data: {
          company_id: companyId,
          user_id: revokedBy,
          module: 'recruitment',
          action: 'revoke_onboarding_invite',
          record_id: invite.id,
          record_type: 'candidate_onboarding_invite',
          new_values: JSON.stringify({ candidateId, revokedAt }),
        },
      });
      return { candidateId, inviteRevoked: true, revokedAt };
    }, { isolationLevel: 'Serializable' });
  },


  dashboard: async (db, companyId) => {
    logger.debug(`${THEME.ICONS.INFO} Fetching recruitment dashboard metrics for company: ${companyId}`);
    const [
      totalOpen, totalCandidates, interviews, offers, stageBreakdown, recentActivity,
    ] = await Promise.all([
      
      db.job_requisitions.count({
        where: { company_id: companyId, status: { in: ['approved','posted'] }, deleted_at: null },
      }),
      
      db.candidates.count({
        where: { company_id: companyId, deleted_at: null, stage: { notIn: ['joined','rejected'] } },
      }),
      
      db.interviews.count({
        where: {
          candidate: { company_id: companyId },
          scheduled_at: {
            gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
            lte: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          },
          status: 'scheduled',
        },
      }),
      
      db.offers.count({
        where: {
          candidate: { company_id: companyId },
          status: 'generated',
        },
      }),
      
      db.candidates.groupBy({
        by: ['stage'],
        where: { company_id: companyId, deleted_at: null },
        _count: { id: true },
      }),
      
      db.candidates.findMany({
        where: { company_id: companyId, deleted_at: null },
        orderBy: { created_at: 'desc' },
        take: 5,
        include: {
          job: { include: { requisition: { select: { job_title: true, company_id: true, deleted_at: true } } } },
        },
      }),
    ]);

    const pipeline = STAGES.map(stage => ({
      stage,
      count: stageBreakdown.find(s => s.stage === stage)?._count?.id || 0,
    }));

    return { totalOpen, totalCandidates, interviews, pendingOffers: offers, pipeline, recentActivity };
  },

  listRequisitions: async (db, companyId, { status, cursor, limit = 20 } = {}) => {
    logger.debug(`${THEME.ICONS.PROCESS} Listing job requisitions for company ${companyId}${status ? ' with status: ' + status : ''}`);
    const where = { company_id: companyId, deleted_at: null };
    if (status) where.status = status;

    const items = await db.job_requisitions.findMany({
      where,
      orderBy: [{ priority: 'desc' }, { created_at: 'desc' }],
      take: limit + 1,
      cursor: cursor ? { id: cursor } : undefined,
      include: {
        job_postings: {
          where: { company_id: companyId },
          select: {
            id: true,
            status: true,
            candidates: { where: { company_id: companyId }, select: { id: true } },
          },
        },
      },
    });

    const hasMore = items.length > limit;
    const data    = hasMore ? items.slice(0, -1) : items;
    const nextCursor = hasMore ? data[data.length - 1].id : null;

    return {
      items: data.map(r => ({
        ...r,
        skills_required: parseJSON(r.skills_required),
        candidateCount:  r.job_postings.reduce((s, j) => s + j.candidates.length, 0),
      })),
      nextCursor,
    };
  },

  getRequisition: async (db, companyId, id) => {
    const req = await db.job_requisitions.findFirst({
      where: { id, company_id: companyId, deleted_at: null },
      include: {
        job_postings: {
          where: { company_id: companyId },
          include: {
            candidates: {
              where: { company_id: companyId, deleted_at: null },
              orderBy: { created_at: 'desc' },
            },
          },
        },
      },
    });
    if (!req) throw new Error('NOT_FOUND');
    return { ...req, skills_required: parseJSON(req.skills_required) };
  },

  createRequisition: async (db, companyId, userId, data) => {
    logger.info(`${THEME.ICONS.PROCESS} Creating job requisition: ${data.jobTitle} (positions: ${data.positions})`);
    return db.$transaction(async (tx) => {
      await assertCompanyUser(tx, companyId, userId, 'CREATOR_NOT_IN_COMPANY');
      await assertRequisitionReferences(tx, companyId, {
        departmentId: data.departmentId,
        designationId: data.designationId,
        branchId: data.branchId,
      });
      return tx.job_requisitions.create({
        data: {
          company_id:      companyId,
          created_by:      userId,
          job_title:       data.jobTitle,
          department_id:   data.departmentId   || null,
          designation_id:  data.designationId  || null,
          positions:       data.positions       || 1,
          employment_type: data.employmentType  || null,
          experience_min:  data.experienceMin   || null,
          experience_max:  data.experienceMax   || null,
          salary_min:      data.salaryMin ? Math.round(data.salaryMin * 100) : null,
          salary_max:      data.salaryMax ? Math.round(data.salaryMax * 100) : null,
          job_description: data.jobDescription  || null,
          skills_required: JSON.stringify(data.skillsRequired || []),
          branch_id:       data.branchId        || null,
          target_date:     data.targetDate ? new Date(data.targetDate) : null,
          priority:        data.priority         || 'medium',
          status:          'pending_approval',
        },
      });
    });
  },

  updateRequisition: async (db, companyId, id, data) => {
    logger.info(`${THEME.ICONS.EDIT} Updating job requisition: ${id}`);
    return db.$transaction(async (tx) => {
      const existing = await tx.job_requisitions.findFirst({
        where: { id, company_id: companyId, deleted_at: null },
      });
      if (!existing) throw new Error('NOT_FOUND');
      if (!['pending_approval','approved'].includes(existing.status)) throw new Error('CANNOT_EDIT');

      await assertRequisitionReferences(tx, companyId, {
        departmentId: data.departmentId !== undefined ? data.departmentId : existing.department_id,
        designationId: data.designationId !== undefined ? data.designationId : existing.designation_id,
        branchId: data.branchId !== undefined ? data.branchId : existing.branch_id,
      });

      const hasRequisitionEdits = Object.values(data).some((value) => value !== undefined);
      const nextStatus = existing.status === 'approved' && hasRequisitionEdits
        ? 'pending_approval'
        : existing.status;
      const updated = await tx.job_requisitions.updateMany({
        where: { id: existing.id, company_id: companyId, deleted_at: null, status: existing.status },
        data: {
          job_title:       data.jobTitle       || existing.job_title,
          department_id:   data.departmentId   !== undefined ? data.departmentId : existing.department_id,
          designation_id:  data.designationId  !== undefined ? data.designationId : existing.designation_id,
          branch_id:       data.branchId       !== undefined ? data.branchId : existing.branch_id,
          positions:       data.positions      ?? existing.positions,
          employment_type: data.employmentType ?? existing.employment_type,
          experience_min:  data.experienceMin  ?? existing.experience_min,
          experience_max:  data.experienceMax  ?? existing.experience_max,
          salary_min:      data.salaryMin ? Math.round(data.salaryMin * 100) : existing.salary_min,
          salary_max:      data.salaryMax ? Math.round(data.salaryMax * 100) : existing.salary_max,
          job_description: data.jobDescription ?? existing.job_description,
          skills_required: data.skillsRequired ? JSON.stringify(data.skillsRequired) : existing.skills_required,
          target_date:     data.targetDate ? new Date(data.targetDate) : existing.target_date,
          priority:        data.priority       || existing.priority,
          status:          nextStatus,
          approved_by:     nextStatus === 'pending_approval' ? null : existing.approved_by,
        },
      });
      if (updated.count !== 1) throw new Error('REQUISITION_STATE_CHANGED');
      return tx.job_requisitions.findFirst({ where: { id: existing.id, company_id: companyId, deleted_at: null } });
    });
  },

  approveRequisition: async (db, companyId, id, approvedBy) => {
    logger.info(`${THEME.ICONS.SUCCESS} Requisition approved: ${id} by user: ${approvedBy}`);
    return db.$transaction(async (tx) => {
      await assertCompanyUser(tx, companyId, approvedBy, 'APPROVER_NOT_IN_COMPANY');
      const req = await tx.job_requisitions.findFirst({
        where: { id, company_id: companyId, deleted_at: null },
      });
      if (!req) throw new Error('NOT_FOUND');
      if (req.status !== 'pending_approval') throw new Error('REQUISITION_NOT_PENDING');
      if (req.created_by && req.created_by === approvedBy) throw new Error('REQUISITION_CREATOR_CANNOT_APPROVE');
      await assertRequisitionReferences(tx, companyId, {
        departmentId: req.department_id,
        designationId: req.designation_id,
        branchId: req.branch_id,
      });
      const updated = await tx.job_requisitions.updateMany({
        where: { id: req.id, company_id: companyId, deleted_at: null, status: 'pending_approval' },
        data: { status: 'approved', approved_by: approvedBy },
      });
      if (updated.count !== 1) throw new Error('REQUISITION_NOT_PENDING');
      return tx.job_requisitions.findFirst({ where: { id: req.id, company_id: companyId } });
    });
  },

  rejectRequisition: async (db, companyId, id, rejectedBy) => {
    logger.warn(`${THEME.ICONS.ERROR} Requisition rejected: ${id}`);
    return db.$transaction(async (tx) => {
      await assertCompanyUser(tx, companyId, rejectedBy, 'APPROVER_NOT_IN_COMPANY');
      const req = await tx.job_requisitions.findFirst({
        where: { id, company_id: companyId, deleted_at: null },
      });
      if (!req) throw new Error('NOT_FOUND');
      if (req.status !== 'pending_approval') throw new Error('REQUISITION_NOT_PENDING');
      if (req.created_by && req.created_by === rejectedBy) throw new Error('REQUISITION_CREATOR_CANNOT_APPROVE');
      const updated = await tx.job_requisitions.updateMany({
        where: { id: req.id, company_id: companyId, deleted_at: null, status: 'pending_approval' },
        data: { status: 'rejected' },
      });
      if (updated.count !== 1) throw new Error('REQUISITION_NOT_PENDING');
      return tx.job_requisitions.findFirst({ where: { id: req.id, company_id: companyId } });
    });
  },

  deleteRequisition: async (db, companyId, id) => {
    logger.warn(`${THEME.ICONS.LOCK} Soft-deleting requisition: ${id}`);
    const updated = await db.job_requisitions.updateMany({
      where: { id, company_id: companyId, deleted_at: null },
      data: { deleted_at: new Date() },
    });
    if (updated.count !== 1) throw new Error('NOT_FOUND');
    return { deleted: true };
  },

  listJobs: async (db, companyId, { status } = {}) => {
    logger.debug(`${THEME.ICONS.INFO} Listing active job postings for company: ${companyId}`);
    const where = { company_id: companyId, requisition: { company_id: companyId } };
    if (status) where.status = status;

    const jobs = await db.job_postings.findMany({
      where,
      orderBy: { created_at: 'desc' },
      include: {
        requisition: {
          select: { job_title: true, positions: true, filled_count: true, priority: true, department_id: true },
        },
        candidates: { where: { company_id: companyId, deleted_at: null }, select: { id: true, stage: true } },
      },
    });

    return jobs.map(j => ({
      ...j,
      pipelineCounts: STAGES.reduce((acc, s) => {
        acc[s] = j.candidates.filter(c => c.stage === s).length;
        return acc;
      }, {}),
    }));
  },

  getJob: async (db, companyId, id) => {
    const job = await db.job_postings.findFirst({
      where: { id, company_id: companyId, requisition: { company_id: companyId } },
      include: {
        requisition: true,
        candidates: {
          where: { company_id: companyId, deleted_at: null },
          orderBy: { created_at: 'desc' },
          include: {
            interviews: { orderBy: { scheduled_at: 'desc' }, take: 1 },
            offers:     { orderBy: { created_at: 'desc' }, take: 1 },
          },
        },
      },
    });
    if (!job) throw new Error('NOT_FOUND');
    return { ...job, requisition: { ...job.requisition, skills_required: parseJSON(job.requisition.skills_required) } };
  },

  postJob: async (db, companyId, data) => {
    logger.info(`${THEME.ICONS.BROWSER} Posting job for requisition: ${data.requisitionId}`);
    return db.$transaction(async (tx) => {
      const req = await tx.job_requisitions.findFirst({
        where: { id: data.requisitionId, company_id: companyId, status: 'approved', deleted_at: null },
      });
      if (!req) throw new Error('REQUISITION_NOT_APPROVED');
      await assertRequisitionReferences(tx, companyId, {
        departmentId: req.department_id,
        designationId: req.designation_id,
        branchId: req.branch_id,
      });

      const posting = await tx.job_postings.create({
        data: {
          requisition_id:   data.requisitionId,
          company_id:       companyId,
          post_internal:    data.postInternal    || false,
          post_career_page: data.postCareerPage  || false,
          post_naukri:      data.postNaukri      || false,
          post_linkedin:    data.postLinkedin    || false,
          post_indeed:      data.postIndeed      || false,
          deadline:         data.deadline ? new Date(data.deadline) : null,
          status:           'active',
        },
      });

      const requisitionUpdated = await tx.job_requisitions.updateMany({
        where: { id: req.id, company_id: companyId, status: 'approved', deleted_at: null },
        data: { status: 'posted' },
      });
      if (requisitionUpdated.count !== 1) throw new Error('REQUISITION_NOT_APPROVED');
      return posting;
    }, { isolationLevel: 'Serializable' });
  },

  closeJob: async (db, companyId, id) => {
    logger.info(`${THEME.ICONS.LOCK} Closing job posting: ${id}`);
    const updated = await db.job_postings.updateMany({
      where: { id, company_id: companyId },
      data: { status: 'closed' },
    });
    if (updated.count !== 1) throw new Error('NOT_FOUND');
    return db.job_postings.findFirst({ where: { id, company_id: companyId } });
  },

  listCandidates: async (db, companyId, { jobId, stage, search, cursor, limit = 30 } = {}) => {
    logger.debug(`${THEME.ICONS.USER} Listing candidates for company: ${companyId}`);
    const where = { company_id: companyId, deleted_at: null };
    if (jobId) {
      where.job_id = jobId;
      where.job = { company_id: companyId };
    }
    if (stage) where.stage = stage;
    if (search) {
      where.OR = [
        { first_name: { contains: search } },
        { last_name:  { contains: search } },
        { email:      { contains: search } },
        { phone:      { contains: search } },
      ];
    }

    const items = await db.candidates.findMany({
      where,
      orderBy: { created_at: 'desc' },
      take: limit + 1,
      cursor: cursor ? { id: cursor } : undefined,
      include: {
        job: { include: { requisition: { select: { job_title: true, department_id: true, company_id: true, deleted_at: true } } } },
        interviews: { orderBy: { scheduled_at: 'desc' }, take: 1 },
        offers:     { orderBy: { created_at: 'desc' }, take: 1 },
      },
    });

    const hasMore = items.length > limit;
    const data    = hasMore ? items.slice(0, -1) : items;
    return {
      items: data.map((candidate) => sanitizeCandidateJob(candidate, companyId)),
      nextCursor: hasMore ? data[data.length - 1].id : null,
    };
  },

  getCandidate: async (db, companyId, id) => {
    const c = await db.candidates.findFirst({
      where: { id, company_id: companyId, deleted_at: null },
      include: candidateInclude,
    });
    if (!c) throw new Error('NOT_FOUND');
    const safeCandidate = sanitizeCandidateJob(c, companyId);
    const interviews = await filterInterviewFeedbackByCompany(db, companyId, safeCandidate.interviews || []);
    return { ...safeCandidate, interviews };
  },

  addCandidate: async (db, companyId, data) => {
    logger.info(`${THEME.ICONS.USER} Adding new candidate: ${data.firstName} ${data.lastName} for job: ${data.jobId}`);

    return db.$transaction(async (tx) => {
      // The posting and its requisition must both belong to the authenticated company.
      const job = await tx.job_postings.findFirst({
        where: { id: data.jobId, company_id: companyId, status: 'active' },
        include: { requisition: { select: { company_id: true, deleted_at: true } } },
      });
      if (!job || !job.requisition || job.requisition.company_id !== companyId || job.requisition.deleted_at) {
        throw new Error('JOB_NOT_FOUND_OR_NOT_IN_COMPANY');
      }

      const duplicate = await tx.candidates.findFirst({
        where: {
          company_id: companyId,
          deleted_at: null,
          OR: [
            data.email ? { email: data.email } : undefined,
            data.phone ? { phone: data.phone } : undefined,
          ].filter(Boolean),
        },
      });

      const candidate = await tx.candidates.create({
        data: {
          company_id: companyId,
          job_id: data.jobId,
          first_name: data.firstName,
          last_name: data.lastName || null,
          email: data.email || null,
          phone: data.phone || null,
          resume_url: data.resumeUrl || null,
          experience_years: data.experienceYears || null,
          current_ctc: data.currentCtc ? Math.round(data.currentCtc * 100) : null,
          expected_ctc: data.expectedCtc ? Math.round(data.expectedCtc * 100) : null,
          notice_period: data.noticePeriod || null,
          source: data.source || 'other',
          source_detail: data.sourceDetail || null,
          stage: 'applied',
          is_duplicate: !!duplicate,
        },
      });

      await tx.candidate_stage_history.create({
        data: {
          candidate_id: candidate.id,
          to_stage: 'applied',
          notes: 'Candidate added',
        },
      });

      if (duplicate) logger.warn(`${THEME.ICONS.WARNING} Duplicate candidate detected for email/phone: ${data.email || data.phone}`);
      return { candidate, isDuplicate: !!duplicate };
    }, { isolationLevel: 'Serializable' });
  },

  updateCandidate: async (db, companyId, id, data) => {
    logger.info(`${THEME.ICONS.EDIT} Updating candidate profile: ${id}`);
    return db.$transaction(async (tx) => {
      const c = await tx.candidates.findFirst({ where: { id, company_id: companyId, deleted_at: null } });
      if (!c) throw new Error('NOT_FOUND');
      const updated = await tx.candidates.updateMany({
        where: { id: c.id, company_id: companyId, deleted_at: null },
        data: {
          first_name:      data.firstName      || c.first_name,
          last_name:       data.lastName       ?? c.last_name,
          email:           data.email          ?? c.email,
          phone:           data.phone          ?? c.phone,
          experience_years: data.experienceYears ?? c.experience_years,
          current_ctc:     data.currentCtc  ? Math.round(data.currentCtc * 100)  : c.current_ctc,
          expected_ctc:    data.expectedCtc ? Math.round(data.expectedCtc * 100) : c.expected_ctc,
          notice_period:   data.noticePeriod   ?? c.notice_period,
          source:          data.source         || c.source,
          source_detail:   data.sourceDetail   ?? c.source_detail,
        },
      });
      if (updated.count !== 1) throw new Error('NOT_FOUND');
      return tx.candidates.findFirst({ where: { id: c.id, company_id: companyId, deleted_at: null } });
    }, { isolationLevel: 'Serializable' });
  },

  moveStage: async (db, companyId, id, { toStage, notes, changedBy }) => {
    logger.info(`${THEME.ICONS.PROCESS} Moving candidate ${id} to stage: ${toStage}`);
    if (!STAGES.includes(toStage)) throw new Error('INVALID_STAGE');
    return db.$transaction(async (tx) => {
      const c = await tx.candidates.findFirst({ where: { id, company_id: companyId, deleted_at: null } });
      if (!c) throw new Error('NOT_FOUND');
      if (changedBy) await assertCompanyUser(tx, companyId, changedBy, 'ACTOR_NOT_IN_COMPANY');
      if (c.converted_employee_id) throw new Error('ALREADY_CONVERTED');
      if (c.stage === 'joined' || c.stage === 'rejected') throw new Error('CANDIDATE_TERMINAL');
      if (toStage === 'joined') throw new Error('JOINED_REQUIRES_CONVERSION');
      if (toStage === c.stage) throw new Error('NO_STAGE_CHANGE');
      const currentIndex = STAGES.indexOf(c.stage);
      const targetIndex = STAGES.indexOf(toStage);
      if (currentIndex < 0) throw new Error('INVALID_CURRENT_STAGE');
      if (toStage !== 'rejected' && targetIndex <= currentIndex) throw new Error('INVALID_STAGE_TRANSITION');

      const updated = await tx.candidates.updateMany({
        where: {
          id: c.id,
          company_id: companyId,
          deleted_at: null,
          stage: c.stage,
          converted_employee_id: null,
        },
        data: { stage: toStage },
      });
      if (updated.count !== 1) throw new Error('CANDIDATE_STAGE_CHANGED');
      await tx.candidate_stage_history.create({
        data: {
          candidate_id: c.id,
          from_stage: c.stage,
          to_stage: toStage,
          changed_by: changedBy || null,
          notes: notes || null,
        },
      });
      return tx.candidates.findFirst({ where: { id: c.id, company_id: companyId, deleted_at: null } });
    }, { isolationLevel: 'Serializable' });
  },

  convertToEmployee: async (db, companyId, candidateId, data = {}) => {
    logger.info(`${THEME.ICONS.SUCCESS} Converting candidate ${candidateId} to employee status`);

    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await db.$transaction(async (tx) => {
      if (data.convertedBy) await assertCompanyUser(tx, companyId, data.convertedBy, 'ACTOR_NOT_IN_COMPANY');
      const c = await tx.candidates.findFirst({
        where: { id: candidateId, company_id: companyId, deleted_at: null },
        include: {
          job: {
            include: {
              requisition: {
                select: {
                  id: true, company_id: true, department_id: true,
                  designation_id: true, branch_id: true, employment_type: true,
                  deleted_at: true,
                },
              },
            },
          },
        },
      });
      if (!c) throw new Error('NOT_FOUND');

      // A retry returns the existing Employee Master record, never a duplicate.
      if (c.converted_employee_id) {
        const existingEmployee = await tx.employees.findFirst({
          where: { id: c.converted_employee_id, company_id: companyId, deleted_at: null },
        });
        if (!existingEmployee) throw new Error('CONVERSION_LINK_INVALID');
        // Keep previously uploaded candidate documents attached to the Employee Master
        // on retries as well; this is safe and idempotent.
        await tx.candidate_documents.updateMany({
          where: { company_id: companyId, candidate_id: candidateId, employee_id: null },
          data: { employee_id: existingEmployee.id },
        });
        return { employee: existingEmployee, employeeCode: existingEmployee.employee_code, alreadyConverted: true };
      }
      if (c.stage === 'rejected') throw new Error('CANDIDATE_REJECTED');
      const latestOffer = await tx.offers.findFirst({
        where: { candidate_id: candidateId },
        orderBy: { created_at: 'desc' },
        select: { status: true },
      });
      // If an offer exists, it must be accepted. HR can still create a direct
      // joining record when no formal offer workflow is used.
      if (latestOffer && latestOffer.status !== 'accepted') throw new Error('OFFER_NOT_ACCEPTED');
      if (!c.job || c.job.company_id !== companyId || c.job.requisition?.company_id !== companyId) {
        throw new Error('JOB_NOT_FOUND_OR_NOT_IN_COMPANY');
      }
      if (c.job.requisition.deleted_at) throw new Error('REQUISITION_CLOSED');

      const organizationReferences = [
        ['department_id', 'departments'],
        ['designation_id', 'designations'],
        ['branch_id', 'branches'],
      ];
      for (const [field, model] of organizationReferences) {
        const referenceId = c.job.requisition[field];
        if (!referenceId) continue;
        const reference = await tx[model].findFirst({
          where: { id: referenceId, company_id: companyId, is_active: true, deleted_at: null },
          select: { id: true },
        });
        if (!reference) throw new Error('REQUISITION_ORG_ASSIGNMENT_INVALID');
      }

      // Share the Employee Master allocator lock so candidate conversion cannot
      // race a normal employee creation for the same company employee code.
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(0, hashtext(${companyId}))::text AS lock_acquired`;

      const employeeCodeRows = await tx.$queryRaw`
        SELECT COALESCE(
          MAX((regexp_match(employee_code, '([0-9]+)$'))[1]::bigint),
          0
        ) AS last_number
        FROM employees
        WHERE company_id = ${companyId}
      `;
      const lastNumber = Number(employeeCodeRows[0]?.last_number || 0);
      const code = `EMP${String(lastNumber + 1).padStart(4, '0')}`;
      const joiningDate = data.joiningDate ? new Date(data.joiningDate) : new Date();
      if (Number.isNaN(joiningDate.getTime())) throw new Error('INVALID_JOINING_DATE');

      const employee = await tx.employees.create({
        data: {
          company_id: companyId,
          employee_code: code,
          first_name: c.first_name,
          last_name: c.last_name || '',
          personal_email: c.email || null,
          work_email: data.workEmail || null,
          phone: c.phone || null,
          department_id: c.job.requisition.department_id || null,
          designation_id: c.job.requisition.designation_id || null,
          branch_id: c.job.requisition.branch_id || null,
          date_of_joining: joiningDate,
          employment_type: c.job.requisition.employment_type || 'full_time',
          status: 'active',
        },
      });

      // Link all candidate-submitted documents to the new Employee Master
      // in the same transaction as conversion; the original candidate link is retained.
      await tx.candidate_documents.updateMany({
        where: { company_id: companyId, candidate_id: candidateId, employee_id: null },
        data: { employee_id: employee.id },
      });

      const expiresAt = new Date();
      expiresAt.setDate(expiresAt.getDate() + 30);
      await tx.employee_onboarding_draft.create({
        data: {
          company_id: companyId,
          created_by: data.convertedBy || 'recruitment-conversion',
          employee_id: employee.id,
          current_step: 1,
          completed_steps: '[]',
          step1_data: JSON.stringify({
            personal: {
              firstName: c.first_name,
              lastName: c.last_name || '',
              personalEmail: c.email || null,
              phone: c.phone || null,
            },
            source: { type: 'recruitment', candidateId: c.id },
          }),
          expires_at: expiresAt,
        },
      });

      const candidateUpdated = await tx.candidates.updateMany({
        where: { id: candidateId, company_id: companyId, deleted_at: null, converted_employee_id: null },
        data: { stage: 'joined', converted_employee_id: employee.id },
      });
      if (candidateUpdated.count !== 1) throw new Error('CANDIDATE_CONVERSION_CONFLICT');
      await tx.candidate_stage_history.create({
        data: {
          candidate_id: candidateId,
          from_stage: c.stage,
          to_stage: 'joined',
          changed_by: data.convertedBy || null,
          notes: `Converted to Employee Master ${code}; onboarding draft created`,
        },
      });
      const requisitionUpdated = await tx.job_requisitions.updateMany({
        where: { id: c.job.requisition.id, company_id: companyId, deleted_at: null },
        data: { filled_count: { increment: 1 } },
      });
      if (requisitionUpdated.count !== 1) throw new Error('REQUISITION_NOT_FOUND');
      await tx.audit_logs.create({
        data: {
          company_id: companyId,
          user_id: data.convertedBy || null,
          module: 'recruitment',
          action: 'convert_candidate',
          record_id: candidateId,
          record_type: 'candidate_conversion',
          new_values: JSON.stringify({ employeeId: employee.id, employeeCode: code, joiningDate }),
        },
      });

      return { employee, employeeCode: code, onboardingDraftCreated: true };
        }, { isolationLevel: 'Serializable' });
      } catch (error) {
        if (['P2002', 'P2034'].includes(error?.code) && attempt < 2) continue;
        throw error;
      }
    }
    throw new Error('CANDIDATE_CONVERSION_RETRY_EXHAUSTED');
  },

  deleteCandidate: async (db, companyId, id) => {
    logger.warn(`${THEME.ICONS.LOCK} Soft-deleting candidate: ${id}`);
    const updated = await db.candidates.updateMany({
      where: { id, company_id: companyId, deleted_at: null },
      data: { deleted_at: new Date() },
    });
    if (updated.count !== 1) throw new Error('NOT_FOUND');
    return { deleted: true };
  },

  listInterviews: async (db, companyId, { candidateId, upcoming } = {}) => {
    logger.debug(`${THEME.ICONS.INFO} Listing interviews for company: ${companyId}`);
    const where = { candidate: { company_id: companyId } };
    if (candidateId) where.candidate_id = candidateId;
    if (upcoming)    where.scheduled_at = { gte: new Date() };

    const interviews = await db.interviews.findMany({
      where,
      orderBy: { scheduled_at: 'asc' },
      include: {
        candidate: { select: { first_name: true, last_name: true } },
        feedback:  true,
      },
    });
    return filterInterviewFeedbackByCompany(db, companyId, interviews);
  },

  getInterview: async (db, companyId, id) => {
    const interview = await db.interviews.findFirst({
      where: { id, candidate: { company_id: companyId, deleted_at: null } },
      include: {
        candidate: { select: { id: true, first_name: true, last_name: true, email: true } },
        feedback: true,
      },
    });
    if (!interview) throw new Error('NOT_FOUND');
    const [filtered] = await filterInterviewFeedbackByCompany(db, companyId, [interview]);
    return filtered;
  },

  scheduleInterview: async (db, companyId, data) => {
    logger.info(`${THEME.ICONS.WAIT} Scheduling interview round ${data.roundNumber} for candidate: ${data.candidateId}`);
    return db.$transaction(async (tx) => {
      const candidate = await tx.candidates.findFirst({
        where: { id: data.candidateId, company_id: companyId, deleted_at: null },
      });
      if (!candidate) throw new Error('NOT_FOUND');

      const interviewerIds = await assertCompanyInterviewers(tx, companyId, data.interviewerIds ?? []);
      const interview = await tx.interviews.create({
        data: {
          candidate_id:    data.candidateId,
          round_number:    data.roundNumber    || 1,
          interview_type:  data.interviewType  || 'in_person',
          scheduled_at:    new Date(data.scheduledAt),
          duration_mins:   data.durationMins   || 60,
          interviewer_ids: JSON.stringify(interviewerIds),
          venue:           data.venue          || null,
          meeting_link:    data.meetingLink    || null,
          status:          'scheduled',
        },
      });

      if (['applied', 'screening'].includes(candidate.stage)) {
        const updated = await tx.candidates.updateMany({
          where: { id: data.candidateId, company_id: companyId, deleted_at: null },
          data: { stage: 'interview' },
        });
        if (updated.count !== 1) throw new Error('NOT_FOUND');
        await tx.candidate_stage_history.create({
          data: { candidate_id: data.candidateId, from_stage: candidate.stage, to_stage: 'interview', notes: 'Interview scheduled' },
        });
      }
      return interview;
    }, { isolationLevel: 'Serializable' });
  },

  updateInterview: async (db, companyId, id, data) => {
    return db.$transaction(async (tx) => {
      const existing = await tx.interviews.findFirst({
        where: { id, candidate: { company_id: companyId, deleted_at: null } },
        select: { id: true, candidate_id: true },
      });
      if (!existing) throw new Error('NOT_FOUND');

      const interviewerIds = data.interviewerIds !== undefined
        ? await assertCompanyInterviewers(tx, companyId, data.interviewerIds)
        : undefined;
      const updated = await tx.interviews.updateMany({
        where: { id: existing.id, candidate_id: existing.candidate_id },
        data: {
          scheduled_at: data.scheduledAt ? new Date(data.scheduledAt) : undefined,
          duration_mins: data.durationMins || undefined,
          venue: data.venue ?? undefined,
          meeting_link: data.meetingLink ?? undefined,
          interviewer_ids: interviewerIds !== undefined ? JSON.stringify(interviewerIds) : undefined,
        },
      });
      if (updated.count !== 1) throw new Error('NOT_FOUND');
      return tx.interviews.findFirst({
        where: { id: existing.id, candidate_id: existing.candidate_id },
      });
    }, { isolationLevel: 'Serializable' });
  },

  cancelInterview: async (db, companyId, id) => {
    return db.$transaction(async (tx) => {
      const existing = await tx.interviews.findFirst({
        where: { id, candidate: { company_id: companyId, deleted_at: null } },
        select: { id: true, candidate_id: true, status: true },
      });
      if (!existing) throw new Error('NOT_FOUND');
      const updated = await tx.interviews.updateMany({
        where: {
          id: existing.id,
          candidate_id: existing.candidate_id,
          status: { not: 'cancelled' },
        },
        data: { status: 'cancelled' },
      });
      if (updated.count === 0 && existing.status !== 'cancelled') throw new Error('NOT_FOUND');
      return tx.interviews.findFirst({
        where: { id: existing.id, candidate_id: existing.candidate_id },
      });
    }, { isolationLevel: 'Serializable' });
  },

  submitFeedback: async (db, companyId, interviewId, interviewerId, data) => {
    return db.$transaction(async (tx) => {
      const interview = await tx.interviews.findFirst({
        where: { id: interviewId, candidate: { company_id: companyId, deleted_at: null } },
        select: { id: true, interviewer_ids: true },
      });
      if (!interview) throw new Error('NOT_FOUND');

      const assignedInterviewers = parseJSON(interview.interviewer_ids, []);
      if (!Array.isArray(assignedInterviewers) || !assignedInterviewers.map(String).includes(String(interviewerId))) {
        throw new Error('INTERVIEWER_NOT_ASSIGNED');
      }
      const interviewer = await tx.users.findFirst({
        where: { id: interviewerId, company_id: companyId, is_active: true, deleted_at: null },
        select: { id: true },
      });
      if (!interviewer) throw new Error('INTERVIEWER_NOT_ASSIGNED');

      const payload = {
        skill_ratings: JSON.stringify(data.skillRatings || {}),
        overall_rating: data.overallRating,
        recommendation: data.recommendation,
        comments: data.comments || null,
      };
      const existing = await tx.interview_feedback.findFirst({
        where: { interview_id: interview.id, interviewer_id: interviewerId },
        select: { id: true },
      });
      if (existing) {
        const updated = await tx.interview_feedback.updateMany({
          where: { id: existing.id, interview_id: interview.id, interviewer_id: interviewerId },
          data: payload,
        });
        if (updated.count !== 1) throw new Error('NOT_FOUND');
        return tx.interview_feedback.findFirst({
          where: { id: existing.id, interview_id: interview.id, interviewer_id: interviewerId },
        });
      }
      return tx.interview_feedback.create({
        data: { interview_id: interview.id, interviewer_id: interviewerId, ...payload },
      });
    }, { isolationLevel: 'Serializable' });
  },

  createOffer: async (db, companyId, data) => {
    logger.info(`${THEME.ICONS.LOCK} Generating offer for candidate: ${data.candidateId}`);
    return db.$transaction(async (tx) => {
      if (data.createdBy) await assertCompanyUser(tx, companyId, data.createdBy, 'ACTOR_NOT_IN_COMPANY');
      const candidate = await tx.candidates.findFirst({
        where: { id: data.candidateId, company_id: companyId, deleted_at: null },
      });
      if (!candidate) throw new Error('NOT_FOUND');

      const offer = await tx.offers.create({
        data: {
          candidate_id: candidate.id,
          offered_ctc: data.offeredCtc ? Math.round(data.offeredCtc * 100) : null,
          joining_date: data.joiningDate ? new Date(data.joiningDate) : null,
          created_by: data.createdBy || null,
          status: 'generated',
        },
      });

      if (candidate.stage !== 'offer') {
        const updated = await tx.candidates.updateMany({
          where: { id: candidate.id, company_id: companyId, deleted_at: null, stage: candidate.stage },
          data: { stage: 'offer' },
        });
        if (updated.count !== 1) throw new Error('CANDIDATE_STAGE_CONFLICT');
        await tx.candidate_stage_history.create({
          data: { candidate_id: candidate.id, from_stage: candidate.stage, to_stage: 'offer', notes: 'Offer generated' },
        });
      }
      return offer;
    }, { isolationLevel: 'Serializable' });
  },

  acceptOffer: async (db, companyId, id) => {
    return db.$transaction(async (tx) => {
      const offer = await tx.offers.findFirst({
        where: { id, candidate: { company_id: companyId, deleted_at: null } },
        select: { id: true, status: true },
      });
      if (!offer) throw new Error('NOT_FOUND');
      if (offer.status !== 'generated') throw new Error('OFFER_ALREADY_DECIDED');
      const claimed = await tx.offers.updateMany({
        where: { id: offer.id, status: 'generated', candidate: { company_id: companyId, deleted_at: null } },
        data: { status: 'accepted', accepted_at: new Date() },
      });
      if (claimed.count !== 1) throw new Error('OFFER_ALREADY_DECIDED');
      return tx.offers.findUnique({ where: { id: offer.id } });
    }, { isolationLevel: 'Serializable' });
  },

  declineOffer: async (db, companyId, id) => {
    return db.$transaction(async (tx) => {
      const offer = await tx.offers.findFirst({
        where: { id, candidate: { company_id: companyId, deleted_at: null } },
        include: { candidate: { select: { id: true, stage: true } } },
      });
      if (!offer) throw new Error('NOT_FOUND');
      if (offer.status !== 'generated') throw new Error('OFFER_ALREADY_DECIDED');
      if (['joined', 'rejected'].includes(offer.candidate.stage)) throw new Error('CANDIDATE_ALREADY_JOINED');
      const claimed = await tx.offers.updateMany({
        where: { id: offer.id, status: 'generated' },
        data: { status: 'declined' },
      });
      if (claimed.count !== 1) throw new Error('OFFER_ALREADY_DECIDED');
      const candidateUpdate = await tx.candidates.updateMany({
        where: { id: offer.candidate.id, company_id: companyId, deleted_at: null, stage: { notIn: ['joined', 'rejected'] } },
        data: { stage: 'rejected' },
      });
      if (candidateUpdate.count !== 1) throw new Error('CANDIDATE_ALREADY_JOINED');
      await tx.candidate_stage_history.create({
        data: {
          candidate_id: offer.candidate.id,
          from_stage: offer.candidate.stage,
          to_stage: 'rejected',
          notes: 'Offer declined',
        },
      });
      return { declined: true };
    }, { isolationLevel: 'Serializable' });
  },

};

module.exports = recruitmentService;
