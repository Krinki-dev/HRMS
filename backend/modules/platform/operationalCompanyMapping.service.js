'use strict';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function validateTenantId(value) {
  if (!UUID_RE.test(String(value || ''))) {
    throw fail('INVALID_TENANT_ID', 'A valid tenant UUID is required.');
  }
}

function validateMappingInput({ tenantId, companyId, reason, confirmation }) {
  validateTenantId(tenantId);
  if (!UUID_RE.test(String(companyId || ''))) {
    throw fail('INVALID_COMPANY_ID', 'Select a valid operational company from the verified tenant database.');
  }
  const normalizedReason = String(reason || '').trim();
  if (normalizedReason.length < 20 || normalizedReason.length > 500) {
    throw fail('INVALID_MAPPING_REASON', 'Provide a verification note between 20 and 500 characters.');
  }
  if (String(confirmation || '').trim() !== 'MAP COMPANY') {
    throw fail('MAPPING_CONFIRMATION_REQUIRED', 'Type MAP COMPANY to confirm this irreversible identity mapping.');
  }
  return normalizedReason;
}

function getTaxIdentityEvidence(tenant, company) {
  const tenantGstin = String(tenant.gstin || '').trim().toUpperCase();
  const companyGstin = String(company.gstin || '').trim().toUpperCase();
  const tenantPan = String(tenant.pan || '').trim().toUpperCase();
  const companyPan = String(company.pan || '').trim().toUpperCase();

  if (tenantGstin && companyGstin && tenantGstin !== companyGstin) {
    throw fail('COMPANY_TAX_ID_MISMATCH', 'The selected company GSTIN does not match the Central tenant GSTIN.');
  }
  if (tenantPan && companyPan && tenantPan !== companyPan) {
    throw fail('COMPANY_TAX_ID_MISMATCH', 'The selected company PAN does not match the Central tenant PAN.');
  }
  if (tenantGstin && tenantGstin !== companyGstin) {
    throw fail('COMPANY_TAX_ID_UNVERIFIED', 'The selected company does not contain the exact Central GSTIN. Resolve the tax identity before mapping.');
  }
  if (!tenantGstin && tenantPan && tenantPan !== companyPan) {
    throw fail('COMPANY_TAX_ID_UNVERIFIED', 'The selected company does not contain the exact Central PAN. Resolve the tax identity before mapping.');
  }

  return {
    gstinMatched: Boolean(tenantGstin && tenantGstin === companyGstin),
    panMatched: Boolean(tenantPan && tenantPan === companyPan),
    taxIdentityVerified: Boolean(
      (tenantGstin && tenantGstin === companyGstin)
      || (!tenantGstin && tenantPan && tenantPan === companyPan)
    ),
  };
}

async function loadEligibleTenant({ tenantId, centralPrisma, withPlatformAdminRLS }) {
  validateTenantId(tenantId);
  const rows = await withPlatformAdminRLS(centralPrisma, (tx) => tx.$queryRaw`
    SELECT id, name, legal_name, subdomain, admin_email, gstin, pan, db_mode, db_url,
           schema_name, storage_tier, storage_status, storage_lease_token,
           storage_lease_expires_at, local_db_type, local_db_host, local_db_port,
           local_db_name, local_db_user, local_db_pass, plan,
           operational_company_id, deleted_at
      FROM public.tenants
     WHERE id = ${tenantId}::uuid
       AND deleted_at IS NULL
     LIMIT 1
  `);
  if (rows.length !== 1) throw fail('TENANT_NOT_FOUND', 'Tenant was not found.');
  const tenant = rows[0];
  if (tenant.operational_company_id) {
    throw fail('OPERATIONAL_COMPANY_ALREADY_MAPPED', 'This tenant already has an immutable operational company mapping.');
  }
  if (!tenant.storage_tier || tenant.storage_tier === 'legacy_unclassified'
      || tenant.storage_status !== 'ready' || tenant.storage_lease_token
      || (tenant.storage_lease_expires_at && new Date(tenant.storage_lease_expires_at) > new Date())) {
    throw fail('TENANT_STORAGE_NOT_READY', 'Tenant storage must be classified, ready, and free of an active provisioning lease before identity mapping.');
  }
  return tenant;
}

async function openTenantClient(tenant, { PrismaClient, resolveTenantStorageTarget, decrypt, cloudDatabaseUrl }) {
  const target = resolveTenantStorageTarget(tenant, {
    cloudDatabaseUrl,
    decryptValue: (value) => decrypt(value) || value,
  });
  const client = new PrismaClient({ datasources: { db: { url: target.databaseUrl } } });
  try {
    await client.$connect();
    return client;
  } catch (error) {
    await client.$disconnect().catch(() => {});
    throw error;
  }
}

async function listOperationalCompanyCandidates(deps) {
  const {
    tenantId, centralPrisma, withPlatformAdminRLS, PrismaClient,
    resolveTenantStorageTarget, decrypt, cloudDatabaseUrl,
  } = deps;
  const tenant = await loadEligibleTenant({ tenantId, centralPrisma, withPlatformAdminRLS });
  let tenantDb;
  try {
    tenantDb = await openTenantClient(tenant, { PrismaClient, resolveTenantStorageTarget, decrypt, cloudDatabaseUrl });
    const companies = await tenantDb.companies.findMany({
      where: { is_active: true, deleted_at: null },
      select: {
        id: true, name: true, legal_name: true, gstin: true, pan: true,
        city: true, state: true, created_at: true,
      },
      orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
      take: 100,
    });
    return {
      tenant: {
        id: tenant.id,
        name: tenant.name,
        subdomain: tenant.subdomain,
        gstin: tenant.gstin || null,
        pan: tenant.pan || null,
        storageTier: tenant.storage_tier,
        storageStatus: tenant.storage_status,
      },
      candidates: companies.map((company) => {
        let evidence = { gstinMatched: false, panMatched: false, taxIdentityVerified: false };
        let taxIdentityConflict = false;
        try { evidence = getTaxIdentityEvidence(tenant, company); }
        catch (error) { if (error.code === 'COMPANY_TAX_ID_MISMATCH' || error.code === 'COMPANY_TAX_ID_UNVERIFIED') taxIdentityConflict = true; else throw error; }
        return { ...company, evidence, taxIdentityConflict };
      }),
      truncated: companies.length === 100,
      mappingIsIrreversible: true,
    };
  } finally {
    if (tenantDb) await tenantDb.$disconnect().catch(() => {});
  }
}

async function mapTenantOperationalCompany(deps) {
  const {
    tenantId, companyId, reason, confirmation, auditRequest,
    centralPrisma, withPlatformAdminRLS, PrismaClient,
    resolveTenantStorageTarget, decrypt, cloudDatabaseUrl,
    recordPlatformAdminAudit,
  } = deps;
  const normalizedReason = validateMappingInput({ tenantId, companyId, reason, confirmation });
  if (!auditRequest?.user?.id || !String(auditRequest.user.email || '').trim()) {
    throw fail('PLATFORM_ADMIN_IDENTITY_REQUIRED', 'Authenticated Platform Admin identity is required.');
  }

  const tenant = await loadEligibleTenant({ tenantId, centralPrisma, withPlatformAdminRLS });
  let tenantDb;
  try {
    tenantDb = await openTenantClient(tenant, { PrismaClient, resolveTenantStorageTarget, decrypt, cloudDatabaseUrl });
    const company = await tenantDb.companies.findFirst({
      where: { id: companyId, is_active: true, deleted_at: null },
      select: { id: true, name: true, legal_name: true, gstin: true, pan: true },
    });
    if (!company) throw fail('COMPANY_NOT_FOUND', 'The selected active company no longer exists in the tenant database.');
    const evidence = getTaxIdentityEvidence(tenant, company);
    const adminRows = await tenantDb.users.findMany({
      where: {
        company_id: company.id,
        email: { equals: String(tenant.admin_email || '').trim().toLowerCase(), mode: 'insensitive' },
        is_active: true,
        deleted_at: null,
      },
      include: { role: { select: { name: true, company_id: true } } },
      take: 2,
    });
    const matchingAdmins = adminRows.filter((user) =>
      user.role?.name === 'Super Admin' && user.role?.company_id === company.id
    );
    if (matchingAdmins.length !== 1) {
      throw fail('OPERATIONAL_ADMIN_IDENTITY_NOT_VERIFIED', 'The selected company must contain exactly one active primary Super Admin matching the registered administrator identity.');
    }
    const primaryAdmin = matchingAdmins[0];

    const mapped = await withPlatformAdminRLS(centralPrisma, async (tx) => {
      const locked = await tx.$queryRaw`
        SELECT id, operational_company_id, storage_tier, storage_status,
               storage_lease_token, storage_lease_expires_at, db_mode, db_url,
               schema_name, local_db_type, local_db_host, local_db_port,
               local_db_name, local_db_user, local_db_pass, gstin, pan
          FROM public.tenants
         WHERE id = ${tenantId}::uuid
           AND deleted_at IS NULL
         FOR UPDATE
      `;
      if (locked.length !== 1) throw fail('TENANT_NOT_FOUND', 'Tenant was not found.');
      if (locked[0].operational_company_id) {
        throw fail('OPERATIONAL_COMPANY_ALREADY_MAPPED', 'Another administrator has already mapped this tenant. Refresh the page.');
      }
      if (!locked[0].storage_tier || locked[0].storage_tier === 'legacy_unclassified'
          || locked[0].storage_status !== 'ready' || locked[0].storage_lease_token
          || (locked[0].storage_lease_expires_at && new Date(locked[0].storage_lease_expires_at) > new Date())) {
        throw fail('TENANT_STORAGE_NOT_READY', 'Tenant storage changed during review. Refresh and verify the storage state.');
      }
      const routingFields = [
        'db_mode', 'db_url', 'schema_name', 'local_db_type', 'local_db_host',
        'local_db_port', 'local_db_name', 'local_db_user', 'local_db_pass',
        'gstin', 'pan',
      ];
      if (routingFields.some((field) => String(locked[0][field] ?? '') !== String(tenant[field] ?? ''))) {
        throw fail('OPERATIONAL_COMPANY_MAPPING_CONFLICT', 'Tenant storage or tax identity changed during review. Inspect the tenant again before mapping.');
      }
      const indexRows = await tx.$queryRaw`
        SELECT id FROM public.central_user_index
         WHERE company_id = ${tenantId}::uuid
           AND user_id = ${primaryAdmin.id}::uuid
           AND LOWER(email) = ${String(tenant.admin_email || '').trim().toLowerCase()}
           AND is_active = true
         LIMIT 2
      `;
      if (indexRows.length !== 1) {
        throw fail('CENTRAL_ADMIN_IDENTITY_NOT_VERIFIED', 'The matching active Central administrator identity could not be verified.');
      }
      const updated = await tx.$queryRaw`
        UPDATE public.tenants
           SET operational_company_id = ${company.id}::uuid,
               updated_at = NOW()
         WHERE id = ${tenantId}::uuid
           AND operational_company_id IS NULL
           AND deleted_at IS NULL
         RETURNING id, operational_company_id
      `;
      if (updated.length !== 1) throw fail('OPERATIONAL_COMPANY_MAPPING_CONFLICT', 'The identity mapping was changed by another operation.');
      await recordPlatformAdminAudit(tx, auditRequest, {
        action: 'tenant.operational_company.mapped',
        targetType: 'tenant',
        targetId: tenantId,
        reason: normalizedReason,
        metadata: {
          operationalCompanyId: company.id,
          primaryAdminUserId: primaryAdmin.id,
          companyName: company.name,
          gstinMatched: evidence.gstinMatched,
          panMatched: evidence.panMatched,
          taxIdentityVerified: evidence.taxIdentityVerified,
          operatorConfirmed: true,
          storageTier: tenant.storage_tier,
          dbMode: tenant.db_mode,
        },
      });
      return updated[0];
    });

    return {
      tenantId: mapped.id,
      operationalCompanyId: mapped.operational_company_id,
      company: {
        id: company.id,
        name: company.name,
        legalName: company.legal_name,
        gstin: company.gstin,
        pan: company.pan,
      },
      evidence,
      immutable: true,
      message: 'Operational company identity mapped. This mapping cannot be changed through the Platform Admin interface.',
    };
  } finally {
    if (tenantDb) await tenantDb.$disconnect().catch(() => {});
  }
}

module.exports = {
  validateMappingInput,
  getTaxIdentityEvidence,
  listOperationalCompanyCandidates,
  mapTenantOperationalCompany,
};
