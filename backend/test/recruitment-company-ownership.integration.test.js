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
  const actorRole = await db.roles.create({ data: { company_id: companyA.id, name: 'Recruitment Actor', permissions: '{}' } });
  const actor = await db.users.create({ data: { company_id: companyA.id, role_id: actorRole.id, name: 'Recruitment Actor', email: 'recruitment-actor@example.test', password_hash: 'test-only-hash' } });
  const branchB = await db.branches.create({ data: { company_id: companyB.id, name: 'Recruitment Branch B' } });

  let requisitionA;
  t.after(async () => {
    await db.job_requisitions.deleteMany({ where: { company_id: { in: [companyA.id, companyB.id] } } });
    await db.users.deleteMany({ where: { id: actor.id } });
    await db.roles.deleteMany({ where: { id: actorRole.id } });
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
        () => recruitment.createRequisition(db, companyA.id, actor.id, {
          jobTitle: 'Must reject foreign reference',
          [field]: value,
        }),
        { message: 'REQUISITION_ORG_ASSIGNMENT_INVALID' },
      );
    }
    const rows = await db.job_requisitions.count({ where: { company_id: companyA.id } });
    assert.equal(rows, 0);
  });

  await t.test('approval and posting revalidate legacy requisitions with corrupted foreign references', async () => {
    const corruptApproval = await db.job_requisitions.create({
      data: {
        company_id: companyA.id,
        job_title: 'Legacy foreign department requisition',
        department_id: departmentB.id,
        status: 'pending_approval',
      },
    });
    await assert.rejects(
      () => recruitment.approveRequisition(db, companyA.id, corruptApproval.id, actor.id),
      { message: 'REQUISITION_ORG_ASSIGNMENT_INVALID' },
    );

    const corruptPosting = await db.job_requisitions.create({
      data: {
        company_id: companyA.id,
        job_title: 'Legacy foreign branch requisition',
        branch_id: branchB.id,
        status: 'approved',
      },
    });
    await assert.rejects(
      () => recruitment.postJob(db, companyA.id, { requisitionId: corruptPosting.id }),
      { message: 'REQUISITION_ORG_ASSIGNMENT_INVALID' },
    );

    const unchanged = await db.job_requisitions.findMany({
      where: { id: { in: [corruptApproval.id, corruptPosting.id] } },
      select: { id: true, status: true },
      orderBy: { id: 'asc' },
    });
    assert.equal(unchanged.length, 2);
    assert.ok(unchanged.every((row) => row.status === 'pending_approval' || row.status === 'approved'));
    assert.equal(await db.job_postings.count({ where: { requisition_id: corruptPosting.id } }), 0);
  });

  await t.test('same-company references are accepted and foreign updates leave the row unchanged', async () => {
    requisitionA = await recruitment.createRequisition(db, companyA.id, actor.id, {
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
