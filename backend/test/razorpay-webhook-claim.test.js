'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  WEBHOOK_PROCESSING_LEASE_MS,
  webhookEventDisposition,
  buildWebhookClaimWhere,
} = require('../modules/platform/webhookEventClaim');

const now = new Date('2026-12-19T10:00:00.000Z');

test('webhook inbox marks terminal events as completed', () => {
  assert.equal(webhookEventDisposition({ status: 'processed' }, now), 'completed');
  assert.equal(webhookEventDisposition({ status: 'ignored' }, now), 'completed');
});

test('webhook inbox does not concurrently reprocess an event with a live claim', () => {
  assert.equal(webhookEventDisposition({
    status: 'processing',
    processing_started_at: new Date(now.getTime() - 30_000),
  }, now), 'in_progress');
});

test('webhook inbox allows received, failed and expired processing events to be claimed', () => {
  assert.equal(webhookEventDisposition({ status: 'received' }, now), 'claim');
  assert.equal(webhookEventDisposition({ status: 'failed' }, now), 'claim');
  assert.equal(webhookEventDisposition({
    status: 'processing',
    processing_started_at: new Date(now.getTime() - WEBHOOK_PROCESSING_LEASE_MS - 1),
  }, now), 'claim');
});

test('webhook claim uses a conditional update predicate for atomic concurrency control', () => {
  assert.deepEqual(buildWebhookClaimWhere({ id: 'event-1' }, now), {
    id: 'event-1',
    OR: [
      { status: { in: ['received', 'failed'] } },
      { status: 'processing', processing_started_at: { lt: new Date(now.getTime() - WEBHOOK_PROCESSING_LEASE_MS) } },
    ],
  });
});
