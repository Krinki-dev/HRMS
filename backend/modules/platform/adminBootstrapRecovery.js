'use strict';

const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { PrismaClient } = require('@prisma/client');
const { centralPrisma } = require('../../shared/utils/centralPrisma');
const { withPlatformAdminRLS } = require('../../shared/utils/rlsContext');
const { decrypt } = require('../../shared/utils/encryption');
const { resolveTenantStorageTarget } = require('../../shared/utils/tenantStorageResolver');
const emailService = require('../../shared/utils/emailService');
const logger = require('../../shared/utils/logger');

const TOKEN_TTL_MINUTES = 20;
const GENERIC_MESSAGE = 'If the administrator account is eligible for recovery, a secure setup link will be sent to its registered email address.';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}
function tokenDigest(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function hasExactlyOneMatch(rows) {
  return Array.isArray(rows) && rows.length === 1;
}

// Recovery links must stay on a platform-controlled hostname. Custom domains
// are only syntax-validated at registration; DNS ownership and TLS readiness
// are not implemented yet, so they must never receive password-reset tokens.
function buildRecoveryPortalUrl(tenant) {
  const subdomain = String(tenant?.subdomain || '').trim().toLowerCase();
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(subdomain)) {
    throw new Error('A valid tenant subdomain is required for administrator recovery.');
  }
  return `https://${subdomain}.syntern.in`;
}
function buildRecoveryDatabaseUrl(tenant) {
  // Recovery may access only a failed, expired provisioning record. The normal
  // resolver intentionally rejects failed state; clone it as ready only after
  // the explicit state/lease/identity checks below, without changing Central DB.
  const recoveryTenant = { ...tenant, storage_status: 'ready' };
  return resolveTenantStorageTarget(recoveryTenant, {
    cloudDatabaseUrl: process.env.CLOUD_TENANT_DATABASE_URL
      || (process.env.NODE_ENV === 'development' ? process.env.DEV_TENANT_DATABASE_URL : null),
    decryptValue: (value) => decrypt(value) || value,
  }).databaseUrl;
}

async function requestAdminBootstrapRecovery(req, res) {
  const email = normalizeEmail(req.body?.email);
  const subdomain = String(req.body?.subdomain || '').trim().toLowerCase();
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
      || !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(subdomain)) {
    return res.status(200).json({ success: true, message: GENERIC_MESSAGE });
  }

  let tenantDb;
  let tenantIdForCleanup = null;
  try {
    const rows = await withPlatformAdminRLS(centralPrisma, (tx) => tx.$queryRaw`
      SELECT id, operational_company_id, name, subdomain, custom_domain,
             admin_email, admin_name, db_mode, db_url, schema_name,
             storage_tier, storage_status, storage_lease_token, storage_lease_expires_at,
             local_db_type, local_db_host, local_db_port, local_db_name,
             local_db_user, local_db_pass, plan, is_active, deleted_at
        FROM tenants
       WHERE LOWER(admin_email) = ${email}
         AND subdomain = ${subdomain}
         AND deleted_at IS NULL
         AND is_active = false
         AND storage_status = 'failed'
         AND storage_error_code = 'TENANT_SEED_FAILED'
         AND operational_company_id IS NOT NULL
         AND storage_tier <> 'legacy_unclassified'
         AND storage_lease_token IS NULL
         AND (storage_lease_expires_at IS NULL OR storage_lease_expires_at <= NOW())
       LIMIT 1
    `);
    const tenant = rows[0];
    if (!tenant || !tenant.operational_company_id) {
      return res.status(200).json({ success: true, message: GENERIC_MESSAGE });
    }

    const databaseUrl = buildRecoveryDatabaseUrl(tenant);
    tenantDb = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
    await tenantDb.$connect();
    const adminRows = await tenantDb.users.findMany({
      where: {
        email,
        company_id: tenant.operational_company_id,
        is_active: true,
        deleted_at: null,
      },
      include: { role: { select: { name: true, company_id: true } } },
      take: 2,
    });
    if (!hasExactlyOneMatch(adminRows)) {
      return res.status(200).json({ success: true, message: GENERIC_MESSAGE });
    }
    const admin = adminRows[0];
    if (admin.role?.name !== 'Super Admin' || admin.role?.company_id !== tenant.operational_company_id) {
      return res.status(200).json({ success: true, message: GENERIC_MESSAGE });
    }
    const operationalCompany = await tenantDb.companies.findFirst({
      where: { id: tenant.operational_company_id, is_active: true },
      select: { id: true },
    });
    if (!operationalCompany) return res.status(200).json({ success: true, message: GENERIC_MESSAGE });

    const indexRows = await withPlatformAdminRLS(centralPrisma, (tx) => tx.$queryRaw`
      SELECT id FROM central_user_index
       WHERE company_id = ${tenant.id}::uuid
         AND user_id = ${admin.id}::uuid
         AND LOWER(email) = ${email}
         AND is_active = false
       LIMIT 2
    `);
    if (!hasExactlyOneMatch(indexRows)) {
      return res.status(200).json({ success: true, message: GENERIC_MESSAGE });
    }

    await withPlatformAdminRLS(centralPrisma, (tx) => tx.$executeRaw`
      DELETE FROM platform_admin_bootstrap_tokens
       WHERE expires_at < NOW() - INTERVAL '7 days'
    `);

    const rawToken = crypto.randomBytes(32).toString('base64url');
    const tokenHash = tokenDigest(rawToken);
    const expiresAt = new Date(Date.now() + TOKEN_TTL_MINUTES * 60 * 1000);
    await withPlatformAdminRLS(centralPrisma, async (tx) => {
      await tx.$executeRaw`
        UPDATE platform_admin_bootstrap_tokens SET consumed_at = NOW()
         WHERE tenant_id = ${tenant.id}::uuid AND consumed_at IS NULL
      `;
      await tx.$executeRaw`
      INSERT INTO platform_admin_bootstrap_tokens
        (id, tenant_id, operational_company_id, user_id, token_hash, expires_at, created_at)
      VALUES
        (gen_random_uuid(), ${tenant.id}::uuid, ${tenant.operational_company_id}::uuid,
         ${admin.id}::uuid, ${tokenHash}, ${expiresAt}, NOW())
      `;
    });
    tenantIdForCleanup = tenant.id;

    const portal = buildRecoveryPortalUrl(tenant);
    const resetLink = `${portal}/admin-bootstrap?token=${encodeURIComponent(rawToken)}&workspace=${encodeURIComponent(tenant.subdomain)}`;
    await emailService.sendPasswordReset(null, null, {
      email,
      name: email,
      resetLink,
      expiryMinutes: TOKEN_TTL_MINUTES,
    });
    return res.status(200).json({ success: true, message: GENERIC_MESSAGE });
  } catch (error) {
    // If delivery fails after a token was persisted, revoke it immediately.
    // This prevents an undelivered credential-reset token from remaining usable.
    if (tenantIdForCleanup) {
      try {
        await withPlatformAdminRLS(centralPrisma, (tx) => tx.$executeRaw`
          UPDATE platform_admin_bootstrap_tokens
             SET consumed_at = NOW()
           WHERE tenant_id = ${tenantIdForCleanup}::uuid
             AND consumed_at IS NULL
        `);
      } catch (cleanupError) {
        logger.error('[admin-bootstrap] Failed to revoke undelivered recovery token', {
          code: cleanupError.code,
          message: cleanupError.message,
        });
      }
    }
    logger.error('[admin-bootstrap] Recovery request failed', { code: error.code, message: error.message });
    // Never expose tenant existence, storage details, or database errors.
    return res.status(200).json({ success: true, message: GENERIC_MESSAGE });
  } finally {
    if (tenantDb) await tenantDb.$disconnect().catch(() => {});
  }
}

async function completeAdminBootstrapRecovery(req, res) {
  const token = String(req.body?.token || '');
  const password = String(req.body?.password || '');
  if (!/^[A-Za-z0-9_-]{40,64}$/.test(token)
      || password.length < 12 || password.length > 128
      || !/[a-z]/.test(password) || !/[A-Z]/.test(password)
      || !/[0-9]/.test(password) || !/[^A-Za-z0-9]/.test(password)
      || /[\x00-\x1F\x7F]/.test(password)) {
    return res.status(400).json({ success: false, message: 'Invalid or expired recovery link, or password does not meet the minimum requirements.' });
  }

  let tenantDb;
  try {
    const digest = tokenDigest(token);
    const candidates = await withPlatformAdminRLS(centralPrisma, (tx) => tx.$queryRaw`
      SELECT tok.id AS token_id, tok.tenant_id, tok.operational_company_id, tok.user_id,
             t.id AS id, t.name, t.subdomain, t.custom_domain, t.admin_email,
             t.db_mode, t.db_url, t.schema_name, t.storage_tier, t.storage_status,
             t.storage_lease_token, t.storage_lease_expires_at, t.local_db_type, t.local_db_host,
             t.local_db_port, t.local_db_name, t.local_db_user, t.local_db_pass,
             t.plan, t.is_active, t.deleted_at
        FROM platform_admin_bootstrap_tokens tok
        INNER JOIN tenants t ON t.id = tok.tenant_id
       WHERE tok.token_hash = ${digest}
         AND tok.consumed_at IS NULL
         AND tok.expires_at > NOW()
         AND t.is_active = false
         AND t.storage_status = 'failed'
         AND t.storage_error_code = 'TENANT_SEED_FAILED'
         AND t.deleted_at IS NULL
         AND t.operational_company_id = tok.operational_company_id
         AND t.storage_lease_token IS NULL
         AND (t.storage_lease_expires_at IS NULL OR t.storage_lease_expires_at <= NOW())
       LIMIT 1
    `);
    const candidate = candidates[0];
    if (!candidate || !UUID_RE.test(String(candidate.user_id))) {
      return res.status(400).json({ success: false, message: 'Invalid or expired recovery link.', ...(process.env.NODE_ENV === 'test' ? { reason: 'CANDIDATE_NOT_FOUND' } : {}) });
    }

    const databaseUrl = buildRecoveryDatabaseUrl(candidate);
    tenantDb = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
    await tenantDb.$connect();
    const admin = await tenantDb.users.findFirst({
      where: {
        id: candidate.user_id,
        email: normalizeEmail(candidate.admin_email),
        company_id: candidate.operational_company_id,
        is_active: true,
        deleted_at: null,
      },
      include: { role: { select: { name: true, company_id: true } } },
    });
    if (!admin || admin.role?.name !== 'Super Admin' || admin.role?.company_id !== candidate.operational_company_id) {
      return res.status(400).json({ success: false, message: 'Administrator account could not be verified.', ...(process.env.NODE_ENV === 'test' ? { reason: 'ADMIN_IDENTITY_MISMATCH' } : {}) });
    }

    const operationalCompany = await tenantDb.companies.findFirst({
      where: { id: candidate.operational_company_id, is_active: true },
      select: { id: true },
    });
    if (!operationalCompany) return res.status(400).json({ success: false, message: 'Administrator account could not be verified.', ...(process.env.NODE_ENV === 'test' ? { reason: 'COMPANY_NOT_FOUND' } : {}) });

    const passwordHash = await bcrypt.hash(password, 12);
    // The token row is locked while the tenant password is updated. A repeated
    // request after a Central transaction failure remains safe and idempotent.
    await withPlatformAdminRLS(centralPrisma, async (tx) => {
      const locked = await tx.$queryRaw`
        SELECT id FROM platform_admin_bootstrap_tokens
         WHERE id = ${candidate.token_id}::uuid
           AND token_hash = ${digest}
           AND consumed_at IS NULL
           AND expires_at > NOW()
         FOR UPDATE
      `;
      if (locked.length !== 1) throw new Error('BOOTSTRAP_TOKEN_ALREADY_USED');

      const current = await tx.$queryRaw`
        SELECT id FROM tenants
         WHERE id = ${candidate.tenant_id}::uuid
           AND operational_company_id = ${candidate.operational_company_id}::uuid
           AND is_active = false AND storage_status = 'failed'
           AND deleted_at IS NULL
           AND storage_lease_token IS NULL
           AND (storage_lease_expires_at IS NULL OR storage_lease_expires_at <= NOW())
         FOR UPDATE
      `;
      if (current.length !== 1) throw new Error('TENANT_RECOVERY_STATE_CHANGED');

      const matchingIndexRows = await tx.$queryRaw`
        SELECT id FROM central_user_index
         WHERE company_id = ${candidate.tenant_id}::uuid
           AND user_id = ${admin.id}::uuid
           AND LOWER(email) = ${admin.email}
           AND is_active = false
         LIMIT 2
      `;
      if (!hasExactlyOneMatch(matchingIndexRows)) throw new Error('TENANT_ADMIN_INDEX_AMBIGUOUS');

      await tenantDb.users.update({
        where: { id: admin.id },
        data: { password_hash: passwordHash, is_first_login: false, token_version: { increment: 1 } },
      });

      const activated = await tx.$queryRaw`
        UPDATE tenants
           SET storage_status = 'ready',
               storage_provisioned_at = COALESCE(storage_provisioned_at, NOW()),
               storage_verified_at = NOW(),
               storage_error_code = NULL,
               is_active = true,
               is_setup_complete = true,
               storage_lease_token = NULL,
               storage_lease_expires_at = NULL,
               updated_at = NOW()
         WHERE id = ${candidate.tenant_id}::uuid
           AND operational_company_id = ${candidate.operational_company_id}::uuid
           AND is_active = false AND storage_status = 'failed'
         RETURNING id
      `;
      if (activated.length !== 1) throw new Error('TENANT_RECOVERY_ACTIVATION_FAILED');

      const indexUpdated = await tx.$executeRaw`
        UPDATE central_user_index
           SET is_active = true, updated_at = NOW()
         WHERE company_id = ${candidate.tenant_id}::uuid
           AND user_id = ${admin.id}::uuid
           AND LOWER(email) = ${admin.email}
      `;
      if (indexUpdated !== 1) throw new Error('TENANT_ADMIN_INDEX_ACTIVATION_FAILED');
      await tx.$executeRaw`
        UPDATE platform_admin_bootstrap_tokens
           SET consumed_at = NOW()
         WHERE id = ${candidate.token_id}::uuid
           AND consumed_at IS NULL
      `;
    });

    return res.status(200).json({ success: true, message: 'Administrator password set successfully. You can now sign in.' });
  } catch (error) {
    logger.error('[admin-bootstrap] Recovery completion failed', { code: error.code, message: error.message });
    return res.status(400).json({ success: false, message: 'Invalid or expired recovery link, or the workspace is not eligible for recovery.', ...(process.env.NODE_ENV === 'test' ? { reason: error.message } : {}) });
  } finally {
    if (tenantDb) await tenantDb.$disconnect().catch(() => {});
  }
}

module.exports = { requestAdminBootstrapRecovery, completeAdminBootstrapRecovery, buildRecoveryPortalUrl, hasExactlyOneMatch };
