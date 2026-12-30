'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { validateReleaseMigrationManifests } = require('../scripts/validate-release-migrations');

function fixture(t, centralFile = '../central.sql', operationalFile = '../operational.sql') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hrms-release-preflight-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const target of ['central', 'operational']) fs.mkdirSync(path.join(root, target), { recursive: true });
  fs.writeFileSync(path.join(root, 'central.sql'), 'CREATE TABLE central_preflight_test (id integer);');
  fs.writeFileSync(path.join(root, 'operational.sql'), 'CREATE TABLE operational_preflight_test (id integer);');
  fs.writeFileSync(path.join(root, 'central', 'manifest.json'), JSON.stringify({
    target: 'central', migrations: [{ name: '20261229000000_central_test.sql', file: centralFile }],
  }));
  fs.writeFileSync(path.join(root, 'operational', 'manifest.json'), JSON.stringify({
    target: 'operational', migrations: [{ name: '20261229000000_operational_test.sql', file: operationalFile }],
  }));
  return root;
}

test('release preflight checks both manifests and SQL files without a database connection', (t) => {
  const root = fixture(t);
  assert.deepEqual(validateReleaseMigrationManifests(root), { centralCount: 1, operationalCount: 1 });
});

test('release preflight rejects a migration path that escapes the migration root', (t) => {
  const root = fixture(t, '../../outside.sql');
  assert.throws(() => validateReleaseMigrationManifests(root), /MIGRATION_PATH_OUTSIDE_ROOT/);
});

test('release preflight rejects an empty SQL migration', (t) => {
  const root = fixture(t);
  fs.writeFileSync(path.join(root, 'central.sql'), '-- comment only\n/* no statements */');
  assert.throws(() => validateReleaseMigrationManifests(root), /EMPTY_MIGRATION/);
});

test('release preflight rejects an invalid migration ordering or target', (t) => {
  const root = fixture(t);
  fs.writeFileSync(path.join(root, 'operational', 'manifest.json'), JSON.stringify({
    target: 'central', migrations: [{ name: '20261229000000_operational_test.sql', file: '../operational.sql' }],
  }));
  assert.throws(() => validateReleaseMigrationManifests(root), /MIGRATION_MANIFEST_TARGET_MISMATCH/);
});

test('release preflight rejects duplicate manifest file references', (t) => {
  const root = fixture(t);
  fs.writeFileSync(path.join(root, 'operational', 'manifest.json'), JSON.stringify({
    target: 'operational',
    migrations: [
      { name: '20261229000000_operational_first.sql', file: '../operational.sql' },
      { name: '20261229000001_operational_second.sql', file: '../operational.sql' },
    ],
  }));
  assert.throws(() => validateReleaseMigrationManifests(root), /DUPLICATE_MIGRATION_FILE/);
});
