'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const DATABASE_URL = process.env.OPERATIONAL_RESTRICTED_TEST_DATABASE_URL;

test('training nominations and attendance cannot reference another company employee', {
  skip: !DATABASE_URL && 'OPERATIONAL_RESTRICTED_TEST_DATABASE_URL is not configured',
}, async (t) => {
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });
  const trainingService = require('../modules/training/training.service');
  t.after(() => db.$disconnect());

  const companyA = await db.companies.create({ data: { name: 'Training Isolation A' } });
  const companyB = await db.companies.create({ data: { name: 'Training Isolation B' } });
  const employeeA = await db.employees.create({
    data: { company_id: companyA.id, employee_code: 'TRAIN-A-001', first_name: 'Asha', last_name: 'Rao', status: 'active' },
  });
  const employeeB = await db.employees.create({
    data: { company_id: companyB.id, employee_code: 'TRAIN-B-001', first_name: 'Bilal', last_name: 'Khan', status: 'active' },
  });
  const departmentA = await db.departments.create({ data: { company_id: companyA.id, name: 'Training Department A' } });
  const departmentB = await db.departments.create({ data: { company_id: companyB.id, name: 'Training Department B' } });
  const training = await db.trainings.create({
    data: {
      company_id: companyA.id,
      name: 'Company A training',
      start_date: new Date('2026-12-01T00:00:00.000Z'),
      end_date: new Date('2026-12-02T00:00:00.000Z'),
      duration_hours: 2,
      status: 'scheduled',
    },
  });
  const nominationA = await db.training_nominations.create({
    data: { training_id: training.id, employee_id: employeeA.id, status: 'nominated' },
  });
  const nominationB = await db.training_nominations.create({
    data: { training_id: training.id, employee_id: employeeB.id, status: 'nominated' },
  });

  t.after(async () => {
    await db.training_nominations.deleteMany({ where: { id: { in: [nominationA.id, nominationB.id] } } });
    await db.trainings.deleteMany({ where: { company_id: companyA.id } });
    await db.departments.deleteMany({ where: { id: { in: [departmentA.id, departmentB.id] } } });
    await db.employees.deleteMany({ where: { id: { in: [employeeA.id, employeeB.id] } } });
    await db.companies.deleteMany({ where: { id: { in: [companyA.id, companyB.id] } } });
  });

  const nominations = await trainingService.listNominations(db, companyA.id, training.id);
  assert.deepEqual(nominations.map((row) => row.employee_id), [employeeA.id]);

  await assert.rejects(
    () => trainingService.nominate(db, companyA.id, training.id, { employeeIds: [employeeB.id], nominatedBy: 'test-admin' }),
    { message: 'NOT_FOUND' },
  );
  await assert.rejects(
    () => trainingService.removeNomination(db, companyA.id, training.id, employeeB.id),
    { message: 'NOT_FOUND' },
  );
  await assert.rejects(
    () => trainingService.markAttendance(db, companyA.id, training.id, [{ employeeId: employeeB.id, status: 'present' }]),
    { message: 'NOT_FOUND' },
  );
});
