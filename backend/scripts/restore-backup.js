'use strict';

const path = require('node:path');
const { restoreBackupToIsolatedDatabase } = require('../shared/utils/backupRestoreService');

function readArguments(argv) {
  const values = {};
  for (let index = 0; index < argv.length; index += 1) {
    const key = argv[index];
    if (!['--file', '--company-id', '--confirm-target'].includes(key)) {
      throw new Error(`Unsupported restore argument: ${key}`);
    }
    const value = argv[index + 1];
    if (!value || value.startsWith('--')) throw new Error(`A value is required for ${key}`);
    if (values[key]) throw new Error(`Duplicate restore argument: ${key}`);
    values[key] = value;
    index += 1;
  }
  for (const key of ['--file', '--company-id', '--confirm-target']) {
    if (!values[key]) throw new Error(`Missing required argument: ${key}`);
  }
  return values;
}

async function main(argv = process.argv.slice(2), env = process.env) {
  if (env.NODE_ENV === 'production') {
    throw new Error('The isolated restore drill CLI is disabled in production environments.');
  }
  const args = readArguments(argv);
  if (!env.HRMS_RESTORE_TARGET_DATABASE_URL) {
    throw new Error('HRMS_RESTORE_TARGET_DATABASE_URL must point to a separately created hrms_restore_* database.');
  }
  const result = await restoreBackupToIsolatedDatabase({
    encryptedPath: path.resolve(args['--file']),
    companyId: args['--company-id'],
    targetDatabaseUrl: env.HRMS_RESTORE_TARGET_DATABASE_URL,
    expectedTargetDatabaseName: args['--confirm-target'],
  });
  return result;
}

if (require.main === module) {
  main().then((result) => {
    process.stdout.write(`Restore drill completed: database=${result.targetDatabase}, tables=${result.tableCount}, sequences=${result.sequenceCount}, views=${result.viewCount}, invalidFKs=${result.unvalidatedForeignKeyCount}.\\n`);
  }).catch((error) => {
    process.stderr.write(`Restore drill failed: ${error.message}\\n`);
    process.exitCode = 1;
  });
}

module.exports = { readArguments, main };
