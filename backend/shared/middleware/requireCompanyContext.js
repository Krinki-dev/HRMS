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
      select: { id: true, employee_id: true, role_id: true },
    });
    if (!user) {
      return sendError(
        res,
        ERROR_CODES.FORBIDDEN,
        'The authenticated user is not an active member of the selected Operational company.',
        403,
      );
    }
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
