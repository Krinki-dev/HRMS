'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { PrismaClient } = require('@prisma/client');
const { Client } = require('pg');
const recruitment = require('../modules/recruitment/recruitment.service');

const adminUrl = process.env.DEV_TENANT_DATABASE_URL;
const applicationUrl = process.env.CANDIDATE_OWNERSHIP_TEST_DATABASE_URL;

test('Recruitment candidate/job ownership is enforced by service and PostgreSQL under the restricted role', {
  skip: (!adminUrl || !applicationUrl) && 'Disposable Operational admin and restricted application URLs are required',
}, async () => {
  const admin = new PrismaClient({ datasources: { db: { url: adminUrl } } });
  const app = new PrismaClient({ datasources: { db: { url: applicationUrl } } });
  const sql = new Client({ connectionString: applicationUrl });
  const companyIds = [];
  let sqlConnected = false;

  try {
    await admin.$connect();
    await app.$connect();
    await sql.connect();
    sqlConnected = true;

    const companyA = await admin.companies.create({ data: { name: 'Recruitment Isolation A ' + randomUUID() } });
    const companyB = await admin.companies.create({ data: { name: 'Recruitment Isolation B ' + randomUUID() } });
    companyIds.push(companyA.id, companyB.id);

    const requisitionA = await admin.job_requisitions.create({
      data: { company_id: companyA.id, job_title: 'Company A Engineer', status: 'approved' },
    });
    const requisitionB = await admin.job_requisitions.create({
      data: { company_id: companyB.id, job_title: 'Company B Engineer', status: 'approved' },
    });
    const jobA = await admin.job_postings.create({
      data: { company_id: companyA.id, requisition_id: requisitionA.id, status: 'active' },
    });
    const jobB = await admin.job_postings.create({
      data: { company_id: companyB.id, requisition_id: requisitionB.id, status: 'active' },
    });

    const valid = await recruitment.addCandidate(app, companyA.id, {
      jobId: jobA.id,
      firstName: 'Same',
      lastName: 'Company',
      email: 'same-' + randomUUID() + '@example.test',
    });
    assert.equal(valid.candidate.company_id, companyA.id);
    assert.equal(valid.candidate.job_id, jobA.id);

    await assert.rejects(
      recruitment.addCandidate(app, companyA.id, {
        jobId: jobB.id,
        firstName: 'Foreign',
        lastName: 'Candidate',
        email: 'foreign-' + randomUUID() + '@example.test',
      }),
      (error) => error.message === 'JOB_NOT_FOUND_OR_NOT_IN_COMPANY',
    );

    await assert.rejects(
      sql.query(
        'INSERT INTO job_postings (id, company_id, requisition_id, updated_at) VALUES ($1, $2, $3, CURRENT_TIMESTAMP)',
        [randomUUID(), companyA.id, requisitionB.id],
      ),
      (error) => error.code === '23503' && error.constraint === 'job_postings_company_id_requisition_id_fkey',
    );

    await assert.rejects(
      sql.query(
        'INSERT INTO candidates (id, company_id, job_id, first_name, updated_at) VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)',
        [randomUUID(), companyA.id, jobB.id, 'Foreign'],
      ),
      (error) => error.code === '23503' && error.constraint === 'candidates_company_id_job_id_fkey',
    );

    const role = await sql.query('SELECT current_user');
    assert.equal(role.rows[0].current_user, 'hrms_operational_app');
  } finally {
    if (companyIds.length) {
      const [companyAId, companyBId] = companyIds;
      await admin.$executeRaw`
        DELETE FROM candidate_stage_history
        WHERE candidate_id IN (SELECT id FROM candidates WHERE company_id IN (${companyAId}, ${companyBId}))
      `.catch(() => {});
      await admin.$executeRaw`
        DELETE FROM candidates WHERE company_id IN (${companyAId}, ${companyBId})
      `.catch(() => {});
      await admin.$executeRaw`
        DELETE FROM job_postings WHERE company_id IN (${companyAId}, ${companyBId})
      `.catch(() => {});
      await admin.$executeRaw`
        DELETE FROM job_requisitions WHERE company_id IN (${companyAId}, ${companyBId})
      `.catch(() => {});
      await admin.companies.deleteMany({ where: { id: { in: companyIds } } }).catch(() => {});
    }
    if (sqlConnected) await sql.end().catch(() => {});
    await app.$disconnect().catch(() => {});
    await admin.$disconnect().catch(() => {});
  }
});
