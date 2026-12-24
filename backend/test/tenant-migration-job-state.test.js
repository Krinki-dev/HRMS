'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  ALLOWED_TRANSITIONS,
  claimNextTenantMigrationJob,
  enqueueTenantMigrationJob,
  heartbeatTenantMigrationJob,
  transitionTenantMigrationJob,
} = require('../modules/platform/tenantMigrationJobStateService');

const validJobId = '11111111-1111-4111-8111-111111111111';
const validToken = 'a'.repeat(64);
const unusedPool = {
  connect() {
    throw new Error('database connection must not be acquired for invalid input');
  },
};

test('tenant migration lease service validates worker, job, token and duration inputs before database access', async () => {
  await assert.rejects(
    enqueueTenantMigrationJob(unusedPool, { jobId: 'not-a-uuid' }),
    /canonical UUID/,
  );
  await assert.rejects(
    claimNextTenantMigrationJob(unusedPool, { workerId: ' ' }),
    /workerId/,
  );
  await assert.rejects(
    claimNextTenantMigrationJob(unusedPool, { workerId: 'worker-a', leaseSeconds: 10 }),
    /leaseSeconds/,
  );
  await assert.rejects(
    heartbeatTenantMigrationJob(unusedPool, {
      jobId: validJobId, workerId: 'worker-a', leaseToken: 'short',
    }),
    /leaseToken/,
  );
  await assert.rejects(
    transitionTenantMigrationJob(unusedPool, {
      jobId: validJobId, workerId: 'worker-a', leaseToken: validToken,
      nextPhase: 'completed', errorCode: null,
    }),
    /nextPhase is not an allowed worker transition/,
  );
});

test('worker phase transitions stop at cutover_ready until a separate owner-approved action', () => {
  assert.deepEqual(ALLOWED_TRANSITIONS, {
    copying: ['verifying', 'queued', 'failed'],
    verifying: ['copying', 'cutover_ready', 'queued', 'failed'],
  });
  assert.equal(Object.isFrozen(ALLOWED_TRANSITIONS), true);
  assert.equal(Object.isFrozen(ALLOWED_TRANSITIONS.copying), true);
});
