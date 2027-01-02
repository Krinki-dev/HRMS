﻿/**
 * @file platform.service.js
 * @description Handles tenant lifecycle operations, database resolution, and multi-tenancy setup.
 */
const { PrismaClient, Prisma } = require('@prisma/client');
const { Pool } = require('pg');
const { assertPrismaCatalogParity } = require('../../shared/utils/prismaCatalogParity');
const { v4: uuidv4 }   = require('uuid');
const bcrypt           = require('bcryptjs');
const { encrypt, decrypt } = require('../../shared/utils/encryption');
const { buildStorageDescriptor, customerDatabaseConnectionsEnabled } = require('../../shared/utils/tenantStorageConfig');
const { buildLocalPostgresUrl, resolveTenantStorageTarget } = require('../../shared/utils/tenantStorageResolver');
const { provisionDedicatedSchemaRuntimeRole } = require('../../shared/utils/tenantRuntimeRoleProvisioner');
const { resolveManagedTenantProvisioningUrl } = require('../../shared/utils/tenantProvisioningConfig');
const { sendSuccess, sendError, ERROR_CODES } = require('../../shared/utils/response');
const { centralPrisma } = require('../../shared/utils/centralPrisma');
const { withPlatformAdminRLS } = require('../../shared/utils/rlsContext');
const emailService = require('../../shared/utils/emailService');
const logger = require('../../shared/utils/logger');
const { normalizeTenantSubdomain, normalizeCustomDomain } = require('../../shared/utils/domainValidation');
const rolesService = require('../roles/roles.service');

/**
 * Compatibility wrapper for older callers. All tenant DB routing must use the
 * audited storage lifecycle; this deliberately rejects legacy/unclassified
 * records and unsupported database modes instead of silently falling back.
 */
function resolveTenantDbUrl(dbMode, tenantData, optionalUrl) {
  const tenant = {
    ...tenantData,
    db_mode: dbMode || tenantData?.db_mode,
    db_url: tenantData?.db_url || optionalUrl || null,
  };
  return resolveTenantStorageTarget(tenant, {
    cloudDatabaseUrl: process.env.CLOUD_TENANT_DATABASE_URL || (process.env.NODE_ENV === 'development' ? process.env.DEV_TENANT_DATABASE_URL : null),
    decryptValue: (value) => decrypt(value) || value,
  }).databaseUrl;
}

/**
 * Internal helper to provision default modules for a new tenant.
 */
async function provisionDefaultModules(tx, tenantId) {
  const modules = ['employees', 'attendance', 'leave', 'payroll', 'compliance', 'settings'];
  for (const m of modules) {
    await tx.$executeRaw`
      INSERT INTO tenant_modules (id, tenant_id, module_name, is_active, enabled_at)
      VALUES (${uuidv4()}::uuid, ${tenantId}::uuid, ${m}, true, NOW())
    `;
  }
}

/**
 * Registers a new tenant (company) on the platform.
 * This involves central DB entry, module provisioning, and optional schema cloning.
 */
const registerTenant = async (req, res) => {
  try {
    const { company, subdomain, customDomain, dbMode: requestedDbMode, localDb, externalDbUrl, admin, consent } = req.body;
    const dbMode = requestedDbMode || 'cloud';
    
    // 1. Validation
    const missing = [];
    if (!company?.name?.trim())  missing.push('Company name');
    if (!consent)                missing.push('Consent to Privacy Policy');
    if (!admin?.email?.trim())   missing.push('Admin email');
    if (!admin?.name?.trim())    missing.push('Admin full name');
    if (!subdomain?.trim())      missing.push('Subdomain');
    if (!admin?.password)        missing.push('Password');
    
    if (missing.length > 0)
      return sendError(res, ERROR_CODES.VALIDATION, `Required: ${missing.join(', ')}`, 400);

    if (admin.password.length < 8)
      return sendError(res, ERROR_CODES.VALIDATION, 'Password must be at least 8 characters', 400);

    const cleanSubdomain = normalizeTenantSubdomain(subdomain);
    if (!cleanSubdomain) {
      return sendError(res, ERROR_CODES.VALIDATION,
        'Subdomain must be 1–63 characters, use lowercase letters, numbers and internal hyphens, and start/end with a letter or number.',
        400, { field: 'subdomain' });
    }

    const reserved = ['api', 'admin', 'platform', 'app', 'www', 'mail', 'syntern'];
    if (reserved.includes(cleanSubdomain)) {
      return sendError(res, ERROR_CODES.VALIDATION, `Subdomain "${cleanSubdomain}" is reserved.`, 400);
    }

    const cleanGstin       = company?.gstin?.trim().toUpperCase() || null;
    const cleanPan         = company?.pan?.trim().toUpperCase() || null;
    const cleanEmail       = admin.email.toLowerCase().trim();
    const cleanPhone       = admin.phone?.replace(/\s/g, '') || null;
    const cleanCustomDomain = customDomain ? normalizeCustomDomain(customDomain) : null;
    if (customDomain && !cleanCustomDomain) {
      return sendError(res, ERROR_CODES.VALIDATION,
        'Custom domain must contain valid DNS labels (1–63 characters each) and be no longer than 253 characters.',
        400, { field: 'customDomain' });
    }

    const selectedDbMode = dbMode;
    if (['local', 'external_cloud'].includes(selectedDbMode) && !customerDatabaseConnectionsEnabled()) {
      return sendError(res, ERROR_CODES.VALIDATION,
        'Customer-managed PostgreSQL connections are temporarily disabled until the server deployment has an approved outbound network security policy. Please use managed cloud registration or contact the platform administrator.',
        503, { code: 'CUSTOMER_DATABASE_CONNECTIONS_DISABLED' });
    }
    if (!['cloud', 'local', 'external_cloud'].includes(selectedDbMode)) {
      return sendError(res, ERROR_CODES.VALIDATION, 'Choose a supported PostgreSQL deployment mode: managed cloud, own server, or own cloud database.', 400, { field: 'dbMode' });
    }
    if (selectedDbMode === 'local' && localDb?.type && !['postgres', 'postgresql'].includes(String(localDb.type).toLowerCase())) {
      return sendError(res, ERROR_CODES.VALIDATION, 'Only PostgreSQL is supported for new registrations.', 400, { field: 'localDb.type' });
    }
    if (selectedDbMode === 'external_cloud' && !/^postgres(?:ql)?:\/\//i.test(String(externalDbUrl || '').trim())) {
      return sendError(res, ERROR_CODES.VALIDATION, 'Your cloud database URL must use PostgreSQL (postgres:// or postgresql://).', 400, { field: 'externalDbUrl' });
    }
    if (cleanGstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(cleanGstin)) {
      return sendError(res, ERROR_CODES.VALIDATION, 'Enter a valid 15-character GSTIN.', 400, { field: 'gstin' });
    }
    if (cleanPan && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(cleanPan)) {
      return sendError(res, ERROR_CODES.VALIDATION, 'Enter a valid 10-character PAN.', 400, { field: 'pan' });
    }
    if (cleanGstin && cleanPan && cleanGstin.substring(2, 12) !== cleanPan) {
      return sendError(res, ERROR_CODES.VALIDATION, 'The PAN must match the PAN contained in the GSTIN.', 400, { field: 'pan' });
    }
    if (!cleanGstin && !cleanPan) {
      return sendError(res, ERROR_CODES.VALIDATION, 'Enter your GSTIN or PAN to identify your business.', 400, { field: 'gstin' });
    }

    if (cleanGstin) {
      const existingGstin = await withPlatformAdminRLS(centralPrisma, (tx) => tx.$queryRaw`
        SELECT id, name, legal_name, subdomain FROM tenants
        WHERE gstin = ${cleanGstin} AND deleted_at IS NULL
        LIMIT 1
      `);
      if (existingGstin.length > 0) {
        return sendError(res, ERROR_CODES.CONFLICT, `This GSTIN is already registered with ${existingGstin[0].name} (${existingGstin[0].subdomain}).`, 409, { field: 'gstin' });
      }
    }

    if ((selectedDbMode === 'local') && !localDb?.host)
      return sendError(res, ERROR_CODES.VALIDATION, 'Local database host is required', 400);
    if (selectedDbMode === 'external_cloud' && !externalDbUrl)
      return sendError(res, ERROR_CODES.VALIDATION, 'Database connection URL is required', 400);

    const existingSubdomain = await withPlatformAdminRLS(centralPrisma, (tx) => tx.$queryRaw`
      SELECT id FROM tenants WHERE subdomain = ${cleanSubdomain} AND deleted_at IS NULL LIMIT 1
    `);
    if (existingSubdomain.length > 0)
      return sendError(res, ERROR_CODES.CONFLICT, `Subdomain "${cleanSubdomain}" is already taken.`, 409, { field: 'subdomain' });

    if (cleanCustomDomain) {
      const existingCustomDomain = await withPlatformAdminRLS(centralPrisma, (tx) => tx.$queryRaw`
        SELECT id FROM tenants WHERE LOWER(custom_domain) = LOWER(${cleanCustomDomain}) AND deleted_at IS NULL LIMIT 1
      `);
      if (existingCustomDomain.length > 0) {
        return sendError(res, ERROR_CODES.CONFLICT, `The custom domain "${cleanCustomDomain}" is already registered.`, 409, { field: 'customDomain' });
      }
    }

    const existingEmail = await withPlatformAdminRLS(centralPrisma, (tx) => tx.$queryRaw`
      SELECT id FROM tenants WHERE admin_email = ${cleanEmail} AND deleted_at IS NULL LIMIT 1
    `);
    if (existingEmail.length > 0)
      return sendError(res, ERROR_CODES.CONFLICT, 'An account is already registered with this email.', 409, { field: 'email' });

    const existingIndex = await withPlatformAdminRLS(centralPrisma, (tx) => tx.$queryRaw`
      SELECT id FROM central_user_index WHERE email = ${cleanEmail} AND is_active = true LIMIT 1
    `);
    if (existingIndex.length > 0)
      return sendError(res, ERROR_CODES.CONFLICT, 'This email is already linked to an account.', 409, { field: 'email' });

    if (cleanPhone) {
      const existingPhone = await withPlatformAdminRLS(centralPrisma, (tx) => tx.$queryRaw`
        SELECT id FROM tenants WHERE admin_phone = ${cleanPhone} AND deleted_at IS NULL LIMIT 1
      `);
      if (existingPhone.length > 0)
        return sendError(res, ERROR_CODES.CONFLICT, 'Mobile number already registered.', 409, { field: 'phone' });
    }

    const tenantId = uuidv4();
    // Generate the operational company identity before the Central tenant row is inserted.
    // This immutable mapping is the only safe anchor for later bootstrap recovery.
    const operationalCompanyId = uuidv4();
    const adminUserId = uuidv4();
    let dbUrl = selectedDbMode === 'external_cloud' ? String(externalDbUrl).trim() : null;
    let localDbHost = null, localDbPort = null, localDbName = null;
    let localDbUser = null, localDbPass = null, localDbType = null;

    let localDbUrl = null;
    if (selectedDbMode === 'local') {
      localDbType = String(localDb.type || 'postgres').toLowerCase();
      if (!['postgres', 'postgresql'].includes(localDbType)) {
        return sendError(res, ERROR_CODES.VALIDATION, 'Only PostgreSQL is supported for customer-hosted databases.', 400, { field: 'localDb.type' });
      }
      if (!localDb.host || !localDb.name || !localDb.user) {
        return sendError(res, ERROR_CODES.VALIDATION, 'Local PostgreSQL requires host, database name and username.', 400, { field: 'localDb' });
      }
      localDbHost = encrypt(String(localDb.host).trim());
      localDbPort = localDb.port ? Number(localDb.port) : 5432;
      localDbName = String(localDb.name).trim();
      localDbUser = encrypt(String(localDb.user).trim());
      localDbPass = localDb.pass ? encrypt(String(localDb.pass)) : null;
      localDbUrl = buildLocalPostgresUrl({
        local_db_type: localDbType,
        local_db_host: localDb.host,
        local_db_port: localDbPort,
        local_db_name: localDbName,
        local_db_user: localDb.user,
        local_db_pass: localDb.pass || '',
      }, (value) => value);
    }

    const storageDescriptor = buildStorageDescriptor({
      tenantId,
      plan: 'trial',
      dbMode: selectedDbMode,
      dbUrl: selectedDbMode === 'local' ? localDbUrl : dbUrl,
    });
    const storageTenant = {
      id: tenantId,
      plan: 'trial',
      db_mode: selectedDbMode,
      db_url: dbUrl,
      schema_name: storageDescriptor.schemaName,
      storage_tier: storageDescriptor.storageTier,
      storage_status: 'ready',
      local_db_type: localDbType,
      local_db_host: localDb?.host || null,
      local_db_port: localDbPort,
      local_db_name: localDbName,
      local_db_user: localDb?.user || null,
      local_db_pass: localDb?.pass || null,
    };
    const schemaName = storageDescriptor.schemaName;
    // Managed cloud registration and initial schema seeding use a dedicated
    // provisioning identity. Tenant request routing uses runtime-role credentials
    // only and must never inherit this privileged connection.
    const tenantDbUrl = selectedDbMode === 'cloud'
      ? resolveManagedTenantProvisioningUrl({ schemaName })
      : resolveTenantStorageTarget(storageTenant, {
        decryptValue: (value) => decrypt(value) || value,
      }).databaseUrl;

    const catalogUrl = new URL(tenantDbUrl);
    catalogUrl.searchParams.delete('schema');
    const catalogPool = new Pool({ connectionString: catalogUrl.toString(), max: 1 });
    try {
      const catalogParity = await assertPrismaCatalogParity(
        catalogPool,
        Prisma.dmmf.datamodel.models,
        schemaName
      );
      logger.info('[registerTenant] Full Prisma catalog preflight passed', {
        schema: schemaName,
        modelCount: catalogParity.modelCount,
        checkedFields: catalogParity.checkedFields,
        checkedRelations: catalogParity.checkedRelations,
      });
    } catch (e) {
      logger.error(`[registerTenant] PostgreSQL schema preflight failed for ${cleanSubdomain}:`, { error: e.message });
      const connectionFailure = Boolean(e.code) || /connection|connect|authentication/i.test(e.message || '');
      return sendError(
        res,
        ERROR_CODES.VALIDATION,
        connectionFailure
          ? 'Unable to connect to PostgreSQL. Check the database settings and installation.'
          : 'Unable to verify the complete HRMS PostgreSQL schema. Initialize or upgrade the database with the supported installation package before registering this workspace.',
        400,
        { code: connectionFailure ? 'TENANT_DATABASE_PREFLIGHT_FAILED' : 'TENANT_SCHEMA_NOT_INSTALLED' }
      );
    } finally {
      await catalogPool.end();
    }

    // The initial registration owns a bounded provisioning lease. Any future
    // recovery worker must claim only after this lease expires and must present
    // its own token for every lifecycle transition.
    const storageLeaseToken = uuidv4();

    await withPlatformAdminRLS(centralPrisma, async (tx) => {
      
      await tx.$executeRaw`
        INSERT INTO tenants (
          id, operational_company_id, name, legal_name, subdomain, custom_domain, plan, db_mode,
          db_url, schema_name, storage_tier, storage_status, runtime_role_status,
          storage_lease_token, storage_lease_expires_at, provisioning_attempts,
          storage_provisioned_at,
          storage_verified_at, local_db_host, local_db_port, local_db_name,
          local_db_user, local_db_pass, local_db_type, 
          admin_name, admin_email, admin_phone, 
          gstin, pan, city, state, primary_color, background_color, background_url, sitemap_url,
          is_active, is_setup_complete, created_at, updated_at
        ) VALUES (
          ${tenantId}::uuid, ${operationalCompanyId}::uuid, ${company.name.trim()}, ${company.legalName || null},
          ${cleanSubdomain}, ${cleanCustomDomain}, 'free', ${dbMode || 'cloud'},
          ${dbUrl ? encrypt(dbUrl) : null}, ${schemaName}, ${storageDescriptor.storageTier}, 'provisioning',
          ${selectedDbMode === 'cloud' ? 'pending' : 'not_configured'},
          ${storageLeaseToken}::uuid, NOW() + INTERVAL '30 minutes', 1,
          NULL, NULL, ${localDbHost}, ${localDbPort}, ${localDbName},
          ${localDbUser}, ${localDbPass}, ${localDbType}, 
          ${admin.name.trim()}, ${cleanEmail}, ${cleanPhone},
          ${cleanGstin}, ${cleanPan},
          ${company.city || null}, ${company.state || null}, '#2563eb', '#f8fafc', NULL, NULL,
          false, false, NOW(), NOW()
        )
      `;

      await provisionDefaultModules(tx, tenantId);

      await tx.$executeRaw`
        INSERT INTO central_user_index
          (id, email, subdomain, company_id, user_id, is_platform_admin, is_active, created_at)
        VALUES
          (${uuidv4()}::uuid, ${cleanEmail}, ${cleanSubdomain},
           ${tenantId}::uuid, ${adminUserId}::uuid, false, false, NOW())
      `;

      // NEW: Initialize Pricing Config based on Dynamic Settings
      const planSettings = await tx.$queryRaw`SELECT values FROM platform_settings WHERE id = 'Subscription Plans' LIMIT 1`;
      const plans = planSettings[0]?.values?.plans || [];
      // Fallback to starter plan defaults if not configured
      const defaultPlan = plans.find(p => p.id === 'starter') || { price: 1499, baseEmployees: 25 };

      let initialBasePaise = (defaultPlan.price || 1499) * 100;
      let initialEmpCap = defaultPlan.baseEmployees || 25;

      if (dbMode === 'local' || dbMode === 'external_cloud') {
        initialBasePaise = 250000; // Higher software fee for unlimited
        initialEmpCap = null;      // Unlimited employees
      }

      // Trial period logic: 90 days for Shared Cloud
      const trialDays = dbMode === 'cloud' ? 90 : 14;
      const expiryDate = new Date();
      expiryDate.setDate(expiryDate.getDate() + trialDays);

      await tx.$executeRaw`
        INSERT INTO tenant_pricing_configs (
          tenant_id, base_price_paise, employee_cap, billing_cycle, offer_expiry_date
        ) VALUES (
          ${tenantId}::uuid, ${initialBasePaise}, ${initialEmpCap}, 'monthly', ${expiryDate}
        )
      `;

      await tx.$executeRaw`
        UPDATE tenants SET plan = 'trial', plan_expires_at = ${expiryDate}, max_employees = ${initialEmpCap || 999999}
        WHERE id = ${tenantId}::uuid
      `;
    });

    // Storage was connection- and schema-checked before the Central tenant record
    // was created. Free/Trial managed-cloud tenants share public; customer-owned
    // PostgreSQL instances are dedicated databases and do not get schema overrides.
    const schemaProvisioned = true;

    // Seed the tenant's database with initial company, roles, and admin user data.
    const targetDbUrl = tenantDbUrl;
    let seedSucceeded = false;

    if (targetDbUrl) {
      const tenantPrisma = new PrismaClient({ datasources: { db: { url: targetDbUrl } } });
      try {
        const companyId = operationalCompanyId;
        const roleId = uuidv4();
        const employeeRoleId = uuidv4();
        const employeeTemplate = rolesService.getTemplates().find((template) => template.name === 'Employee');
        if (!employeeTemplate) throw new Error('EMPLOYEE_ROLE_TEMPLATE_MISSING');
        const employeePermissions = JSON.stringify(employeeTemplate.permissions);
        const passwordHash = await bcrypt.hash(admin.password, 12);
        const permissions = JSON.stringify({
          employees:   { view: true, create: true, edit: true, delete: true, export: true, unmask: true },
          attendance:  { view: true, create: true, edit: true, delete: true, export: true, approve: true },
          leave:       { view: true, create: true, edit: true, delete: true, approve: true, export: true },
          payroll:     { view: true, create: true, edit: true, delete: true, export: true, run: true },
          compliance:  { view: true, create: true, edit: true, delete: true, export: true },
          recruitment: { view: true, create: true, edit: true, delete: true },
          performance: { view: true, create: true, edit: true, delete: true },
          training:    { view: true, create: true, edit: true, delete: true },
          assets:      { view: true, create: true, edit: true, delete: true },
          expenses:    { view: true, create: true, edit: true, delete: true, approve: true },
          reports:     { view: true, export: true },
          settings:    { view: true, create: true, edit: true, delete: true },
          audit:       { view: true },
        });

        // Keep company, role and admin creation atomic. A failed insert must not
        // leave partial operational records that make a retry create duplicates.
        await tenantPrisma.$transaction(async (tx) => {
          await tx.$executeRaw`
            INSERT INTO companies (
              id, name, legal_name, gstin, pan, city, state, email, phone, is_active, created_at, updated_at
            ) VALUES (
              ${companyId}::uuid, ${company.name.trim()}, ${company.legalName || null},
              ${cleanGstin}, ${cleanPan},
              ${company.city || null}, ${company.state || null},
              ${company.email || cleanEmail}, ${company.phone || cleanPhone},
              true, NOW(), NOW()
            )
          `;

          await tx.$executeRaw`
            INSERT INTO roles (id, company_id, name, description, permissions, is_system, created_at, updated_at)
            VALUES (${roleId}::uuid, ${companyId}::uuid, 'Super Admin', 'Full access', ${permissions}, true, NOW(), NOW())
          `;

          await tx.$executeRaw`
            INSERT INTO roles (id, company_id, name, description, permissions, is_system, created_at, updated_at)
            VALUES (${employeeRoleId}::uuid, ${companyId}::uuid, 'Employee', 'Self-service only — own records', ${employeePermissions}, true, NOW(), NOW())
          `;

          await tx.$executeRaw`
            INSERT INTO users (id, company_id, role_id, email, phone, password_hash, is_active, is_first_login, created_at, updated_at)
            VALUES (
              ${adminUserId}::uuid, ${companyId}::uuid, ${roleId}::uuid,
              ${cleanEmail}, ${cleanPhone}, ${passwordHash}, true, true, NOW(), NOW()
            )
          `;
        });

        seedSucceeded = true;
        logger.info(`Tenant DB seeded atomically: ${cleanSubdomain} | admin: ${cleanEmail}`);
      } catch (seedErr) {
        logger.error(`[registerTenant] Tenant DB seed FAILED for ${cleanSubdomain}:`, seedErr);
      } finally {
        await tenantPrisma.$disconnect();
      }
    }

    if (!schemaProvisioned || !seedSucceeded) {
      logger.error(`[registerTenant] Provisioning incomplete for ${cleanSubdomain}; tenant remains inactive.`);
      try {
        await withPlatformAdminRLS(centralPrisma, (tx) => tx.$executeRaw`
          UPDATE tenants
          SET storage_status = 'failed',
              storage_error_code = 'TENANT_SEED_FAILED',
              storage_lease_token = NULL,
              storage_lease_expires_at = NULL,
              updated_at = NOW()
          WHERE id = ${tenantId}::uuid
            AND storage_lease_token = ${storageLeaseToken}::uuid
            AND is_active = false
            AND storage_status = 'provisioning'
        `);
      } catch (stateErr) {
        logger.error(`[registerTenant] Could not record failed provisioning state for ${cleanSubdomain}:`, { error: stateErr.message });
      }
      return sendError(
        res,
        ERROR_CODES.SERVER,
        'Tenant workspace provisioning failed. The account is inactive and requires a safe provisioning retry or support recovery.',
        503,
        { code: 'TENANT_PROVISIONING_FAILED' }
      );
    }

    if (selectedDbMode === 'cloud') {
      // The tenant remains inactive while its tenant-specific PostgreSQL login,
      // protected session_user mapping and encrypted Central credential are created.
      const storageReady = await withPlatformAdminRLS(centralPrisma, (tx) => tx.$executeRaw`
        UPDATE tenants
        SET storage_status = 'ready',
            storage_provisioned_at = NOW(),
            storage_verified_at = NOW(),
            storage_lease_token = NULL,
            storage_lease_expires_at = NULL,
            storage_error_code = NULL,
            updated_at = NOW()
        WHERE id = ${tenantId}::uuid
          AND is_active = false
          AND (
            (${selectedDbMode === 'cloud'} = true
              AND storage_status = 'ready'
              AND storage_lease_token IS NULL
              AND runtime_role_status = 'ready')
            OR
            (${selectedDbMode !== 'cloud'} = true
              AND storage_status = 'provisioning'
              AND storage_lease_token = ${storageLeaseToken}::uuid
              AND storage_lease_expires_at > NOW())
          )
      `);
      if (storageReady !== 1) {
        return sendError(res, ERROR_CODES.CONFLICT,
          'Tenant storage provisioning lease was lost before runtime-role provisioning.', 409,
          { code: 'TENANT_PROVISIONING_LEASE_LOST' });
      }

      try {
        await provisionDedicatedSchemaRuntimeRole(tenantId);
      } catch (runtimeRoleError) {
        const safeCode = /^[A-Z0-9_]{1,80}$/.test(runtimeRoleError.code || '')
          ? runtimeRoleError.code
          : 'RUNTIME_ROLE_PROVISIONING_FAILED';
        await withPlatformAdminRLS(centralPrisma, (tx) => tx.$executeRaw`
          UPDATE tenants
          SET storage_status = 'ready',
              storage_error_code = NULL,
              runtime_role_status = 'failed',
              runtime_role_error_code = ${safeCode},
              updated_at = NOW()
          WHERE id = ${tenantId}::uuid
            AND storage_status = 'ready'
            AND is_active = false
        `);
        logger.error('[registerTenant] Managed runtime-role provisioning failed; tenant remains inactive.', {
          tenantId,
          code: safeCode,
        });
        return sendError(
          res,
          ERROR_CODES.SERVER,
          'Workspace data was prepared, but secure tenant runtime credentials could not be provisioned. The workspace remains inactive.',
          503,
          { code: 'RUNTIME_ROLE_PROVISIONING_FAILED', reasonCode: safeCode }
        );
      }
    }

    await withPlatformAdminRLS(centralPrisma, async (tx) => {
      const activated = await tx.$queryRaw`
        UPDATE tenants
        SET storage_status = 'ready',
            storage_provisioned_at = NOW(),
            storage_verified_at = NOW(),
            storage_lease_token = NULL,
            storage_lease_expires_at = NULL,
            storage_error_code = NULL,
            is_active = true,
            is_setup_complete = true,
            updated_at = NOW()
        WHERE id = ${tenantId}::uuid
          AND storage_status = 'provisioning'
          AND storage_lease_token = ${storageLeaseToken}::uuid
          AND storage_lease_expires_at > NOW()
          AND is_active = false
        RETURNING id
      `;
      if (activated.length !== 1) {
        throw new Error('TENANT_PROVISIONING_LEASE_LOST');
      }
      const indexed = await tx.$executeRaw`
        UPDATE central_user_index
        SET is_active = true, updated_at = NOW()
        WHERE company_id = ${tenantId}::uuid
          AND user_id = ${adminUserId}::uuid
          AND is_active = false
      `;
      if (indexed !== 1) {
        throw new Error('TENANT_ADMIN_INDEX_ACTIVATION_FAILED');
      }
    });

    const portalUrl = cleanCustomDomain ? `https://${cleanCustomDomain}` : `https://${cleanSubdomain}.syntern.in`;
    const loginUrl = `${portalUrl}/login`;

    try {
      await emailService.sendClientPortalWelcome(null, null, {
        companyName: company.name.trim(),
        adminName: admin.name.trim(),
        email: cleanEmail,
        portalUrl,
        loginUrl,
        supportEmail: process.env.SUPPORT_EMAIL || 'support@syntern.in',
      });
    } catch (emailErr) {
      logger.error('[registerTenant] Client welcome email failed', { error: emailErr.message, email: cleanEmail, subdomain: cleanSubdomain });
    }

    const supportEmail = process.env.SUPPORT_EMAIL;
    if (supportEmail && supportEmail.toLowerCase() !== cleanEmail.toLowerCase()) {
      try {
        await emailService.sendCustom(null, null, {
          to: supportEmail,
          subject: `New tenant registered: ${company.name.trim()}`,
          html: `<div style="font-family:Arial,sans-serif;max-width:640px;margin:0 auto">
            <h2>New tenant registration</h2>
            <p>A new client workspace has been created on Syntern HRMS.</p>
            <table style="border-collapse:collapse;width:100%;margin-top:16px">
              <tr><td style="padding:8px 0;color:#6B7280">Company</td><td>${emailService.escapeHtml(company.name.trim())}</td></tr>
              <tr><td style="padding:8px 0;color:#6B7280">Admin</td><td>${emailService.escapeHtml(admin.name.trim())} (${emailService.escapeHtml(cleanEmail)})</td></tr>
              <tr><td style="padding:8px 0;color:#6B7280">Portal</td><td><a href="${emailService.escapeHtml(emailService.safeEmailUrl(portalUrl))}">${emailService.escapeHtml(emailService.safeEmailUrl(portalUrl))}</a></td></tr>
              <tr><td style="padding:8px 0;color:#6B7280">DB mode</td><td>${emailService.escapeHtml(dbMode || 'cloud')}</td></tr>
            </table>
          </div>`,
          trustedHtml: true,
        });
      } catch (emailErr) {
        logger.error('[registerTenant] Support notification email failed', { error: emailErr.message, email: supportEmail, subdomain: cleanSubdomain });
      }
    }

    return sendSuccess(res, 
      {
        id:         tenantId,
        name:       company.name.trim(),
        subdomain:  cleanSubdomain,
        customDomain: cleanCustomDomain,
        portalUrl,
        loginUrl,
        dbMode:     dbMode || 'cloud',
        setupReady: seedSucceeded,
        credentials: {
          email:    cleanEmail,
          note:     'Use the password you set during registration',
        },
      },
      'Company registered! You can now log in.',
      201
    );

  } catch (error) {
    logger.error('[registerTenant] Registration fatal error:', { message: error.message, stack: error.stack });
    if (error.code === 'P2002' || error.code === '23505' || error.message?.includes('unique') || error.message?.includes('duplicate')) {
      return sendError(res, ERROR_CODES.CONFLICT, 'Duplicate value found. Check email or subdomain.', 409);
    }
    return sendError(res, ERROR_CODES.SERVER, 'Registration failed. Contact support.', 500, { error: error.message });
  }
};

// Function to request a branch link (e.g., for multi-GST accounts).
async function requestBranchLink(gstin, targetTenantId, metadata = {}) {
  const gstinUpper = (gstin || '').trim().toUpperCase();
  if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(gstinUpper)) {
    throw new Error('Invalid GSTIN format');
  }

  const pan = gstinUpper.substring(2, 12);
  const targetRows = await withPlatformAdminRLS(centralPrisma, (tx) => tx.$queryRaw`
    SELECT id, name, legal_name, gstin, pan
    FROM tenants
    WHERE id = ${targetTenantId}::uuid AND deleted_at IS NULL
    LIMIT 1
  `);
  const target = targetRows[0];
  if (!target) {
    throw new Error('Target tenant not found');
  }
  if (!target.pan || target.pan.toUpperCase() !== pan.toUpperCase()) {
    throw new Error('Target tenant PAN does not match the GSTIN PAN');
  }

  const existingGstin = await withPlatformAdminRLS(centralPrisma, (tx) => tx.$queryRaw`
    SELECT id FROM tenants WHERE gstin = ${gstinUpper} AND deleted_at IS NULL LIMIT 1
  `);
  if (existingGstin.length > 0) {
    throw new Error('This GSTIN is already registered as a tenant.');
  }

  const existingLink = await withPlatformAdminRLS(centralPrisma, (tx) => tx.$queryRaw`
    SELECT id FROM tenant_branch_links WHERE gstin = ${gstinUpper} LIMIT 1
  `);
  if (existingLink.length > 0) {
    throw new Error('A branch link request already exists for this GSTIN.');
  }

  await withPlatformAdminRLS(centralPrisma, (tx) => tx.$executeRaw`
    INSERT INTO tenant_branch_links (
      tenant_id, gstin, pan, branch_name, branch_no,
      city, state, pincode, address, status, requested_at
    ) VALUES (
      ${targetTenantId}::uuid, ${gstinUpper}, ${pan}, ${metadata.branchName || null}, ${metadata.branchNo || null},
      ${metadata.city || null}, ${metadata.state || null}, ${metadata.pincode || null}, ${metadata.address || null},
      'pending', NOW()
    )
  `);

  return { success: true, message: 'Branch link request created successfully.' };
}

module.exports = { registerTenant, requestBranchLink, resolveTenantDbUrl };
