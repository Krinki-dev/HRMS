'use strict';

const { Pool } = require('pg');
const { assertSchemaName } = require('../../shared/utils/tenantStorageConfig');
const { OPERATIONAL_LOGICAL_REFERENCES, OPERATIONAL_COMPOUND_REFERENCES, OPERATIONAL_MULTI_HOP_REFERENCES, OPERATIONAL_INTERVIEW_ACTOR_REFERENCES, OPERATIONAL_ANNOUNCEMENT_AUDIENCE_REFERENCE_CHECKS, OPERATIONAL_AUDIT_RECORD_REFERENCE_TYPES, OPERATIONAL_AUDIT_NON_RELATIONAL_RECORD_TYPES, CENTRAL_RETAINED_REFERENCE_DISPOSITIONS, OPERATIONAL_SCOPE_DISPOSITIONS, DEFERRED_LOGICAL_REFERENCES } = require('./tenantMigrationReferenceManifest');
const { OPERATIONAL_MODEL_MANIFEST, CENTRAL_MODEL_MANIFEST, MODEL_MANIFEST_SNAPSHOT } = require('./tenantMigrationModelManifest');
const { OPERATIONAL_PRISMA_RELATIONS, CENTRAL_PRISMA_RELATIONS, PRISMA_RELATION_SNAPSHOT } = require('./tenantMigrationSchemaReferenceManifest');

function quoteIdentifier(value) {
  return '"' + String(value).replace(/"/g, '""') + '"';
}

function classifyTenantTables({ tables, columns, foreignKeys, sourceSchema = null }) {
  const tableSet = new Set(tables);
  const direct = new Set(
    columns
      .filter((column) => tableSet.has(column.table_name) && column.column_name === 'company_id')
      .map((column) => column.table_name)
  );
  // Operational companies.id is distinct from Central tenants.id.
  if (tableSet.has('companies') && columns.some((column) => column.table_name === 'companies' && column.column_name === 'id')) {
    direct.add('companies');
  }

  const parents = new Map();
  const compoundByTable = new Map(OPERATIONAL_COMPOUND_REFERENCES.map((reference) => [reference.table, reference]));
  const scopeDispositionByTable = new Map(OPERATIONAL_SCOPE_DISPOSITIONS.map((item) => [item.table, item]));
  for (const fk of foreignKeys) {
    if (sourceSchema && (fk.child_schema !== sourceSchema || fk.foreign_schema !== sourceSchema)) continue;
    if (!tableSet.has(fk.table_name) || !tableSet.has(fk.foreign_table_name)) continue;
    // A reviewed compound manifest selects one deterministic tenant anchor;
    // the companion compound query validates every additional parent.
    if (compoundByTable.has(fk.table_name)) continue;
    const childColumns = Array.isArray(fk.child_columns) ? fk.child_columns : [];
    const parentColumns = Array.isArray(fk.parent_columns) ? fk.parent_columns : [];
    // Never infer ownership from table names alone: a real ordered FK column
    // mapping is required, including every member of a composite key.
    if (!childColumns.length || childColumns.length !== parentColumns.length) continue;
    if (!parents.has(fk.table_name)) parents.set(fk.table_name, []);
    const columnByName = new Map(columns.filter((column) => column.table_name === fk.table_name).map((column) => [column.column_name, column]));
    parents.get(fk.table_name).push({
      table: fk.foreign_table_name,
      constraint: fk.constraint_name || null,
      childColumns,
      parentColumns,
      childNullable: childColumns.map((column) => columnByName.get(column)?.is_nullable !== 'NO'),
      validated: fk.is_validated !== false,
    });
  }

  for (const reference of OPERATIONAL_COMPOUND_REFERENCES) {
    const anchor = reference.parents.find((parent) => parent.alias === reference.scopeAlias);
    if (!anchor || !tableSet.has(reference.table) || !tableSet.has(anchor.table)) continue;
    if (!parents.has(reference.table)) parents.set(reference.table, []);
    parents.get(reference.table).push({
      table: anchor.table,
      constraint: `manifest:${reference.id}`,
      childColumns: anchor.childColumns,
      parentColumns: anchor.parentColumns,
      childNullable: anchor.childColumns.map(() => anchor.nullable === true),
      validated: true,
    });
  }

  const classification = {};
  for (const table of tables) {
    const explicitDisposition = scopeDispositionByTable.get(table);
    if (explicitDisposition) {
      classification[table] = { scope: explicitDisposition.scope, via: null, relations: [], disposition: explicitDisposition };
      continue;
    }
    if (direct.has(table)) {
      classification[table] = { scope: 'direct', via: null, relations: [] };
      continue;
    }

    const queue = [{ table, path: [table], relations: [], visited: new Set([table]) }];
    const matches = [];
    while (queue.length && matches.length < 2) {
      const current = queue.shift();
      for (const relation of parents.get(current.table) || []) {
        if (current.visited.has(relation.table)) continue;
        const path = [...current.path, relation.table];
        const relations = [...current.relations, {
          fromTable: current.table,
          toTable: relation.table,
          constraint: relation.constraint,
          childColumns: relation.childColumns,
          parentColumns: relation.parentColumns,
          childNullable: relation.childNullable,
          validated: relation.validated,
        }];
        if (direct.has(relation.table)) {
          matches.push({ path, relations });
          if (matches.length > 1) break;
        } else {
          const visited = new Set(current.visited);
          visited.add(relation.table);
          queue.push({ table: relation.table, path, relations, visited });
        }
      }
    }

    if (matches.length > 1) {
      classification[table] = { scope: 'ambiguous', via: null, relations: [] };
    } else if (matches.length === 1) {
      classification[table] = {
        scope: 'dependent',
        via: matches[0].path.slice(1),
        relations: matches[0].relations,
      };
    } else {
      classification[table] = { scope: 'unclassified', via: null, relations: [] };
    }
  }
  return classification;
}

function buildDependentInventoryQuery({ sourceSchema, table, relations, rootTable }) {
  if (!Array.isArray(relations) || !relations.length) throw new Error('A verified ownership relation path is required.');
  const aliases = relations.map((_, index) => `t${index}`);
  let from = `${quoteIdentifier(sourceSchema)}.${quoteIdentifier(table)} AS ${aliases[0]}`;
  for (let index = 0; index < relations.length; index += 1) {
    const relation = relations[index];
    if (!relation.validated) throw new Error('Unvalidated foreign keys cannot be used for tenant row counting.');
    if (!relation.childColumns?.length || relation.childColumns.length !== relation.parentColumns?.length) {
      throw new Error('Foreign-key column mappings are incomplete.');
    }
    const nextAlias = `t${index + 1}`;
    const join = relation.childColumns.map((column, columnIndex) =>
      `${aliases[index]}.${quoteIdentifier(column)} = ${nextAlias}.${quoteIdentifier(relation.parentColumns[columnIndex])}`
    ).join(' AND ');
    from += ` LEFT JOIN ${quoteIdentifier(sourceSchema)}.${quoteIdentifier(relation.toTable)} AS ${nextAlias} ON ${join}`;
  }
  const rootAlias = `t${relations.length}`;
  const rootKey = relations[relations.length - 1].parentColumns[0];
  const ownerPredicate = rootTable === 'companies'
    ? `${rootAlias}.${quoteIdentifier('id')} = $1`
    : `${rootAlias}.${quoteIdentifier('company_id')} = $1`;
  const nullableChecks = relations.flatMap((relation, index) =>
    relation.childColumns.map((column) => `${aliases[index]}.${quoteIdentifier(column)} IS NULL`)
  );
  const nullablePredicate = nullableChecks.length ? nullableChecks.join(' OR ') : 'FALSE';
  return {
    sql: `SELECT
      COUNT(*) FILTER (WHERE ${ownerPredicate})::text AS tenant_owned_rows,
      COUNT(*) FILTER (WHERE (${rootAlias}.${quoteIdentifier(rootKey)} IS NULL OR (${rootTable !== 'companies' ? `${rootAlias}.${quoteIdentifier('company_id')} IS NULL` : 'FALSE'})) AND NOT (${nullablePredicate}))::text AS orphan_rows,
      COUNT(*) FILTER (WHERE ${nullablePredicate})::text AS nullable_reference_rows
      FROM ${from}`,
  };
}

function buildCrossTenantReferenceQuery({ sourceSchema, foreignKey, parentIsCompanies = false }) {
  if (!foreignKey.child_columns?.length || foreignKey.child_columns.length !== foreignKey.parent_columns?.length) {
    throw new Error('Foreign-key column mappings are incomplete.');
  }
  const join = foreignKey.child_columns.map((column, index) =>
    `child.${quoteIdentifier(column)} = parent.${quoteIdentifier(foreignKey.parent_columns[index])}`
  ).join(' AND ');
  const parentTenantColumn = parentIsCompanies ? 'id' : 'company_id';
  return {
    sql: `SELECT COUNT(*)::text AS cross_tenant_rows
      FROM ${quoteIdentifier(sourceSchema)}.${quoteIdentifier(foreignKey.table_name)} AS child
      JOIN ${quoteIdentifier(sourceSchema)}.${quoteIdentifier(foreignKey.foreign_table_name)} AS parent
        ON ${join}
      WHERE child.${quoteIdentifier('company_id')} = $1
        AND parent.${quoteIdentifier(parentTenantColumn)} <> $1`,
  };
}

function buildLogicalReferenceQuery({ sourceSchema, reference }) {
  const identifierPattern = /^[a-z_][a-z0-9_]*$/i;
  const identifiers = [
    sourceSchema,
    reference.table,
    reference.parentTable,
    reference.parentCompanyColumn,
    ...(reference.childColumns || []),
    ...(reference.parentColumns || []),
  ];
  if (identifiers.some((value) => typeof value !== 'string' || !identifierPattern.test(value))) {
    throw new Error('Logical-reference manifest contains an invalid SQL identifier.');
  }
  if (!Array.isArray(reference.childColumns) || !reference.childColumns.length
    || !Array.isArray(reference.parentColumns)
    || reference.childColumns.length !== reference.parentColumns.length) {
    throw new Error('Logical-reference manifest column mappings are incomplete.');
  }

  const join = reference.childColumns.map((column, index) =>
    `child.${quoteIdentifier(column)} = parent.${quoteIdentifier(reference.parentColumns[index])}`
  ).join(' AND ');
  const referencePresent = reference.childColumns
    .map((column) => `child.${quoteIdentifier(column)} IS NOT NULL`)
    .join(' AND ');
  const referenceHasNull = reference.childColumns
    .map((column) => `child.${quoteIdentifier(column)} IS NULL`)
    .join(' OR ');
  const parentKey = reference.parentColumns[0];
  return {
    sql: `SELECT
      COUNT(*) FILTER (WHERE (${referencePresent}) AND parent.${quoteIdentifier(parentKey)} IS NULL)::text AS missing_reference_rows,
      COUNT(*) FILTER (WHERE (${referencePresent}) AND parent.${quoteIdentifier(parentKey)} IS NOT NULL
        AND parent.${quoteIdentifier(reference.parentCompanyColumn)} IS DISTINCT FROM $1)::text AS cross_tenant_reference_rows,
      COUNT(*) FILTER (WHERE (${referenceHasNull}))::text AS nullable_reference_rows
      FROM ${quoteIdentifier(sourceSchema)}.${quoteIdentifier(reference.table)} AS child
      LEFT JOIN ${quoteIdentifier(sourceSchema)}.${quoteIdentifier(reference.parentTable)} AS parent
        ON ${join}
      WHERE child.${quoteIdentifier('company_id')} = $1`,
  };
}

function buildInterviewActorReferenceQueries({ sourceSchema }) {
  if (typeof sourceSchema !== 'string' || !/^[a-z_][a-z0-9_]*$/i.test(sourceSchema)) {
    throw new Error('Interview actor reference source schema is invalid.');
  }
  const schema = quoteIdentifier(sourceSchema);
  const parsedIds = "CASE WHEN pg_input_is_valid(interview.interviewer_ids, 'jsonb') THEN interview.interviewer_ids::jsonb ELSE NULL END";
  const collectionSql = `WITH normalized AS (
      SELECT interview.id, candidate.company_id, ${parsedIds} AS parsed_ids
      FROM ${schema}.interviews AS interview
      JOIN ${schema}.candidates AS candidate ON candidate.id = interview.candidate_id
      WHERE candidate.company_id = $1
    ), assignments AS (
      SELECT id, company_id, parsed_ids,
        CASE WHEN jsonb_typeof(parsed_ids) = 'array' THEN parsed_ids ELSE '[]'::jsonb END AS ids
      FROM normalized
    ), expanded AS (
      SELECT assignments.id, assignments.company_id,
        jsonb_array_elements_text(assignments.ids) AS interviewer_id
      FROM assignments
    )
    SELECT
      (SELECT COUNT(*) FROM assignments WHERE parsed_ids IS NULL OR jsonb_typeof(parsed_ids) IS DISTINCT FROM 'array')::text AS malformed_collection_rows,
      COUNT(*) FILTER (WHERE actor.id IS NULL)::text AS missing_interviewer_rows,
      COUNT(*) FILTER (WHERE actor.id IS NOT NULL AND actor.company_id IS DISTINCT FROM expanded.company_id)::text AS cross_tenant_interviewer_rows
    FROM expanded
    LEFT JOIN ${schema}.users AS actor ON actor.id::text = expanded.interviewer_id`;
  const feedbackSql = `WITH scoped_feedback AS (
      SELECT feedback.interviewer_id, candidate.company_id,
        ${parsedIds} AS parsed_ids
      FROM ${schema}.interview_feedback AS feedback
      JOIN ${schema}.interviews AS interview ON interview.id = feedback.interview_id
      JOIN ${schema}.candidates AS candidate ON candidate.id = interview.candidate_id
      WHERE candidate.company_id = $1
    )
    SELECT
      COUNT(*) FILTER (WHERE actor.id IS NULL)::text AS missing_interviewer_rows,
      COUNT(*) FILTER (WHERE actor.id IS NOT NULL AND actor.company_id IS DISTINCT FROM scoped_feedback.company_id)::text AS cross_tenant_interviewer_rows,
      COUNT(*) FILTER (WHERE scoped_feedback.parsed_ids IS NULL
        OR jsonb_typeof(scoped_feedback.parsed_ids) IS DISTINCT FROM 'array'
        OR NOT (scoped_feedback.parsed_ids ? scoped_feedback.interviewer_id::text))::text AS unassigned_feedback_rows
    FROM scoped_feedback
    LEFT JOIN ${schema}.users AS actor ON actor.id::text = scoped_feedback.interviewer_id::text`;
  return { collectionSql, feedbackSql };
}

function buildAnnouncementAudienceReferenceQuery({ sourceSchema, reference = OPERATIONAL_ANNOUNCEMENT_AUDIENCE_REFERENCE_CHECKS[0] }) {
  const identifierPattern = /^[a-z_][a-z0-9_]*$/i;
  const identifiers = [sourceSchema, reference.table, reference.audienceTypeColumn, reference.audienceIdsColumn, 'users', 'id', 'company_id'];
  if (identifiers.some((value) => typeof value !== 'string' || !identifierPattern.test(value))) {
    throw new Error('Announcement audience reference manifest contains an invalid SQL identifier.');
  }
  const schema = quoteIdentifier(sourceSchema);
  const parsedAudience = `CASE WHEN pg_input_is_valid(announcement.${quoteIdentifier(reference.audienceIdsColumn)}, 'jsonb')
    THEN announcement.${quoteIdentifier(reference.audienceIdsColumn)}::jsonb ELSE NULL END`;
  return {
    sql: `WITH scoped AS (
      SELECT announcement.id, announcement.${quoteIdentifier(reference.audienceTypeColumn)} AS audience_type,
        ${parsedAudience} AS parsed_ids
      FROM ${schema}.${quoteIdentifier(reference.table)} AS announcement
      WHERE announcement.company_id = $1
    ), normalized AS (
      SELECT id, audience_type, parsed_ids,
        CASE WHEN jsonb_typeof(parsed_ids) = 'array' THEN parsed_ids ELSE '[]'::jsonb END AS ids
      FROM scoped
    ), expanded AS (
      SELECT normalized.id, normalized.audience_type,
        jsonb_array_elements_text(normalized.ids) AS user_id
      FROM normalized
    )
    SELECT
      (SELECT COUNT(*) FROM normalized WHERE parsed_ids IS NULL OR jsonb_typeof(parsed_ids) IS DISTINCT FROM 'array')::text AS malformed_audience_rows,
      (SELECT COUNT(*) FROM normalized WHERE audience_type IS NULL OR audience_type NOT IN ('all', 'specific'))::text AS invalid_audience_type_rows,
      (SELECT COUNT(*) FROM normalized WHERE parsed_ids IS NOT NULL AND jsonb_typeof(parsed_ids) = 'array' AND audience_type = 'all' AND jsonb_array_length(ids) > 0)::text AS all_audience_with_ids_rows,
      (SELECT COUNT(*) FROM normalized WHERE parsed_ids IS NOT NULL AND jsonb_typeof(parsed_ids) = 'array' AND audience_type = 'specific' AND jsonb_array_length(ids) = 0)::text AS specific_audience_empty_rows,
      COUNT(*) FILTER (WHERE audience_user.id IS NULL)::text AS missing_user_rows,
      COUNT(*) FILTER (WHERE audience_user.id IS NOT NULL AND audience_user.company_id IS DISTINCT FROM $1)::text AS cross_company_user_rows
    FROM expanded
    LEFT JOIN ${schema}.users AS audience_user ON audience_user.id::text = expanded.user_id`,
  };
}

function buildAuditLogRecordReferenceQuery({ sourceSchema, reference }) {
  const identifierPattern = /^[a-z_][a-z0-9_]*$/i;
  const identifiers = [sourceSchema, reference.table, reference.recordType,
    ...(reference.employeeJoin ? ['employee_documents', 'employee_id', 'employees', 'id', 'company_id'] : [reference.targetCompanyColumn])];
  if (identifiers.some((value) => typeof value !== 'string' || !identifierPattern.test(value))) {
    throw new Error('Audit-log record reference manifest contains an invalid SQL identifier.');
  }
  const target = `${quoteIdentifier(sourceSchema)}.${quoteIdentifier(reference.table)}`;
  const joins = reference.employeeJoin
    ? `LEFT JOIN ${target} AS target ON target.id::text = log.record_id
       LEFT JOIN ${quoteIdentifier(sourceSchema)}.employees AS owner ON owner.id = target.employee_id`
    : `LEFT JOIN ${target} AS target ON target.id::text = log.record_id`;
  const missing = reference.employeeJoin
    ? '(target.id IS NULL OR owner.id IS NULL)'
    : 'target.id IS NULL';
  const cross = reference.employeeJoin
    ? '(owner.id IS NOT NULL AND owner.company_id IS DISTINCT FROM $1)'
    : `(target.id IS NOT NULL AND target.${quoteIdentifier(reference.targetCompanyColumn)} IS DISTINCT FROM $1)`;
  return {
    sql: `SELECT
      COUNT(*) FILTER (WHERE ${missing})::text AS missing_target_rows,
      COUNT(*) FILTER (WHERE ${cross})::text AS cross_company_target_rows
      FROM ${quoteIdentifier(sourceSchema)}.audit_logs AS log
      ${joins}
      WHERE log.company_id = $1 AND log.record_type = $2 AND log.record_id IS NOT NULL`,
  };
}

function buildMultiHopLogicalReferenceQuery({ sourceSchema, reference }) {
  const identifierPattern = /^[a-z_][a-z0-9_]*$/i;
  const identifiers = [sourceSchema, reference.table, reference.employeeColumn, reference.referenceColumn,
    reference.parentTable, reference.parentKey, reference.parentEmployeeColumn];
  if (identifiers.some((value) => typeof value !== 'string' || !identifierPattern.test(value))) {
    throw new Error('Multi-hop logical-reference manifest contains an invalid SQL identifier.');
  }
  return {
    sql: `SELECT
      COUNT(*) FILTER (WHERE child.${quoteIdentifier(reference.referenceColumn)} IS NOT NULL
        AND parent.${quoteIdentifier(reference.parentKey)} IS NULL)::text AS missing_reference_rows,
      COUNT(*) FILTER (WHERE child.${quoteIdentifier(reference.referenceColumn)} IS NOT NULL
        AND parent.${quoteIdentifier(reference.parentKey)} IS NOT NULL
        AND parent.${quoteIdentifier(reference.parentEmployeeColumn)} IS DISTINCT FROM child.${quoteIdentifier(reference.employeeColumn)})::text AS cross_employee_reference_rows,
      COUNT(*) FILTER (WHERE child.${quoteIdentifier(reference.referenceColumn)} IS NULL)::text AS nullable_reference_rows
      FROM ${quoteIdentifier(sourceSchema)}.${quoteIdentifier(reference.table)} AS child
      JOIN ${quoteIdentifier(sourceSchema)}.employees AS owner
        ON owner.id = child.${quoteIdentifier(reference.employeeColumn)}
      LEFT JOIN ${quoteIdentifier(sourceSchema)}.${quoteIdentifier(reference.parentTable)} AS parent
        ON parent.${quoteIdentifier(reference.parentKey)} = child.${quoteIdentifier(reference.referenceColumn)}
      WHERE owner.company_id = $1`,
  };
}

function buildCompoundLogicalReferenceQuery({ sourceSchema, reference }) {
  const identifierPattern = /^[a-z_][a-z0-9_]*$/i;
  if (typeof sourceSchema !== 'string' || !identifierPattern.test(sourceSchema)
    || typeof reference.table !== 'string' || !identifierPattern.test(reference.table)
    || !Array.isArray(reference.parents) || !reference.parents.length) {
    throw new Error('Compound logical-reference manifest is incomplete.');
  }
  const aliases = new Set(['child']);
  for (const parent of reference.parents) {
    const identifiers = [parent.alias, parent.table, parent.companyColumn, ...(parent.childColumns || []), ...(parent.parentColumns || [])];
    if (identifiers.some((value) => typeof value !== 'string' || !identifierPattern.test(value))) {
      throw new Error('Compound logical-reference manifest contains an invalid SQL identifier.');
    }
    if (aliases.has(parent.alias)) throw new Error('Compound logical-reference aliases must be unique.');
    aliases.add(parent.alias);
    if (!Array.isArray(parent.childColumns) || !parent.childColumns.length
      || !Array.isArray(parent.parentColumns)
      || parent.childColumns.length !== parent.parentColumns.length) {
      throw new Error('Compound logical-reference column mappings are incomplete.');
    }
  }
  if (!aliases.has(reference.scopeAlias)) throw new Error('Compound logical-reference tenant anchor is missing.');

  const joins = reference.parents.map((parent) => {
    const join = parent.childColumns.map((column, index) =>
      `child.${quoteIdentifier(column)} = ${parent.alias}.${quoteIdentifier(parent.parentColumns[index])}`
    ).join(' AND ');
    return `LEFT JOIN ${quoteIdentifier(sourceSchema)}.${quoteIdentifier(parent.table)} AS ${parent.alias} ON ${join}`;
  }).join('\n      ');
  const selects = reference.parents.flatMap((parent, index) => {
    const present = parent.childColumns.map((column) => `child.${quoteIdentifier(column)} IS NOT NULL`).join(' AND ');
    const hasNull = parent.childColumns.map((column) => `child.${quoteIdentifier(column)} IS NULL`).join(' OR ');
    const parentKey = parent.parentColumns[0];
    const missing = parent.nullable
      ? `(${present}) AND ${parent.alias}.${quoteIdentifier(parentKey)} IS NULL`
      : `((${present}) AND ${parent.alias}.${quoteIdentifier(parentKey)} IS NULL) OR (${hasNull})`;
    return [
      `COUNT(*) FILTER (WHERE ${missing})::text AS missing_${index}`,
      `COUNT(*) FILTER (WHERE (${present}) AND ${parent.alias}.${quoteIdentifier(parentKey)} IS NOT NULL
        AND ${parent.alias}.${quoteIdentifier(parent.companyColumn)} IS DISTINCT FROM $1)::text AS cross_${index}`,
      `COUNT(*) FILTER (WHERE (${hasNull}))::text AS nullable_${index}`,
    ];
  });
  const tenantAnchors = reference.parents.map((parent) =>
    `${parent.alias}.${quoteIdentifier(parent.companyColumn)} = $1`
  );
  if (reference.scopeColumn && !identifierPattern.test(reference.scopeColumn)) {
    throw new Error('Compound logical-reference scope column is invalid.');
  }
  const scopePredicate = reference.scopeColumn
    ? `child.${quoteIdentifier(reference.scopeColumn)} = $1`
    : `(${tenantAnchors.join(' OR ')})`;
  return {
    sql: `SELECT ${selects.join(',\\n      ')}
      FROM ${quoteIdentifier(sourceSchema)}.${quoteIdentifier(reference.table)} AS child
      ${joins}
      WHERE ${scopePredicate}`,
  };
}

async function inspectCentralTenantReferences({
  centralDatabaseUrl,
  centralSchema = 'public',
  tenantId,
  companyId,
  operationalPool,
  sourceSchema,
  poolFactory = (config) => new Pool(config),
}) {
  const unresolved = [];
  const checks = [];
  if (!centralDatabaseUrl) {
    return {
      checks,
      unresolved: [{ id: 'Central tenant reference inventory', reason: 'A Central database connection is required to validate cross-database references.' }],
      modelsQueried: 0,
      violationCount: 0,
      legacyUnscopedKycRows: null,
    };
  }
  if (typeof centralSchema !== 'string' || !/^[a-z_][a-z0-9_]*$/i.test(centralSchema)) {
    throw new Error('Central schema name is invalid.');
  }
  const parsed = new URL(centralDatabaseUrl);
  if (!['postgres:', 'postgresql:'].includes(parsed.protocol)) {
    throw new Error('Central migration inventory supports PostgreSQL only.');
  }
  parsed.searchParams.delete('schema');
  const centralPool = poolFactory({ connectionString: parsed.toString(), max: 1, connectionTimeoutMillis: 8000 });
  let client = null;
  let transactionOpen = false;
  let modelsQueried = 0;
  let legacyUnscopedKycRows = null;
  const schema = quoteIdentifier(centralSchema);
  const requiredColumns = {
    tenants: ['id'],
    central_kyc_records: ['tenant_id', 'employee_id'],
    central_user_index: ['company_id', 'user_id', 'is_platform_admin'],
    candidate_verification_sessions: ['id', 'tenant_id', 'company_id', 'candidate_id', 'employee_id', 'subject_type', 'created_by'],
    candidate_verification_consent_events: ['tenant_id', 'session_id', 'candidate_id', 'employee_id', 'subject_type'],
    company_document_reviews: ['document_id', 'tenant_id'],
    company_documents: ['id', 'tenant_id', 'uploaded_by'],
    payment_orders: ['tenant_id', 'invoice_id'],
    invoices: ['id', 'tenant_id'],
    backup_config: ['company_id'],
    tenant_db_config: ['company_id'],
    backup_retention_holds: ['tenant_id', 'placed_by', 'released_by'],
    backup_retention_archive_evidence: ['tenant_id', 'backup_year', 'provider', 'sha256'],
    tenant_migration_jobs: ['id', 'tenant_id'],
    tenant_migration_job_state: ['job_id', 'phase', 'lease_token_hash', 'lease_expires_at'],
  };
  try {
    client = await centralPool.connect();
    await client.query('BEGIN READ ONLY');
    transactionOpen = true;
    // This inventory is invoked only by the Platform Admin migration-preview route.
    // Keep the privileged RLS context inside the same read-only transaction.
    await client.query("SELECT set_config('app.current_tenant', $1, true)", [tenantId]);
    await client.query("SELECT set_config('jwt.claims.is_platform_admin', 'true', true)");
    const columnsResult = await client.query(
      'SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = $1',
      [centralSchema]
    );
    const columnsByTable = new Map();
    for (const row of columnsResult.rows) {
      if (!columnsByTable.has(row.table_name)) columnsByTable.set(row.table_name, new Set());
      columnsByTable.get(row.table_name).add(row.column_name);
    }
    const missingByTable = new Map();
    for (const [table, columns] of Object.entries(requiredColumns)) {
      const missing = columns.filter((column) => !columnsByTable.get(table)?.has(column));
      if (missing.length) missingByTable.set(table, missing);
    }
    const requireTables = (id, tables) => {
      const missing = tables.flatMap((table) => missingByTable.has(table)
        ? [`${table} missing ${missingByTable.get(table).join(', ')}`]
        : []);
      if (missing.length) {
        unresolved.push({ id, reason: missing.join('; ') });
        return false;
      }
      return true;
    };
    const centralTable = (name) => `${schema}.${quoteIdentifier(name)}`;
    const hasCentralTenantTable = requireTables('Central tenants.id', ['tenants']);
    const tenantResult = hasCentralTenantTable
      ? await client.query(`SELECT id FROM ${centralTable('tenants')} WHERE id = $1::uuid LIMIT 1`, [tenantId])
      : { rows: [] };
    modelsQueried += hasCentralTenantTable ? 1 : 0;
    if (!tenantResult.rows.length) {
      unresolved.push({ id: 'Central tenants.id', reason: 'The supplied Central tenant UUID does not resolve in the Central database.' });
    }

    const loadOperationalRows = async (table, ids) => {
      const uniqueIds = [...new Set(ids.filter(Boolean).map(String))];
      if (!uniqueIds.length) return new Map();
      const result = await operationalPool.query(
        `SELECT id::text AS id, company_id::text AS company_id FROM ${quoteIdentifier(sourceSchema)}.${quoteIdentifier(table)} WHERE id::text = ANY($1::text[])`,
        [uniqueIds]
      );
      return new Map(result.rows.map((row) => [row.id, row.company_id]));
    };
    const countOperationalIds = async (table, ids) => {
      const owners = await loadOperationalRows(table, ids);
      const referenceIds = ids.filter(Boolean).map(String);
      return {
        missingRows: referenceIds.filter((id) => !owners.has(id)).length,
        crossCompanyRows: referenceIds.filter((id) => owners.has(id) && owners.get(id) !== String(companyId)).length,
      };
    };

    if (requireTables('Central central_kyc_records.employee_id', ['central_kyc_records'])) {
      const result = await client.query(
        `SELECT employee_id::text AS employee_id FROM ${centralTable('central_kyc_records')} WHERE tenant_id = $1::uuid AND employee_id IS NOT NULL`,
        [tenantId]
      );
      modelsQueried += 1;
      const counts = await countOperationalIds('employees', result.rows.map((row) => row.employee_id));
      checks.push({ id: 'Central central_kyc_records.employee_id', ...counts });
      const legacy = await client.query(
        `SELECT COUNT(*)::text AS count FROM ${centralTable('central_kyc_records')} WHERE tenant_id IS NULL`
      );
      legacyUnscopedKycRows = Number(legacy.rows[0].count || 0);
    }

    if (requireTables('employees.central_kyc_id->Central central_kyc_records.id', ['central_kyc_records'])) {
      const employeeKycColumn = await operationalPool.query(
        `SELECT 1 FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'employees' AND column_name = 'central_kyc_id' LIMIT 1`,
        [sourceSchema]
      );
      if (!employeeKycColumn.rows.length) {
        unresolved.push({ id: 'employees.central_kyc_id->Central central_kyc_records.id', reason: 'Operational employees.central_kyc_id column is absent.' });
      } else {
      const employeeRows = await operationalPool.query(
        `SELECT id::text AS employee_id, central_kyc_id::text AS central_kyc_id
         FROM ${quoteIdentifier(sourceSchema)}.employees
         WHERE company_id = $1 AND central_kyc_id IS NOT NULL`,
        [companyId]
      );
      const kycIds = [...new Set(employeeRows.rows.map((row) => row.central_kyc_id).filter(Boolean))];
      const kycResult = kycIds.length
        ? await client.query(
          `SELECT id::text AS id, tenant_id::text AS tenant_id, employee_id::text AS employee_id
           FROM ${centralTable('central_kyc_records')} WHERE id::text = ANY($1::text[])`,
          [kycIds]
        )
        : { rows: [] };
      modelsQueried += 1;
      const kycById = new Map(kycResult.rows.map((row) => [row.id, row]));
      let missingKycRows = 0;
      let crossTenantKycRows = 0;
      let employeeMismatchRows = 0;
      for (const row of employeeRows.rows) {
        const kyc = kycById.get(row.central_kyc_id);
        if (!kyc) missingKycRows += 1;
        else {
          if (kyc.tenant_id !== String(tenantId)) crossTenantKycRows += 1;
          else if (kyc.employee_id !== row.employee_id) employeeMismatchRows += 1;
        }
      }
      checks.push({ id: 'employees.central_kyc_id->Central central_kyc_records.id', missingKycRows, crossTenantKycRows, employeeMismatchRows });
      }
    }

    if (requireTables('Central central_user_index.user_id', ['central_user_index'])) {
      const result = await client.query(
        `SELECT user_id::text AS user_id FROM ${centralTable('central_user_index')}
         WHERE company_id = $1::uuid AND user_id IS NOT NULL AND is_platform_admin = FALSE`,
        [tenantId]
      );
      modelsQueried += 1;
      const counts = await countOperationalIds('users', result.rows.map((row) => row.user_id));
      checks.push({ id: 'Central central_user_index.user_id', ...counts });
    }

    if (requireTables('Central company_documents.uploaded_by', ['company_documents'])) {
      const result = await client.query(
        `SELECT uploaded_by::text AS uploaded_by FROM ${centralTable('company_documents')}
         WHERE tenant_id = $1::uuid AND uploaded_by IS NOT NULL`,
        [tenantId]
      );
      modelsQueried += 1;
      const counts = await countOperationalIds('users', result.rows.map((row) => row.uploaded_by));
      checks.push({ id: 'Central company_documents.uploaded_by', ...counts });
    }

    if (requireTables('Central candidate_verification_sessions', ['candidate_verification_sessions'])) {
      const result = await client.query(
        `SELECT id::text AS id, candidate_id::text AS candidate_id, employee_id::text AS employee_id,
           subject_type, created_by::text AS created_by
         FROM ${centralTable('candidate_verification_sessions')}
         WHERE tenant_id = $1::uuid AND company_id = $2::uuid`,
        [tenantId, companyId]
      );
      modelsQueried += 1;
      const rows = result.rows;
      const candidateIds = rows.filter((row) => row.subject_type === 'candidate').map((row) => row.candidate_id);
      const employeeIds = rows.filter((row) => row.subject_type === 'employee').map((row) => row.employee_id);
      const creatorIds = rows.map((row) => row.created_by).filter(Boolean);
      const [candidateOwners, employeeOwners, creatorOwners] = await Promise.all([
        loadOperationalRows('candidates', candidateIds),
        loadOperationalRows('employees', employeeIds),
        loadOperationalRows('users', creatorIds),
      ]);
      let malformedSubjectRows = 0;
      let missingCandidateRows = 0;
      let crossCompanyCandidateRows = 0;
      let missingEmployeeRows = 0;
      let crossCompanyEmployeeRows = 0;
      let missingCreatorRows = 0;
      let crossCompanyCreatorRows = 0;
      for (const row of rows) {
        const validCandidate = row.subject_type === 'candidate' && Boolean(row.candidate_id) && !row.employee_id;
        const validEmployee = row.subject_type === 'employee' && Boolean(row.employee_id) && !row.candidate_id;
        if (!validCandidate && !validEmployee) malformedSubjectRows += 1;
        if (row.subject_type === 'candidate' && row.candidate_id) {
          if (!candidateOwners.has(row.candidate_id)) missingCandidateRows += 1;
          else if (candidateOwners.get(row.candidate_id) !== String(companyId)) crossCompanyCandidateRows += 1;
        }
        if (row.subject_type === 'employee' && row.employee_id) {
          if (!employeeOwners.has(row.employee_id)) missingEmployeeRows += 1;
          else if (employeeOwners.get(row.employee_id) !== String(companyId)) crossCompanyEmployeeRows += 1;
        }
        if (row.created_by) {
          if (!creatorOwners.has(row.created_by)) missingCreatorRows += 1;
          else if (creatorOwners.get(row.created_by) !== String(companyId)) crossCompanyCreatorRows += 1;
        }
      }
      checks.push({ id: 'Central candidate_verification_sessions', malformedSubjectRows, missingCandidateRows,
        crossCompanyCandidateRows, missingEmployeeRows, crossCompanyEmployeeRows, missingCreatorRows, crossCompanyCreatorRows });

      if (requireTables('Central candidate_verification_consent_events', ['candidate_verification_consent_events', 'candidate_verification_sessions'])) {
        const events = await client.query(
          `SELECT event.session_id::text AS session_id, event.candidate_id::text AS candidate_id,
             event.employee_id::text AS employee_id, event.subject_type,
             session.id::text AS resolved_session_id, session.tenant_id::text AS session_tenant_id,
             session.company_id::text AS session_company_id, session.candidate_id::text AS session_candidate_id,
             session.employee_id::text AS session_employee_id, session.subject_type AS session_subject_type
           FROM ${centralTable('candidate_verification_consent_events')} AS event
           LEFT JOIN ${centralTable('candidate_verification_sessions')} AS session ON session.id = event.session_id
           WHERE event.tenant_id = $1::uuid AND (session.id IS NULL OR session.company_id = $2::uuid)`,
          [tenantId, companyId]
        );
        modelsQueried += 1;
        let missingSessionRows = 0;
        let mismatchedSubjectRows = 0;
        for (const row of events.rows) {
          if (!row.resolved_session_id) missingSessionRows += 1;
          else if (row.session_tenant_id !== String(tenantId)
            || row.session_company_id !== String(companyId)
            || row.session_subject_type !== row.subject_type
            || row.session_candidate_id !== row.candidate_id
            || row.session_employee_id !== row.employee_id) mismatchedSubjectRows += 1;
        }
        checks.push({ id: 'Central candidate_verification_consent_events', missingSessionRows, mismatchedSubjectRows });
      }
    }

    if (requireTables('Central company_document_reviews.document_id/tenant_id', ['company_document_reviews', 'company_documents'])) {
      const result = await client.query(
        `SELECT
           COUNT(*) FILTER (WHERE document.id IS NULL)::text AS missing_document_rows,
           COUNT(*) FILTER (WHERE document.id IS NOT NULL AND document.tenant_id IS DISTINCT FROM review.tenant_id)::text AS cross_tenant_rows
         FROM ${centralTable('company_document_reviews')} AS review
         LEFT JOIN ${centralTable('company_documents')} AS document ON document.id = review.document_id
         WHERE review.tenant_id = $1::uuid`,
        [tenantId]
      );
      modelsQueried += 2;
      checks.push({ id: 'Central company_document_reviews.document_id/tenant_id',
        missingRows: Number(result.rows[0].missing_document_rows || 0), crossTenantRows: Number(result.rows[0].cross_tenant_rows || 0) });
    }

    if (requireTables('Central payment_orders.invoice_id/tenant_id', ['payment_orders', 'invoices'])) {
      const result = await client.query(
        `SELECT
           COUNT(*) FILTER (WHERE invoice.id IS NULL)::text AS missing_invoice_rows,
           COUNT(*) FILTER (WHERE invoice.id IS NOT NULL AND invoice.tenant_id IS DISTINCT FROM order_row.tenant_id)::text AS cross_tenant_rows
         FROM ${centralTable('payment_orders')} AS order_row
         LEFT JOIN ${centralTable('invoices')} AS invoice ON invoice.id = order_row.invoice_id
         WHERE order_row.tenant_id = $1::uuid AND order_row.invoice_id IS NOT NULL`,
        [tenantId]
      );
      modelsQueried += 2;
      checks.push({ id: 'Central payment_orders.invoice_id/tenant_id',
        missingRows: Number(result.rows[0].missing_invoice_rows || 0), crossTenantRows: Number(result.rows[0].cross_tenant_rows || 0) });
    }

    for (const table of ['backup_config', 'tenant_db_config']) {
      if (!requireTables(`Central ${table}.company_id`, [table, 'tenants'])) continue;
      const result = await client.query(
        `SELECT COUNT(*) FILTER (WHERE tenant.id IS NULL)::text AS missing_tenant_rows
         FROM ${centralTable(table)} AS config
         LEFT JOIN ${centralTable('tenants')} AS tenant ON tenant.id = config.company_id
         WHERE config.company_id = $1::uuid`,
        [tenantId]
      );
      modelsQueried += 1;
      checks.push({ id: `Central ${table}.company_id`, missingTenantRows: Number(result.rows[0].missing_tenant_rows || 0) });
    }

    for (const table of ['backup_retention_holds', 'backup_retention_archive_evidence']) {
      if (!requireTables(`Central ${table}.tenant_id`, [table, 'tenants'])) continue;
      const result = await client.query(
        `SELECT COUNT(*) FILTER (WHERE tenant.id IS NULL)::text AS missing_tenant_rows
         FROM ${centralTable(table)} AS retention
         LEFT JOIN ${centralTable('tenants')} AS tenant ON tenant.id = retention.tenant_id
         WHERE retention.tenant_id = $1::uuid OR retention.tenant_id IS NULL`,
        [tenantId]
      );
      modelsQueried += 1;
      checks.push({ id: `Central ${table}.tenant_id`, missingTenantRows: Number(result.rows[0].missing_tenant_rows || 0) });
    }

    if (requireTables('Central tenant_migration_job_state.job_id', ['tenant_migration_job_state', 'tenant_migration_jobs', 'tenants'])) {
      const result = await client.query(
        `SELECT
           COUNT(*) FILTER (WHERE job.id IS NULL)::text AS missing_job_rows,
           COUNT(*) FILTER (WHERE job.id IS NOT NULL AND tenant.id IS NULL)::text AS missing_tenant_rows
         FROM ${centralTable('tenant_migration_job_state')} AS state
         LEFT JOIN ${centralTable('tenant_migration_jobs')} AS job ON job.id = state.job_id
         LEFT JOIN ${centralTable('tenants')} AS tenant ON tenant.id = job.tenant_id
         WHERE job.tenant_id = $1::uuid OR job.id IS NULL`,
        [tenantId]
      );
      modelsQueried += 2;
      checks.push({ id: 'Central tenant_migration_job_state.job_id', missingJobRows: Number(result.rows[0].missing_job_rows || 0), missingTenantRows: Number(result.rows[0].missing_tenant_rows || 0) });
    }

    await client.query('COMMIT');
    transactionOpen = false;
  } catch (error) {
    if (transactionOpen && client) await client.query('ROLLBACK').catch(() => {});
    checks.length = 0;
    modelsQueried = 0;
    legacyUnscopedKycRows = null;
    unresolved.push({ id: 'Central reference inventory', reason: `Read-only Central reference validation failed (${error.code || 'query error'}).` });
  } finally {
    client?.release();
    await centralPool.end();
  }
  const violationCount = checks.reduce((total, item) => total + Object.entries(item)
    .filter(([key, value]) => key !== 'id' && typeof value === 'number')
    .reduce((sum, [, value]) => sum + value, 0), 0);
  return { checks, unresolved, modelsQueried, violationCount, legacyUnscopedKycRows };
}

async function inspectTenantMigration({
  databaseUrl,
  tenantId,
  sourceSchema,
  destinationSchema,
  gstin = null,
  pan = null,
  poolFactory = (config) => new Pool(config),
  centralDatabaseUrl = null,
  centralSchema = 'public',
  centralPoolFactory = (config) => new Pool(config),
}) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(tenantId || ''))) {
    throw new Error('A valid tenant UUID is required for migration inventory.');
  }
  assertSchemaName(sourceSchema);
  assertSchemaName(destinationSchema);
  if (sourceSchema === destinationSchema) {
    throw new Error('Source and destination schemas must be different.');
  }

  const parsed = new URL(databaseUrl);
  if (!['postgres:', 'postgresql:'].includes(parsed.protocol)) {
    throw new Error('Migration inventory supports PostgreSQL only.');
  }
  parsed.searchParams.delete('schema');
  const pool = poolFactory({ connectionString: parsed.toString(), max: 2, connectionTimeoutMillis: 8000 });
  try {
    const schemaResult = await pool.query(
      'SELECT schema_name FROM information_schema.schemata WHERE schema_name = ANY($1::text[])',
      [[sourceSchema, destinationSchema]]
    );
    const existingSchemas = new Set(schemaResult.rows.map((row) => row.schema_name));
    if (!existingSchemas.has(sourceSchema)) throw new Error('The tenant source schema does not exist.');

    const [tableResult, columnResult, fkResult] = await Promise.all([
      pool.query(
        `SELECT table_name FROM information_schema.tables
         WHERE table_schema = $1 AND table_type = 'BASE TABLE'
         ORDER BY table_name`,
        [sourceSchema]
      ),
      pool.query(
        `SELECT table_name, column_name, data_type, is_nullable
         FROM information_schema.columns WHERE table_schema = $1`,
        [sourceSchema]
      ),
      pool.query(
        `SELECT
           child_ns.nspname AS child_schema,
           child.relname AS table_name,
           parent_ns.nspname AS foreign_schema,
           parent.relname AS foreign_table_name,
           c.conname AS constraint_name,
           c.convalidated AS is_validated,
           c.condeferrable AS is_deferrable,
           c.confmatchtype AS match_type,
           array_agg(child_attr.attname::text ORDER BY key_columns.ordinality) AS child_columns,
           array_agg(parent_attr.attname::text ORDER BY key_columns.ordinality) AS parent_columns
         FROM pg_constraint c
         JOIN pg_class child ON child.oid = c.conrelid
         JOIN pg_namespace child_ns ON child_ns.oid = child.relnamespace
         JOIN pg_class parent ON parent.oid = c.confrelid
         JOIN pg_namespace parent_ns ON parent_ns.oid = parent.relnamespace
         JOIN LATERAL unnest(c.conkey, c.confkey) WITH ORDINALITY
           AS key_columns(child_attnum, parent_attnum, ordinality) ON TRUE
         JOIN pg_attribute child_attr
           ON child_attr.attrelid = child.oid AND child_attr.attnum = key_columns.child_attnum
         JOIN pg_attribute parent_attr
           ON parent_attr.attrelid = parent.oid AND parent_attr.attnum = key_columns.parent_attnum
         WHERE c.contype = 'f'
           AND (child_ns.nspname = $1 OR parent_ns.nspname = $1)
         GROUP BY child_ns.nspname, child.relname, parent_ns.nspname, parent.relname, c.conname,
           c.convalidated, c.condeferrable, c.confmatchtype
         ORDER BY child_ns.nspname, child.relname, c.conname`,
        [sourceSchema]
      ),
    ]);
    const tables = tableResult.rows.map((row) => row.table_name);
    if (!tables.includes('companies') || (!gstin && !pan)) {
      throw new Error('Cannot prove the tenant company record. A companies table and verified GSTIN or PAN are required.');
    }
    const companyResult = await pool.query(
      `SELECT id FROM ${quoteIdentifier(sourceSchema)}.companies
       WHERE ($1::text IS NULL OR UPPER(gstin) = UPPER($1))
         AND ($2::text IS NULL OR UPPER(pan) = UPPER($2))
       LIMIT 2`,
      [gstin, pan]
    );
    if (companyResult.rows.length !== 1) {
      throw new Error('Tenant company identity could not be resolved uniquely from the registered GSTIN/PAN.');
    }
    const companyId = companyResult.rows[0].id;
    const centralReferenceResult = await inspectCentralTenantReferences({
      centralDatabaseUrl, centralSchema, tenantId, companyId,
      operationalPool: pool, sourceSchema, poolFactory: centralPoolFactory,
    });
    const classification = classifyTenantTables({
      tables,
      columns: columnResult.rows,
      foreignKeys: fkResult.rows,
      sourceSchema,
    });

    const directCounts = {};
    const dependentCounts = {};
    const keyedCounts = {};
    const globalReferenceCounts = {};
    const retainedSharedCounts = {};
    const crossTenantReferences = [];
    const logicalReferences = [];
    const compoundLogicalReferences = [];
    const multiHopLogicalReferences = [];
    const interviewActorReferences = [];
    const auditLogRecordReferences = [];
    const auditLogRecordUnresolved = [];
    const announcementAudienceReferences = [];
    const announcementAudienceUnresolved = [];
    let auditLogNonRelationalLabelRows = 0;
    let auditLogUnscopedRows = 0;
    const logicalReferenceUnresolved = [];
    const columnNamesByTable = new Map();
    for (const column of columnResult.rows) {
      if (!columnNamesByTable.has(column.table_name)) columnNamesByTable.set(column.table_name, new Set());
      columnNamesByTable.get(column.table_name).add(column.column_name);
    }
    for (const table of tables) {
      if (classification[table].scope !== 'direct') continue;
      const count = table === 'companies'
        ? await pool.query(
            `SELECT COUNT(*)::text AS count, '0'::text AS unowned_rows FROM ${quoteIdentifier(sourceSchema)}.companies WHERE id = $1`,
            [companyId]
          )
        : await pool.query(
            `SELECT COUNT(*) FILTER (WHERE company_id = $1)::text AS count,
                    COUNT(*) FILTER (WHERE company_id IS NULL)::text AS unowned_rows
             FROM ${quoteIdentifier(sourceSchema)}.${quoteIdentifier(table)}`,
            [companyId]
          );
      directCounts[table] = { tenantRows: Number(count.rows[0].count), unownedRows: Number(count.rows[0].unowned_rows || 0) };
    }

    for (const table of tables) {
      if (classification[table].scope !== 'dependent') continue;
      const relations = classification[table].relations;
      if (relations.some((relation) => !relation.validated)) continue;
      const rootTable = classification[table].via[classification[table].via.length - 1];
      const inventoryQuery = buildDependentInventoryQuery({ sourceSchema, table, relations, rootTable });
      const count = await pool.query(inventoryQuery.sql, [companyId]);
      dependentCounts[table] = {
        tenantRows: Number(count.rows[0].tenant_owned_rows),
        orphanRows: Number(count.rows[0].orphan_rows),
        nullableReferenceRows: Number(count.rows[0].nullable_reference_rows),
      };
    }

    for (const table of tables) {
      const scope = classification[table].scope;
      if (scope === 'keyed' && table === 'otp_store') {
        const tenantPrefix = `tenant:${String(tenantId).toLowerCase()}:company:${String(companyId).toLowerCase()}:email:`;
        const tenantCompanyPrefix = `tenant:${String(tenantId).toLowerCase()}:company:`;
        const result = await pool.query(
          `SELECT
             COUNT(*) FILTER (WHERE LEFT(identifier, LENGTH($1)) = $1)::text AS tenant_owned_rows,
             COUNT(*) FILTER (WHERE LEFT(identifier, LENGTH($2)) = $2 AND LEFT(identifier, LENGTH($1)) <> $1)::text AS other_company_rows,
             COUNT(*) FILTER (WHERE identifier NOT LIKE 'tenant:%')::text AS unscoped_rows
           FROM ${quoteIdentifier(sourceSchema)}.otp_store`,
          [tenantPrefix, tenantCompanyPrefix]
        );
        keyedCounts[table] = {
          tenantRows: Number(result.rows[0].tenant_owned_rows || 0),
          otherCompanyRows: Number(result.rows[0].other_company_rows || 0),
          unownedRows: Number(result.rows[0].unscoped_rows || 0),
        };
      } else if (scope === 'global_reference') {
        const result = await pool.query(
          `SELECT COUNT(*)::text AS count FROM ${quoteIdentifier(sourceSchema)}.${quoteIdentifier(table)}`
        );
        globalReferenceCounts[table] = { sourceRows: Number(result.rows[0].count || 0), copyMode: classification[table].disposition.copyMode };
      } else if (scope === 'retained_shared') {
        const result = await pool.query(
          `SELECT COUNT(*)::text AS count FROM ${quoteIdentifier(sourceSchema)}.${quoteIdentifier(table)}`
        );
        retainedSharedCounts[table] = { retainedRows: Number(result.rows[0].count || 0), disposition: 'retain_in_shared_source' };
      }
    }

    for (const reference of OPERATIONAL_LOGICAL_REFERENCES) {
      const childColumns = columnNamesByTable.get(reference.table);
      const parentColumns = columnNamesByTable.get(reference.parentTable);
      const missing = [];
      if (!tables.includes(reference.table)) missing.push(`source table ${reference.table} is absent`);
      if (!tables.includes(reference.parentTable)) missing.push(`parent table ${reference.parentTable} is absent`);
      if (!childColumns?.has('company_id')) missing.push(`child table ${reference.table} has no company_id`);
      for (const column of reference.childColumns) {
        if (!childColumns?.has(column)) missing.push(`child column ${reference.table}.${column} is absent`);
      }
      for (const column of reference.parentColumns) {
        if (!parentColumns?.has(column)) missing.push(`parent column ${reference.parentTable}.${column} is absent`);
      }
      if (!parentColumns?.has(reference.parentCompanyColumn)) {
        missing.push(`parent ownership column ${reference.parentTable}.${reference.parentCompanyColumn} is absent`);
      }
      if (missing.length) {
        logicalReferenceUnresolved.push({ id: reference.id, reason: missing.join('; ') });
        continue;
      }
      const query = buildLogicalReferenceQuery({ sourceSchema, reference });
      const result = await pool.query(query.sql, [companyId]);
      const counts = {
        missingReferenceRows: Number(result.rows[0].missing_reference_rows || 0),
        crossTenantReferenceRows: Number(result.rows[0].cross_tenant_reference_rows || 0),
        nullableReferenceRows: Number(result.rows[0].nullable_reference_rows || 0),
      };
      logicalReferences.push({ id: reference.id, table: reference.table, parentTable: reference.parentTable, ...counts });
    }

    for (const reference of OPERATIONAL_COMPOUND_REFERENCES) {
      const childColumns = columnNamesByTable.get(reference.table);
      const missing = [];
      if (!tables.includes(reference.table)) missing.push(`source table ${reference.table} is absent`);
      if (!reference.parents.some((parent) => parent.alias === reference.scopeAlias)) {
        missing.push('tenant anchor does not identify a declared parent relation');
      }
      for (const parent of reference.parents) {
        const parentColumns = columnNamesByTable.get(parent.table);
        if (!tables.includes(parent.table)) missing.push(`parent table ${parent.table} is absent`);
        for (const column of parent.childColumns) {
          if (!childColumns?.has(column)) missing.push(`child column ${reference.table}.${column} is absent`);
        }
        for (const column of parent.parentColumns) {
          if (!parentColumns?.has(column)) missing.push(`parent column ${parent.table}.${column} is absent`);
        }
        if (!parentColumns?.has(parent.companyColumn)) {
          missing.push(`parent ownership column ${parent.table}.${parent.companyColumn} is absent`);
        }
      }
      if (missing.length) {
        logicalReferenceUnresolved.push({ id: reference.id, reason: missing.join('; ') });
        continue;
      }
      const query = buildCompoundLogicalReferenceQuery({ sourceSchema, reference });
      const result = await pool.query(query.sql, [companyId]);
      let missingReferenceRows = 0;
      let crossTenantReferenceRows = 0;
      let nullableReferenceRows = 0;
      reference.parents.forEach((parent, index) => {
        missingReferenceRows += Number(result.rows[0][`missing_${index}`] || 0);
        crossTenantReferenceRows += Number(result.rows[0][`cross_${index}`] || 0);
        nullableReferenceRows += Number(result.rows[0][`nullable_${index}`] || 0);
      });
      compoundLogicalReferences.push({
        id: reference.id,
        table: reference.table,
        parentTables: reference.parents.map((parent) => parent.table),
        missingReferenceRows,
        crossTenantReferenceRows,
        nullableReferenceRows,
      });
    }

    for (const reference of OPERATIONAL_MULTI_HOP_REFERENCES) {
      const childColumns = columnNamesByTable.get(reference.table);
      const employeeColumns = columnNamesByTable.get('employees');
      const parentColumns = columnNamesByTable.get(reference.parentTable);
      const missing = [];
      if (!tables.includes(reference.table)) missing.push(`source table ${reference.table} is absent`);
      if (!tables.includes('employees')) missing.push('employee ownership table is absent');
      if (!tables.includes(reference.parentTable)) missing.push(`parent table ${reference.parentTable} is absent`);
      if (!childColumns?.has(reference.employeeColumn)) missing.push(`child employee column ${reference.table}.${reference.employeeColumn} is absent`);
      if (!childColumns?.has(reference.referenceColumn)) missing.push(`child reference column ${reference.table}.${reference.referenceColumn} is absent`);
      if (!employeeColumns?.has('id') || !employeeColumns?.has('company_id')) missing.push('employee ownership columns are absent');
      if (!parentColumns?.has(reference.parentKey)) missing.push(`parent key ${reference.parentTable}.${reference.parentKey} is absent`);
      if (!parentColumns?.has(reference.parentEmployeeColumn)) missing.push(`parent employee column ${reference.parentTable}.${reference.parentEmployeeColumn} is absent`);
      if (missing.length) {
        logicalReferenceUnresolved.push({ id: reference.id, reason: missing.join('; ') });
        continue;
      }
      const query = buildMultiHopLogicalReferenceQuery({ sourceSchema, reference });
      const result = await pool.query(query.sql, [companyId]);
      multiHopLogicalReferences.push({
        id: reference.id,
        table: reference.table,
        parentTable: reference.parentTable,
        missingReferenceRows: Number(result.rows[0].missing_reference_rows || 0),
        crossEmployeeReferenceRows: Number(result.rows[0].cross_employee_reference_rows || 0),
        nullableReferenceRows: Number(result.rows[0].nullable_reference_rows || 0),
      });
    }

    const actorTablesMissing = [];
    const actorRequiredColumns = {
      interviews: ['id', 'candidate_id', 'interviewer_ids'],
      interview_feedback: ['interview_id', 'interviewer_id'],
      candidates: ['id', 'company_id'],
      users: ['id', 'company_id'],
    };
    for (const [table, requiredColumns] of Object.entries(actorRequiredColumns)) {
      if (!tables.includes(table)) actorTablesMissing.push(`source table ${table} is absent`);
      for (const column of requiredColumns) {
        if (!columnNamesByTable.get(table)?.has(column)) actorTablesMissing.push(`column ${table}.${column} is absent`);
      }
    }
    if (actorTablesMissing.length) {
      logicalReferenceUnresolved.push({
        id: 'interviews.interviewer_ids/interview_feedback.interviewer_id',
        reason: actorTablesMissing.join('; '),
      });
    } else {
      const actorQueries = buildInterviewActorReferenceQueries({ sourceSchema });
      const [collectionResult, feedbackResult] = await Promise.all([
        pool.query(actorQueries.collectionSql, [companyId]),
        pool.query(actorQueries.feedbackSql, [companyId]),
      ]);
      interviewActorReferences.push({
        id: 'interviews.interviewer_ids->users.id',
        malformedCollectionRows: Number(collectionResult.rows[0].malformed_collection_rows || 0),
        missingInterviewerRows: Number(collectionResult.rows[0].missing_interviewer_rows || 0),
        crossTenantInterviewerRows: Number(collectionResult.rows[0].cross_tenant_interviewer_rows || 0),
      });
      interviewActorReferences.push({
        id: 'interview_feedback.interviewer_id->users.id+interviews.interviewer_ids',
        missingInterviewerRows: Number(feedbackResult.rows[0].missing_interviewer_rows || 0),
        crossTenantInterviewerRows: Number(feedbackResult.rows[0].cross_tenant_interviewer_rows || 0),
        unassignedFeedbackRows: Number(feedbackResult.rows[0].unassigned_feedback_rows || 0),
      });
    }

    const auditLogColumns = columnNamesByTable.get('audit_logs');
    if (!tables.includes('audit_logs') || !['company_id', 'record_type', 'record_id'].every((column) => auditLogColumns?.has(column))) {
      auditLogRecordUnresolved.push({ id: 'audit_logs.record_id', reason: 'audit_logs table or required company_id/record_type/record_id columns are absent.' });
    } else {
      const unscopedAuditRows = await pool.query(
        `SELECT COUNT(*)::text AS rows FROM ${quoteIdentifier(sourceSchema)}.audit_logs WHERE company_id IS NULL`
      );
      auditLogUnscopedRows = Number(unscopedAuditRows.rows[0].rows || 0);
      const knownRecordTypes = [
        ...OPERATIONAL_AUDIT_RECORD_REFERENCE_TYPES.map((item) => item.recordType),
        ...OPERATIONAL_AUDIT_NON_RELATIONAL_RECORD_TYPES.map((item) => item.recordType),
      ];
      const unknownResult = await pool.query(
        `SELECT record_type, COUNT(*)::text AS rows
         FROM ${quoteIdentifier(sourceSchema)}.audit_logs
         WHERE company_id = $1 AND record_id IS NOT NULL
           AND (record_type IS NULL OR NOT (record_type = ANY($2::text[])))
         GROUP BY record_type`,
        [companyId, knownRecordTypes]
      );
      for (const row of unknownResult.rows) {
        auditLogRecordUnresolved.push({
          id: 'audit_logs.record_id',
          recordType: row.record_type,
          rows: Number(row.rows || 0),
          reason: 'Unknown or NULL record_type has a non-NULL record_id; no target table is inferred.',
        });
      }
      for (const reference of OPERATIONAL_AUDIT_RECORD_REFERENCE_TYPES) {
        const targetColumns = columnNamesByTable.get(reference.table);
        const missing = [];
        if (!tables.includes(reference.table)) missing.push(`target table ${reference.table} is absent`);
        if (!targetColumns?.has('id')) missing.push(`target key ${reference.table}.id is absent`);
        if (reference.employeeJoin) {
          if (!targetColumns?.has('employee_id')) missing.push('employee_documents.employee_id is absent');
          if (!columnNamesByTable.get('employees')?.has('id') || !columnNamesByTable.get('employees')?.has('company_id')) missing.push('employees ownership columns are absent');
        } else if (!targetColumns?.has(reference.targetCompanyColumn)) {
          missing.push(`target company column ${reference.table}.${reference.targetCompanyColumn} is absent`);
        }
        if (missing.length) {
          auditLogRecordUnresolved.push({ id: `audit_logs.record_type=${reference.recordType}`, reason: missing.join('; ') });
          continue;
        }
        const query = buildAuditLogRecordReferenceQuery({ sourceSchema, reference });
        const result = await pool.query(query.sql, [companyId, reference.recordType]);
        auditLogRecordReferences.push({
          recordType: reference.recordType,
          missingTargetRows: Number(result.rows[0].missing_target_rows || 0),
          crossCompanyTargetRows: Number(result.rows[0].cross_company_target_rows || 0),
        });
      }
      const labelTypes = OPERATIONAL_AUDIT_NON_RELATIONAL_RECORD_TYPES.map((item) => item.recordType);
      if (labelTypes.length) {
        const labelResult = await pool.query(
          `SELECT COUNT(*)::text AS rows FROM ${quoteIdentifier(sourceSchema)}.audit_logs
           WHERE company_id = $1 AND record_type = ANY($2::text[]) AND record_id IS NOT NULL`,
          [companyId, labelTypes]
        );
        auditLogNonRelationalLabelRows = Number(labelResult.rows[0].rows || 0);
      }
    }

    const announcementColumns = columnNamesByTable.get('announcements');
    const audienceMissing = [];
    if (!tables.includes('announcements')) audienceMissing.push('announcements table is absent');
    for (const column of ['company_id', 'audience_type', 'audience_ids']) {
      if (!announcementColumns?.has(column)) audienceMissing.push(`announcements.${column} is absent`);
    }
    if (!tables.includes('users') || !columnNamesByTable.get('users')?.has('id') || !columnNamesByTable.get('users')?.has('company_id')) {
      audienceMissing.push('users ownership columns are absent');
    }
    if (audienceMissing.length) {
      announcementAudienceUnresolved.push({ id: 'announcements.audience_ids->users.id', reason: audienceMissing.join('; ') });
    } else {
      const audienceQuery = buildAnnouncementAudienceReferenceQuery({ sourceSchema });
      const audienceResult = await pool.query(audienceQuery.sql, [companyId]);
      announcementAudienceReferences.push({
        id: 'announcements.audience_ids->users.id',
        malformedAudienceRows: Number(audienceResult.rows[0].malformed_audience_rows || 0),
        invalidAudienceTypeRows: Number(audienceResult.rows[0].invalid_audience_type_rows || 0),
        allAudienceWithIdsRows: Number(audienceResult.rows[0].all_audience_with_ids_rows || 0),
        specificAudienceEmptyRows: Number(audienceResult.rows[0].specific_audience_empty_rows || 0),
        missingUserRows: Number(audienceResult.rows[0].missing_user_rows || 0),
        crossCompanyUserRows: Number(audienceResult.rows[0].cross_company_user_rows || 0),
      });
    }

    const directTableNames = new Set(Object.entries(classification).filter(([, item]) => item.scope === 'direct').map(([name]) => name));
    for (const fk of fkResult.rows) {
      if (fk.child_schema !== sourceSchema || fk.foreign_schema !== sourceSchema) continue;
      if (!directTableNames.has(fk.table_name) || !directTableNames.has(fk.foreign_table_name)) continue;
      if (!columnNamesByTable.get(fk.table_name)?.has('company_id')) continue;
      const parentIsCompanies = fk.foreign_table_name === 'companies';
      if (!parentIsCompanies && !columnNamesByTable.get(fk.foreign_table_name)?.has('company_id')) continue;
      if (!fk.is_validated) continue;
      const query = buildCrossTenantReferenceQuery({ sourceSchema, foreignKey: fk, parentIsCompanies });
      const result = await pool.query(query.sql, [companyId]);
      const count = Number(result.rows[0].cross_tenant_rows);
      if (count > 0) crossTenantReferences.push({
        table: fk.table_name,
        referencesTable: fk.foreign_table_name,
        constraint: fk.constraint_name,
        rows: count,
      });
    }

    const sameColumns = (left, right) => Array.isArray(left) && Array.isArray(right)
      && left.length === right.length && left.every((value, index) => value === right[index]);
    const relationMatches = (actual, expected) =>
      actual.table_name === expected.table
      && actual.foreign_table_name === expected.foreignTable
      && sameColumns(actual.child_columns, expected.childColumns)
      && sameColumns(actual.parent_columns, expected.parentColumns);
    const missingPhysicalRelations = [];
    const unresolvedExpectedRelations = [];
    const unvalidatedExpectedRelations = [];
    const crossSchemaExpectedRelations = [];
    for (const expected of OPERATIONAL_PRISMA_RELATIONS) {
      const childExists = tables.includes(expected.table);
      const parentExists = tables.includes(expected.foreignTable);
      if (!childExists || !parentExists) {
        unresolvedExpectedRelations.push({
          table: expected.table,
          field: expected.field,
          referencesTable: expected.foreignTable,
          reason: !childExists ? 'child table absent' : 'parent table absent',
        });
        continue;
      }
      const matches = fkResult.rows.filter((actual) => relationMatches(actual, expected));
      const sameSchemaMatches = matches.filter((actual) =>
        actual.child_schema === sourceSchema && actual.foreign_schema === sourceSchema
      );
      if (!sameSchemaMatches.length) {
        if (matches.length) {
          crossSchemaExpectedRelations.push({ table: expected.table, field: expected.field, referencesTable: expected.foreignTable });
        } else {
          missingPhysicalRelations.push({ table: expected.table, field: expected.field, referencesTable: expected.foreignTable, childColumns: expected.childColumns, parentColumns: expected.parentColumns });
        }
        continue;
      }
      if (sameSchemaMatches.some((actual) => actual.is_validated === false)) {
        unvalidatedExpectedRelations.push({ table: expected.table, field: expected.field, referencesTable: expected.foreignTable });
      }
    }
    const unexpectedPhysicalForeignKeys = fkResult.rows.filter((actual) =>
      !OPERATIONAL_PRISMA_RELATIONS.some((expected) => relationMatches(actual, expected))
    );

    const expectedOperationalModels = new Map(OPERATIONAL_MODEL_MANIFEST.map((model) => [model.name, model]));
    const missingOperationalModels = OPERATIONAL_MODEL_MANIFEST
      .filter((model) => !tables.includes(model.name))
      .map((model) => model.name);
    const unlistedSourceTables = tables.filter((table) => !expectedOperationalModels.has(table));
    const modelScopeMismatches = OPERATIONAL_MODEL_MANIFEST.flatMap((model) => {
      if (!tables.includes(model.name) || model.expectedScope === 'schema_unlinked') return [];
      const expected = model.expectedScope === 'root' ? 'direct' : model.expectedScope;
      const observed = classification[model.name]?.scope;
      return expected === observed ? [] : [{ table: model.name, expectedScope: model.expectedScope, observedScope: observed }];
    });
    const schemaUnlinkedOperationalModels = OPERATIONAL_MODEL_MANIFEST
      .filter((model) => model.expectedScope === 'schema_unlinked')
      .map((model) => model.name);
    const notAssessedOperationalModels = OPERATIONAL_MODEL_MANIFEST
      .filter((model) => model.status === 'NOT_ASSESSED')
      .map((model) => model.name);
    const notAssessedWithoutOwnership = OPERATIONAL_MODEL_MANIFEST
      .filter((model) => model.status === 'NOT_ASSESSED'
        && !['direct', 'dependent', 'keyed', 'global_reference', 'retained_shared'].includes(classification[model.name]?.scope))
      .map((model) => model.name);

    const summary = {
      totalTables: tables.length,
      operationalModelManifestCount: MODEL_MANIFEST_SNAPSHOT.operationalModelCount,
      operationalModelPresentCount: OPERATIONAL_MODEL_MANIFEST.length - missingOperationalModels.length,
      missingOperationalModelCount: missingOperationalModels.length,
      unlistedSourceTableCount: unlistedSourceTables.length,
      modelScopeMismatchCount: modelScopeMismatches.length,
      operationalModelNotAssessedCount: notAssessedOperationalModels.length,
      operationalModelNotAssessedWithoutOwnershipCount: notAssessedWithoutOwnership.length,
      keyedOwnershipViolationCount: Object.values(keyedCounts).reduce((total, item) => total + item.otherCompanyRows + item.unownedRows, 0),
      globalReferenceTableCount: Object.keys(globalReferenceCounts).length,
      retainedSharedTableCount: Object.keys(retainedSharedCounts).length,
      operationalSchemaUnlinkedCount: schemaUnlinkedOperationalModels.length,
      expectedPrismaRelationCount: PRISMA_RELATION_SNAPSHOT.operationalRelationCount,
      missingPhysicalRelationCount: missingPhysicalRelations.length,
      unresolvedExpectedRelationCount: unresolvedExpectedRelations.length,
      unvalidatedExpectedRelationCount: unvalidatedExpectedRelations.length,
      crossSchemaExpectedRelationCount: crossSchemaExpectedRelations.length,
      unexpectedPhysicalForeignKeyCount: unexpectedPhysicalForeignKeys.length,
      centralPrismaRelationCount: PRISMA_RELATION_SNAPSHOT.centralRelationCount,
      centralModelManifestCount: MODEL_MANIFEST_SNAPSHOT.centralModelCount,
      centralModelsQueried: centralReferenceResult.modelsQueried,
      centralReferenceCheckCount: centralReferenceResult.checks.length,
      centralReferenceUnresolvedCount: centralReferenceResult.unresolved.length,
      centralReferenceViolationCount: centralReferenceResult.violationCount,
      auditLogRecordReferenceCheckCount: auditLogRecordReferences.length,
      auditLogRecordReferenceViolationCount: auditLogRecordReferences.reduce((total, item) => total + item.missingTargetRows + item.crossCompanyTargetRows, 0),
      auditLogRecordReferenceUnresolvedCount: auditLogRecordUnresolved.length,
      auditLogNonRelationalLabelRows,
      auditLogUnscopedRows,
      announcementAudienceReferenceCheckCount: announcementAudienceReferences.length,
      announcementAudienceReferenceViolationCount: announcementAudienceReferences.reduce((total, item) => total + item.malformedAudienceRows + item.invalidAudienceTypeRows + item.allAudienceWithIdsRows + item.specificAudienceEmptyRows + item.missingUserRows + item.crossCompanyUserRows, 0),
      announcementAudienceReferenceUnresolvedCount: announcementAudienceUnresolved.length,
      centralRetainedReferenceDispositionCount: CENTRAL_RETAINED_REFERENCE_DISPOSITIONS.length,
      legacyUnscopedKycRows: centralReferenceResult.legacyUnscopedKycRows,
      directlyScoped: Object.values(classification).filter((item) => item.scope === 'direct').length,
      dependentTables: Object.values(classification).filter((item) => item.scope === 'dependent').length,
      unclassifiedTables: Object.values(classification).filter((item) => item.scope === 'unclassified').length,
      ambiguousTables: Object.values(classification).filter((item) => item.scope === 'ambiguous').length,
      crossSchemaForeignKeyCount: fkResult.rows.filter((fk) => fk.child_schema !== sourceSchema || fk.foreign_schema !== sourceSchema).length,
      crossTenantReferenceCount: crossTenantReferences.reduce((total, item) => total + item.rows, 0),
      logicalReferenceManifestEntries: OPERATIONAL_LOGICAL_REFERENCES.length + OPERATIONAL_COMPOUND_REFERENCES.length + OPERATIONAL_MULTI_HOP_REFERENCES.length + OPERATIONAL_INTERVIEW_ACTOR_REFERENCES.length + OPERATIONAL_ANNOUNCEMENT_AUDIENCE_REFERENCE_CHECKS.length + OPERATIONAL_AUDIT_RECORD_REFERENCE_TYPES.length + OPERATIONAL_AUDIT_NON_RELATIONAL_RECORD_TYPES.length,
      logicalReferenceChecks: logicalReferences.length + compoundLogicalReferences.length + multiHopLogicalReferences.length + interviewActorReferences.length + auditLogRecordReferences.length + announcementAudienceReferences.length,
      logicalReferenceUnresolvedCount: logicalReferenceUnresolved.length + centralReferenceResult.unresolved.length + auditLogRecordUnresolved.length + announcementAudienceUnresolved.length,
      logicalReferenceViolationCount: [...logicalReferences, ...compoundLogicalReferences].reduce((total, item) => total + item.missingReferenceRows + item.crossTenantReferenceRows, 0) + multiHopLogicalReferences.reduce((total, item) => total + item.missingReferenceRows + item.crossEmployeeReferenceRows, 0) + centralReferenceResult.violationCount + auditLogRecordReferences.reduce((total, item) => total + item.missingTargetRows + item.crossCompanyTargetRows, 0) + announcementAudienceReferences.reduce((total, item) => total + item.malformedAudienceRows + item.invalidAudienceTypeRows + item.allAudienceWithIdsRows + item.specificAudienceEmptyRows + item.missingUserRows + item.crossCompanyUserRows, 0) + interviewActorReferences.reduce((total, item) => total + (item.malformedCollectionRows || 0) + (item.missingInterviewerRows || 0) + (item.crossTenantInterviewerRows || 0) + (item.unassignedFeedbackRows || 0), 0) + Object.values(keyedCounts).reduce((total, item) => total + item.otherCompanyRows + item.unownedRows, 0),
      deferredLogicalReferenceCount: DEFERRED_LOGICAL_REFERENCES.length,
      destinationSchemaExists: existingSchemas.has(destinationSchema),
    };
    const blockers = [];
    if (summary.missingOperationalModelCount) blockers.push('One or more expected Operational Prisma models are absent from the source schema inventory.');
    if (summary.unlistedSourceTableCount) blockers.push('Source tables exist outside the current 91-model Operational manifest and require explicit classification.');
    if (summary.modelScopeMismatchCount) blockers.push('One or more Operational models have a runtime ownership classification that differs from the reviewed model ledger.');
    if (summary.operationalModelNotAssessedWithoutOwnershipCount) blockers.push('One or more NOT_ASSESSED Operational models also lack a proven tenant ownership path; explicitly classify them before migration.');
    if (summary.keyedOwnershipViolationCount) blockers.push('Keyed tenant records contain other-company or unscoped identifiers; resolve them before migration.');
    if (summary.operationalSchemaUnlinkedCount) blockers.push('One or more Operational models have no direct company field or declared Prisma relation and require an explicit ownership or global/dormant disposition.');
    if (summary.missingPhysicalRelationCount) blockers.push('One or more Prisma-declared Operational relations are missing from the source PostgreSQL catalog.');
    if (summary.unresolvedExpectedRelationCount) blockers.push('One or more Prisma-declared Operational relations reference tables absent from the source catalog.');
    if (summary.unvalidatedExpectedRelationCount) blockers.push('One or more Prisma-declared Operational foreign keys are present but NOT VALID.');
    if (summary.crossSchemaExpectedRelationCount) blockers.push('One or more Prisma-declared Operational relations resolve across schema boundaries.');
    if (summary.unexpectedPhysicalForeignKeyCount) blockers.push('Source PostgreSQL contains physical foreign keys not represented by the Operational Prisma relation manifest.');
    if (summary.centralPrismaRelationCount && !centralDatabaseUrl) blockers.push('Central Prisma relation declarations are listed for review only; provide the Central database connection to validate cross-database references.');
    if (summary.centralModelManifestCount && !centralDatabaseUrl) blockers.push('Central Prisma models are listed for identity-domain awareness only; provide the Central database connection to validate the Central tenant mapping.');
    if (summary.centralReferenceUnresolvedCount) blockers.push('One or more Central cross-database reference checks could not be completed; keep tenant promotion blocked.');
    if (summary.centralReferenceViolationCount) blockers.push('Central records contain missing or cross-company Operational references, or inconsistent same-tenant Central relationships.');
    if (summary.auditLogRecordReferenceViolationCount) blockers.push('Typed audit-log record references contain missing or cross-company target rows.');
    if (summary.auditLogRecordReferenceUnresolvedCount) blockers.push('Audit-log record_id values include unknown types or unresolved target tables; keep migration blocked.');
    if (summary.announcementAudienceReferenceViolationCount) blockers.push('Announcement audience JSON or recipient ownership is malformed or crosses company boundaries.');
    if (summary.announcementAudienceReferenceUnresolvedCount) blockers.push('Announcement audience ownership could not be fully inspected; keep migration blocked.');
    if (!summary.directlyScoped) blockers.push('No company_id-owned tables were discovered; tenant ownership cannot be proven.');
    if (summary.unclassifiedTables) blockers.push('Some tables have no proven tenant ownership path and require explicit classification.');
    if (summary.ambiguousTables) blockers.push('Some tables have multiple foreign-key ownership paths; explicit reviewed ownership rules are required.');
    if (summary.dependentTables) blockers.push('Dependent tables were discovered; migration copy remains disabled until cross-tenant reference validation and per-table verification are implemented.');
    if (Object.values(dependentCounts).some((item) => item.orphanRows > 0)) blockers.push('Dependent tables contain orphaned or unowned foreign-key records that cannot be assigned to a tenant safely.');
    if (Object.values(directCounts).some((item) => item.unownedRows > 0)) blockers.push('Directly scoped tables contain rows with NULL company_id; these records require manual ownership classification.');
    if (Object.values(dependentCounts).some((item) => item.nullableReferenceRows > 0)) blockers.push('Dependent tables contain nullable ownership references; rows without a complete ownership path require manual classification.');
    if (fkResult.rows.some((fk) => !fk.is_validated)) blockers.push('One or more foreign-key constraints are NOT VALID and must be validated before migration.');
    if (summary.crossSchemaForeignKeyCount) blockers.push('Foreign-key relationships cross the source schema boundary; external dependencies must be reviewed before migration.');
    if (summary.crossTenantReferenceCount) blockers.push('Tenant-owned rows reference records owned by another tenant; repair and review are required before migration.');
    if (summary.logicalReferenceUnresolvedCount) blockers.push('One or more reviewed logical-reference manifest entries could not be evaluated against the source schema.');
    if (summary.logicalReferenceViolationCount) blockers.push('Reviewed logical references contain missing parents, cross-company links or cross-employee links; repair and review are required before migration.');
    if (summary.deferredLogicalReferenceCount) blockers.push('Deferred scalar, actor, opaque, multi-hop and cross-database references remain outside the executable same-schema manifest.');
    if (summary.destinationSchemaExists) blockers.push('The destination schema already exists; automatic migration is disabled to prevent overwriting data.');

    return {
      tenantId,
      companyId,
      sourceSchema,
      destinationSchema,
      inventoryOnly: true,
      copyAllowed: false,
      summary,
      blockers,
      expectedPrismaRelations: OPERATIONAL_PRISMA_RELATIONS,
      missingPhysicalRelations,
      unresolvedExpectedRelations,
      unvalidatedExpectedRelations,
      crossSchemaExpectedRelations,
      unexpectedPhysicalForeignKeys,
      centralPrismaRelations: CENTRAL_PRISMA_RELATIONS,
      prismaRelationSnapshot: PRISMA_RELATION_SNAPSHOT,
      modelManifest: OPERATIONAL_MODEL_MANIFEST.map((model) => ({
        name: model.name,
        expectedScope: model.expectedScope,
        observedScope: classification[model.name]?.scope || 'missing',
        status: model.status,
      })),
      missingOperationalModels,
      unlistedSourceTables,
      modelScopeMismatches,
      notAssessedOperationalModels,
      schemaUnlinkedOperationalModels,
      centralModelManifest: CENTRAL_MODEL_MANIFEST,
      modelManifestSnapshot: MODEL_MANIFEST_SNAPSHOT,
      tables: tables.map((name) => ({
        name,
        scope: classification[name].scope,
        ownershipPath: classification[name].via,
        ownershipRelations: classification[name].relations,
        sourceRows: directCounts[name]?.tenantRows ?? dependentCounts[name]?.tenantRows ?? keyedCounts[name]?.tenantRows ?? globalReferenceCounts[name]?.sourceRows ?? retainedSharedCounts[name]?.retainedRows ?? null,
        unownedRows: directCounts[name]?.unownedRows ?? keyedCounts[name]?.unownedRows ?? null,
        otherCompanyRows: keyedCounts[name]?.otherCompanyRows ?? null,
        copyDisposition: classification[name].disposition || null,
        orphanRows: dependentCounts[name]?.orphanRows ?? null,
        nullableReferenceRows: dependentCounts[name]?.nullableReferenceRows ?? null,
      })),
      foreignKeyCount: fkResult.rows.length,
      crossSchemaForeignKeyCount: fkResult.rows.filter((fk) => fk.child_schema !== sourceSchema || fk.foreign_schema !== sourceSchema).length,
      crossTenantReferences,
      logicalReferences,
      compoundLogicalReferences,
      multiHopLogicalReferences,
      centralReferences: centralReferenceResult.checks,
      auditLogRecordReferences,
      auditLogRecordUnresolved,
      auditLogNonRelationalLabelRows,
      auditLogUnscopedRows,
      announcementAudienceReferences,
      announcementAudienceUnresolved,
      centralReferenceUnresolved: centralReferenceResult.unresolved,
      centralRetainedReferenceDispositions: CENTRAL_RETAINED_REFERENCE_DISPOSITIONS,
      legacyUnscopedKycRows: centralReferenceResult.legacyUnscopedKycRows,
      interviewActorReferences,
      logicalReferenceUnresolved,
      keyedOwnership: keyedCounts,
      globalReferenceCounts,
      retainedSharedCounts,
      deferredLogicalReferences: DEFERRED_LOGICAL_REFERENCES,
      foreignKeys: fkResult.rows.map((fk) => ({
        schema: fk.child_schema,
        table: fk.table_name,
        referencesSchema: fk.foreign_schema,
        referencesTable: fk.foreign_table_name,
        constraint: fk.constraint_name,
        childColumns: fk.child_columns,
        parentColumns: fk.parent_columns,
        validated: fk.is_validated,
        deferrable: fk.is_deferrable,
        matchType: fk.match_type,
      })),
      generatedAt: new Date().toISOString(),
    };
  } finally {
    await pool.end();
  }
}

module.exports = { classifyTenantTables, buildDependentInventoryQuery, buildCrossTenantReferenceQuery, buildLogicalReferenceQuery, buildCompoundLogicalReferenceQuery, buildMultiHopLogicalReferenceQuery, buildInterviewActorReferenceQueries, buildAuditLogRecordReferenceQuery, buildAnnouncementAudienceReferenceQuery, inspectCentralTenantReferences, inspectTenantMigration };
