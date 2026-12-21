'use strict';

const { v4: uuidv4 } = require('uuid');

const TENANT_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function validateRecoveryRequest(tenantId, reason) {
  if (!TENANT_ID_PATTERN.test(String(tenantId || ''))) {
    const error = new Error('A valid tenant UUID is required.');
    error.code = 'INVALID_TENANT_ID';
    throw error;
  }
  const normalizedReason = String(reason || '').trim();
  if (normalizedReason.length < 10 || normalizedReason.length > 500) {
    const error = new Error('A recovery reason between 10 and 500 characters is required.');
    error.code = 'INVALID_RECOVERY_REASON';
    throw error;
  }
  return normalizedReason;
}

function evaluateBootstrapState({ companies, adminUsers, centralAdminIndex, adminCompanyMatches = true, adminHasRole = true, centralIdentityMatches = true }) {
  if (companies !== 1) return { recoverable: false, code: 'TENANT_COMPANY_STATE_UNSAFE' };
  if (adminUsers !== 1) return { recoverable: false, code: 'ADMIN_BOOTSTRAP_REQUIRED' };
  if (!adminCompanyMatches || !adminHasRole) return { recoverable: false, code: 'TENANT_ADMIN_RELATIONSHIP_UNSAFE' };
  if (centralAdminIndex !== 1 || !centralIdentityMatches) return { recoverable: false, code: 'CENTRAL_ADMIN_INDEX_UNSAFE' };
  return { recoverable: true, code: null };
}

/**
 * Reconciles a tenant whose seed transaction may already have committed but
 * whose Central activation did not. It deliberately does not create tenant
 * tables, companies, roles, users, or passwords. Missing bootstrap data is
 * escalated for a separate, credential-safe recovery workflow.
 */
async function retryTenantProvisioning({
  tenantId,
  reason,
  actor,
  centralPrisma,
  withPlatformAdminRLS,
  PrismaClient,
  resolveTenantStorageTarget,
  decrypt,
  cloudDatabaseUrl,
  logger = console,
}) {
  const normalizedReason = validateRecoveryRequest(tenantId, reason);
  if (!actor || !TENANT_ID_PATTERN.test(String(actor.id || '')) || !String(actor.email || '').trim()) {
    const error = new Error('An authenticated Platform Admin identity is required.');
    error.code = 'PLATFORM_ADMIN_IDENTITY_REQUIRED';
    throw error;
  }
  if (!centralPrisma || typeof withPlatformAdminRLS !== 'function' || !PrismaClient
      || typeof resolveTenantStorageTarget !== 'function') {
    throw new TypeError('Provisioning recovery dependencies are incomplete.');
  }

  const leaseToken = uuidv4();
  const tenantRows = await withPlatformAdminRLS(centralPrisma, async (tx) => {
    const rows = await tx.$queryRaw`
      UPDATE public.tenants
      SET storage_status = 'provisioning',
          storage_lease_token = ${leaseToken}::uuid,
          storage_lease_expires_at = NOW() + INTERVAL '10 minutes',
          provisioning_attempts = provisioning_attempts + 1,
          storage_error_code = NULL,
          updated_at = NOW()
      WHERE id = ${tenantId}::uuid
        AND deleted_at IS NULL
        AND is_active = false
        AND operational_company_id IS NOT NULL
        AND storage_tier <> 'legacy_unclassified'
        AND (
          (storage_status = 'failed'
            AND storage_lease_token IS NULL
            AND (storage_lease_expires_at IS NULL OR storage_lease_expires_at <= NOW()))
          OR (storage_status = 'provisioning'
            AND storage_lease_token IS NOT NULL
            AND storage_lease_expires_at IS NOT NULL
            AND storage_lease_expires_at <= NOW())
        )
        AND provisioning_attempts < 5
      RETURNING id, name, plan, admin_email, operational_company_id, db_mode, db_url, schema_name, storage_tier,
                storage_status, local_db_type, local_db_host, local_db_port,
                local_db_name, local_db_user, local_db_pass
    `;
    if (rows.length !== 1) {
      const error = new Error('Tenant is not eligible for recovery. It may be active, already claimed, deleted, or at the retry limit.');
      error.code = 'TENANT_NOT_RECOVERABLE';
      throw error;
    }
    return rows[0];
  });

  let tenantClient;
  try {
    const target = resolveTenantStorageTarget({
      ...tenantRows,
      // The recovery lease is active, but storage resolution validates routing
      // policy rather than lifecycle state; use a copy for that pure check.
      storage_status: 'ready',
    }, {
      cloudDatabaseUrl,
      decryptValue: (value) => decrypt(value) || value,
    });
    tenantClient = new PrismaClient({ datasources: { db: { url: target.databaseUrl } } });
    await tenantClient.$connect();

    const tableState = await tenantClient.$queryRaw`
      SELECT to_regclass('companies')::text AS companies,
             to_regclass('users')::text AS users,
             to_regclass('roles')::text AS roles
    `;
    if (!tableState[0]?.companies || !tableState[0]?.users || !tableState[0]?.roles) {
      const error = new Error('Tenant database is missing required bootstrap tables.');
      error.code = 'TENANT_SCHEMA_NOT_INSTALLED';
      throw error;
    }

    const companyRows = await tenantClient.$queryRaw`
      SELECT id FROM companies
      WHERE id = ${tenantRows.operational_company_id}::uuid
        AND is_active = true
      LIMIT 2
    `;
    const adminRows = await tenantClient.$queryRaw`
      SELECT id, company_id, role_id
      FROM users
      WHERE company_id = ${tenantRows.operational_company_id}::uuid
        AND LOWER(email) = LOWER(${tenantRows.admin_email})
        AND is_active = true
        AND deleted_at IS NULL
      LIMIT 2
    `;
    const roleRows = companyRows.length === 1 && adminRows.length === 1 && adminRows[0].role_id
      ? await tenantClient.$queryRaw`
          SELECT id, name, company_id
          FROM roles
          WHERE id = ${adminRows[0].role_id}::uuid
            AND name = 'Super Admin'
            AND company_id = ${companyRows[0].id}::uuid
            AND deleted_at IS NULL
          LIMIT 2
        `
      : [];

    const centralIndexRows = await withPlatformAdminRLS(centralPrisma, (tx) => tx.$queryRaw`
      SELECT user_id
      FROM central_user_index
      WHERE company_id = ${tenantId}::uuid
        AND LOWER(email) = LOWER(${tenantRows.admin_email})
        AND is_active = false
      LIMIT 2
    `);

    const adminCompanyMatches = adminRows.length === 1
      && String(adminRows[0].company_id) === String(companyRows[0]?.id);
    const centralIdentityMatches = adminRows.length === 1 && centralIndexRows.length === 1
      && String(centralIndexRows[0].user_id) === String(adminRows[0].id);
    const state = evaluateBootstrapState({
      companies: companyRows.length,
      adminUsers: adminRows.length,
      centralAdminIndex: centralIndexRows.length,
      adminCompanyMatches,
      adminHasRole: roleRows.length === 1,
      centralIdentityMatches,
    });
    if (!state.recoverable) {
      const error = new Error('Existing tenant bootstrap records are incomplete or ambiguous; credential-safe manual recovery is required.');
      error.code = state.code;
      throw error;
    }

    const adminUserId = adminRows[0].id;
    if (String(adminRows[0].company_id) !== String(companyRows[0].id) || !adminRows[0].role_id) {
      const error = new Error('Tenant administrator is not linked to the single existing company and role.');
      error.code = 'TENANT_ADMIN_RELATIONSHIP_UNSAFE';
      throw error;
    }
    const indexMatches = centralIndexRows.filter((row) => String(row.user_id) === String(adminUserId));
    if (indexMatches.length !== 1) {
      const error = new Error('Tenant administrator identity does not match the inactive Central account index.');
      error.code = 'CENTRAL_ADMIN_INDEX_UNSAFE';
      throw error;
    }

    await withPlatformAdminRLS(centralPrisma, async (tx) => {
      const activated = await tx.$queryRaw`
        UPDATE public.tenants
        SET storage_status = 'ready',
            storage_provisioned_at = COALESCE(storage_provisioned_at, NOW()),
            storage_verified_at = NOW(),
            storage_lease_token = NULL,
            storage_lease_expires_at = NULL,
            storage_error_code = NULL,
            is_active = true,
            is_setup_complete = true,
            updated_at = NOW()
        WHERE id = ${tenantId}::uuid
          AND storage_status = 'provisioning'
          AND storage_lease_token = ${leaseToken}::uuid
          AND storage_lease_expires_at > NOW()
          AND is_active = false
        RETURNING id
      `;
      if (activated.length !== 1) {
        const error = new Error('Provisioning lease ownership was lost before activation.');
        error.code = 'TENANT_PROVISIONING_LEASE_LOST';
        throw error;
      }
      const indexUpdated = await tx.$executeRaw`
        UPDATE central_user_index
        SET is_active = true, updated_at = NOW()
        WHERE company_id = ${tenantId}::uuid
          AND user_id = ${adminUserId}::uuid
          AND is_active = false
      `;
      if (indexUpdated !== 1) {
        const error = new Error('Central administrator index activation failed.');
        error.code = 'CENTRAL_ADMIN_INDEX_ACTIVATION_FAILED';
        throw error;
      }
      await tx.$executeRaw`
        INSERT INTO public.platform_admin_audit_logs
          (actor_user_id, actor_email, action, target_type, target_id, reason, metadata)
        VALUES
          (${actor.id}::uuid, ${String(actor.email).trim().toLowerCase()},
           'provisioning.retry', 'tenant', ${tenantId}::uuid, ${normalizedReason},
           ${JSON.stringify({ outcome: 'activated_existing_bootstrap', attempt: true })}::jsonb)
      `;
    });

    return { tenantId, status: 'ready', recovered: true };
  } catch (error) {
    const code = String(error.code || 'PROVISIONING_RECOVERY_FAILED').slice(0, 80);
    try {
      await withPlatformAdminRLS(centralPrisma, async (tx) => {
        await tx.$executeRaw`
          UPDATE public.tenants
          SET storage_status = 'failed',
              storage_error_code = ${code},
              storage_lease_token = NULL,
              storage_lease_expires_at = NULL,
              updated_at = NOW()
          WHERE id = ${tenantId}::uuid
            AND storage_status = 'provisioning'
            AND storage_lease_token = ${leaseToken}::uuid
            AND is_active = false
        `;
        await tx.$executeRaw`
          INSERT INTO public.platform_admin_audit_logs
            (actor_user_id, actor_email, action, target_type, target_id, reason, metadata)
          VALUES
            (${actor.id}::uuid, ${String(actor.email).trim().toLowerCase()},
             'provisioning.retry', 'tenant', ${tenantId}::uuid, ${normalizedReason},
             ${JSON.stringify({ outcome: 'not_recovered', errorCode: code })}::jsonb)
        `;
      });
    } catch (stateError) {
      logger.error('[ProvisioningRecovery] Failed to persist recovery failure state', { tenantId, message: stateError.message });
    }
    error.publicCode = code;
    throw error;
  } finally {
    if (tenantClient) await tenantClient.$disconnect().catch((disconnectError) => {
      logger.warn('[ProvisioningRecovery] Tenant DB disconnect failed', { message: disconnectError.message });
    });
  }
}

module.exports = { evaluateBootstrapState, retryTenantProvisioning, validateRecoveryRequest };
