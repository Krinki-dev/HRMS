'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const onboarding = require('../modules/recruitment/candidate-onboarding.service');

const token = 'A'.repeat(43);
const invite = {
  id: 'invite-1',
  company_id: 'company-1',
  candidate_id: 'candidate-1',
  selected_method: 'zip_upload',
  expires_at: new Date(Date.now() + 60_000),
  revoked_at: null,
  candidate: {
    id: 'candidate-1',
    company_id: 'company-1',
    first_name: 'Asha',
    last_name: 'Sharma',
    email: 'asha@example.test',
    deleted_at: null,
  },
};

function mockDb({ consent = null, inviteRow = invite } = {}) {
  const calls = { consentCreate: null, consentQuery: null, inviteUpdates: [], lockQueries: [] };
  const db = {
    companies: { findFirst: async ({ where }) => where.id === inviteRow.company_id ? { id: where.id } : null },
    $transaction: async (callback) => callback(db),
    $queryRaw: async (strings) => { calls.lockQueries.push(strings.join('?')); return [{ id: inviteRow.id }]; },
    candidate_onboarding_invites: {
      findFirst: async () => inviteRow,
      updateMany: async ({ data }) => { calls.inviteUpdates.push(data); return { count: 1 }; },
    },
    candidate_onboarding_consents: {
      findFirst: async (args) => { calls.consentQuery = args; return consent; },
      create: async ({ data }) => { calls.consentCreate = data; return { id: 'consent-1', ...data }; },
    },
  };
  return { db, calls };
}

test('candidate invite cannot resolve a candidate from another company', async () => {
  const foreignCandidateInvite = {
    ...invite,
    candidate: { ...invite.candidate, company_id: 'company-b' },
  };
  const { db, calls } = mockDb({ inviteRow: foreignCandidateInvite });
  await assert.rejects(
    onboarding.getSession(db, token),
    { message: 'INVITE_NOT_FOUND_OR_EXPIRED' },
  );
  assert.equal(calls.inviteUpdates.length, 0, 'foreign candidate invite must not be touched');
  assert.equal(calls.consentQuery, null, 'foreign candidate consent must not be read');
});

test('candidate onboarding session exposes both methods without leaking token details', async () => {
  const { db, calls } = mockDb();
  const result = await onboarding.getSession(db, token);
  assert.deepEqual(calls.consentQuery.where, {
    invite_id: invite.id,
    company_id: invite.company_id,
    candidate_id: invite.candidate_id,
  });
  assert.equal(result.candidate.firstName, 'Asha');
  assert.equal(result.selectedMethod, 'zip_upload');
  assert.equal(result.methods.find(item => item.id === 'zip_upload').consentRequired, true);
  assert.equal(result.methods.find(item => item.id === 'web_automation').status, 'pending_configuration');
  assert.equal(JSON.stringify(result).includes(token), false);
});

test('web automation choice is saved but never starts a browser task', async () => {
  const { db, calls } = mockDb();
  const result = await onboarding.selectMethod(db, token, 'web_automation');
  assert.equal(result.status, 'pending_configuration');
  assert.equal(result.automationStarted, false);
  assert.equal(calls.inviteUpdates.at(-1).selected_method, 'web_automation');
  assert.ok(calls.lockQueries.some(sql => /FOR UPDATE/i.test(sql)), 'method change locks and revalidates the invitation');
});

test('candidate invite revocation that wins before session touch is rejected', async () => {
  const { db } = mockDb();
  db.candidate_onboarding_invites.updateMany = async () => ({ count: 0 });
  await assert.rejects(
    onboarding.getSession(db, token),
    { message: 'INVITE_NOT_FOUND_OR_EXPIRED' },
  );
});

test('ZIP upload consent is recorded with notice version and purpose', async () => {
  const { db, calls } = mockDb();
  const result = await onboarding.recordZipConsent(db, token, true, {
    ip: '127.0.0.1',
    userAgent: 'test-agent',
  });
  assert.equal(result.consentRecorded, true);
  assert.equal(calls.consentCreate.method, 'zip_upload');
  assert.equal(calls.consentCreate.notice_version, onboarding.CONSENT_NOTICE_VERSION);
  assert.match(calls.consentCreate.scope_summary, /malware-scanned/);
  assert.equal(calls.consentCreate.ip_address, '127.0.0.1');
});

test('ZIP consent cannot be recorded unless ZIP upload was selected', async () => {
  const { db } = mockDb();
  db.candidate_onboarding_invites.findFirst = async () => ({ ...invite, selected_method: 'web_automation' });
  await assert.rejects(
    onboarding.recordZipConsent(db, token, true),
    { message: 'ZIP_UPLOAD_NOT_SELECTED' },
  );
});

test('ZIP upload requires active consent for the same invite, company and candidate', async () => {
  const { db, calls } = mockDb({ consent: null });
  await assert.rejects(
    onboarding.uploadZip(db, token, Buffer.from('PK\\x03\\x04'), 'docs.zip'),
    { message: 'ACTIVE_ZIP_CONSENT_REQUIRED' },
  );
  assert.deepEqual(calls.consentQuery.where, {
    invite_id: invite.id,
    company_id: invite.company_id,
    candidate_id: invite.candidate_id,
    method: 'zip_upload',
    withdrawn_at: null,
  });
});


test('withdrawing ZIP consent disables every previously active ZIP consent', async () => {
  let updatedWhere = null;
  const { db } = mockDb();
  db.candidate_onboarding_consents.updateMany = async ({ where, data }) => {
    updatedWhere = { where, data };
    return { count: 2 };
  };
  const result = await onboarding.withdrawConsent(db, token);
  assert.equal(result.furtherUploadsDisabled, true);
  assert.equal(updatedWhere.where.invite_id, 'invite-1');
  assert.equal(updatedWhere.where.company_id, 'company-1');
  assert.equal(updatedWhere.where.candidate_id, 'candidate-1');
  assert.equal(updatedWhere.where.method, 'zip_upload');
  assert.equal(updatedWhere.where.withdrawn_at, null);
  assert.ok(updatedWhere.data.withdrawn_at instanceof Date);
});


function mockFinalizationDb({ inviteRows = [{ id: 'invite-1' }], candidateRows = [{ id: 'candidate-1' }], consentRows = [{ id: 'consent-1' }], existingDocuments = [] } = {}) {
  const calls = { queries: [], quotaQuery: null, creates: [], transactions: 0 };
  const tx = {
    $queryRaw: async (strings, ...values) => {
      const sql = strings.join('?');
      calls.queries.push({ sql, values });
      if (sql.includes('candidate_onboarding_invites')) return inviteRows;
      if (sql.includes('FROM candidates')) return candidateRows;
      if (sql.includes('candidate_onboarding_consents')) return consentRows;
      throw new Error('Unexpected row-lock query');
    },
    candidate_documents: {
      findMany: async (args) => {
        calls.quotaQuery = args;
        return existingDocuments;
      },
      create: async ({ data }) => {
        const row = { id: 'document-' + (calls.creates.length + 1), ...data };
        calls.creates.push(row);
        return row;
      },
    },
  };
  return {
    calls,
    db: {
      $transaction: async (callback) => {
        calls.transactions += 1;
        return callback(tx);
      },
    },
  };
}

test('final document persistence locks invite, candidate and active consent in one transaction', async () => {
  const { db, calls } = mockFinalizationDb();
  const uploaded = [{
    company_id: invite.company_id,
    candidate_id: invite.candidate_id,
    invite_id: invite.id,
    original_name: 'identity.pdf',
    object_key: 'company-1/candidate-documents/identity.pdf',
    mime_type: 'application/pdf',
    size_bytes: 1024,
  }];
  const result = await onboarding._test.persistUploadedDocuments(db, invite, invite.candidate, uploaded);
  assert.equal(calls.transactions, 1);
  assert.equal(calls.queries.length, 3);
  assert.ok(calls.queries.every(query => /FOR UPDATE/i.test(query.sql)));
  assert.equal(calls.creates.length, 1);
  assert.equal(result[0].object_key, uploaded[0].object_key);
  assert.deepEqual(calls.quotaQuery.where, { company_id: invite.company_id, candidate_id: invite.candidate_id });
});

test('final document persistence rejects consent withdrawn before the commit lock', async () => {
  const { db, calls } = mockFinalizationDb({ consentRows: [] });
  await assert.rejects(
    onboarding._test.persistUploadedDocuments(db, invite, invite.candidate, [{
      company_id: invite.company_id, candidate_id: invite.candidate_id, invite_id: invite.id,
      original_name: 'identity.pdf', object_key: 'company-1/candidate-documents/identity.pdf',
      mime_type: 'application/pdf', size_bytes: 1024,
    }]),
    { message: 'ACTIVE_ZIP_CONSENT_REQUIRED' },
  );
  assert.equal(calls.creates.length, 0);
  assert.equal(calls.queries.length, 3);
});

test('final document persistence rechecks document count under the candidate lock', async () => {
  const existingDocuments = Array.from({ length: 49 }, () => ({ size_bytes: 100 }));
  const { db, calls } = mockFinalizationDb({ existingDocuments });
  await assert.rejects(
    onboarding._test.persistUploadedDocuments(db, invite, invite.candidate, [
      { company_id: invite.company_id, candidate_id: invite.candidate_id, invite_id: invite.id, size_bytes: 100 },
      { company_id: invite.company_id, candidate_id: invite.candidate_id, invite_id: invite.id, size_bytes: 100 },
    ]),
    { message: 'INVITE_DOCUMENT_COUNT_LIMIT' },
  );
  assert.equal(calls.creates.length, 0);
  assert.ok(calls.queries[1].sql.includes('FOR UPDATE'));
});
