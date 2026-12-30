'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const recruitment = require('../modules/recruitment/recruitment.service');
const fs = require('node:fs');
const path = require('node:path');

const COMPANY_A = 'company-a';
const COMPANY_B = 'company-b';
const INTERVIEW_ID = 'interview-b';
const OFFER_ID = 'offer-b';

test('interview detail refuses an interview belonging to another company', async () => {
  let where;
  const db = { interviews: { findFirst: async (args) => { where = args.where; return null; } } };
  await assert.rejects(recruitment.getInterview(db, COMPANY_A, INTERVIEW_ID), /NOT_FOUND/);
  assert.deepEqual(where, { id: INTERVIEW_ID, candidate: { company_id: COMPANY_A, deleted_at: null } });
});

test('interview update refuses a foreign-company interview before writing', async () => {
  let updateCalled = false;
  const tx = {
    interviews: {
      findFirst: async () => null,
      update: async () => { updateCalled = true; },
    },
  };
  const db = { $transaction: async (callback) => callback(tx) };
  await assert.rejects(recruitment.updateInterview(db, COMPANY_A, INTERVIEW_ID, { venue: 'A' }), /NOT_FOUND/);
  assert.equal(updateCalled, false);
});

test('interview cancellation refuses a foreign-company interview before writing', async () => {
  let updateCalled = false;
  const tx = {
    interviews: {
      findFirst: async () => null,
      updateMany: async () => { updateCalled = true; return { count: 0 }; },
    },
  };
  const db = { $transaction: async (callback) => callback(tx) };
  await assert.rejects(recruitment.cancelInterview(db, COMPANY_A, INTERVIEW_ID), /NOT_FOUND/);
  assert.equal(updateCalled, false);
});

test('feedback refuses a foreign-company interview before checking or writing feedback', async () => {
  let feedbackQueried = false;
  const tx = {
    interviews: { findFirst: async () => null },
    interview_feedback: { findFirst: async () => { feedbackQueried = true; } },
  };
  const db = { $transaction: async (callback) => callback(tx) };
  await assert.rejects(recruitment.submitFeedback(db, COMPANY_A, INTERVIEW_ID, 'user-a', {}), /NOT_FOUND/);
  assert.equal(feedbackQueried, false);
});

test('feedback is limited to an interviewer assigned to the company-owned interview', async () => {
  let feedbackWritten = false;
  const tx = {
    interviews: {
      findFirst: async () => ({ id: INTERVIEW_ID, interviewer_ids: JSON.stringify(['assigned-user']) }),
    },
    interview_feedback: {
      findFirst: async () => null,
      create: async ({ data }) => { feedbackWritten = true; return data; },
    },
    users: { findFirst: async ({ where }) => {
      assert.deepEqual(where, { id: 'assigned-user', company_id: COMPANY_A, is_active: true, deleted_at: null });
      return { id: 'assigned-user' };
    } },
  };
  const db = { $transaction: async (callback) => callback(tx) };
  await assert.rejects(recruitment.submitFeedback(db, COMPANY_A, INTERVIEW_ID, 'other-user', {}), /INTERVIEWER_NOT_ASSIGNED/);
  assert.equal(feedbackWritten, false);
  const result = await recruitment.submitFeedback(db, COMPANY_A, INTERVIEW_ID, 'assigned-user', { overallRating: 4 });
  assert.equal(feedbackWritten, true);
  assert.equal(result.interviewer_id, 'assigned-user');
});

test('offer acceptance refuses an offer belonging to another company', async () => {
  let updateCalled = false;
  let where;
  const db = {
    $transaction: async (callback) => callback({
      offers: {
        findFirst: async (args) => { where = args.where; return null; },
        updateMany: async () => { updateCalled = true; return { count: 1 }; },
      },
    }),
  };
  await assert.rejects(recruitment.acceptOffer(db, COMPANY_A, OFFER_ID), /NOT_FOUND/);
  assert.deepEqual(where, { id: OFFER_ID, candidate: { company_id: COMPANY_A, deleted_at: null } });
  assert.equal(updateCalled, false);
});

test('offer acceptance cannot overwrite an already-decided offer', async () => {
  let updateCalled = false;
  const db = {
    $transaction: async (callback) => callback({
      offers: {
        findFirst: async () => ({ id: OFFER_ID, status: 'declined' }),
        updateMany: async () => { updateCalled = true; return { count: 1 }; },
      },
    }),
  };
  await assert.rejects(recruitment.acceptOffer(db, COMPANY_A, OFFER_ID), /OFFER_ALREADY_DECIDED/);
  assert.equal(updateCalled, false);
});

test('offer decline cannot overwrite an already-accepted offer', async () => {
  let updateCalled = false;
  const db = {
    $transaction: async (callback) => callback({
      offers: {
        findFirst: async () => ({ id: OFFER_ID, status: 'accepted', candidate: { id: 'candidate-1', stage: 'offer' } }),
        updateMany: async () => { updateCalled = true; return { count: 1 }; },
      },
    }),
  };
  await assert.rejects(recruitment.declineOffer(db, COMPANY_A, OFFER_ID), /OFFER_ALREADY_DECIDED/);
  assert.equal(updateCalled, false);
});

test('offer decline refuses a foreign-company offer before any write', async () => {
  let updateCalled = false;
  const tx = {
    offers: { findFirst: async () => null, update: async () => { updateCalled = true; } },
    candidates: { update: async () => { updateCalled = true; } },
  };
  const db = { $transaction: async (fn) => fn(tx) };
  await assert.rejects(recruitment.declineOffer(db, COMPANY_A, OFFER_ID), /NOT_FOUND/);
  assert.equal(updateCalled, false);
});

test('recruitment controller passes authenticated company context to interview and offer operations', () => {
  const controller = fs.readFileSync(path.join(__dirname, '../modules/recruitment/recruitment.controller.js'), 'utf8');
  const routes = fs.readFileSync(path.join(__dirname, '../modules/recruitment/recruitment.routes.js'), 'utf8');
  assert.match(routes, /router\.post\('\/interviews\/:id\/feedback',\s*can\('edit'\),\s*ctrl\.submitFeedback\)/);
  assert.match(controller, /svc\.getInterview\(req\.db, companyId, req\.params\.id\)/);
  assert.match(controller, /svc\.updateInterview\(req\.db, companyId, req\.params\.id, req\.body\)/);
  assert.match(controller, /svc\.cancelInterview\(req\.db, companyId, req\.params\.id\)/);
  assert.match(controller, /svc\.submitFeedback\(req\.db, companyId, req\.params\.id, req\.user\.id, req\.body\)/);
  assert.match(controller, /svc\.acceptOffer\(req\.db, companyId, req\.params\.id\)/);
  assert.match(controller, /svc\.declineOffer\(req\.db, companyId, req\.params\.id\)/);
});


test('interview detail filters feedback authors by the authenticated company', async () => {
  let userWhere;
  const db = {
    interviews: {
      findFirst: async () => ({
        id: INTERVIEW_ID,
        feedback: [
          { id: 'feedback-a', interviewer_id: 'user-a', comments: 'Company A review' },
          { id: 'feedback-b', interviewer_id: 'user-b', comments: 'Company B private review' },
        ],
      }),
    },
    users: {
      findMany: async ({ where }) => {
        userWhere = where;
        return [{ id: 'user-a' }];
      },
    },
  };
  const result = await recruitment.getInterview(db, COMPANY_A, INTERVIEW_ID);
  assert.deepEqual(userWhere, {
    id: { in: ['user-a', 'user-b'] },
    company_id: COMPANY_A,
    is_active: true,
    deleted_at: null,
  });
  assert.deepEqual(result.feedback.map((row) => row.id), ['feedback-a']);
});

test('candidate detail filters nested interview feedback authors by company', async () => {
  const db = {
    candidates: {
      findFirst: async () => ({
        id: 'candidate-a',
        interviews: [{
          id: INTERVIEW_ID,
          feedback: [
            { id: 'feedback-a', interviewer_id: 'user-a' },
            { id: 'feedback-b', interviewer_id: 'user-b' },
          ],
        }],
      }),
    },
    users: { findMany: async () => [{ id: 'user-a' }] },
  };
  const result = await recruitment.getCandidate(db, COMPANY_A, 'candidate-a');
  assert.deepEqual(result.interviews[0].feedback.map((row) => row.id), ['feedback-a']);
});


test('candidate list hides a corrupted cross-company job and requisition relation', async () => {
  const db = {
    candidates: {
      findMany: async (args) => {
        assert.equal(args.where.company_id, COMPANY_A);
        // The returned relation is sanitized below; Prisma include shape is covered by service source.
        return [{
          id: 'candidate-a',
          company_id: COMPANY_A,
          job: {
            id: 'job-b',
            company_id: COMPANY_B,
            requisition: { company_id: COMPANY_B, deleted_at: null, job_title: 'Company B confidential role' },
          },
        }];
      },
    },
  };
  const result = await recruitment.listCandidates(db, COMPANY_A, {});
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].job, null);
});

test('candidate detail hides a corrupted cross-company job and requisition relation', async () => {
  const db = {
    candidates: {
      findFirst: async (args) => {
        assert.deepEqual(args.where, { id: 'candidate-a', company_id: COMPANY_A, deleted_at: null });
        assert.equal(args.include.job.include.requisition.select.company_id, true);
        return {
          id: 'candidate-a',
          company_id: COMPANY_A,
          job: {
            id: 'job-b',
            company_id: COMPANY_B,
            requisition: { company_id: COMPANY_B, deleted_at: null, job_title: 'Company B confidential role' },
          },
          interviews: [],
        };
      },
    },
  };
  const result = await recruitment.getCandidate(db, COMPANY_A, 'candidate-a');
  assert.equal(result.job, null);
});

test('candidate reads retain a valid same-company job relation', async () => {
  const job = {
    id: 'job-a',
    company_id: COMPANY_A,
    requisition: { company_id: COMPANY_A, deleted_at: null, job_title: 'Company A role' },
  };
  const db = {
    candidates: { findMany: async () => [{ id: 'candidate-a', company_id: COMPANY_A, job }] },
  };
  const result = await recruitment.listCandidates(db, COMPANY_A, {});
  assert.deepEqual(result.items[0].job, job);
});

test('candidate conversion rejects a corrupted foreign-company job before employee creation', async () => {
  let employeeCreated = false;
  const tx = {
    candidates: {
      findFirst: async () => ({
        id: 'candidate-a',
        company_id: COMPANY_A,
        stage: 'offer',
        converted_employee_id: null,
        job: {
          company_id: COMPANY_B,
          requisition: { company_id: COMPANY_B, deleted_at: null },
        },
      }),
    },
    offers: { findFirst: async () => null },
    employees: { create: async () => { employeeCreated = true; } },
  };
  const db = { $transaction: async (callback) => callback(tx) };
  await assert.rejects(
    recruitment.convertToEmployee(db, COMPANY_A, 'candidate-a'),
    /JOB_NOT_FOUND_OR_NOT_IN_COMPANY/
  );
  assert.equal(employeeCreated, false);
});


test('candidate creation rejects a foreign-company job even if a corrupted lookup returns it', async () => {
  let lookupWhere;
  let candidateCreated = false;
  let historyCreated = false;
  const tx = {
    job_postings: {
      findFirst: async ({ where }) => {
        lookupWhere = where;
        return {
          id: 'job-b',
          company_id: COMPANY_B,
          requisition: { company_id: COMPANY_B, deleted_at: null },
        };
      },
    },
    candidates: {
      findFirst: async () => null,
      create: async () => { candidateCreated = true; },
    },
    candidate_stage_history: { create: async () => { historyCreated = true; } },
  };
  const db = { $transaction: async (callback) => callback(tx) };

  await assert.rejects(
    recruitment.addCandidate(db, COMPANY_A, { jobId: 'job-b', firstName: 'Candidate' }),
    /JOB_NOT_FOUND_OR_NOT_IN_COMPANY/
  );
  assert.deepEqual(lookupWhere, { id: 'job-b', company_id: COMPANY_A, status: 'active' });
  assert.equal(candidateCreated, false);
  assert.equal(historyCreated, false);
});

test('candidate creation accepts an active same-company job and records company ownership', async () => {
  let createdData;
  let historyData;
  let transactionOptions;
  const tx = {
    job_postings: {
      findFirst: async ({ where }) => {
        assert.deepEqual(where, { id: 'job-a', company_id: COMPANY_A, status: 'active' });
        return {
          id: 'job-a',
          company_id: COMPANY_A,
          requisition: { company_id: COMPANY_A, deleted_at: null },
        };
      },
    },
    candidates: {
      findFirst: async ({ where }) => {
        assert.equal(where.company_id, COMPANY_A);
        return null;
      },
      create: async ({ data }) => {
        createdData = data;
        return { id: 'candidate-a', ...data };
      },
    },
    candidate_stage_history: { create: async ({ data }) => { historyData = data; } },
  };
  const db = {
    $transaction: async (callback, options) => {
      transactionOptions = options;
      return callback(tx);
    },
  };

  const result = await recruitment.addCandidate(db, COMPANY_A, {
    jobId: 'job-a',
    firstName: 'Candidate',
    lastName: 'A',
  });

  assert.equal(result.candidate.company_id, COMPANY_A);
  assert.equal(result.candidate.job_id, 'job-a');
  assert.equal(createdData.company_id, COMPANY_A);
  assert.equal(createdData.job_id, 'job-a');
  assert.deepEqual(historyData, {
    candidate_id: 'candidate-a',
    to_stage: 'applied',
    notes: 'Candidate added',
  });
  assert.deepEqual(transactionOptions, { isolationLevel: 'Serializable' });
});


test('candidate stage changes are forward-only, terminal-safe and compare-and-set', async () => {
  let updateWhere;
  let history;
  const candidate = { id: 'candidate-1', stage: 'screening', converted_employee_id: null };
  let findCount = 0;
  const tx = {
    candidates: {
      findFirst: async () => (++findCount === 1 ? candidate : { ...candidate, stage: 'offer' }),
      updateMany: async ({ where }) => { updateWhere = where; return { count: 1 }; },
    },
    candidate_stage_history: { create: async ({ data }) => { history = data; } },
  };
  const db = { $transaction: async (callback) => callback(tx) };
  const result = await recruitment.moveStage(db, COMPANY_A, 'candidate-1', { toStage: 'offer' });
  assert.equal(result.stage, 'offer');
  assert.equal(updateWhere.stage, 'screening');
  assert.equal(updateWhere.converted_employee_id, null);
  assert.equal(history.from_stage, 'screening');
  assert.equal(history.to_stage, 'offer');
});

test('candidate stage cannot move backwards or reach joined outside employee conversion', async () => {
  const candidate = { id: 'candidate-1', stage: 'screening', converted_employee_id: null };
  let writes = 0;
  const db = { $transaction: async (callback) => callback({
    candidates: { findFirst: async () => candidate, updateMany: async () => { writes++; return { count: 1 }; } },
    candidate_stage_history: { create: async () => { writes++; } },
  }) };
  await assert.rejects(
    () => recruitment.moveStage(db, COMPANY_A, 'candidate-1', { toStage: 'applied' }),
    { message: 'INVALID_STAGE_TRANSITION' },
  );
  await assert.rejects(
    () => recruitment.moveStage(db, COMPANY_A, 'candidate-1', { toStage: 'joined' }),
    { message: 'JOINED_REQUIRES_CONVERSION' },
  );
  assert.equal(writes, 0);
});

test('converted and terminal candidates cannot be moved and stale stage writes do not create history', async () => {
  const convertedDb = { $transaction: async (callback) => callback({
    candidates: { findFirst: async () => ({ id: 'candidate-1', stage: 'offer', converted_employee_id: 'employee-1' }), updateMany: async () => { throw new Error('unexpected write'); } },
    candidate_stage_history: { create: async () => { throw new Error('unexpected history'); } },
  }) };
  await assert.rejects(
    () => recruitment.moveStage(convertedDb, COMPANY_A, 'candidate-1', { toStage: 'rejected' }),
    { message: 'ALREADY_CONVERTED' },
  );

  let historyCreated = false;
  const staleDb = { $transaction: async (callback) => callback({
    candidates: {
      findFirst: async () => ({ id: 'candidate-1', stage: 'screening', converted_employee_id: null }),
      updateMany: async ({ where }) => {
        assert.equal(where.stage, 'screening');
        assert.equal(where.converted_employee_id, null);
        return { count: 0 };
      },
    },
    candidate_stage_history: { create: async () => { historyCreated = true; } },
  }) };
  await assert.rejects(
    () => recruitment.moveStage(staleDb, COMPANY_A, 'candidate-1', { toStage: 'offer' }),
    { message: 'CANDIDATE_STAGE_CHANGED' },
  );
  assert.equal(historyCreated, false);
});
