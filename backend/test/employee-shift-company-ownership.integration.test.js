'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const DATABASE_URL = process.env.OPERATIONAL_RESTRICTED_TEST_DATABASE_URL;

test('database rejects a foreign-company employee shift assignment and readers remain isolated', {
  skip: !DATABASE_URL && 'OPERATIONAL_RESTRICTED_TEST_DATABASE_URL not set',
}, async (t) => {
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });
  const attendanceService = require('../modules/attendance/attendance.service');
  const leaveService = require('../modules/leave/leave.service');

  let companyA;
  let companyB;
  let employeeA;
  let foreignShift;
  let assignment;
  t.after(async () => {
    if (employeeA) await db.attendance.deleteMany({ where: { employee_id: employeeA.id } }).catch(() => {});
    if (foreignShift) await db.shifts.deleteMany({ where: { id: foreignShift.id } }).catch(() => {});
    if (employeeA) await db.employees.deleteMany({ where: { id: employeeA.id } }).catch(() => {});
    if (companyA) await db.companies.deleteMany({ where: { id: companyA.id } }).catch(() => {});
    if (companyB) await db.companies.deleteMany({ where: { id: companyB.id } }).catch(() => {});
    await db.$disconnect();
  });

  companyA = await db.companies.create({ data: { name: `Shift Owner A ${Date.now()}` } });
  companyB = await db.companies.create({ data: { name: `Shift Owner B ${Date.now()}` } });
  employeeA = await db.employees.create({
    data: {
      company_id: companyA.id,
      employee_code: `SHIFT-A-${Date.now()}`,
      first_name: 'Company',
      last_name: 'A',
      status: 'active',
    },
  });
  foreignShift = await db.shifts.create({
    data: {
      company_id: companyB.id,
      name: `Foreign all-days-off shift ${Date.now()}`,
      start_time: '00:00',
      end_time: '01:00',
      total_hours: 1,
      week_offs: '[0,1,2,3,4,5,6]',
      is_active: true,
    },
  });
  await assert.rejects(
    () => db.employee_shifts.create({
      data: {
        company_id: companyA.id,
        employee_id: employeeA.id,
        shift_id: foreignShift.id,
        effective_from: new Date('2026-01-01T00:00:00.000Z'),
      },
    }),
    (error) => error.code === 'P2003',
  );

  await t.test('Leave working-day calculation does not consume Company B shift policy', async () => {
    const result = await leaveService.calculateDays(db, companyA.id, employeeA.id, {
      fromDate: '2027-03-01',
      toDate: '2027-03-01',
      halfDay: false,
    });
    assert.equal(result.days, 1, 'Monday remains a working day when the foreign shift is excluded');
    assert.equal(result.workingDays, 1);
  });

  await t.test('Attendance check-in/out ignore Company B shift timing and hours', async () => {
    const checkedIn = await attendanceService.checkIn(db, companyA.id, employeeA.id);
    assert.equal(checkedIn.isLate, false, 'foreign 00:00 shift timing must not mark Company A employee late');

    const today = (() => {
      const now = new Date();
      now.setMinutes(now.getMinutes() + 330);
      return now.toISOString().slice(0, 10);
    })();
    const record = await db.attendance.findFirst({
      where: { employee_id: employeeA.id, date: new Date(today) },
    });
    assert.ok(record?.check_in);
    await db.attendance.update({
      where: { id: record.id },
      data: { check_in: new Date(Date.now() - 3 * 60 * 60 * 1000) },
    });

    const checkedOut = await attendanceService.checkOut(db, companyA.id, employeeA.id);
    assert.equal(Number(checkedOut.overtimeHours), 0,
      'foreign 1-hour shift must not reduce Company A default scheduled hours');
  });
});
