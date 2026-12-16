'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const DATABASE_URL = process.env.OPERATIONAL_RESTRICTED_TEST_DATABASE_URL;

test('recruitment requisitions reject foreign-company department, designation and branch references', {
  skip: !DATABASE_URL && 'OPERATIONAL_RESTRICTED_TEST_DATABASE_URL is not configured',
}, async (t) => {
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });
  const recruitment = require('../modules/recruitment/recruitment.service');
  t.after(() => db.$disconnect());

  const companyA = await db.companies.create({ data: { name: 'Recruitment Reference A' } });
  const companyB = await db.companies.create({ data: { name: 'Recruitment Reference B' } });
  const departmentA = await db.departments.create({ data: { company_id: companyA.id, name: 'Recruitment Department A' } });
  const departmentB = await db.departments.create({ data: { company_id: companyB.id, name: 'Recruitment Department B' } });
  const designationA = await db.designations.create({ data: { company_id: companyA.id, name: 'Recruitment Designation A' } });
  const designationB = await db.designations.create({ data: { company_id: companyB.id, name: 'Recruitment Designation B' } });
  const branchA = await db.branches.create({ data: { company_id: companyA.id, name: 'Recruitment Branch A' } });
  const branchB = await db.branches.create({ data: { company_id: companyB.id, name: 'Recruitment Branch B' } });

  let requisitionA;
  t.after(async () => {
    await db.job_requisitions.deleteMany({ where: { company_id: { in: [companyA.id, companyB.id] } } });
    await db.branches.deleteMany({ where: { id: { in: [branchA.id, branchB.id] } } });
    await db.designations.deleteMany({ where: { id: { in: [designationA.id, designationB.id] } } });
    await db.departments.deleteMany({ where: { id: { in: [departmentA.id, departmentB.id] } } });
    await db.companies.deleteMany({ where: { id: { in: [companyA.id, companyB.id] } } });
  });

  await t.test('create rejects every foreign organization reference', async () => {
    for (const [field, value] of [
      ['departmentId', departmentB.id],
      ['designationId', designationB.id],
      ['branchId', branchB.id],
    ]) {
      await assert.rejects(
        () => recruitment.createRequisition(db, companyA.id, 'recruitment-test-user', {
          jobTitle: 'Must reject foreign reference',
          [field]: value,
        }),
        { message: 'REQUISITION_ORG_ASSIGNMENT_INVALID' },
      );
    }
    const rows = await db.job_requisitions.count({ where: { company_id: companyA.id } });
    assert.equal(rows, 0);
  });

  await t.test('same-company references are accepted and foreign updates leave the row unchanged', async () => {
    requisitionA = await recruitment.createRequisition(db, companyA.id, 'recruitment-test-user', {
      jobTitle: 'Company A requisition',
      departmentId: departmentA.id,
      designationId: designationA.id,
      branchId: branchA.id,
    });
    assert.equal(requisitionA.company_id, companyA.id);

    for (const [field, value] of [
      ['departmentId', departmentB.id],
      ['designationId', designationB.id],
      ['branchId', branchB.id],
    ]) {
      await assert.rejects(
        () => recruitment.updateRequisition(db, companyA.id, requisitionA.id, { [field]: value }),
        { message: 'REQUISITION_ORG_ASSIGNMENT_INVALID' },
      );
    }

    const unchanged = await db.job_requisitions.findUnique({
      where: { id: requisitionA.id },
      select: { department_id: true, designation_id: true, branch_id: true },
    });
    assert.equal(unchanged.department_id, departmentA.id);
    assert.equal(unchanged.designation_id, designationA.id);
    assert.equal(unchanged.branch_id, branchA.id);
  });
});
