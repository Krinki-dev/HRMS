'use strict';

const { sendError, ERROR_CODES } = require('../../shared/utils/response');

module.exports = async function requireCompanyEmployee(req, res, next) {
  if (!req.user?.companyId || !req.params?.id) {
    return sendError(res, ERROR_CODES.UNAUTHORIZED, 'Authenticated company context is required.', 401);
  }
  try {
    const employee = await req.db.employees.findFirst({
      where: {
        id: req.params.id,
        company_id: req.user.companyId,
        deleted_at: null,
      },
      select: { id: true },
    });
    if (!employee) {
      return sendError(res, ERROR_CODES.NOT_FOUND, 'Employee not found.', 404);
    }
    req.employee = employee;
    return next();
  } catch (error) {
    return sendError(res, ERROR_CODES.SERVER, 'Unable to verify employee ownership.', 500);
  }
};
