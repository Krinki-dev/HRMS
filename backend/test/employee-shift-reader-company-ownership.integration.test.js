'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const DATABASE_URL = process.env.OPERATIONAL_RESTRICTED_TEST_DATABASE_URL;

test('Attendance and Leave ignore a corrupted cross-company employee shift assignment in PostgreSQL', {
  skip: !DATABASE_URL && 'OPERATIONAL_RESTRICTED_TEST_DATABASE_URL is not configured',
}, async (t) => {
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });
  const attendance = require('../modules/attendance/attendance.service');
  const leave = require('../modules/leave/leave.service');
  t.after(() => db.$disconnect());

  const companyA = await db.companies.create({ data: { name: 'Shift Reader Isolation A' } });
  const companyB = await db.companies.create({ data: { name: 'Shift Reader Isolation B' } });
  const employeeA = await db.employees.create({
    data: {
      company_id: companyA.id,
      employee_code: 'SHIFT-A-001',
      first_name: 'Asha',
      last_name: 'Rao',
      status: 'active',
    },
  });
  const shiftB = await db.shifts.create({
    data: {
      company_id: companyB.id,
      name: 'Company B All-Day Off Shift',
      start_time: '00:00',
      end_time: '08:00',
      late_grace_mins: 15,
      week_offs: '[0,1,2,3,4,5,6]',
      is_active: true,
    },
  });
  const corruptedAssignment = await db.employee_shifts.create({
    data: {
      employee_id: employeeA.id,
      shift_id: shiftB.id,
      effective_from: new Date('2026-01-01T00:00:00.000Z'),
    },
  });

  t.after(async () => {
    await db.attendance.deleteMany({ where: { employee_id: employeeA.id } });
    await db.employee_shifts.deleteMany({ where: { id: corruptedAssignment.id } });
    await db.employees.deleteMany({ where: { id: employeeA.id } });
    await db.shifts.deleteMany({ where: { id: shiftB.id } });
    await db.companies.deleteMany({ where: { id: { in: [companyA.id, companyB.id] } } });
  });

  await t.test('Attendance check-in does not use the foreign shift start time', async () => {
    const result = await attendance.checkIn(db, companyA.id, employeeA.id);
    assert.equal(result.isLate, false);
  });

  await t.test('Leave day calculation does not use the foreign shift week-offs', async () => {
    const result = await leave.calculateDays(db, companyA.id, employeeA.id, {
      fromDate: '2026-12-14',
      toDate: '2026-12-15',
      halfDay: false,
    });
    assert.equal(result.days, 2);
    assert.equal(result.workingDays, 2);
  });
});
