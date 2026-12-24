BEGIN;

-- Keep tenant_migration_jobs immutable as the audit snapshot. Mutable worker state
-- lives in this one-to-one table so retries/heartbeats never rewrite the audit row.
CREATE TABLE IF NOT EXISTS public.tenant_migration_job_state (
  job_id UUID PRIMARY KEY REFERENCES public.tenant_migration_jobs(id) ON DELETE CASCADE,
  phase VARCHAR(32) NOT NULL DEFAULT 'queued',
  lease_owner VARCHAR(128),
  lease_token_hash VARCHAR(64),
  lease_expires_at TIMESTAMPTZ,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  heartbeat_at TIMESTAMPTZ,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  last_error_code VARCHAR(128),
  last_error_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Prisma db push may have created the table before this SQL migration. Add
-- database-enforced invariants independently so both install paths converge.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.tenant_migration_job_state'::regclass
      AND conname = 'tenant_migration_job_state_phase_check'
  ) THEN
    ALTER TABLE public.tenant_migration_job_state
      ADD CONSTRAINT tenant_migration_job_state_phase_check
      CHECK (phase IN ('queued', 'copying', 'verifying', 'cutover_ready', 'completed', 'failed', 'cancelled'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.tenant_migration_job_state'::regclass
      AND conname = 'tenant_migration_job_state_attempt_count_check'
  ) THEN
    ALTER TABLE public.tenant_migration_job_state
      ADD CONSTRAINT tenant_migration_job_state_attempt_count_check
      CHECK (attempt_count >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.tenant_migration_job_state'::regclass
      AND conname = 'tenant_migration_job_state_lease_fields_check'
  ) THEN
    ALTER TABLE public.tenant_migration_job_state
      ADD CONSTRAINT tenant_migration_job_state_lease_fields_check
      CHECK (
        (lease_owner IS NULL AND lease_token_hash IS NULL AND lease_expires_at IS NULL)
        OR
        (lease_owner IS NOT NULL AND lease_token_hash IS NOT NULL AND lease_expires_at IS NOT NULL)
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.tenant_migration_job_state'::regclass
      AND conname = 'tenant_migration_job_state_active_phase_lease_check'
  ) THEN
    ALTER TABLE public.tenant_migration_job_state
      ADD CONSTRAINT tenant_migration_job_state_active_phase_lease_check
      CHECK ((phase IN ('copying', 'verifying')) = (lease_owner IS NOT NULL));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.tenant_migration_job_state'::regclass
      AND conname = 'tenant_migration_job_state_token_hash_check'
  ) THEN
    ALTER TABLE public.tenant_migration_job_state
      ADD CONSTRAINT tenant_migration_job_state_token_hash_check
      CHECK (lease_token_hash IS NULL OR lease_token_hash ~ '^[0-9a-f]{64}$');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.tenant_migration_job_state'::regclass
      AND conname = 'tenant_migration_job_state_worker_id_check'
  ) THEN
    ALTER TABLE public.tenant_migration_job_state
      ADD CONSTRAINT tenant_migration_job_state_worker_id_check
      CHECK (lease_owner IS NULL OR length(btrim(lease_owner)) BETWEEN 1 AND 128);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.tenant_migration_job_state'::regclass
      AND conname = 'tenant_migration_job_state_error_code_check'
  ) THEN
    ALTER TABLE public.tenant_migration_job_state
      ADD CONSTRAINT tenant_migration_job_state_error_code_check
      CHECK (last_error_code IS NULL OR length(btrim(last_error_code)) BETWEEN 1 AND 128);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.tenant_migration_job_state'::regclass
      AND conname = 'tenant_migration_job_state_completed_at_check'
  ) THEN
    ALTER TABLE public.tenant_migration_job_state
      ADD CONSTRAINT tenant_migration_job_state_completed_at_check
      CHECK ((phase = 'completed') = (completed_at IS NOT NULL));
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS idx_tenant_migration_job_state_claim
  ON public.tenant_migration_job_state (phase, lease_expires_at, job_id);

CREATE UNIQUE INDEX IF NOT EXISTS uq_tenant_migration_job_state_lease_token_hash
  ON public.tenant_migration_job_state (lease_token_hash)
  WHERE lease_token_hash IS NOT NULL;

ALTER TABLE public.tenant_migration_job_state ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_migration_job_state_platform_admin
  ON public.tenant_migration_job_state;

CREATE POLICY tenant_migration_job_state_platform_admin
  ON public.tenant_migration_job_state
  FOR ALL
  USING (current_setting('jwt.claims.is_platform_admin', true) = 'true')
  WITH CHECK (current_setting('jwt.claims.is_platform_admin', true) = 'true');

COMMENT ON TABLE public.tenant_migration_job_state IS
  'Mutable worker lease/phase state for an immutable tenant_migration_jobs audit snapshot.';

COMMENT ON COLUMN public.tenant_migration_job_state.lease_token_hash IS
  'SHA-256 digest of the one-time worker lease token; the raw token is never stored.';

COMMIT;
