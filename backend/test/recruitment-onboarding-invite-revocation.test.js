'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const recruitmentService = require('../modules/recruitment/recruitment.service');

function makeDb({ invite = { id: 'invite-1' }, candidateExists = true } = {}) {
  const calls = { revoked: null, audit: null, options: null };
  const tx = {
    candidates: {
      findFirst: async () => candidateExists ? { id: 'candidate-1' } : null,
    },
    candidate_onboarding_invites: {
      findFirst: async () => invite,
      updateMany: async ({ where, data }) => {
        calls.revoked = { where, data };
        return { count: 1 };
      },
    },
    audit_logs: {
      create: async ({ data }) => { calls.audit = data; return { id: 'audit-1' }; },
    },
  };
  const db = {
    $transaction: async (callback, options) => {
      calls.options = options;
      return callback(tx);
    },
  };
  return { db, calls };
}

test('HR invitation revocation is company-scoped, serializable, and audited', async () => {
  const { db, calls } = makeDb();
  const result = await recruitmentService.revokeCandidateOnboardingInvite(
    db, 'company-1', 'candidate-1', 'hr-user-1',
  );

  assert.equal(result.inviteRevoked, true);
  assert.equal(result.candidateId, 'candidate-1');
  assert.equal(calls.revoked.where.id, 'invite-1');
  assert.equal(calls.revoked.where.company_id, 'company-1');
  assert.ok(calls.revoked.data.revoked_at instanceof Date);
  assert.equal(calls.audit.action, 'revoke_onboarding_invite');
  assert.equal(calls.audit.user_id, 'hr-user-1');
  assert.equal(calls.options.isolationLevel, 'Serializable');
});

test('HR invitation revocation rejects a candidate outside the company', async () => {
  const { db, calls } = makeDb({ candidateExists: false });
  await assert.rejects(
    recruitmentService.revokeCandidateOnboardingInvite(db, 'company-1', 'candidate-1', 'hr-user-1'),
    { message: 'NOT_FOUND' },
  );
  assert.equal(calls.revoked, null);
  assert.equal(calls.audit, null);
});

test('HR invitation revocation rejects when no active invitation exists', async () => {
  const { db, calls } = makeDb({ invite: null });
  await assert.rejects(
    recruitmentService.revokeCandidateOnboardingInvite(db, 'company-1', 'candidate-1', 'hr-user-1'),
    { message: 'ACTIVE_INVITE_NOT_FOUND' },
  );
  assert.equal(calls.revoked, null);
  assert.equal(calls.audit, null);
});
