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
  const designationA = await db.designations.create({
    data: { company_id: companyA.id, name: 'Company A Designation' },
  });
  const branchA = await db.branches.create({
    data: { company_id: companyA.id, name: 'Company A Branch' },
  });
  const employeeB = await db.employees.create({
    data: {
      company_id: companyB.id,
      department_id: departmentA.id,
      designation_id: designationA.id,
      branch_id: branchA.id,
      employee_code: 'SET-B-001',
      first_name: 'Bilal',
      last_name: 'Khan',
      status: 'active',
    },
  });
  const shiftA = await db.shifts.create({
    data: { company_id: companyA.id, name: 'A Shift', start_time: '09:00', end_time: '18:00' },
  });
  const shiftB = await db.shifts.create({
    data: { company_id: companyB.id, name: 'B Shift', start_time: '10:00', end_time: '19:00' },
  });
  const foreignShiftAssignment = await db.employee_shifts.create({
    data: {
      company_id: companyB.id,
      employee_id: employeeB.id,
      shift_id: shiftB.id,
      effective_from: new Date('2026-12-01T00:00:00.000Z'),
    },
  });
  const holidayB = await db.holidays.create({
    data: { company_id: companyB.id, name: 'B Holiday', date: new Date('2026-12-25T00:00:00.000Z'), type: 'public', year: 2026 },
  });

  t.after(async () => {
    await db.employee_shifts.deleteMany({ where: { id: foreignShiftAssignment.id } });
    await db.holidays.deleteMany({ where: { id: holidayB.id } });
    await db.employees.deleteMany({ where: { id: employeeB.id } });
    await db.shifts.deleteMany({ where: { id: { in: [shiftA.id, shiftB.id] } } });
    await db.branches.deleteMany({ where: { id: branchA.id } });
    await db.designations.deleteMany({ where: { id: designationA.id } });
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
  assert.equal(shifts[0].employeeCount, 0, 'a foreign employee shift assignment must not affect Company A count');

  const designations = await settings.listDesignations(db, companyA.id);
  assert.equal(designations.find((row) => row.id === designationA.id)._count.employees, 0);
  const branches = await settings.listBranches(db, companyA.id);
  assert.equal(branches.find((row) => row.id === branchA.id)._count.employees, 0);
  await assert.rejects(
    () => settings.updateShift(db, companyA.id, shiftB.id, { name: 'Changed by A' }, { userId: 'manager-a' }),
    { message: 'NOT_FOUND' },
  );
  await assert.rejects(
    () => settings.assignShift(db, companyA.id, shiftA.id, { employeeIds: [employeeB.id], effectiveFrom: '2026-12-01' }, { userId: 'not-used-for-foreign-employee', operationalUser: { role: { name: 'HR Admin', is_system: true } } }),
    { message: 'NOT_FOUND' },
  );

  await settings.deleteShift(db, companyA.id, shiftA.id, { userId: 'manager-a' });
  await settings.deleteDesignation(db, companyA.id, designationA.id);
  await settings.deleteBranch(db, companyA.id, branchA.id);
  const [deletedShift, deletedDesignation, deletedBranch] = await Promise.all([
    db.shifts.findUnique({ where: { id: shiftA.id }, select: { deleted_at: true } }),
    db.designations.findUnique({ where: { id: designationA.id }, select: { deleted_at: true } }),
    db.branches.findUnique({ where: { id: branchA.id }, select: { deleted_at: true } }),
  ]);
  assert.ok(deletedShift.deleted_at, 'foreign employee assignment must not block Company A shift deletion');
  assert.ok(deletedDesignation.deleted_at, 'foreign designation reference must not block Company A designation deletion');
  assert.ok(deletedBranch.deleted_at, 'foreign branch reference must not block Company A branch deletion');
  const holidays = await settings.listHolidays(db, companyA.id, 2026);
  assert.equal(holidays.some((holiday) => holiday.id === holidayB.id), false);
  await assert.rejects(() => settings.deleteHoliday(db, companyA.id, holidayB.id), { message: 'NOT_FOUND' });
});
