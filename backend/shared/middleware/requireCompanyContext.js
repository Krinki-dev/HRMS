'use strict';

const { resolveCompanyId } = require('../utils/tenantResolver');
const { sendError, ERROR_CODES } = require('../utils/response');

module.exports = async function requireCompanyContext(req, res, next) {
  let companyId;
  try {
    companyId = resolveCompanyId(req);
  } catch (error) {
    return sendError(
      res,
      ERROR_CODES.FORBIDDEN,
      'An authenticated Operational company context is required.',
      403,
    );
  }

  if (!req.db || !req.user?.id) {
    return sendError(
      res,
      ERROR_CODES.FORBIDDEN,
      'An active Operational user membership is required.',
      403,
    );
  }

  try {
    const user = await req.db.users.findFirst({
      where: {
        id: req.user.id,
        company_id: companyId,
        is_active: true,
        deleted_at: null,
      },
      select: {
        id: true,
        employee_id: true,
        role_id: true,
        role: { select: { company_id: true, is_system: true, deleted_at: true, name: true, permissions: true } },
      },
    });
    const roleIsCompanyOwned = user?.role?.company_id === companyId;
    const roleIsGlobalSystem = user?.role?.company_id == null && user?.role?.is_system === true;
    if (!user || !user.role || user.role.deleted_at ||
        (!roleIsCompanyOwned && !roleIsGlobalSystem)) {
      return sendError(
        res,
        ERROR_CODES.FORBIDDEN,
        'The authenticated user or role is not an active member of the selected Operational company.',
        403,
      );
    }

    // A valid user/company membership must not carry an Employee reference
    // from another company (or to a soft-deleted Employee). Admin accounts
    // without an Employee link remain valid.
    if (user.employee_id) {
      const employee = await req.db.employees.findFirst({
        where: {
          id: user.employee_id,
          company_id: companyId,
          deleted_at: null,
        },
        select: { id: true, status: true },
      });
      if (!employee || employee.status === 'terminated') {
        return sendError(
          res,
          ERROR_CODES.FORBIDDEN,
          'The authenticated Employee link is not valid for the selected Operational company.',
          403,
        );
      }
    }

    req.user.companyId = companyId;
    req.user.employeeId = user.employee_id || null;
    // JWT role/permission claims can outlive a role edit or be forged in a
    // stale session. Resolve the active role from this Operational database
    // on every protected request before any route permission middleware runs.
    req.user.role = user.role.name;
    req.user.permissions = user.role.permissions;
    delete req.user._parsedPermissions;
    req.operationalCompanyId = companyId;
    req.operationalUser = user;
    return next();
  } catch (error) {
    return sendError(
      res,
      ERROR_CODES.INTERNAL,
      'Unable to verify Operational company membership.',
      500,
    );
  }
};
