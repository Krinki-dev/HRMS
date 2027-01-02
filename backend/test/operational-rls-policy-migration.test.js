'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const schema = fs.readFileSync(path.join(root, 'prisma/schema.prisma'), 'utf8');
const inventory = JSON.parse(fs.readFileSync(path.join(root, 'db-migrations/operational/tenant-ownership-inventory.json'), 'utf8'));
const migration = fs.readFileSync(path.join(root, 'db-migrations/operational/20270101140000_operational_tenant_rls_policies.sql'), 'utf8');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'db-migrations/operational/manifest.json'), 'utf8'));
const { SHARED_RUNTIME_TABLES } = require('../shared/utils/tenantRuntimeRoleProvisioner');

function modelNames(source) {
  return [...source.matchAll(/^model\s+(\w+)\s*\{/gm)].map((match) => match[1]);
}

test('Operational RLS policy source is held out of release execution until shared runtime roles exist', () => {
  const names = manifest.migrations.map((item) => item.name);
  const identity = names.indexOf('20270101120000_protected_runtime_role_identity.sql');
  const integrity = names.indexOf('20270101130000_company_organization_reference_integrity.sql');
  const rls = names.indexOf('20270101140000_operational_tenant_rls_policies.sql');
  assert.ok(identity >= 0 && integrity > identity);
  assert.equal(rls, -1, 'RLS must not auto-run before shared-schema per-tenant runtime identities are provisioned');
  assert.equal(inventory.runtime_role_lifecycle_review.status, 'SHARED_SCHEMA_PROVISIONING_NOT_EVIDENCED');
});

test('every one of the 91 Operational Prisma models receives ENABLE, FORCE and a policy', () => {
  const actual = modelNames(schema).sort();
  const designed = inventory.policy_design.models.map((item) => item.model).sort();
  assert.equal(actual.length, 91);
  assert.deepEqual(designed, actual);
  assert.deepEqual([...SHARED_RUNTIME_TABLES].sort(), actual, 'shared runtime grants must match the complete RLS model inventory');
  for (const model of actual) {
    assert.ok(migration.includes('ALTER TABLE "' + model + '" ENABLE ROW LEVEL SECURITY'), model + ' must enable RLS');
    assert.ok(migration.includes('ALTER TABLE "' + model + '" FORCE ROW LEVEL SECURITY'), model + ' must force RLS');
    assert.match(migration, new RegExp('CREATE POLICY [a-z_]+ ON \"' + model + '\"'), model + ' must have a policy');
  }
});

test('tenant root and direct company rows bind reads and writes to protected session identity', () => {
  assert.ok(migration.includes('ON "companies" FOR ALL USING (id = hrms_security.current_runtime_company_id()) WITH CHECK (id = hrms_security.current_runtime_company_id())'));
  for (const item of inventory.policy_design.models.filter((entry) => entry.scope === 'direct_company_scoped')) {
    assert.ok(migration.includes('ON "' + item.model + '" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id())'), item.model);
  }
});

test('global system roles are readable but never writable through the global exception', () => {
  assert.ok(migration.includes('CREATE POLICY hrms_tenant_read ON "roles" FOR SELECT USING (company_id = hrms_security.current_runtime_company_id() OR company_id IS NULL)'));
  assert.ok(migration.includes('CREATE POLICY hrms_tenant_insert ON "roles" FOR INSERT WITH CHECK (company_id = hrms_security.current_runtime_company_id())'));
  assert.ok(migration.includes('CREATE POLICY hrms_tenant_update ON "roles" FOR UPDATE USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id())'));
  assert.ok(migration.includes('CREATE POLICY hrms_tenant_delete ON "roles" FOR DELETE USING (company_id = hrms_security.current_runtime_company_id())'));
});

test('all inherited models require every recorded parent path to terminate in the mapped company', () => {
  for (const item of inventory.policy_design.models.filter((entry) => entry.scope === 'inherited_company_scoped')) {
    assert.ok(item.all_parent_guards.length > 0, item.model);
    for (const guard of item.all_parent_guards) {
      for (const edge of guard.ownership_path) assert.ok(migration.includes('"' + edge.parent + '"'), item.model + ' missing parent ' + edge.parent);
      for (const field of guard.ownership_path[0].child_fields) {
        assert.ok(migration.includes('"' + item.model + '"."' + field + '"'), item.model + ' missing child key ' + field);
      }
    }
    assert.ok(migration.includes('CREATE POLICY hrms_tenant_isolation ON "' + item.model + '" FOR ALL USING (EXISTS'), item.model);
  }
});

test('logical-parent records use explicit user/employee ownership predicates and orphan rows fail closed', () => {
  assert.ok(migration.includes('"temp_auth_tokens"."user_id"'));
  assert.ok(migration.includes('FROM "users" AS parent_scope'));
  assert.ok(migration.includes('"compoff_records"."employee_id"'));
  assert.ok(migration.includes('FROM "employees" AS parent_scope'));
});

test('unclassified global references and retained shared logs are explicitly denied', () => {
  for (const model of ['pt_slabs', 'lwf_rules', 'portal_urls', 'sync_conflict_logs', 'system_logs']) {
    assert.ok(migration.includes('CREATE POLICY hrms_tenant_isolation ON "' + model + '" FOR ALL USING (FALSE) WITH CHECK (FALSE)'), model);
  }
});

test('migration preflights the complete model set and protected runtime identity before changing RLS', () => {
  assert.match(migration, /missing Operational tables/);
  assert.match(migration, /to_regprocedure\('hrms_security\.current_runtime_company_id\(\)'\)/);
  assert.match(migration, /FORCE ROW LEVEL SECURITY/);
  assert.equal(inventory.rls_status, 'NOT_ENABLED');
  assert.equal(inventory.policy_generation_allowed, false);
});


test('users.role is preflighted and enforced by serialized database triggers', () => {
  assert.match(migration, /GAP-0002 users\.role preflight found missing or cross-company role assignments/);
  assert.match(migration, /GAP-0002 roles preflight found invalid company\/global role classification/);
  assert.match(migration, /CREATE OR REPLACE FUNCTION hrms_security\.enforce_runtime_user_role_scope\(\)/);
  assert.match(migration, /SECURITY INVOKER is intentional/);
  assert.match(migration, /pg_advisory_xact_lock\(hashtextextended\(NEW\.role_id, 0\)\)/);
  assert.match(migration, /users_runtime_role_scope_guard/);
  assert.match(migration, /roles_runtime_user_scope_guard/);
  assert.match(migration, /BEFORE INSERT OR UPDATE OF company_id, is_system ON %I\.roles/);
  assert.match(migration, /company_id IS NULL AND role_is_system IS TRUE/);
  assert.match(migration, /users_role_company_scope_guard/);
  assert.match(migration, /roles_assigned_user_company_guard/);
  assert.match(migration, /REVOKE ALL ON FUNCTION hrms_security\.enforce_runtime_user_role_scope\(\) FROM PUBLIC/);
});


test('company-owned system roles remain valid while global roles require the system marker', () => {
  assert.match(migration, /assigned_role\.company_id = assigned_user\.company_id AND assigned_role\.company_id IS NOT NULL/);
  assert.match(migration, /assigned_role\.company_id IS NULL AND assigned_role\.is_system IS TRUE/);
  assert.match(migration, /NEW\.company_id IS NOT NULL/);
  assert.doesNotMatch(migration, /role_company_id = NEW\.company_id AND role_is_system IS FALSE/);
});


test('RLS migration performs an atomic postflight over every table and both role-guard triggers', () => {
  assert.match(migration, /DO \$postflight\$/);
  assert.match(migration, /relrowsecurity IS NOT TRUE/);
  assert.match(migration, /relforcerowsecurity IS NOT TRUE/);
  assert.match(migration, /GAP-0002 RLS postflight incomplete tables/);
  assert.match(migration, /runtime_guard_count <> 2/);
  assert.match(migration, /function_is_definer IS NOT TRUE/);
});
