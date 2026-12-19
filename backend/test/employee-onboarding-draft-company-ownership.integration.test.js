'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const DATABASE_URL = process.env.OPERATIONAL_RESTRICTED_TEST_DATABASE_URL;

test('employee onboarding drafts cannot link an employee from another company in shared PostgreSQL', {
  skip: !DATABASE_URL && 'OPERATIONAL_RESTRICTED_TEST_DATABASE_URL is not configured',
}, async (t) => {
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });
  const { draftService } = require('../modules/employees/employees.extended.service');
  t.after(() => db.$disconnect());

  const companyA = await db.companies.create({ data: { name: 'Onboarding Draft Isolation A' } });
  const companyB = await db.companies.create({ data: { name: 'Onboarding Draft Isolation B' } });
  const employeeA = await db.employees.create({
    data: {
      company_id: companyA.id,
      employee_code: 'DRAFT-A-001',
      first_name: 'Asha',
      last_name: 'Rao',
      status: 'active',
    },
  });
  const employeeB = await db.employees.create({
    data: {
      company_id: companyB.id,
      employee_code: 'DRAFT-B-001',
      first_name: 'Bilal',
      last_name: 'Khan',
      status: 'active',
    },
  });
  const draftA = await db.employee_onboarding_draft.create({
    data: {
      company_id: companyA.id,
      created_by: 'restricted-role-onboarding-test',
      completed_steps: '[]',
      expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000),
    },
  });

  t.after(async () => {
    await db.employee_onboarding_draft.deleteMany({ where: { id: draftA.id } });
    await db.employees.deleteMany({ where: { id: { in: [employeeA.id, employeeB.id] } } });
    await db.companies.deleteMany({ where: { id: { in: [companyA.id, companyB.id] } } });
  });

  await t.test('malformed employee UUID is rejected before Prisma receives it', async () => {
    await assert.rejects(
      () => draftService.saveStep(db, companyA.id, draftA.id, 3, { personal: { firstName: 'Invalid' } }, 'not-a-uuid'),
      { message: 'INVALID_EMPLOYEE_ID' },
    );
    const unchanged = await db.employee_onboarding_draft.findUnique({
      where: { id: draftA.id },
      select: { employee_id: true, step3_data: true, completed_steps: true },
    });
    assert.equal(unchanged.employee_id, null);
    assert.equal(unchanged.step3_data, null);
    assert.equal(unchanged.completed_steps, '[]');
  });

  await t.test('Company A cannot attach Company B employee to its draft', async () => {
    await assert.rejects(
      () => draftService.saveStep(db, companyA.id, draftA.id, 3, { personal: { firstName: 'Foreign' } }, employeeB.id),
      { message: 'NOT_FOUND' },
    );

    const unchanged = await db.employee_onboarding_draft.findUnique({
      where: { id: draftA.id },
      select: { employee_id: true, step3_data: true, completed_steps: true },
    });
    assert.equal(unchanged.employee_id, null);
    assert.equal(unchanged.step3_data, null);
    assert.equal(unchanged.completed_steps, '[]');
  });

  await t.test('Company A can attach its own active employee to its draft', async () => {
    const result = await draftService.saveStep(
      db,
      companyA.id,
      draftA.id,
      3,
      { personal: { firstName: 'Asha' } },
      employeeA.id,
    );
    assert.equal(result.saved, true);

    const saved = await db.employee_onboarding_draft.findUnique({
      where: { id: draftA.id },
      select: { employee_id: true, step3_data: true, completed_steps: true },
    });
    assert.equal(saved.employee_id, employeeA.id);
    assert.deepEqual(JSON.parse(saved.step3_data), { personal: { firstName: 'Asha' } });
    assert.deepEqual(JSON.parse(saved.completed_steps), [3]);
  });
});
