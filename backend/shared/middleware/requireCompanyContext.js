'use strict';

const { resolveCompanyId } = require('../utils/tenantResolver');
const { sendError, ERROR_CODES } = require('../utils/response');

module.exports = function requireCompanyContext(req, res, next) {
  try {
    req.operationalCompanyId = resolveCompanyId(req);
    return next();
  } catch (error) {
    return sendError(
      res,
      ERROR_CODES.FORBIDDEN,
      'An authenticated Operational company context is required.',
      403,
    );
  }
};
