'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const notifications = require('../modules/notifications/notifications.service');

function dbFor(announcement) {
  const calls = { lookup: null, upsert: 0 };
  return {
    calls,
    announcements: {
      findFirst: async (args) => { calls.lookup = args; return announcement; },
    },
    announcement_reads: {
      upsert: async () => { calls.upsert += 1; },
    },
  };
}

test('markRead permits an announcement addressed to everyone in the company', async () => {
  const db = dbFor({ id: 'notice-1', audience_type: 'all', audience_ids: '[]' });
  const result = await notifications.markRead(db, 'notice-1', 'user-a', 'company-a');
  assert.deepEqual(result, { success: true });
  assert.equal(db.calls.upsert, 1);
  assert.deepEqual(db.calls.lookup.where, {
    id: 'notice-1', company_id: 'company-a', notify_inapp: true, deleted_at: null,
  });
});

test('markRead permits a specific announcement only for an exact audience member', async () => {
  const db = dbFor({ id: 'notice-2', audience_type: 'specific', audience_ids: '["user-a","user-ab"]' });
  await notifications.markRead(db, 'notice-2', 'user-a', 'company-a');
  assert.equal(db.calls.upsert, 1);
});

test('markRead rejects another employee in the same company for a targeted announcement', async () => {
  const db = dbFor({ id: 'notice-2', audience_type: 'specific', audience_ids: '["user-ab"]' });
  await assert.rejects(
    notifications.markRead(db, 'notice-2', 'user-a', 'company-a'),
    { message: 'NOT_FOUND' },
  );
  assert.equal(db.calls.upsert, 0);
});

test('markRead fails closed for malformed or unknown announcement audience metadata', async () => {
  for (const announcement of [
    { id: 'notice-3', audience_type: 'specific', audience_ids: '{bad-json' },
    { id: 'notice-4', audience_type: 'unknown', audience_ids: '["user-a"]' },
  ]) {
    const db = dbFor(announcement);
    await assert.rejects(
      notifications.markRead(db, announcement.id, 'user-a', 'company-a'),
      { message: 'NOT_FOUND' },
    );
    assert.equal(db.calls.upsert, 0);
  }
});

test('markRead requires company context before querying', async () => {
  let queried = false;
  const db = dbFor(null);
  db.announcements.findFirst = async () => { queried = true; return null; };
  await assert.rejects(
    notifications.markRead(db, 'notice-1', 'user-a', null),
    { message: 'COMPANY_CONTEXT_REQUIRED' },
  );
  assert.equal(queried, false);
});
