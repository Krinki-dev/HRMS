'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const DATABASE_URL = process.env.OPERATIONAL_RESTRICTED_TEST_DATABASE_URL;

test('Training and Asset creation reject foreign scalar parent references under the restricted Operational role', {
  skip: !DATABASE_URL && 'OPERATIONAL_RESTRICTED_TEST_DATABASE_URL is not configured',
}, async (t) => {
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });
  const trainingService = require('../modules/training/training.service');
  const assetsService = require('../modules/assets/assets.service');

  const suffix = Date.now();
  let companyA;
  let companyB;
  let employeeA;
  let employeeB;
  let departmentA;
  let departmentB;
  let branchA;
  let branchB;
  let trainingA;
  let assetA;

  t.after(async () => {
    if (trainingA) await db.trainings.deleteMany({ where: { id: trainingA.id } }).catch(() => {});
    if (assetA) await db.assets.deleteMany({ where: { id: assetA.id } }).catch(() => {});
    if (departmentA || departmentB) {
      await db.departments.deleteMany({ where: { id: { in: [departmentA?.id, departmentB?.id].filter(Boolean) } } }).catch(() => {});
    }
    if (branchA || branchB) {
      await db.branches.deleteMany({ where: { id: { in: [branchA?.id, branchB?.id].filter(Boolean) } } }).catch(() => {});
    }
    if (employeeA || employeeB) {
      await db.employees.deleteMany({ where: { id: { in: [employeeA?.id, employeeB?.id].filter(Boolean) } } }).catch(() => {});
    }
    if (companyA) await db.companies.deleteMany({ where: { id: companyA.id } }).catch(() => {});
    if (companyB) await db.companies.deleteMany({ where: { id: companyB.id } }).catch(() => {});
    await db.$disconnect();
  });

  companyA = await db.companies.create({ data: { name: `Scalar Parent A ${suffix}` } });
  companyB = await db.companies.create({ data: { name: `Scalar Parent B ${suffix}` } });
  employeeA = await db.employees.create({
    data: { company_id: companyA.id, employee_code: `SCALAR-A-${suffix}`, first_name: 'Asha', last_name: 'Rao', status: 'active' },
  });
  employeeB = await db.employees.create({
    data: { company_id: companyB.id, employee_code: `SCALAR-B-${suffix}`, first_name: 'Bilal', last_name: 'Khan', status: 'active' },
  });
  departmentA = await db.departments.create({ data: { company_id: companyA.id, name: `Department A ${suffix}` } });
  departmentB = await db.departments.create({ data: { company_id: companyB.id, name: `Department B ${suffix}` } });
  branchA = await db.branches.create({ data: { company_id: companyA.id, name: `Branch A ${suffix}` } });
  branchB = await db.branches.create({ data: { company_id: companyB.id, name: `Branch B ${suffix}` } });

  await t.test('Training rejects a foreign trainer and foreign target department; same-company references succeed', async () => {
    await assert.rejects(
      trainingService.create(db, companyA.id, {
        name: 'Foreign trainer must fail',
        trainerEmpId: employeeB.id,
        startDate: '2027-01-10',
      }),
      { message: 'NOT_FOUND' },
    );
    await assert.rejects(
      trainingService.create(db, companyA.id, {
        name: 'Foreign department must fail',
        trainerEmpId: employeeA.id,
        targetDeptId: departmentB.id,
        startDate: '2027-01-10',
      }),
      { message: 'NOT_FOUND' },
    );

    trainingA = await trainingService.create(db, companyA.id, {
      name: 'Same-company training',
      trainerEmpId: employeeA.id,
      targetDeptId: departmentA.id,
      startDate: '2027-01-10',
    });
    assert.equal(trainingA.company_id, companyA.id);
    assert.equal(trainingA.trainer_employee_id, employeeA.id);
    assert.equal(trainingA.target_dept_id, departmentA.id);
  });

  await t.test('Asset rejects a foreign branch; same-company branch succeeds', async () => {
    await assert.rejects(
      assetsService.create(db, companyA.id, {
        name: 'Foreign branch asset must fail',
        category: 'laptop',
        branchId: branchB.id,
      }),
      { message: 'NOT_FOUND' },
    );

    assetA = await assetsService.create(db, companyA.id, {
      name: 'Same-company asset',
      category: 'laptop',
      branchId: branchA.id,
    });
    assert.equal(assetA.company_id, companyA.id);
    assert.equal(assetA.branch_id, branchA.id);
  });
});
