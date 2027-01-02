const { encrypt, decrypt } = require('../../shared/utils/encryption');

const SENSITIVE_AADHAAR_FIELDS = new Set(['aadhaar', 'aadhar', 'aadhaarraw', 'aadharraw', 'aadhaarnumber', 'aadharnumber', 'aadhaar_number', 'aadhar_number', 'aadhaarhash', 'aadharhash', 'kycid', 'kycphoto', 'centralkycid']);

function stripSensitiveAadhaarFields(value) {
  if (Array.isArray(value)) return value.map(stripSensitiveAadhaarFields);
  if (!value || typeof value !== 'object') return value;
  const safe = {};
  for (const [key, child] of Object.entries(value)) {
    if (!SENSITIVE_AADHAAR_FIELDS.has(String(key).toLowerCase())) {
      safe[key] = stripSensitiveAadhaarFields(child);
    }
  }
  return safe;
}

function safeJson(str, fallback = null) {
  try { return str ? JSON.parse(str) : fallback; } catch { return fallback; }
}

async function lockOnboardingDraftEmployee(tx, companyId, employeeId, statusMode = 'any') {
  if (!companyId || !employeeId) return false;
  let rows;
  if (statusMode === 'active') {
    rows = await tx.$queryRaw`
      SELECT id FROM employees
      WHERE id = ${employeeId}
        AND company_id = ${companyId}
        AND status = 'active'
        AND deleted_at IS NULL
      FOR SHARE
    `;
  } else if (statusMode === 'save') {
    rows = await tx.$queryRaw`
      SELECT id FROM employees
      WHERE id = ${employeeId}
        AND company_id = ${companyId}
        AND status IN ('active', 'probation', 'notice')
        AND deleted_at IS NULL
      FOR SHARE
    `;
  } else {
    rows = await tx.$queryRaw`
      SELECT id FROM employees
      WHERE id = ${employeeId}
        AND company_id = ${companyId}
        AND deleted_at IS NULL
      FOR SHARE
    `;
  }
  return rows.length > 0;
}

const draftService = {
  async getDraft(db, companyId, draftId) {
    return db.$transaction(async (tx) => {
      const d = await tx.employee_onboarding_draft.findFirst({
        where: { id: draftId, company_id: companyId, is_complete: false },
      });
      if (!d) return null;
      const linkedEmployeeOwned = d.employee_id
        ? await lockOnboardingDraftEmployee(tx, companyId, d.employee_id, 'active')
        : false;
      if (d.employee_id && !linkedEmployeeOwned) return null;
      const step1 = stripSensitiveAadhaarFields(safeJson(d.step1_data, {}));
      return {
        id: d.id,
        employeeId: linkedEmployeeOwned ? d.employee_id : null,
        currentStep: d.current_step,
        completedSteps: safeJson(d.completed_steps, []),
        step1,
        step2: stripSensitiveAadhaarFields(safeJson(d.step2_data, {})),
        step3: stripSensitiveAadhaarFields(safeJson(d.step3_data, [])),
        step4: stripSensitiveAadhaarFields(safeJson(d.step4_data, [])),
        step5: stripSensitiveAadhaarFields(safeJson(d.step5_data, [])),
        step6: stripSensitiveAadhaarFields(safeJson(d.step6_data, [])),
        step7: stripSensitiveAadhaarFields(safeJson(d.step7_data, {})),
        step8: stripSensitiveAadhaarFields(safeJson(d.step8_data, {})),
        lastSavedAt: d.last_saved_at,
      };
    });
  },

  async createDraft(db, companyId, createdBy) {
    const expires = new Date();
    expires.setDate(expires.getDate() + 30);
    return db.$transaction(async (tx) => {
      const actorRows = await tx.$queryRaw`
        SELECT id FROM users
        WHERE id = ${createdBy} AND company_id = ${companyId}
          AND is_active = TRUE AND deleted_at IS NULL
        FOR SHARE
      `;
      if (!Array.isArray(actorRows) || actorRows.length !== 1) throw new Error('NOT_FOUND');
      const draft = await tx.employee_onboarding_draft.create({
        data: {
          company_id: companyId,
          created_by: createdBy,
          aadhaar_hash: null,
          completed_steps: '[]',
          expires_at: expires,
        },
      });
      return { draftId: draft.id };
    });
  },

  async saveStep(db, companyId, draftId, stepNumber, data, employeeId = null) {
    if (employeeId && (typeof employeeId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(employeeId))) {
      throw new Error('INVALID_EMPLOYEE_ID');
    }
    if (typeof data === 'string') {
      try { data = JSON.parse(data); } catch { throw new Error('INVALID_DRAFT_DATA'); }
    }
    data = stripSensitiveAadhaarFields(data);
    return db.$transaction(async (tx) => {
      if (employeeId && !await lockOnboardingDraftEmployee(tx, companyId, employeeId, 'save')) {
        throw new Error('NOT_FOUND');
      }
      const existing = await tx.employee_onboarding_draft.findFirst({
        where: { id: draftId, company_id: companyId },
        select: { completed_steps: true },
      });
      if (!existing) throw new Error('Draft not found');

      const completed = safeJson(existing.completed_steps, []);
      if (!completed.includes(stepNumber)) completed.push(stepNumber);
      completed.sort((a, b) => a - b);

      const stepKey = `step${stepNumber}_data`;
      const updateData = {
        [stepKey]: JSON.stringify(data),
        current_step: stepNumber,
        completed_steps: JSON.stringify(completed),
        last_saved_at: new Date(),
      };
      if (employeeId) updateData.employee_id = employeeId;

      const updated = await tx.employee_onboarding_draft.updateMany({
        where: { id: draftId, company_id: companyId },
        data: updateData,
      });
      if (updated.count !== 1) throw new Error('NOT_FOUND');
      return { saved: true, completedSteps: completed };
    }, { isolationLevel: 'Serializable' });
  },

  async completeDraft(db, companyId, draftId) {
    return db.$transaction(async (tx) => {
      const draft = await tx.employee_onboarding_draft.findFirst({
        where: { id: draftId, company_id: companyId },
        select: { employee_id: true },
      });
      if (!draft) throw new Error('NOT_FOUND');
      if (draft.employee_id && !await lockOnboardingDraftEmployee(tx, companyId, draft.employee_id, 'active')) {
        throw new Error('NOT_FOUND');
      }
      const updated = await tx.employee_onboarding_draft.updateMany({
        where: { id: draftId, company_id: companyId },
        data: { is_complete: true, last_saved_at: new Date() },
      });
      if (updated.count !== 1) throw new Error('NOT_FOUND');
      return { completed: true };
    }, { isolationLevel: 'Serializable' });
  },

  async listDrafts(db, companyId, createdBy = null) {
    return db.$transaction(async (tx) => {
      const where = {
        company_id: companyId,
        is_complete: false,
        expires_at: { gt: new Date() },
      };
      if (createdBy) where.created_by = createdBy;

      const rows = await tx.employee_onboarding_draft.findMany({
        where,
        orderBy: { last_saved_at: 'desc' },
        select: {
          id: true, employee_id: true, current_step: true,
          completed_steps: true, step1_data: true, last_saved_at: true,
        },
      });
      const linkedEmployeeIds = [...new Set(rows.map((row) => row.employee_id).filter(Boolean))].sort();
      const ownedEmployeeIds = new Set();
      for (const employeeId of linkedEmployeeIds) {
        if (await lockOnboardingDraftEmployee(tx, companyId, employeeId, 'any')) {
          ownedEmployeeIds.add(employeeId);
        }
      }

      return rows
        .filter((draft) => !draft.employee_id || ownedEmployeeIds.has(draft.employee_id))
        .map((d) => {
          const p = safeJson(d.step1_data);
          return {
            draftId: d.id,
            employeeId: d.employee_id || null,
            currentStep: d.current_step,
            completedSteps: safeJson(d.completed_steps, []),
            name: p
              ? `${p.personal?.firstName || ''} ${p.personal?.lastName || ''}`.trim() || 'Incomplete'
              : 'Incomplete',
            lastSaved: d.last_saved_at,
          };
        });
    });
  },
};

async function lockCompanyEmployee(tx, companyId, employeeId) {
  if (!employeeId || !companyId) throw new Error('NOT_FOUND');
  const rows = await tx.$queryRaw`
    SELECT id FROM employees
    WHERE id = ${employeeId}
      AND company_id = ${companyId}
      AND deleted_at IS NULL
    FOR SHARE
  `;
  if (!rows.length) throw new Error('NOT_FOUND');
}

async function withLockedCompanyEmployee(db, companyId, employeeId, operation, options) {
  return db.$transaction(async (tx) => {
    await lockCompanyEmployee(tx, companyId, employeeId);
    return operation(tx);
  }, options);
}

async function upsertAddressInTransaction(tx, employeeId, type, data) {
  const existing = await tx.employee_addresses.findFirst({
    where: { employee_id: employeeId, address_type: type, deleted_at: null },
  });
  const payload = {
    address_type: type,
    house_no: data.houseNo || null,
    street: data.street || null,
    village_city: data.villageCity || null,
    district: data.district || null,
    state: data.state || null,
    country: data.country || 'India',
    pincode: data.pincode || null,
  };
  if (existing) {
    const updated = await tx.employee_addresses.updateMany({
      where: { id: existing.id, employee_id: employeeId, deleted_at: null },
      data: payload,
    });
    if (updated.count !== 1) throw new Error('NOT_FOUND');
    return { id: existing.id, updated: true };
  }
  const created = await tx.employee_addresses.create({
    data: { ...payload, employee_id: employeeId },
  });
  return { id: created.id, created: true };
}

const addressService = {
  async getAll(db, companyId, employeeId) {
    return withLockedCompanyEmployee(db, companyId, employeeId, async (tx) => {
      const rows = await tx.employee_addresses.findMany({
        where: { employee_id: employeeId, deleted_at: null },
        orderBy: { address_type: 'asc' },
      });
      return rows.map(r => ({
        id: r.id,
        addressType: r.address_type,
        houseNo: r.house_no,
        street: r.street,
        villageCity: r.village_city,
        district: r.district,
        state: r.state,
        country: r.country,
        pincode: r.pincode,
      }));
    });
  },

  async upsert(db, companyId, employeeId, type, data) {
    return withLockedCompanyEmployee(db, companyId, employeeId,
      (tx) => upsertAddressInTransaction(tx, employeeId, type, data));
  },

  async copyLocalToPermanent(db, companyId, employeeId) {
    return withLockedCompanyEmployee(db, companyId, employeeId, async (tx) => {
      const local = await tx.employee_addresses.findFirst({
        where: { employee_id: employeeId, address_type: 'local', deleted_at: null },
      });
      if (!local) throw new Error('No local address found');
      return upsertAddressInTransaction(tx, employeeId, 'permanent', {
        houseNo: local.house_no,
        street: local.street,
        villageCity: local.village_city,
        district: local.district,
        state: local.state,
        country: local.country,
        pincode: local.pincode,
      });
    });
  },
};

function educationPayload(employeeId, data) {
  return {
    employee_id: employeeId, edu_level: data.eduLevel,
    course_type: data.courseType || null, stream_subject: data.streamSubject || null,
    course_name: data.courseName || null, institution_name: data.institutionName || null,
    board_university: data.boardUniversity || null,
    passing_year: data.passingYear ? parseInt(data.passingYear, 10) : null,
    percentage: data.percentage ? parseFloat(data.percentage) : null,
    grade: data.grade || null, roll_number: data.rollNumber || null,
    certificate_url: data.certificateUrl || null, is_current: data.isCurrent || false,
  };
}

function familyPayload(employeeId, data, includeAadhaar = true) {
  const payload = {
    employee_id: employeeId, name: data.name,
    date_of_birth: data.dateOfBirth ? new Date(data.dateOfBirth) : null,
    age: data.age ? parseInt(data.age, 10) : null, relationship: data.relationship,
    gender: data.gender || null, is_dependent: data.isDependent || false,
    is_nominee: data.isNominee || false,
    nominee_percentage: parseFloat(data.nomineePercentage || 0),
    nominee_for: data.nomineeFor || null, is_minor: data.isMinor || false,
    guardian_name: data.guardianName || null, guardian_relation: data.guardianRelation || null,
    disability_status: data.disabilityStatus || false,
  };
  if (includeAadhaar) payload.aadhaar_number = data.aadhaarNumber
    ? encrypt(data.aadhaarNumber.replace(/\s/g, '')) : null;
  return payload;
}

function previousEmploymentPayload(employeeId, data) {
  return {
    employee_id: employeeId, is_fresher: data.isFresher || false,
    organization_name: data.organizationName || null, designation: data.designation || null,
    department: data.department || null,
    joining_date: data.joiningDate ? new Date(data.joiningDate) : null,
    leaving_date: data.leavingDate ? new Date(data.leavingDate) : null,
    last_ctc: data.lastCtcRupees ? Math.round(parseFloat(data.lastCtcRupees) * 100) : null,
    reason_for_leaving: data.reasonForLeaving || null, reference_name: data.referenceName || null,
    reference_phone: data.referencePhone || null,
    experience_letter_url: data.experienceLetterUrl || null,
    relieving_letter_url: data.relievingLetterUrl || null,
  };
}

const educationService = {
  async list(db, companyId, employeeId) {
    return withLockedCompanyEmployee(db, companyId, employeeId, async tx => {
      const rows = await tx.employee_education.findMany({
        where: { employee_id: employeeId, deleted_at: null },
        orderBy: [{ passing_year: 'desc' }],
      });
      return rows.map(r => ({
        id: r.id, eduLevel: r.edu_level, courseType: r.course_type,
        streamSubject: r.stream_subject, courseName: r.course_name,
        institutionName: r.institution_name, boardUniversity: r.board_university,
        passingYear: r.passing_year, percentage: r.percentage, grade: r.grade,
        rollNumber: r.roll_number, certificateUrl: r.certificate_url, isCurrent: r.is_current,
      }));
    });
  },
  async create(db, companyId, employeeId, data) {
    return withLockedCompanyEmployee(db, companyId, employeeId, async tx => {
      const row = await tx.employee_education.create({ data: educationPayload(employeeId, data) });
      return { id: row.id };
    });
  },
  async update(db, companyId, employeeId, eduId, data) {
    return withLockedCompanyEmployee(db, companyId, employeeId, async tx => {
      const result = await tx.employee_education.updateMany({
        where: { id: eduId, employee_id: employeeId, deleted_at: null },
        data: { ...educationPayload(employeeId, data), updated_at: new Date() },
      });
      if (result.count !== 1) throw new Error('NOT_FOUND');
      return { updated: true };
    });
  },
  async remove(db, companyId, employeeId, eduId) {
    return withLockedCompanyEmployee(db, companyId, employeeId, async tx => {
      const result = await tx.employee_education.updateMany({
        where: { id: eduId, employee_id: employeeId, deleted_at: null },
        data: { deleted_at: new Date() },
      });
      if (result.count !== 1) throw new Error('NOT_FOUND');
      return { deleted: true };
    });
  },
  async bulkReplace(db, companyId, employeeId, rows) {
    if (!Array.isArray(rows)) throw new Error('INVALID_ROWS');
    return db.$transaction(async tx => {
      await lockCompanyEmployee(tx, companyId, employeeId);
      await tx.employee_education.updateMany({
        where: { employee_id: employeeId, deleted_at: null }, data: { deleted_at: new Date() },
      });
      for (const row of rows) if (row.eduLevel) {
        await tx.employee_education.create({ data: educationPayload(employeeId, row) });
      }
      return { count: rows.filter(r => r.eduLevel).length };
    }, { isolationLevel: 'Serializable' });
  },
};

const familyService = {
  async list(db, companyId, employeeId) {
    return withLockedCompanyEmployee(db, companyId, employeeId, async tx => {
      const rows = await tx.employee_family.findMany({
        where: { employee_id: employeeId, deleted_at: null }, orderBy: { relationship: 'asc' },
      });
      return rows.map(r => ({
        id: r.id, name: r.name, relationship: r.relationship, gender: r.gender,
        dateOfBirth: r.date_of_birth, age: r.age, isDependent: r.is_dependent,
        isNominee: r.is_nominee, nomineePercentage: r.nominee_percentage, nomineeFor: r.nominee_for,
        isMinor: r.is_minor, guardianName: r.guardian_name, guardianRelation: r.guardian_relation,
        disabilityStatus: r.disability_status,
        aadhaarMasked: r.aadhaar_number ? '****-****-' + (decrypt(r.aadhaar_number) || '').slice(-4) : null,
      }));
    });
  },
  async create(db, companyId, employeeId, data) {
    return withLockedCompanyEmployee(db, companyId, employeeId, async tx => {
      const row = await tx.employee_family.create({ data: familyPayload(employeeId, data) });
      return { id: row.id };
    });
  },
  async update(db, companyId, employeeId, memberId, data) {
    return withLockedCompanyEmployee(db, companyId, employeeId, async tx => {
      const payload = familyPayload(employeeId, data, false);
      if (data.aadhaarNumber) payload.aadhaar_number = encrypt(data.aadhaarNumber.replace(/\s/g, ''));
      else delete payload.aadhaar_number;
      delete payload.employee_id;
      payload.updated_at = new Date();
      const result = await tx.employee_family.updateMany({
        where: { id: memberId, employee_id: employeeId, deleted_at: null }, data: payload,
      });
      if (result.count !== 1) throw new Error('NOT_FOUND');
      return { updated: true };
    });
  },
  async remove(db, companyId, employeeId, memberId) {
    return withLockedCompanyEmployee(db, companyId, employeeId, async tx => {
      const result = await tx.employee_family.updateMany({
        where: { id: memberId, employee_id: employeeId, deleted_at: null },
        data: { deleted_at: new Date() },
      });
      if (result.count !== 1) throw new Error('NOT_FOUND');
      return { deleted: true };
    });
  },
  async validateNomineeTotal(db, companyId, employeeId) {
    return withLockedCompanyEmployee(db, companyId, employeeId, async tx => {
      const nominees = await tx.employee_family.findMany({
        where: { employee_id: employeeId, is_nominee: true, deleted_at: null },
        select: { nominee_percentage: true },
      });
      const total = nominees.reduce((sum, row) => sum + (row.nominee_percentage || 0), 0);
      const rounded = Math.round(total * 100) / 100;
      return { total: rounded, valid: rounded === 0 || Math.abs(rounded - 100) < 0.01 };
    });
  },
  async bulkReplace(db, companyId, employeeId, rows) {
    if (!Array.isArray(rows)) throw new Error('INVALID_ROWS');
    return db.$transaction(async tx => {
      await lockCompanyEmployee(tx, companyId, employeeId);
      await tx.employee_family.updateMany({
        where: { employee_id: employeeId, deleted_at: null }, data: { deleted_at: new Date() },
      });
      for (const row of rows) if (row.name && row.relationship) {
        await tx.employee_family.create({ data: familyPayload(employeeId, row) });
      }
      return { count: rows.filter(r => r.name && r.relationship).length };
    }, { isolationLevel: 'Serializable' });
  },
};

const prevEmploymentService = {
  async list(db, companyId, employeeId) {
    return withLockedCompanyEmployee(db, companyId, employeeId, async tx => {
      const rows = await tx.employee_prev_employment.findMany({
        where: { employee_id: employeeId, deleted_at: null }, orderBy: { leaving_date: 'desc' },
      });
      return rows.map(r => ({
        id: r.id, isFresher: r.is_fresher, organizationName: r.organization_name,
        designation: r.designation, department: r.department, joiningDate: r.joining_date,
        leavingDate: r.leaving_date, lastCtcRupees: r.last_ctc ? Number(r.last_ctc) / 100 : null,
        reasonForLeaving: r.reason_for_leaving, referenceName: r.reference_name,
        referencePhone: r.reference_phone, experienceLetterUrl: r.experience_letter_url,
        relievingLetterUrl: r.relieving_letter_url,
      }));
    });
  },
  async create(db, companyId, employeeId, data) {
    return withLockedCompanyEmployee(db, companyId, employeeId, async tx => {
      const row = await tx.employee_prev_employment.create({ data: previousEmploymentPayload(employeeId, data) });
      return { id: row.id };
    });
  },
  async update(db, companyId, employeeId, prevId, data) {
    return withLockedCompanyEmployee(db, companyId, employeeId, async tx => {
      const payload = previousEmploymentPayload(employeeId, data);
      delete payload.employee_id;
      payload.updated_at = new Date();
      const result = await tx.employee_prev_employment.updateMany({
        where: { id: prevId, employee_id: employeeId, deleted_at: null }, data: payload,
      });
      if (result.count !== 1) throw new Error('NOT_FOUND');
      return { updated: true };
    });
  },
  async remove(db, companyId, employeeId, prevId) {
    return withLockedCompanyEmployee(db, companyId, employeeId, async tx => {
      const result = await tx.employee_prev_employment.updateMany({
        where: { id: prevId, employee_id: employeeId, deleted_at: null },
        data: { deleted_at: new Date() },
      });
      if (result.count !== 1) throw new Error('NOT_FOUND');
      return { deleted: true };
    });
  },
  async bulkReplace(db, companyId, employeeId, rows) {
    if (!Array.isArray(rows)) throw new Error('INVALID_ROWS');
    return db.$transaction(async tx => {
      await lockCompanyEmployee(tx, companyId, employeeId);
      await tx.employee_prev_employment.updateMany({
        where: { employee_id: employeeId, deleted_at: null }, data: { deleted_at: new Date() },
      });
      for (const row of rows) {
        await tx.employee_prev_employment.create({ data: previousEmploymentPayload(employeeId, row) });
      }
      return { count: rows.length };
    }, { isolationLevel: 'Serializable' });
  },
};

async function applyEmployeeProfileUpdateRequest(tx, companyId, employeeId, profile = {}) {
  const hasNestedChanges = ['localAddr', 'permAddr', 'education', 'family', 'prevEmp'].some((key) => profile[key] !== undefined);
  if (!hasNestedChanges) return;
  const employeeLock = await tx.$queryRaw`SELECT id FROM employees WHERE id = ${employeeId} AND company_id = ${companyId} AND deleted_at IS NULL FOR UPDATE`;
  if (!employeeLock.length) throw new Error('NOT_FOUND');

  if (profile.localAddr && typeof profile.localAddr === 'object') {
    await upsertAddressInTransaction(tx, employeeId, 'local', profile.localAddr);
  }
  if (profile.permAddr && typeof profile.permAddr === 'object') {
    await upsertAddressInTransaction(tx, employeeId, 'permanent', profile.permAddr);
  }

  if (Array.isArray(profile.education)) {
    await tx.employee_education.updateMany({
      where: { employee_id: employeeId, deleted_at: null },
      data: { deleted_at: new Date() },
    });
    for (const row of profile.education.slice(0, 50)) {
      if (row?.eduLevel) await tx.employee_education.create({ data: educationPayload(employeeId, row) });
    }
  }

  if (Array.isArray(profile.family)) {
    await tx.employee_family.updateMany({
      where: { employee_id: employeeId, deleted_at: null },
      data: { deleted_at: new Date() },
    });
    for (const row of profile.family.slice(0, 50)) {
      if (row?.name && row?.relationship) {
        // Self-service update requests cannot write family Aadhaar identifiers.
        await tx.employee_family.create({ data: familyPayload(employeeId, row, false) });
      }
    }
  }

  if (Array.isArray(profile.prevEmp)) {
    await tx.employee_prev_employment.updateMany({
      where: { employee_id: employeeId, deleted_at: null },
      data: { deleted_at: new Date() },
    });
    for (const row of profile.prevEmp.slice(0, 50)) {
      if (row?.isFresher || row?.organizationName) {
        await tx.employee_prev_employment.create({ data: previousEmploymentPayload(employeeId, row) });
      }
    }
  }
}

module.exports = {
  draftService,
  addressService,
  educationService,
  familyService,
  prevEmploymentService,
  stripSensitiveAadhaarFields,
  applyEmployeeProfileUpdateRequest,
};

