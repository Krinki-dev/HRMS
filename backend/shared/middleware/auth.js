const jwt = require('jsonwebtoken');
const { sendError, ERROR_CODES } = require('../utils/response');
const { PrismaClient } = require('@prisma/client');
const { resolveTenantIdentity, matchesTenantContext } = require('../utils/tenantIdentity');
const { withPlatformAdminRLS } = require('../utils/rlsContext');

// ── Singleton Prisma client for the central (platform-level) database ─────────
function getCentralClient() {
  const url = process.env.CENTRAL_DATABASE_URL;
  if (!url) throw new Error('CENTRAL_DATABASE_URL not set');
  if (!getCentralClient._client) {
    getCentralClient._client = new PrismaClient({
      datasources: { db: { url } },
      log: ['error'],
    });
  }
  return getCentralClient._client;
}

// ── Primary auth middleware ────────────────────────────────────────────────────
const authMiddleware = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return sendError(res, ERROR_CODES.UNAUTHORIZED, 'No token provided. Please login.', 401);
    }

    const token = authHeader.split(' ')[1];

    if (!token) {
      return sendError(res, ERROR_CODES.UNAUTHORIZED, 'Invalid token format.', 401);
    }

    const decoded = jwt.verify(token, process.env.JWT_ACCESS_SECRET);

    // ── Fetch is_platform_admin from central DB (non-fatal fallback) ──────────
    let isPlatformAdmin = false;
    let indexedTenantId = null;
    try {
      const central = getCentralClient();
      const rows = await withPlatformAdminRLS(central, (tx) => tx.$queryRaw`
        SELECT is_platform_admin, company_id FROM central_user_index
        WHERE user_id = ${decoded.id}::uuid AND is_active = true
        LIMIT 1
      `);
      if (rows.length > 0) {
        isPlatformAdmin = rows[0].is_platform_admin;
        indexedTenantId = rows[0].company_id || null;
      }
    } catch (e) {
      // Non-fatal – fallback to false so a central DB hiccup doesn't lock out users
      console.warn('[Auth] Could not fetch is_platform_admin from central DB:', e.message);
    }

    const tenantIdentity = resolveTenantIdentity({
      claims: decoded,
      indexedTenantId,
    });

    if (req.tenant?.id && !isPlatformAdmin && !tenantIdentity.centralTenantId) {
      return sendError(res, ERROR_CODES.UNAUTHORIZED, 'Session tenant could not be resolved. Refresh your session.', 401);
    }
    if (!isPlatformAdmin && !matchesTenantContext(tenantIdentity, req.tenant?.id)) {
      return sendError(res, ERROR_CODES.FORBIDDEN, 'Tenant context does not match the authenticated session.', 403);
    }
    if (!isPlatformAdmin && !tenantIdentity.companyId) {
      return sendError(res, ERROR_CODES.FORBIDDEN, 'Authenticated company context is required for Operational HR access.', 403);
    }

    req.user = {
      id:                decoded.id,
      employeeId:        decoded.employeeId,
      companyId:         tenantIdentity.companyId,
      centralTenantId:   tenantIdentity.centralTenantId,
      tenantId:          tenantIdentity.tenantId,
      role:              decoded.role,
      permissions:       decoded.permissions,
      email:             decoded.email,
      is_platform_admin: isPlatformAdmin,   // sourced from central DB, not JWT
    };

    // NOTE: RLS session variables (app.current_tenant / jwt.claims.is_platform_admin)
    // are intentionally NOT set here. A bare `SET LOCAL` issued in middleware is
    // discarded by Postgres as soon as its own implicit transaction ends, so it
    // has no effect on the queries route handlers run afterwards (verified in
    // backend/test/rls-tenant-isolation.test.js). Route handlers/services that
    // query RLS-guarded central tables must use
    // shared/utils/rlsContext.js (withTenantRLS / withPlatformAdminRLS), which
    // sets the session variable and runs the query in the same $transaction.

    next();

  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return sendError(res, ERROR_CODES.UNAUTHORIZED, 'Session expired. Please login again.', 401);
    }
    if (err.name === 'JsonWebTokenError') {
      return sendError(res, ERROR_CODES.UNAUTHORIZED, 'Invalid token. Please login again.', 401);
    }
    return sendError(res, ERROR_CODES.UNAUTHORIZED, 'Authentication failed.', 401);
  }
};

// ── Role-based access control middleware ─────────────────────────────────────
const restrictTo = (...roles) => (req, res, next) => {
  if (!req.user) {
    return sendError(res, ERROR_CODES.UNAUTHORIZED, 'Not authenticated. Please login.', 401);
  }
  if (!roles.includes(req.user.role)) {
    return sendError(res, ERROR_CODES.FORBIDDEN,
      `Access denied. Required role: ${roles.join(' or ')}`, 403);
  }
  next();
};

module.exports = authMiddleware;
module.exports.protect    = authMiddleware;
module.exports.restrictTo = restrictTo;

