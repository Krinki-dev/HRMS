'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { gzipSync } = require('node:zlib');
const {
  parseRestoreTarget,
  buildEmptyTargetGuardSql,
  restoreBackupToIsolatedDatabase,
} = require('../shared/utils/backupRestoreService');

const companyId = '2c6b9b7a-8d52-4b2f-9d47-8c1e6b8b1a10';

test('restore target requires a confirmed, separately named restore database', () => {
  assert.equal(
    parseRestoreTarget('postgresql://restore:secret@localhost:5432/hrms_restore_drill_01', 'hrms_restore_drill_01').databaseName,
    'hrms_restore_drill_01',
  );
  assert.throws(
    () => parseRestoreTarget('postgresql://restore:secret@localhost:5432/customer_prod', 'customer_prod'),
    /hrms_restore_\*/,
  );
  assert.throws(
    () => parseRestoreTarget('postgresql://restore:secret@localhost:5432/hrms_restore_drill_01', 'hrms_restore_other'),
    /confirmation does not match/,
  );
  assert.throws(
    () => parseRestoreTarget('postgresql://restore:secret@localhost:5432/hrms_restore_drill_01?schema=public', 'hrms_restore_drill_01'),
    /schema override/,
  );
});

test('restore SQL checks target emptiness inside the same transaction as restore', () => {
  const sql = buildEmptyTargetGuardSql();
  assert.match(sql, /pg_catalog\.pg_class/);
  assert.match(sql, /target database is not empty/);
  assert.match(sql, /target contains a pre-existing user schema/);
});

test('restore refuses a non-empty target before starting psql', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hrms-restore-test-'));
  const encryptedPath = path.join(root, 'backup.enc');
  fs.writeFileSync(encryptedPath, 'test');
  let spawnCalled = false;
  let poolEnded = false;
  try {
    await assert.rejects(
      restoreBackupToIsolatedDatabase({
        encryptedPath,
        companyId,
        targetDatabaseUrl: 'postgresql://restore:secret@localhost:5432/hrms_restore_drill_01',
        expectedTargetDatabaseName: 'hrms_restore_drill_01',
        decryptFile: async (_source, _companyId, output) => {
          fs.writeFileSync(output, gzipSync('CREATE TABLE should_not_run (id integer);'));
          return output;
        },
        poolFactory: () => ({
          query: async () => ({ rows: [{ object_count: 1, schema_count: 1 }] }),
          end: async () => { poolEnded = true; },
        }),
        spawnImpl: () => { spawnCalled = true; throw new Error('psql must not run'); },
      }),
      /target is not empty/,
    );
    assert.equal(spawnCalled, false);
    assert.equal(poolEnded, true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
