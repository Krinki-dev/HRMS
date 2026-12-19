'use strict';

const WEBHOOK_PROCESSING_LEASE_MS = 2 * 60 * 1000;

function webhookEventDisposition(eventRow, now = new Date()) {
  if (!eventRow) throw new Error('WEBHOOK_EVENT_REQUIRED');
  if (eventRow.status === 'processed' || eventRow.status === 'ignored') return 'completed';
  if (eventRow.status === 'processing' && eventRow.processing_started_at) {
    const startedAt = new Date(eventRow.processing_started_at).getTime();
    if (Number.isFinite(startedAt) && startedAt > now.getTime() - WEBHOOK_PROCESSING_LEASE_MS) {
      return 'in_progress';
    }
  }
  return 'claim';
}

function buildWebhookClaimWhere(eventRow, now = new Date()) {
  if (!eventRow?.id) throw new Error('WEBHOOK_EVENT_REQUIRED');
  const staleBefore = new Date(now.getTime() - WEBHOOK_PROCESSING_LEASE_MS);
  return {
    id: eventRow.id,
    OR: [
      { status: { in: ['received', 'failed'] } },
      { status: 'processing', processing_started_at: { lt: staleBefore } },
    ],
  };
}

module.exports = { WEBHOOK_PROCESSING_LEASE_MS, webhookEventDisposition, buildWebhookClaimWhere };
