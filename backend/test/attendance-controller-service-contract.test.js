'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const attendanceService = require('../modules/attendance/attendance.service');
const settingsService = require('../modules/settings/settings.service');

test('every Attendance controller service call resolves to an implemented service method', () => {
  const controllerSource = fs.readFileSync(
    require.resolve('../modules/attendance/attendance.controller'),
    'utf8',
  );
  const calledMethods = [...new Set(
    [...controllerSource.matchAll(/\\bsvc\\.([A-Za-z][A-Za-z0-9_]*)/g)].map((match) => match[1]),
  )];

  assert.ok(calledMethods.length > 0);
  for (const method of calledMethods) {
    assert.equal(
      typeof attendanceService[method],
      'function',
      `Attendance controller calls missing service method: ${method}`,
    );
  }
});

test('Attendance national holiday loader delegates to the canonical Settings service', async () => {
  const original = settingsService.loadNationalHolidays;
  const expected = [{ id: 'holiday-1', name: 'Republic Day' }];
  let received;

  settingsService.loadNationalHolidays = async (...args) => {
    received = args;
    return expected;
  };

  try {
    const db = { marker: 'test-db' };
    const result = await attendanceService.loadNationalHolidays(db, 'company-a', 2027);
    assert.deepEqual(result, expected);
    assert.deepEqual(received, [db, 'company-a', 2027]);
  } finally {
    settingsService.loadNationalHolidays = original;
  }
});
