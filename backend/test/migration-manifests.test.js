'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { readMigrationFiles } = require('../scripts/migration-runner');

const root = path.join(__dirname, '../db-migrations');

test('Central and Operational manifests load separate, ordered, checksum-backed SQL streams', () => {
  const central = readMigrationFiles(path.join(root, 'central'));
  const operational = readMigrationFiles(path.join(root, 'operational'));
  assert.equal(central.length, 18);
  assert.equal(operational.length, 13);
  assert.ok(central.every((item, index) => index === 0 || central[index - 1].name < item.name));
  assert.ok(operational.every((item, index) => index === 0 || operational[index - 1].name < item.name));
  assert.ok(central.every((item) => /^[a-f0-9]{64}$/.test(item.checksum)));
  assert.ok(operational.every((item) => /^[a-f0-9]{64}$/.test(item.checksum)));
  assert.ok(!central.some((item) => item.name.includes('inventory')));
  assert.ok(!central.some((item) => item.name.includes('classification_preview')));
  assert.ok(operational.some((item) => item.name.includes('asset_fnf_recovery_finance_approval')));
  assert.ok(operational.every((item) => !/\\bpublic\\./i.test(item.sql)), 'Operational migrations must honor the target schema search_path');
});
