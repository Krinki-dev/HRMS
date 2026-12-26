'use strict';

const { sendSuccess, sendError, ERROR_CODES } = require('../../shared/utils/response');
const eventNotifier = require('../notifications/event-notifier.service');
const { applyEmployeeProfileUpdateRequest } = require('./employees.extended.service');
const employeeService = require('./employees.service');

function parseRequestValues(logEntry) {
  try {
    const value = JSON.parse(logEntry.new_values || '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

function respondToDecisionError(res, error, operation) {
  if (error.message === 'UPDATE_REQUEST_NOT_FOUND') {
    return sendError(res, ERROR_CODES.NOT_FOUND, 'Request not found.', 404);
  }
  if (error.message === 'UPDATE_REQUEST_ALREADY_DECIDED') {
    return sendError(res, ERROR_CODES.CONFLICT, 'This update request has already been decided.', 409);
  }
  if (error.message === 'INVALID_EMPLOYMENT_DATE') {
    return sendError(res, ERROR_CODES.VALIDATION, 'Employee date of birth and joining/leaving/probation dates must follow valid chronology.', 400);
  }
  if (error.message === 'EMPLOYEE_NOT_FOUND_FOR_COMPANY') {
    return sendError(res, ERROR_CODES.NOT_FOUND, 'Employee not found.', 404);
  }
  console.error(`[UpdateRequest.${operation}]`, error.message);
  return sendError(res, ERROR_CODES.SERVER, 'Employee update request could not be processed.', 500);
}

exports.submit = async (req, res) => {
  try {
    const db = req.db;
    const { id: employeeId } = req.params;
    const requestedBy = req.user.id;
    const companyId = req.user.companyId;

    // This endpoint is the employee self-service request path, not an HR proxy
    // for editing another employee. Bind the target to the signed employee link.
    if (!req.user.employeeId || req.user.employeeId !== employeeId) {
      return sendError(res, ERROR_CODES.FORBIDDEN, 'You can submit profile changes only for your own employee record.', 403);
    }

    const emp = await db.employees.findFirst({
      where: { id: employeeId, company_id: companyId, deleted_at: null },
      select: { id: true, first_name: true, last_name: true, employee_code: true },
    });
    if (!emp) return sendError(res, ERROR_CODES.NOT_FOUND, 'Employee not found.', 404);

    await db.audit_logs.create({
      data: {
        company_id: companyId,
        user_id: requestedBy,
        module: 'employees',
        action: 'update_request',
        record_id: employeeId,
        record_type: 'employee',
        new_values: JSON.stringify({
          ...req.body,
          _meta: {
            requestedBy,
            employeeName: `${emp.first_name} ${emp.last_name}`,
            employeeCode: emp.employee_code,
            submittedAt: new Date().toISOString(),
            status: 'pending',
          },
        }),
        ip_address: req.ip || null,
      },
    });

    return sendSuccess(res, null, 'Update request submitted. HR will review and approve changes.');
  } catch (error) {
    console.error('[UpdateRequest.submit]', error.message);
    return sendError(res, ERROR_CODES.SERVER, 'Failed to submit employee update request.', 500);
  }
};

exports.listPending = async (req, res) => {
  try {
    const companyId = req.user.companyId;
    const rows = await req.db.audit_logs.findMany({
      where: { company_id: companyId, module: 'employees', action: 'update_request' },
      orderBy: { created_at: 'desc' },
      take: 50,
    });

    const requests = rows.map((row) => {
      const data = parseRequestValues(row);
      return {
        requestId: row.id,
        employeeId: row.record_id,
        requestedBy: row.user_id,
        submittedAt: row.created_at,
        employeeName: data._meta?.employeeName || 'Unknown',
        employeeCode: data._meta?.employeeCode || '',
        status: data._meta?.status || 'pending',
        changes: data,
      };
    });

    return sendSuccess(res, requests);
  } catch (error) {
    console.error('[UpdateRequest.listPending]', error.message);
    return sendError(res, ERROR_CODES.SERVER, 'Failed to load employee update requests.', 500);
  }
};

exports.approve = async (req, res) => {
  const { requestId } = req.params;
  const companyId = req.user.companyId;
  const actorId = req.user.id;
  let employeeId;

  try {
    await req.db.$transaction(async (tx) => {
      const logEntry = await tx.audit_logs.findFirst({
        where: { id: requestId, company_id: companyId, action: 'update_request' },
      });
      if (!logEntry) throw new Error('UPDATE_REQUEST_NOT_FOUND');

      const data = parseRequestValues(logEntry);
      employeeId = logEntry.record_id;
      const { _meta, personal, localAddr, permAddr, education, family, prevEmp, ...rest } = data;
      const updateData = personal || rest;
      const updated = JSON.stringify({
        ...data,
        _meta: {
          ...(data._meta || {}),
          status: 'approved',
          approvedBy: actorId,
          approvedAt: new Date().toISOString(),
        },
      });

      // Claim the pending request before applying the employee mutation. The
      // conditional action predicate serializes concurrent approve/reject calls.
      const claimed = await tx.audit_logs.updateMany({
        where: { id: requestId, company_id: companyId, action: 'update_request' },
        data: { new_values: updated, action: 'update_approved' },
      });
      if (claimed.count !== 1) throw new Error('UPDATE_REQUEST_ALREADY_DECIDED');

      if (updateData && Object.keys(updateData).length > 0) {
        if (updateData.dateOfBirth !== undefined) {
          const employeeDates = await tx.employees.findFirst({
            where: { id: employeeId, company_id: companyId, deleted_at: null },
            select: { date_of_birth: true, date_of_joining: true, date_of_leaving: true, probation_end_date: true, confirmation_date: true },
          });
          if (!employeeDates) throw new Error('EMPLOYEE_NOT_FOUND_FOR_COMPANY');
          employeeService.validateEmployeeDateInvariants(updateData, employeeDates);
        }
        const employeeUpdate = await tx.employees.updateMany({
          where: { id: employeeId, company_id: companyId, deleted_at: null },
          data: {
            ...(updateData.firstName !== undefined && { first_name: updateData.firstName }),
            ...(updateData.lastName !== undefined && { last_name: updateData.lastName }),
            ...(updateData.middleName !== undefined && { middle_name: updateData.middleName }),
            ...(updateData.fatherName !== undefined && { father_name: updateData.fatherName }),
            ...(updateData.motherName !== undefined && { mother_name: updateData.motherName }),
            ...(updateData.spouseName !== undefined && { spouse_name: updateData.spouseName }),
            ...(updateData.phone !== undefined && { phone: updateData.phone }),
            ...(updateData.personalEmail !== undefined && { personal_email: updateData.personalEmail }),
            ...(updateData.workEmail !== undefined && { work_email: updateData.workEmail }),
            ...(updateData.dateOfBirth !== undefined && { date_of_birth: updateData.dateOfBirth ? new Date(updateData.dateOfBirth) : null }),
            ...(updateData.gender !== undefined && { gender: updateData.gender }),
            ...(updateData.maritalStatus !== undefined && { marital_status: updateData.maritalStatus }),
            ...(updateData.bloodGroup !== undefined && { blood_group: updateData.bloodGroup }),
            ...(updateData.emergencyContactName !== undefined && { emergency_contact_name: updateData.emergencyContactName }),
            ...(updateData.emergencyContactPhone !== undefined && { emergency_contact_phone: updateData.emergencyContactPhone }),
            ...(updateData.emergencyContactRel !== undefined && { emergency_contact_rel: updateData.emergencyContactRel }),
          },
        });
        if (employeeUpdate.count !== 1) throw new Error('EMPLOYEE_NOT_FOUND_FOR_COMPANY');
      }

      await applyEmployeeProfileUpdateRequest(tx, companyId, employeeId, {
        localAddr, permAddr, education, family, prevEmp,
      });
    });

    eventNotifier.notifyEmployeeUpdateRequestDecision({
      db: req.db,
      tenantId: req.user.centralTenantId,
      companyId,
      requestId,
      decision: 'approved',
    }).catch(() => {});

    return sendSuccess(res, null, 'Update request approved and applied.');
  } catch (error) {
    return respondToDecisionError(res, error, 'approve');
  }
};

exports.reject = async (req, res) => {
  const { requestId } = req.params;
  const companyId = req.user.companyId;
  const actorId = req.user.id;

  try {
    await req.db.$transaction(async (tx) => {
      const logEntry = await tx.audit_logs.findFirst({
        where: { id: requestId, company_id: companyId, action: 'update_request' },
      });
      if (!logEntry) throw new Error('UPDATE_REQUEST_NOT_FOUND');

      const data = parseRequestValues(logEntry);
      const updated = JSON.stringify({
        ...data,
        _meta: {
          ...(data._meta || {}),
          status: 'rejected',
          rejectedBy: actorId,
          rejectedAt: new Date().toISOString(),
          reason: String(req.body?.reason || '').slice(0, 2000),
        },
      });

      const claimed = await tx.audit_logs.updateMany({
        where: { id: requestId, company_id: companyId, action: 'update_request' },
        data: { new_values: updated, action: 'update_rejected' },
      });
      if (claimed.count !== 1) throw new Error('UPDATE_REQUEST_ALREADY_DECIDED');
    });

    eventNotifier.notifyEmployeeUpdateRequestDecision({
      db: req.db,
      tenantId: req.user.centralTenantId,
      companyId,
      requestId,
      decision: 'rejected',
      reason: String(req.body?.reason || '').slice(0, 2000),
    }).catch(() => {});

    return sendSuccess(res, null, 'Request rejected.');
  } catch (error) {
    return respondToDecisionError(res, error, 'reject');
  }
};
