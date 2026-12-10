const svc  = require('./employees.service');
const emailSvc = require('../../shared/utils/emailService');
const eventNotifier = require('../notifications/event-notifier.service');
const logger = require('../../shared/utils/logger');
const { sendSuccess, sendError, ERROR_CODES } = require('../../shared/utils/response');
const { EMPLOYEE_WORKBOOK_SCHEMA } = require('./employee-workbook.schema');
const { buildEmployeeWorkbook } = require('./employeeWorkbookXlsx');
const { parseEmployeeWorkbook } = require('./employeeWorkbookXlsx');
const { validateWorkbookData } = require('../../shared/import-export/workbookSchema');
const crypto = require('crypto');
const { findKycById } = require('../../shared/utils/centralDb');
const { resolveCentralTenantId } = require('../../shared/utils/tenantResolver');
const candidateVerification = require('../recruitment/candidateVerification.service');

const wrap = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (e) {
    if (e.message === 'NOT_FOUND')
      return sendError(res, ERROR_CODES.NOT_FOUND,  'Employee not found.', 404);
    if (e.message === 'NOT_FOUND_OR_NOT_DELETED')
      return sendError(res, ERROR_CODES.NOT_FOUND,  'Employee not found in deleted records.', 404);
    if (e.message === 'DUPLICATE_CODE')
      return sendError(res, ERROR_CODES.VALIDATION, 'Employee code already exists. Leave blank for auto-generation.', 400);
    if (e.message === 'NO_EMAIL')
      return sendError(res, ERROR_CODES.VALIDATION, 'No email found for this employee. Add an email first.', 400);
    if (e.message === 'EMAIL_EXISTS')
      return sendError(res, ERROR_CODES.DUPLICATE,  'This email is already used by another login account.', 409);
    if (e.message === 'LOGIN_EXISTS')
      return sendError(res, ERROR_CODES.DUPLICATE,  'This employee already has a login account.', 409);
    if (e.message === 'NO_ROLE')
      return sendError(res, ERROR_CODES.SERVER,     'No role configured. Ask admin to create an Employee role.', 500);
    if (e.message === 'NO_LOGIN')
      return sendError(res, ERROR_CODES.NOT_FOUND,  'No login account found for this employee.', 404);
    console.error('[Employees]', e.message, '\n', e.stack);
    sendError(res, ERROR_CODES.SERVER,
      process.env.NODE_ENV === 'development'
        ? `Server error: ${e.message}`
        : 'Something went wrong. Check server logs.',
      500);
  }
};

const actor = (req) => ({ userId: req.user?.id, ip: req.ip });

module.exports = {

  list: wrap(async (req, res) => {
    const result = await svc.list(req.db, req.user.companyId, req.query);
    res.json({ success: true, ...result });
  }),

  getOne: wrap(async (req, res) => {
    sendSuccess(res, await svc.getOne(req.db, req.user.companyId, req.params.id));
  }),

  createVerificationLink: wrap(async (req, res) => {
    const host = req.get('host');
    if (!host) return sendError(res, ERROR_CODES.VALIDATION, 'Tenant host is required.', 400);
    const scheme = process.env.NODE_ENV === 'production' ? 'https' : req.protocol;
    res.set('Cache-Control', 'no-store');
    res.set('Referrer-Policy', 'no-referrer');
    const result = await candidateVerification.issueEmployeeVerificationLink({
      db: req.db,
      companyId: req.user.companyId,
      centralTenantId: resolveCentralTenantId(req),
      employeeId: req.params.id,
      issuedBy: req.user.id,
      baseUrl: `${scheme}://${host}`,
    });
    sendSuccess(res, result, 'Employee verification link created. Share it directly with the employee.', 201);
  }),

  revokeVerificationLink: wrap(async (req, res) => {
    const revoked = await candidateVerification.revokeEmployeeVerificationLink({
      db: req.db,
      companyId: req.user.companyId,
      centralTenantId: resolveCentralTenantId(req),
      employeeId: req.params.id,
    });
    sendSuccess(res, { revoked }, 'Unused employee verification link revoked.');
  }),

  create: wrap(async (req, res) => {
    const { firstName, lastName } = req.body;
    if (!firstName?.trim()) return sendError(res, ERROR_CODES.VALIDATION, 'First name is required.', 400);
    if (!lastName?.trim())  return sendError(res, ERROR_CODES.VALIDATION, 'Last name is required.', 400);
    const created = await svc.create(req.db, req.user.companyId, req.body, actor(req));
    eventNotifier.notifyEmployeeCreated({
      db: req.db,
      tenantId: req.user.centralTenantId,
      companyId: req.user.companyId,
      employee: created,
      actorLabel: req.user?.email,
    }).catch((err) => logger.warn('[Employees/Create] Notification failed', { error: err.message }));
    sendSuccess(res, created, 'Employee created.', 201);
  }),

  update: wrap(async (req, res) => {
    const updated = await svc.update(req.db, req.user.companyId, req.params.id, req.body, actor(req));
    eventNotifier.notifyEmployeeUpdated({
      db: req.db,
      tenantId: req.user.centralTenantId,
      companyId: req.user.companyId,
      employee: updated,
      actorLabel: req.user?.email,
    }).catch((err) => logger.warn('[Employees/Update] Notification failed', { error: err.message }));
    sendSuccess(res, updated, 'Employee updated.');
  }),

  softDelete: wrap(async (req, res) => {
    await svc.softDelete(req.db, req.user.companyId, req.params.id, actor(req));
    sendSuccess(res, null, 'Employee removed.');
  }),

  restore: wrap(async (req, res) => {
    await svc.restore(req.db, req.user.companyId, req.params.id, actor(req));
    sendSuccess(res, null, 'Employee restored.');
  }),

  listDeleted: wrap(async (req, res) => {
    sendSuccess(res, await svc.listDeleted(req.db, req.user.companyId, req.query));
  }),

  unmask: wrap(async (req, res) => {
    sendSuccess(res, await svc.unmask(req.db, req.user.companyId, req.params.id, actor(req)));
  }),

  uploadPhoto: wrap(async (req, res) => {
    if (!req.file) return sendError(res, ERROR_CODES.VALIDATION, 'No file uploaded.', 400);
    const photoPath = `/uploads/employees/${req.file.filename}`;
    sendSuccess(res, await svc.updatePhoto(req.db, req.user.companyId, req.params.id, photoPath, actor(req)), 'Photo updated.');
  }),

  getBankAccounts: wrap(async (req, res) => {
    sendSuccess(res, await svc.getBankAccounts(req.db, req.user.companyId, req.params.id));
  }),
  addBankAccount: wrap(async (req, res) => {
    if (!req.body.bankName || !req.body.accountNumber)
      return sendError(res, ERROR_CODES.VALIDATION, 'Bank name and account number are required.', 400);
    sendSuccess(res, await svc.addBankAccount(req.db, req.user.companyId, req.params.id, req.body), 'Bank account added.');
  }),
  updateBankAccount: wrap(async (req, res) => {
    sendSuccess(res, await svc.updateBankAccount(req.db, req.user.companyId, req.params.id, req.params.bid, req.body), 'Updated.');
  }),
  deleteBankAccount: wrap(async (req, res) => {
    await svc.deleteBankAccount(req.db, req.user.companyId, req.params.id, req.params.bid);
    sendSuccess(res, null, 'Bank account removed.');
  }),

  getDocuments: wrap(async (req, res) => {
    sendSuccess(res, await svc.getDocuments(req.db, req.user.companyId, req.params.id));
  }),
  addDocument: wrap(async (req, res) => {
    if (!req.body.documentType || !req.body.documentName)
      return sendError(res, ERROR_CODES.VALIDATION, 'Document type and name are required.', 400);
    sendSuccess(res, await svc.addDocument(req.db, req.user.companyId, req.params.id, req.body), 'Document added.');
  }),
  deleteDocument: wrap(async (req, res) => {
    await svc.deleteDocument(req.db, req.user.companyId, req.params.id, req.params.did);
    sendSuccess(res, null, 'Document removed.');
  }),

  createLogin: wrap(async (req, res) => {
    const loginResult = await svc.createLogin(req.db, req.user.companyId, req.params.id, req.body, actor(req));

    const loginUrl = process.env.FRONTEND_URL
      || (req.tenant?.subdomain
        ? `https://${req.tenant.subdomain}.syntern.in/login`
        : 'http://localhost:5173/login');

    try {
      await emailSvc.sendWelcome(req.db, req.user.companyId, {
        name:         loginResult.email,
        email:        loginResult.email,
        tempPassword: loginResult.tempPassword,
        loginUrl,
      });
    } catch (err) {
      logger.error('[Employees/CreateLogin] Welcome email failed', { error: err.message, email: loginResult.email });
    }

    eventNotifier.notifyEmployeeLoginProvisioned({
      db: req.db,
      tenantId: req.user.centralTenantId,
      companyId: req.user.companyId,
      employeeId: req.params.id,
      loginEmail: loginResult.email,
      actorLabel: req.user?.email,
    }).catch((err) => logger.warn('[Employees/CreateLogin] Notification failed', { error: err.message }));

    sendSuccess(res, loginResult, 'Login created and welcome email triggered.');
  }),
  toggleLogin: wrap(async (req, res) => {
    const result = await svc.toggleLogin(req.db, req.user.companyId, req.params.id);
    eventNotifier.notifyEmployeeLoginToggled({
      db: req.db,
      tenantId: req.user.centralTenantId,
      companyId: req.user.companyId,
      employeeId: req.params.id,
      isActive: result.isActive,
      actorLabel: req.user?.email,
    }).catch((err) => logger.warn('[Employees/ToggleLogin] Notification failed', { error: err.message }));
    sendSuccess(res, result, 'Login status updated.');
  }),

  bulkImport: wrap(async (req, res) => {
    const { rows } = req.body;

    if (!rows)               return sendError(res, ERROR_CODES.VALIDATION, 'Missing "rows" array in request body.', 400);
    if (!Array.isArray(rows)) return sendError(res, ERROR_CODES.VALIDATION, '"rows" must be an array.', 400);
    if (rows.length === 0)    return sendError(res, ERROR_CODES.VALIDATION, 'No rows provided.', 400);

    const MAX_ROWS = 1000;
    if (rows.length > MAX_ROWS)
      return sendError(res, ERROR_CODES.VALIDATION, `Too many rows. Maximum ${MAX_ROWS}, got ${rows.length}.`, 400);

    const errors = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (!row.firstName?.toString().trim()) errors.push(`Row ${i + 1}: firstName is required`);
      if (!row.lastName?.toString().trim())  errors.push(`Row ${i + 1}: lastName is required`);
      if (errors.length >= 5) break;
    }
    if (errors.length > 0)
      return sendError(res, ERROR_CODES.VALIDATION, `Validation errors: ${errors.join('; ')}`, 400);

    const result = await svc.bulkImport(req.db, req.user.companyId, rows, actor(req));
    sendSuccess(res, result, `Imported ${result.success} employees successfully.`, 201);
  }),

  previewWorkbookImport: wrap(async (req, res) => {
    if (!req.file?.buffer) return sendError(res, ERROR_CODES.VALIDATION, 'Select an .xlsx workbook to preview.', 400);
    try {
      const parsed = parseEmployeeWorkbook(req.file.buffer, EMPLOYEE_WORKBOOK_SCHEMA);
      const mode = String(req.body?.mode || 'create-only');
      const validation = validateWorkbookData(EMPLOYEE_WORKBOOK_SCHEMA, parsed.sheets, { mode });
      const requireAadhaarVerification = ['true', '1', 'yes'].includes(String(req.body?.requireAadhaarVerification || '').toLowerCase());
      const errors = [...validation.errors];
      const identityRows = parsed.sheets.IdentityVerification || [];
      const verifiedRefs = new Map(identityRows.map((row) => [
        String(row.employeeCode || '').trim().toLowerCase(),
        String(row.kycReferenceId || '').trim(),
      ]));
      if (requireAadhaarVerification) {
        for (const employee of parsed.sheets.Employees || []) {
          const code = String(employee.employeeCode || '').trim();
          if (!verifiedRefs.get(code.toLowerCase())) errors.push({
            sheet: 'IdentityVerification', row: 0, field: 'kycReferenceId',
            message: `Server-side Aadhaar verification reference is required for employee ${code}`,
          });
        }
      }
      if (identityRows.length) {
        const centralTenantId = resolveCentralTenantId(req);
        if (!centralTenantId) {
          errors.push({ sheet: 'IdentityVerification', row: 0, field: 'kycReferenceId', message: 'Central tenant context is unavailable.' });
        } else {
          const seenKycRefs = new Set();
          for (let index = 0; index < identityRows.length; index += 1) {
            const row = identityRows[index];
            const reference = String(row.kycReferenceId || '').trim();
            if (!reference) continue;
            if (seenKycRefs.has(reference.toLowerCase())) {
              errors.push({ sheet: 'IdentityVerification', row: index + 2, field: 'kycReferenceId', message: 'A KYC reference cannot be assigned to multiple employees.' });
              continue;
            }
            seenKycRefs.add(reference.toLowerCase());
            try {
              const record = await findKycById(centralTenantId, reference);
              if (!record || !record.signature_verified_at || !record.signature_certificate_fingerprint) {
                errors.push({ sheet: 'IdentityVerification', row: index + 2, field: 'kycReferenceId', message: 'KYC reference is missing or does not have trusted UIDAI signature verification evidence.' });
              } else if (record.employee_id) {
                errors.push({ sheet: 'IdentityVerification', row: index + 2, field: 'kycReferenceId', message: 'KYC reference is already linked to an employee.' });
              }
            } catch {
              errors.push({ sheet: 'IdentityVerification', row: index + 2, field: 'kycReferenceId', message: 'KYC reference could not be verified for this tenant.' });
            }
          }
        }
      }
      const fileDigest = crypto.createHash('sha256').update(req.file.buffer).digest('hex');
      const limitedErrors = errors.slice(0, 500);
      sendSuccess(res, {
        valid: errors.length === 0,
        mode,
        requireAadhaarVerification,
        rowCount: validation.rowCount,
        sheetCounts: Object.fromEntries(Object.entries(parsed.sheets).map(([name, rows]) => [name, rows.length])),
        errorCount: errors.length,
        errors: limitedErrors,
        fileDigest,
      }, errors.length === 0 ? 'Workbook preview is valid. No records have been changed.' : 'Workbook contains validation errors. No records have been changed.');
    } catch (error) {
      return sendError(res, ERROR_CODES.VALIDATION, error.message || 'Invalid XLSX workbook.', 400);
    }
  }),

  downloadWorkbookExport: wrap(async (req, res) => {
    const where = { company_id: req.user.companyId, deleted_at: null };
    if (req.query.status) where.status = req.query.status;
    if (req.query.type) where.employment_type = req.query.type;
    if (req.query.search) {
      where.OR = [
        { first_name: { contains: req.query.search, mode: 'insensitive' } },
        { last_name: { contains: req.query.search, mode: 'insensitive' } },
        { employee_code: { contains: req.query.search, mode: 'insensitive' } },
        { personal_email: { contains: req.query.search, mode: 'insensitive' } },
        { work_email: { contains: req.query.search, mode: 'insensitive' } },
      ];
    }

    const employees = await req.db.employees.findMany({
      where,
      orderBy: { employee_code: 'asc' },
      take: 2000,
      include: {
        department: { select: { name: true } },
        designation: { select: { name: true } },
        branch: { select: { name: true } },
        manager: { select: { employee_code: true } },
        addresses: {
          where: { deleted_at: null },
          select: { id: true, address_type: true, house_no: true, street: true, village_city: true, district: true, state: true, country: true, pincode: true },
        },
        family_members: {
          where: { deleted_at: null },
          select: { id: true, name: true, relationship: true, date_of_birth: true, age: true, gender: true, is_dependent: true, is_nominee: true, nominee_percentage: true, nominee_for: true, is_minor: true, guardian_name: true, guardian_relation: true, disability_status: true },
        },
        education: {
          where: { deleted_at: null },
          select: { id: true, edu_level: true, course_type: true, stream_subject: true, course_name: true, institution_name: true, board_university: true, passing_year: true, percentage: true, grade: true, roll_number: true, is_current: true },
        },
        prev_employment: {
          where: { deleted_at: null },
          select: { id: true, is_fresher: true, organization_name: true, designation: true, department: true, joining_date: true, leaving_date: true, last_ctc: true, reason_for_leaving: true, reference_name: true, reference_phone: true },
        },
      },
    });

    const dateOnly = (value) => value ? new Date(value).toISOString().slice(0, 10) : '';
    const sheets = {
      Employees: employees.map((e) => ({
        employeeCode: e.employee_code, firstName: e.first_name, lastName: e.last_name,
        middleName: e.middle_name, fatherName: e.father_name, motherName: e.mother_name,
        spouseName: e.spouse_name, disabilityStatus: e.disability_status,
        dateOfBirth: dateOnly(e.date_of_birth),
        dateOfJoining: dateOnly(e.date_of_joining), dateOfLeaving: dateOnly(e.date_of_leaving),
        probationEndDate: dateOnly(e.probation_end_date), confirmationDate: dateOnly(e.confirmation_date),
        gender: e.gender, maritalStatus: e.marital_status, bloodGroup: e.blood_group,
        employmentType: e.employment_type, status: e.status,
        departmentName: e.department?.name || '', designationName: e.designation?.name || '',
        branchName: e.branch?.name || '', managerEmployeeCode: e.manager?.employee_code || '',
      })),
      IdentityVerification: employees.map((e) => ({
        employeeCode: e.employee_code,
        kycReferenceId: e.central_kyc_id || '',
        aadhaarVerificationRequested: e.aadhaar_verification_requested ? 'true' : 'false',
      })),
      ContactDetails: employees.map((e) => ({
        employeeCode: e.employee_code, phone: e.phone, personalEmail: e.personal_email,
        workEmail: e.work_email, emergencyContactName: e.emergency_contact_name,
        emergencyContactPhone: e.emergency_contact_phone, emergencyContactRel: e.emergency_contact_rel,
      })),
      Addresses: employees.flatMap((e) => e.addresses.map((a) => ({
        recordId: a.id, employeeCode: e.employee_code, addressType: a.address_type,
        houseNo: a.house_no, street: a.street, villageCity: a.village_city,
        district: a.district, state: a.state, country: a.country, pincode: a.pincode,
      }))),
      Family: employees.flatMap((e) => e.family_members.map((m) => ({
        recordId: m.id, employeeCode: e.employee_code, name: m.name,
        relationship: m.relationship, dateOfBirth: dateOnly(m.date_of_birth), age: m.age,
        gender: m.gender, isDependent: m.is_dependent, isNominee: m.is_nominee,
        nomineePercentage: m.nominee_percentage, nomineeFor: m.nominee_for,
        isMinor: m.is_minor, guardianName: m.guardian_name, guardianRelation: m.guardian_relation,
        disabilityStatus: m.disability_status,
      }))),
      Education: employees.flatMap((e) => e.education.map((ed) => ({
        recordId: ed.id, employeeCode: e.employee_code, eduLevel: ed.edu_level,
        courseType: ed.course_type, streamSubject: ed.stream_subject, courseName: ed.course_name,
        institutionName: ed.institution_name, boardUniversity: ed.board_university,
        passingYear: ed.passing_year, percentage: ed.percentage, grade: ed.grade,
        rollNumber: ed.roll_number, isCurrent: ed.is_current,
      }))),
      PreviousEmployment: employees.flatMap((e) => e.prev_employment.map((p) => ({
        recordId: p.id, employeeCode: e.employee_code, isFresher: p.is_fresher,
        organizationName: p.organization_name, designation: p.designation,
        department: p.department, joiningDate: dateOnly(p.joining_date),
        leavingDate: dateOnly(p.leaving_date), lastCtc: p.last_ctc == null ? '' : String(p.last_ctc),
        reasonForLeaving: p.reason_for_leaving, referenceName: p.reference_name,
        referencePhone: p.reference_phone,
      }))),
    };
    const workbook = buildEmployeeWorkbook(EMPLOYEE_WORKBOOK_SCHEMA, sheets);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="employees_export.xlsx"');
    res.setHeader('Content-Length', workbook.length);
    res.setHeader('Cache-Control', 'no-store');
    res.send(workbook);
  }),

  downloadWorkbookTemplate: (req, res) => {
    const workbook = buildEmployeeWorkbook(EMPLOYEE_WORKBOOK_SCHEMA);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="employees_import_template.xlsx"');
    res.setHeader('Content-Length', workbook.length);
    res.send(workbook);
  },

  downloadTemplate: (req, res) => {
    const headers = [
      'employeeCode', 'firstName', 'lastName', 'middleName',
      'phone', 'personalEmail', 'workEmail',
      'dateOfJoining', 'employmentType', 'status',
      'dateOfBirth', 'gender', 'maritalStatus', 'bloodGroup',
      'fatherName', 'motherName', 'spouseName',
      'emergencyContactName', 'emergencyContactPhone', 'emergencyContactRel',
      'departmentName', 'designationName', 'branchName',
      'probationEndDate',
    ];
    const example = [
      '', 'Ravi', 'Sharma', 'Kumar',
      '9876543210', 'ravi@gmail.com', 'ravi@company.com',
      '2024-01-15', 'full_time', 'active',
      '1990-05-15', 'male', 'married', 'B+',
      'Ram Sharma', 'Sita Sharma', 'Priya Sharma',
      'Anil Sharma', '9999888877', 'Father',
      'Engineering', 'Software Engineer', 'Head Office',
      '',
    ].join(',');
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="employee_import_template.csv"');
    res.send(headers.join(',') + '\n' + example);
  },

  downloadExportCsv: wrap(async (req, res) => {
    const { search, status, type } = req.query;
    const employees = await svc.exportList(req.db, req.user.companyId, { search, status, type });
    const headers = [
      'employeeCode', 'firstName', 'lastName', 'middleName',
      'phone', 'personalEmail', 'workEmail',
      'dateOfJoining', 'employmentType', 'status',
      'dateOfBirth', 'gender', 'maritalStatus', 'bloodGroup',
      'departmentName', 'designationName', 'branchName',
      'managerName', 'reportingTo',
    ];

    const escapeCsv = (value) => {
      const text = value == null ? '' : String(value);
      return `"${text.replace(/"/g, '""')}"`;
    };

    const rows = employees.map((employee) => {
      const managerName = employee.manager ? `${employee.manager.firstName || ''} ${employee.manager.lastName || ''}`.trim() : '';
      const row = {
        employeeCode:   employee.employeeCode,
        firstName:      employee.firstName,
        lastName:       employee.lastName,
        middleName:     employee.middleName,
        phone:          employee.phone,
        personalEmail:  employee.personalEmail,
        workEmail:      employee.workEmail,
        dateOfJoining:  employee.dateOfJoining,
        employmentType: employee.employmentType,
        status:         employee.status,
        dateOfBirth:    employee.dateOfBirth,
        gender:         employee.gender,
        maritalStatus:  employee.maritalStatus,
        bloodGroup:     employee.bloodGroup,
        departmentName: employee.department?.name || '',
        designationName:employee.designation?.name || '',
        branchName:     employee.branch?.name || '',
        managerName,
        reportingTo:    employee.reportingTo || '',
      };
      return headers.map((field) => escapeCsv(row[field])).join(',');
    });

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="employees.csv"');
    res.send([headers.join(','), ...rows].join('\n'));
  }),

  getDepartments:  wrap(async (req, res) => sendSuccess(res, await svc.getDepartments(req.db, req.user.companyId))),
  getDesignations: wrap(async (req, res) => sendSuccess(res, await svc.getDesignations(req.db, req.user.companyId))),
  getBranches:     wrap(async (req, res) => sendSuccess(res, await svc.getBranches(req.db, req.user.companyId))),
  getManagers:     wrap(async (req, res) => sendSuccess(res, await svc.getManagers(req.db, req.user.companyId))),
};

