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
    [...controllerSource.matchAll(/\bsvc\.([A-Za-z][A-Za-z0-9_]*)/g)].map((match) => match[1]),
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


test('Attendance manual correction persists actor, reason and before/after values in the same transaction', async () => {
  const original = {
    id: 'attendance-1',
    employee_id: 'employee-1',
    status: 'absent',
    check_in: null,
    check_out: null,
    working_hours: 0,
    overtime_hours: 0,
    late_arrival: false,
    early_departure: false,
    regularized: false,
    date: new Date('2026-12-01T00:00:00.000Z'),
  };
  const updatedRecord = { ...original, status: 'present' };
  let findCount = 0;
  let auditEvent;
  let updatePayload;
  let transactionUsed = false;
  const tx = {
    $queryRaw: async () => [{ id: 'employee-1' }],
    attendance: {
      findFirst: async () => (++findCount === 1 ? original : updatedRecord),
      updateMany: async ({ data }) => { updatePayload = data; return { count: 1 }; },
    },
    audit_logs: {
      create: async ({ data }) => { auditEvent = data; return data; },
    },
  };
  const db = {
    $transaction: async (callback) => {
      transactionUsed = true;
      return callback(tx);
    },
  };

  const result = await attendanceService.updateRecord(
    db, 'attendance-1', 'company-1', 'user-1',
    { status: 'present', correctionReason: 'Manager confirmed the source attendance record.' },
  );

  assert.equal(transactionUsed, true);
  assert.equal(result.status, 'present');
  assert.equal(updatePayload.status, 'present');
  assert.equal(auditEvent.company_id, 'company-1');
  assert.equal(auditEvent.user_id, 'user-1');
  assert.equal(auditEvent.module, 'attendance');
  assert.equal(auditEvent.action, 'correction');
  assert.equal(auditEvent.record_type, 'attendance');
  assert.equal(auditEvent.record_id, 'attendance-1');
  assert.equal(JSON.parse(auditEvent.old_values).status, 'absent');
  assert.equal(JSON.parse(auditEvent.new_values).status, 'present');
  assert.equal(JSON.parse(auditEvent.new_values).correctionReason, 'Manager confirmed the source attendance record.');
});

test('Attendance manual correction rejects a missing reason before opening a transaction', async () => {
  let transactionUsed = false;
  const db = { $transaction: async () => { transactionUsed = true; } };
  await assert.rejects(
    () => attendanceService.updateRecord(db, 'attendance-1', 'company-1', 'user-1', { status: 'present' }),
    { message: 'CORRECTION_REASON_REQUIRED' },
  );
  assert.equal(transactionUsed, false);
});


test('Attendance timing calculations respect explicitly configured zero-minute grace', () => {
  const flags = attendanceService._attendanceTimingFlags(
    new Date('2026-12-26T03:31:00.000Z'), // 09:01 IST
    new Date('2026-12-26T11:29:00.000Z'), // 16:59 IST
    { start_time: '09:00', end_time: '17:00', late_grace_mins: 0, early_leave_mins: 0 },
  );
  assert.equal(flags.late_arrival, true);
  assert.equal(flags.early_departure, true);
});

test('Attendance check-in and check-out retain zero grace instead of substituting defaults', () => {
  const service = fs.readFileSync(require.resolve('../modules/attendance/attendance.service'), 'utf8');
  assert.match(service, /shift\.late_grace_mins \?\? 15/);
  assert.match(service, /shift\.early_leave_mins \?\? 15/);
  assert.match(service, /empShift\.shift\.late_grace_mins \?\? 15/);
  assert.match(service, /empShift\.shift\.early_leave_mins \?\? 15/);
});
