'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const attendanceService = require('../modules/attendance/attendance.service');
const attendanceController = require('../modules/attendance/attendance.controller');

function responseRecorder() {
  return {
    statusCode: null,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('self-service check-in passes authenticated company and employee only, never client metadata', async () => {
  const originalCheckIn = attendanceService.checkIn;
  const db = {};
  const received = [];
  attendanceService.checkIn = async (...args) => {
    received.push(...args);
    return { checkInTime: '2026-12-29T03:30:00.000Z', isLate: false, message: 'Checked in successfully' };
  };
  try {
    const res = responseRecorder();
    await attendanceController.checkIn({
      db,
      user: { companyId: 'company-a', employeeId: 'employee-a' },
      body: {
        timestamp: '2001-01-01T00:00:00.000Z',
        latitude: 28.6139,
        longitude: 77.209,
        ipAddress: '203.0.113.10',
      },
    }, res);
    assert.deepEqual(received, [db, 'company-a', 'employee-a']);
    assert.equal(res.statusCode, 201);
    assert.equal(res.body.success, true);
  } finally {
    attendanceService.checkIn = originalCheckIn;
  }
});

test('self-service check-out passes authenticated company and employee only', async () => {
  const originalCheckOut = attendanceService.checkOut;
  const db = {};
  const received = [];
  attendanceService.checkOut = async (...args) => {
    received.push(...args);
    return { checkOutTime: '2026-12-29T12:30:00.000Z', workingHours: '9.00', message: 'Checked out' };
  };
  try {
    const res = responseRecorder();
    await attendanceController.checkOut({
      db,
      user: { companyId: 'company-a', employeeId: 'employee-a' },
      body: { timestamp: '2001-01-01T00:00:00.000Z', latitude: 28.6139, longitude: 77.209 },
    }, res);
    assert.deepEqual(received, [db, 'company-a', 'employee-a']);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
  } finally {
    attendanceService.checkOut = originalCheckOut;
  }
});
