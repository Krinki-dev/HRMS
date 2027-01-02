/**
 * @file employees.service.js
 * @description Core business logic for employee management with Mac-style enriched logging.
 */
const fs = require('fs');
const path = require('path');
const { encrypt, decrypt, mask } = require('../../shared/utils/encryption');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const logger = require('../../shared/utils/logger');
const minio = require('../../shared/utils/minio');
const { THEME } = require('../../shared/utils/uiConstants');
const { resolveEmployeeImportReferences } = require('./employeeImportValidation');
const { validateEmployeeDocumentObjectKey, validateEmployeePhotoObjectKey } = require('./employeeDocumentValidation');

async function writeAuditLog(db, { companyId, userId, module = 'employees', action, recordId, recordType = 'employee', oldValues, newValues, ip }) {
  try {
    const log = await db.audit_logs.create({
      data: {
        company_id:  companyId  || null,
        user_id:     userId     || null,
        module,
        action,
        record_id:   recordId   || null,
        record_type: recordType,
        old_values:  oldValues  ? JSON.stringify(oldValues)  : null,
        new_values:  newValues  ? JSON.stringify(newValues)  : null,
        ip_address:  ip         || null,
      },
    });
    return log;
  } catch (err) {
    logger.error(`${THEME.ICONS.ERROR} [AuditLog] Failed to write entry:`, { message: err.message });
    return null;
  }
}

async function writeEmployeePhotoAudit(tx, { companyId, userId, employeeId, action, oldValues, newValues, ip }) {
  if (typeof userId !== 'string' || !userId.trim()) {
    throw new Error('PHOTO_CONSENT_AUDIT_ACTOR_REQUIRED');
  }
  try {
    await tx.audit_logs.create({
      data: {
        company_id: companyId,
        user_id: userId,
        module: 'employees',
        action,
        record_id: employeeId,
        record_type: 'employee',
        old_values: oldValues ? JSON.stringify(oldValues) : null,
        new_values: newValues ? JSON.stringify(newValues) : null,
        ip_address: ip || null,
      },
    });
  } catch (error) {
    logger.error('[Employees/Photo] Failed to write consent/photo audit event:', {
      message: error.message, employeeId, action,
    });
    throw new Error('PHOTO_CONSENT_AUDIT_FAILED');
  }
}

async function writeSensitiveAccessAudit(tx, { companyId, userId, employeeId, recordId = employeeId, recordType, newValues, ip }) {
  if (typeof userId !== 'string' || !userId.trim()) throw new Error('INVALID_ACCESS_AUDIT_ACTOR');
  try {
    await tx.audit_logs.create({
      data: {
        company_id: companyId,
        user_id: userId,
        module: 'employees',
        action: 'view_sensitive',
        record_id: recordId,
        record_type: recordType,
        new_values: JSON.stringify({ employee_id: employeeId, ...newValues }),
        ip_address: ip || null,
      },
    });
  } catch (error) {
    logger.error('[Employees] Failed to audit sensitive employee data access:', { message: error.message, employeeId, recordType });
    throw new Error('DOCUMENT_ACCESS_AUDIT_FAILED');
  }
}

function parseOptionalEmployeeDate(value) {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) throw new Error('INVALID_EMPLOYMENT_DATE');
  return parsed;
}

function validateEmployeeDateInvariants(data, existing = {}) {
  const dob = data.dateOfBirth !== undefined ? parseOptionalEmployeeDate(data.dateOfBirth) : existing.date_of_birth;
  const joining = data.dateOfJoining !== undefined ? parseOptionalEmployeeDate(data.dateOfJoining) : existing.date_of_joining;
  const leaving = data.dateOfLeaving !== undefined ? parseOptionalEmployeeDate(data.dateOfLeaving) : existing.date_of_leaving;
  const probation = data.probationEndDate !== undefined ? parseOptionalEmployeeDate(data.probationEndDate) : existing.probation_end_date;
  const confirmation = data.confirmationDate !== undefined ? parseOptionalEmployeeDate(data.confirmationDate) : existing.confirmation_date;
  const day = (value) => value ? new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime() : null;
  const today = new Date();
  const todayDay = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  if (dob && day(dob) >= todayDay) throw new Error('INVALID_EMPLOYMENT_DATE');
  if (dob && joining && day(dob) >= day(joining)) throw new Error('INVALID_EMPLOYMENT_DATE');
  if (joining && leaving && day(leaving) < day(joining)) throw new Error('INVALID_EMPLOYMENT_DATE');
  if (joining && probation && day(probation) < day(joining)) throw new Error('INVALID_EMPLOYMENT_DATE');
  if (joining && confirmation && day(confirmation) < day(joining)) throw new Error('INVALID_EMPLOYMENT_DATE');
}

async function generateEmployeeCode(db, companyId) {
  logger.debug(`${THEME.ICONS.PROCESS} Generating new unique employee code for company ${companyId}`);
  if (typeof db.$queryRaw === 'function') {
    await db.$queryRaw`SELECT pg_advisory_xact_lock(0, hashtext(${companyId}))::text AS lock_acquired`;
  }
  const existingCodes = await db.employees.findMany({
    where: { company_id: companyId },
    select: { employee_code: true },
    take: 10000,
  });
  const maxNumber = existingCodes.reduce((max, row) => {
    const match = String(row.employee_code || '').match(/(\d+)$/);
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);
  return `EMP${String(maxNumber + 1).padStart(4, '0')}`;
}

async function assertCompanyReferences(db, companyId, data, currentEmployeeId = null) {
  const checks = [
    ['departmentId', 'departments'],
    ['designationId', 'designations'],
    ['branchId', 'branches'],
  ];
  for (const [field, model] of checks) {
    const id = data[field];
    if (id === undefined || id === null || id === '') continue;
    const row = await db[model].findFirst({
      where: { id, company_id: companyId, deleted_at: null },
      select: { id: true },
    });
    if (!row) throw new Error('INVALID_REFERENCE');
  }
  if (data.reportingTo !== undefined && data.reportingTo !== null && data.reportingTo !== '') {
    let managerId = data.reportingTo;
    const visited = new Set();
    let depth = 0;
    while (managerId) {
      if ((currentEmployeeId && managerId === currentEmployeeId) || visited.has(managerId) || depth >= 200) {
        throw new Error('INVALID_REFERENCE');
      }
      visited.add(managerId);
      const manager = await db.employees.findFirst({
        where: { id: managerId, company_id: companyId, deleted_at: null, status: 'active' },
        select: { id: true, reporting_to: true },
      });
      if (!manager) throw new Error('INVALID_REFERENCE');
      managerId = manager.reporting_to;
      depth++;
    }
  }
}

const formatEmployee = (e) => {
  if (!e) return null;
  return {
    id:               e.id,
    employeeCode:     e.employee_code,
    fullName:         `${e.first_name} ${e.last_name}`.trim(),
    firstName:        e.first_name,
    lastName:         e.last_name,
    middleName:       e.middle_name       || null,
    fatherName:       e.father_name       || null,
    motherName:       e.mother_name       || null,
    spouseName:       e.spouse_name       || null,
    disabilityStatus: e.disability_status || false,
    dateOfBirth:      e.date_of_birth     || null,
    gender:           e.gender            || null,
    maritalStatus:    e.marital_status    || null,
    bloodGroup:       e.blood_group       || null,
    phone:            e.phone             || null,
    personalEmail:    e.personal_email    || null,
    workEmail:        e.work_email        || null,
    photoUrl:         e.photo_url         ? `/employees/${e.id}/photo` : null,
    address:          e.address           || null,
    city:             e.city              || null,
    state:            e.state             || null,
    pincode:          e.pincode           || null,
    emergencyContactName:  e.emergency_contact_name  || null,
    emergencyContactPhone: e.emergency_contact_phone || null,
    emergencyContactRel:   e.emergency_contact_rel   || null,
    aadhaarVerificationRequested: e.aadhaar_verification_requested === true,
    aadhaarMasked:    e.aadhaar_number ? mask(decrypt(e.aadhaar_number) || e.aadhaar_number) : null,
    panMasked:        e.pan_number ? mask(decrypt(e.pan_number) || e.pan_number, 4) : null,
    uanMasked:        e.uan_number ? mask(decrypt(e.uan_number) || e.uan_number, 4) : null,
    esiIpMasked:      e.esi_ip_number ? mask(decrypt(e.esi_ip_number) || e.esi_ip_number, 4) : null,
    dateOfJoining:    e.date_of_joining    || null,
    dateOfLeaving:    e.date_of_leaving    || null,
    employmentType:   e.employment_type    || 'full_time',
    status:           e.status             || 'active',
    probationEndDate: e.probation_end_date || null,
    confirmationDate: e.confirmation_date  || null,
    isUserCreated:    e.is_user_created     || false,
    department:  e.department?.company_id === e.company_id ? { id: e.department.id, name: e.department.name } : null,
    designation: e.designation?.company_id === e.company_id ? { id: e.designation.id, name: e.designation.name } : null,
    branch:      e.branch?.company_id === e.company_id ? { id: e.branch.id, name: e.branch.name } : null,
    manager:     e.manager?.company_id === e.company_id ? {
      id: e.manager.id,
      firstName: e.manager.first_name,
      lastName:  e.manager.last_name,
    } : null,
    loginAccount: e.user?.company_id === e.company_id ? {
      id:          e.user.id,
      email:       e.user.email,
      isActive:    e.user.is_active,
      isFirstLogin: e.user.is_first_login,
      lastLoginAt: e.user.last_login_at,
    } : null,
  };
};

const TERMINAL_EMPLOYMENT_STATUSES = new Set(['terminated', 'resigned', 'retired']);

const employeeInclude = {
  department:    { select: { id: true, name: true, company_id: true } },
  designation:   { select: { id: true, name: true, company_id: true } },
  branch:        { select: { id: true, name: true, company_id: true } },
  manager:       { select: { id: true, first_name: true, last_name: true, company_id: true } },
  user:          { select: { id: true, email: true, company_id: true, is_active: true, is_first_login: true, last_login_at: true } },
};

async function lockCompanyEmployee(tx, companyId, employeeId) {
  if (!companyId || !employeeId || typeof tx.$queryRaw !== 'function') throw new Error('NOT_FOUND');
  const rows = await tx.$queryRaw`
    SELECT id FROM employees
    WHERE id = ${employeeId}
      AND company_id = ${companyId}
      AND deleted_at IS NULL
    FOR SHARE
  `;
  if (!rows.length) throw new Error('NOT_FOUND');
}

async function lockEmployeeBankAccounts(tx, companyId, employeeId) {
  await lockCompanyEmployee(tx, companyId, employeeId);
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(1, hashtext(${employeeId}))::text AS lock_acquired`;
}

async function createEmployeeInTransaction(tx, companyId, data, { userId, ip } = {}) {
    validateEmployeeDateInvariants(data, { date_of_joining: data.dateOfJoining ? new Date(data.dateOfJoining) : new Date() });
    const employeeCode = data.employeeCode?.trim() || await generateEmployeeCode(tx, companyId);
    await assertCompanyReferences(tx, companyId, data);

    logger.info(`${THEME.ICONS.USER} Creating employee record`, { employeeCode });

    const existing = await tx.employees.findFirst({
      where: { company_id: companyId, employee_code: employeeCode, deleted_at: null },
    });
    if (existing) throw new Error('DUPLICATE_CODE');

    let emp;
    try {
      emp = await tx.employees.create({
        data: {
          company_id: companyId,
          employee_code: employeeCode,
          first_name: data.firstName?.trim() || '',
          last_name: data.lastName?.trim() || '',
          middle_name: data.middleName || null,
          father_name: data.fatherName || null,
          mother_name: data.motherName || null,
          spouse_name: data.spouseName || null,
          disability_status: data.disabilityStatus || false,
          date_of_birth: data.dateOfBirth ? new Date(data.dateOfBirth) : null,
          gender: data.gender || null,
          marital_status: data.maritalStatus || null,
          blood_group: data.bloodGroup || null,
          phone: data.phone || null,
          personal_email: data.personalEmail || null,
          work_email: data.workEmail || null,
          emergency_contact_name: data.emergencyContactName || null,
          emergency_contact_phone: data.emergencyContactPhone || null,
          emergency_contact_rel: data.emergencyContactRel || null,
          pan_number: data.panNumber ? encrypt(data.panNumber.toUpperCase()) : null,
          uan_number: data.uanNumber ? encrypt(String(data.uanNumber).trim()) : null,
          esi_ip_number: data.esiIpNumber ? encrypt(String(data.esiIpNumber).trim()) : null,
          date_of_joining: data.dateOfJoining ? new Date(data.dateOfJoining) : new Date(),
          date_of_leaving: data.dateOfLeaving ? new Date(data.dateOfLeaving) : null,
          employment_type: data.employmentType || 'full_time',
          status: data.status || 'active',
          department_id: data.departmentId || null,
          designation_id: data.designationId || null,
          branch_id: data.branchId || null,
          reporting_to: data.reportingTo || null,
          probation_end_date: data.probationEndDate ? new Date(data.probationEndDate) : null,
          aadhaar_verification_requested: data.aadhaarVerificationRequested === true,
        },
        include: employeeInclude,
      });
    } catch (error) {
      if (error.code === 'P2002' && String(error.meta?.target || '').includes('employee_code')) {
        throw new Error('DUPLICATE_CODE');
      }
      throw error;
    }

    await writeAuditLog(tx, {
      companyId, userId, ip,
      action: 'create',
      recordId: emp.id,
      newValues: { employeeCode: emp.employee_code, name: `${emp.first_name} ${emp.last_name}` },
    });
    return formatEmployee(emp);
}

const employeeService = {

  list: async (db, companyId, { search, status, type: empType, cursor, limit = 20 } = {}) => {
    const where = { company_id: companyId, deleted_at: null };
    if (status)  where.status          = status;
    if (empType) where.employment_type = empType;

    if (search) {
      logger.debug(`${THEME.ICONS.PROCESS} Searching employees in company ${companyId} for: "${search}"`);
      where.OR = [
        { first_name:     { contains: search, mode: 'insensitive' } },
        { last_name:      { contains: search, mode: 'insensitive' } },
        { work_email:     { contains: search, mode: 'insensitive' } },
        { personal_email: { contains: search, mode: 'insensitive' } },
        { phone:          { contains: search } },
        { employee_code:  { contains: search, mode: 'insensitive' } },
      ];
    }

    const total     = await db.employees.count({ where });
    const employees = await db.employees.findMany({
      where,
      orderBy: { employee_code: 'asc' },
      take:    parseInt(limit, 10) + 1,
      cursor:  cursor ? { id: cursor } : undefined,
      include: {
        department:  { select: { id: true, name: true, company_id: true } },
        designation: { select: { id: true, name: true, company_id: true } },
        branch:      { select: { id: true, name: true, company_id: true } },
      },
    });

    const hasMore    = employees.length > parseInt(limit, 10);
    const data       = hasMore ? employees.slice(0, -1) : employees;
    const nextCursor = hasMore ? data[data.length - 1].id : null;

    return { data: data.map(formatEmployee), pagination: { total, hasMore, cursor: nextCursor } };
  },

  exportList: async (db, companyId, { search, status, type: empType } = {}) => {
    const where = { company_id: companyId, deleted_at: null };
    if (status)  where.status          = status;
    if (empType) where.employment_type = empType;

    if (search) {
      where.OR = [
        { first_name:     { contains: search, mode: 'insensitive' } },
        { last_name:      { contains: search, mode: 'insensitive' } },
        { work_email:     { contains: search, mode: 'insensitive' } },
        { personal_email: { contains: search, mode: 'insensitive' } },
        { phone:          { contains: search } },
        { employee_code:  { contains: search, mode: 'insensitive' } },
      ];
    }

    const employees = await db.employees.findMany({
      where,
      orderBy: { employee_code: 'asc' },
      take:    2000,
      include: {
        department:  { select: { id: true, name: true, company_id: true } },
        designation: { select: { id: true, name: true, company_id: true } },
        branch:      { select: { id: true, name: true, company_id: true } },
        manager:     { select: { id: true, first_name: true, last_name: true, company_id: true } },
      },
    });

    return employees.map(formatEmployee);
  },

  exportWorkbookData: async (db, companyId, { search, status, type: empType, employeeIds } = {}) => {
    const where = { company_id: companyId, deleted_at: null };
    if (Array.isArray(employeeIds)) {
      if (!employeeIds.length) return [];
      where.id = { in: employeeIds };
    }
    if (status) where.status = status;
    if (empType) where.employment_type = empType;
    if (search) {
      where.OR = [
        { first_name: { contains: search, mode: 'insensitive' } },
        { last_name: { contains: search, mode: 'insensitive' } },
        { work_email: { contains: search, mode: 'insensitive' } },
        { personal_email: { contains: search, mode: 'insensitive' } },
        { phone: { contains: search } },
        { employee_code: { contains: search, mode: 'insensitive' } },
      ];
    }
    return db.employees.findMany({
      where,
      orderBy: { employee_code: 'asc' },
      take: 2000,
      include: {
        department: { select: { id: true, name: true, company_id: true } },
        designation: { select: { id: true, name: true, company_id: true } },
        branch: { select: { id: true, name: true, company_id: true } },
        manager: { select: { id: true, first_name: true, last_name: true, employee_code: true, company_id: true } },
        addresses: { where: { deleted_at: null }, orderBy: { address_type: 'asc' } },
        education: { where: { deleted_at: null }, orderBy: { passing_year: 'desc' } },
        family_members: { where: { deleted_at: null }, orderBy: { relationship: 'asc' } },
        prev_employment: { where: { deleted_at: null }, orderBy: { leaving_date: 'desc' } },
      },
    });
  },

  getOne: async (db, companyId, id) => {
    const emp = await db.employees.findFirst({
      where:   { id, company_id: companyId, deleted_at: null },
      include: employeeInclude,
    });
    if (!emp) throw new Error('NOT_FOUND');
    return formatEmployee(emp);
  },

  create: async (db, companyId, data, actor = {}) => db.$transaction((tx) => createEmployeeInTransaction(tx, companyId, data, actor)),

  update: async (db, companyId, id, data, { userId, ip } = {}) => db.$transaction(async (tx) => {
    const lockedEmployee = await tx.$queryRaw`
      SELECT id FROM employees
      WHERE id = ${id} AND company_id = ${companyId} AND deleted_at IS NULL
      FOR UPDATE
    `;
    if (!lockedEmployee.length) throw new Error('NOT_FOUND');
    const emp = await tx.employees.findFirst({
      where: { id, company_id: companyId, deleted_at: null },
    });
    if (!emp) throw new Error('NOT_FOUND');
    validateEmployeeDateInvariants(data, emp);
    if (data.status !== undefined
      && TERMINAL_EMPLOYMENT_STATUSES.has(String(emp.status || '').toLowerCase())
      && !TERMINAL_EMPLOYMENT_STATUSES.has(String(data.status || '').toLowerCase())) {
      throw new Error('INVALID_EMPLOYMENT_STATUS_TRANSITION');
    }
    await assertCompanyReferences(tx, companyId, data, id);

    logger.info(`${THEME.ICONS.PROCESS} Updating employee record: ${emp.employee_code}`);

    const oldSnap = {
      firstName: emp.first_name, lastName: emp.last_name,
      phone: emp.phone, status: emp.status,
      departmentId: emp.department_id, designationId: emp.designation_id,
    };

    const updated = await tx.employees.updateMany({
      where: { id, company_id: companyId, deleted_at: null },
      data: {
        first_name:              data.firstName     ?? emp.first_name,
        last_name:               data.lastName      ?? emp.last_name,
        middle_name:             data.middleName !== undefined ? data.middleName : emp.middle_name,
        father_name:             data.fatherName !== undefined ? data.fatherName : emp.father_name,
        mother_name:             data.motherName !== undefined ? data.motherName : emp.mother_name,
        spouse_name:             data.spouseName !== undefined ? data.spouseName : emp.spouse_name,
        disability_status:       data.disabilityStatus !== undefined ? data.disabilityStatus : emp.disability_status,
        date_of_birth:           data.dateOfBirth !== undefined ? (data.dateOfBirth ? new Date(data.dateOfBirth) : null) : emp.date_of_birth,
        gender:                  data.gender !== undefined ? data.gender : emp.gender,
        marital_status:          data.maritalStatus !== undefined ? data.maritalStatus : emp.marital_status,
        blood_group:             data.bloodGroup !== undefined ? data.bloodGroup : emp.blood_group,
        phone:                   data.phone !== undefined ? data.phone : emp.phone,
        personal_email:          data.personalEmail !== undefined ? data.personalEmail : emp.personal_email,
        work_email:              data.workEmail !== undefined ? data.workEmail : emp.work_email,
        address:                 data.address !== undefined ? data.address : emp.address,
        city:                    data.city !== undefined ? data.city : emp.city,
        state:                   data.state !== undefined ? data.state : emp.state,
        pincode:                 data.pincode !== undefined ? data.pincode : emp.pincode,
        emergency_contact_name:  data.emergencyContactName !== undefined ? data.emergencyContactName : emp.emergency_contact_name,
        emergency_contact_phone: data.emergencyContactPhone !== undefined ? data.emergencyContactPhone : emp.emergency_contact_phone,
        emergency_contact_rel:   data.emergencyContactRel !== undefined ? data.emergencyContactRel : emp.emergency_contact_rel,
        aadhaar_verification_requested: data.aadhaarVerificationRequested !== undefined ? data.aadhaarVerificationRequested === true : emp.aadhaar_verification_requested,
        pan_number:              data.panNumber !== undefined ? (data.panNumber ? encrypt(data.panNumber.toUpperCase()) : null) : emp.pan_number,
        uan_number:              data.uanNumber !== undefined ? (data.uanNumber ? encrypt(String(data.uanNumber).trim()) : null) : emp.uan_number,
        esi_ip_number:           data.esiIpNumber !== undefined ? (data.esiIpNumber ? encrypt(String(data.esiIpNumber).trim()) : null) : emp.esi_ip_number,
        date_of_joining:         data.dateOfJoining !== undefined ? (data.dateOfJoining ? new Date(data.dateOfJoining) : null) : emp.date_of_joining,
        date_of_leaving:         data.dateOfLeaving !== undefined ? (data.dateOfLeaving ? new Date(data.dateOfLeaving) : null) : (data.status === 'terminated' ? (emp.date_of_leaving || new Date()) : emp.date_of_leaving),
        employment_type:         data.employmentType !== undefined ? data.employmentType : emp.employment_type,
        status:                  data.status !== undefined ? data.status : emp.status,
        department_id:           data.departmentId !== undefined ? data.departmentId : emp.department_id,
        designation_id:          data.designationId !== undefined ? data.designationId : emp.designation_id,
        branch_id:               data.branchId !== undefined ? data.branchId : emp.branch_id,
        reporting_to:            data.reportingTo !== undefined ? data.reportingTo : emp.reporting_to,
        probation_end_date:      data.probationEndDate !== undefined ? (data.probationEndDate ? new Date(data.probationEndDate) : null) : emp.probation_end_date,
        confirmation_date:       data.confirmationDate !== undefined ? (data.confirmationDate ? new Date(data.confirmationDate) : null) : emp.confirmation_date,
      },
    });
    if (updated.count !== 1) throw new Error('NOT_FOUND');
    const updatedEmployee = await tx.employees.findFirst({
      where: { id, company_id: companyId, deleted_at: null },
      include: employeeInclude,
    });
    if (!updatedEmployee) throw new Error('NOT_FOUND');

    if (TERMINAL_EMPLOYMENT_STATUSES.has(String(data.status ?? emp.status ?? '').toLowerCase())) {
      await tx.users.updateMany({
        where: { employee_id: id, company_id: companyId, deleted_at: null },
        data: { is_active: false },
      });
    }

    await writeAuditLog(tx, {
      companyId, userId, ip,
      action:    'update',
      recordId:  id,
      oldValues: oldSnap,
      newValues: { firstName: data.firstName, lastName: data.lastName, phone: data.phone, status: data.status },
    });

    return formatEmployee(updatedEmployee);
  }),

  softDelete: async (db, companyId, id, { userId, ip } = {}) => db.$transaction(async (tx) => {
    const emp = await tx.employees.findFirst({
      where: { id, company_id: companyId, deleted_at: null },
    });
    if (!emp) throw new Error('NOT_FOUND');

    logger.warn(`${THEME.ICONS.LOCK} Terminating/Deleting employee: ${emp.employee_code}`);

    const deletedAt = new Date();
    const employeeUpdate = await tx.employees.updateMany({
      where: { id: emp.id, company_id: companyId, deleted_at: null },
      data: { deleted_at: deletedAt, status: 'terminated', date_of_leaving: emp.date_of_leaving || deletedAt },
    });
    if (employeeUpdate.count !== 1) throw new Error('NOT_FOUND');
    // Preserve shift history while closing the Employee's current assignment.
    await tx.employee_shifts.updateMany({
      where: { company_id: companyId, employee_id: emp.id, effective_to: null, deleted_at: null },
      data: { effective_to: deletedAt },
    });
    const result = await tx.employees.findFirst({
      where: { id: emp.id, company_id: companyId },
    });
    await tx.users.updateMany({
      where: { employee_id: id, company_id: companyId, deleted_at: null },
      data: { is_active: false },
    });

    await writeAuditLog(tx, {
      companyId, userId, ip,
      action: 'delete',
      recordId: id,
      oldValues: { name: `${emp.first_name} ${emp.last_name}`, code: emp.employee_code },
    });

    return result;
  }),

  restore: async (db, companyId, id, { userId, ip } = {}) => db.$transaction(async (tx) => {
    const emp = await tx.employees.findFirst({
      where: { id, company_id: companyId, deleted_at: { not: null } },
    });
    if (!emp) throw new Error('NOT_FOUND_OR_NOT_DELETED');

    const existingExit = await tx.employee_exits.findFirst({
      where: { employee_id: id, employee: { company_id: companyId } },
      select: { id: true, status: true, fnf_processed: true },
    });
    if (existingExit) throw new Error('EMPLOYEE_EXIT_COMPLETED');

    logger.info(`${THEME.ICONS.SUCCESS} Restoring employee: ${emp.employee_code}`);
    const employeeUpdate = await tx.employees.updateMany({
      where: { id: emp.id, company_id: companyId, deleted_at: { not: null } },
      data: { deleted_at: null, status: 'active', date_of_leaving: null },
    });
    if (employeeUpdate.count !== 1) throw new Error('NOT_FOUND_OR_NOT_DELETED');
    const result = await tx.employees.findFirst({
      where: { id: emp.id, company_id: companyId, deleted_at: null },
    });
    await writeAuditLog(tx, {
      companyId, userId, ip,
      action: 'restore',
      recordId: id,
      newValues: { name: `${emp.first_name} ${emp.last_name}`, code: emp.employee_code },
    });
    return result;
  }),

  listDeleted: async (db, companyId, { search } = {}) => {
    const where = { company_id: companyId, deleted_at: { not: null } };
    if (search) {
      where.OR = [
        { first_name:    { contains: search, mode: 'insensitive' } },
        { last_name:     { contains: search, mode: 'insensitive' } },
        { employee_code: { contains: search, mode: 'insensitive' } },
      ];
    }
    const rows = await db.employees.findMany({
      where,
      orderBy: { deleted_at: 'desc' },
      take:    100,
      include: {
        department:  { select: { id: true, name: true } },
        designation: { select: { id: true, name: true } },
      },
    });
    return rows.map(formatEmployee);
  },

  unmask: async (db, companyId, id, { userId, ip } = {}) => db.$transaction(async (tx) => {
    const emp = await tx.employees.findFirst({
      where: { id, company_id: companyId, deleted_at: null },
    });
    if (!emp) throw new Error('NOT_FOUND');

    logger.info(`${THEME.ICONS.LOCK} Unmasking sensitive PII for employee: ${emp.employee_code}`);
    const bankAccounts = await tx.employee_bank_accounts.findMany({
      where: { employee_id: id, deleted_at: null },
      select: { id: true, account_number: true, bank_name: true, ifsc_code: true },
    });
    await writeSensitiveAccessAudit(tx, {
      companyId, userId, employeeId: id, recordType: 'employee_sensitive_unmask', ip,
      newValues: { fieldsViewed: ['aadhaar_number', 'pan_number', 'uan_number', 'esi_ip_number', 'bank_account_numbers'] },
    });

    return {
      aadhaarNumber: emp.aadhaar_number ? (decrypt(emp.aadhaar_number) || emp.aadhaar_number) : null,
      panNumber: emp.pan_number ? (decrypt(emp.pan_number) || emp.pan_number) : null,
      uanNumber: emp.uan_number ? (decrypt(emp.uan_number) || emp.uan_number) : null,
      esiIpNumber: emp.esi_ip_number ? (decrypt(emp.esi_ip_number) || emp.esi_ip_number) : null,
      bankAccounts: bankAccounts.map((account) => ({
        id: account.id,
        bankName: account.bank_name,
        ifscCode: account.ifsc_code,
        accountNumber: decrypt(account.account_number) || account.account_number || null,
      })),
    };
  }),

  getPhotoSource: async (db, companyId, id) => {
    const employee = await db.employees.findFirst({
      where: { id, company_id: companyId, deleted_at: null },
      select: { id: true, photo_url: true },
    });
    if (!employee?.photo_url) throw new Error('NOT_FOUND');

    // Historical photos are not exposed until the employee has explicitly consented.
    const activeConsent = await db.employee_photo_consents.findFirst({
      where: { company_id: companyId, employee_id: id, withdrawn_at: null },
      select: { id: true },
    });
    if (!activeConsent) throw new Error('NOT_FOUND');

    if (validateEmployeePhotoObjectKey(companyId, employee.photo_url)) {
      return { storage: 'object', objectName: employee.photo_url };
    }

    // Preserve reads for existing local photos during a controlled future migration.
    const prefix = '/uploads/employees/';
    if (typeof employee.photo_url !== 'string' || !employee.photo_url.startsWith(prefix)) {
      throw new Error('NOT_FOUND');
    }
    const filename = employee.photo_url.slice(prefix.length);
    const allowedName = new RegExp('^photo_' + id + '_[0-9]+\\.(?:jpe?g|png|webp|gif)$', 'i');
    if (!filename || filename !== path.basename(filename) || !allowedName.test(filename)) {
      throw new Error('NOT_FOUND');
    }
    const uploadDir = path.resolve(__dirname, '../../../uploads/employees');
    const filePath = path.resolve(uploadDir, filename);
    if (!filePath.startsWith(uploadDir + path.sep)) throw new Error('NOT_FOUND');
    const stats = await fs.promises.stat(filePath).catch(() => null);
    if (!stats?.isFile() || stats.size <= 0 || stats.size > 5 * 1024 * 1024) {
      throw new Error('NOT_FOUND');
    }
    return { storage: 'local', filePath };
  },

  getPhotoFilePath: async (db, companyId, id) => {
    const employee = await db.employees.findFirst({
      where: { id, company_id: companyId, deleted_at: null },
      select: { id: true, photo_url: true },
    });
    if (!employee?.photo_url) throw new Error('NOT_FOUND');

    const prefix = '/uploads/employees/';
    const storedPath = employee.photo_url;
    if (typeof storedPath !== 'string' || !storedPath.startsWith(prefix)) {
      throw new Error('NOT_FOUND');
    }

    const filename = storedPath.slice(prefix.length);
    const allowedName = new RegExp('^photo_' + id + '_[0-9]+\\.(?:jpe?g|png|webp|gif)$', 'i');
    if (!filename || filename !== path.basename(filename) || !allowedName.test(filename)) {
      throw new Error('NOT_FOUND');
    }

    const uploadDir = path.resolve(__dirname, '../../../uploads/employees');
    const filePath = path.resolve(uploadDir, filename);
    if (!filePath.startsWith(uploadDir + path.sep)) throw new Error('NOT_FOUND');

    const stats = await fs.promises.stat(filePath).catch(() => null);
    if (!stats?.isFile()) throw new Error('NOT_FOUND');
    return filePath;
  },
  getPhotoConsent: async (db, companyId, employeeId) => {
    const consent = await db.employee_photo_consents.findFirst({
      where: { company_id: companyId, employee_id: employeeId, withdrawn_at: null },
      orderBy: { consented_at: 'desc' },
      select: { consented_at: true, notice_version: true },
    });
    return {
      consented: Boolean(consent),
      consentedAt: consent?.consented_at || null,
      noticeVersion: consent?.notice_version || null,
    };
  },

  recordPhotoConsent: async (db, companyId, employeeId, { userId, ip, userAgent, noticeVersion } = {}) => {
    if (noticeVersion !== 'employee-photo-v1') throw new Error('PHOTO_CONSENT_NOTICE_VERSION_REQUIRED');
    const consent = await db.$transaction(async (tx) => {
      const rows = await tx.$queryRaw`
        SELECT id FROM employees
        WHERE id = ${employeeId} AND company_id = ${companyId} AND deleted_at IS NULL
        FOR UPDATE
      `;
      if (!rows.length) throw new Error('NOT_FOUND');
      const active = await tx.employee_photo_consents.findFirst({
        where: { company_id: companyId, employee_id: employeeId, withdrawn_at: null },
      });
      const consent = active || await tx.employee_photo_consents.create({
        data: {
          company_id: companyId,
          employee_id: employeeId,
          notice_version: noticeVersion,
          actor_user_id: userId,
          ip_address: ip || null,
          user_agent: userAgent ? String(userAgent).slice(0, 512) : null,
        },
      });
      await writeEmployeePhotoAudit(tx, {
        companyId, userId, ip, employeeId,
        action: 'employee_photo_consent_granted',
        oldValues: { consented: Boolean(active) },
        newValues: { consented: true, noticeVersion, consentedAt: consent.consented_at },
      });
      return consent;
    });
    return { consented: true, consentedAt: consent.consented_at, noticeVersion: consent.notice_version };
  },

  withdrawPhotoConsent: async (db, companyId, employeeId, { userId, ip } = {}) => {
    const result = await db.$transaction(async (tx) => {
      const rows = await tx.$queryRaw`
        SELECT photo_url FROM employees
        WHERE id = ${employeeId} AND company_id = ${companyId} AND deleted_at IS NULL
        FOR UPDATE
      `;
      if (!rows.length) throw new Error('NOT_FOUND');
      const active = await tx.employee_photo_consents.findFirst({
        where: { company_id: companyId, employee_id: employeeId, withdrawn_at: null },
      });
      if (active) {
        await tx.employee_photo_consents.updateMany({
          where: { id: active.id, company_id: companyId, employee_id: employeeId, withdrawn_at: null },
          data: { withdrawn_at: new Date() },
        });
      }
      await tx.employees.updateMany({
        where: { id: employeeId, company_id: companyId, deleted_at: null },
        data: { photo_url: null },
      });
      const previousPhoto = rows[0].photo_url || null;
      await writeEmployeePhotoAudit(tx, {
        companyId, userId, ip, employeeId,
        action: 'employee_photo_consent_withdrawn',
        oldValues: { consented: Boolean(active), photoPresent: Boolean(previousPhoto) },
        newValues: {
          consented: false,
          photoReferenceCleared: true,
          photoRemovalRequested: Boolean(previousPhoto),
        },
      });
      return { previousPhoto, withdrawn: Boolean(active) };
    });

    const previous = result.previousPhoto;
    if (validateEmployeePhotoObjectKey(companyId, previous)) {
      await minio.deleteFile(previous).catch((error) => {
        logger.error('[Employees/Photo] Consent withdrawn but private object cleanup failed', {
          companyId, employeeId, error: error.message,
        });
        throw new Error('PHOTO_WITHDRAWAL_CLEANUP_FAILED');
      });
    } else if (typeof previous === 'string' && previous.startsWith('/uploads/employees/')) {
      const filename = previous.slice('/uploads/employees/'.length);
      const allowed = new RegExp('^photo_' + employeeId + '_[0-9]+\\.(?:jpe?g|png|webp|gif)$', 'i');
      if (filename === path.basename(filename) && allowed.test(filename)) {
        const uploadDir = path.resolve(__dirname, '../../../uploads/employees');
        const filePath = path.resolve(uploadDir, filename);
        if (filePath.startsWith(uploadDir + path.sep)) {
          await fs.promises.unlink(filePath).catch((error) => {
            if (error.code === 'ENOENT') return;
            logger.error('[Employees/Photo] Consent withdrawn but legacy local-file cleanup failed', {
              companyId, employeeId, error: error.message,
            });
            throw new Error('PHOTO_WITHDRAWAL_CLEANUP_FAILED');
          });
        }
      }
    }
    return { consented: false, photoRemoved: true };
  },

  updatePhoto: async (db, companyId, id, photoPath, { userId, ip } = {}) => {
    if (!validateEmployeePhotoObjectKey(companyId, photoPath)) {
      throw new Error('INVALID_PHOTO_STORAGE_OWNERSHIP');
    }

    const previousPhotoPath = await db.$transaction(async (tx) => {
      const rows = await tx.$queryRaw`
        SELECT photo_url FROM employees
        WHERE id = ${id}
          AND company_id = ${companyId}
          AND deleted_at IS NULL
        FOR UPDATE
      `;
      if (!rows.length) throw new Error('NOT_FOUND');
      const activeConsent = await tx.employee_photo_consents.findFirst({
        where: { company_id: companyId, employee_id: id, withdrawn_at: null },
        select: { id: true },
      });
      if (!activeConsent) throw new Error('EMPLOYEE_PHOTO_CONSENT_REQUIRED');

      await tx.employees.updateMany({
        where: { id, company_id: companyId, deleted_at: null },
        data: { photo_url: photoPath },
      });
      const previousPhoto = rows[0].photo_url;
      await writeEmployeePhotoAudit(tx, {
        companyId, userId, ip, employeeId: id,
        action: 'update',
        oldValues: { photoStorage: validateEmployeePhotoObjectKey(companyId, previousPhoto) ? 'private_minio' : 'legacy_or_empty' },
        newValues: { photoUpdated: true, photoStorage: 'private_minio' },
      });
      return previousPhoto;
    });

    if (previousPhotoPath !== photoPath && validateEmployeePhotoObjectKey(companyId, previousPhotoPath)) {
      await minio.deleteFile(previousPhotoPath).catch((cleanupError) => {
        logger.warn('[Employees/Photo] Failed to clean up replaced private photo', {
          companyId,
          employeeId: id,
          error: cleanupError.message,
        });
      });
    }

    return { photoUrl: photoPath };
  },

  getBankAccounts: async (db, companyId, employeeId, { userId, ip } = {}) => db.$transaction(async (tx) => {
    await lockCompanyEmployee(tx, companyId, employeeId);
    const accounts = await tx.employee_bank_accounts.findMany({
      where: { employee_id: employeeId, deleted_at: null },
      select: { id: true, bank_name: true, account_number: true, ifsc_code: true, account_type: true, is_primary: true },
    });
    await writeSensitiveAccessAudit(tx, {
      companyId, userId, employeeId, recordType: 'employee_bank_accounts',
      newValues: { accountCount: accounts.length }, ip,
    });
    return accounts.map((account) => ({
      id: account.id,
      bank_name: account.bank_name,
      accountMasked: account.account_number ? mask(decrypt(account.account_number) || account.account_number) : null,
      ifsc_code: account.ifsc_code,
      account_type: account.account_type,
      is_primary: account.is_primary,
    }));
  }),

  addBankAccount: async (db, companyId, employeeId, data) => {
    if (!data.bankName?.trim() || !data.accountNumber?.trim() || !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(String(data.ifscCode || '').toUpperCase())) {
      throw new Error('INVALID_BANK_ACCOUNT');
    }
    return db.$transaction(async (tx) => {
      await lockEmployeeBankAccounts(tx, companyId, employeeId);
      if (data.isPrimary !== false) {
        await tx.employee_bank_accounts.updateMany({
          where: { employee_id: employeeId, deleted_at: null },
          data: { is_primary: false },
        });
      }
      return tx.employee_bank_accounts.create({
        data: {
          employee_id: employeeId,
          bank_name: data.bankName.trim(),
          account_number: encrypt(data.accountNumber.trim()),
          ifsc_code: data.ifscCode.toUpperCase(),
          account_type: data.accountType || 'savings',
          is_primary: data.isPrimary !== false,
        },
      });
    }, { isolationLevel: 'Serializable' });
  },

  updateBankAccount: async (db, companyId, employeeId, bankId, data) => {
    if (data.ifscCode !== undefined && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(String(data.ifscCode || '').toUpperCase())) {
      throw new Error('INVALID_BANK_ACCOUNT');
    }
    if (data.accountNumber !== undefined && !String(data.accountNumber || '').trim()) {
      throw new Error('INVALID_BANK_ACCOUNT');
    }
    return db.$transaction(async (tx) => {
      await lockEmployeeBankAccounts(tx, companyId, employeeId);
      const bank = await tx.employee_bank_accounts.findFirst({
        where: { id: bankId, employee_id: employeeId, deleted_at: null },
      });
      if (!bank) throw new Error('NOT_FOUND');
      if (data.isPrimary === true) {
        await tx.employee_bank_accounts.updateMany({
          where: { employee_id: employeeId, id: { not: bankId }, deleted_at: null },
          data: { is_primary: false },
        });
      }
      const updated = await tx.employee_bank_accounts.updateMany({
        where: { id: bankId, employee_id: employeeId, deleted_at: null },
        data: {
          bank_name: data.bankName !== undefined ? data.bankName.trim() : bank.bank_name,
          account_number: data.accountNumber !== undefined ? encrypt(String(data.accountNumber).trim()) : bank.account_number,
          ifsc_code: data.ifscCode !== undefined ? data.ifscCode.toUpperCase() : bank.ifsc_code,
          account_type: data.accountType ?? bank.account_type,
          is_primary: data.isPrimary ?? bank.is_primary,
        },
      });
      if (updated.count !== 1) throw new Error('NOT_FOUND');
      return tx.employee_bank_accounts.findFirst({
        where: { id: bankId, employee_id: employeeId, deleted_at: null },
      });
    }, { isolationLevel: 'Serializable' });
  },

  deleteBankAccount: async (db, companyId, employeeId, bankId) => db.$transaction(async (tx) => {
    await lockEmployeeBankAccounts(tx, companyId, employeeId);
    const bank = await tx.employee_bank_accounts.findFirst({
      where: { id: bankId, employee_id: employeeId, deleted_at: null },
    });
    if (!bank) throw new Error('NOT_FOUND');

    const deleted = await tx.employee_bank_accounts.updateMany({
      where: { id: bankId, employee_id: employeeId, deleted_at: null },
      data: { deleted_at: new Date(), is_primary: false },
    });
    if (deleted.count !== 1) throw new Error('NOT_FOUND');

    if (bank.is_primary) {
      const replacement = await tx.employee_bank_accounts.findFirst({
        where: { employee_id: employeeId, id: { not: bankId }, deleted_at: null },
        orderBy: { created_at: 'desc' },
      });
      if (replacement) {
        await tx.employee_bank_accounts.updateMany({
          where: { id: replacement.id, employee_id: employeeId, deleted_at: null },
          data: { is_primary: true },
        });
      }
    }
    return { deleted: true };
  }),

  getDocuments: async (db, companyId, employeeId, { userId, ip } = {}) => db.$transaction(async (tx) => {
    await lockCompanyEmployee(tx, companyId, employeeId);
    const documents = await tx.employee_documents.findMany({ where: { employee_id: employeeId, deleted_at: null } });
    await writeSensitiveAccessAudit(tx, {
      companyId, userId, employeeId, recordType: 'employee_documents',
      newValues: { documentCount: documents.length }, ip,
    });
    return documents.map((document) => ({
      ...document,
      file_url: validateEmployeeDocumentObjectKey(companyId, document.file_url) ? document.file_url : null,
    }));
  }),


  getCandidateOnboardingDocuments: async (db, companyId, employeeId, { userId, ip } = {}) => {
    const employee = await db.employees.findFirst({
      where: { id: employeeId, company_id: companyId, deleted_at: null },
      select: { id: true },
    });
    if (!employee) throw new Error('NOT_FOUND');

    const rows = await db.candidate_documents.findMany({
      where: { company_id: companyId, employee_id: employeeId },
      orderBy: { created_at: 'desc' },
    });
    const documents = await Promise.all(rows.map(async (row) => {
      const expectedPrefix = `${companyId}/candidate-documents/`;
      if (typeof row.object_key !== 'string' || !row.object_key.startsWith(expectedPrefix)) {
        throw new Error('DOCUMENT_STORAGE_OWNERSHIP_INVALID');
      }
      return {
        id: row.id,
        fileName: row.original_name,
        mimeType: row.mime_type,
        sizeBytes: row.size_bytes,
        uploadedAt: row.created_at,
        source: 'candidate_onboarding',
        downloadUrl: await minio.getPresignedUrl(row.object_key, 300),
      };
    }));

    try {
      await db.audit_logs.create({
        data: {
          company_id: companyId,
          user_id: userId || null,
          module: 'employees',
          action: 'view_sensitive',
          record_id: employeeId,
          record_type: 'candidate_onboarding_documents',
          new_values: JSON.stringify({ documentCount: documents.length }),
          ip_address: ip || null,
        },
      });
    } catch (error) {
      logger.error('[Employees] Failed to audit candidate document access:', { message: error.message });
      throw new Error('DOCUMENT_ACCESS_AUDIT_FAILED');
    }
    return documents;
  },


  addDocument: async (db, companyId, employeeId, data) => {
    if (data.fileUrl && !validateEmployeeDocumentObjectKey(companyId, data.fileUrl)) {
      throw new Error('INVALID_DOCUMENT_STORAGE_OWNERSHIP');
    }
    return db.$transaction(async (tx) => {
      await lockCompanyEmployee(tx, companyId, employeeId);
      return tx.employee_documents.create({
        data: {
          employee: { connect: { id: employeeId } },
          document_type: data.documentType,
          document_name: data.documentName,
          document_number: data.documentNumber || '',
          file_name: data.fileName || '',
          file_url: data.fileUrl || '',
          expiry_date: data.expiryDate ? new Date(data.expiryDate) : null,
          is_verified: false,
        },
      });
    });
  },

  verifyDocument: async (db, companyId, employeeId, docId, actorId, ip = null) => db.$transaction(async (tx) => {
    await lockCompanyEmployee(tx, companyId, employeeId);
    const document = await tx.employee_documents.findFirst({
      where: { id: docId, employee_id: employeeId, deleted_at: null },
      select: { id: true, is_verified: true },
    });
    if (!document) throw new Error('NOT_FOUND');
    if (document.is_verified) throw new Error('DOCUMENT_ALREADY_VERIFIED');

    const updated = await tx.employee_documents.updateMany({
      where: { id: document.id, employee_id: employeeId, is_verified: false, deleted_at: null },
      data: { is_verified: true },
    });
    if (updated.count !== 1) throw new Error('DOCUMENT_VERIFICATION_CONFLICT');

    await tx.audit_logs.create({
      data: {
        company_id: companyId,
        user_id: actorId || null,
        module: 'employees',
        action: 'document_verified',
        record_id: document.id,
        record_type: 'employee_document',
        old_values: JSON.stringify({ is_verified: false }),
        new_values: JSON.stringify({ is_verified: true, employee_id: employeeId }),
        ip_address: ip || null,
      },
    });
    return { id: document.id, isVerified: true, verifiedBy: actorId || null };
  }),

  getDocumentFile: async (db, companyId, employeeId, docId, { userId, ip } = {}) => db.$transaction(async (tx) => {
    await lockCompanyEmployee(tx, companyId, employeeId);
    const document = await tx.employee_documents.findFirst({
      where: { id: docId, employee_id: employeeId, deleted_at: null },
    });
    if (!document) throw new Error('NOT_FOUND');
    await writeSensitiveAccessAudit(tx, {
      companyId, userId, employeeId, recordId: docId, recordType: 'employee_document_download',
      newValues: { access: 'download' }, ip,
    });
    return document;
  }),

  deleteDocument: async (db, companyId, employeeId, docId) => db.$transaction(async (tx) => {
    await lockCompanyEmployee(tx, companyId, employeeId);
    const doc = await tx.employee_documents.findFirst({
      where: { id: docId, employee_id: employeeId, deleted_at: null },
    });
    if (!doc) throw new Error('NOT_FOUND');
    const deleted = await tx.employee_documents.updateMany({
      where: { id: docId, employee_id: employeeId, deleted_at: null },
      data: { deleted_at: new Date() },
    });
    if (deleted.count !== 1) throw new Error('NOT_FOUND');
    return { deleted: true };
  }),

  createLogin: async (db, companyId, employeeId, data, { userId, ip } = {}) => db.$transaction(async (tx) => {
    const emp = await tx.employees.findFirst({
      where: { id: employeeId, company_id: companyId, deleted_at: null },
    });
    if (!emp) throw new Error('NOT_FOUND');
    if (TERMINAL_EMPLOYMENT_STATUSES.has(String(emp.status || '').toLowerCase())) throw new Error('EMPLOYMENT_TERMINATED');

    const existingLogin = await tx.users.findFirst({
      where: { employee_id: employeeId, company_id: companyId, deleted_at: null },
    });
    if (existingLogin) throw new Error('LOGIN_EXISTS');

    logger.info(`${THEME.ICONS.LOCK} Provisioning new login for employee: ${employeeId}`);

    const emailToUse = (data.email?.trim() || emp.work_email || emp.personal_email || '').toLowerCase();
    if (!emailToUse) throw new Error('NO_EMAIL');
    const emailUsed = await tx.users.findFirst({
      where: { email: { equals: emailToUse, mode: 'insensitive' }, deleted_at: null },
    });
    if (emailUsed) throw new Error('EMAIL_EXISTS');

    // Never derive a login credential from Aadhaar/PAN or another employee identifier.
    const tempPassword = crypto.randomBytes(18).toString('base64url');
    const passwordHash = await bcrypt.hash(tempPassword, 12);

    // Never infer an employee's authority from the role with the fewest permissions.
    // Only the seeded system Employee/Staff role is eligible; missing setup fails closed.
    const role = await tx.roles.findFirst({
      where: {
        company_id: companyId,
        name: { in: ['Employee', 'employee', 'Staff', 'staff'] },
        is_system: true,
        deleted_at: null,
      },
    });
    if (!role) throw new Error('NO_ROLE');

    const user = await tx.users.create({
      data: {
        company_id: companyId,
        employee_id: employeeId,
        email: emailToUse,
        password_hash: passwordHash,
        role_id: role.id,
        is_active: true,
        is_first_login: true,
      },
    });

    await tx.employees.updateMany({
      where: { id: employeeId, company_id: companyId, deleted_at: null },
      data: { is_user_created: true },
    });

    await writeAuditLog(tx, {
      companyId, userId, ip,
      action: 'create_login',
      recordId: employeeId,
      newValues: { email: emailToUse, roleId: role.id, roleName: role.name },
    });

    return { userId: user.id, email: emailToUse, tempPassword, roleName: role.name };
  }),

  toggleLogin: async (db, companyId, employeeId) => db.$transaction(async (tx) => {
    const employee = await tx.employees.findFirst({
      where: { id: employeeId, company_id: companyId, deleted_at: null, status: { notIn: [...TERMINAL_EMPLOYMENT_STATUSES] } },
      select: { id: true },
    });
    if (!employee) throw new Error('NOT_FOUND');
    const user = await tx.users.findFirst({
      where: { employee_id: employeeId, company_id: companyId, deleted_at: null },
    });
    if (!user) throw new Error('NO_LOGIN');
    const action = user.is_active ? 'Deactivating' : 'Activating';
    logger.info(`${THEME.ICONS.LOCK} ${action} login access for employee: ${employeeId}`);
    const updated = await tx.users.updateMany({
      where: { id: user.id, company_id: companyId, deleted_at: null, is_active: user.is_active },
      data: { is_active: !user.is_active },
    });
    if (updated.count !== 1) throw new Error('NO_LOGIN');
    return { isActive: !user.is_active };
  }),

  bulkCreateWorkbookEmployees: async (db, companyId, sheets, actor = {}) => {
    const employees = Array.isArray(sheets?.Employees) ? sheets.Employees : [];
    const contacts = Array.isArray(sheets?.ContactDetails) ? sheets.ContactDetails : [];
    const addresses = Array.isArray(sheets?.Addresses) ? sheets.Addresses : [];
    const family = Array.isArray(sheets?.Family) ? sheets.Family : [];
    const education = Array.isArray(sheets?.Education) ? sheets.Education : [];
    const previousEmployment = Array.isArray(sheets?.PreviousEmployment) ? sheets.PreviousEmployment : [];
    const totalRows = employees.length + contacts.length + addresses.length + family.length + education.length + previousEmployment.length;
    if (!employees.length || employees.length > 1000 || totalRows > 5000) throw new Error('INVALID_WORKBOOK_ROWS');

    const normalizeCode = (value) => String(value || '').trim().toLowerCase();
    const asBoolean = (value) => value === true || ['true', '1', 'yes', 'y'].includes(String(value ?? '').trim().toLowerCase());
    const asDate = (value) => value ? new Date(value) : null;
    const asNumber = (value) => value === '' || value === null || value === undefined ? null : Number(value);
    const contactByCode = new Map(contacts.map((row) => [normalizeCode(row.employeeCode), row]));
    const rowsByCode = new Map(employees.map((row) => [normalizeCode(row.employeeCode), row]));
    if (rowsByCode.size !== employees.length || [...rowsByCode.keys()].some((code) => !code)) throw new Error('WORKBOOK_DUPLICATE_EMPLOYEE_CODE');

    return db.$transaction(async (tx) => {
      if (actor.approvalNonce) {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(1, hashtext(${actor.approvalNonce}))::text AS lock_acquired`;
        const priorApproval = await tx.audit_logs.findFirst({
          where: {
            company_id: companyId, module: 'employees', action: 'bulk_import_xlsx',
            new_values: { contains: actor.approvalNonce },
          },
          select: { id: true },
        });
        if (priorApproval) throw new Error('WORKBOOK_APPROVAL_REPLAYED');
      }
      const [departments, designations, branches] = await Promise.all([
        tx.departments.findMany({ where: { company_id: companyId, deleted_at: null }, select: { id: true, name: true } }),
        tx.designations.findMany({ where: { company_id: companyId, deleted_at: null }, select: { id: true, name: true } }),
        tx.branches.findMany({ where: { company_id: companyId, deleted_at: null }, select: { id: true, name: true } }),
      ]);
      const mapByName = (items) => Object.fromEntries(items.map((item) => [String(item.name).trim().toLowerCase(), item.id]));
      const referenceMaps = {
        departments: mapByName(departments),
        designations: mapByName(designations),
        branches: mapByName(branches),
      };

      const ordered = [];
      const visiting = new Set();
      const visited = new Set();
      const visit = (row) => {
        const code = normalizeCode(row.employeeCode);
        if (visiting.has(code)) throw new Error('WORKBOOK_MANAGER_CYCLE');
        if (visited.has(code)) return;
        visiting.add(code);
        const managerCode = normalizeCode(row.managerEmployeeCode);
        if (managerCode && rowsByCode.has(managerCode)) visit(rowsByCode.get(managerCode));
        visiting.delete(code);
        visited.add(code);
        ordered.push(row);
      };
      employees.forEach(visit);

      const externalManagerCodes = [...new Set(employees
        .map((row) => String(row.managerEmployeeCode || '').trim())
        .filter((code) => code && !rowsByCode.has(normalizeCode(code))))];
      const externalManagers = externalManagerCodes.length
        ? await tx.employees.findMany({
          where: { company_id: companyId, employee_code: { in: externalManagerCodes, mode: 'insensitive' }, deleted_at: null, status: 'active' },
          select: { id: true, employee_code: true },
        })
        : [];
      const managerIds = new Map(externalManagers.map((row) => [normalizeCode(row.employee_code), row.id]));
      const employeeIds = new Map();
      const created = [];

      for (const row of ordered) {
        const { departmentId, designationId, branchId } = resolveEmployeeImportReferences(row, referenceMaps);
        const managerCode = normalizeCode(row.managerEmployeeCode);
        const reportingTo = managerCode ? employeeIds.get(managerCode) || managerIds.get(managerCode) : null;
        if (managerCode && !reportingTo) throw new Error('WORKBOOK_MANAGER_REFERENCE_INVALID');
        const contact = contactByCode.get(normalizeCode(row.employeeCode)) || {};
        const employee = await createEmployeeInTransaction(tx, companyId, {
          employeeCode: row.employeeCode,
          firstName: row.firstName,
          lastName: row.lastName,
          middleName: row.middleName || null,
          fatherName: row.fatherName || null,
          motherName: row.motherName || null,
          spouseName: row.spouseName || null,
          dateOfBirth: row.dateOfBirth || null,
          dateOfJoining: row.dateOfJoining || null,
          probationEndDate: row.probationEndDate || null,
          gender: row.gender || null,
          maritalStatus: row.maritalStatus || null,
          bloodGroup: row.bloodGroup || null,
          employmentType: row.employmentType || 'full_time',
          phone: contact.phone || null,
          personalEmail: contact.personalEmail || null,
          workEmail: contact.workEmail || null,
          emergencyContactName: contact.emergencyContactName || null,
          emergencyContactPhone: contact.emergencyContactPhone || null,
          emergencyContactRel: contact.emergencyContactRel || null,
          departmentId,
          designationId,
          branchId,
          reportingTo,
        }, actor);
        employeeIds.set(normalizeCode(row.employeeCode), employee.id);
        created.push(employee);
      }

      const idFor = (row) => {
        const id = employeeIds.get(normalizeCode(row.employeeCode));
        if (!id) throw new Error('WORKBOOK_PARENT_REFERENCE_INVALID');
        return id;
      };

      const addressTypes = new Set();
      for (const row of addresses) {
        const employeeId = idFor(row);
        const key = `${normalizeCode(row.employeeCode)}:${String(row.addressType || '').toLowerCase()}`;
        if (addressTypes.has(key)) throw new Error('WORKBOOK_DUPLICATE_ADDRESS_TYPE');
        addressTypes.add(key);
        await tx.employee_addresses.create({
          data: {
            employee_id: employeeId,
            address_type: row.addressType,
            house_no: row.houseNo || null,
            street: row.street || null,
            village_city: row.villageCity || null,
            district: row.district || null,
            state: row.state || null,
            country: row.country || 'India',
            pincode: row.pincode || null,
          },
        });
      }

      const nomineeTotals = new Map();
      for (const row of family) {
        const employeeId = idFor(row);
        const isNominee = asBoolean(row.isNominee);
        const percentage = asNumber(row.nomineePercentage) || 0;
        if (isNominee) nomineeTotals.set(employeeId, (nomineeTotals.get(employeeId) || 0) + percentage);
        await tx.employee_family.create({
          data: {
            employee_id: employeeId,
            name: row.name,
            relationship: row.relationship,
            date_of_birth: asDate(row.dateOfBirth),
            age: asNumber(row.age),
            gender: row.gender || null,
            is_dependent: asBoolean(row.isDependent),
            is_nominee: isNominee,
            nominee_percentage: percentage,
            nominee_for: row.nomineeFor || null,
            is_minor: asBoolean(row.isMinor),
            guardian_name: row.guardianName || null,
            guardian_relation: row.guardianRelation || null,
            disability_status: asBoolean(row.disabilityStatus),
          },
        });
      }
      for (const total of nomineeTotals.values()) {
        const rounded = Math.round(total * 100) / 100;
        if (rounded !== 0 && Math.abs(rounded - 100) >= 0.01) throw new Error('WORKBOOK_NOMINEE_PERCENTAGE_INVALID');
      }

      for (const row of education) {
        await tx.employee_education.create({
          data: {
            employee_id: idFor(row),
            edu_level: row.eduLevel,
            course_type: row.courseType || null,
            stream_subject: row.streamSubject || null,
            course_name: row.courseName || null,
            institution_name: row.institutionName || null,
            board_university: row.boardUniversity || null,
            passing_year: asNumber(row.passingYear),
            percentage: asNumber(row.percentage),
            grade: row.grade || null,
            roll_number: row.rollNumber || null,
            is_current: asBoolean(row.isCurrent),
          },
        });
      }

      for (const row of previousEmployment) {
        const ctc = asNumber(row.lastCtc);
        await tx.employee_prev_employment.create({
          data: {
            employee_id: idFor(row),
            is_fresher: asBoolean(row.isFresher),
            organization_name: row.organizationName || null,
            designation: row.designation || null,
            department: row.department || null,
            joining_date: asDate(row.joiningDate),
            leaving_date: asDate(row.leavingDate),
            last_ctc: ctc === null ? null : BigInt(Math.round(ctc * 100)),
            reason_for_leaving: row.reasonForLeaving || null,
            reference_name: row.referenceName || null,
            reference_phone: row.referencePhone || null,
          },
        });
      }

      await tx.audit_logs.create({
        data: {
          company_id: companyId,
          user_id: actor.userId || null,
          module: 'employees',
          action: 'bulk_import_xlsx',
          record_type: 'employee',
          new_values: JSON.stringify({
            employees: created.length,
            importedBy: actor.importerUserId || null,
            approvedBy: actor.approverUserId || null,
            workbookDigest: actor.fileDigest || null,
            approvalNonce: actor.approvalNonce || null,
            contactDetails: contacts.length,
            addresses: addresses.length,
            family: family.length,
            education: education.length,
            previousEmployment: previousEmployment.length,
          }),
          ip_address: actor.ip || null,
        },
      });
      return {
        created: created.length,
        sheetCounts: {
          Employees: created.length, ContactDetails: contacts.length, Addresses: addresses.length,
          Family: family.length, Education: education.length, PreviousEmployment: previousEmployment.length,
        },
      };
    }, { isolationLevel: 'Serializable', maxWait: 10000, timeout: 120000 });
  },


  previewWorkbookChanges: async (db, companyId, sheets, mode) => {
    const rows = Array.isArray(sheets?.Employees) ? sheets.Employees : [];
    const codes = rows.map((row) => String(row.employeeCode || '').trim()).filter(Boolean);
    const allMatches = codes.length ? await db.employees.findMany({
      where: { company_id: companyId, employee_code: { in: codes, mode: 'insensitive' } },
      select: { id: true, employee_code: true, deleted_at: true },
    }) : [];
    const byCode = new Map();
    const deletedCodes = new Set();
    for (const employee of allMatches) {
      const key = employee.employee_code.trim().toLowerCase();
      if (employee.deleted_at) {
        deletedCodes.add(key);
        continue;
      }
      if (byCode.has(key)) throw new Error('WORKBOOK_AMBIGUOUS_EMPLOYEE_CODE');
      byCode.set(key, employee);
    }
    const existingCount = codes.filter((code) => byCode.has(code.toLowerCase())).length;
    const missingCount = codes.filter((code) => !byCode.has(code.toLowerCase()) && !deletedCodes.has(code.toLowerCase())).length;
    const errors = rows.flatMap((row, index) => {
      const key = String(row.employeeCode || '').trim().toLowerCase();
      if (deletedCodes.has(key)) return [{
        sheet: 'Employees', row: index + 2, field: 'employeeCode', message: 'This Employee Code belongs to a soft-deleted employee. Restore it through the authorized employee recovery workflow first.',
      }];
      if (mode === 'update-only' && !byCode.has(key)) return [{
        sheet: 'Employees', row: index + 2, field: 'employeeCode', message: 'Employee Code does not match an existing active employee in this company.',
      }];
      if (mode === 'upsert' && byCode.has(key) && row.dateOfJoining) return [{
        sheet: 'Employees', row: index + 2, field: 'dateOfJoining', message: 'Date of Joining cannot be changed for an existing employee through workbook import.',
      }];
      if (mode === 'upsert' && !byCode.has(key) && (!String(row.firstName || '').trim() || !String(row.lastName || '').trim())) return [{
        sheet: 'Employees', row: index + 2, field: 'firstName/lastName', message: 'First Name and Last Name are required when upsert creates a new employee.',
      }];
      return [];
    });
    return { existingCount, missingCount, errors };
  },

  applyWorkbookChanges: async (db, companyId, sheets, mode, actor = {}) => {
    if (!['update-only', 'upsert'].includes(mode)) throw new Error('WORKBOOK_INVALID_MODE');
    const employees = Array.isArray(sheets?.Employees) ? sheets.Employees : [];
    const contacts = Array.isArray(sheets?.ContactDetails) ? sheets.ContactDetails : [];
    const addresses = Array.isArray(sheets?.Addresses) ? sheets.Addresses : [];
    const family = Array.isArray(sheets?.Family) ? sheets.Family : [];
    const education = Array.isArray(sheets?.Education) ? sheets.Education : [];
    const previousEmployment = Array.isArray(sheets?.PreviousEmployment) ? sheets.PreviousEmployment : [];
    const totalRows = employees.length + contacts.length + addresses.length + family.length + education.length + previousEmployment.length;
    if (!employees.length || employees.length > 1000 || totalRows > 5000) throw new Error('INVALID_WORKBOOK_ROWS');
    const normalizeCode = (value) => String(value || '').trim().toLowerCase();
    const blank = (value) => value === undefined || value === null || (typeof value === 'string' && value.trim() === '');
    const bool = (value) => value === true || ['true', '1', 'yes', 'y'].includes(String(value ?? '').trim().toLowerCase());
    const date = (value) => blank(value) ? null : (value instanceof Date ? value : new Date(value));
    const number = (value) => blank(value) ? null : Number(value);
    const present = (value, transform = (item) => item) => blank(value) ? undefined : transform(value);
    const codes = employees.map((row) => String(row.employeeCode || '').trim());
    const codeKeys = codes.map(normalizeCode);
    if (codeKeys.some((code) => !code) || new Set(codeKeys).size !== codeKeys.length) throw new Error('WORKBOOK_DUPLICATE_EMPLOYEE_CODE');
    const assertUniqueChildKeys = (rows, keyFor) => {
      const seen = new Set();
      for (const row of rows) {
        if (!blank(row.recordId)) continue;
        const key = keyFor(row);
        if (seen.has(key)) throw new Error('WORKBOOK_DUPLICATE_CHILD_KEY');
        seen.add(key);
      }
    };
    assertUniqueChildKeys(addresses, (row) => normalizeCode(row.employeeCode) + ':' + String(row.addressType || '').trim().toLowerCase());
    assertUniqueChildKeys(family, (row) => normalizeCode(row.employeeCode) + ':' + String(row.name || '').trim().toLowerCase() + ':' + String(row.relationship || '').trim().toLowerCase());
    assertUniqueChildKeys(education, (row) => [
      normalizeCode(row.employeeCode), String(row.eduLevel || '').trim().toLowerCase(),
      String(row.institutionName || '').trim().toLowerCase(), String(row.courseName || '').trim().toLowerCase(),
      String(row.passingYear || '').trim(),
    ].join(':'));
    assertUniqueChildKeys(previousEmployment, (row) => [
      normalizeCode(row.employeeCode), String(row.organizationName || '').trim().toLowerCase(),
      String(row.joiningDate || '').trim(),
    ].join(':'));


    return db.$transaction(async (tx) => {
      const approvalAction = mode === 'update-only' ? 'bulk_update_xlsx' : 'bulk_upsert_xlsx';
      if (actor.approvalNonce) {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(1, hashtext(${actor.approvalNonce}))::text AS lock_acquired`;
        const priorApproval = await tx.audit_logs.findFirst({
          where: {
            company_id: companyId, module: 'employees', action: approvalAction,
            new_values: { contains: actor.approvalNonce },
          },
          select: { id: true },
        });
        if (priorApproval) throw new Error('WORKBOOK_APPROVAL_REPLAYED');
      }
      const allEmployeeMatches = await tx.employees.findMany({
        where: { company_id: companyId, employee_code: { in: codes, mode: 'insensitive' } },
      });
      if (allEmployeeMatches.some((employee) => employee.deleted_at)) throw new Error('WORKBOOK_SOFT_DELETED_EMPLOYEE_CODE');
      const existingRows = allEmployeeMatches;
      const existingByCode = new Map();
      for (const employee of existingRows) {
        const key = normalizeCode(employee.employee_code);
        if (existingByCode.has(key)) throw new Error('WORKBOOK_AMBIGUOUS_EMPLOYEE_CODE');
        existingByCode.set(key, employee);
      }
      if (mode === 'update-only' && codeKeys.some((code) => !existingByCode.has(code))) throw new Error('WORKBOOK_UPDATE_TARGET_MISSING');

      const [departments, designations, branches] = await Promise.all([
        tx.departments.findMany({ where: { company_id: companyId, deleted_at: null }, select: { id: true, name: true } }),
        tx.designations.findMany({ where: { company_id: companyId, deleted_at: null }, select: { id: true, name: true } }),
        tx.branches.findMany({ where: { company_id: companyId, deleted_at: null }, select: { id: true, name: true } }),
      ]);
      const mapByName = (items) => Object.fromEntries(items.map((item) => [String(item.name).trim().toLowerCase(), item.id]));
      const referenceMaps = { departments: mapByName(departments), designations: mapByName(designations), branches: mapByName(branches) };
      const contactByCode = new Map(contacts.map((row) => [normalizeCode(row.employeeCode), row]));
      const rowsByCode = new Map(employees.map((row) => [normalizeCode(row.employeeCode), row]));
      const visiting = new Set();
      const visited = new Set();
      const ordered = [];
      const visit = (row) => {
        const code = normalizeCode(row.employeeCode);
        if (visiting.has(code)) throw new Error('WORKBOOK_MANAGER_CYCLE');
        if (visited.has(code)) return;
        visiting.add(code);
        const managerCode = normalizeCode(row.managerEmployeeCode);
        if (managerCode && rowsByCode.has(managerCode)) visit(rowsByCode.get(managerCode));
        visiting.delete(code);
        visited.add(code);
        ordered.push(row);
      };
      employees.forEach(visit);

      const employeeIds = new Map(Array.from(existingByCode.entries()).map(([code, row]) => [code, row.id]));
      const touchedEmployeeIds = new Set();
      let created = 0;
      let updated = 0;
      for (const row of ordered) {
        const code = normalizeCode(row.employeeCode);
        const existing = existingByCode.get(code);
        const contact = contactByCode.get(code) || {};
        const refs = resolveEmployeeImportReferences(row, referenceMaps);
        if (!existing) {
          const employee = await createEmployeeInTransaction(tx, companyId, {
            employeeCode: row.employeeCode, firstName: row.firstName, lastName: row.lastName,
            middleName: row.middleName || null, fatherName: row.fatherName || null,
            motherName: row.motherName || null, spouseName: row.spouseName || null,
            dateOfBirth: row.dateOfBirth || null, dateOfJoining: row.dateOfJoining || null,
            probationEndDate: row.probationEndDate || null, gender: row.gender || null,
            maritalStatus: row.maritalStatus || null, bloodGroup: row.bloodGroup || null,
            employmentType: row.employmentType || 'full_time',
            phone: contact.phone || null, personalEmail: contact.personalEmail || null,
            workEmail: contact.workEmail || null, emergencyContactName: contact.emergencyContactName || null,
            emergencyContactPhone: contact.emergencyContactPhone || null, emergencyContactRel: contact.emergencyContactRel || null,
            departmentId: refs.departmentId, designationId: refs.designationId, branchId: refs.branchId,
          }, actor);
          employeeIds.set(code, employee.id);
          touchedEmployeeIds.add(employee.id);
          created++;
          continue;
        }
        if (!blank(row.dateOfJoining)) throw new Error('WORKBOOK_JOINING_DATE_IMMUTABLE');
        const patch = {};
        const assign = (field, column, transform = (value) => value) => {
          if (!blank(row[column])) patch[field] = transform(row[column]);
        };
        assign('first_name', 'firstName');
        assign('last_name', 'lastName');
        assign('middle_name', 'middleName');
        assign('father_name', 'fatherName');
        assign('mother_name', 'motherName');
        assign('spouse_name', 'spouseName');
        assign('date_of_birth', 'dateOfBirth', date);
        assign('gender', 'gender');
        assign('marital_status', 'maritalStatus');
        assign('blood_group', 'bloodGroup');
        assign('employment_type', 'employmentType');
        assign('probation_end_date', 'probationEndDate', date);
        if (!blank(row.departmentName)) patch.department_id = refs.departmentId;
        if (!blank(row.designationName)) patch.designation_id = refs.designationId;
        if (!blank(row.branchName)) patch.branch_id = refs.branchId;
        if (!blank(contact.phone)) patch.phone = contact.phone;
        if (!blank(contact.personalEmail)) patch.personal_email = contact.personalEmail;
        if (!blank(contact.workEmail)) patch.work_email = contact.workEmail;
        if (!blank(contact.emergencyContactName)) patch.emergency_contact_name = contact.emergencyContactName;
        if (!blank(contact.emergencyContactPhone)) patch.emergency_contact_phone = contact.emergencyContactPhone;
        if (!blank(contact.emergencyContactRel)) patch.emergency_contact_rel = contact.emergencyContactRel;
        if (Object.keys(patch).length) {
          validateEmployeeDateInvariants({
            dateOfBirth: patch.date_of_birth,
            probationEndDate: patch.probation_end_date,
          }, existing);
          const result = await tx.employees.updateMany({
            where: { id: existing.id, company_id: companyId, deleted_at: null }, data: patch,
          });
          if (result.count !== 1) throw new Error('WORKBOOK_UPDATE_TARGET_MISSING');
          updated++;
        }
        employeeIds.set(code, existing.id);
        touchedEmployeeIds.add(existing.id);
      }

      const managerCodes = Array.from(new Set(employees.map((row) => String(row.managerEmployeeCode || '').trim()).filter(Boolean)));
      const externalManagerCodes = managerCodes.filter((code) => !employeeIds.has(normalizeCode(code)));
      const externalManagers = externalManagerCodes.length ? await tx.employees.findMany({
        where: { company_id: companyId, employee_code: { in: externalManagerCodes, mode: 'insensitive' }, deleted_at: null, status: 'active' },
        select: { id: true, employee_code: true },
      }) : [];
      const managerIds = new Map(externalManagers.map((row) => [normalizeCode(row.employee_code), row.id]));
      for (const row of employees) {
        if (blank(row.managerEmployeeCode)) continue;
        const employeeId = employeeIds.get(normalizeCode(row.employeeCode));
        const managerId = employeeIds.get(normalizeCode(row.managerEmployeeCode)) || managerIds.get(normalizeCode(row.managerEmployeeCode));
        if (!managerId || managerId === employeeId) throw new Error('WORKBOOK_MANAGER_REFERENCE_INVALID');
        await assertCompanyReferences(tx, companyId, { reportingTo: managerId }, employeeId);
        const result = await tx.employees.updateMany({
          where: { id: employeeId, company_id: companyId, deleted_at: null }, data: { reporting_to: managerId },
        });
        if (result.count !== 1) throw new Error('WORKBOOK_UPDATE_TARGET_MISSING');
      }

      const idFor = (row) => {
        const id = employeeIds.get(normalizeCode(row.employeeCode));
        if (!id) throw new Error('WORKBOOK_PARENT_REFERENCE_INVALID');
        return id;
      };
      const writeChildRows = async ({ rows, model, mapData, naturalWhere }) => {
        let count = 0;
        for (const row of rows) {
          const employeeId = idFor(row);
          if (!blank(row.recordId)) {
            const existing = await tx[model].findFirst({
              where: { id: row.recordId, employee_id: employeeId, deleted_at: null }, select: { id: true },
            });
            if (!existing) throw new Error('WORKBOOK_CHILD_RECORD_NOT_FOUND');
            const result = await tx[model].updateMany({
              where: { id: existing.id, employee_id: employeeId, deleted_at: null }, data: mapData(row),
            });
            if (result.count !== 1) throw new Error('WORKBOOK_CHILD_RECORD_NOT_FOUND');
          } else {
            if (mode === 'update-only') throw new Error('WORKBOOK_CHILD_RECORD_ID_REQUIRED');
            let matched = null;
            if (naturalWhere) {
              const matches = await tx[model].findMany({
                where: { employee_id: employeeId, deleted_at: null, ...naturalWhere(row) }, select: { id: true }, take: 2,
              });
              if (matches.length > 1) throw new Error('WORKBOOK_CHILD_MATCH_AMBIGUOUS');
              if (matches.length === 1) matched = matches[0];
            }
            if (matched) {
              const result = await tx[model].updateMany({
                where: { id: matched.id, employee_id: employeeId, deleted_at: null }, data: mapData(row),
              });
              if (result.count !== 1) throw new Error('WORKBOOK_CHILD_RECORD_NOT_FOUND');
            } else {
              await tx[model].create({ data: { employee_id: employeeId, ...mapData(row) } });
            }
          }
          touchedEmployeeIds.add(employeeId);
          count++;
        }
        return count;
      };

      const addressCount = await writeChildRows({
        rows: addresses, model: 'employee_addresses',
        naturalWhere: (row) => ({ address_type: row.addressType }),
        mapData: (row) => ({
          address_type: row.addressType, house_no: present(row.houseNo), street: present(row.street),
          village_city: present(row.villageCity), district: present(row.district),
          state: present(row.state), country: present(row.country), pincode: present(row.pincode),
        }),
      });
      const familyCount = await writeChildRows({
        rows: family, model: 'employee_family',
        naturalWhere: (row) => ({ name: row.name, relationship: row.relationship }),
        mapData: (row) => ({
          name: row.name, relationship: row.relationship, date_of_birth: present(row.dateOfBirth, date),
          age: present(row.age, number), gender: present(row.gender), is_dependent: present(row.isDependent, bool),
          is_nominee: present(row.isNominee, bool), nominee_percentage: present(row.nomineePercentage, number),
          nominee_for: present(row.nomineeFor), is_minor: present(row.isMinor, bool),
          guardian_name: present(row.guardianName), guardian_relation: present(row.guardianRelation),
          disability_status: present(row.disabilityStatus, bool),
        }),
      });
      const educationCount = await writeChildRows({
        rows: education, model: 'employee_education',
        naturalWhere: (row) => ({
          edu_level: row.eduLevel, institution_name: row.institutionName || null,
          course_name: row.courseName || null, passing_year: number(row.passingYear),
        }),
        mapData: (row) => ({
          edu_level: row.eduLevel, course_type: present(row.courseType), stream_subject: present(row.streamSubject),
          course_name: present(row.courseName), institution_name: present(row.institutionName),
          board_university: present(row.boardUniversity), passing_year: present(row.passingYear, number),
          percentage: present(row.percentage, number), grade: present(row.grade), roll_number: present(row.rollNumber),
          is_current: present(row.isCurrent, bool),
        }),
      });
      const previousEmploymentCount = await writeChildRows({
        rows: previousEmployment, model: 'employee_prev_employment',
        naturalWhere: (row) => ({ organization_name: row.organizationName || null, joining_date: date(row.joiningDate) }),
        mapData: (row) => {
          const ctc = number(row.lastCtc);
          return {
            is_fresher: present(row.isFresher, bool), organization_name: present(row.organizationName),
            designation: present(row.designation), department: present(row.department),
            joining_date: present(row.joiningDate, date), leaving_date: present(row.leavingDate, date),
            last_ctc: blank(row.lastCtc) ? undefined : BigInt(Math.round(ctc * 100)),
            reason_for_leaving: present(row.reasonForLeaving), reference_name: present(row.referenceName),
            reference_phone: present(row.referencePhone),
          };
        },
      });

      for (const employeeId of touchedEmployeeIds) {
        const nominees = await tx.employee_family.findMany({
          where: { employee_id: employeeId, is_nominee: true, deleted_at: null },
          select: { nominee_percentage: true },
        });
        const total = Math.round(nominees.reduce((sum, row) => sum + (row.nominee_percentage || 0), 0) * 100) / 100;
        if (total !== 0 && Math.abs(total - 100) >= 0.01) throw new Error('WORKBOOK_NOMINEE_PERCENTAGE_INVALID');
      }

      await tx.audit_logs.create({
        data: {
          company_id: companyId, user_id: actor.userId || null, module: 'employees',
          action: mode === 'update-only' ? 'bulk_update_xlsx' : 'bulk_upsert_xlsx',
          record_type: 'employee',
          new_values: JSON.stringify({
            mode, created, updated, contactDetails: contacts.length, addresses: addressCount,
            family: familyCount, education: educationCount, previousEmployment: previousEmploymentCount,
            approvedBy: actor.approverUserId || null, importedBy: actor.importerUserId || null,
            workbookDigest: actor.fileDigest || null, approvalNonce: actor.approvalNonce || null,
          }),
          ip_address: actor.ip || null,
        },
      });
      return {
        created, updated,
        sheetCounts: {
          Employees: employees.length, ContactDetails: contacts.length, Addresses: addressCount,
          Family: familyCount, Education: educationCount, PreviousEmployment: previousEmploymentCount,
        },
      };
    }, { isolationLevel: 'Serializable', maxWait: 10000, timeout: 120000 });
  },

  bulkImport: async (db, companyId, rows, { userId, ip } = {}) => {
    const results = { success: 0, failed: 0, errors: [] };

    logger.info(`${THEME.ICONS.DOWNLOAD} Starting bulk import for ${rows.length} records`);

    const [depts, desigs, branches] = await Promise.all([
      db.departments.findMany({
        where: { company_id: companyId, deleted_at: null },
        select: { id: true, name: true },
      }),
      db.designations.findMany({
        where: { company_id: companyId, deleted_at: null },
        select: { id: true, name: true },
      }),
      db.branches.findMany({
        where: { company_id: companyId, deleted_at: null },
        select: { id: true, name: true },
      }),
    ]);

    const deptMap   = Object.fromEntries(depts.map(d    => [d.name.toLowerCase().trim(), d.id]));
    const desigMap  = Object.fromEntries(desigs.map(d   => [d.name.toLowerCase().trim(), d.id]));
    const branchMap = Object.fromEntries(branches.map(b => [b.name.toLowerCase().trim(), b.id]));

    for (const row of rows) {
      try {
        const { departmentId, designationId, branchId } = resolveEmployeeImportReferences(row, {
          departments: deptMap,
          designations: desigMap,
          branches: branchMap,
        });

        await employeeService.create(db, companyId, {
          employeeCode:           row.employeeCode        || null,
          firstName:              row.firstName,
          lastName:               row.lastName,
          middleName:             row.middleName           || null,
          fatherName:             row.fatherName           || null,
          motherName:             row.motherName           || null,
          spouseName:             row.spouseName           || null,
          disabilityStatus:       row.disabilityStatus === 'true' || row.disabilityStatus === '1' || false,
          dateOfBirth:            row.dateOfBirth          || null,
          gender:                 row.gender               || null,
          maritalStatus:          row.maritalStatus        || null,
          bloodGroup:             row.bloodGroup           || null,
          phone:                  row.phone,
          personalEmail:          row.personalEmail || row.email || null,
          workEmail:              row.workEmail             || null,
          emergencyContactName:   row.emergencyContactName  || null,
          emergencyContactPhone:  row.emergencyContactPhone || null,
          emergencyContactRel:    row.emergencyContactRel   || null,
          aadhaarVerificationRequested: row.aadhaarVerificationRequested === true || ['true', '1', 'yes', 'y'].includes(String(row.aadhaarVerificationRequested || '').trim().toLowerCase()),
          panNumber:              row.panNumber             || null,
          uanNumber:              row.uanNumber             || null,
          esiIpNumber:            row.esiIpNumber           || null,
          dateOfJoining:          row.dateOfJoining,
          employmentType:         row.employmentType        || 'full_time',
          status:                 row.status               || 'active',
          probationEndDate:       row.probationEndDate      || null,
          departmentId,
          designationId,
          branchId,
        }, { userId, ip });

        results.success++;
      } catch (e) {
        results.failed++;
        results.errors.push({
          row:   row._rowNum || row.firstName || '?',
          name:  `${row.firstName || ''} ${row.lastName || ''}`.trim(),
          error: e.message,
        });
      }
    }

    await writeAuditLog(db, {
      companyId, userId, ip,
      action:     'bulk_import',
      recordType: 'employee',
      newValues:  { total: rows.length, success: results.success, failed: results.failed },
    });

    logger.info(`${THEME.ICONS.SUCCESS} Bulk import finished: ${results.success} succeeded, ${results.failed} failed`);
    return results;
  },

  getDepartments: async (db, companyId) =>
    db.departments.findMany({
      where:   { company_id: companyId, is_active: true, deleted_at: null },
      orderBy: { name: 'asc' },
      select:  { id: true, name: true },
    }),

  getDesignations: async (db, companyId) =>
    db.designations.findMany({
      where:   { company_id: companyId, is_active: true, deleted_at: null },
      orderBy: { name: 'asc' },
      select:  { id: true, name: true },
    }),

  getBranches: async (db, companyId) =>
    db.branches.findMany({
      where:   { company_id: companyId, is_active: true, deleted_at: null },
      orderBy: { name: 'asc' },
      select:  { id: true, name: true },
    }),

  getManagers: async (db, companyId) =>
    db.employees.findMany({
      where:   { company_id: companyId, status: { not: 'terminated' }, deleted_at: null },
      orderBy: { first_name: 'asc' },
      select:  { id: true, first_name: true, last_name: true, employee_code: true },
    }),

  validateEmployeeDateInvariants,
};
module.exports = employeeService;
