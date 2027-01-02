﻿'use strict';

const express     = require('express');
const { normalizeCustomDomain } = require('../../shared/utils/domainValidation');
const { buildDomainVerificationChallenge, verifyDomainTxtRecord } = require('../../shared/utils/domainVerification');
const { ensureCloudflareTxtChallenge } = require('./cloudflareDns.service');
const { getModuleCapabilities } = require('./moduleCapabilities');
const router      = express.Router();
const { PrismaClient } = require('@prisma/client');
const { encrypt, decrypt } = require('../../shared/utils/encryption');
const { sendSuccess, sendError, ERROR_CODES } = require('../../shared/utils/response');
const auth        = require('../../shared/middleware/auth');
const requirePlatformAdmin = require('../../shared/middleware/platformAdmin');

const { resolveOperationalCompanyId } = require('./operationalCompanyResolver');

const nodemailer  = require('nodemailer');
const { buildSmtpTransportOptions } = require('./smtpTransportOptions');
const { centralPrisma } = require('../../shared/utils/centralPrisma');
const logger = require('../../shared/utils/logger');
const { THEME } = require('../../shared/utils/uiConstants');
const { resolveTenantStorageTarget } = require('../../shared/utils/tenantStorageResolver');
const { deriveTenantSchemaName } = require('../../shared/utils/tenantStorageConfig');
const { inspectTenantMigration } = require('./tenantMigrationInventory');
const { getCentralKycRecordCount, getEmployeeCapacity } = require('./adminMetrics');
const { validateTenantAdminUpdate, isValidTenantId } = require('./tenantAdminValidation');
const { recordPlatformAdminAudit } = require('./platformAdminAudit');
const { buildPlatformAuditQuery } = require('./platformAdminAuditQuery');
const { buildProvisioningQueueQuery } = require('./adminProvisioningQuery');
const { buildOperationalCompanyMappingQueueQuery } = require('./operationalCompanyMappingQueue');
const { retryTenantProvisioning } = require('./provisioningRecovery.service');
const { assertManualTenantActivationAllowed } = require('./tenantActivationPolicy');
const { maskSensitiveSettings } = require('./adminSettingsSecurity');
const { validatePlatformSettingsUpdate } = require('./platformSettingsValidation');
const { buildTenantListQuery, isValidTenantCursor } = require('./adminTenantQuery');
const { withPlatformAdminRLS } = require('../../shared/utils/rlsContext');
const {
  getDeletionReadiness,
  permanentlyDeleteTenant,
} = require('./tenantDeletion.service');
const {
  listOperationalCompanyCandidates,
  mapTenantOperationalCompany,
} = require('./operationalCompanyMapping.service');

const getCentral = () => ({
  $queryRaw: (strings, ...values) =>
    withPlatformAdminRLS(centralPrisma, (tx) => tx.$queryRaw(strings, ...values)),
  $queryRawUnsafe: (query, ...values) =>
    withPlatformAdminRLS(centralPrisma, (tx) => tx.$queryRawUnsafe(query, ...values)),
  $executeRaw: (strings, ...values) =>
    withPlatformAdminRLS(centralPrisma, (tx) => tx.$executeRaw(strings, ...values)),
});

function resolveAdminTenantDbUrl(tenant) {
  return resolveTenantStorageTarget(tenant, {
    cloudDatabaseUrl: process.env.CLOUD_TENANT_DATABASE_URL || (process.env.NODE_ENV === 'development' ? process.env.DEV_TENANT_DATABASE_URL : null),
    decryptValue: (value) => decrypt(value) || value,
  }).databaseUrl;
}

/**
 * Middleware to enforce platform-level super admin access.
 */
router.use(auth, requirePlatformAdmin);

/**
 * Safely attempts to decrypt a value.
 * @param {string} val 
 * @returns {string|null}
 */
function tryDecrypt(val) {
  if (!val) return null;
  try { return decrypt(val); } catch (e) { logger.debug(`${THEME.ICONS.LOCK} Decrypt failed for a stored secret value.`); return null; }
}

/**
 * Centralized normalization for section IDs to prevent mismatches.
 * Forces IDs to match the Frontend "UN" constants exactly.
 */
function normalizeSectionId(id) {
  const s = String(id || '').toLowerCase();
  if (s.includes('email') || s.includes('smtp')) return 'Email / SMTP';
  if (s.includes('sms')   || s.includes('gate')) return 'SMS gateway';
  if (s.includes('gst'))                         return 'GST settings';
  if (s.includes('mark'))                        return 'Marketing';
  if (s.includes('plat')  || s.includes('brand')) return 'Platform';
  if (s.includes('secu'))                        return 'Security';
  return id;
}

const ALL_MODULES = [
  'employees', 'attendance', 'leave', 'payroll', 'compliance',
  'recruitment', 'performance', 'training', 'assets', 'expenses',
  'reports', 'automation', 'notifications', 'settings', 'documents',
];

/**
 * GET /module-capabilities
 * Source-grounded availability inventory. This is not a completion certificate.
 */
router.get('/module-capabilities', (_req, res) => {
  return sendSuccess(res, getModuleCapabilities());
});

/**
 * GET /stats
 * Retrieves platform-wide statistics for the super admin dashboard.
 */
router.get('/stats', async (req, res) => {
  try {
    const c = getCentral();

    const [allTenants, recentTenants, employeeCapacity, kycCount, planCounts] = await Promise.all([
      c.$queryRaw`
        SELECT
          COUNT(*) FILTER (WHERE deleted_at IS NULL) AS total,
          COUNT(*) FILTER (WHERE is_active = true AND deleted_at IS NULL) AS active,
          COUNT(*) FILTER (WHERE is_active = false AND deleted_at IS NULL) AS suspended,
          COUNT(*) FILTER (WHERE deleted_at IS NOT NULL) AS deleted,
          COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '7 days' AND deleted_at IS NULL) AS new_this_week,
          COUNT(*) FILTER (WHERE plan_expires_at IS NOT NULL AND plan_expires_at < NOW() + INTERVAL '7 days' AND plan_expires_at > NOW() AND deleted_at IS NULL) AS expiring_soon
        FROM tenants
      `,
      c.$queryRaw`
        SELECT id, name, subdomain, plan, is_active, created_at, admin_email, admin_name
        FROM tenants
        WHERE deleted_at IS NULL
        ORDER BY created_at DESC
        LIMIT 10
      `,
      getEmployeeCapacity(c.$queryRaw),
      getCentralKycRecordCount(c.$queryRaw),
      c.$queryRaw`
        SELECT plan,
          COUNT(*) FILTER (WHERE deleted_at IS NULL) AS total,
          COUNT(*) FILTER (WHERE is_active = true AND deleted_at IS NULL) AS active
        FROM tenants
        WHERE deleted_at IS NULL
        GROUP BY plan
      `
    ]);

    const stats = allTenants[0] || {};
    const byPlan = Object.fromEntries(planCounts.map((row) => [row.plan, Number(row.total || 0)]));
    const byPlanActive = Object.fromEntries(planCounts.map((row) => [row.plan, Number(row.active || 0)]));

    return sendSuccess(res, {
      totalTenants:  Number(stats.total || 0),
      activeSubs:    Number(stats.active || 0), // backward compat: active tenant accounts, not paid subscriptions
      employeeCapacity,
      kycRecords:    Number(kycCount || 0),
      
      total:         Number(stats.total || 0), // backward compat
      active:        Number(stats.active || 0), // backward compat
      suspended:     Number(stats.suspended || 0),
      deleted:       Number(stats.deleted || 0),
      newThisWeek:   Number(stats.new_this_week || 0),
      expiringSoon:  Number(stats.expiring_soon || 0),
      byPlan,
      byPlanActive,
      recentTenants: recentTenants.map(t => ({
        id:         t.id,
        name:       t.name,
        subdomain:  t.subdomain,
        plan:       t.plan,
        isActive:   t.is_active,
        adminEmail: t.admin_email,
        adminName:  t.admin_name,
        createdAt:  t.created_at,
      })),
    });
  } catch (err) {
    logger.error(`${THEME.ICONS.ERROR} [Admin/stats] Failure:`, err);
    return sendError(res, ERROR_CODES.SERVER, 'Failed to load stats', 500);
  }
});

/**
 * GET /audit-logs
 * Central append-only Platform Admin audit history.
 */
router.get('/audit-logs', async (req, res) => {
  try {
    const query = buildPlatformAuditQuery({
      cursor: req.query.cursor || null,
      limit: req.query.limit || 50,
      action: req.query.action || '',
      targetType: req.query.targetType || '',
    });
    const rows = await getCentral().$queryRawUnsafe(query.sql, ...query.params);
    const hasMore = rows.length > query.take;
    const items = hasMore ? rows.slice(0, query.take) : rows;
    return sendSuccess(res, {
      items,
      hasMore,
      cursor: hasMore && items.length ? items[items.length - 1].id : null,
    });
  } catch (err) {
    if (/Invalid audit cursor/.test(err.message)) {
      return sendError(res, ERROR_CODES.VALIDATION, err.message, 400);
    }
    logger.error('[Admin/audit-logs] Failure:', err);
    return sendError(res, ERROR_CODES.SERVER, 'Failed to load platform audit history', 500);
  }
});
/**
 * GET /provisioning-queue
 * Read-only queue of failed or expired tenant provisioning leases.
 */
router.get('/provisioning-queue', async (req, res) => {
  try {
    const query = buildProvisioningQueueQuery({
      status: req.query.status || 'all',
      limit: req.query.limit || 20,
      cursor: req.query.cursor || null,
    });
    const rows = await getCentral().$queryRawUnsafe(query.sql, ...query.params);
    const hasMore = rows.length > query.take;
    const items = hasMore ? rows.slice(0, query.take) : rows;
    return sendSuccess(res, {
      items,
      hasMore,
      cursor: hasMore && items.length ? items[items.length - 1].id : null,
      recoveryActionsEnabled: true,
      recoveryNotice: 'Manual recovery only activates a tenant when its existing company, administrator and Central identity records match. Missing bootstrap credentials are never recreated by this action.',
    });
  } catch (err) {
    if (/Invalid provisioning queue/.test(err.message)) {
      return sendError(res, ERROR_CODES.VALIDATION, err.message, 400);
    }
    logger.error('[Admin/provisioning-queue] Failure:', err);
    return sendError(res, ERROR_CODES.SERVER, 'Failed to load provisioning recovery queue', 500);
  }
});
/**
 * POST /provisioning-queue/:id/retry
 * Reconcile an existing tenant bootstrap and activate it only when its
 * company, administrator and Central identity index already agree.
 */
router.post('/provisioning-queue/:id/retry', async (req, res) => {
  const reason = String(req.body?.reason || '').trim();
  try {
    if (reason.length < 10 || reason.length > 500) {
      return sendError(res, ERROR_CODES.VALIDATION, 'Provide a recovery reason between 10 and 500 characters.', 400);
    }
    const result = await retryTenantProvisioning({
      tenantId: req.params.id,
      reason,
      actor: { id: req.user.id, email: req.user.email },
      centralPrisma,
      withPlatformAdminRLS,
      PrismaClient,
      resolveTenantStorageTarget,
      decrypt,
      cloudDatabaseUrl: process.env.CLOUD_TENANT_DATABASE_URL,
      logger,
    });
    return sendSuccess(res, result, 'Tenant provisioning recovery completed.');
  } catch (err) {
    if (['INVALID_TENANT_ID', 'INVALID_RECOVERY_REASON'].includes(err.code)) {
      return sendError(res, ERROR_CODES.VALIDATION, err.message, 400);
    }
    if (err.code === 'TENANT_NOT_RECOVERABLE') {
      return sendError(res, ERROR_CODES.CONFLICT, err.message, 409);
    }
    logger.warn('[Admin/provisioning-retry] Recovery did not activate tenant', {
      tenantId: req.params.id,
      code: err.publicCode || err.code || 'PROVISIONING_RECOVERY_FAILED',
    });
    return res.status(503).json({
      success: false,
      code: err.publicCode || err.code || 'PROVISIONING_RECOVERY_FAILED',
      message: 'Tenant could not be safely recovered. It remains inactive and requires the indicated support workflow.',
    });
  }
});

/**
 * GET /tenants/:id/operational-company-candidates
 * Lists verified active companies from a classified, ready tenant database.
 * This is a read-only lookup; it never chooses or writes a mapping.
 */
router.get('/tenants/:id/operational-company-candidates', async (req, res) => {
  try {
    const result = await listOperationalCompanyCandidates({
      tenantId: req.params.id,
      centralPrisma,
      withPlatformAdminRLS,
      PrismaClient,
      resolveTenantStorageTarget,
      decrypt,
      cloudDatabaseUrl: process.env.CLOUD_TENANT_DATABASE_URL
        || (process.env.NODE_ENV === 'development' ? process.env.DEV_TENANT_DATABASE_URL : null),
    });
    return sendSuccess(res, result);
  } catch (err) {
    if (err.code === 'INVALID_TENANT_ID') return sendError(res, ERROR_CODES.VALIDATION, err.message, 400);
    if (err.code === 'TENANT_NOT_FOUND') return sendError(res, ERROR_CODES.NOT_FOUND, err.message, 404);
    if (['OPERATIONAL_COMPANY_ALREADY_MAPPED', 'TENANT_STORAGE_NOT_READY', 'TENANT_STORAGE_UNCLASSIFIED'].includes(err.code)) {
      return sendError(res, ERROR_CODES.CONFLICT, err.message, 409);
    }
    logger.warn('[Admin/operational-company-candidates] Lookup failed', { tenantId: req.params.id, code: err.code || 'LOOKUP_FAILED' });
    return sendError(res, ERROR_CODES.SERVER, 'Unable to inspect operational company records. Verify tenant storage connectivity and classification.', 503);
  }
});

/**
 * POST /tenants/:id/operational-company-mapping
 * Permanently assigns the exact tenant-side companies.id to Central.
 */
router.post('/tenants/:id/operational-company-mapping', async (req, res) => {
  try {
    const result = await mapTenantOperationalCompany({
      tenantId: req.params.id,
      companyId: req.body?.companyId,
      reason: req.body?.reason,
      confirmation: req.body?.confirmation,
      auditRequest: req,
      centralPrisma,
      withPlatformAdminRLS,
      PrismaClient,
      resolveTenantStorageTarget,
      decrypt,
      cloudDatabaseUrl: process.env.CLOUD_TENANT_DATABASE_URL
        || (process.env.NODE_ENV === 'development' ? process.env.DEV_TENANT_DATABASE_URL : null),
      recordPlatformAdminAudit,
    });
    return sendSuccess(res, result, 'Operational company identity mapped.');
  } catch (err) {
    if (['INVALID_TENANT_ID', 'INVALID_COMPANY_ID', 'INVALID_MAPPING_REASON', 'MAPPING_CONFIRMATION_REQUIRED'].includes(err.code)) {
      return sendError(res, ERROR_CODES.VALIDATION, err.message, 400);
    }
    if (err.code === 'TENANT_NOT_FOUND' || err.code === 'COMPANY_NOT_FOUND') {
      return sendError(res, ERROR_CODES.NOT_FOUND, err.message, 404);
    }
    if ([
      'OPERATIONAL_COMPANY_ALREADY_MAPPED', 'TENANT_STORAGE_NOT_READY',
      'COMPANY_TAX_ID_MISMATCH', 'COMPANY_TAX_ID_UNVERIFIED',
      'OPERATIONAL_COMPANY_MAPPING_CONFLICT', 'OPERATIONAL_ADMIN_IDENTITY_NOT_VERIFIED',
      'CENTRAL_ADMIN_IDENTITY_NOT_VERIFIED',
    ].includes(err.code)) {
      return sendError(res, ERROR_CODES.CONFLICT, err.message, 409);
    }
    logger.warn('[Admin/operational-company-mapping] Mapping failed', { tenantId: req.params.id, code: err.code || 'MAPPING_FAILED' });
    return sendError(res, ERROR_CODES.SERVER, 'Identity mapping was not completed. No Central mapping was saved.', 503);
  }
});

/**
 * GET /identity-mapping-queue
 * Read-only inventory of tenants without an immutable operational company identity.
 */
router.get('/identity-mapping-queue', async (req, res) => {
  try {
    const query = buildOperationalCompanyMappingQueueQuery({
      status: req.query.status || 'all',
      limit: req.query.limit || 50,
      cursor: req.query.cursor || null,
    });
    const rows = await getCentral().$queryRawUnsafe(query.sql, ...query.params);
    const hasMore = rows.length > query.take;
    const items = hasMore ? rows.slice(0, query.take) : rows;
    return sendSuccess(res, {
      items,
      hasMore,
      cursor: hasMore && items.length ? items[items.length - 1].id : null,
      mappingNotice: 'Identity mapping is a one-time audited action. Storage must be classified and ready before inspecting tenant companies.',
    });
  } catch (err) {
    if (/Invalid identity mapping queue/.test(err.message)) {
      return sendError(res, ERROR_CODES.VALIDATION, err.message, 400);
    }
    logger.error('[Admin/identity-mapping-queue] Failure:', err);
    return sendError(res, ERROR_CODES.SERVER, 'Failed to load operational identity review queue', 500);
  }
});

/**
 * GET /tenants
 * Lists all tenants with pagination, searching, and filtering.
 */
router.get('/tenants', async (req, res) => {
  try {
    if (!isValidTenantCursor(req.query.cursor)) {
      return sendError(res, ERROR_CODES.VALIDATION, 'Invalid tenant pagination cursor', 400);
    }
    const c = getCentral();
    const query = buildTenantListQuery(req.query);
    const rows = await c.$queryRawUnsafe(query.sql, ...query.params);
    const take = query.take;

    const hasMore = rows.length > take;
    const data    = hasMore ? rows.slice(0, take) : rows;
    const nextCursor = hasMore ? data[data.length - 1].id : null;

    return sendSuccess(res, {
      tenants: data.map(t => ({
        id:             t.id,
        name:           t.name,
        subdomain:      t.subdomain,
        customDomain:   t.custom_domain,
        plan:           t.plan,
        planExpiresAt:  t.plan_expires_at,
        isActive:       t.is_active,
        isSetupComplete: t.is_setup_complete,
        adminName:      t.admin_name,
        adminEmail:     t.admin_email,
        adminPhone:     t.admin_phone,
        gstin:          t.gstin,
        state:          t.state,
        city:           t.city,
        dbMode:         t.db_mode,
        createdAt:      t.created_at,
        updatedAt:      t.updated_at,
      })),
      cursor:  nextCursor,
      hasMore,
    });
  } catch (err) {
    logger.error('[Admin/tenants] Failure:', err);
    return sendError(res, ERROR_CODES.SERVER, 'Failed to list tenants', 500);
  }
});

/**
 * GET /tenants/:id/domain-verification
 * Returns a provider-neutral TXT challenge for customer-managed DNS.
 * This does not activate routing or assert SSL readiness.
 */
router.get('/tenants/:id/domain-verification', async (req, res) => {
  const tenantId = String(req.params.id || '');
  if (!isValidTenantId(tenantId)) return sendError(res, ERROR_CODES.VALIDATION, 'A valid tenant ID is required.', 400);
  try {
    const rows = await getCentral().$queryRaw`
      SELECT custom_domain, custom_domain_dns_status, custom_domain_dns_verified_at,
             custom_domain_dns_provider, custom_domain_ssl_status, custom_domain_ssl_verified_at,
             custom_domain_last_checked_at
        FROM tenants
       WHERE id = ${tenantId}::uuid AND deleted_at IS NULL
       LIMIT 1
    `;
    if (!rows.length) return sendError(res, ERROR_CODES.NOT_FOUND, 'Tenant not found', 404);
    const domain = normalizeCustomDomain(rows[0].custom_domain);
    if (!domain) return sendError(res, ERROR_CODES.CONFLICT, 'Map a valid custom domain before requesting DNS verification.', 409);
    const challenge = buildDomainVerificationChallenge(tenantId, domain);
    return sendSuccess(res, {
      domain,
      dns: challenge,
      dnsOwnershipVerified: rows[0].custom_domain_dns_status === 'verified',
      dnsStatus: rows[0].custom_domain_dns_status || 'pending',
      dnsVerifiedAt: rows[0].custom_domain_dns_verified_at,
      dnsProvider: rows[0].custom_domain_dns_provider,
      sslStatus: rows[0].custom_domain_ssl_status || 'pending',
      sslVerifiedAt: rows[0].custom_domain_ssl_verified_at,
      lastCheckedAt: rows[0].custom_domain_last_checked_at,
      activationAllowed: rows[0].custom_domain_dns_status === 'verified' && rows[0].custom_domain_ssl_status === 'active',
    });
  } catch (error) {
    const code = /^[A-Z0-9_]{1,64}$/.test(String(error?.message || '')) ? error.message : 'DOMAIN_VERIFICATION_UNAVAILABLE';
    logger.warn('[Admin/domain-verification] Challenge unavailable', { tenantId, code });
    return sendError(res, ERROR_CODES.SERVER, 'DNS verification instructions are temporarily unavailable.', 503);
  }
});

/**
 * POST /tenants/:id/domain-verification
 * Performs a read-only TXT lookup and records the verification result.
 */
router.post('/tenants/:id/domain-verification', async (req, res) => {
  const tenantId = String(req.params.id || '');
  if (!isValidTenantId(tenantId)) return sendError(res, ERROR_CODES.VALIDATION, 'A valid tenant ID is required.', 400);
  try {
    const rows = await getCentral().$queryRaw`
      SELECT custom_domain FROM tenants
      WHERE id = ${tenantId}::uuid AND deleted_at IS NULL
      LIMIT 1
    `;
    if (!rows.length) return sendError(res, ERROR_CODES.NOT_FOUND, 'Tenant not found', 404);
    const domain = normalizeCustomDomain(rows[0].custom_domain);
    if (!domain) return sendError(res, ERROR_CODES.CONFLICT, 'Map a valid custom domain before checking DNS.', 409);
    const challenge = buildDomainVerificationChallenge(tenantId, domain);
    let verified = false;
    try {
      verified = await verifyDomainTxtRecord(challenge.recordName, challenge.recordValue);
    } catch (error) {
      if (!['ENODATA', 'ENOTFOUND', 'NXDOMAIN'].includes(String(error?.code || '').toUpperCase())) throw error;
    }
    await withPlatformAdminRLS(centralPrisma, async (tx) => {
      const updated = await tx.$executeRaw`
        UPDATE public.tenants
           SET custom_domain_dns_status = ${verified ? 'verified' : 'failed'},
               custom_domain_dns_verified_at = ${verified ? new Date() : null},
               custom_domain_dns_provider = COALESCE(custom_domain_dns_provider, 'customer'),
               custom_domain_ssl_status = 'pending',
               custom_domain_ssl_verified_at = NULL,
               custom_domain_last_checked_at = NOW(),
               updated_at = NOW()
         WHERE id = ${tenantId}::uuid AND custom_domain = ${domain} AND deleted_at IS NULL
      `;
      if (updated !== 1) throw new Error('TENANT_DOMAIN_CHANGED_DURING_VERIFICATION');
      await recordPlatformAdminAudit(tx, req, {
        action: 'tenant.custom_domain.dns_verification_checked',
        targetType: 'tenant',
        targetId: tenantId,
        metadata: { domain, dnsOwnershipVerified: verified, sslStatus: 'pending', activationAllowed: false },
      });
    });
    return sendSuccess(res, {
      domain,
      dnsOwnershipVerified: verified,
      sslStatus: 'pending',
      activationAllowed: false,
    }, verified ? 'DNS ownership verified; SSL is still pending.' : 'DNS ownership record not found yet.');
  } catch (error) {
    const code = /^[A-Z0-9_]{1,64}$/.test(String(error?.code || '')) ? error.code : 'DNS_LOOKUP_FAILED';
    logger.warn('[Admin/domain-verification] DNS check failed', { tenantId, code });
    return sendError(res, ERROR_CODES.SERVER, 'DNS verification could not be completed. Try again later.', 503);
  }
});

/**
 * POST /tenants/:id/domain-verification/cloudflare
 * Creates or reuses the tenant's TXT challenge in its explicitly mapped Cloudflare zone.
 * Provider mutation occurs only when an authorized Platform Admin invokes this route.
 */
router.post('/tenants/:id/domain-verification/cloudflare', async (req, res) => {
  const tenantId = String(req.params.id || '');
  if (!isValidTenantId(tenantId)) return sendError(res, ERROR_CODES.VALIDATION, 'A valid tenant ID is required.', 400);
  try {
    const rows = await getCentral().$queryRaw`
      SELECT custom_domain FROM tenants
      WHERE id = ${tenantId}::uuid AND deleted_at IS NULL
      LIMIT 1
    `;
    if (!rows.length) return sendError(res, ERROR_CODES.NOT_FOUND, 'Tenant not found', 404);
    const domain = normalizeCustomDomain(rows[0].custom_domain);
    if (!domain) return sendError(res, ERROR_CODES.CONFLICT, 'Map a valid custom domain before Cloudflare DNS setup.', 409);
    const challenge = buildDomainVerificationChallenge(tenantId, domain);
    const result = await ensureCloudflareTxtChallenge({
      tenantId, domain, recordName: challenge.recordName, recordValue: challenge.recordValue,
    });
    await withPlatformAdminRLS(centralPrisma, async (tx) => {
      const updated = await tx.$executeRaw`
        UPDATE public.tenants
           SET custom_domain_dns_status = 'pending',
               custom_domain_dns_verified_at = NULL,
               custom_domain_dns_provider = 'cloudflare',
               custom_domain_ssl_status = 'pending',
               custom_domain_ssl_verified_at = NULL,
               custom_domain_last_checked_at = NOW(),
               updated_at = NOW()
         WHERE id = ${tenantId}::uuid AND custom_domain = ${domain} AND deleted_at IS NULL
      `;
      if (updated !== 1) throw new Error('TENANT_DOMAIN_CHANGED_DURING_CLOUDFLARE_SETUP');
      await recordPlatformAdminAudit(tx, req, {
        action: 'tenant.custom_domain.cloudflare_txt_provisioned',
        targetType: 'tenant',
        targetId: tenantId,
        metadata: { domain, provider: 'cloudflare', recordName: result.recordName, created: result.created, cnameTarget: result.cname?.target || null, cnameCreated: result.cname?.created ?? false, sslStatus: 'pending' },
      });
    });
    return sendSuccess(res, {
      domain,
      provider: result.provider,
      recordName: result.recordName,
      created: result.created,
      cname: result.cname,
      dnsOwnershipVerified: false,
      sslStatus: 'pending',
      activationAllowed: false,
    }, result.created ? 'Cloudflare TXT challenge created; verify DNS propagation next.' : 'Cloudflare TXT challenge already exists; verify DNS propagation next.');
  } catch (error) {
    const code = /^[A-Z0-9_]{1,64}$/.test(String(error?.message || '')) ? error.message : 'CLOUDFLARE_DNS_SETUP_FAILED';
    logger.warn('[Admin/domain-verification] Cloudflare TXT setup failed', { tenantId, code });
    return sendError(res, ERROR_CODES.SERVER, 'Cloudflare DNS setup is unavailable. Check the provider configuration.', 503);
  }
});

/**
 * GET /tenants/:id
 * Retrieves full details for a specific tenant.
 */
router.get('/tenants/:id', async (req, res) => {
  if (!isValidTenantId(req.params.id)) {
    return sendError(res, ERROR_CODES.NOT_FOUND, 'Invalid tenant ID format', 404);
  }
  try {
    const c = getCentral();

    const id = req.params.id;

    const rows = await c.$queryRaw`
      SELECT * FROM tenants
      WHERE id = ${id}::uuid
        AND deleted_at IS NULL
      LIMIT 1
    `;
    if (!rows.length) return sendError(res, ERROR_CODES.NOT_FOUND, 'Tenant not found', 404);

    const t = rows[0];
    return sendSuccess(res, {
      id:               t.id,
      name:             t.name,
      legalName:        t.legal_name,
      subdomain:        t.subdomain,
      customDomain:     t.custom_domain,
      logoUrl:          t.logo_url,
      plan:             t.plan,
      planExpiresAt:    t.plan_expires_at,
      maxEmployees:     t.max_employees,
      dbMode:           t.db_mode,
      storageTier:      t.storage_tier,
      storageStatus:    t.storage_status,
      operationalCompanyId: t.operational_company_id,
      isActive:         t.is_active,
      isSetupComplete:  t.is_setup_complete,
      suspendedAt:      t.suspended_at,
      suspensionReason: t.suspension_reason,
      gstin:            t.gstin,
      pan:              t.pan,
      city:             t.city,
      state:            t.state,
      address:          t.address,
      pincode:          t.pincode,
      gstStatus:        t.gst_status,
      constitution:     t.constitution,
      adminName:        t.admin_name,
      primaryColor:     t.primary_color,
      backgroundColor:  t.background_color,
      backgroundUrl:    t.background_url,
      sitemapUrl:       t.sitemap_url,
      adminEmail:       t.admin_email,
      adminPhone:       t.admin_phone,
      createdAt:        t.created_at,
      updatedAt:        t.updated_at,
    });
  } catch (err) {
    logger.error('[Admin/tenant detail] Failure:', err);
    return sendError(res, ERROR_CODES.SERVER, 'Failed to load tenant', 500);
  }
});

/**
 * PUT /tenants/:id
 * Updates tenant subscription and admin contact details.
 */
router.put('/tenants/:id', async (req, res) => {
  if (!isValidTenantId(req.params.id)) {
    return sendError(res, ERROR_CODES.VALIDATION, 'A valid tenant ID is required.', 400);
  }
  try {
    const c = getCentral();
    const {
      plan, planExpiresAt, maxEmployees,
      customDomain, logoUrl,
      primaryColor, backgroundColor, backgroundUrl, sitemapUrl, // Added branding fields
      adminName, adminEmail, adminPhone,
    } = req.body;

    const normalizedPlan = plan !== undefined ? String(plan).trim().toLowerCase() : undefined;
    const validation = validateTenantAdminUpdate(req.body);
    if (!validation.valid) {
      return sendError(res, ERROR_CODES.VALIDATION, validation.errors.join(' '), 400);
    }


    const normalizedMaxEmployees = maxEmployees !== undefined ? Number(maxEmployees) : undefined;
    const normalizedPlanExpiresAt = planExpiresAt === '' ? null : planExpiresAt;

    let normalizedCustomDomain = customDomain;
    if (customDomain !== undefined && customDomain !== null) {
      normalizedCustomDomain = String(customDomain).trim().toLowerCase().replace(/\.$/, '');
      const domainPattern = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
      if (!domainPattern.test(normalizedCustomDomain)) {
        return sendError(res, ERROR_CODES.VALIDATION, 'Enter a valid fully-qualified domain name without protocol, path, or port.', 400);
      }
    }

    const setParts = [`updated_at = NOW()`];
    const params   = [];
    let idx = 1;

    const set = (col, val) => {
      if (val !== undefined) {
        setParts.push(`${col} = $${idx++}`);
        params.push(val);
      }
    };

    set('plan',             normalizedPlan);
    set('plan_expires_at',  normalizedPlanExpiresAt);
    set('max_employees',    normalizedMaxEmployees);
    if (customDomain !== undefined) {
      const domainParam = `$${idx++}`;
      setParts.push(`custom_domain = ${domainParam}`);
      params.push(normalizedCustomDomain);
      // Any actual domain change invalidates previous ownership and certificate state.
      setParts.push(`custom_domain_dns_status = CASE WHEN custom_domain IS DISTINCT FROM ${domainParam} THEN 'pending' ELSE custom_domain_dns_status END`);
      setParts.push(`custom_domain_dns_verified_at = CASE WHEN custom_domain IS DISTINCT FROM ${domainParam} THEN NULL ELSE custom_domain_dns_verified_at END`);
      setParts.push(`custom_domain_dns_provider = CASE WHEN custom_domain IS DISTINCT FROM ${domainParam} THEN NULL ELSE custom_domain_dns_provider END`);
      setParts.push(`custom_domain_ssl_status = CASE WHEN custom_domain IS DISTINCT FROM ${domainParam} THEN 'pending' ELSE custom_domain_ssl_status END`);
      setParts.push(`custom_domain_ssl_verified_at = CASE WHEN custom_domain IS DISTINCT FROM ${domainParam} THEN NULL ELSE custom_domain_ssl_verified_at END`);
      setParts.push(`custom_domain_last_checked_at = CASE WHEN custom_domain IS DISTINCT FROM ${domainParam} THEN NULL ELSE custom_domain_last_checked_at END`);
    }
    set('logo_url',         logoUrl);
    set('primary_color',    primaryColor);
    set('background_color', backgroundColor);
    set('background_url',   backgroundUrl);
    set('sitemap_url',      sitemapUrl);
    set('admin_name',       adminName);
    set('admin_email',      adminEmail);
    set('admin_phone',      adminPhone);

    params.push(req.params.id);

    const rows = await withPlatformAdminRLS(centralPrisma, async (tx) => {
      const updated = await tx.$queryRawUnsafe(
        `UPDATE tenants SET ${setParts.join(', ')}
         WHERE id = ${idx}::uuid AND deleted_at IS NULL
         RETURNING id, name, plan, is_active, updated_at`,
        ...params
      );
      if (updated.length) {
        const allowedFields = ['plan', 'planExpiresAt', 'maxEmployees', 'customDomain', 'logoUrl', 'primaryColor', 'backgroundColor', 'backgroundUrl', 'sitemapUrl', 'adminName', 'adminEmail', 'adminPhone'];
        await recordPlatformAdminAudit(tx, req, {
          action: 'tenant.updated',
          targetType: 'tenant',
          targetId: updated[0].id,
          metadata: { changedFields: allowedFields.filter((field) => req.body?.[field] !== undefined) },
        });
      }
      return updated;
    });

    if (!rows.length) return sendError(res, ERROR_CODES.NOT_FOUND, 'Tenant not found', 404);
    return sendSuccess(res, rows[0], 'Tenant updated');
  } catch (err) {
    logger.error('[Admin/tenant update] Failure:', err);
    return sendError(res, ERROR_CODES.SERVER, 'Failed to update tenant', 500);
  }
});

/**
 * POST /tenants/:id/suspend
 * Suspends a tenant's access to the portal.
 */
router.post('/tenants/:id/suspend', async (req, res) => {
  if (!isValidTenantId(String(req.params.id || ''))) {
    return sendError(res, ERROR_CODES.VALIDATION, 'A valid tenant ID is required.', 400);
  }
  try {
    const rawReason = req.body?.reason;
    if (rawReason !== undefined && typeof rawReason !== 'string') {
      return sendError(res, ERROR_CODES.VALIDATION, 'Suspension reason must be text.', 400);
    }
    const reason = String(rawReason || '').trim().slice(0, 500);
    const rows = await withPlatformAdminRLS(centralPrisma, async (tx) => {
      const updated = await tx.$queryRaw`
        UPDATE tenants
        SET is_active = false,
            suspended_at = NOW(),
            suspension_reason = ${reason || null},
            updated_at = NOW()
        WHERE id = ${req.params.id}::uuid AND deleted_at IS NULL
        RETURNING id, name, is_active, suspended_at
      `;
      if (updated.length) {
        await recordPlatformAdminAudit(tx, req, {
          action: 'tenant.suspended',
          targetType: 'tenant',
          targetId: updated[0].id,
          reason,
          metadata: { changedFields: ['is_active', 'suspended_at', 'suspension_reason'] },
        });
      }
      return updated;
    });
    if (!rows.length) return sendError(res, ERROR_CODES.NOT_FOUND, 'Tenant not found', 404);
    return sendSuccess(res, rows[0], 'Tenant suspended');
  } catch (err) {
    logger.error('[Admin/suspend] Failure:', err);
    return sendError(res, ERROR_CODES.SERVER, 'Failed to suspend', 500);
  }
});

/**
 * POST /tenants/:id/activate
 * Re-activates a suspended tenant.
 */
router.post('/tenants/:id/activate', async (req, res) => {
  const tenantId = String(req.params.id || '');
  if (!isValidTenantId(tenantId)) {
    return sendError(res, ERROR_CODES.VALIDATION, 'A valid tenant ID is required.', 400);
  }
  try {
    const rows = await withPlatformAdminRLS(centralPrisma, async (tx) => {
      const candidates = await tx.$queryRaw`
        SELECT id, name, is_active, db_mode, db_url, schema_name, plan,
               storage_tier, storage_status, is_setup_complete,
               storage_lease_token, storage_lease_expires_at,
               local_db_type, local_db_host, local_db_port, local_db_name,
               local_db_user, local_db_pass, deleted_at
          FROM public.tenants
         WHERE id = ${tenantId}::uuid
           AND deleted_at IS NULL
         FOR UPDATE
      `;
      if (!candidates.length) {
        const error = new Error('Tenant not found.');
        error.code = 'TENANT_NOT_FOUND';
        throw error;
      }
      assertManualTenantActivationAllowed(candidates[0]);
      try {
        resolveTenantStorageTarget(candidates[0], {
          cloudDatabaseUrl: process.env.CLOUD_TENANT_DATABASE_URL
            || (process.env.NODE_ENV === 'development' ? process.env.DEV_TENANT_DATABASE_URL : null),
          decryptValue: (value) => decrypt(value) || value,
        });
      } catch (storageError) {
        const error = new Error('Tenant storage configuration is not eligible for activation. Verify the PostgreSQL target and deployment network policy first.');
        error.code = 'TENANT_STORAGE_CONFIGURATION_INVALID';
        throw error;
      }
      const updated = await tx.$queryRaw`
        UPDATE public.tenants
           SET is_active = true,
               suspended_at = NULL,
               suspension_reason = NULL,
               updated_at = NOW()
         WHERE id = ${tenantId}::uuid
           AND is_active = false
           AND deleted_at IS NULL
        RETURNING id, name, is_active
      `;
      if (updated.length) {
        await recordPlatformAdminAudit(tx, req, {
          action: 'tenant.activated',
          targetType: 'tenant',
          targetId: updated[0].id,
          metadata: { changedFields: ['is_active', 'suspended_at', 'suspension_reason'] },
        });
      }
      return updated;
    });
    if (!rows.length) return sendError(res, ERROR_CODES.CONFLICT, 'Tenant could not be activated.', 409);
    return sendSuccess(res, rows[0], 'Tenant activated');
  } catch (err) {
    if (err.code === 'TENANT_NOT_FOUND') return sendError(res, ERROR_CODES.NOT_FOUND, err.message, 404);
    if (err.code === 'TENANT_NOT_ACTIVATABLE') return sendError(res, ERROR_CODES.CONFLICT, err.message, 409);
    if (err.code === 'TENANT_STORAGE_CONFIGURATION_INVALID') return sendError(res, ERROR_CODES.CONFLICT, err.message, 409);
    logger.error('[Admin/activate] Failure:', err);
    return sendError(res, ERROR_CODES.SERVER, 'Failed to activate', 500);
  }
});

// ================================================================
// GET /api/v1/platform/admin/tenants/:id/deletion-readiness
// Returns whether backup credentials are configured before hard-delete.
// ================================================================
router.get('/tenants/:id/deletion-readiness', async (req, res) => {
  if (!isValidTenantId(req.params.id)) {
    return sendError(res, ERROR_CODES.VALIDATION, 'A valid tenant ID is required.', 400);
  }
  try {
    const data = await withPlatformAdminRLS(centralPrisma, (tx) => getDeletionReadiness(tx, req.params.id));
    return sendSuccess(res, data);
  } catch (err) {
    if (err.status) {
      return sendError(res, err.code || ERROR_CODES.VALIDATION, err.message, err.status);
    }
    logger.error('[Admin/deletion-readiness] Failure:', err);
    return sendError(res, ERROR_CODES.SERVER, 'Failed to load deletion readiness', 500);
  }
});

// ================================================================
// POST /api/v1/platform/admin/tenants/:id/delete-permanent
// Body: { password, reason, confirmExternalDelete, backupConfig }
// ================================================================
/**
 * POST /tenants/:id/delete-permanent
 * Completely wipes a tenant, their schema, and their files. Highly destructive.
 */
router.post('/tenants/:id/delete-permanent', async (req, res) => {
  if (!isValidTenantId(req.params.id)) {
    return sendError(res, ERROR_CODES.VALIDATION, 'A valid tenant ID is required.', 400);
  }
  try {
    const c = getCentral();
    const {
      password,
      reason = '',
      confirmExternalDelete = false,
      backupConfig = null,
    } = req.body;

    // 1. Verify delete password
    const deletePwd = process.env.SUPER_ADMIN_DELETE_PASSWORD;
    if (!deletePwd) {
      return sendError(res, ERROR_CODES.SERVER, 'Delete password not configured on server', 500);
    }
    if (password !== deletePwd) {
      return sendError(res, ERROR_CODES.FORBIDDEN, 'Incorrect delete password', 403);
    }

    const result = await withPlatformAdminRLS(centralPrisma, (tx) => permanentlyDeleteTenant({
      centralDb: tx,
      tenantId: req.params.id,
      actorEmail: req.user?.email,
      reason,
      confirmExternalDelete,
      backupConfig,
    }));

    logger.info(
      `[Admin] Permanent delete: ${result.tenantName} (${result.subdomain}). ` +
      `Backup provider: ${result.backupProvider}, URL: ${result.backupUrl || 'n/a'}, By: ${req.user.email}`
    );
    return sendSuccess(
      res,
      {
        backupProvider: result.backupProvider,
        backupUrl: result.backupUrl,
      },
      'Tenant and all its data permanently deleted'
    );
  } catch (err) {
    if (err.status) {
      return sendError(res, err.code || ERROR_CODES.VALIDATION, err.message, err.status);
    }
    logger.error('[Admin/delete-permanent] Fatal:', err);
    return sendError(res, ERROR_CODES.SERVER, 'Deletion failed', 500);
  }
});

/**
 * DELETE /tenants/:id
 * Soft-deletes a tenant by setting deleted_at.
 */
router.delete('/tenants/:id', async (req, res) => {
  if (!isValidTenantId(req.params.id)) {
    return sendError(res, ERROR_CODES.VALIDATION, 'A valid tenant ID is required.', 400);
  }
  try {
    const rows = await withPlatformAdminRLS(centralPrisma, async (tx) => {
      const updated = await tx.$queryRaw`
        UPDATE tenants
        SET deleted_at = NOW(), is_active = false, updated_at = NOW()
        WHERE id = ${req.params.id}::uuid AND deleted_at IS NULL
        RETURNING id
      `;
      if (updated.length) {
        await recordPlatformAdminAudit(tx, req, {
          action: 'tenant.soft_deleted',
          targetType: 'tenant',
          targetId: updated[0].id,
          metadata: { changedFields: ['deleted_at', 'is_active'] },
        });
      }
      return updated;
    });
    if (!rows.length) return sendError(res, ERROR_CODES.NOT_FOUND, 'Tenant not found', 404);
    return sendSuccess(res, null, 'Tenant deleted');
  } catch (err) {
    logger.error('[Admin/delete] Failure:', err);
    return sendError(res, ERROR_CODES.SERVER, 'Failed to delete', 500);
  }
});

/**
 * GET /tenants/:id/modules
 * Fetches current module access for a tenant.
 */
router.get('/tenants/:id/modules', async (req, res) => {
  if (!isValidTenantId(req.params.id)) {
    return sendError(res, ERROR_CODES.VALIDATION, 'A valid tenant ID is required.', 400);
  }
  try {
    const c = getCentral();
    const rows = await c.$queryRaw`
      SELECT module_name, is_active, enabled_at, disabled_at, custom_price_paise
      FROM tenant_modules
      WHERE tenant_id = ${req.params.id}::uuid
    `;

    const enabled = new Map(rows.map(r => [r.module_name, r]));

    const modules = ALL_MODULES.map(name => ({
      name,
      isActive:   enabled.has(name) ? enabled.get(name).is_active : false,
      enabledAt:  enabled.get(name)?.enabled_at  || null,
      disabledAt: enabled.get(name)?.disabled_at || null,
      customPricePaise: enabled.get(name)?.custom_price_paise ?? null,
    }));

    return sendSuccess(res, { modules });
  } catch (err) {
    logger.error('[Admin/modules get] Failure:', err);
    return sendError(res, ERROR_CODES.SERVER, 'Failed to load modules', 500);
  }
});

/**
 * PUT /tenants/:id/modules
 * Updates which modules a tenant has enabled.
 */
router.put('/tenants/:id/modules', async (req, res) => {
  if (!isValidTenantId(req.params.id)) {
    return sendError(res, ERROR_CODES.VALIDATION, 'A valid tenant ID is required.', 400);
  }
  try {
    const { modules } = req.body;
    if (!Array.isArray(modules) || modules.length > ALL_MODULES.length) {
      return sendError(res, ERROR_CODES.VALIDATION, 'modules must be a bounded array', 400);
    }
    if (modules.some((m) => !m || typeof m.name !== 'string' || !ALL_MODULES.includes(m.name))) {
      return sendError(res, ERROR_CODES.VALIDATION, 'One or more module names are invalid', 400);
    }
    const normalizedModules = modules.map((m) => ({
      name: m.name,
      isActive: m.isActive === true,
      customPricePaise: m.customPricePaise == null ? null : Number(m.customPricePaise),
    }));
    if (normalizedModules.some((m) => m.customPricePaise !== null && (!Number.isSafeInteger(m.customPricePaise) || m.customPricePaise < 0))) {
      return sendError(res, ERROR_CODES.VALIDATION, 'Module custom prices must be non-negative integer paise values', 400);
    }

    await withPlatformAdminRLS(centralPrisma, async (tx) => {
      for (const m of normalizedModules) {
        await tx.$executeRaw`
          INSERT INTO tenant_modules (tenant_id, module_name, is_active, enabled_at, custom_price_paise)
          VALUES (${req.params.id}::uuid, ${m.name}, ${m.isActive}, NOW(), ${m.customPricePaise})
          ON CONFLICT (tenant_id, module_name) DO UPDATE
            SET is_active = EXCLUDED.is_active,
                custom_price_paise = EXCLUDED.custom_price_paise,
                enabled_at = CASE WHEN EXCLUDED.is_active THEN NOW() ELSE tenant_modules.enabled_at END,
                disabled_at = CASE WHEN NOT EXCLUDED.is_active THEN NOW() ELSE NULL END
        `;
      }
      await recordPlatformAdminAudit(tx, req, {
        action: 'tenant.modules.updated',
        targetType: 'tenant',
        targetId: req.params.id,
        metadata: { changedModules: normalizedModules.map(({ name, isActive }) => ({ name, isActive })) },
      });
    });

    return sendSuccess(res, null, 'Modules updated');
  } catch (err) {
    logger.error('[Admin/modules put] Failure:', err);
    return sendError(res, ERROR_CODES.SERVER, 'Failed to update modules', 500);
  }
});

/**
 * GET /tenants/:id/operational-companies
 * Lists tenant-local companies so Platform Admin can select the SMTP owner explicitly.
 */
router.get('/tenants/:id/operational-companies', async (req, res) => {
  if (!isValidTenantId(req.params.id)) {
    return sendError(res, ERROR_CODES.VALIDATION, 'A valid tenant ID is required.', 400);
  }
  try {
    const c = getCentral();
    const tenantRows = await c.$queryRaw`
      SELECT plan, db_url, db_mode, schema_name, storage_tier, storage_status,
             local_db_type, local_db_host, local_db_port, local_db_name,
             local_db_user, local_db_pass
      FROM tenants
      WHERE id = ${req.params.id}::uuid AND deleted_at IS NULL
      LIMIT 1
    `;
    if (!tenantRows.length) return sendError(res, ERROR_CODES.NOT_FOUND, 'Tenant not found', 404);
    const dbUrl = resolveAdminTenantDbUrl(tenantRows[0]);
    if (!dbUrl) return sendSuccess(res, { companies: [] });

    const tenantDb = new PrismaClient({ datasources: { db: { url: dbUrl } } });
    try {
      const companies = await tenantDb.companies.findMany({
        where: { deleted_at: null },
        select: { id: true, name: true, legal_name: true, is_active: true },
        orderBy: { name: 'asc' },
        take: 100,
      });
      return sendSuccess(res, {
        companies: companies.map((company) => ({
          id: company.id,
          name: company.name,
          legalName: company.legal_name,
          isActive: company.is_active,
        })),
      });
    } finally {
      await tenantDb.$disconnect();
    }
  } catch (err) {
    logger.error('[Admin/operational companies] Failure:', err);
    return sendError(res, ERROR_CODES.SERVER, 'Failed to load operational companies', 500);
  }
});

/**
 * GET /tenants/:id/notifications
 * Retrieves notification (SMTP/SMS) config directly from the tenant's database.
 */
router.get('/tenants/:id/notifications', async (req, res) => {
  if (!isValidTenantId(req.params.id)) {
    return sendError(res, ERROR_CODES.VALIDATION, 'A valid tenant ID is required.', 400);
  }
  try {
    const c = getCentral();
    const tenantRows = await c.$queryRaw`
      SELECT plan, db_url, db_mode, schema_name, storage_tier, storage_status,
             local_db_type, local_db_host, local_db_port, local_db_name,
             local_db_user, local_db_pass FROM tenants
      WHERE id = ${req.params.id}::uuid AND deleted_at IS NULL LIMIT 1
    `;
    if (!tenantRows.length) return sendError(res, ERROR_CODES.NOT_FOUND, 'Tenant not found', 404);

    const dbUrl = resolveAdminTenantDbUrl(tenantRows[0]);
    if (!dbUrl) return sendSuccess(res, { companyId: null, config: null, message: 'Tenant DB not provisioned yet' });

    const tenantDb = new PrismaClient({ datasources: { db: { url: dbUrl } } });
    try {
      const companyId = await resolveOperationalCompanyId(tenantDb, req.query.companyId || null);
      const cfg = await tenantDb.notification_config?.findFirst({ where: { company_id: companyId } });
      if (!cfg) return sendSuccess(res, { companyId, config: null });

      return sendSuccess(res, {
        companyId,
        config: {
          emailProvider: cfg.email_provider,
          emailHost: cfg.email_host,
          emailPort: cfg.email_port,
          emailUser: cfg.email_user,
          emailFrom: cfg.email_from,
          emailSsl: cfg.email_ssl,
          emailVerified: cfg.email_verified,
          hasEmailPass: !!cfg.email_pass_enc,
          smsProvider: cfg.sms_provider,
          smsSenderId: cfg.sms_sender_id,
          hasSmsKey: !!cfg.sms_api_key_enc,
          waProvider: cfg.wa_provider,
          waPhoneId: cfg.wa_phone_id,
          hasWaKey: !!cfg.wa_api_key_enc,
        },
      });
    } finally {
      await tenantDb.$disconnect();
    }
  } catch (err) {
    if (err.message === 'OPERATIONAL_COMPANY_ID_REQUIRED') {
      return sendError(res, ERROR_CODES.VALIDATION, 'Select an operational company; this tenant contains multiple companies.', 409);
    }
    if (err.message === 'OPERATIONAL_COMPANY_NOT_FOUND') {
      return sendError(res, ERROR_CODES.NOT_FOUND, 'Operational company not found for this tenant.', 404);
    }
    logger.error('[Admin/notifications get] Failure:', err);
    return sendError(res, ERROR_CODES.SERVER, 'Failed to load notification config', 500);
  }
});

/**
 * PUT /tenants/:id/notifications
 * Updates notification settings in the tenant's explicitly selected operational company.
 */
router.put('/tenants/:id/notifications', async (req, res) => {
  if (!isValidTenantId(req.params.id)) {
    return sendError(res, ERROR_CODES.VALIDATION, 'A valid tenant ID is required.', 400);
  }
  try {
    const c = getCentral();
    const tenantRows = await c.$queryRaw`
      SELECT plan, db_url, db_mode, schema_name, storage_tier, storage_status,
             local_db_type, local_db_host, local_db_port, local_db_name,
             local_db_user, local_db_pass FROM tenants
      WHERE id = ${req.params.id}::uuid AND deleted_at IS NULL LIMIT 1
    `;
    if (!tenantRows.length) return sendError(res, ERROR_CODES.NOT_FOUND, 'Tenant not found', 404);

    const dbUrl = resolveAdminTenantDbUrl(tenantRows[0]);
    if (!dbUrl) return sendError(res, ERROR_CODES.VALIDATION, 'Tenant DB not provisioned yet', 400);

    const {
      companyId: requestedCompanyId,
      emailProvider = 'smtp',
      emailHost, emailPort = 587, emailUser, emailPass,
      emailFrom, emailSsl = false,
      smsProvider = 'none', smsApiKey, smsSenderId,
      waProvider = 'none', waApiKey, waPhoneId,
    } = req.body || {};

    const tenantDb = new PrismaClient({ datasources: { db: { url: dbUrl } } });
    try {
      const companyId = await resolveOperationalCompanyId(tenantDb, requestedCompanyId || null);
      const data = {
        email_provider: emailProvider,
        email_host: emailHost || null,
        email_port: emailPort ? Number(emailPort) : null,
        email_user: emailUser || null,
        email_from: emailFrom || null,
        email_ssl: !!emailSsl,
        email_verified: false,
        sms_provider: smsProvider,
        sms_sender_id: smsSenderId || null,
        wa_provider: waProvider,
        wa_phone_id: waPhoneId || null,
        updated_at: new Date(),
      };

      if (emailPass) data.email_pass_enc = encrypt(emailPass);
      if (smsApiKey) data.sms_api_key_enc = encrypt(smsApiKey);
      if (waApiKey) data.wa_api_key_enc = encrypt(waApiKey);

      const existing = await tenantDb.notification_config.findFirst({ where: { company_id: companyId } });
      if (existing) {
        const updated = await tenantDb.notification_config.updateMany({
          where: { id: existing.id, company_id: companyId },
          data,
        });
        if (updated.count !== 1) throw new Error('NOTIFICATION_CONFIG_OWNERSHIP_CONFLICT');
      } else {
        await tenantDb.notification_config.create({ data: { ...data, company_id: companyId } });
      }

      const changedFields = Object.keys(req.body || {}).filter((field) =>
        !['emailPass', 'smsApiKey', 'waApiKey'].includes(field)
      );
      await withPlatformAdminRLS(centralPrisma, (tx) => recordPlatformAdminAudit(tx, req, {
        action: 'tenant.notifications.updated',
        targetType: 'tenant',
        targetId: req.params.id,
        metadata: {
          operationalCompanyId: companyId,
          changedFields,
          emailSecretUpdated: !!emailPass,
          smsSecretUpdated: !!smsApiKey,
          whatsappSecretUpdated: !!waApiKey,
        },
      }));

      return sendSuccess(res, { companyId }, 'Notification config saved');
    } finally {
      await tenantDb.$disconnect();
    }
  } catch (err) {
    if (err.message === 'OPERATIONAL_COMPANY_ID_REQUIRED') {
      return sendError(res, ERROR_CODES.VALIDATION, 'Select an operational company; this tenant contains multiple companies.', 409);
    }
    if (err.message === 'OPERATIONAL_COMPANY_NOT_FOUND') {
      return sendError(res, ERROR_CODES.NOT_FOUND, 'Operational company not found for this tenant.', 404);
    }
    logger.error('[Admin/notifications put] Failure:', err);
    return sendError(res, ERROR_CODES.SERVER, 'Failed to save notification config', 500);
  }
});

/**
 * POST /tenants/:id/notifications/test
 * Sends a test email using the selected operational company's SMTP configuration.
 */
router.post('/tenants/:id/notifications/test', async (req, res) => {
  if (!isValidTenantId(req.params.id)) {
    return sendError(res, ERROR_CODES.VALIDATION, 'A valid tenant ID is required.', 400);
  }
  try {
    const c = getCentral();
    const tenantRows = await c.$queryRaw`
      SELECT plan, db_url, db_mode, schema_name, storage_tier, storage_status,
             local_db_type, local_db_host, local_db_port, local_db_name,
             local_db_user, local_db_pass, admin_email FROM tenants
      WHERE id = ${req.params.id}::uuid AND deleted_at IS NULL LIMIT 1
    `;
    if (!tenantRows.length) return sendError(res, ERROR_CODES.NOT_FOUND, 'Tenant not found', 404);

    const dbUrl = resolveAdminTenantDbUrl(tenantRows[0]);
    if (!dbUrl) return sendError(res, ERROR_CODES.VALIDATION, 'Tenant DB not provisioned', 400);
    const toEmail = req.body.toEmail || tenantRows[0].admin_email;

    const tenantDb = new PrismaClient({ datasources: { db: { url: dbUrl } } });
    let companyId;
    let cfg;
    try {
      companyId = await resolveOperationalCompanyId(tenantDb, req.body.companyId || null);
      cfg = await tenantDb.notification_config.findFirst({ where: { company_id: companyId } });
    } finally {
      await tenantDb.$disconnect();
    }

    if (!cfg || !cfg.email_host || !cfg.email_user) {
      return sendError(res, ERROR_CODES.VALIDATION, 'SMTP not configured for this operational company', 400);
    }
    if (!toEmail) return sendError(res, ERROR_CODES.VALIDATION, 'No email address to test', 400);

    const pass = cfg.email_pass_enc ? tryDecrypt(cfg.email_pass_enc) : '';
    const transporter = nodemailer.createTransport(buildSmtpTransportOptions({
      host: cfg.email_host,
      port: cfg.email_port || 587,
      secure: cfg.email_ssl || false,
      user: cfg.email_user,
      pass,
    }));

    try {
      await transporter.verify();
      await transporter.sendMail({
        from: cfg.email_from || cfg.email_user,
        to: toEmail,
        subject: 'SMTP test from Syntern HRMS',
        html: `<p>SMTP configuration is working correctly for your Syntern HRMS account.</p>
               <p>Sent at: ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST</p>`,
      });
    } finally {
      transporter.close();
    }

    const tenantDb2 = new PrismaClient({ datasources: { db: { url: dbUrl } } });
    try {
      const updated = await tenantDb2.notification_config.updateMany({
        where: { id: cfg.id, company_id: companyId },
        data: { email_verified: true, updated_at: new Date() },
      });
      if (updated.count !== 1) throw new Error('NOTIFICATION_CONFIG_OWNERSHIP_CONFLICT');
    } finally {
      await tenantDb2.$disconnect();
    }

    await withPlatformAdminRLS(centralPrisma, (tx) => recordPlatformAdminAudit(tx, req, {
      action: 'tenant.notifications.smtp_test_sent',
      targetType: 'tenant',
      targetId: req.params.id,
      metadata: { operationalCompanyId: companyId, deliveryVerified: true },
    }));

    return sendSuccess(res, { sentTo: toEmail, companyId }, 'Test email sent successfully');
  } catch (err) {
    if (err.message === 'OPERATIONAL_COMPANY_ID_REQUIRED') {
      return sendError(res, ERROR_CODES.VALIDATION, 'Select an operational company; this tenant contains multiple companies.', 409);
    }
    if (err.message === 'OPERATIONAL_COMPANY_NOT_FOUND') {
      return sendError(res, ERROR_CODES.NOT_FOUND, 'Operational company not found for this tenant.', 404);
    }
    logger.error('[Admin/test email] Failure:', err);
    return sendError(res, ERROR_CODES.SERVER, `SMTP test failed: ${err.message}`, 500);
  }
});

router.get('/settings', async (req, res) => {
  try {
    const c = getCentral();

    // Get year for analytics stats
    const year = new Date().getFullYear();

    // 1. Define "Source of Truth" structure matching Frontend exactly
    const settings = {
      'Email / SMTP': {
        smtpHost:   process.env.SMTP_HOST || '',
        smtpPort:   Number(process.env.SMTP_PORT || 587),
        smtpUser:   process.env.SMTP_USER || '',
        smtpFrom:   process.env.SMTP_FROM || process.env.SMTP_USER || '',
        smtpSecure: process.env.SMTP_SECURE === 'true',
        smtpPass:   process.env.SMTP_PASS ? '********' : '',
        hasSmtpPass: !!process.env.SMTP_PASS
      },
      'SMS gateway': {
        smsProvider: process.env.SMS_PROVIDER || 'none',
        smsApiKey:   process.env.SMS_API_KEY ? '********' : '',
        smsSenderId: process.env.SMS_SENDER_ID || '',
        hasSmsKey:   !!process.env.SMS_API_KEY
      },
      'GST settings': {
        gstScrapeMode: process.env.GST_SCRAPE_MODE || 'playwright',
        gstCacheDays:  process.env.GST_CACHE_DAYS || '30',
        automationEnabled: true
      },
      'Platform': {
        platformName: process.env.PRODUCT_NAME || 'Syntern HRMS',
        primaryDomain: process.env.PRODUCT_DOMAIN || 'syntern.in',
        supportEmail: process.env.SUPPORT_EMAIL || 'support@syntern.in',
        trialDays:    process.env.DEFAULT_TRIAL_DAYS || '14',
        primaryColor: '#2563eb',
        backgroundColor: '#f8fafc',
        logoUrl:      null,
        sitemapUrl:   null
      },
      'Marketing': {
        heroHeading: "India's smartest HRMS",
        heroSubhead: "Payroll, Compliance, and KYC automation in one place.",
        ctaText: "Start free 14-day trial",
        ctaUrl: "/register",
        pricingStarter: "2999",
        pricingPro: "7999",
        showTestimonials: true
      },
      'Security': {
        jwtExpiry: process.env.JWT_ACCESS_EXPIRES || '15m',
        maxLoginAttempts: process.env.MAX_LOGIN_ATTEMPTS || '5',
        rateLimit: process.env.RATE_LIMIT || '100'
      }
    };

    // 2. Fetch from Database
    const rows = await c.$queryRaw`SELECT id, values FROM platform_settings`;
    logger.info(`${THEME.ICONS.INFO} [Admin/settings] Fetching from DB (Total: ${rows.length} records)`);

    // 3. Merge DB values on top of Environment defaults
    rows.forEach(r => { 
      let vals = r.values || {};
      // Safety: Handle case where DB might return JSON as string
      if (typeof vals === 'string') { try { vals = JSON.parse(vals); } catch (e) { vals = {}; } }
      vals = maskSensitiveSettings(vals);

      const key = normalizeSectionId(r.id);

      // Preserve UI presence flags while ensuring unknown/nested secret fields
      // are also masked before any section is returned to the browser.
      if (key === 'Email / SMTP' && vals.smtpPass) vals.hasSmtpPass = true;
      if (key === 'SMS gateway' && vals.smsApiKey) vals.hasSmsKey = true;
      if (key === 'GST settings' && vals.gstApiKey) vals.hasGstApiKey = true;

      if (settings[key]) {
        settings[key] = { ...settings[key], ...vals }; 
      } else {
        settings[key] = vals; // Unknown section in DB
      }
    });

    logger.debug(`${THEME.ICONS.SUCCESS} [Admin/settings] Fetched sections: ${Object.keys(settings).join(', ')}`);
    
    return sendSuccess(res, settings);
  } catch (err) {
    logger.error(`${THEME.ICONS.ERROR} [Admin/settings fetch] Failure:`, err);
    return sendError(res, ERROR_CODES.SERVER, 'Failed to fetch settings', 500);
  }
});

/**
 * PUT /settings
 * Saves global platform configuration (Platform, SMTP, SMS, etc.)
 */
router.put('/settings', async (req, res) => {
  try {
    const c = getCentral();
    let { section, values } = req.body;

    if (!section || !values) {
      return sendError(res, ERROR_CODES.VALIDATION, 'Section and values are required', 400);
    }

    const targetId = normalizeSectionId(section);
    if (typeof targetId !== 'string' || !targetId) {
      return sendError(res, ERROR_CODES.VALIDATION, 'Settings section is invalid', 400);
    }
    validatePlatformSettingsUpdate(targetId, values);
    let changedFields = Object.keys(values);

    logger.info(`${THEME.ICONS.SAVE} [Admin/settings] Updating section: ${targetId}`);

    // Security: Encrypt sensitive data across different sections
    if (targetId === 'Email / SMTP' && values.smtpPass && values.smtpPass !== '********') {
      values.smtpPass = encrypt(values.smtpPass);
    } else if (targetId === 'Email / SMTP' && values.smtpPass === '********') {
      delete values.smtpPass; 
    }

    if (targetId === 'SMS gateway' && values.smsApiKey && values.smsApiKey !== '********') {
      values.smsApiKey = encrypt(values.smsApiKey);
    } else if (targetId === 'SMS gateway' && values.smsApiKey === '********') {
      delete values.smsApiKey;
    }

    if (targetId === 'GST settings' && values.gstApiKey && values.gstApiKey !== '********') {
      values.gstApiKey = encrypt(values.gstApiKey);
    } else if (targetId === 'GST settings' && values.gstApiKey === '********') {
      delete values.gstApiKey;
    }

    changedFields = Object.keys(values);
    if (!changedFields.length) return sendSuccess(res, null, 'No settings changes to save');
    await withPlatformAdminRLS(centralPrisma, async (tx) => {
      await tx.$executeRaw`
        INSERT INTO platform_settings (id, values, updated_at)
        VALUES (${targetId}, ${JSON.stringify(values)}::jsonb, NOW())
        ON CONFLICT (id) DO UPDATE SET
          values = platform_settings.values || ${JSON.stringify(values)}::jsonb,
          updated_at = NOW()
      `;
      await recordPlatformAdminAudit(tx, req, {
        action: 'platform.settings.updated',
        targetType: 'platform_settings',
        metadata: { section: targetId, changedFields },
      });
    });

    return sendSuccess(res, null, 'Settings saved');
  } catch (err) {
    if (err.status === 400) return sendError(res, ERROR_CODES.VALIDATION, err.message, 400);
    logger.error('[Admin/settings update] Failure:', err);
    return sendError(res, ERROR_CODES.SERVER, 'Failed to save settings', 500);
  }
});

/**
 * POST /test-smtp
 * Sends a test email using the platform-level SMTP configuration defined in .env.
 */
router.post('/test-smtp', async (req, res) => {
  try {
    const c = getCentral();
    const { toEmail, host, port, user, pass, secure, from } = req.body;
    if (!toEmail) return sendError(res, ERROR_CODES.VALIDATION, `${THEME.ICONS.WARNING} Recipient email required`, 400);

    // 1. Try to get saved settings from DB to use as fallback if not in req.body
    const dbSettings = await c.$queryRaw`SELECT values FROM platform_settings WHERE id = 'Email / SMTP' LIMIT 1`;
    const saved = dbSettings[0]?.values || {};

    // 2. Order of priority: UI Input > Database Saved > .env File
    const smtpHost = host || saved.smtpHost || process.env.SMTP_HOST;
    const smtpPort = Number(port || saved.smtpPort || process.env.SMTP_PORT || 587);
    const smtpUser = user || saved.smtpUser || process.env.SMTP_USER || '';
    const smtpPass = pass || tryDecrypt(saved.smtpPass) || process.env.SMTP_PASS;
    const smtpFrom = from || saved.smtpFrom || process.env.SMTP_FROM || smtpUser;
    
    let smtpSecureInput = secure !== undefined ? secure : saved.smtpSecure;
    
    // Auto-resolve security based on port to prevent "wrong version number" errors
    // Port 587 must use secure: false (STARTTLS)
    // Port 465 must use secure: true (Implicit SSL/TLS)
    let smtpSecure = smtpSecureInput !== undefined ? (smtpSecureInput === 'true' || smtpSecureInput === true) : process.env.SMTP_SECURE === 'true';
    if (smtpPort === 587) smtpSecure = false;
    if (smtpPort === 465) smtpSecure = true;

    const transporter = nodemailer.createTransport(buildSmtpTransportOptions({
      host: smtpHost,
      port: smtpPort,
      secure: smtpSecure,
      user: smtpUser,
      pass: smtpPass,
    }));

    await transporter.sendMail({
      from:    smtpFrom,
      to:      toEmail,
      subject: `${THEME.ICONS.SUCCESS} Platform SMTP Test`,
      text:    `${THEME.ICONS.INFO} If you are reading this, your platform-level SMTP configuration is working correctly.`,
    });

    await withPlatformAdminRLS(centralPrisma, (tx) => recordPlatformAdminAudit(tx, req, {
      action: 'platform.smtp_test_sent',
      targetType: 'platform_settings',
      metadata: { deliveryVerified: true },
    }));

    return sendSuccess(res, { sentTo: toEmail }, 'Test email sent');
  } catch (err) {
    logger.error(`${THEME.ICONS.ERROR} [Admin/test-smtp] Failure:`, err);
    return sendError(res, ERROR_CODES.SERVER, 'SMTP test failed. Check the platform server logs for diagnostic details.', 500);
  }
});


// ================================================================
// GET /tenants/:id/migration-history
// Returns the latest read-only inventory audit snapshots for one tenant.
// ================================================================
router.get('/tenants/:id/migration-history', async (req, res) => {
  const tenantId = req.params.id;
  if (!isValidTenantId(tenantId)) {
    return sendError(res, ERROR_CODES.NOT_FOUND, 'Invalid tenant ID format', 404);
  }
  try {
    const rows = await withPlatformAdminRLS(centralPrisma, (tx) => tx.$queryRaw`
      SELECT id, status, source_schema, destination_schema,
             source_storage_tier, target_storage_tier, blockers,
             inventory, requested_by_email, created_at
      FROM tenant_migration_jobs
      WHERE tenant_id = ${tenantId}::uuid
      ORDER BY created_at DESC
      LIMIT 20
    `);
    return sendSuccess(res, rows, 'Tenant migration audit history loaded');
  } catch (err) {
    logger.error('[Admin/tenant-migration-history] Failure:', err);
    return sendError(res, ERROR_CODES.SERVER, 'Unable to load tenant migration audit history', 500);
  }
});

// ================================================================
// GET /tenants/:id/migration-preview
// Read-only inventory for shared-schema to paid dedicated-schema migration.
// No schema creation, data copy, or tenant activation is performed.
// ================================================================
router.get('/tenants/:id/migration-preview', async (req, res) => {
  const tenantId = req.params.id;
  if (!isValidTenantId(tenantId)) {
    return sendError(res, ERROR_CODES.NOT_FOUND, 'Invalid tenant ID format', 404);
  }
  try {
    const rows = await withPlatformAdminRLS(centralPrisma, (tx) => tx.$queryRaw`
      SELECT id, plan, gstin, pan, db_mode, db_url, schema_name, storage_tier, storage_status,
             local_db_type, local_db_host, local_db_port, local_db_name, local_db_user, local_db_pass
      FROM tenants
      WHERE id = ${tenantId}::uuid AND deleted_at IS NULL
      LIMIT 1
    `);
    if (!rows.length) return sendError(res, ERROR_CODES.NOT_FOUND, 'Tenant not found', 404);

    const tenant = rows[0];
    if (tenant.db_mode !== 'cloud' || tenant.storage_tier !== 'shared') {
      return sendError(res, ERROR_CODES.VALIDATION,
        'Migration preview is currently for managed-cloud tenants moving from shared public storage to a dedicated schema.',
        409, { code: 'TENANT_STORAGE_NOT_MIGRATABLE' });
    }

    const source = resolveTenantStorageTarget(tenant, {
      cloudDatabaseUrl: process.env.CLOUD_TENANT_DATABASE_URL,
      decryptValue: (value) => decrypt(value) || value,
    });
    const inventory = await inspectTenantMigration({
      databaseUrl: source.databaseUrl,
      centralDatabaseUrl: process.env.CENTRAL_DATABASE_URL,
      centralSchema: 'public',
      tenantId,
      gstin: tenant.gstin,
      pan: tenant.pan,
      sourceSchema: source.schemaName,
      destinationSchema: deriveTenantSchemaName(tenantId),
    });
    const status = inventory.blockers.length ? 'blocked' : 'inventory_only';
    const jobRows = await withPlatformAdminRLS(centralPrisma, (tx) => tx.$queryRaw`
      INSERT INTO tenant_migration_jobs (
        tenant_id, status, source_schema, destination_schema,
        source_storage_tier, target_storage_tier, inventory, blockers,
        requested_by_email, created_at
      ) VALUES (
        ${tenantId}::uuid, ${status}, ${inventory.sourceSchema},
        ${inventory.destinationSchema}, ${tenant.storage_tier},
        'dedicated_schema', ${JSON.stringify(inventory)}::jsonb,
        ${JSON.stringify(inventory.blockers)}::jsonb,
        ${req.user?.email || null}, NOW()
      )
      RETURNING id
    `);
    inventory.jobId = jobRows[0]?.id || null;
    inventory.jobStatus = status;
    return sendSuccess(res, inventory, 'Read-only migration inventory generated and audited');
  } catch (err) {
    logger.error('[Admin/tenant-migration-preview] Failure:', err);
    return sendError(res, ERROR_CODES.SERVER, 'Unable to generate tenant migration inventory', 500);
  }
});

module.exports = router;
