'use strict';

const path = require('node:path');
const { readMigrationFiles } = require('./migration-runner');

function validateReleaseMigrationManifests(root = path.resolve(__dirname, '../db-migrations')) {
  const central = readMigrationFiles(path.join(root, 'central'));
  const operational = readMigrationFiles(path.join(root, 'operational'));
  if (!central.length || !operational.length) throw new Error('RELEASE_MIGRATION_MANIFEST_EMPTY');
  return { centralCount: central.length, operationalCount: operational.length };
}

if (require.main === module) {
  try {
    const result = validateReleaseMigrationManifests();
    console.log('[Migration] Release manifest preflight passed: central=' + result.centralCount + ', operational=' + result.operationalCount);
  } catch (error) {
    console.error('[Migration] RELEASE PREFLIGHT BLOCKED: ' + error.message);
    process.exitCode = 1;
  }
}

module.exports = { validateReleaseMigrationManifests };
