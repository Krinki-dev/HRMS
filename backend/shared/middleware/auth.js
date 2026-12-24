const jwt = require('jsonwebtoken');
const { sendError, ERROR_CODES } = require('../utils/response');
const { PrismaClient } = require('@prisma/client');
const { resolveTenantIdentity, matchesTenantContext } = require('../utils/tenantIdentity');
const { withPlatformAdminRLS } = require('../utils/rlsContext');
const { resolveTenantDB } = require('./tenant');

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

    // Resolve Central identity before operational token revocation.
    // Platform-root hosts intentionally have no tenant DB attached by tenantMiddleware.
    // A Platform Admin may resolve only their Central-indexed home tenant DB;
    // a request hostname must never choose the revocation database.
    // Legacy tokens used tenantId for Operational companyId, not Central tenantId.
    const signedCentralTenantId = decoded.centralTenantId
      || (decoded.companyId ? decoded.tenantId : null)
      || req.tenant?.id
      || null;
    const signedPrincipalId = decoded.centralPrincipalId || null;
    let isPlatformAdmin = false;
    let indexedTenantId = null;
    let indexedPrincipalId = null;
    let indexedTenantStorage = null;

    try {
      const central = getCentralClient();
      const rows = await withPlatformAdminRLS(central, (tx) => tx.$queryRaw`
        SELECT ui.id, ui.is_platform_admin, ui.company_id,
          t.id AS storage_tenant_id, t.plan, t.db_mode, t.db_url,
          t.schema_name, t.storage_tier, t.storage_status,
          t.local_db_type, t.local_db_host, t.local_db_port,
          t.local_db_name, t.local_db_user, t.local_db_pass
        FROM central_user_index ui
        INNER JOIN tenants t ON t.id = ui.company_id
        WHERE ui.user_id = ${decoded.id}::uuid
          AND ui.is_active = true
          AND t.storage_status = 'ready'
          AND t.deleted_at IS NULL
          AND (${signedCentralTenantId}::uuid IS NULL OR ui.company_id = ${signedCentralTenantId}::uuid)
          AND (${signedPrincipalId}::uuid IS NULL OR ui.id = ${signedPrincipalId}::uuid)
        ORDER BY ui.id
        LIMIT 2
      `);
      if (rows.length === 1) {
        isPlatformAdmin = rows[0].is_platform_admin === true;
        indexedTenantId = rows[0].company_id || null;
        indexedPrincipalId = rows[0].id || null;
        indexedTenantStorage = {
          id: rows[0].storage_tenant_id, plan: rows[0].plan,
          db_mode: rows[0].db_mode, db_url: rows[0].db_url,
          schema_name: rows[0].schema_name, storage_tier: rows[0].storage_tier,
          storage_status: rows[0].storage_status, local_db_type: rows[0].local_db_type,
          local_db_host: rows[0].local_db_host, local_db_port: rows[0].local_db_port,
          local_db_name: rows[0].local_db_name, local_db_user: rows[0].local_db_user,
          local_db_pass: rows[0].local_db_pass,
        };
      }
      // Zero or multiple matches fail closed: no tenant binding, no privilege.
    } catch (e) {
      console.warn('[Auth] Could not resolve tenant-bound Central principal:', e.message);
    }

    // Password reset/change increments token_version. Keep checking it on every
    // request. At the platform root, resolve the signed home tenant DB instead
    // of bypassing revocation or trusting the tenant selected by the hostname.
    if (decoded.tokenVersion !== undefined) {
      let sessionDb = req.db;
      if (isPlatformAdmin && indexedTenantStorage &&
          (!sessionDb?.users?.findFirst || req.tenant?.id !== indexedTenantId)) {
        try {
          sessionDb = await resolveTenantDB(indexedTenantStorage, req, res);
        } catch (error) {
          console.warn('[Auth] Platform Admin session database could not be resolved:', error.message);
          return sendError(res, ERROR_CODES.UNAUTHORIZED, 'Session context unavailable. Please log in again.', 401);
        }
      }
      if (!sessionDb?.users?.findFirst) {
        return sendError(res, ERROR_CODES.UNAUTHORIZED, 'Session context unavailable. Please log in again.', 401);
      }
      const sessionCompanyId = decoded.companyId || (!decoded.centralTenantId ? decoded.tenantId : null);
      if (!sessionCompanyId) {
        return sendError(res, ERROR_CODES.UNAUTHORIZED, 'Session is missing its Operational company binding. Please log in again.', 401);
      }
      const sessionUser = await sessionDb.users.findFirst({
        where: { id: decoded.id, company_id: sessionCompanyId, is_active: true, deleted_at: null },
        select: { token_version: true },
      });
      const currentVersion = Number(sessionUser?.token_version || 0);
      const presentedVersion = Number(decoded.tokenVersion);
      if (!sessionUser || !Number.isInteger(presentedVersion) || presentedVersion !== currentVersion) {
        return sendError(res, ERROR_CODES.UNAUTHORIZED, 'Session has been revoked. Please log in again.', 401);
      }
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
      centralPrincipalId: indexedPrincipalId,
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

