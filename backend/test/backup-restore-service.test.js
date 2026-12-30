'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { gzipSync } = require('node:zlib');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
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
  assert.ok(sql.includes("nspname !~ '^pg_'"));
});

test('restore refuses a non-empty target before starting psql', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hrms-restore-test-'));
  const encryptedPath = path.join(root, 'backup.enc');
  const envelope = Buffer.alloc(52);
  Buffer.from('HRMSBK03', 'ascii').copy(envelope, 0);
  Buffer.from('default', 'ascii').copy(envelope, 8);
  fs.writeFileSync(encryptedPath, envelope);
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

test('restore runs psql only after isolated-target checks and verifies restored tables', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hrms-restore-success-test-'));
  const encryptedPath = path.join(root, 'backup.enc');
  const envelope = Buffer.alloc(52);
  Buffer.from('HRMSBK03', 'ascii').copy(envelope, 0);
  Buffer.from('default', 'ascii').copy(envelope, 8);
  fs.writeFileSync(encryptedPath, envelope);
  let poolCall = 0;
  let psqlArgs;
  try {
    const result = await restoreBackupToIsolatedDatabase({
      encryptedPath,
      companyId,
      targetDatabaseUrl: 'postgresql://restore:secret@localhost:5432/hrms_restore_drill_02',
      expectedTargetDatabaseName: 'hrms_restore_drill_02',
      decryptFile: async (_source, _companyId, output) => {
        fs.writeFileSync(output, gzipSync('CREATE TABLE restored_example (id integer);'));
        return output;
      },
      poolFactory: () => ({
        query: async () => {
          poolCall += 1;
          return poolCall === 1
            ? { rows: [{ object_count: 0, schema_count: 0 }] }
            : { rows: [{ table_count: 3, sequence_count: 1, view_count: 0 }] };
        },
        end: async () => {},
      }),
      spawnImpl: (_command, args) => {
        psqlArgs = args;
        const child = new EventEmitter();
        child.stdin = new PassThrough();
        child.stderr = new PassThrough();
        child.killed = false;
        child.kill = () => { child.killed = true; };
        child.stdin.on('finish', () => setImmediate(() => child.emit('close', 0, null)));
        return child;
      },
    });
    assert.deepEqual(psqlArgs.slice(0, 3), ['--no-password', '--set=ON_ERROR_STOP=1', '--single-transaction']);
    assert.equal(result.restored, true);
    assert.equal(result.targetDatabase, 'hrms_restore_drill_02');
    assert.equal(result.tableCount, 3);
    assert.equal(poolCall, 2);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
