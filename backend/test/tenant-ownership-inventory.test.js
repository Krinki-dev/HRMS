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
    inventory.unlinked_requires_classification,
  ];
  const names = groups.flat();
  assert.equal(inventory.source.model_count, 91);
  assert.equal(names.length, inventory.counts.total);
  assert.equal(new Set(names).size, names.length);
  assert.equal(inventory.counts.tenant_root, 1);
  assert.equal(inventory.counts.direct_company_scoped, 53);
  assert.equal(inventory.counts.inherited_company_scoped, 30);
  assert.equal(inventory.counts.unlinked_requires_classification, 7);
  assert.deepEqual(inventory.tenant_root, ['companies']);
});

test('unlinked ownership models remain explicit and block automatic RLS generation', () => {
  assert.equal(inventory.unlinked_requires_classification.length, 7);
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
