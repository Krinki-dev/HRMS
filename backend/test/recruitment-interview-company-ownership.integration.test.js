'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const DATABASE_URL = process.env.OPERATIONAL_RESTRICTED_TEST_DATABASE_URL;

test('recruitment interviews, feedback and offers cannot cross company boundaries in PostgreSQL', {
  skip: !DATABASE_URL && 'OPERATIONAL_RESTRICTED_TEST_DATABASE_URL is not configured',
}, async (t) => {
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });
  const recruitment = require('../modules/recruitment/recruitment.service');
  t.after(() => db.$disconnect());

  const companyA = await db.companies.create({ data: { name: 'Recruitment Interview Isolation A' } });
  const companyB = await db.companies.create({ data: { name: 'Recruitment Interview Isolation B' } });
  const requisitionB = await db.job_requisitions.create({
    data: { company_id: companyB.id, job_title: 'Company B role', status: 'approved' },
  });
  const jobB = await db.job_postings.create({
    data: { company_id: companyB.id, requisition_id: requisitionB.id, status: 'active' },
  });
  const candidateB = await db.candidates.create({
    data: {
      company_id: companyB.id,
      job_id: jobB.id,
      first_name: 'Bilal',
      last_name: 'Khan',
      stage: 'interview',
    },
  });
  const interviewB = await db.interviews.create({
    data: {
      candidate_id: candidateB.id,
      scheduled_at: new Date('2026-12-20T10:00:00.000Z'),
      interviewer_ids: JSON.stringify(['company-a-interviewer']),
      status: 'scheduled',
    },
  });
  const offerB = await db.offers.create({
    data: { candidate_id: candidateB.id, offered_ctc: 5000000, status: 'generated' },
  });

  t.after(async () => {
    await db.interview_feedback.deleteMany({ where: { interview_id: interviewB.id } });
    await db.offers.deleteMany({ where: { id: offerB.id } });
    await db.interviews.deleteMany({ where: { id: interviewB.id } });
    await db.candidates.deleteMany({ where: { id: candidateB.id } });
    await db.job_postings.deleteMany({ where: { id: jobB.id } });
    await db.job_requisitions.deleteMany({ where: { id: requisitionB.id } });
    await db.companies.deleteMany({ where: { id: { in: [companyA.id, companyB.id] } } });
  });

  await t.test('interview lists and detail do not expose Company B interviews to Company A', async () => {
    const rows = await recruitment.listInterviews(db, companyA.id);
    assert.equal(rows.some((row) => row.id === interviewB.id), false);
    await assert.rejects(
      () => recruitment.getInterview(db, companyA.id, interviewB.id),
      { message: 'NOT_FOUND' },
    );
  });

  await t.test('Company A cannot update, cancel or submit feedback for Company B interview', async () => {
    await assert.rejects(
      () => recruitment.updateInterview(db, companyA.id, interviewB.id, { venue: 'Company A room' }),
      { message: 'NOT_FOUND' },
    );
    await assert.rejects(
      () => recruitment.cancelInterview(db, companyA.id, interviewB.id),
      { message: 'NOT_FOUND' },
    );
    await assert.rejects(
      () => recruitment.submitFeedback(db, companyA.id, interviewB.id, 'company-a-interviewer', { overallRating: 5 }),
      { message: 'NOT_FOUND' },
    );

    const unchanged = await db.interviews.findUnique({
      where: { id: interviewB.id },
      select: { status: true, venue: true },
    });
    assert.equal(unchanged.status, 'scheduled');
    assert.equal(unchanged.venue, null);
    assert.equal(await db.interview_feedback.count({ where: { interview_id: interviewB.id } }), 0);
  });

  await t.test('Company A cannot accept or decline Company B offer', async () => {
    await assert.rejects(
      () => recruitment.acceptOffer(db, companyA.id, offerB.id),
      { message: 'NOT_FOUND' },
    );
    await assert.rejects(
      () => recruitment.declineOffer(db, companyA.id, offerB.id),
      { message: 'NOT_FOUND' },
    );

    const unchanged = await db.offers.findUnique({
      where: { id: offerB.id },
      select: { status: true, accepted_at: true },
    });
    assert.equal(unchanged.status, 'generated');
    assert.equal(unchanged.accepted_at, null);
  });
});
