'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { Client, Pool } = require('pg');
const {
  claimNextTenantMigrationJob,
  enqueueTenantMigrationJob,
  heartbeatTenantMigrationJob,
  transitionTenantMigrationJob,
} = require('../modules/platform/tenantMigrationJobStateService');

const adminUrl = process.env.CI_POSTGRES_ADMIN_URL;

function quoteIdentifier(value) {
  return '"' + String(value).replace(/"/g, '""') + '"';
}

test('tenant migration job state uses immutable audit rows and atomic expiring worker leases', {
  skip: !adminUrl && 'CI_POSTGRES_ADMIN_URL is not configured',
}, async (t) => {
  const suffix = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  const dbName = `hrms_migration_lease_${suffix}`;
  const roleName = `hrms_migration_worker_${suffix}`;
  const rolePassword = crypto.randomBytes(24).toString('hex');
  const tenantId = crypto.randomUUID();
  const ineligibleId = crypto.randomUUID();
  const blockedId = crypto.randomUUID();
  const eligibleId = crypto.randomUUID();
  const retryId = crypto.randomUUID();
  const admin = new Client({ connectionString: adminUrl });
  let adminConnected = false;
  let targetConnected = false;
  let roleCreated = false;
  let databaseCreated = false;
  let workerPool = null;
  let adminTarget = null;

  try {
    await admin.connect();
    adminConnected = true;
    await admin.query(`CREATE ROLE ${quoteIdentifier(roleName)} LOGIN PASSWORD '${rolePassword}' NOSUPERUSER NOBYPASSRLS`);
    roleCreated = true;
    await admin.query(`CREATE DATABASE ${quoteIdentifier(dbName)}`);
    databaseCreated = true;

    const targetUrl = new URL(adminUrl);
    targetUrl.pathname = `/${dbName}`;
    targetUrl.searchParams.delete('schema');

    adminTarget = new Client({ connectionString: targetUrl.toString() });
    await adminTarget.connect();
    targetConnected = true;
    await adminTarget.query(`
      CREATE TABLE public.tenants (id UUID PRIMARY KEY);
      CREATE TABLE public.tenant_migration_jobs (
        id UUID PRIMARY KEY,
        tenant_id UUID NOT NULL REFERENCES public.tenants(id),
        status TEXT NOT NULL,
        source_schema TEXT NOT NULL,
        destination_schema TEXT NOT NULL,
        inventory JSONB NOT NULL,
        blockers JSONB NOT NULL DEFAULT '[]'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const migrationSql = fs.readFileSync(
      path.join(__dirname, '../db-migrations/20261224213000_tenant_migration_job_state.sql'),
      'utf8',
    );
    await adminTarget.query(migrationSql);
    await adminTarget.query(migrationSql);

    await adminTarget.query(`
      GRANT USAGE ON SCHEMA public TO ${quoteIdentifier(roleName)};
      GRANT SELECT ON public.tenants, public.tenant_migration_jobs TO ${quoteIdentifier(roleName)};
      GRANT SELECT, INSERT, UPDATE ON public.tenant_migration_job_state TO ${quoteIdentifier(roleName)};
    `);

    workerPool = new Pool({ connectionString: (() => {
      const workerUrl = new URL(targetUrl.toString());
      workerUrl.username = roleName;
      workerUrl.password = rolePassword;
      return workerUrl.toString();
    })() });

    await adminTarget.query('INSERT INTO public.tenants (id) VALUES ($1::uuid)', [tenantId]);
    await adminTarget.query(
      `INSERT INTO public.tenant_migration_jobs
       (id, tenant_id, status, source_schema, destination_schema, inventory, blockers)
       VALUES
       ($1::uuid, $4::uuid, 'inventory_only', 'tenant_src_a', 'tenant_dst_a', '{"copyAllowed": false}'::jsonb, '[]'::jsonb),
       ($2::uuid, $4::uuid, 'blocked', 'tenant_src_b', 'tenant_dst_b', '{"copyAllowed": true}'::jsonb, '["unresolved-reference"]'::jsonb),
       ($3::uuid, $4::uuid, 'inventory_only', 'tenant_src_c', 'tenant_dst_c', '{"copyAllowed": true}'::jsonb, '[]'::jsonb)`,
      [ineligibleId, blockedId, eligibleId, tenantId],
    );

    assert.equal(await enqueueTenantMigrationJob(workerPool, { jobId: ineligibleId }), false);
    assert.equal(await enqueueTenantMigrationJob(workerPool, { jobId: blockedId }), false);
    assert.equal(await enqueueTenantMigrationJob(workerPool, { jobId: eligibleId }), true);
    assert.equal(await enqueueTenantMigrationJob(workerPool, { jobId: eligibleId }), false, 'enqueue is idempotent');

    const hidden = await workerPool.query('SELECT COUNT(*)::int AS count FROM public.tenant_migration_job_state');
    assert.equal(hidden.rows[0].count, 0, 'worker cannot read migration state without the Platform Admin RLS context');

    const concurrentClaims = await Promise.all([
      claimNextTenantMigrationJob(workerPool, { workerId: 'worker-a', leaseSeconds: 30 }),
      claimNextTenantMigrationJob(workerPool, { workerId: 'worker-b', leaseSeconds: 30 }),
    ]);
    assert.equal(concurrentClaims.filter(Boolean).length, 1, 'SKIP LOCKED allows only one worker to claim a job');
    const firstClaim = concurrentClaims.find(Boolean);
    assert.equal(firstClaim.jobId, eligibleId);
    assert.equal(firstClaim.phase, 'copying');
    assert.equal(firstClaim.attemptCount, 1);
    assert.equal(firstClaim.lease.token.length, 64);
    assert.equal(firstClaim.sourceSchema, 'tenant_src_c');

    const storedLease = await adminTarget.query(
      'SELECT lease_token_hash, lease_owner, phase, attempt_count FROM public.tenant_migration_job_state WHERE job_id = $1::uuid',
      [eligibleId],
    );
    assert.match(storedLease.rows[0].lease_token_hash, /^[0-9a-f]{64}$/);
    assert.notEqual(storedLease.rows[0].lease_token_hash, firstClaim.lease.token, 'raw lease token is never persisted');
    assert.equal(storedLease.rows[0].lease_owner, firstClaim.lease.workerId);

    assert.equal(await heartbeatTenantMigrationJob(workerPool, {
      jobId: eligibleId,
      workerId: firstClaim.lease.workerId,
      leaseToken: '0'.repeat(64),
      leaseSeconds: 30,
    }), null, 'wrong lease token cannot extend a lease');

    assert.ok(await heartbeatTenantMigrationJob(workerPool, {
      jobId: eligibleId,
      workerId: firstClaim.lease.workerId,
      leaseToken: firstClaim.lease.token,
      leaseSeconds: 30,
    }));

    await adminTarget.query(
      `UPDATE public.tenant_migration_job_state
       SET lease_expires_at = NOW() - INTERVAL '1 second'
       WHERE job_id = $1::uuid`,
      [eligibleId],
    );

    const reclaimed = await claimNextTenantMigrationJob(workerPool, { workerId: 'worker-b', leaseSeconds: 30 });
    assert.equal(reclaimed.jobId, eligibleId);
    assert.equal(reclaimed.phase, 'copying');
    assert.equal(reclaimed.attemptCount, 2);
    assert.notEqual(reclaimed.lease.token, firstClaim.lease.token);
    assert.equal(await heartbeatTenantMigrationJob(workerPool, {
      jobId: eligibleId,
      workerId: firstClaim.lease.workerId,
      leaseToken: firstClaim.lease.token,
      leaseSeconds: 30,
    }), null, 'expired lease token is revoked after reclaim');

    assert.ok(await transitionTenantMigrationJob(workerPool, {
      jobId: eligibleId,
      workerId: 'worker-b',
      leaseToken: reclaimed.lease.token,
      nextPhase: 'verifying',
    }));
    const cutoverReady = await transitionTenantMigrationJob(workerPool, {
      jobId: eligibleId,
      workerId: 'worker-b',
      leaseToken: reclaimed.lease.token,
      nextPhase: 'cutover_ready',
    });
    assert.equal(cutoverReady.phase, 'cutover_ready');
    assert.equal(cutoverReady.leaseExpiresAt, null, 'worker lease is released before owner-approved cutover');
    assert.equal(await claimNextTenantMigrationJob(workerPool, { workerId: 'worker-c' }), null);

    await adminTarget.query(
      `INSERT INTO public.tenant_migration_jobs
       (id, tenant_id, status, source_schema, destination_schema, inventory, blockers)
       VALUES ($1::uuid, $2::uuid, 'inventory_only', 'tenant_src_d', 'tenant_dst_d', '{"copyAllowed": true}'::jsonb, '[]'::jsonb)`,
      [retryId, tenantId],
    );
    assert.equal(await enqueueTenantMigrationJob(workerPool, { jobId: retryId }), true);
    const retryClaim = await claimNextTenantMigrationJob(workerPool, { workerId: 'worker-a', leaseSeconds: 30 });
    assert.equal(retryClaim.jobId, retryId);

    await assert.rejects(
      transitionTenantMigrationJob(workerPool, {
        jobId: retryId,
        workerId: 'worker-a',
        leaseToken: retryClaim.lease.token,
        nextPhase: 'completed',
      }),
      (error) => error.code === 'TENANT_MIGRATION_INVALID_TRANSITION',
    );

    const queuedAgain = await transitionTenantMigrationJob(workerPool, {
      jobId: retryId,
      workerId: 'worker-a',
      leaseToken: retryClaim.lease.token,
      nextPhase: 'queued',
      errorCode: 'RETRYABLE_COPY_FAILURE',
    });
    assert.equal(queuedAgain.phase, 'queued');
    assert.equal(queuedAgain.leaseExpiresAt, null);

    const secondAttempt = await claimNextTenantMigrationJob(workerPool, { workerId: 'worker-b', leaseSeconds: 30 });
    assert.equal(secondAttempt.jobId, retryId);
    assert.equal(secondAttempt.attemptCount, 2);
    const failed = await transitionTenantMigrationJob(workerPool, {
      jobId: retryId,
      workerId: 'worker-b',
      leaseToken: secondAttempt.lease.token,
      nextPhase: 'failed',
      errorCode: 'COPY_FAILED',
    });
    assert.equal(failed.phase, 'failed');

    const finalState = await adminTarget.query(
      'SELECT phase, attempt_count, lease_owner, lease_token_hash, lease_expires_at, last_error_code FROM public.tenant_migration_job_state WHERE job_id = $1::uuid',
      [retryId],
    );
    assert.deepEqual(finalState.rows[0], {
      phase: 'failed',
      attempt_count: 2,
      lease_owner: null,
      lease_token_hash: null,
      lease_expires_at: null,
      last_error_code: 'COPY_FAILED',
    });
  } finally {
    if (workerPool) await workerPool.end().catch(() => {});
    if (targetConnected) await adminTarget.end().catch(() => {});
    if (databaseCreated && adminConnected) {
      await admin.query(`DROP DATABASE IF EXISTS ${quoteIdentifier(dbName)} WITH (FORCE)`).catch(() => {});
    }
    if (roleCreated && adminConnected) {
      await admin.query(`DROP ROLE IF EXISTS ${quoteIdentifier(roleName)}`).catch(() => {});
    }
    if (adminConnected) await admin.end().catch(() => {});
  }
});
