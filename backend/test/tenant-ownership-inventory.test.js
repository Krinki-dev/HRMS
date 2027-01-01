'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const inventory = JSON.parse(fs.readFileSync(
  path.resolve(__dirname, '../db-migrations/operational/tenant-ownership-inventory.json'),
  'utf8'
));

test('GAP-0002 ownership inventory covers every Operational Prisma model exactly once', () => {
  const groups = [
    inventory.tenant_root,
    inventory.direct_company_scoped,
    inventory.inherited_company_scoped,
    inventory.logical_parent_scoped,
    inventory.global_reference_candidates,
    inventory.retained_shared,
    inventory.unlinked_requires_classification,
  ];
  const names = groups.flat();
  assert.equal(inventory.source.model_count, 91);
  assert.equal(names.length, inventory.counts.total);
  assert.equal(new Set(names).size, names.length);
  assert.equal(inventory.counts.tenant_root, 1);
  assert.equal(inventory.counts.direct_company_scoped, 53);
  assert.equal(inventory.counts.inherited_company_scoped, 30);
  assert.equal(inventory.counts.logical_parent_scoped, 2);
  assert.equal(inventory.counts.global_reference_candidates, 3);
  assert.equal(inventory.counts.retained_shared, 2);
  assert.equal(inventory.counts.unlinked_requires_classification, 0);
  assert.deepEqual(inventory.logical_parent_scoped, ['temp_auth_tokens', 'compoff_records']);
  assert.deepEqual(inventory.global_reference_candidates, ['pt_slabs', 'lwf_rules', 'portal_urls']);
  assert.deepEqual(inventory.retained_shared, ['sync_conflict_logs', 'system_logs']);
  assert.deepEqual(inventory.tenant_root, ['companies']);
});

test('unlinked ownership models remain explicit and block automatic RLS generation', () => {
  assert.equal(inventory.unlinked_requires_classification.length, 0);
  for (const model of inventory.unlinked_requires_classification) {
    assert.equal(typeof inventory.unlinked_review[model], 'string');
    assert.ok(inventory.unlinked_review[model].length > 20);
  }
  assert.equal(inventory.rls_status, 'NOT_ENABLED');
  assert.equal(inventory.policy_generation_allowed, false);
});

test('inherited classification is not treated as verified RLS or composite-FK proof', () => {
  assert.match(inventory.inheritance_rule, /schema-graph classification/);
  assert.ok(inventory.notes.some((note) => /explicit parent-key predicate/.test(note)));
  assert.ok(inventory.notes.some((note) => /composite FK integrity/.test(note)));
});

test('Batch 237 records source-backed dispositions for all seven unlinked models without enabling RLS', () => {
  const evidence = inventory.unlinked_review_evidence;
  assert.deepEqual(Object.keys(evidence).sort(), [...inventory.unlinked_requires_classification].sort());
  for (const [model, item] of Object.entries(evidence)) {
    assert.ok(item.disposition, `${model} needs a disposition`);
    assert.ok(item.source_evidence.length > 40, `${model} needs source evidence`);
    assert.ok(item.isolation_requirement.length > 30, `${model} needs an isolation requirement`);
    assert.ok(item.action.length > 20, `${model} needs a bounded next action`);
  }
  assert.equal(evidence.pt_slabs.disposition, 'global_reference_candidate');
  assert.equal(evidence.lwf_rules.disposition, 'global_reference_candidate');
  assert.equal(evidence.sync_conflict_logs.disposition, 'retained_shared_dormant');
  assert.equal(evidence.system_logs.disposition, 'retained_shared_dormant');
  assert.equal(inventory.logical_parent_scope_evidence.temp_auth_tokens.disposition, 'tenant_derived_dormant');
  assert.equal(inventory.logical_parent_scope_evidence.compoff_records.disposition, 'employee_derived_dormant');
  assert.equal(inventory.rls_status, 'NOT_ENABLED');
  assert.equal(inventory.policy_generation_allowed, false);
});

test('logical parent-key records are not mislabeled as Prisma-inherited or unlinked models', () => {
  assert.deepEqual(Object.keys(inventory.logical_parent_scope_evidence).sort(), ['compoff_records', 'temp_auth_tokens']);
  assert.match(inventory.logical_parent_scope_evidence.temp_auth_tokens.isolation_requirement, /verified user_id FK/i);
  assert.match(inventory.logical_parent_scope_evidence.compoff_records.isolation_requirement, /verified employee_id FK/i);
  assert.equal(inventory.counts.total, 1 + 53 + 30 + 2 + 3 + 2);
  assert.equal(inventory.rls_status, 'NOT_ENABLED');
  assert.equal(inventory.policy_generation_allowed, false);
});
