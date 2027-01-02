'use strict';

const RUNTIME_ROLE_PATTERN = /^hrms_rt_[a-f0-9]{32}$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function assertRuntimeIdentity({ tenantId, companyId, roleName }) {
  if (!UUID_PATTERN.test(String(tenantId || ''))) {
    const error = new Error('A valid Central tenant UUID is required.');
    error.code = 'TENANT_RUNTIME_IDENTITY_INVALID_TENANT';
    throw error;
  }
  if (!UUID_PATTERN.test(String(companyId || ''))) {
    const error = new Error('A valid Operational company UUID is required.');
    error.code = 'TENANT_RUNTIME_IDENTITY_INVALID_COMPANY';
    throw error;
  }
  if (!RUNTIME_ROLE_PATTERN.test(String(roleName || ''))) {
    const error = new Error('The runtime role name does not match the HRMS tenant role contract.');
    error.code = 'TENANT_RUNTIME_IDENTITY_INVALID_ROLE';
    throw error;
  }
  return { tenantId: String(tenantId), companyId: String(companyId), roleName: String(roleName) };
}

async function bindTenantRuntimeRole(client, identity) {
  if (!client || typeof client.query !== 'function') {
    const error = new Error('A privileged Operational provisioning client is required.');
    error.code = 'TENANT_RUNTIME_IDENTITY_PROVISIONER_REQUIRED';
    throw error;
  }
  const { tenantId, companyId, roleName } = assertRuntimeIdentity(identity);
  let transactionOpen = false;
  try {
    await client.query('BEGIN');
    transactionOpen = true;
    // Serialize bind attempts for this deterministic role before reading prior state.
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [roleName]);
    const prior = await client.query(`
      SELECT tenant_id, company_id, is_active
      FROM hrms_security.tenant_runtime_role_map
      WHERE role_name = $1
      FOR UPDATE
    `, [roleName]);
    if (prior.rowCount === 1 &&
        (String(prior.rows[0].tenant_id) !== tenantId || String(prior.rows[0].company_id) !== companyId)) {
      const error = new Error('The runtime role is already bound to a different tenant or company.');
      error.code = 'TENANT_RUNTIME_IDENTITY_BINDING_CONFLICT';
      throw error;
    }
    const wasActive = prior.rowCount === 1 && prior.rows[0].is_active === true;
    const result = await client.query(`
      INSERT INTO hrms_security.tenant_runtime_role_map
        (role_name, tenant_id, company_id, is_active, created_at, updated_at)
      VALUES ($1, $2::uuid, $3, TRUE, NOW(), NOW())
      ON CONFLICT (role_name) DO UPDATE
        SET is_active = TRUE,
            updated_at = NOW()
        WHERE hrms_security.tenant_runtime_role_map.tenant_id = EXCLUDED.tenant_id
          AND hrms_security.tenant_runtime_role_map.company_id = EXCLUDED.company_id
      RETURNING role_name, tenant_id, company_id, is_active, xmin::text AS binding_version
    `, [roleName, tenantId, companyId]);
    if (result.rowCount !== 1) {
      const error = new Error('The runtime role is already bound to a different tenant or company.');
      error.code = 'TENANT_RUNTIME_IDENTITY_BINDING_CONFLICT';
      throw error;
    }
    await client.query('COMMIT');
    transactionOpen = false;
    return { ...result.rows[0], bindingVersion: result.rows[0].binding_version, shouldDeactivateOnFailure: !wasActive };
  } catch (error) {
    if (transactionOpen) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        error.runtimeRoleBindingRollbackCode = /^[A-Z0-9_]{1,80}$/.test(rollbackError.code || '')
          ? rollbackError.code
          : 'TENANT_RUNTIME_IDENTITY_BINDING_ROLLBACK_FAILED';
      }
    }
    throw error;
  }
}

async function deactivateTenantRuntimeRole(client, identity) {
  if (!client || typeof client.query !== 'function') {
    const error = new Error('A privileged Operational provisioning client is required.');
    error.code = 'TENANT_RUNTIME_IDENTITY_PROVISIONER_REQUIRED';
    throw error;
  }
  const { tenantId, companyId, roleName } = assertRuntimeIdentity(identity);
  const bindingVersion = String(identity.bindingVersion || '');
  if (!/^[0-9]+$/.test(bindingVersion)) {
    const error = new Error('The exact runtime identity binding version is required for safe deactivation.');
    error.code = 'TENANT_RUNTIME_IDENTITY_BINDING_VERSION_REQUIRED';
    throw error;
  }
  const result = await client.query(`
    UPDATE hrms_security.tenant_runtime_role_map
    SET is_active = FALSE, updated_at = NOW()
    WHERE role_name = $1
      AND tenant_id = $2::uuid
      AND company_id = $3
      AND is_active = TRUE
      AND xmin::text = $4
    RETURNING role_name
  `, [roleName, tenantId, companyId, bindingVersion]);
  return result.rowCount === 1;
}

module.exports = {
  RUNTIME_ROLE_PATTERN,
  assertRuntimeIdentity,
  bindTenantRuntimeRole,
  deactivateTenantRuntimeRole,
};
