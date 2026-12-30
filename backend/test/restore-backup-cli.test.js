'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readArguments, main } = require('../scripts/restore-backup');

test('restore CLI requires the backup, company and explicit target confirmation', () => {
  assert.deepEqual(readArguments([
    '--file', 'tenant-backup.enc',
    '--company-id', '2c6b9b7a-8d52-4b2f-9d47-8c1e6b8b1a10',
    '--confirm-target', 'hrms_restore_drill_01',
    '--evidence-file', 'restore-evidence.jsonl',
  ]), {
    '--file': 'tenant-backup.enc',
    '--company-id': '2c6b9b7a-8d52-4b2f-9d47-8c1e6b8b1a10',
    '--confirm-target': 'hrms_restore_drill_01',
    '--evidence-file': 'restore-evidence.jsonl',
    provider: 'local',
  });
  assert.throws(() => readArguments(['--file', 'backup.enc']), /Missing required argument/);
  assert.throws(() => readArguments(['--file', 'a', '--file', 'b', '--company-id', 'x', '--confirm-target', 'hrms_restore_x']), /Duplicate restore argument/);
  assert.throws(() => readArguments(['--unknown', 'value']), /Unsupported restore argument/);
});

test('restore CLI is disabled in production before reading any target credentials', async () => {
  await assert.rejects(
    main([], { NODE_ENV: 'production' }),
    /disabled in production/,
  );
});
