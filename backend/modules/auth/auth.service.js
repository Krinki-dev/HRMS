'use strict';

const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const logger = require('../../shared/utils/logger');
const emailSvc = require('../../shared/utils/emailService');
const { centralPrisma } = require('../../shared/utils/centralPrisma');
const { withPlatformAdminRLS } = require('../../shared/utils/rlsContext');
const { decrypt } = require('../../shared/utils/encryption');
const { resolveTenantStorageTarget } = require('../../shared/utils/tenantStorageResolver');
const { chooseTenantRow } = require('../../shared/utils/tenantSelection');
const { buildOtpScope } = require('../../shared/utils/otpIdentity');

/**
 * Service to handle Authentication, OTP, and Password logic.
 */
const authService = {
  // ─── Token Management ───────────────────────────────────────────────

  signAccessToken(user, permissions, centralTenantId = null, centralPrincipalId = null, tokenVersion = 0) {
    return jwt.sign(
      {
        id: user.id,
        employeeId: user.employee_id,
        companyId: user.company_id,
        centralTenantId: centralTenantId || null,
        tenantId: centralTenantId || null,
        centralPrincipalId: centralPrincipalId || null,
        tokenVersion: Number(tokenVersion) || 0,
        role: user.role?.name || 'employee',
        permissions,
        email: user.email,
      },
      process.env.JWT_ACCESS_SECRET,
      { expiresIn: process.env.JWT_ACCESS_EXPIRES || '15m' }
    );
  },

  signRefreshToken(userId, centralTenantId = null, companyId = null, centralPrincipalId = null, tokenVersion = 0) {
    return jwt.sign(
      { id: userId, centralTenantId: centralTenantId || null, companyId: companyId || null, centralPrincipalId: centralPrincipalId || null, tokenVersion: Number(tokenVersion) || 0, jti: crypto.randomUUID() },
      process.env.JWT_REFRESH_SECRET,
      { expiresIn: process.env.JWT_REFRESH_EXPIRES || '7d' }
    );
  },

  // ─── Tenant & User Helpers ──────────────────────────────────────────

  async getTenantInfo(tenantId) {
    if (!tenantId) return {};
    try {
      const rows = await withPlatformAdminRLS(centralPrisma, (tx) => tx.$queryRaw`
        SELECT id, plan, plan_expires_at, is_setup_complete, name, logo_url
        FROM tenants 
        WHERE id = ${tenantId}::uuid
          AND is_active = true
          AND storage_status = 'ready'
          AND deleted_at IS NULL
        LIMIT 1
      `);
      if (!rows.length) return {};
      return {
        tenantId: rows[0].id,
        plan: rows[0].plan,
        planExpiresAt: rows[0].plan_expires_at,
        isSetupComplete: rows[0].is_setup_complete,
        companyName: rows[0].name,
          logoUrl: rows[0].logo_url || null,
      };
    } catch { return {}; }
  },

  hasActiveEmployee(user) {
    if (!user?.employee_id) return true;
    return !!user.employee && !user.employee.deleted_at
      && ['active', 'probation', 'notice'].includes(String(user.employee.status || '').toLowerCase());
  },

  hasValidCompanyRelations(user) {
    if (!user || !user.role || user.role.deleted_at) return false;
    const roleIsCompanyOwned = user.role.company_id === user.company_id;
    const roleIsGlobalSystem = user.role.company_id == null && user.role.is_system === true;
    if (!roleIsCompanyOwned && !roleIsGlobalSystem) return false;
    if (user.employee_id && (
      !user.employee
      || user.employee.company_id !== user.company_id
    )) return false;
    return true;
  },

  buildUserPayload(user, permissions, tenantInfo = {}, isPlatformAdmin = false) {
    const firstName = user.employee?.first_name || '';
    const lastName = user.employee?.last_name || '';

    return {
      id: user.id,
      name: `${firstName} ${lastName}`.trim() || user.email.split('@')[0],
      email: user.email,
      role: user.role?.name || 'employee',
      permissions,
      isFirstLogin: !!(user.is_first_login && user.employee_id),
      hasEmployeeId: !!user.employee_id,
      employeeId: user.employee_id || null,
      is_platform_admin: isPlatformAdmin,
      employee: user.employee ? {
        id: user.employee.id || null,
        firstName: user.employee.first_name,
        lastName: user.employee.last_name,
        photoUrl: user.employee.photo_url ? `/employees/${user.employee.id}/photo` : null,
      } : null,
      plan: tenantInfo.plan || 'free',
      isSetupComplete: tenantInfo.isSetupComplete ?? true,
      planExpiresAt: tenantInfo.planExpiresAt || null,
      tenantId: tenantInfo.tenantId || null,
      companyName: tenantInfo.companyName || null,
          companyLogoUrl: tenantInfo.logoUrl || null,
    };
  },

  // ─── Core Auth Logic ───────────────────────────────────────────────

  async lookupEmail(email, selectedTenantId = null) {
    const normalizedEmail = email.toLowerCase().trim();
    if (selectedTenantId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(selectedTenantId)) {
      return { found: false, choices: [] };
    }

    const rows = await withPlatformAdminRLS(centralPrisma, (tx) => tx.$queryRaw`
      SELECT ui.company_id AS tenant_id, ui.subdomain, ui.is_platform_admin,
             t.name AS company_name, t.logo_url, t.is_active, t.plan
      FROM central_user_index ui
      INNER JOIN tenants t ON t.id = ui.company_id
      WHERE LOWER(ui.email) = ${normalizedEmail}
        AND ui.is_active = true
        AND t.is_active = true
        AND t.storage_status = 'ready'
        AND t.deleted_at IS NULL
        AND (${selectedTenantId}::uuid IS NULL OR ui.company_id = ${selectedTenantId}::uuid)
      ORDER BY company_name, ui.company_id
    `);

    let eligibleRows = rows || [];
    if (eligibleRows.length === 0) {
      const tenantRows = await withPlatformAdminRLS(centralPrisma, (tx) => tx.$queryRaw`
        SELECT id AS tenant_id, name AS company_name, subdomain, logo_url,
               is_active, plan, false AS is_platform_admin
        FROM tenants
        WHERE LOWER(admin_email) = ${normalizedEmail}
          AND is_active = true
          AND storage_status = 'ready'
          AND deleted_at IS NULL
          AND (${selectedTenantId}::uuid IS NULL OR id = ${selectedTenantId}::uuid)
        ORDER BY LOWER(name), id
      `);
      eligibleRows = tenantRows || [];

      for (const tenant of eligibleRows) {
        await withPlatformAdminRLS(centralPrisma, (tx) => tx.$executeRaw`
          INSERT INTO central_user_index (id, email, subdomain, company_id, is_active, created_at)
          VALUES (gen_random_uuid(), ${normalizedEmail}, ${tenant.subdomain}, ${tenant.tenant_id}::uuid, true, NOW())
          ON CONFLICT DO NOTHING
        `);
      }
    }

    const choices = eligibleRows.map((row) => ({
      tenantId: row.tenant_id,
      subdomain: row.subdomain,
      is_platform_admin: !!row.is_platform_admin,
      companyName: row.company_name,
      logoUrl: row.logo_url || null,
      is_active: row.is_active,
      plan: row.plan,
    }));

    return {
      found: choices.length > 0,
      choices,
      ...(choices.length === 1 ? choices[0] : {}),
    };
  },

  async resolveTenantDb(email, selectedTenantId = null) {
    try {
      const normalizedEmail = email.toLowerCase().trim();
      if (selectedTenantId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(selectedTenantId)) {
        return null;
      }

      const userRows = await withPlatformAdminRLS(centralPrisma, (tx) => tx.$queryRaw`
        SELECT ui.company_id, ui.subdomain, ui.is_platform_admin
        FROM central_user_index ui
        INNER JOIN tenants t ON t.id = ui.company_id
        WHERE LOWER(ui.email) = ${normalizedEmail}
          AND ui.is_active = true
          AND t.is_active = true
          AND t.storage_status = 'ready'
          AND t.deleted_at IS NULL
          AND (${selectedTenantId}::uuid IS NULL OR ui.company_id = ${selectedTenantId}::uuid)
        ORDER BY ui.company_id
      `);

      let selected = chooseTenantRow(userRows, selectedTenantId);
      if (userRows.length > 0 && !selected) {
        // Never select an arbitrary workspace when an email belongs to multiple tenants.
        return null;
      }
      if (!selected) {
        const tenantRows = await withPlatformAdminRLS(centralPrisma, (tx) => tx.$queryRaw`
          SELECT id, subdomain
          FROM tenants
          WHERE LOWER(admin_email) = ${normalizedEmail}
            AND is_active = true
            AND storage_status = 'ready'
            AND deleted_at IS NULL
            AND (${selectedTenantId}::uuid IS NULL OR id = ${selectedTenantId}::uuid)
          ORDER BY id
        `);
        const tenant = chooseTenantRow(tenantRows, selectedTenantId);
        if (tenantRows.length > 0 && !tenant) return null;
        if (tenant) {
          await withPlatformAdminRLS(centralPrisma, (tx) => tx.$executeRaw`
            INSERT INTO central_user_index (id, email, subdomain, company_id, is_active, created_at)
            VALUES (gen_random_uuid(), ${normalizedEmail}, ${tenant.subdomain}, ${tenant.id}::uuid, true, NOW())
            ON CONFLICT DO NOTHING
          `);
          selected = { company_id: tenant.id, subdomain: tenant.subdomain, is_platform_admin: false };
        }
      }

      if (!selected) return null;
      const tenantCtx = await this.resolveTenantDbById(selected.company_id);
      if (!tenantCtx) return null;
      return {
        ...tenantCtx,
        isPlatformAdmin: !!selected.is_platform_admin,
        subdomain: selected.subdomain,
      };
    } catch (err) {
      logger.error('[AuthService/resolveTenantDb] Error:', err);
      return null;
    }
  },

  async resolveTenantDbById(tenantId) {
    if (!tenantId) return null;
    const rows = await withPlatformAdminRLS(centralPrisma, (tx) => tx.$queryRaw`
      SELECT id, subdomain, plan, db_mode, db_url, schema_name,
             storage_tier, storage_status, local_db_type, local_db_host,
             local_db_port, local_db_name, local_db_user, local_db_pass,
             is_active, deleted_at
      FROM tenants
      WHERE id = ${tenantId}::uuid
        AND is_active = true
        AND storage_status = 'ready'
        AND deleted_at IS NULL
      LIMIT 1
    `);
    const t = rows[0];
      if (!t || t.deleted_at || !t.is_active) return null;
    const target = resolveTenantStorageTarget(t, {
      cloudDatabaseUrl: process.env.CLOUD_TENANT_DATABASE_URL || (process.env.NODE_ENV === 'development' ? process.env.DEV_TENANT_DATABASE_URL : null),
      decryptValue: (value) => decrypt(value) || value,
    });

    return { url: target.databaseUrl, tenantId: t.id, subdomain: t.subdomain, t, storageTarget: target };
  },

  async sendOtp(db, tenantId, companyId, email, purpose) {
    const { identifier, tenant_id, company_id } = buildOtpScope(tenantId, companyId, email);
    const otp = crypto.randomInt(100000, 1000000).toString();
    const otpHash = crypto.createHash('sha256').update(otp).digest('hex');
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    const lockKey = `${identifier}:${purpose}`;
    await db.$transaction(async (tx) => {
      // Keep one current code per tenant/company/email/purpose. Serialize
      // resend and verify operations so an older code cannot race a new send.
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))::text AS lock_acquired`;
      await tx.otp_store.deleteMany({ where: { tenant_id, company_id, identifier, purpose } });
      await tx.otp_store.create({
        data: {
          tenant_id,
          company_id,
          identifier,
          otp_hash: otpHash,
          purpose,
          expires_at: expiresAt,
        },
      });
    }, { isolationLevel: 'Serializable' });

    await emailSvc.sendOTP(db, company_id, {
      email,
      otp,
      purpose,
      expiryMinutes: 10,
    });

    return true;
  },

  async verifyOtp(db, tenantId, companyId, email, otp, purpose) {
    const { identifier, tenant_id, company_id } = buildOtpScope(tenantId, companyId, email);
    const now = new Date();
    const lockKey = `${identifier}:${purpose}`;
    return db.$transaction(async (tx) => {
      // Serialize concurrent verification attempts and resends for this exact
      // tenant/company/email/purpose namespace.
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))::text AS lock_acquired`;
      const otpRecord = await tx.otp_store.findFirst({
        where: {
          tenant_id,
          company_id,
          identifier,
          purpose,
          expires_at: { gt: now },
        },
        orderBy: { created_at: 'desc' },
      });

      if (!otpRecord) return { valid: false, message: 'Invalid or expired OTP' };

      const otpHash = crypto.createHash('sha256').update(otp.trim()).digest('hex');
      if (otpHash !== otpRecord.otp_hash) {
        const attempt = await tx.otp_store.updateMany({
          where: {
            id: otpRecord.id,
            tenant_id,
            company_id,
            identifier,
            purpose,
            attempts: { lt: 5 },
            expires_at: { gt: now },
          },
          data: { attempts: { increment: 1 } },
        });
        if (attempt.count === 1) {
          const updatedOtp = await tx.otp_store.findFirst({
            where: { id: otpRecord.id, tenant_id, company_id, identifier, purpose },
            select: { attempts: true },
          });
          if (updatedOtp?.attempts >= 5) {
            await tx.otp_store.deleteMany({
              where: { id: otpRecord.id, tenant_id, company_id, identifier, purpose, attempts: { gte: 5 } },
            });
          }
        }
        return { valid: false, message: 'Invalid OTP' };
      }

      const consumed = await tx.otp_store.deleteMany({
        where: {
          id: otpRecord.id,
          tenant_id,
          company_id,
          identifier,
          purpose,
          otp_hash: otpHash,
          expires_at: { gt: now },
        },
      });
      return consumed.count === 1
        ? { valid: true }
        : { valid: false, message: 'Invalid or expired OTP' };
    }, { isolationLevel: 'Serializable' });
  },

  async resolveUserIdentity(db, tenantId, email, requestedCompanyId = null) {
    const normalizedEmail = email.toLowerCase().trim();
    if (!tenantId) return { status: 'not_found' };

    // Central index binds this email to one immutable tenant and the
    // corresponding operational user ID. Never search the shared public
    // users table by email alone: that would mix companies/tenants.
    const memberships = await withPlatformAdminRLS(centralPrisma, (tx) => tx.$queryRaw`
      SELECT ui.user_id, t.operational_company_id
      FROM central_user_index ui
      INNER JOIN tenants t ON t.id = ui.company_id
      WHERE LOWER(ui.email) = ${normalizedEmail}
        AND ui.company_id = ${tenantId}::uuid
        AND ui.is_active = true
        AND t.is_active = true
        AND t.storage_status = 'ready'
        AND t.deleted_at IS NULL
        AND t.operational_company_id IS NOT NULL
      LIMIT 2
    `);
    if (memberships.length !== 1 || !memberships[0].user_id) {
      return { status: 'not_found' };
    }

    const user = await db.users.findFirst({
      where: {
        id: memberships[0].user_id,
        email: normalizedEmail,
        company_id: memberships[0].operational_company_id,
        is_active: true,
        deleted_at: null,
      },
      include: { company: true },
    });
    // The Central tenant's immutable company anchor is the only supported
    // one-company mapping in the current schema. Never let a Central index row
    // authenticate a user row belonging to another company in a shared schema.
    if (!user || user.company_id !== memberships[0].operational_company_id ||
        !user.company?.is_active || user.company.deleted_at) {
      return { status: 'not_found' };
    }
    if (requestedCompanyId && requestedCompanyId !== user.company_id) {
      return { status: 'invalid_selection' };
    }

    return {
      status: 'selected',
      userId: user.id,
      companyId: user.company_id,
      companyName: user.company.name || 'Company',
    };
  },

  async lookupCompanies(db, email, tenantId) {
    const identity = await this.resolveUserIdentity(db, tenantId, email);
    if (identity.status !== 'selected') return [];
    return [{
      companyId: identity.companyId,
      companyName: identity.companyName,
    }];
  },

  async validateUserLogin(db, tenantId, email, password, companyId = null) {
    const identity = await this.resolveUserIdentity(db, tenantId, email, companyId);
    if (identity.status !== 'selected') {
      return { success: false, code: identity.status === 'invalid_selection' ? 'INVALID_CREDENTIALS' : 'INVALID_CREDENTIALS' };
    }

    const user = await db.users.findFirst({
      where: {
        id: identity.userId,
        email: email.toLowerCase().trim(),
        company_id: identity.companyId,
        is_active: true,
        deleted_at: null,
      },
      include: { role: true, employee: true, company: true },
    });
    if (!user || !user.company?.is_active || user.company.deleted_at || !this.hasValidCompanyRelations(user)) {
      return { success: false, code: 'ACCOUNT_INACTIVE' };
    }
    if (!this.hasActiveEmployee(user)) {
      return { success: false, code: 'ACCOUNT_INACTIVE' };
    }

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) return { success: false, code: 'INVALID_CREDENTIALS' };

    db.users.updateMany({
      where: {
        id: user.id,
        company_id: user.company_id,
        is_active: true,
        deleted_at: null,
      },
      data: { last_login_at: new Date() },
    }).catch(e => logger.warn(`[AuthService] last_login_at update failed: ${e.message}`));

    return { success: true, user };
  },

  async getCentralPrincipal(userId, tenantId, principalId = null) {
    if (!process.env.CENTRAL_DATABASE_URL || !userId || !tenantId) return null;
    try {
      const rows = await withPlatformAdminRLS(centralPrisma, (tx) => tx.$queryRaw`
        SELECT ui.id, ui.company_id, ui.user_id, ui.is_platform_admin
        FROM central_user_index ui
        INNER JOIN tenants t ON t.id = ui.company_id
        WHERE ui.user_id = ${userId}::uuid
          AND ui.company_id = ${tenantId}::uuid
          AND ui.is_active = true
          -- Platform Admin identity remains valid for suspended-tenant recovery.
          AND t.storage_status = 'ready'
          AND t.deleted_at IS NULL
          AND (${principalId}::uuid IS NULL OR ui.id = ${principalId}::uuid)
        ORDER BY ui.id
        LIMIT 2
      `);
      // A tenant/user pair must resolve to exactly one Central principal.
      // Missing or ambiguous bindings never grant platform-admin privileges.
      return rows.length === 1 ? rows[0] : null;
    } catch {
      return null;
    }
  },

  async isPlatformAdmin(userId, tenantId, principalId = null) {
    const principal = await this.getCentralPrincipal(userId, tenantId, principalId);
    return principal?.is_platform_admin === true;
  },

  async isPlatformAdminByEmail(email, tenantId, principalId = null) {
    if (!process.env.CENTRAL_DATABASE_URL || !email || !tenantId) return false;
    try {
      const rows = await withPlatformAdminRLS(centralPrisma, (tx) => tx.$queryRaw`
        SELECT ui.id, ui.is_platform_admin
        FROM central_user_index ui
        INNER JOIN tenants t ON t.id = ui.company_id
        WHERE LOWER(ui.email) = ${email.toLowerCase().trim()}
          AND ui.company_id = ${tenantId}::uuid
          AND ui.is_active = true
          AND t.is_active = true
          AND t.storage_status = 'ready'
          AND t.deleted_at IS NULL
          AND (${principalId}::uuid IS NULL OR ui.id = ${principalId}::uuid)
        ORDER BY ui.id
        LIMIT 2
      `);
      return rows.length === 1 && rows[0].is_platform_admin === true;
    } catch {
      return false;
    }
  },

  // ─── Alternative Lookup Methods (Phone, User ID) ────────────────────

  /**
   * Look up user by mobile phone number across all tenants
   * @param {string} phone - E.164 format: +919876543210
   * @returns {Promise<{found: boolean, subdomain?: string, ...}>}
   */
  async lookupPhone(phone) {
    if (!phone || phone.trim().length === 0) return { found: false, choices: [], error: 'Phone required' };
    try {
      let normalizedPhone = phone.replace(/\D/g, '');
      if (!normalizedPhone.startsWith('91') && normalizedPhone.length === 10) normalizedPhone = '91' + normalizedPhone;
      const rows = await withPlatformAdminRLS(centralPrisma, (tx) => tx.$queryRaw`
        SELECT DISTINCT ui.company_id AS tenant_id, ui.subdomain, ui.is_platform_admin,
               t.name AS company_name, t.logo_url, t.is_active, t.plan
        FROM central_user_index ui
        INNER JOIN tenants t ON t.id = ui.company_id
        WHERE ui.phone = ${normalizedPhone}
          AND ui.is_active = true
          AND t.is_active = true
          AND t.storage_status = 'ready'
          AND t.deleted_at IS NULL
        ORDER BY company_name, ui.company_id
      `);
      const choices = (rows || []).map((row) => ({
        tenantId: row.tenant_id, subdomain: row.subdomain,
        is_platform_admin: !!row.is_platform_admin, companyName: row.company_name,
        logoUrl: row.logo_url || null, is_active: row.is_active, plan: row.plan,
      }));
      return { found: choices.length > 0, choices, ...(choices.length === 1 ? choices[0] : {}) };
    } catch (err) {
      logger.error('[AuthService/lookupPhone] Error:', err);
      return { found: false, choices: [], error: err.message };
    }
  },

  async lookupEmployeeId(employeeId) {
    if (!employeeId || employeeId.trim().length === 0) return { found: false, choices: [], error: 'Employee ID required' };
    try {
      const normalizedId = employeeId.toUpperCase().trim();
      const rows = await withPlatformAdminRLS(centralPrisma, (tx) => tx.$queryRaw`
        SELECT ui.company_id AS tenant_id, ui.subdomain, ui.is_platform_admin,
               t.name AS company_name, t.logo_url, t.is_active, t.plan, MIN(ui.email) AS email
        FROM central_user_index ui
        INNER JOIN tenants t ON t.id = ui.company_id
        WHERE ui.employee_id = ${normalizedId}
          AND ui.is_active = true
          AND t.is_active = true
          AND t.storage_status = 'ready'
          AND t.deleted_at IS NULL
        GROUP BY ui.company_id, ui.subdomain, ui.is_platform_admin, t.name, t.logo_url, t.is_active, t.plan
        ORDER BY company_name, ui.company_id
      `);
      const choices = (rows || []).map((row) => ({
        tenantId: row.tenant_id, subdomain: row.subdomain,
        is_platform_admin: !!row.is_platform_admin, companyName: row.company_name,
        logoUrl: row.logo_url || null, is_active: row.is_active, plan: row.plan, email: row.email,
      }));
      return { found: choices.length > 0, choices, ...(choices.length === 1 ? choices[0] : {}) };
    } catch (err) {
      logger.error('[AuthService/lookupEmployeeId] Error:', err);
      return { found: false, choices: [], error: err.message };
    }
  },

  async lookupEmailAndPhone(email, phone) {
    if (!email) return this.lookupEmail('');
    if (!phone) return this.lookupEmail(email);
    try {
      const normalizedEmail = email.toLowerCase().trim();
      let normalizedPhone = phone.replace(/\D/g, '');
      if (!normalizedPhone.startsWith('91') && normalizedPhone.length === 10) normalizedPhone = '91' + normalizedPhone;
      const rows = await withPlatformAdminRLS(centralPrisma, (tx) => tx.$queryRaw`
        SELECT DISTINCT ui.company_id AS tenant_id, ui.subdomain, ui.is_platform_admin,
               t.name AS company_name, t.logo_url, t.is_active, t.plan
        FROM central_user_index ui
        INNER JOIN tenants t ON t.id = ui.company_id
        WHERE LOWER(ui.email) = ${normalizedEmail}
          AND ui.phone = ${normalizedPhone}
          AND ui.is_active = true
          AND t.is_active = true
          AND t.storage_status = 'ready'
          AND t.deleted_at IS NULL
        ORDER BY company_name, ui.company_id
      `);
      const choices = (rows || []).map((row) => ({
        tenantId: row.tenant_id, subdomain: row.subdomain,
        is_platform_admin: !!row.is_platform_admin, companyName: row.company_name,
        logoUrl: row.logo_url || null, is_active: row.is_active, plan: row.plan,
      }));
      if (choices.length) return { found: true, choices, ...(choices.length === 1 ? choices[0] : {}) };
      return this.lookupEmail(email);
    } catch (err) {
      logger.error('[AuthService/lookupEmailAndPhone] Error:', err);
      return this.lookupEmail(email);
    }
  }
};

module.exports = authService;