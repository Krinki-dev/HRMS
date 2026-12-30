'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  resolveRetentionPeriod,
  parseLegalRetentionSchedule,
  resolveRecordRetentionPeriod,
} = require('../shared/utils/retentionPolicy');

test('configured retention cannot undercut an approved legal minimum', () => {
  assert.equal(resolveRetentionPeriod(2, 7, 20), 7);
  assert.equal(resolveRetentionPeriod(12, 7, 20), 12);
  assert.equal(resolveRetentionPeriod('invalid', 7, 20), 7);
  assert.equal(resolveRetentionPeriod(99, 7, 20), 20);
});

test('record-class retention uses exact jurisdiction before wildcard fallback', () => {
  const schedule = {
    'IN:payroll': 8,
    '*:employee_core': 5,
  };
  assert.equal(resolveRecordRetentionPeriod({
    recordClass: 'payroll', jurisdiction: 'in', configuredPeriod: 3, schedule,
  }), 8);
  assert.equal(resolveRecordRetentionPeriod({
    recordClass: 'employee_core', jurisdiction: 'IN', configuredPeriod: 9, schedule,
  }), 9);
});

test('record-class retention fails closed when approved legal minimum is absent or malformed', () => {
  assert.throws(() => resolveRecordRetentionPeriod({
    recordClass: 'payroll', jurisdiction: 'IN', configuredPeriod: 10, schedule: {},
  }), /RETENTION_LEGAL_MINIMUM_NOT_CONFIGURED/);
  assert.throws(() => resolveRecordRetentionPeriod({
    recordClass: 'payroll', jurisdiction: 'IN', configuredPeriod: 10, schedule: { 'IN:payroll': '8' },
  }), /RETENTION_LEGAL_MINIMUM_NOT_CONFIGURED/);
  assert.throws(() => parseLegalRetentionSchedule('{'), /RETENTION_SCHEDULE_INVALID_JSON/);
});
