'use strict';

const crypto = require('crypto');
const { Pool } = require('pg');
const { centralPrisma } = require('./centralPrisma');
const { withPlatformAdminRLS } = require('./rlsContext');
const { encrypt } = require('./encryption');
const { assertSchemaName } = require('./tenantStorageConfig');
const { resolveManagedTenantProvisioningUrl } = require('./tenantProvisioningConfig');
const { bindTenantRuntimeRole, deactivateTenantRuntimeRole } = require('./tenantRuntimeIdentity');

const MAX_ATTEMPTS = 5;
const LEASE_SECONDS = 300;
const ROLE_PREFIX = 'hrms_rt_';

const SHARED_RUNTIME_TABLES = Object.freeze([
  'companies',
  'branches',
  'departments',
  'designations',
  'employees',
  'employee_photo_consents',
  'employee_leave_locks',
  'users',
  'roles',
  'otp_store',
  'shifts',
  'employee_shifts',
  'holidays',
  'regularization_requests',
  'leave_types',
  'leave_balances',
  'leave_applications',
  'leave_encashments',
  'salary_structures',
  'employee_salaries',
  'payroll_runs',
  'payslips',
  'payroll_publication_deliveries',
  'payroll_bonuses',
  'fnf_settlements',
  'tds_declarations',
  'compliance_filings',
  'compliance_files',
  'job_requisitions',
  'job_postings',
  'candidates',
  'candidate_onboarding_invites',
  'candidate_onboarding_consents',
  'candidate_documents',
  'appraisal_cycles',
  'trainings',
  'assets',
  'expense_claims',
  'expense_policies',
  'automation_tasks',
  'automation_credentials',
  'automation_schedules',
  'notification_config',
  'accounting_integrations',
  'backup_config',
  'tenant_db_config',
  'tenant_branding',
  'audit_logs',
  'temp_exports',
  'announcements',
  'surveys',
  'employee_onboarding_draft',
  'shift_swap_requests',
  'employee_shift_overrides',
  'employee_documents',
  'employee_bank_accounts',
  'password_resets',
  'token_blacklist',
  'attendance',
  'employee_transfers',
  'employee_exits',
  'exit_checklist_items',
  'candidate_stage_history',
  'interviews',
  'interview_feedback',
  'offers',
  'performance_goals',
  'appraisals',
  'training_nominations',
  'training_attendance',
  'training_feedback',
  'training_certificates',
  'asset_allocations',
  'expense_items',
  'automation_logs',
  'automation_screenshots',
  'announcement_reads',
  'survey_questions',
  'survey_responses',
  'employee_addresses',
  'employee_education',
  'employee_family',
  'employee_prev_employment',
  'leave_policy_versions',
  'temp_auth_tokens',
  'compoff_records',
  'pt_slabs',
  'lwf_rules',
  'portal_urls',
  'sync_conflict_logs',
  'system_logs'
]);

function deriveRuntimeRoleName(tenantId) {
  const normalized = String(tenantId || '').replace(/-/g, '').toLowerCase();
  if (!/^[0-9a-f]{32}$/.test(normalized)) {
    const error = new Error('A valid tenant UUID is required.');
    error.code = 'TENANT_RUNTIME_ROLE_INVALID_TENANT';
    throw error;
  }
  return ROLE_PREFIX + normalized;
}

function resolveRuntimeSchemaName(tenant) {
  if (!tenant || typeof tenant !== 'object' || !tenant.id) {
    const error = new Error('A tenant storage allocation is required for runtime-role provisioning.');
    error.code = 'TENANT_RUNTIME_ROLE_STORAGE_REQUIRED';
    throw error;
  }
  const expectedDedicatedSchema = 'tenant_' + String(tenant.id).replace(/-/g, '').toLowerCase();
  if (tenant.storage_tier === 'shared' && tenant.schema_name === 'public') return 'public';
  if (tenant.storage_tier === 'dedicated_schema' && tenant.schema_name === expectedDedicatedSchema) {
    return assertSchemaName(tenant.schema_name);
  }
  const error = new Error('Runtime-role provisioning schema does not match the immutable storage allocation.');
  error.code = 'TENANT_RUNTIME_ROLE_SCHEMA_MISMATCH';
  throw error;
}

function buildRuntimeConnectionUrl(adminUrl, roleName, password, schemaName) {
  const parsed = new URL(adminUrl);
  if (!['postgres:', 'postgresql:'].includes(parsed.protocol)) {
    const error = new Error('Runtime credentials require a PostgreSQL provisioning URL.');
    error.code = 'TENANT_RUNTIME_ROLE_INVALID_DATABASE_URL';
    throw error;
  }
  parsed.username = roleName;
  parsed.password = password;
  parsed.searchParams.set('schema', assertSchemaName(schemaName));
  return parsed.toString();
}

function sqlIdentifier(value) {
  return '"' + String(value).replace(/"/g, '""') + '"';
}

function hasUnsafeRuntimeRolePrivileges(role) {
  if (!role || typeof role !== 'object') return true;
  return Boolean(
    role.rolsuper || role.rolcreatedb || role.rolcreaterole || role.rolreplication ||
    role.rolbypassrls || role.rolinherit || !role.rolcanlogin ||
    role.has_memberships || role.owns_objects || role.target_schema_create ||
    role.public_schema_create || role.database_create || role.external_schema_create ||
    role.external_routine_execute || role.has_target_definer_routine_execute || role.has_external_object_access
  );
}

async function assertOperationalCompanyExists(client, schemaName, companyId) {
  const safeSchemaName = assertSchemaName(schemaName);
  const result = await client.query(
    `SELECT id FROM ${sqlIdentifier(safeSchemaName)}.companies WHERE id = $1 LIMIT 1`,
    [companyId]
  );
  if (result.rowCount !== 1) {
    const error = new Error('The mapped Operational company does not exist in the resolved tenant schema.');
    error.code = 'TENANT_RUNTIME_ROLE_COMPANY_NOT_FOUND';
    throw error;
  }
  return true;
}

async function grantTenantRuntimePrivileges(client, { schemaName, roleName, storageTier, schemaOwner }) {
  const schema = assertSchemaName(schemaName);
  if (!RUNTIME_ROLE_PATTERN.test(String(roleName || '')) || !['shared', 'dedicated_schema'].includes(storageTier)) {
    const error = new Error('Runtime role grant target does not match the managed tenant role contract.');
    error.code = 'TENANT_RUNTIME_ROLE_GRANT_TARGET_INVALID';
    throw error;
  }
  const role = sqlIdentifier(roleName);
  const quotedSchema = sqlIdentifier(schema);
  if (storageTier === 'shared') {
    // Shared-schema roles receive privileges only on the inventoried Operational
    // tables. They never receive grants on migration ledgers or SQL-only objects.
    await client.query(
      `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE ${SHARED_RUNTIME_TABLES.map((name) => quotedSchema + '.' + sqlIdentifier(name)).join(', ')} TO ${role}`
    );
    const sequences = await client.query(`
      SELECT DISTINCT sequence.relname AS sequence_name
      FROM pg_class AS sequence
      JOIN pg_namespace AS sequence_schema ON sequence_schema.oid = sequence.relnamespace
      JOIN pg_depend AS dependency
        ON dependency.classid = 'pg_class'::regclass
       AND dependency.objid = sequence.oid
       AND dependency.refclassid = 'pg_class'::regclass
       AND dependency.deptype IN ('a', 'i')
      JOIN pg_class AS parent_table ON parent_table.oid = dependency.refobjid
      JOIN pg_namespace AS parent_schema ON parent_schema.oid = parent_table.relnamespace
      WHERE sequence.relkind = 'S'
        AND parent_schema.nspname = $1
        AND parent_table.relname = ANY($2::text[])
      ORDER BY sequence.relname
    `, [schema, SHARED_RUNTIME_TABLES]);
    for (const row of sequences.rows) {
      await client.query(
        `GRANT USAGE, SELECT, UPDATE ON SEQUENCE ${quotedSchema}.${sqlIdentifier(row.sequence_name)} TO ${role}`
      );
    }
    return { tableCount: SHARED_RUNTIME_TABLES.length, sequenceCount: sequences.rowCount, defaultPrivileges: false };
  }

  await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA ${quotedSchema} TO ${role}`);
  await client.query(`GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA ${quotedSchema} TO ${role}`);
  const tableDefaults = await client.query(
    'SELECT format($1, $2, $3, $4) AS ddl',
    ['ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA %I GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO %I', schemaOwner, schema, roleName]
  );
  await client.query(tableDefaults.rows[0].ddl);
  const sequenceDefaults = await client.query(
    'SELECT format($1, $2, $3, $4) AS ddl',
    ['ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA %I GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO %I', schemaOwner, schema, roleName]
  );
  await client.query(sequenceDefaults.rows[0].ddl);
  return { tableCount: null, sequenceCount: null, defaultPrivileges: true };
}

async function provisionTenantRuntimeRole(tenantId) {
  const claimToken = crypto.randomUUID();
  const claimed = await withPlatformAdminRLS(centralPrisma, (tx) => tx.$queryRaw`
    UPDATE tenants
    SET runtime_role_status = 'provisioning',
        runtime_role_lease_token = ${claimToken}::uuid,
        runtime_role_lease_expires_at = NOW() + (INTERVAL '1 second' * ${LEASE_SECONDS}),
        runtime_role_attempts = runtime_role_attempts + 1,
        runtime_role_error_code = NULL,
        updated_at = NOW()
    WHERE id = ${tenantId}::uuid
      AND db_mode = 'cloud'
      AND storage_tier IN ('shared', 'dedicated_schema')
      AND storage_status = 'ready'
      AND operational_company_id IS NOT NULL
      AND runtime_role_attempts < ${MAX_ATTEMPTS}
      AND (
        runtime_role_status IN ('not_configured', 'pending', 'failed')
        OR (runtime_role_status = 'provisioning' AND runtime_role_lease_expires_at < NOW())
      )
    RETURNING id, operational_company_id, schema_name, storage_tier, runtime_role_generation, runtime_role_attempts
  `);

  if (claimed.length !== 1) {
    const error = new Error('Tenant is not eligible for a runtime-role provisioning claim.');
    error.code = 'TENANT_RUNTIME_ROLE_NOT_CLAIMABLE';
    throw error;
  }

  const tenant = claimed[0];
  let pool;
  let identityCleanupRequired = false;
  let identityBindingVersion = null;
  try {
    const schemaName = resolveRuntimeSchemaName(tenant);
    const roleName = deriveRuntimeRoleName(tenant.id);
    const adminUrl = resolveManagedTenantProvisioningUrl({ schemaName });
    const password = crypto.randomBytes(48).toString('base64url');
    const runtimeUrl = buildRuntimeConnectionUrl(adminUrl, roleName, password, schemaName);
    const dbUrl = new URL(adminUrl);
    dbUrl.searchParams.delete('schema');

    pool = new Pool({
      connectionString: dbUrl.toString(),
      max: 1,
      connectionTimeoutMillis: 8000,
      idleTimeoutMillis: 1000,
      statement_timeout: 15000,
      application_name: 'hrms-tenant-runtime-role-provisioner',
    });
    const client = await pool.connect();
    try {
      const context = await client.query(`
        SELECT current_database() AS database_name,
               current_user AS provisioner_name,
               r.rolcreaterole AS can_create_roles,
               r.rolsuper AS is_superuser,
               n.nspname AS schema_name,
               owner_role.rolname AS schema_owner,
               owner_role.rolname = current_user AS is_schema_owner
        FROM pg_roles r
        JOIN pg_namespace n ON n.nspname = $1
        JOIN pg_roles owner_role ON owner_role.oid = n.nspowner
        WHERE r.rolname = current_user
      `, [schemaName]);
      if (context.rowCount !== 1 || (!context.rows[0].can_create_roles && !context.rows[0].is_superuser) ||
          (!context.rows[0].is_schema_owner && !context.rows[0].is_superuser)) {
        const error = new Error('Provisioning identity lacks the required role/schema ownership authority.');
        error.code = 'TENANT_RUNTIME_ROLE_PROVISIONER_PRIVILEGE_REQUIRED';
        throw error;
      }

      // The company row lives in the tenant's resolved schema. A fixed public-schema
      // foreign key cannot represent Standard Paid dedicated schemas safely.
      await assertOperationalCompanyExists(client, schemaName, tenant.operational_company_id);

      const roleState = await client.query(`
        SELECT r.oid, r.rolsuper, r.rolcreatedb, r.rolcreaterole, r.rolreplication,
               r.rolbypassrls, r.rolinherit, r.rolcanlogin,
               shobj_description(r.oid, 'pg_authid') AS role_marker,
               EXISTS (SELECT 1 FROM pg_auth_members m WHERE m.roleid = r.oid OR m.member = r.oid) AS has_memberships,
               EXISTS (SELECT 1 FROM pg_shdepend d
                       WHERE d.refclassid = 'pg_authid'::regclass
                         AND d.refobjid = r.oid AND d.deptype = 'o') AS owns_objects,
               has_schema_privilege(r.rolname, $2, 'CREATE') AS target_schema_create,
               has_schema_privilege(r.rolname, 'public', 'CREATE') AS public_schema_create,
               has_database_privilege(r.rolname, current_database(), 'CREATE') AS database_create,
               EXISTS (
                 SELECT 1 FROM pg_namespace ns
                 WHERE ns.nspname <> $2
                   AND ns.nspname NOT IN ('pg_catalog', 'information_schema')
                   AND has_schema_privilege(r.rolname, ns.oid, 'CREATE')
               ) AS external_schema_create,
               EXISTS (
                 SELECT 1
                 FROM pg_proc routine
                 JOIN pg_namespace routine_schema ON routine_schema.oid = routine.pronamespace
                 WHERE routine_schema.nspname <> $2
                   AND routine_schema.nspname NOT IN ('pg_catalog', 'information_schema')
                   AND routine.oid <> COALESCE(to_regprocedure('hrms_security.current_runtime_company_id()')::oid, 0::oid)
                   AND has_function_privilege(r.rolname, routine.oid, 'EXECUTE')
               ) AS external_routine_execute,
               EXISTS (
                 SELECT 1
                 FROM pg_proc routine
                 JOIN pg_namespace routine_schema ON routine_schema.oid = routine.pronamespace
                 WHERE routine_schema.nspname = $2
                   AND routine.prosecdef = TRUE
                   AND has_function_privilege(r.rolname, routine.oid, 'EXECUTE')
               ) AS has_target_definer_routine_execute,
               EXISTS (
                 SELECT 1 FROM pg_class c
                 JOIN pg_namespace n ON n.oid = c.relnamespace
                 WHERE n.nspname <> $2
                   AND n.nspname NOT IN ('pg_catalog', 'information_schema')
                   AND (
                     (c.relkind IN ('r', 'p', 'v', 'm', 'f') AND
                       (has_table_privilege(r.rolname, c.oid, 'SELECT') OR
                        has_table_privilege(r.rolname, c.oid, 'INSERT') OR
                        has_table_privilege(r.rolname, c.oid, 'UPDATE') OR
                        has_table_privilege(r.rolname, c.oid, 'DELETE') OR
                        has_table_privilege(r.rolname, c.oid, 'TRUNCATE') OR
                        has_table_privilege(r.rolname, c.oid, 'REFERENCES') OR
                        has_table_privilege(r.rolname, c.oid, 'TRIGGER'))) OR
                     (c.relkind = 'S' AND
                       (has_sequence_privilege(r.rolname, c.oid, 'USAGE') OR
                        has_sequence_privilege(r.rolname, c.oid, 'SELECT') OR
                        has_sequence_privilege(r.rolname, c.oid, 'UPDATE')))
                   )
               ) AS has_external_object_access
        FROM pg_roles r WHERE r.rolname = $1
      `, [roleName, schemaName]);

      const priorBinding = await client.query(`
        SELECT tenant_id, company_id, is_active, xmin::text AS binding_version
        FROM hrms_security.tenant_runtime_role_map
        WHERE role_name = $1
      `, [roleName]);
      if (priorBinding.rowCount === 1 &&
          (String(priorBinding.rows[0].tenant_id) !== String(tenant.id) ||
           String(priorBinding.rows[0].company_id) !== String(tenant.operational_company_id))) {
        const error = new Error('Existing runtime role mapping belongs to a different tenant or company.');
        error.code = 'TENANT_RUNTIME_IDENTITY_BINDING_CONFLICT';
        throw error;
      }
      if (priorBinding.rowCount === 1 && priorBinding.rows[0].is_active === true) {
        identityBindingVersion = priorBinding.rows[0].binding_version;
      }

      const marker = 'HRMS tenant runtime role ' + tenant.id;
      if (roleState.rowCount === 1) {
        const existing = roleState.rows[0];
        if (existing.role_marker !== marker || hasUnsafeRuntimeRolePrivileges(existing)) {
          const error = new Error('Existing runtime role does not match the safe HRMS role contract.');
          error.code = 'TENANT_RUNTIME_ROLE_COLLISION';
          throw error;
        }
        const alter = await client.query(
          'SELECT format($1, $2, $3) AS ddl',
          ['ALTER ROLE %I WITH LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS', roleName, password]
        );
        await client.query(alter.rows[0].ddl);
        identityCleanupRequired = priorBinding.rowCount === 1 && priorBinding.rows[0].is_active === true;
      } else {
        const create = await client.query(
          'SELECT format($1, $2, $3) AS ddl',
          ['CREATE ROLE %I WITH LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS', roleName, password]
        );
        await client.query(create.rows[0].ddl);
        identityCleanupRequired = priorBinding.rowCount === 1 && priorBinding.rows[0].is_active === true;
        const comment = await client.query(
          'SELECT format($1, $2, $3) AS ddl',
          ['COMMENT ON ROLE %I IS %L', roleName, marker]
        );
        await client.query(comment.rows[0].ddl);
        identityCleanupRequired = priorBinding.rowCount === 1 && priorBinding.rows[0].is_active === true;
      }

      // A dedicated schema is the tenant boundary for this tier. Shared-schema
      // roles are intentionally not handled here: they require complete RLS first.
      await client.query(`GRANT CONNECT ON DATABASE ${sqlIdentifier(context.rows[0].database_name)} TO ${sqlIdentifier(roleName)}`);
      await client.query(`GRANT USAGE ON SCHEMA ${sqlIdentifier(schemaName)} TO ${sqlIdentifier(roleName)}`);
      await grantTenantRuntimePrivileges(client, {
        schemaName,
        roleName,
        storageTier: tenant.storage_tier,
        schemaOwner: context.rows[0].schema_owner,
      });

      const verified = await client.query(`
        SELECT r.rolsuper, r.rolcreatedb, r.rolcreaterole, r.rolreplication, r.rolbypassrls,
               r.rolinherit, r.rolcanlogin,
               EXISTS (SELECT 1 FROM pg_auth_members m WHERE m.roleid = r.oid OR m.member = r.oid) AS has_memberships,
               EXISTS (SELECT 1 FROM pg_shdepend d
                       WHERE d.refclassid = 'pg_authid'::regclass
                         AND d.refobjid = r.oid AND d.deptype = 'o') AS owns_objects,
               has_schema_privilege(r.rolname, $2, 'USAGE') AS schema_usage,
               has_schema_privilege(r.rolname, $2, 'CREATE') AS schema_create,
               has_schema_privilege(r.rolname, 'public', 'CREATE') AS public_schema_create,
               has_database_privilege(r.rolname, current_database(), 'CREATE') AS database_create,
               EXISTS (
                 SELECT 1 FROM pg_namespace ns
                 WHERE ns.nspname <> $2
                   AND ns.nspname NOT IN ('pg_catalog', 'information_schema')
                   AND has_schema_privilege(r.rolname, ns.oid, 'CREATE')
               ) AS external_schema_create,
               EXISTS (
                 SELECT 1
                 FROM pg_proc routine
                 JOIN pg_namespace routine_schema ON routine_schema.oid = routine.pronamespace
                 WHERE routine_schema.nspname <> $2
                   AND routine_schema.nspname NOT IN ('pg_catalog', 'information_schema')
                   AND routine.oid <> COALESCE(to_regprocedure('hrms_security.current_runtime_company_id()')::oid, 0::oid)
                   AND has_function_privilege(r.rolname, routine.oid, 'EXECUTE')
               ) AS external_routine_execute,
               EXISTS (
                 SELECT 1
                 FROM pg_proc routine
                 JOIN pg_namespace routine_schema ON routine_schema.oid = routine.pronamespace
                 WHERE routine_schema.nspname = $2
                   AND routine.prosecdef = TRUE
                   AND has_function_privilege(r.rolname, routine.oid, 'EXECUTE')
               ) AS has_target_definer_routine_execute,
               EXISTS (
                 SELECT 1 FROM pg_class c
                 JOIN pg_namespace n ON n.oid = c.relnamespace
                 WHERE n.nspname <> $2
                   AND n.nspname NOT IN ('pg_catalog', 'information_schema')
                   AND (
                     (c.relkind IN ('r', 'p', 'v', 'm', 'f') AND
                       (has_table_privilege(r.rolname, c.oid, 'SELECT') OR
                        has_table_privilege(r.rolname, c.oid, 'INSERT') OR
                        has_table_privilege(r.rolname, c.oid, 'UPDATE') OR
                        has_table_privilege(r.rolname, c.oid, 'DELETE') OR
                        has_table_privilege(r.rolname, c.oid, 'TRUNCATE') OR
                        has_table_privilege(r.rolname, c.oid, 'REFERENCES') OR
                        has_table_privilege(r.rolname, c.oid, 'TRIGGER'))) OR
                     (c.relkind = 'S' AND
                       (has_sequence_privilege(r.rolname, c.oid, 'USAGE') OR
                        has_sequence_privilege(r.rolname, c.oid, 'SELECT') OR
                        has_sequence_privilege(r.rolname, c.oid, 'UPDATE')))
                   )
               ) AS has_external_object_access
        FROM pg_roles r WHERE r.rolname = $1
      `, [roleName, schemaName]);
      if (verified.rowCount !== 1 || hasUnsafeRuntimeRolePrivileges(verified.rows[0]) ||
          !verified.rows[0].schema_usage) {
        const error = new Error('Provisioned runtime role failed post-provision privilege checks.');
        error.code = 'TENANT_RUNTIME_ROLE_POSTCHECK_FAILED';
        throw error;
      }

      // Bind the login identity to the Central tenant and its immutable Operational company
      // before credentials can be marked ready. The mapping table is not granted to the runtime role.
      const binding = await bindTenantRuntimeRole(client, {
        tenantId: tenant.id,
        companyId: tenant.operational_company_id,
        roleName,
      });
      identityCleanupRequired = true;
      identityBindingVersion = binding.bindingVersion || identityBindingVersion;
    } finally {
      client.release();
    }

    const saved = await withPlatformAdminRLS(centralPrisma, (tx) => tx.$queryRaw`
      UPDATE tenants
      SET runtime_db_url_enc = ${encrypt(runtimeUrl)},
          runtime_role_name = ${roleName},
          runtime_role_generation = runtime_role_generation + 1,
          runtime_role_status = 'ready',
          runtime_role_provisioned_at = COALESCE(runtime_role_provisioned_at, NOW()),
          runtime_role_rotated_at = CASE WHEN runtime_role_generation > 0 THEN NOW() ELSE runtime_role_rotated_at END,
          runtime_role_error_code = NULL,
          runtime_role_lease_token = NULL,
          runtime_role_lease_expires_at = NULL,
          updated_at = NOW()
      WHERE id = ${tenant.id}::uuid
        AND runtime_role_status = 'provisioning'
        AND runtime_role_lease_token = ${claimToken}::uuid
        AND runtime_role_lease_expires_at > NOW()
      RETURNING runtime_role_generation
    `);
    if (saved.length !== 1) {
      const error = new Error('Runtime-role provisioning lease was lost before credential persistence.');
      error.code = 'TENANT_RUNTIME_ROLE_LEASE_LOST';
      throw error;
    }
    return { tenantId: tenant.id, roleName, generation: saved[0].runtime_role_generation, status: 'ready' };
  } catch (error) {
    // If identity binding succeeded but Central credential persistence or lease completion failed,
    // disable the protected mapping before releasing the provisioning connection pool.
    if (identityCleanupRequired && identityBindingVersion && pool && tenant.operational_company_id) {
      let cleanupClient;
      try {
        cleanupClient = await pool.connect();
        await deactivateTenantRuntimeRole(cleanupClient, {
          tenantId: tenant.id,
          companyId: tenant.operational_company_id,
          roleName: deriveRuntimeRoleName(tenant.id),
          bindingVersion: identityBindingVersion,
        });
      } catch (cleanupError) {
        error.runtimeRoleCleanupCode = /^[A-Z0-9_]{1,80}$/.test(cleanupError.code || '')
          ? cleanupError.code
          : 'TENANT_RUNTIME_ROLE_CLEANUP_FAILED';
      } finally {
        if (cleanupClient) cleanupClient.release();
      }
    }
    const safeCode = error.runtimeRoleCleanupCode || (/^[A-Z0-9_]{1,80}$/.test(error.code || '') ? error.code : 'TENANT_RUNTIME_ROLE_PROVISIONING_FAILED');
    await withPlatformAdminRLS(centralPrisma, (tx) => tx.$executeRaw`
      UPDATE tenants
      SET runtime_role_status = 'failed',
          runtime_role_error_code = ${safeCode},
          runtime_role_lease_token = NULL,
          runtime_role_lease_expires_at = NULL,
          updated_at = NOW()
      WHERE id = ${tenant.id}::uuid
        AND runtime_role_status = 'provisioning'
        AND runtime_role_lease_token = ${claimToken}::uuid
    `);
    throw error;
  } finally {
    if (pool) await pool.end();
  }
}

module.exports = {
  MAX_ATTEMPTS,
  LEASE_SECONDS,
  deriveRuntimeRoleName,
  resolveRuntimeSchemaName,
  buildRuntimeConnectionUrl,
  assertOperationalCompanyExists,
  grantTenantRuntimePrivileges,
  SHARED_RUNTIME_TABLES,
  hasUnsafeRuntimeRolePrivileges,
  provisionTenantRuntimeRole,
  provisionDedicatedSchemaRuntimeRole: provisionTenantRuntimeRole,
};
