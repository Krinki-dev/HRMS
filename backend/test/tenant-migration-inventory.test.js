'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { classifyTenantTables, buildDependentInventoryQuery, buildCrossTenantReferenceQuery, buildCompoundLogicalReferenceQuery, buildMultiHopLogicalReferenceQuery, buildInterviewActorReferenceQueries, buildAuditLogRecordReferenceQuery, buildAnnouncementAudienceReferenceQuery, inspectCentralTenantReferences, inspectTenantMigration } = require('../modules/platform/tenantMigrationInventory');
const { OPERATIONAL_MODEL_MANIFEST, CENTRAL_MODEL_MANIFEST, MODEL_MANIFEST_SNAPSHOT } = require('../modules/platform/tenantMigrationModelManifest');
const { OPERATIONAL_COMPOUND_REFERENCES } = require('../modules/platform/tenantMigrationReferenceManifest');
const { OPERATIONAL_PRISMA_RELATIONS, CENTRAL_PRISMA_RELATIONS, PRISMA_RELATION_SNAPSHOT } = require('../modules/platform/tenantMigrationSchemaReferenceManifest');

test('classifies direct company tables and descendants through foreign keys', () => {
  const result = classifyTenantTables({
    tables: ['companies', 'employees', 'attendance', 'leave_types', 'leave_applications', 'lookup_values'],
    columns: [
      { table_name: 'companies', column_name: 'id' },
      { table_name: 'employees', column_name: 'company_id' },
      { table_name: 'attendance', column_name: 'employee_id' },
      { table_name: 'leave_types', column_name: 'company_id' },
      { table_name: 'leave_applications', column_name: 'company_id' },
      { table_name: 'lookup_values', column_name: 'id' },
    ],
    foreignKeys: [
      { table_name: 'attendance', foreign_table_name: 'employees', constraint_name: 'attendance_employee_fk', child_columns: ['employee_id'], parent_columns: ['id'] },
      { table_name: 'leave_applications', foreign_table_name: 'employees', constraint_name: 'leave_employee_fk', child_columns: ['company_id', 'employee_id'], parent_columns: ['company_id', 'id'] },
      { table_name: 'leave_applications', foreign_table_name: 'leave_types', constraint_name: 'leave_type_fk', child_columns: ['company_id', 'leave_type_id'], parent_columns: ['company_id', 'id'] },
    ],
  });
  assert.equal(result.companies.scope, 'direct');
  assert.equal(result.employees.scope, 'direct');
  assert.equal(result.attendance.scope, 'dependent');
  assert.deepEqual(result.attendance.via, ['employees']);
  assert.equal(result.leave_applications.scope, 'direct');
  assert.equal(result.lookup_values.scope, 'unclassified');
});

test('does not classify a table as tenant-owned without an FK path', () => {
  const result = classifyTenantTables({
    tables: ['employees', 'orphan_records'],
    columns: [{ table_name: 'employees', column_name: 'company_id' }],
    foreignKeys: [],
  });
  assert.equal(result.orphan_records.scope, 'unclassified');
});

test('uses the shortest discoverable ownership path for dependent tables', () => {
  const result = classifyTenantTables({
    tables: ['employees', 'employee_documents', 'document_events'],
    columns: [{ table_name: 'employees', column_name: 'company_id' }],
    foreignKeys: [
      { table_name: 'employee_documents', foreign_table_name: 'employees', constraint_name: 'documents_employee_fk', child_columns: ['employee_id'], parent_columns: ['id'] },
      { table_name: 'document_events', foreign_table_name: 'employee_documents', constraint_name: 'events_document_fk', child_columns: ['document_id'], parent_columns: ['id'] },
    ],
  });
  assert.deepEqual(result.document_events.via, ['employee_documents', 'employees']);
});


test('preserves composite FK column order and rejects ambiguous or cyclic ownership paths', () => {
  const composite = classifyTenantTables({
    tables: ['companies', 'employees', 'payroll_rows'],
    columns: [
      { table_name: 'companies', column_name: 'id' },
      { table_name: 'employees', column_name: 'company_id' },
    ],
    foreignKeys: [{
      table_name: 'payroll_rows',
      foreign_table_name: 'employees',
      constraint_name: 'payroll_employee_company_fk',
      child_columns: ['employee_id', 'company_ref'],
      parent_columns: ['id', 'company_id'],
    }],
  });
  assert.equal(composite.payroll_rows.scope, 'dependent');
  assert.deepEqual(composite.payroll_rows.relations[0].childColumns, ['employee_id', 'company_ref']);
  assert.deepEqual(composite.payroll_rows.relations[0].parentColumns, ['id', 'company_id']);

  const ambiguous = classifyTenantTables({
    tables: ['companies', 'employees', 'departments', 'staff_assignments'],
    columns: [
      { table_name: 'companies', column_name: 'id' },
      { table_name: 'employees', column_name: 'company_id' },
      { table_name: 'departments', column_name: 'company_id' },
    ],
    foreignKeys: [
      { table_name: 'staff_assignments', foreign_table_name: 'employees', child_columns: ['employee_id'], parent_columns: ['id'] },
      { table_name: 'staff_assignments', foreign_table_name: 'departments', child_columns: ['department_id'], parent_columns: ['id'] },
    ],
  });
  assert.equal(ambiguous.staff_assignments.scope, 'ambiguous');

  const cycle = classifyTenantTables({
    tables: ['companies', 'cyclic_a', 'cyclic_b'],
    columns: [{ table_name: 'companies', column_name: 'id' }],
    foreignKeys: [
      { table_name: 'cyclic_a', foreign_table_name: 'cyclic_b', child_columns: ['b_id'], parent_columns: ['id'] },
      { table_name: 'cyclic_b', foreign_table_name: 'cyclic_a', child_columns: ['a_id'], parent_columns: ['id'] },
    ],
  });
  assert.equal(cycle.cyclic_a.scope, 'unclassified');
  assert.equal(cycle.cyclic_b.scope, 'unclassified');
});

test('builds parameterized composite-key joins and cross-tenant reference checks', () => {
  const dependentQuery = buildDependentInventoryQuery({
    sourceSchema: 'public',
    table: 'payroll_rows',
    rootTable: 'employees',
    relations: [{
      fromTable: 'payroll_rows',
      toTable: 'employees',
      childColumns: ['employee_id', 'company_ref'],
      parentColumns: ['id', 'company_id'],
      validated: true,
    }],
  });
  assert.match(dependentQuery.sql, /t0\."employee_id" = t1\."id"/);
  assert.match(dependentQuery.sql, /t0\."company_ref" = t1\."company_id"/);
  assert.match(dependentQuery.sql, /t1\."company_id" = \$1/);
  assert.throws(() => buildDependentInventoryQuery({
    sourceSchema: 'public',
    table: 'payroll_rows',
    rootTable: 'employees',
    relations: [{ toTable: 'employees', childColumns: ['employee_id'], parentColumns: ['id'], validated: false }],
  }), /Unvalidated foreign keys/);

  const crossTenantQuery = buildCrossTenantReferenceQuery({
    sourceSchema: 'public',
    foreignKey: {
      table_name: 'employee_notes',
      foreign_table_name: 'employees',
      child_columns: ['employee_id'],
      parent_columns: ['id'],
    },
  });
  assert.match(crossTenantQuery.sql, /child\."company_id" = \$1/);
  assert.match(crossTenantQuery.sql, /parent\."company_id" <> \$1/);
});

test('builds a read-only inventory using the verified operational company UUID', async () => {
  const calls = [];
  const pool = {
    async query(sql, params) {
      calls.push({ sql, params });
      if (sql.includes('information_schema.schemata')) {
        return { rows: [{ schema_name: 'public' }] };
      }
      if (sql.includes('information_schema.tables')) {
        return { rows: ['companies', 'employees', 'attendance', 'lookup_values', 'employee_notes'].map((table_name) => ({ table_name })) };
      }
      if (sql.includes('information_schema.columns')) {
        return { rows: [
          { table_name: 'companies', column_name: 'id', data_type: 'uuid' },
          { table_name: 'companies', column_name: 'gstin', data_type: 'text' },
          { table_name: 'companies', column_name: 'pan', data_type: 'text' },
          { table_name: 'employees', column_name: 'company_id', data_type: 'uuid' },
          { table_name: 'attendance', column_name: 'employee_id', data_type: 'uuid', is_nullable: 'NO' },
          { table_name: 'lookup_values', column_name: 'id', data_type: 'uuid' },
          { table_name: 'employee_notes', column_name: 'company_id', data_type: 'uuid', is_nullable: 'NO' },
          { table_name: 'employee_notes', column_name: 'employee_id', data_type: 'uuid', is_nullable: 'NO' },
        ] };
      }
      if (sql.includes('tenant_owned_rows')) return { rows: [{ tenant_owned_rows: '2', orphan_rows: '1', nullable_reference_rows: '1' }] };
      if (sql.includes('cross_tenant_rows')) return { rows: [{ cross_tenant_rows: '1' }] };
      if (sql.includes('pg_constraint')) {
        return { rows: [
          { child_schema: 'public', table_name: 'attendance', foreign_schema: 'public', foreign_table_name: 'employees', constraint_name: 'attendance_employee_id_fkey', child_columns: ['employee_id'], parent_columns: ['id'], is_validated: true, is_deferrable: false, match_type: 's' },
          { child_schema: 'public', table_name: 'audit_outbox', foreign_schema: 'shared', foreign_table_name: 'global_codes', constraint_name: 'audit_global_code_fk', child_columns: ['code_id'], parent_columns: ['id'], is_validated: false, is_deferrable: false, match_type: 's' },
          { child_schema: 'public', table_name: 'employee_notes', foreign_schema: 'public', foreign_table_name: 'employees', constraint_name: 'notes_employee_fk', child_columns: ['employee_id'], parent_columns: ['id'], is_validated: true, is_deferrable: false, match_type: 's' },
        ] };
      }
      if (sql.includes('FROM "public".companies') && sql.includes('WHERE ($1::text IS NULL')) {
        assert.deepEqual(params, ['29ABCDE1234F1Z5', 'ABCDE1234F']);
        return { rows: [{ id: '11111111-1111-4111-8111-111111111111' }] };
      }
      if (sql.includes('FROM "public".companies WHERE id = $1')) return { rows: [{ count: '1' }] };
      if (sql.includes('FROM "public"."employee_notes"')) return { rows: [{ count: '4', unowned_rows: '1' }] };
      if (sql.includes('FROM "public"."employees"')) {
        assert.deepEqual(params, ['11111111-1111-4111-8111-111111111111']);
        return { rows: [{ count: '3' }] };
      }
      throw new Error('Unexpected SQL in inventory test: ' + sql);
    },
    async end() {},
  };

  const result = await inspectTenantMigration({
    databaseUrl: 'postgresql://user:pass@localhost:5432/hrms?schema=public',
    tenantId: '22222222-2222-4222-8222-222222222222',
    gstin: '29ABCDE1234F1Z5',
    pan: 'ABCDE1234F',
    sourceSchema: 'public',
    destinationSchema: 'tenant_22222222222242228222222222222222',
    poolFactory: () => pool,
  });

  assert.equal(result.copyAllowed, false);
  assert.equal(result.inventoryOnly, true);
  assert.equal(result.summary.destinationSchemaExists, false);
  assert.equal(result.summary.ambiguousTables, 0);
  assert.equal(result.summary.crossSchemaForeignKeyCount, 1);
  assert.equal(result.summary.crossTenantReferenceCount, 1);
  assert.equal(result.tables.find((row) => row.name === 'companies').sourceRows, 1);
  assert.equal(result.tables.find((row) => row.name === 'employees').sourceRows, 3);
  assert.equal(result.tables.find((row) => row.name === 'attendance').scope, 'dependent');
  assert.equal(result.tables.find((row) => row.name === 'attendance').sourceRows, 2);
  assert.equal(result.tables.find((row) => row.name === 'attendance').orphanRows, 1);
  assert.equal(result.tables.find((row) => row.name === 'attendance').nullableReferenceRows, 1);
  assert.equal(result.tables.find((row) => row.name === 'employee_notes').unownedRows, 1);
  assert.equal(result.tables.find((row) => row.name === 'lookup_values').scope, 'unclassified');
  assert.equal(result.copyAllowed, false);
  assert.ok(result.blockers.some((item) => item.includes('Dependent tables')));
  assert.ok(result.blockers.some((item) => item.includes('no proven tenant ownership path')));
  assert.ok(result.blockers.some((item) => item.includes('NOT VALID')));
  assert.ok(result.blockers.some((item) => item.includes('cross the source schema boundary')));
  assert.ok(result.blockers.some((item) => item.includes('reference records owned by another tenant')));
  assert.ok(result.blockers.some((item) => item.includes('orphaned or unowned foreign-key records')));
  assert.ok(result.blockers.some((item) => item.includes('nullable ownership references')));
  assert.ok(result.blockers.some((item) => item.includes('NULL company_id')));
  assert.equal(result.tables.find((row) => row.name === 'employee_notes').sourceRows, 4);
  assert.deepEqual(result.crossTenantReferences, [{ table: 'employee_notes', referencesTable: 'employees', constraint: 'notes_employee_fk', rows: 1 }]);
  assert.equal(result.foreignKeys.length, 3);
  assert.deepEqual(result.foreignKeys[0], {
    schema: 'public',
    table: 'attendance',
    referencesSchema: 'public',
    referencesTable: 'employees',
    constraint: 'attendance_employee_id_fkey',
    childColumns: ['employee_id'],
    parentColumns: ['id'],
    validated: true,
    deferrable: false,
    matchType: 's',
  });
  assert.ok(calls.some((call) => call.params?.[0] === '11111111-1111-4111-8111-111111111111'));
  assert.ok(calls.every((call) => /^\s*SELECT/i.test(call.sql)), 'tenant data inventory must remain SELECT-only');
});

test('uses explicit compound-manifest anchors for scalar child-table ownership', () => {
  const result = classifyTenantTables({
    tables: [
      'employees', 'leave_types', 'users', 'payroll_runs', 'salary_structures', 'employee_salaries',
      'leave_balances', 'leave_applications', 'regularization_requests', 'leave_encashments', 'compoff_records',
      'tds_declarations', 'temp_auth_tokens', 'payroll_bonuses',
    ],
    columns: [
      { table_name: 'employees', column_name: 'company_id' },
      { table_name: 'leave_types', column_name: 'company_id' },
      { table_name: 'leave_balances', column_name: 'company_id' },
      { table_name: 'leave_applications', column_name: 'company_id' },
      { table_name: 'users', column_name: 'company_id' },
      { table_name: 'payroll_runs', column_name: 'company_id' },
      { table_name: 'salary_structures', column_name: 'company_id' },
      { table_name: 'employee_salaries', column_name: 'company_id' },
      { table_name: 'regularization_requests', column_name: 'company_id' },
      { table_name: 'leave_encashments', column_name: 'company_id' },
      { table_name: 'payroll_bonuses', column_name: 'company_id' },
      { table_name: 'tds_declarations', column_name: 'company_id' },
    ],
    foreignKeys: [
      { table_name: 'leave_balances', foreign_table_name: 'employees', child_columns: ['company_id', 'employee_id'], parent_columns: ['company_id', 'id'] },
      { table_name: 'leave_balances', foreign_table_name: 'leave_types', child_columns: ['company_id', 'leave_type_id'], parent_columns: ['company_id', 'id'] },
      { table_name: 'leave_applications', foreign_table_name: 'employees', child_columns: ['company_id', 'employee_id'], parent_columns: ['company_id', 'id'] },
      { table_name: 'leave_applications', foreign_table_name: 'leave_types', child_columns: ['company_id', 'leave_type_id'], parent_columns: ['company_id', 'id'] },
      { table_name: 'payroll_bonuses', foreign_table_name: 'employees', child_columns: ['company_id', 'employee_id'], parent_columns: ['company_id', 'id'] },
      { table_name: 'payroll_bonuses', foreign_table_name: 'payroll_runs', child_columns: ['company_id', 'payroll_run_id'], parent_columns: ['company_id', 'id'] },
      { table_name: 'tds_declarations', foreign_table_name: 'employees', child_columns: ['company_id', 'employee_id'], parent_columns: ['company_id', 'id'] },
      { table_name: 'employee_salaries', foreign_table_name: 'employees', child_columns: ['company_id', 'employee_id'], parent_columns: ['company_id', 'id'] },
      { table_name: 'employee_salaries', foreign_table_name: 'salary_structures', child_columns: ['company_id', 'salary_structure_id'], parent_columns: ['company_id', 'id'] },
    ],
  });

  assert.equal(result.leave_balances.scope, 'direct');
  assert.equal(result.leave_applications.scope, 'direct');
  assert.equal(result.regularization_requests.scope, 'direct');
  assert.equal(result.leave_encashments.scope, 'direct');
  assert.equal(result.compoff_records.scope, 'dependent');
  assert.deepEqual(result.compoff_records.via, ['employees']);
  assert.equal(result.tds_declarations.scope, 'direct');
  assert.equal(result.employee_salaries.scope, 'direct');
  assert.equal(result.temp_auth_tokens.scope, 'dependent');
  assert.deepEqual(result.temp_auth_tokens.via, ['users']);
  assert.equal(result.payroll_bonuses.scope, 'direct');
});

test('classifies explicit OTP company ownership, global reference and retained shared tables', () => {
  const result = classifyTenantTables({
    tables: ['otp_store', 'pt_slabs', 'lwf_rules', 'portal_urls', 'system_logs', 'sync_conflict_logs'],
    columns: [
      { table_name: 'otp_store', column_name: 'identifier' },
      { table_name: 'otp_store', column_name: 'company_id' },
      { table_name: 'pt_slabs', column_name: 'state' },
      { table_name: 'lwf_rules', column_name: 'state' },
      { table_name: 'portal_urls', column_name: 'portal' },
      { table_name: 'system_logs', column_name: 'event_type' },
      { table_name: 'sync_conflict_logs', column_name: 'record_id' },
    ],
    foreignKeys: [],
  });
  assert.equal(result.otp_store.scope, 'direct');
  assert.equal(result.pt_slabs.scope, 'global_reference');
  assert.equal(result.pt_slabs.disposition.copyMode, 'seed_all_rows');
  assert.equal(result.lwf_rules.scope, 'global_reference');
  assert.equal(result.portal_urls.scope, 'global_reference');
  assert.equal(result.system_logs.scope, 'retained_shared');
  assert.equal(result.sync_conflict_logs.scope, 'retained_shared');
});

test('91-model ownership matrix and executable Operational manifest contain the same model set', () => {
  const matrixPath = path.resolve(__dirname, '../../HRMS_Blueprint/cycles/CYCLE-01-87-MODEL-VERIFICATION-MATRIX.md');
  const matrix = fs.readFileSync(matrixPath, 'utf8');
  const matrixModels = [...matrix.matchAll(/^\| \x60([^\x60]+)\x60 \|/gm)].map((match) => match[1]).sort();
  const manifestModels = OPERATIONAL_MODEL_MANIFEST.map((model) => model.name).sort();
  assert.equal(matrixModels.length, 91);
  assert.deepEqual(matrixModels, manifestModels);
});

test('Operational and Central inventory manifests include current schema models and relation snapshots', () => {
  assert.equal(OPERATIONAL_MODEL_MANIFEST.length, 91);
  assert.equal(CENTRAL_MODEL_MANIFEST.length, 23);
  assert.equal(MODEL_MANIFEST_SNAPSHOT.operationalModelCount, OPERATIONAL_MODEL_MANIFEST.length);
  assert.equal(MODEL_MANIFEST_SNAPSHOT.centralModelCount, CENTRAL_MODEL_MANIFEST.length);
  assert.equal(OPERATIONAL_PRISMA_RELATIONS.length, PRISMA_RELATION_SNAPSHOT.operationalRelationCount);
  assert.ok(OPERATIONAL_PRISMA_RELATIONS.some((relation) => relation.table === 'shift_swap_requests' && relation.field === 'company'), 'shift swap company_id must have an explicit Prisma relation');
  for (const expected of [
    ['regularization_requests', 'employee'],
    ['leave_encashments', 'employee'],
    ['leave_encashments', 'leave_type'],
    ['leave_encashments', 'payslip'],
    ['payslips', 'payroll_run'],
    ['payslips', 'employee'],
    ['payroll_bonuses', 'payroll_run'],
    ['payroll_bonuses', 'employee'],
    ['tds_declarations', 'employee'],
    ['fnf_settlements', 'employee'],
    ['fnf_settlements', 'exit'],
    ['fnf_settlements', 'payslip'],
    ['expense_claims', 'employee'],
    ['expense_claims', 'payslip'],
    ['employee_salaries', 'employee'],
    ['employee_salaries', 'salary_structure'],
    ['leave_balances', 'employee'],
    ['leave_balances', 'leave_type'],
    ['leave_applications', 'employee'],
    ['leave_applications', 'leave_type'],
    ['leave_applications', 'policy_version'],
    ['otp_store', 'company'],
  ]) assert.ok(OPERATIONAL_PRISMA_RELATIONS.some((relation) => relation.table === expected[0] && relation.field === expected[1]), expected.join('.') + ' must have an explicit Prisma relation');
  assert.equal(CENTRAL_PRISMA_RELATIONS.length, PRISMA_RELATION_SNAPSHOT.centralRelationCount);
  for (const name of ['backup_retention_holds', 'backup_retention_archive_evidence']) {
    assert.ok(CENTRAL_PRISMA_RELATIONS.some((relation) => relation.table === name && relation.field === 'tenant'), name + ' must bind to Central tenant identity');
  }
  for (const name of ['shift_swap_requests', 'employee_shift_overrides', 'leave_policy_versions']) {
    assert.ok(OPERATIONAL_MODEL_MANIFEST.some((model) => model.name === name), name + ' must be inventoried');
  }
  for (const name of ['backup_retention_holds', 'backup_retention_archive_evidence', 'tenant_migration_job_state']) {
    assert.ok(CENTRAL_MODEL_MANIFEST.some((model) => model.name === name), name + ' must be inventoried');
  }
});

test('direct company-scoped compound references inspect every child row, including all-foreign parents', () => {
  const query = buildCompoundLogicalReferenceQuery({
    sourceSchema: 'tenant_source',
    reference: {
      table: 'shift_swap_requests',
      scopeColumn: 'company_id',
      scopeAlias: 'requesterEmployee',
      parents: [
        { alias: 'requesterEmployee', table: 'employees', childColumns: ['requester_employee_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
        { alias: 'targetEmployee', table: 'employees', childColumns: ['target_employee_id'], parentColumns: ['id'], companyColumn: 'company_id', nullable: false },
      ],
    },
  });
  assert.match(query.sql, /WHERE child\."company_id" = \$1/);
  assert.match(query.sql, /cross_0/);
  assert.match(query.sql, /cross_1/);
});

test('GAP-0073 shift swap and override references are same-company compound checks', () => {
  const swap = OPERATIONAL_COMPOUND_REFERENCES.find((item) => item.table === 'shift_swap_requests');
  const override = OPERATIONAL_COMPOUND_REFERENCES.find((item) => item.table === 'employee_shift_overrides');
  assert.equal(swap.parents.length, 4);
  assert.equal(override.parents.length, 3);
  for (const reference of [swap, override]) {
    assert.ok(reference.parents.every((parent) => parent.companyColumn === 'company_id' && parent.nullable === false));
  }
});

test('all 91 Operational models have a deterministic explicit ownership disposition', () => {
  const tables = OPERATIONAL_MODEL_MANIFEST.map((model) => model.name);
  const columns = OPERATIONAL_MODEL_MANIFEST
    .filter((model) => model.expectedScope === 'direct' || model.expectedScope === 'root')
    .map((model) => ({ table_name: model.name, column_name: 'company_id' }));
  columns.push({ table_name: 'companies', column_name: 'id' });
  const foreignKeys = OPERATIONAL_PRISMA_RELATIONS.map((relation) => ({
    table_name: relation.table,
    foreign_table_name: relation.foreignTable,
    constraint_name: `${relation.table}_${relation.field}_manifest`,
    child_columns: relation.childColumns,
    parent_columns: relation.parentColumns,
    is_validated: true,
  }));
  const result = classifyTenantTables({ tables, columns, foreignKeys });
  const mismatches = OPERATIONAL_MODEL_MANIFEST
    .filter((model) => {
      const expected = model.expectedScope === 'root' ? 'direct' : model.expectedScope;
      return result[model.name]?.scope !== expected;
    })
    .map((model) => ({
      table: model.name,
      expected: model.expectedScope,
      actual: result[model.name]?.scope,
    }));
  assert.deepEqual(mismatches, []);
  assert.equal(Object.keys(result).length, 91);
});

test('builds employee-mediated reference checks with missing and cross-employee detection', () => {
  const query = buildMultiHopLogicalReferenceQuery({
    sourceSchema: 'tenant_source',
    reference: {
      table: 'attendance', employeeColumn: 'employee_id', referenceColumn: 'leave_application_id',
      parentTable: 'leave_applications', parentKey: 'id', parentEmployeeColumn: 'employee_id', nullable: true,
    },
  });
  assert.match(query.sql, /owner\.company_id = \$1/);
  assert.match(query.sql, /parent\.\"employee_id\" IS DISTINCT FROM child\.\"employee_id\"/);
  assert.match(query.sql, /missing_reference_rows/);
  assert.match(query.sql, /nullable_reference_rows/);
  assert.throws(() => buildMultiHopLogicalReferenceQuery({
    sourceSchema: 'tenant_source',
    reference: { table: 'attendance;DROP TABLE employees', employeeColumn: 'employee_id', referenceColumn: 'leave_application_id',
      parentTable: 'leave_applications', parentKey: 'id', parentEmployeeColumn: 'employee_id' },
  }), /invalid SQL identifier/);
});


test('builds safe JSON interviewer ownership and assignment checks', () => {
  const queries = buildInterviewActorReferenceQueries({ sourceSchema: 'tenant_source' });
  assert.match(queries.collectionSql, /pg_input_is_valid/);
  assert.match(queries.collectionSql, /jsonb_array_elements_text/);
  assert.match(queries.collectionSql, /cross_tenant_interviewer_rows/);
  assert.match(queries.feedbackSql, /unassigned_feedback_rows/);
  assert.match(queries.feedbackSql, /scoped_feedback\.parsed_ids \? scoped_feedback\.interviewer_id/);
  assert.throws(() => buildInterviewActorReferenceQueries({ sourceSchema: 'tenant_source;DROP' }), /invalid/);
});


test('Central migration inventory fails closed when no Central connection is supplied', async () => {
  const result = await inspectCentralTenantReferences({
    tenantId: '11111111-1111-4111-8111-111111111111',
    companyId: '22222222-2222-4222-8222-222222222222',
    operationalPool: { query: async () => { throw new Error('must not query Operational DB'); } },
    sourceSchema: 'tenant_source',
  });
  assert.equal(result.checks.length, 0);
  assert.equal(result.unresolved.length, 1);
  await assert.rejects(() => inspectCentralTenantReferences({
    centralDatabaseUrl: 'https://example.invalid/db',
    tenantId: '11111111-1111-4111-8111-111111111111',
    companyId: '22222222-2222-4222-8222-222222222222',
    operationalPool: { query: async () => [] },
    sourceSchema: 'tenant_source',
  }), /PostgreSQL only/);
});


test('builds typed audit-log target checks without treating date/year labels as entity IDs', () => {
  const query = buildAuditLogRecordReferenceQuery({
    sourceSchema: 'tenant_source',
    reference: { recordType: 'employee_document', table: 'employee_documents', employeeJoin: true },
  });
  assert.match(query.sql, /target\.id::text = log\.record_id/);
  assert.match(query.sql, /owner\.company_id IS DISTINCT FROM \$1/);
  assert.match(query.sql, /log\.record_type = \$2/);
  assert.throws(() => buildAuditLogRecordReferenceQuery({
    sourceSchema: 'tenant_source',
    reference: { recordType: 'employee_document', table: 'employee_documents;DROP', employeeJoin: true },
  }), /invalid SQL identifier/);
});


test('builds safe announcement audience JSON and same-company recipient checks', () => {
  const query = buildAnnouncementAudienceReferenceQuery({ sourceSchema: 'tenant_source' });
  assert.match(query.sql, /pg_input_is_valid/);
  assert.match(query.sql, /jsonb_array_elements_text/);
  assert.match(query.sql, /cross_company_user_rows/);
  assert.match(query.sql, /specific_audience_empty_rows/);
  assert.throws(() => buildAnnouncementAudienceReferenceQuery({
    sourceSchema: 'tenant_source;DROP',
  }), /invalid SQL identifier/);
});
