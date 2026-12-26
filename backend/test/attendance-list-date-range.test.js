'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const attendanceService = require('../modules/attendance/attendance.service');

test('attendance list applies an inclusive from/to date range within the authenticated company', async () => {
  let args;
  const db = { attendance: { findMany: async (query) => { args = query; return []; } } };

  await attendanceService.list(db, 'company-a', {
    employeeId: 'employee-a',
    from: '2026-12-21',
    to: '2026-12-27',
    limit: 7,
  });

  assert.deepEqual(args.where, {
    employee: { company_id: 'company-a' },
    employee_id: 'employee-a',
    date: {
      gte: new Date('2026-12-21T00:00:00.000Z'),
      lt: new Date('2026-12-28T00:00:00.000Z'),
    },
  });
  assert.equal(args.take, 7);
});

test('attendance list rejects partial, malformed, reversed and conflicting date ranges', async () => {
  const db = { attendance: { findMany: async () => [] } };
  const invalidQueries = [
    { from: '2026-12-21' },
    { to: '2026-12-27' },
    { from: '2026-02-30', to: '2026-03-02' },
    { from: '2026-12-28', to: '2026-12-27' },
    { from: '2026-12-21', to: '2026-12-27', date: '2026-12-25' },
    { from: '2026-12-21', to: '2026-12-27', month: '12', year: '2026' },
  ];

  for (const query of invalidQueries) {
    await assert.rejects(attendanceService.list(db, 'company-a', query), { message: 'INVALID_DATE_RANGE' });
  }
});
