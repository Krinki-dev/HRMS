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

  getOne: async (db, companyId, id) => {
    const emp = await db.employees.findFirst({
      where:   { id, company_id: companyId, deleted_at: null },
      include: employeeInclude,
    });
    if (!emp) throw new Error('NOT_FOUND');
    return formatEmployee(emp);
  },

  create: async (db, companyId, data, { userId, ip } = {}) => db.$transaction(async (tx) => {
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
  }),

  update: async (db, companyId, id, data, { userId, ip } = {}) => db.$transaction(async (tx) => {
    const emp = await tx.employees.findFirst({
      where: { id, company_id: companyId, deleted_at: null },
    });
    if (!emp) throw new Error('NOT_FOUND');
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

    if (data.status === 'terminated') {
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

    const employeeUpdate = await tx.employees.updateMany({
      where: { id: emp.id, company_id: companyId, deleted_at: null },
      data: { deleted_at: new Date(), status: 'terminated', date_of_leaving: emp.date_of_leaving || new Date() },
    });
    if (employeeUpdate.count !== 1) throw new Error('NOT_FOUND');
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

  restore: async (db, companyId, id, { userId, ip } = {}) => {
    const emp = await db.employees.findFirst({
      where: { id, company_id: companyId, deleted_at: { not: null } },
    });
    if (!emp) throw new Error('NOT_FOUND_OR_NOT_DELETED');

    logger.info(`${THEME.ICONS.SUCCESS} Restoring employee: ${emp.employee_code}`);

    const employeeUpdate = await db.employees.updateMany({
      where: { id: emp.id, company_id: companyId, deleted_at: { not: null } },
      data: { deleted_at: null, status: 'active' },
    });
    if (employeeUpdate.count !== 1) throw new Error('NOT_FOUND_OR_NOT_DELETED');
    const result = await db.employees.findFirst({
      where: { id: emp.id, company_id: companyId, deleted_at: null },
    });

    await writeAuditLog(db, {
      companyId, userId, ip,
      action:    'restore',
      recordId:  id,
      newValues: { name: `${emp.first_name} ${emp.last_name}`, code: emp.employee_code },
    });

    return result;
  },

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

  unmask: async (db, companyId, id, { userId, ip } = {}) => {
    const emp = await db.employees.findFirst({
      where: { id, company_id: companyId, deleted_at: null },
    });
    if (!emp) throw new Error('NOT_FOUND');

    logger.info(`${THEME.ICONS.LOCK} Unmasking sensitive PII for employee: ${emp.employee_code}`);

    const bankAccounts = await db.employee_bank_accounts.findMany({
      where: { employee_id: id, deleted_at: null },
      select: { id: true, account_number: true, bank_name: true, ifsc_code: true },
    });
    await writeAuditLog(db, {
      companyId, userId, ip,
      action: 'view_sensitive',
      recordId: id,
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
  },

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
      if (active) return active;
      return tx.employee_photo_consents.create({
        data: {
          company_id: companyId,
          employee_id: employeeId,
          notice_version: noticeVersion,
          actor_user_id: userId,
          ip_address: ip || null,
          user_agent: userAgent ? String(userAgent).slice(0, 512) : null,
        },
      });
    });
    await writeAuditLog(db, {
      companyId, userId, ip, action: 'employee_photo_consent_granted',
      recordId: employeeId, newValues: { noticeVersion, consentedAt: consent.consented_at },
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
      return { previousPhoto: rows[0].photo_url, withdrawn: Boolean(active) };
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
      const allowed = new RegExp('^photo_' + employeeId + '_[0-9]+\\.(?:jpe?g|png|webp|gif)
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
      return rows[0].photo_url;
    });

    await writeAuditLog(db, {
      companyId, userId, ip,
      action: 'update',
      recordId: id,
      oldValues: { photoStorage: validateEmployeePhotoObjectKey(companyId, previousPhotoPath) ? 'private_minio' : 'legacy_or_empty' },
      newValues: { photoUpdated: true, photoStorage: 'private_minio' },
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

  getBankAccounts: async (db, companyId, employeeId) => db.$transaction(async (tx) => {
    await lockCompanyEmployee(tx, companyId, employeeId);
    return tx.employee_bank_accounts.findMany({ where: { employee_id: employeeId, deleted_at: null } });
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

  getDocuments: async (db, companyId, employeeId) => db.$transaction(async (tx) => {
    await lockCompanyEmployee(tx, companyId, employeeId);
    const documents = await tx.employee_documents.findMany({ where: { employee_id: employeeId, deleted_at: null } });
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

  getDocumentFile: async (db, companyId, employeeId, docId) => db.$transaction(async (tx) => {
    await lockCompanyEmployee(tx, companyId, employeeId);
    const document = await tx.employee_documents.findFirst({
      where: { id: docId, employee_id: employeeId, deleted_at: null },
    });
    if (!document) throw new Error('NOT_FOUND');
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

    let role = await tx.roles.findFirst({
      where: { company_id: companyId, name: { in: ['Employee', 'employee', 'Staff', 'staff'] }, deleted_at: null },
    });
    if (!role) {
      const allRoles = await tx.roles.findMany({
        where: { company_id: companyId, deleted_at: null },
      });
      if (!allRoles.length) throw new Error('NO_ROLE');
      role = allRoles.sort((a, b) => {
        const countPerms = (r) => {
          try {
            const p = typeof r.permissions === 'string' ? JSON.parse(r.permissions) : r.permissions;
            return Object.values(p).reduce((sum, module) => sum + Object.values(module).filter(Boolean).length, 0);
          } catch { return 999; }
        };
        return countPerms(a) - countPerms(b);
      })[0];
    }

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
      where: { id: employeeId, company_id: companyId, deleted_at: null, status: { not: 'terminated' } },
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
};
module.exports = employeeService;
, 'i');
      if (filename === path.basename(filename) && allowed.test(filename)) {
        const uploadDir = path.resolve(__dirname, '../../../uploads/employees');
        const filePath = path.resolve(uploadDir, filename);
        if (filePath.startsWith(uploadDir + path.sep)) {
          await fs.promises.unlink(filePath).catch((error) => {
            if (error.code !== 'ENOENT') throw error;
          });
        }
      }
    }
    await writeAuditLog(db, {
      companyId, userId, ip, action: 'employee_photo_consent_withdrawn',
      recordId: employeeId,
      newValues: { photoRemoved: true, consentWithdrawn: result.withdrawn },
    });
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
      return rows[0].photo_url;
    });

    await writeAuditLog(db, {
      companyId, userId, ip,
      action: 'update',
      recordId: id,
      oldValues: { photoStorage: validateEmployeePhotoObjectKey(companyId, previousPhotoPath) ? 'private_minio' : 'legacy_or_empty' },
      newValues: { photoUpdated: true, photoStorage: 'private_minio' },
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

  getBankAccounts: async (db, companyId, employeeId) => db.$transaction(async (tx) => {
    await lockCompanyEmployee(tx, companyId, employeeId);
    return tx.employee_bank_accounts.findMany({ where: { employee_id: employeeId, deleted_at: null } });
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

  getDocuments: async (db, companyId, employeeId) => db.$transaction(async (tx) => {
    await lockCompanyEmployee(tx, companyId, employeeId);
    const documents = await tx.employee_documents.findMany({ where: { employee_id: employeeId, deleted_at: null } });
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

  getDocumentFile: async (db, companyId, employeeId, docId) => db.$transaction(async (tx) => {
    await lockCompanyEmployee(tx, companyId, employeeId);
    const document = await tx.employee_documents.findFirst({
      where: { id: docId, employee_id: employeeId, deleted_at: null },
    });
    if (!document) throw new Error('NOT_FOUND');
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

    let role = await tx.roles.findFirst({
      where: { company_id: companyId, name: { in: ['Employee', 'employee', 'Staff', 'staff'] }, deleted_at: null },
    });
    if (!role) {
      const allRoles = await tx.roles.findMany({
        where: { company_id: companyId, deleted_at: null },
      });
      if (!allRoles.length) throw new Error('NO_ROLE');
      role = allRoles.sort((a, b) => {
        const countPerms = (r) => {
          try {
            const p = typeof r.permissions === 'string' ? JSON.parse(r.permissions) : r.permissions;
            return Object.values(p).reduce((sum, module) => sum + Object.values(module).filter(Boolean).length, 0);
          } catch { return 999; }
        };
        return countPerms(a) - countPerms(b);
      })[0];
    }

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
      where: { id: employeeId, company_id: companyId, deleted_at: null, status: { not: 'terminated' } },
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
};
module.exports = employeeService;
