'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const DATABASE_URL = process.env.OPERATIONAL_RESTRICTED_TEST_DATABASE_URL;

test('Recruitment interview assignments and feedback require active users from the same company', {
  skip: !DATABASE_URL && 'OPERATIONAL_RESTRICTED_TEST_DATABASE_URL is not configured',
}, async (t) => {
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });
  const recruitment = require('../modules/recruitment/recruitment.service');
  t.after(() => db.$disconnect());

  const companyA = await db.companies.create({ data: { name: 'Recruitment Interviewer A' } });
  const companyB = await db.companies.create({ data: { name: 'Recruitment Interviewer B' } });
  const roleA = await db.roles.create({ data: { company_id: companyA.id, name: 'Recruitment Role A', permissions: '[]' } });
  const roleB = await db.roles.create({ data: { company_id: companyB.id, name: 'Recruitment Role B', permissions: '[]' } });
  const userA = await db.users.create({
    data: { company_id: companyA.id, role_id: roleA.id, email: 'recruitment-interviewer-a@example.test', password_hash: 'test-only-hash' },
  });
  const userB = await db.users.create({
    data: { company_id: companyB.id, role_id: roleB.id, email: 'recruitment-interviewer-b@example.test', password_hash: 'test-only-hash' },
  });
  const requisitionA = await db.job_requisitions.create({
    data: { company_id: companyA.id, job_title: 'Company A role', status: 'approved' },
  });
  const jobA = await db.job_postings.create({
    data: { company_id: companyA.id, requisition_id: requisitionA.id, status: 'active' },
  });
  const candidateA = await db.candidates.create({
    data: { company_id: companyA.id, job_id: jobA.id, first_name: 'Asha', last_name: 'Rao' },
  });

  let validInterview;
  let corruptedInterview;
  t.after(async () => {
    const interviewIds = [validInterview?.id, corruptedInterview?.id].filter(Boolean);
    await db.interview_feedback.deleteMany({ where: { interview_id: { in: interviewIds } } });
    await db.interviews.deleteMany({ where: { id: { in: interviewIds } } });
    await db.candidate_stage_history.deleteMany({ where: { candidate_id: candidateA.id } });
    await db.candidates.deleteMany({ where: { id: candidateA.id } });
    await db.job_postings.deleteMany({ where: { id: jobA.id } });
    await db.job_requisitions.deleteMany({ where: { id: requisitionA.id } });
    await db.users.deleteMany({ where: { id: { in: [userA.id, userB.id] } } });
    await db.roles.deleteMany({ where: { id: { in: [roleA.id, roleB.id] } } });
    await db.companies.deleteMany({ where: { id: { in: [companyA.id, companyB.id] } } });
  });

  await t.test('scheduling and updating reject a foreign-company interviewer', async () => {
    await assert.rejects(
      () => recruitment.scheduleInterview(db, companyA.id, {
        candidateId: candidateA.id,
        scheduledAt: new Date('2026-12-21T10:00:00.000Z'),
        interviewerIds: [userB.id],
      }),
      { message: 'INTERVIEWER_NOT_ASSIGNED' },
    );
    assert.equal(await db.interviews.count({ where: { candidate_id: candidateA.id } }), 0);

    validInterview = await recruitment.scheduleInterview(db, companyA.id, {
      candidateId: candidateA.id,
      scheduledAt: new Date('2026-12-21T10:00:00.000Z'),
      interviewerIds: [userA.id],
    });
    assert.deepEqual(JSON.parse(validInterview.interviewer_ids), [userA.id]);

    await assert.rejects(
      () => recruitment.updateInterview(db, companyA.id, validInterview.id, { interviewerIds: [userB.id] }),
      { message: 'INTERVIEWER_NOT_ASSIGNED' },
    );
    const unchanged = await db.interviews.findUnique({
      where: { id: validInterview.id },
      select: { interviewer_ids: true },
    });
    assert.deepEqual(JSON.parse(unchanged.interviewer_ids), [userA.id]);
  });


  await t.test('detail and list hide feedback authored by a foreign-company user on a Company A interview', async () => {
    await db.interview_feedback.create({
      data: {
        interview_id: validInterview.id,
        interviewer_id: userB.id,
        overall_rating: 1,
        comments: 'Company B private feedback',
      },
    });

    const detail = await recruitment.getInterview(db, companyA.id, validInterview.id);
    assert.equal(detail.feedback.some((row) => row.interviewer_id === userB.id), false);

    const list = await recruitment.listInterviews(db, companyA.id);
    const listed = list.find((row) => row.id === validInterview.id);
    assert.ok(listed);
    assert.equal(listed.feedback.some((row) => row.interviewer_id === userB.id), false);
  });

  await t.test('feedback rejects a foreign user even if a legacy interview row names that user', async () => {
    corruptedInterview = await db.interviews.create({
      data: {
        candidate_id: candidateA.id,
        scheduled_at: new Date('2026-12-22T10:00:00.000Z'),
        interviewer_ids: JSON.stringify([userB.id]),
        status: 'scheduled',
      },
    });

    await assert.rejects(
      () => recruitment.submitFeedback(db, companyA.id, corruptedInterview.id, userB.id, { overallRating: 5 }),
      { message: 'INTERVIEWER_NOT_ASSIGNED' },
    );
    assert.equal(await db.interview_feedback.count({ where: { interview_id: corruptedInterview.id } }), 0);

    const accepted = await recruitment.submitFeedback(db, companyA.id, validInterview.id, userA.id, { overallRating: 4 });
    assert.equal(accepted.interviewer_id, userA.id);
  });
});
