'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const DATABASE_URL = process.env.OPERATIONAL_RESTRICTED_TEST_DATABASE_URL;

test('Employee Shift Swap overrides enforce same-company Employee, Shift and request references', {
  skip: !DATABASE_URL && 'OPERATIONAL_RESTRICTED_TEST_DATABASE_URL is not configured',
}, async (t) => {
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });
  t.after(() => db.$disconnect());

  const companyA = await db.companies.create({ data: { name: 'Shift Override Company A' } });
  const companyB = await db.companies.create({ data: { name: 'Shift Override Company B' } });
  const [employeeA, employeeA2, employeeB] = await Promise.all([
    db.employees.create({ data: { company_id: companyA.id, employee_code: 'OVR-A-001', first_name: 'Asha', last_name: 'Rao', status: 'active' } }),
    db.employees.create({ data: { company_id: companyA.id, employee_code: 'OVR-A-002', first_name: 'Amit', last_name: 'Rao', status: 'active' } }),
    db.employees.create({ data: { company_id: companyB.id, employee_code: 'OVR-B-001', first_name: 'Bilal', last_name: 'Khan', status: 'active' } }),
  ]);
  const [shiftA, shiftA2, shiftB] = await Promise.all([
    db.shifts.create({ data: { company_id: companyA.id, name: 'A Morning', start_time: '09:00', end_time: '18:00' } }),
    db.shifts.create({ data: { company_id: companyA.id, name: 'A Evening', start_time: '10:00', end_time: '19:00' } }),
    db.shifts.create({ data: { company_id: companyB.id, name: 'B Shift', start_time: '08:00', end_time: '17:00' } }),
  ]);
  const shiftDate = new Date('2027-01-05T00:00:00.000Z');
  const request = await db.shift_swap_requests.create({
    data: {
      company_id: companyA.id,
      requester_employee_id: employeeA.id,
      target_employee_id: employeeA2.id,
      requester_shift_id: shiftA.id,
      target_shift_id: shiftA2.id,
      shift_date: shiftDate,
      status: 'approved',
    },
  });
  const validOverride = await db.employee_shift_overrides.create({
    data: {
      company_id: companyA.id,
      employee_id: employeeA.id,
      shift_id: shiftA2.id,
      shift_date: shiftDate,
      shift_swap_request_id: request.id,
    },
  });

  t.after(async () => {
    await db.employee_shift_overrides.deleteMany({ where: { id: validOverride.id } });
    await db.shift_swap_requests.deleteMany({ where: { id: request.id } });
    await db.employees.deleteMany({ where: { id: { in: [employeeA.id, employeeA2.id, employeeB.id] } } });
    await db.shifts.deleteMany({ where: { id: { in: [shiftA.id, shiftA2.id, shiftB.id] } } });
    await db.companies.deleteMany({ where: { id: { in: [companyA.id, companyB.id] } } });
  });

  await assert.rejects(
    () => db.employee_shift_overrides.create({
      data: {
        company_id: companyA.id,
        employee_id: employeeA2.id,
        shift_id: shiftB.id,
        shift_date: new Date('2027-01-06T00:00:00.000Z'),
        shift_swap_request_id: request.id,
      },
    }),
    (error) => error.code === 'P2003',
  );
  await assert.rejects(
    () => db.employee_shift_overrides.create({
      data: {
        company_id: companyB.id,
        employee_id: employeeB.id,
        shift_id: shiftB.id,
        shift_date: shiftDate,
        shift_swap_request_id: request.id,
      },
    }),
    (error) => error.code === 'P2003',
  );
  await assert.rejects(
    () => db.employee_shift_overrides.create({
      data: {
        company_id: companyA.id,
        employee_id: employeeB.id,
        shift_id: shiftA2.id,
        shift_date: shiftDate,
        shift_swap_request_id: request.id,
      },
    }),
    (error) => error.code === 'P2003',
  );

  const persisted = await db.employee_shift_overrides.findUnique({ where: { id: validOverride.id } });
  assert.equal(persisted.company_id, companyA.id);
  assert.equal(persisted.employee_id, employeeA.id);
  assert.equal(persisted.shift_id, shiftA2.id);
});
