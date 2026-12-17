'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const DATABASE_URL = process.env.OPERATIONAL_RESTRICTED_TEST_DATABASE_URL;

test('settings shift and holiday operations are scoped to the authenticated company', {
  skip: !DATABASE_URL && 'OPERATIONAL_RESTRICTED_TEST_DATABASE_URL is not configured',
}, async (t) => {
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });
  const settings = require('../modules/settings/settings.service');
  t.after(() => db.$disconnect());

  const companyA = await db.companies.create({ data: { name: 'Settings Isolation A' } });
  const companyB = await db.companies.create({ data: { name: 'Settings Isolation B' } });
  const departmentA = await db.departments.create({
    data: { company_id: companyA.id, name: 'Company A Department' },
  });
  const employeeB = await db.employees.create({
    data: { company_id: companyB.id, department_id: departmentA.id, employee_code: 'SET-B-001', first_name: 'Bilal', last_name: 'Khan', status: 'active' },
  });
  const shiftA = await db.shifts.create({
    data: { company_id: companyA.id, name: 'A Shift', start_time: '09:00', end_time: '18:00' },
  });
  const shiftB = await db.shifts.create({
    data: { company_id: companyB.id, name: 'B Shift', start_time: '10:00', end_time: '19:00' },
  });
  const holidayB = await db.holidays.create({
    data: { company_id: companyB.id, name: 'B Holiday', date: new Date('2026-12-25T00:00:00.000Z'), type: 'public', year: 2026 },
  });

  t.after(async () => {
    await db.employee_shifts.deleteMany({ where: { shift_id: { in: [shiftA.id, shiftB.id] } } });
    await db.holidays.deleteMany({ where: { id: holidayB.id } });
    await db.shifts.deleteMany({ where: { id: { in: [shiftA.id, shiftB.id] } } });
    await db.employees.deleteMany({ where: { id: employeeB.id } });
    await db.departments.deleteMany({ where: { id: departmentA.id } });
    await db.companies.deleteMany({ where: { id: { in: [companyA.id, companyB.id] } } });
  });

  const departments = await settings.listDepartments(db, companyA.id);
  assert.equal(departments.find((department) => department.id === departmentA.id)._count.employees, 0);
  await settings.deleteDepartment(db, companyA.id, departmentA.id);
  const deletedDepartment = await db.departments.findUnique({
    where: { id: departmentA.id },
    select: { deleted_at: true },
  });
  assert.ok(deletedDepartment.deleted_at, 'a foreign-company employee must not block Company A department removal');

  const shifts = await settings.listShifts(db, companyA.id);
  assert.deepEqual(shifts.map((shift) => shift.id), [shiftA.id]);
  await assert.rejects(
    () => settings.updateShift(db, companyA.id, shiftB.id, { name: 'Changed by A' }),
    { message: 'NOT_FOUND' },
  );
  await assert.rejects(
    () => settings.assignShift(db, companyA.id, shiftA.id, { employeeIds: [employeeB.id], effectiveFrom: new Date('2026-12-01T00:00:00.000Z') }),
    { message: 'NOT_FOUND' },
  );
  const holidays = await settings.listHolidays(db, companyA.id, 2026);
  assert.equal(holidays.some((holiday) => holiday.id === holidayB.id), false);
  await assert.rejects(() => settings.deleteHoliday(db, companyA.id, holidayB.id), { message: 'NOT_FOUND' });
});
