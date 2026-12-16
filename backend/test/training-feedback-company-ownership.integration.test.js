'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const DATABASE_URL = process.env.OPERATIONAL_RESTRICTED_TEST_DATABASE_URL;

test('training detail excludes feedback authored by another company employee under restricted PostgreSQL role', {
  skip: !DATABASE_URL && 'OPERATIONAL_RESTRICTED_TEST_DATABASE_URL is not configured',
}, async (t) => {
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });
  const trainingService = require('../modules/training/training.service');
  t.after(() => db.$disconnect());

  const companyA = await db.companies.create({ data: { name: 'Training Feedback Isolation A' } });
  const companyB = await db.companies.create({ data: { name: 'Training Feedback Isolation B' } });
  const employeeA = await db.employees.create({
    data: { company_id: companyA.id, employee_code: 'TRF-A-001', first_name: 'Asha', last_name: 'Rao', status: 'active' },
  });
  const employeeB = await db.employees.create({
    data: { company_id: companyB.id, employee_code: 'TRF-B-001', first_name: 'Bilal', last_name: 'Khan', status: 'active' },
  });
  const training = await db.trainings.create({
    data: {
      company_id: companyA.id,
      name: 'Company A feedback isolation',
      start_date: new Date('2026-12-01T00:00:00.000Z'),
      end_date: new Date('2026-12-02T00:00:00.000Z'),
      duration_hours: 2,
      status: 'completed',
    },
  });
  const feedbackA = await db.training_feedback.create({
    data: { training_id: training.id, employee_id: employeeA.id, overall_rating: 5, comments: 'Company A feedback' },
  });
  const feedbackB = await db.training_feedback.create({
    data: { training_id: training.id, employee_id: employeeB.id, overall_rating: 1, comments: 'Company B confidential feedback' },
  });

  t.after(async () => {
    await db.training_feedback.deleteMany({ where: { id: { in: [feedbackA.id, feedbackB.id] } } });
    await db.trainings.deleteMany({ where: { id: training.id } });
    await db.employees.deleteMany({ where: { id: { in: [employeeA.id, employeeB.id] } } });
    await db.companies.deleteMany({ where: { id: { in: [companyA.id, companyB.id] } } });
  });

  const detail = await trainingService.get(db, companyA.id, training.id);
  assert.deepEqual(detail.feedback.map((row) => row.id), [feedbackA.id]);
  assert.equal(detail.feedback.some((row) => row.comments === 'Company B confidential feedback'), false);
});
