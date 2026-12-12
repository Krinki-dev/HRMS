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

function mockDb({ consent = null } = {}) {
  const calls = { consentCreate: null, inviteUpdate: null };
  const db = {
    candidate_onboarding_invites: {
      findFirst: async () => invite,
      update: async ({ data }) => { calls.inviteUpdate = data; return invite; },
    },
    candidate_onboarding_consents: {
      findFirst: async () => consent,
      create: async ({ data }) => { calls.consentCreate = data; return { id: 'consent-1', ...data }; },
    },
  };
  return { db, calls };
}

test('candidate onboarding session exposes both methods without leaking token details', async () => {
  const { db } = mockDb();
  const result = await onboarding.getSession(db, token);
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
  assert.equal(calls.inviteUpdate.selected_method, 'web_automation');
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

test('ZIP upload is blocked when no active consent exists', async () => {
  const { db } = mockDb({ consent: null });
  await assert.rejects(
    onboarding.uploadZip(db, token, Buffer.from('PK\\x03\\x04'), 'docs.zip'),
    { message: 'ACTIVE_ZIP_CONSENT_REQUIRED' },
  );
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
  assert.equal(updatedWhere.where.method, 'zip_upload');
  assert.equal(updatedWhere.where.withdrawn_at, null);
  assert.ok(updatedWhere.data.withdrawn_at instanceof Date);
});
