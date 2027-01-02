'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const schema = fs.readFileSync(path.join(root, 'prisma/schema.prisma'), 'utf8');
const inventory = JSON.parse(fs.readFileSync(path.join(root, 'db-migrations/operational/tenant-ownership-inventory.json'), 'utf8'));
const identityMigration = fs.readFileSync(path.join(root, 'db-migrations/operational/20270101120000_protected_runtime_role_identity.sql'), 'utf8');
const organizationMigration = fs.readFileSync(path.join(root, 'db-migrations/operational/20270101130000_company_organization_reference_integrity.sql'), 'utf8');
const migrationManifest = JSON.parse(fs.readFileSync(path.join(root, 'db-migrations/operational/manifest.json'), 'utf8'));

function parseModelBlocks(source) {
  const declarations = [...source.matchAll(/^model\s+(\w+)\s*\{/gm)];
  return new Map(declarations.map((match, index) => {
    const end = declarations[index + 1]?.index ?? source.length;
    return [match[1], source.slice(match.index, end).split('\n}')[0]];
  }));
}

function parseRelations(source) {
  const models = parseModelBlocks(source);
  const edges = [];
  for (const [child, block] of models) {
    const relation = /^\s*(\w+)\s+(\w+)\??\s+@relation\(([^)]*)\)/gm;
    let match;
    while ((match = relation.exec(block))) {
      const args = match[3];
      const childFields = args.match(/fields:\s*\[([^\]]+)\]/);
      const parentFields = args.match(/references:\s*\[([^\]]+)\]/);
      if (!childFields || !parentFields) continue;
      const childColumns = childFields[1].split(',').map((field) => field.trim());
      const parentColumns = parentFields[1].split(',').map((field) => field.trim());
      const childHasCompany = /^\s*company_id\s+String/m.test(block);
      const parentHasCompany = /^\s*company_id\s+String/m.test(models.get(match[2]) || '');
      edges.push({
        child,
        relation: match[1],
        parent: match[2],
        child_fields: childColumns,
        parent_fields: parentColumns,
        on_delete: args.match(/onDelete:\s*(\w+)/)?.[1] || 'DEFAULT',
        on_update: args.match(/onUpdate:\s*(\w+)/)?.[1] || 'DEFAULT',
        constraint_name: args.match(/map:\s*"([^"]+)"/)?.[1] || null,
        child_has_company_id: childHasCompany,
        parent_has_company_id: parentHasCompany,
        company_id_in_fk: childColumns.includes('company_id') && parentColumns.includes('company_id'),
        classification: childHasCompany && parentHasCompany && !childColumns.includes('company_id')
          ? 'DIRECT_TO_DIRECT_REQUIRES_COMPANY_CONSISTENCY_REVIEW'
          : !childHasCompany ? 'INHERITED_PARENT_PREDICATE_REQUIRED' : 'REVIEW',
      });
    }
  }
  return edges;
}

function parseScalarReferenceCandidates(source) {
  const candidates = [];
  for (const [model, block] of parseModelBlocks(source)) {
    const relationFields = new Set();
    for (const match of block.matchAll(/@relation\(([^)]*)\)/g)) {
      const fields = match[1].match(/fields:\s*\[([^\]]+)\]/);
      if (fields) fields[1].split(',').map((field) => field.trim()).forEach((field) => relationFields.add(field));
    }
    const fields = block.split('\n').map((line) => line.trim()).map((line) => {
      const match = line.match(/^(\w+)\s+(String\??)(?:\s|$)/);
      return match ? { name: match[1], type: match[2] } : null;
    }).filter((field) => field && field.name !== 'id' && field.name !== 'company_id'
      && /(?:_id|_ids|_by)$/.test(field.name) && !relationFields.has(field.name));
    if (fields.length) candidates.push({ model, fields, status: 'UNVERIFIED_NEEDS_WRITER_AND_DOMAIN_TRACE' });
  }
  return candidates;
}

test('GAP-0002 relation inventory exactly matches every declared Operational Prisma FK edge', () => {
  const actual = parseRelations(schema).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  const recorded = [...inventory.prisma_relation_inventory.relations]
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  assert.equal(inventory.prisma_relation_inventory.source_schema_blob_sha, inventory.source.git_blob_sha);
  assert.equal(inventory.inherited_parent_integrity.source_schema_blob_sha, inventory.source.git_blob_sha);
  assert.deepEqual(recorded, actual);
  assert.equal(inventory.prisma_relation_inventory.relation_count, actual.length);
  assert.equal(actual.length, 91);
});

test('all scalar identifier-like fields without Prisma FKs remain inventoried and gated', () => {
  const actual = parseScalarReferenceCandidates(schema).sort((a, b) => a.model.localeCompare(b.model));
  const recorded = [...inventory.scalar_reference_candidates.models].sort((a, b) => a.model.localeCompare(b.model));
  assert.equal(inventory.scalar_reference_candidates.source_schema_blob_sha, inventory.source.git_blob_sha);
  assert.deepEqual(recorded, actual);
  assert.equal(inventory.scalar_reference_candidates.model_count, actual.length);
  assert.equal(inventory.scalar_reference_candidates.field_count, actual.reduce((count, item) => count + item.fields.length, 0));
  assert.equal(inventory.scalar_reference_candidates.field_count, 69);
});

test('every inherited model has a complete recorded path to a direct company-scoped ancestor', () => {
  const models = inventory.inherited_parent_integrity.models;
  assert.equal(models.length, 30);
  assert.deepEqual(models.map((item) => item.model).sort(), [...inventory.inherited_company_scoped].sort());
  for (const item of models) {
    assert.ok(item.ownership_path.length >= 2, item.model + ' must have a parent ownership path');
    assert.equal(item.ownership_path[0].model, item.model);
    const terminal = item.ownership_path[item.ownership_path.length - 1];
    assert.ok(inventory.direct_company_scoped.includes(terminal.model), item.model + ' must terminate at a direct company-scoped ancestor');
    for (const edge of item.ownership_path.slice(0, -1)) {
      assert.ok(inventory.prisma_relation_inventory.relations.some((relation) =>
        relation.child === edge.model
        && relation.parent === edge.parent
        && relation.relation === edge.relation
        && JSON.stringify(relation.child_fields) === JSON.stringify(edge.child_fields)
        && JSON.stringify(relation.parent_fields) === JSON.stringify(edge.parent_fields)
      ), item.model + ' contains a path edge not present in the complete relation inventory');
    }
  }
});

test('logical-parent tables remain explicitly gated without Prisma relation or catalog proof', () => {
  assert.equal(inventory.logical_parent_integrity.status, 'UNVERIFIED__NO_PRISMA_RELATION');
  assert.deepEqual(
    inventory.logical_parent_integrity.models.map((item) => item.model).sort(),
    ['compoff_records', 'temp_auth_tokens'],
  );
  for (const item of inventory.logical_parent_integrity.models) {
    assert.equal(item.prisma_relation, false);
    assert.equal(item.postgres_fk_status, 'UNVERIFIED');
    assert.match(item.predicate_contract, /current runtime company/i);
  }
});

test('company-qualified organization relations are represented in Prisma and the release manifest', () => {
  const expected = [
    ['departments', 'parent', 'departments_parent_company_fk'],
    ['employees', 'branch', 'employees_company_branch_fk'],
    ['employees', 'department', 'employees_company_department_fk'],
    ['employees', 'designation', 'employees_company_designation_fk'],
    ['employees', 'manager', 'employees_company_manager_fk'],
    ['users', 'employee', 'users_company_employee_fk'],
    ['employee_onboarding_draft', 'employee', 'employee_onboarding_draft_company_employee_fk'],
  ];
  for (const [child, relation, constraint] of expected) {
    const edge = inventory.prisma_relation_inventory.relations.find((item) => item.child === child && item.relation === relation);
    assert.ok(edge, child + '.' + relation + ' must be inventoried');
    assert.equal(edge.constraint_name, constraint);
    assert.equal(edge.company_id_in_fk, true);
  }
  const migrationName = '20270101130000_company_organization_reference_integrity.sql';
  assert.ok(migrationManifest.migrations.some((item) => item.name === migrationName && item.file === migrationName));
  for (const constraint of expected.map((item) => item[2])) assert.match(organizationMigration, new RegExp(constraint));
  assert.match(organizationMigration, /missing or cross-company/);
});

test('global role exception remains an explicit review item rather than an unsafe composite FK', () => {
  assert.ok(inventory.direct_company_fk_review.remaining.some((item) => item.relation === 'users.role'));
  assert.match(inventory.direct_company_fk_review.remaining.find((item) => item.relation === 'users.role').reason, /global system roles/);
});

test('Batch 247 scalar source traces preserve unresolved candidates and non-relational identifier classes', () => {
  const trace = inventory.scalar_reference_trace_batch_247;
  assert.equal(trace.policy_generation_allowed, false);
  assert.equal(trace.status, 'ALL_69_SCALAR_CANDIDATES_CLASSIFIED__SOURCE_ONLY__POSTGRES_CATALOG_UNVERIFIED');
  assert.equal(trace.traced_group_count, 51);
  assert.equal(trace.traced.length, 51);
  const fields = trace.traced.flatMap((item) => item.fields);
  for (const field of [
    'departments.head_id',
    'employees.central_kyc_id',
    'interviews.interviewer_ids',
    'interview_feedback.interviewer_id',
    'announcements.audience_ids',
    'surveys.audience_ids',
    'audit_logs.record_id',
    'temp_auth_tokens.user_id',
    'compoff_records.employee_id',
  ]) assert.ok(fields.includes(field), field + ' must have an explicit source-trace disposition');
  assert.match(trace.remaining_rule, /remain UNVERIFIED/);
  assert.equal(inventory.policy_generation_allowed, false);
});

test('payslip direct-reference review is reconciled without flattening composite keys', () => {
  const resolved = inventory.direct_company_fk_review.resolved_source_review;
  for (const relation of [
    'leave_encashments.payslip',
    'fnf_settlements.payslip',
    'expense_claims.payslip',
    'payroll_publication_deliveries.payslip',
  ]) assert.ok(resolved.some((item) => item.relation === relation), relation + ' must be source-reconciled');
  assert.equal(inventory.direct_company_fk_review.remaining.length, 1);
  assert.equal(inventory.direct_company_fk_review.remaining[0].relation, 'users.role');
  const models = parseModelBlocks(schema);
  assert.match(models.get('leave_encashments'), /@relation\(fields:\s*\[payslip_id,\s*employee_id\],\s*references:\s*\[id,\s*employee_id\]/);
  assert.match(models.get('fnf_settlements'), /@relation\(fields:\s*\[payslip_id,\s*employee_id\],\s*references:\s*\[id,\s*employee_id\]/);
  assert.match(models.get('expense_claims'), /@relation\(fields:\s*\[payslip_id,\s*employee_id\],\s*references:\s*\[id,\s*employee_id\]/);
  assert.match(models.get('payroll_publication_deliveries'), /@relation\(fields:\s*\[payroll_run_id,\s*payslip_id\],\s*references:\s*\[payroll_run_id,\s*id\]/);
  assert.equal(inventory.direct_company_fk_review.resolved_source_review.every((item) => item.migration_execution === 'NOT_VERIFIED'), true);
});

test('protected runtime identity lookup remains based on session_user and cannot expose mapping rows', () => {
  assert.match(identityMigration, /SECURITY DEFINER/);
  assert.match(identityMigration, /SET search_path = pg_catalog, hrms_security/);
  assert.match(identityMigration, /mapping\.role_name = session_user/);
  assert.match(identityMigration, /mapping\.is_active = TRUE/);
  assert.match(identityMigration, /REVOKE ALL ON TABLE hrms_security\.tenant_runtime_role_map FROM PUBLIC/);
  assert.match(identityMigration, /REVOKE ALL ON FUNCTION hrms_security\.current_runtime_company_id\(\) FROM PUBLIC/);
  assert.match(identityMigration, /GRANT EXECUTE ON FUNCTION hrms_security\.current_runtime_company_id\(\) TO PUBLIC/);
  assert.doesNotMatch(identityMigration, /CREATE POLICY|ENABLE ROW LEVEL SECURITY/i);
});

test('RLS policy generation remains blocked until catalog and runtime evidence is supplied', () => {
  assert.equal(inventory.rls_status, 'NOT_ENABLED');
  assert.equal(inventory.policy_generation_allowed, false);
  assert.equal(inventory.prisma_relation_inventory.status, 'STATIC_PRISMA_RELATIONS_ONLY__POSTGRES_CATALOG_UNVERIFIED');
  assert.ok(inventory.prisma_relation_inventory.constraints.some((item) => /PostgreSQL FK existence/i.test(item)));
});


test('the explicit policy design matrix covers all 91 models without authorizing generation', () => {
  assert.equal(inventory.policy_design.model_count, 91);
  assert.equal(inventory.policy_design.models.length, 91);
  assert.equal(new Set(inventory.policy_design.models.map((item) => item.model)).size, 91);
  assert.equal(inventory.policy_design.policy_generation_allowed, false);
  assert.equal(inventory.policy_generation_allowed, false);
  for (const model of inventory.inherited_company_scoped) {
    const policy = inventory.policy_design.models.find((item) => item.model === model);
    assert.ok(policy, model + ' requires a policy design record');
    assert.ok(policy.all_parent_guards.length > 0, model + ' requires explicit parent guards');
    assert.ok(policy.all_parent_guards.every((guard) => guard.status !== 'MANUAL_REVIEW_REQUIRED'), model + ' has an unresolved parent path');
  }
  for (const model of inventory.retained_shared) {
    const policy = inventory.policy_design.models.find((item) => item.model === model);
    assert.equal(policy.status, 'PLATFORM_ONLY');
  }
});

test('organization-integrity migration is ordered, preflights cross-company references and adds seven composite FKs', () => {
  const name = '20270101130000_company_organization_reference_integrity.sql';
  const index = migrationManifest.migrations.findIndex((item) => item.name === name);
  assert.ok(index > 0, 'organization integrity migration must be registered');
  assert.ok(migrationManifest.migrations[index - 1].name === '20270101120000_protected_runtime_role_identity.sql');
  for (const constraint of [
    'departments_parent_company_fk',
    'employees_company_branch_fk',
    'employees_company_department_fk',
    'employees_company_designation_fk',
    'employees_company_manager_fk',
    'users_company_employee_fk',
    'employee_onboarding_draft_company_employee_fk',
  ]) {
    assert.match(organizationMigration, new RegExp('ADD CONSTRAINT ' + constraint));
  }
  assert.match(organizationMigration, /BEGIN;/);
  assert.match(organizationMigration, /COMMIT;/);
  assert.match(organizationMigration, /DROP CONSTRAINT IF EXISTS/);
  assert.match(organizationMigration, /IS DISTINCT FROM/);
});


test('shared managed tenants fail closed until a dedicated RLS-bound runtime role lifecycle exists', () => {
  const resolver = fs.readFileSync(path.join(root, 'shared/utils/tenantStorageResolver.js'), 'utf8');
  const provisioner = fs.readFileSync(path.join(root, 'shared/utils/tenantRuntimeRoleProvisioner.js'), 'utf8');
  assert.match(resolver, /runtime_role_status !== 'ready'/);
  assert.match(resolver, /TENANT_RUNTIME_ROLE_NOT_READY/);
  assert.match(provisioner, /storage_tier = 'dedicated_schema'/);
  assert.equal(inventory.runtime_role_lifecycle_review.status, 'SHARED_SCHEMA_PROVISIONING_NOT_EVIDENCED');
  assert.match(inventory.runtime_role_lifecycle_review.required_completion[0], /shared-schema role lifecycle/);
  assert.match(inventory.runtime_role_lifecycle_review.fail_closed, /rejects managed cloud routing/);
});

test('shared-schema runtime provisioning cannot reuse the dedicated-schema grant-all path', () => {
  const provisioner = fs.readFileSync(path.join(root, 'shared/utils/tenantRuntimeRoleProvisioner.js'), 'utf8');
  const identity = fs.readFileSync(path.join(root, 'shared/utils/tenantRuntimeIdentity.js'), 'utf8');
  assert.match(provisioner, /storage_tier = 'dedicated_schema'/);
  assert.doesNotMatch(provisioner, /storage_tier = 'shared'/);
  assert.match(provisioner, /Shared-schema roles are intentionally not handled here/);
  assert.match(provisioner, /GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA/);
  assert.match(provisioner, /GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA/);
  assert.match(identity, /WHERE hrms_security\.tenant_runtime_role_map\.tenant_id = EXCLUDED\.tenant_id/);
  assert.match(identity, /AND hrms_security\.tenant_runtime_role_map\.company_id = EXCLUDED\.company_id/);
  assert.doesNotMatch(identity, /SET tenant_id = EXCLUDED\.tenant_id|SET company_id = EXCLUDED\.company_id/);
  assert.match(identityMigration, /mapping\.role_name = session_user/);
  assert.equal(inventory.runtime_role_lifecycle_review.status, 'SHARED_SCHEMA_PROVISIONING_NOT_EVIDENCED');
  assert.equal(inventory.rls_status, 'NOT_ENABLED');
  assert.equal(inventory.policy_generation_allowed, false);
});

test('Batch 248 asset actor identifiers are guarded by active same-company user checks', () => {
  const assetService = fs.readFileSync(path.join(root, 'modules/assets/assets.service.js'), 'utf8');
  const assetOwnershipTests = fs.readFileSync(path.join(root, 'test/assets-tenant-ownership.test.js'), 'utf8');
  const fnfTests = fs.readFileSync(path.join(root, 'test/asset-fnf-recovery.test.js'), 'utf8');
  assert.match(assetService, /where: \{ id: allocatedBy, company_id: companyId, is_active: true, deleted_at: null \}/);
  assert.match(assetService, /where: \{ id: actorId, company_id: companyId, is_active: true, deleted_at: null \}/);
  assert.match(assetOwnershipTests, /allocator user from another company/);
  assert.match(assetOwnershipTests, /FnF recovery request rejects a requester user from another company/);
  assert.match(fnfTests, /Finance reviewer must be an active user of the same company/);
  assert.equal(inventory.scalar_reference_trace_batch_248.test_execution, 'NOT_RUN_BY_USER_INSTRUCTION');
});

test('employee lifecycle actor writes are bound to active same-company users', () => {
  const lifecycle = fs.readFileSync(path.join(root, 'modules/employees/employees.lifecycle.service.js'), 'utf8');
  assert.match(lifecycle, /async function validateCompanyActor\(tx, companyId, userId\)/);
  assert.match(lifecycle, /where: \{ id: userId, company_id: companyId, is_active: true, deleted_at: null \}/);
  assert.equal((lifecycle.match(/await validateCompanyActor\(tx, companyId, actor\.userId\)/g) || []).length, 5);
  for (const field of ['created_by: actor.userId', 'completed_by: completed ? (actor.userId || null) : null', 'processed_by: actor.userId || null']) {
    assert.ok(lifecycle.includes(field), field + ' must remain tied to the validated lifecycle actor');
  }
});

test('payroll bonus creator is checked against the active company user set', () => {
  const payroll = fs.readFileSync(path.join(root, 'modules/payroll/payroll.service.js'), 'utf8');
  const controller = fs.readFileSync(path.join(root, 'modules/payroll/payroll.controller.js'), 'utf8');
  assert.match(controller, /created_by: req\.user\.id/);
  assert.match(payroll, /where: \{ id: data\.created_by, company_id: companyId, is_active: true, deleted_at: null \}/);
  assert.match(payroll, /if \(!creator\) throw new Error\('NOT_FOUND'\)/);
});

test('Batch 248 actor guards cover shift swaps, notification reads and onboarding draft creation', () => {
  const shiftSwap = fs.readFileSync(path.join(root, 'modules/attendance/shiftSwap.service.js'), 'utf8');
  const notifications = fs.readFileSync(path.join(root, 'modules/notifications/notifications.service.js'), 'utf8');
  const onboarding = fs.readFileSync(path.join(root, 'modules/employees/employees.extended.service.js'), 'utf8');
  assert.match(shiftSwap, /async function assertCompanyActor\(tx, companyId, actor\)/);
  assert.equal((shiftSwap.match(/await assertCompanyActor\(tx, companyId, actor\)/g) || []).length, 3);
  assert.match(notifications, /where: \{ id: userId, company_id: companyId, is_active: true, deleted_at: null \}/);
  assert.equal((notifications.match(/await assertActiveCompanyUser\(db, companyId, userId\)/g) || []).length, 2);
  assert.match(onboarding, /WHERE id = \$\{createdBy\} AND company_id = \$\{companyId\}/);
  assert.match(onboarding, /FOR SHARE/);
  assert.match(onboarding, /if \(!Array\.isArray\(actorRows\) \|\| actorRows\.length !== 1\) throw new Error\('NOT_FOUND'\)/);
});

test('Batch 248 source-trace records cover Central OTP identity and newly guarded operational actors', () => {
  const trace = inventory.scalar_reference_trace_batch_247.traced;
  const fields = trace.flatMap((item) => item.fields);
  for (const field of [
    'otp_store.tenant_id',
    'employee_onboarding_draft.created_by',
    'shift_swap_requests.approved_by',
    'announcement_reads.user_id',
    'job_requisitions.department_id',
    'job_requisitions.designation_id',
    'job_requisitions.branch_id',
  ]) assert.ok(fields.includes(field), field + ' must have an explicit ownership disposition');
  assert.equal(inventory.scalar_reference_trace_batch_247.traced_group_count, 51);
  assert.equal(inventory.scalar_reference_trace_batch_247.traced_field_count, 69);
  assert.equal(new Set(fields).size, 69);
  assert.equal(inventory.scalar_reference_trace_batch_248.added_groups, 29);
  assert.match(trace.find((item) => item.fields.includes('otp_store.tenant_id')).evidence, /Central tenant UUID/);
});

test('expense claim approver must be an active user in the authenticated company', () => {
  const expenses = fs.readFileSync(path.join(root, 'modules/expenses/expenses.service.js'), 'utf8');
  const controller = fs.readFileSync(path.join(root, 'modules/expenses/expenses.controller.js'), 'utf8');
  assert.match(controller, /req\.user\.id/);
  assert.match(expenses, /async function assertActiveCompanyApprover\(tx, companyId, approverId\)/);
  assert.match(expenses, /where: \{ id: approverId, company_id: companyId, is_active: true, deleted_at: null \}/);
  assert.equal((expenses.match(/await assertActiveCompanyApprover\(tx, companyId, approverId\)/g) || []).length, 2);
});

test('Batch 251 policy design exactly matches all Operational Prisma models and keeps unresolved scopes fail-closed', () => {
  const prismaModelNames = [...parseModelBlocks(schema).keys()].sort();
  const policyModelNames = inventory.policy_design.models.map((item) => item.model).sort();
  assert.equal(prismaModelNames.length, 91);
  assert.deepEqual(policyModelNames, prismaModelNames);

  const scopes = inventory.policy_design.models.reduce((counts, item) => {
    counts[item.scope] = (counts[item.scope] || 0) + 1;
    return counts;
  }, {});
  assert.deepEqual(scopes, {
    tenant_root: 1,
    direct_company_scoped: 52,
    direct_company_scoped_with_global_reference_exception: 1,
    inherited_company_scoped: 30,
    logical_parent_scoped: 2,
    global_reference_candidate: 3,
    retained_shared: 2,
  });

  for (const model of ['temp_auth_tokens', 'compoff_records']) {
    const policy = inventory.policy_design.models.find((item) => item.model === model);
    assert.equal(policy.status, 'BLOCKED_NO_CATALOG_OR_WRITER_PROOF');
    assert.equal(inventory.logical_parent_integrity.status, 'UNVERIFIED__NO_PRISMA_RELATION');
    assert.equal(inventory.logical_parent_integrity.models.find((item) => item.model === model).postgres_fk_status, 'UNVERIFIED');
  }

  for (const model of ['pt_slabs', 'lwf_rules', 'portal_urls']) {
    const policy = inventory.policy_design.models.find((item) => item.model === model);
    assert.equal(policy.status, 'BLOCKED_OWNER_AND_WRITER_DISPOSITION');
    assert.match(policy.select, /^DENY/);
    assert.equal(policy.writes, 'DENY');
  }

  for (const model of ['sync_conflict_logs', 'system_logs']) {
    const policy = inventory.policy_design.models.find((item) => item.model === model);
    assert.equal(policy.status, 'PLATFORM_ONLY');
    assert.equal(policy.select, 'DENY tenant runtime access');
    assert.equal(policy.writes, 'DENY tenant runtime access');
  }

  const globalRole = inventory.policy_design.models.find((item) => item.model === 'roles');
  assert.equal(globalRole.status, 'DESIGN_ONLY__GLOBAL_ROLE_EXCEPTION');
  assert.match(globalRole.select_using, /company_id IS NULL/);
  assert.match(globalRole.write_check, /current_runtime_company_id/);
  assert.equal(inventory.direct_company_fk_review.remaining.find((item) => item.relation === 'users.role').status,
    'WRITER_TRACE_COMPLETE__APPLICATION_GUARDS_PRESENT__DATABASE_COMPANY_BINDING_UNRESOLVED');
  assert.equal(inventory.policy_design.policy_generation_allowed, false);
  assert.equal(inventory.rls_status, 'NOT_ENABLED');
});

test('Batch 252 documents the database invariant required for company and global-system role assignments', () => {
  const roleService = fs.readFileSync(path.join(root, 'modules/roles/roles.service.js'), 'utf8');
  const employeeService = fs.readFileSync(path.join(root, 'modules/employees/employees.service.js'), 'utf8');
  const seed = fs.readFileSync(path.join(root, 'prisma/seed.js'), 'utf8');
  const userModel = parseModelBlocks(schema).get('users');
  const roleModel = parseModelBlocks(schema).get('roles');
  const review = inventory.direct_company_fk_review.remaining.find((item) => item.relation === 'users.role');
  const guard = review.batch_252_database_guard_design;

  assert.match(userModel, /company_id\s+String\s*$/m);
  assert.match(userModel, /role_id\s+String\s*$/m);
  assert.match(userModel, /role\s+roles\s+@relation\(fields:\s*\[role_id\],\s*references:\s*\[id\]/);
  assert.match(roleModel, /company_id\s+String\?/);
  assert.match(roleModel, /is_system\s+Boolean\s+@default\(false\)/);

  assert.match(roleService, /company_id = \$\{companyId\} OR \(company_id IS NULL AND is_system = true\)/);
  assert.match(roleService, /WHERE id = \$\{userId\}\s+AND company_id = \$\{companyId\}/);
  assert.match(roleService, /data: \{ role_id: roleId \}/);
  assert.match(employeeService, /company_id: companyId,\s+name: \{ in: \['Employee', 'employee', 'Staff', 'staff'\] \},\s+is_system: true/);
  assert.match(employeeService, /role_id: role\.id/);
  assert.match(seed, /create: \{ id: r\.id, company_id: company\.id/);
  assert.match(seed, /update: \{ permissions: p\(permissions\) \}/);

  assert.equal(review.status, 'WRITER_TRACE_COMPLETE__APPLICATION_GUARDS_PRESENT__DATABASE_COMPANY_BINDING_UNRESOLVED');
  assert.equal(guard.status, 'DESIGN_SPECIFIED__NOT_IMPLEMENTED__PRIVILEGED_TRIGGER_OWNER_AND_CATALOG_PROOF_REQUIRED');
  for (const required of [
    'BEFORE INSERT OR UPDATE OF users.company_id, users.role_id',
    'BEFORE UPDATE OF roles.company_id, roles.is_system, roles.deleted_at',
    'Serialize user assignment and role scope mutation',
    'Preserve valid global system-role assignment for any company',
  ]) assert.ok(guard.required_database_guards.some((item) => item.includes(required)), required);
  assert.ok(guard.runtime_and_rls_constraints.some((item) => /FORCE RLS/.test(item)));
  assert.ok(guard.prohibited_shortcuts.some((item) => /MATCH SIMPLE/.test(item)));
  assert.equal(guard.migration_status, 'NOT_CREATED__NOT_EXECUTED');
  assert.equal(inventory.policy_generation_allowed, false);
  assert.equal(inventory.rls_status, 'NOT_ENABLED');
});

test('production tenant requests hold their pooled database client lease until response completion', () => {
  const middleware = fs.readFileSync(path.join(root, 'shared/middleware/tenant.js'), 'utf8');
  assert.match(middleware, /req\.db = await resolveTenantDB\(tenant, req, res\);/);
  assert.match(middleware, /res\.once\('finish', release\)/);
  assert.match(middleware, /res\.once\('close', release\)/);
});

test('managed runtime routing binds the recorded role to the immutable tenant UUID', () => {
  const resolver = fs.readFileSync(path.join(root, 'shared/utils/tenantStorageResolver.js'), 'utf8');
  assert.ok(resolver.includes("const expectedRuntimeRoleName = `hrms_rt_${deriveTenantSchemaName(tenant.id).slice('tenant_'.length)}`;"));
  assert.match(resolver, /TENANT_RUNTIME_ROLE_TENANT_MISMATCH/);
});

test('dedicated runtime roles cannot retain public or database schema-creation privileges', () => {
  const provisioner = fs.readFileSync(path.join(root, 'shared/utils/tenantRuntimeRoleProvisioner.js'), 'utf8');
  assert.match(provisioner, /has_schema_privilege\(r\.rolname, 'public', 'CREATE'\) AS public_schema_create/);
  assert.match(provisioner, /has_database_privilege\(r\.rolname, current_database\(\), 'CREATE'\) AS database_create/);
  assert.match(provisioner, /has_schema_privilege\(r\.rolname, ns\.oid, 'CREATE'\)\s*\) AS external_schema_create/);
  assert.match(provisioner, /has_function_privilege\(r\.rolname, routine\.oid, 'EXECUTE'\)\s*\) AS external_routine_execute/);
  assert.match(provisioner, /function hasUnsafeRuntimeRolePrivileges\(role\)/);
  assert.match(provisioner, /hasUnsafeRuntimeRolePrivileges\(existing\)/);
  assert.match(provisioner, /hasUnsafeRuntimeRolePrivileges\(verified\.rows\[0\]\)/);
  assert.match(provisioner, /role\.rolinherit \|\| !role\.rolcanlogin/);
  assert.match(provisioner, /role\.public_schema_create \|\| role\.database_create \|\| role\.external_schema_create \|\|\s*role\.external_routine_execute/);
});


test('runtime identity cleanup is fenced to the exact mapping row version returned at bind time', () => {
  const identity = fs.readFileSync(path.join(root, 'shared/utils/tenantRuntimeIdentity.js'), 'utf8');
  const provisioner = fs.readFileSync(path.join(root, 'shared/utils/tenantRuntimeRoleProvisioner.js'), 'utf8');
  assert.match(identity, /xmin::text AS binding_version/);
  assert.ok(identity.includes('xmin::text = $4'));
  assert.match(identity, /TENANT_RUNTIME_IDENTITY_BINDING_VERSION_REQUIRED/);
  assert.match(provisioner, /identityBindingVersion = binding.bindingVersion/);
  assert.match(provisioner, /bindingVersion: identityBindingVersion/);
});


test('GAP-0002 runtime identity bind lifecycle has transaction, serialization, conflict and rollback contracts', () => {
  const identity = fs.readFileSync(path.join(root, 'shared/utils/tenantRuntimeIdentity.js'), 'utf8');
  assert.match(identity, /await client\.query\('BEGIN'\)/);
  assert.match(identity, /pg_advisory_xact_lock\(hashtextextended\(\$1, 0\)\)/);
  assert.match(identity, /SELECT tenant_id, company_id, is_active[\s\S]*?FOR UPDATE/);
  assert.match(identity, /TENANT_RUNTIME_IDENTITY_BINDING_CONFLICT/);
  assert.match(identity, /RETURNING[\s\S]*?xmin::text AS binding_version/);
  assert.match(identity, /await client\.query\('COMMIT'\)/);
  assert.match(identity, /await client\.query\('ROLLBACK'\)/);
  assert.match(identity, /bindingVersion: result\.rows\[0\]\.binding_version/);
  assert.match(identity, /xmin::text = \$4/);
  assert.match(identity, /TENANT_RUNTIME_IDENTITY_BINDING_VERSION_REQUIRED/);
});


test('protected runtime identity SQL object is ordered in the Operational migration manifest', () => {
  const name = '20270101120000_protected_runtime_role_identity.sql';
  const index = migrationManifest.migrations.findIndex((item) => item.name === name && item.file === name);
  assert.ok(index >= 0, 'protected runtime identity migration must be registered');
  assert.ok(index < migrationManifest.migrations.length - 1, 'a later migration must follow the identity foundation');
  assert.equal(migrationManifest.migrations[index + 1].name, '20270101130000_company_organization_reference_integrity.sql');
});

test('protected runtime identity SQL keeps the definer owner as an explicit deployment/catalog verification dependency', () => {
  assert.match(identityMigration, /SECURITY DEFINER/);
  assert.doesNotMatch(identityMigration, /ALTER FUNCTION hrms_security\.current_runtime_company_id\(\) OWNER TO/i);
  assert.match(inventory.runtime_role_identity_sql_object_contract_batch_260.deployment_dependencies[0], /function owner/i);
  assert.equal(inventory.runtime_role_identity_sql_object_contract_batch_260.live_catalog_verified, false);
});
