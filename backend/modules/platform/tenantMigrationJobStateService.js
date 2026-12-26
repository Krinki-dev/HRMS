'use strict';

const { createHash, randomBytes } = require('node:crypto');

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LEASE_TOKEN_PATTERN = /^[0-9a-f]{64}$/;
const ACTIVE_PHASES = Object.freeze(['copying', 'verifying']);
const RELEASE_PHASES = Object.freeze(['queued', 'failed', 'cutover_ready']);
const ALLOWED_TRANSITIONS = Object.freeze({
  copying: Object.freeze(['verifying', 'queued', 'failed']),
  verifying: Object.freeze(['copying', 'cutover_ready', 'queued', 'failed']),
});

function assertUuid(value, name = 'jobId') {
  if (typeof value !== 'string' || !UUID_PATTERN.test(value)) {
    throw new TypeError(`${name} must be a canonical UUID.`);
  }
}

function assertWorkerId(workerId) {
  if (typeof workerId !== 'string' || workerId.trim().length < 1 || workerId.trim().length > 128) {
    throw new TypeError('workerId must contain 1 to 128 non-whitespace characters.');
  }
  return workerId.trim();
}

function assertLeaseSeconds(leaseSeconds) {
  if (!Number.isInteger(leaseSeconds) || leaseSeconds < 30 || leaseSeconds > 900) {
    throw new RangeError('leaseSeconds must be an integer between 30 and 900.');
  }
  return leaseSeconds;
}

function assertLeaseToken(leaseToken) {
  if (typeof leaseToken !== 'string' || !LEASE_TOKEN_PATTERN.test(leaseToken)) {
    throw new TypeError('leaseToken must be a 64-character hexadecimal token.');
  }
}

function hashLeaseToken(leaseToken) {
  assertLeaseToken(leaseToken);
  return createHash('sha256').update(leaseToken, 'utf8').digest('hex');
}

async function withPlatformAdminTransaction(pool, operation) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('jwt.claims.is_platform_admin', 'true', true)");
    const result = await operation(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Queue only an inventory snapshot that is explicitly copy-eligible and has
 * no blockers. Current inventory previews remain copyAllowed=false.
 */
async function enqueueTenantMigrationJob(pool, { jobId }) {
  assertUuid(jobId);
  return withPlatformAdminTransaction(pool, async (client) => {
    const result = await client.query(
      `INSERT INTO public.tenant_migration_job_state (job_id, phase)
       SELECT job.id, 'queued'
       FROM public.tenant_migration_jobs AS job
       WHERE job.id = $1::uuid
         AND job.status = 'inventory_only'
         AND job.source_schema ~ '^[A-Za-z_][A-Za-z0-9_]*$'
         AND job.destination_schema ~ '^[A-Za-z_][A-Za-z0-9_]*$'
         AND job.source_schema <> job.destination_schema
         AND job.inventory->>'copyAllowed' = 'true'
         AND CASE WHEN jsonb_typeof(job.blockers) = 'array'
                  THEN jsonb_array_length(job.blockers) = 0 ELSE false END
       ON CONFLICT (job_id) DO NOTHING
       RETURNING job_id::text AS job_id`,
      [jobId],
    );
    return result.rows.length === 1;
  });
}

/**
 * Atomically claims one queued job, or reclaims an expired copying/verifying
 * lease. The raw random token is returned once; only its SHA-256 digest is
 * persisted in Central.
 */
async function claimNextTenantMigrationJob(pool, { workerId, leaseSeconds = 60 } = {}) {
  const safeWorkerId = assertWorkerId(workerId);
  const safeLeaseSeconds = assertLeaseSeconds(leaseSeconds);
  const leaseToken = randomBytes(32).toString('hex');
  const leaseTokenHash = hashLeaseToken(leaseToken);

  return withPlatformAdminTransaction(pool, async (client) => {
    const result = await client.query(
      `WITH candidate AS (
         SELECT state.job_id
         FROM public.tenant_migration_job_state AS state
         JOIN public.tenant_migration_jobs AS job ON job.id = state.job_id
         WHERE state.phase = ANY($1::text[])
           AND (state.lease_expires_at IS NULL OR state.lease_expires_at <= NOW())
           AND job.status = 'inventory_only'
           AND job.source_schema ~ '^[A-Za-z_][A-Za-z0-9_]*$'
           AND job.destination_schema ~ '^[A-Za-z_][A-Za-z0-9_]*$'
           AND job.source_schema <> job.destination_schema
           AND job.inventory->>'copyAllowed' = 'true'
           AND CASE WHEN jsonb_typeof(job.blockers) = 'array'
                    THEN jsonb_array_length(job.blockers) = 0 ELSE false END
         ORDER BY job.created_at ASC, state.job_id ASC
         FOR UPDATE OF state SKIP LOCKED
         LIMIT 1
       )
       UPDATE public.tenant_migration_job_state AS state
       SET phase = CASE WHEN state.phase = 'queued' THEN 'copying' ELSE state.phase END,
           lease_owner = $2,
           lease_token_hash = $3,
           lease_expires_at = NOW() + ($4::integer * INTERVAL '1 second'),
           attempt_count = state.attempt_count + 1,
           heartbeat_at = NOW(),
           started_at = COALESCE(state.started_at, NOW()),
           updated_at = NOW()
       FROM candidate, public.tenant_migration_jobs AS job
       WHERE state.job_id = candidate.job_id
         AND job.id = state.job_id
       RETURNING state.job_id::text AS job_id,
         state.phase,
         state.lease_expires_at,
         state.attempt_count,
         job.tenant_id::text AS tenant_id,
         job.source_schema,
         job.destination_schema,
         job.inventory`,
      [['queued', ...ACTIVE_PHASES], safeWorkerId, leaseTokenHash, safeLeaseSeconds],
    );

    if (result.rows.length !== 1) return null;
    const row = result.rows[0];
    return {
      jobId: row.job_id,
      tenantId: row.tenant_id,
      sourceSchema: row.source_schema,
      destinationSchema: row.destination_schema,
      inventory: row.inventory,
      phase: row.phase,
      attemptCount: Number(row.attempt_count),
      lease: {
        workerId: safeWorkerId,
        token: leaseToken,
        expiresAt: row.lease_expires_at,
      },
    };
  });
}

async function heartbeatTenantMigrationJob(pool, {
  jobId, workerId, leaseToken, leaseSeconds = 60,
} = {}) {
  assertUuid(jobId);
  const safeWorkerId = assertWorkerId(workerId);
  const tokenHash = hashLeaseToken(leaseToken);
  const safeLeaseSeconds = assertLeaseSeconds(leaseSeconds);

  return withPlatformAdminTransaction(pool, async (client) => {
    const result = await client.query(
      `UPDATE public.tenant_migration_job_state
       SET lease_expires_at = NOW() + ($4::integer * INTERVAL '1 second'),
           heartbeat_at = NOW(),
           updated_at = NOW()
       WHERE job_id = $1::uuid
         AND lease_owner = $2
         AND lease_token_hash = $3
         AND lease_expires_at > NOW()
         AND phase = ANY($5::text[])
       RETURNING lease_expires_at, heartbeat_at`,
      [jobId, safeWorkerId, tokenHash, safeLeaseSeconds, ACTIVE_PHASES],
    );
    if (result.rows.length !== 1) return null;
    return {
      leaseExpiresAt: result.rows[0].lease_expires_at,
      heartbeatAt: result.rows[0].heartbeat_at,
    };
  });
}

/**
 * Worker transitions require a live, matching lease. Moving to cutover_ready
 * releases the worker lease; completing/cutting over requires a separate,
 * explicitly approved owner action and is intentionally not exposed here.
 */
async function transitionTenantMigrationJob(pool, {
  jobId, workerId, leaseToken, nextPhase, errorCode = null,
} = {}) {
  assertUuid(jobId);
  const safeWorkerId = assertWorkerId(workerId);
  const tokenHash = hashLeaseToken(leaseToken);
  if (typeof nextPhase !== 'string') throw new TypeError('nextPhase is required.');
  if (!Object.values(ALLOWED_TRANSITIONS).some((phases) => phases.includes(nextPhase))) {
    const error = new Error('nextPhase is not an allowed worker transition; cutover completion requires separate owner approval.');
    error.code = 'TENANT_MIGRATION_INVALID_TRANSITION';
    throw error;
  }
  if (errorCode !== null && (typeof errorCode !== 'string' || !errorCode.trim() || errorCode.trim().length > 128)) {
    throw new TypeError('errorCode must contain 1 to 128 non-whitespace characters.');
  }
  const safeErrorCode = errorCode === null ? null : errorCode.trim();
  if (nextPhase === 'failed' && !safeErrorCode) {
    throw new TypeError('errorCode is required when a migration job fails.');
  }

  return withPlatformAdminTransaction(pool, async (client) => {
    const current = await client.query(
      `SELECT phase
       FROM public.tenant_migration_job_state
       WHERE job_id = $1::uuid
         AND lease_owner = $2
         AND lease_token_hash = $3
         AND lease_expires_at > NOW()
         AND phase = ANY($4::text[])
       FOR UPDATE`,
      [jobId, safeWorkerId, tokenHash, ACTIVE_PHASES],
    );
    if (current.rows.length !== 1) return null;
    const currentPhase = current.rows[0].phase;
    if (!ALLOWED_TRANSITIONS[currentPhase]?.includes(nextPhase)) {
      const error = new Error(`Invalid tenant migration job transition: ${currentPhase} -> ${nextPhase}.`);
      error.code = 'TENANT_MIGRATION_INVALID_TRANSITION';
      throw error;
    }

    const releaseLease = RELEASE_PHASES.includes(nextPhase);
    const result = await client.query(
      `UPDATE public.tenant_migration_job_state
       SET phase = $4,
           lease_owner = CASE WHEN $5 THEN NULL ELSE lease_owner END,
           lease_token_hash = CASE WHEN $5 THEN NULL ELSE lease_token_hash END,
           lease_expires_at = CASE WHEN $5 THEN NULL ELSE lease_expires_at END,
           last_error_code = CASE WHEN $6::text IS NULL THEN last_error_code ELSE $6 END,
           last_error_at = CASE WHEN $6::text IS NULL THEN last_error_at ELSE NOW() END,
           updated_at = NOW()
       WHERE job_id = $1::uuid
         AND lease_owner = $2
         AND lease_token_hash = $3
         AND lease_expires_at > NOW()
       RETURNING job_id::text AS job_id, phase, lease_expires_at, attempt_count, updated_at`,
      [jobId, safeWorkerId, tokenHash, nextPhase, releaseLease, safeErrorCode],
    );
    if (result.rows.length !== 1) return null;
    return {
      jobId: result.rows[0].job_id,
      phase: result.rows[0].phase,
      leaseExpiresAt: result.rows[0].lease_expires_at,
      attemptCount: Number(result.rows[0].attempt_count),
      updatedAt: result.rows[0].updated_at,
    };
  });
}

module.exports = {
  ALLOWED_TRANSITIONS,
  claimNextTenantMigrationJob,
  enqueueTenantMigrationJob,
  heartbeatTenantMigrationJob,
  transitionTenantMigrationJob,
};
