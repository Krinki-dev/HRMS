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

function modelNames(source) {
  return [...source.matchAll(/^model\\s+(\\w+)\\s*\\{/gm)].map((match) => match[1]);
}

test('Operational RLS migration is registered after protected identity and company-integrity foundations', () => {
  const names = manifest.migrations.map((item) => item.name);
  const identity = names.indexOf('20270101120000_protected_runtime_role_identity.sql');
  const integrity = names.indexOf('20270101130000_company_organization_reference_integrity.sql');
  const rls = names.indexOf('20270101140000_operational_tenant_rls_policies.sql');
  assert.ok(identity >= 0 && integrity > identity && rls > integrity);
  assert.equal(manifest.migrations[rls].file, '20270101140000_operational_tenant_rls_policies.sql');
});

test('every one of the 91 Operational Prisma models receives ENABLE, FORCE and a policy', () => {
  const actual = modelNames(schema).sort();
  const designed = inventory.policy_design.models.map((item) => item.model).sort();
  assert.equal(actual.length, 91);
  assert.deepEqual(designed, actual);
  for (const model of actual) {
    assert.ok(migration.includes('ALTER TABLE "%1$I"."' + model + '" ENABLE ROW LEVEL SECURITY'), model + ' must enable RLS');
    assert.ok(migration.includes('ALTER TABLE "%1$I"."' + model + '" FORCE ROW LEVEL SECURITY'), model + ' must force RLS');
    assert.ok(migration.includes('CREATE POLICY ') && migration.includes(' ON "%1$I"."' + model + '"'), model + ' must have a policy');
  }
});

test('tenant root and direct company rows bind both reads and writes to protected session identity', () => {
  for (const item of inventory.policy_design.models.filter((entry) => entry.scope === 'tenant_root')) {
    assert.match(migration, new RegExp('ON "%1\\$I"."' + item.model + '" FOR ALL USING \\(id = hrms_security\\.current_runtime_company_id\\(\\)\\) WITH CHECK \\(id = hrms_security\\.current_runtime_company_id\\(\\)\\)'));
  }
  for (const item of inventory.policy_design.models.filter((entry) => entry.scope === 'direct_company_scoped')) {
    assert.ok(migration.includes('ON "%1$I"."' + item.model + '" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id())'), item.model);
  }
});

test('global system roles are readable but never writable through the global exception', () => {
  assert.match(migration, /CREATE POLICY hrms_tenant_read ON "%1\\$I"\."roles" FOR SELECT USING \\(company_id = hrms_security\\.current_runtime_company_id\\(\\) OR company_id IS NULL\\)/);
  assert.match(migration, /CREATE POLICY hrms_tenant_insert ON "%1\\$I"\."roles" FOR INSERT WITH CHECK \\(company_id = hrms_security\\.current_runtime_company_id\\(\\)\\)/);
  assert.match(migration, /CREATE POLICY hrms_tenant_update ON "%1\\$I"\."roles" FOR UPDATE USING \\(company_id = hrms_security\\.current_runtime_company_id\\(\\)\\) WITH CHECK \\(company_id = hrms_security\\.current_runtime_company_id\\(\\)\\)/);
  assert.match(migration, /CREATE POLICY hrms_tenant_delete ON "%1\\$I"\."roles" FOR DELETE USING \\(company_id = hrms_security\\.current_runtime_company_id\\(\\)\\)/);
});

test('all inherited models require every recorded parent path to terminate in the mapped company', () => {
  for (const item of inventory.policy_design.models.filter((entry) => entry.scope === 'inherited_company_scoped')) {
    assert.ok(item.all_parent_guards.length > 0, item.model);
    for (const guard of item.all_parent_guards) {
      for (const edge of guard.ownership_path) {
        assert.ok(migration.includes('"' + edge.parent + '"'), item.model + ' missing parent ' + edge.parent);
      }
      for (const field of guard.ownership_path[0].child_fields) {
        assert.ok(migration.includes('"' + item.model + '"."' + field + '"'), item.model + ' missing child key ' + field);
      }
    }
    assert.ok(migration.includes('ON "%1$I"."' + item.model + '" FOR ALL USING (EXISTS'), item.model);
  }
});

test('logical-parent records use explicit user/employee ownership predicates and orphan rows fail closed', () => {
  assert.match(migration, /"temp_auth_tokens"\."user_id"/);
  assert.match(migration, /"users" AS parent_scope/);
  assert.match(migration, /"compoff_records"\."employee_id"/);
  assert.match(migration, /"employees" AS parent_scope/);
});

test('unclassified global references and retained shared logs are explicitly denied', () => {
  for (const model of ['pt_slabs', 'lwf_rules', 'portal_urls', 'sync_conflict_logs', 'system_logs']) {
    assert.ok(migration.includes('ON "%1$I"."' + model + '" FOR ALL USING (FALSE) WITH CHECK (FALSE)'), model);
  }
});

test('migration preflights the complete model set and protected runtime identity before changing RLS', () => {
  assert.match(migration, /missing Operational tables/);
  assert.match(migration, /to_regprocedure\('hrms_security\.current_runtime_company_id\(\)'\)/);
  assert.match(migration, /EXECUTE format\(\$ddl\$/);
  assert.match(migration, /FORCE ROW LEVEL SECURITY/);
  assert.equal(inventory.rls_status, 'NOT_ENABLED');
  assert.equal(inventory.policy_generation_allowed, false);
});
